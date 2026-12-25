import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { calculateEmployeeLine } from "@/modules/payroll/calculation/payroll-calculator";
import { solveEquivalentMonthlyGrossForTargetNet } from "@/modules/payroll/calculation/net-gross-solver";
import { D } from "@/modules/payroll/calculation/money/decimal";
import { loadPayrollLegislationContext } from "@/modules/payroll/services/payroll-settings-service";
import { appendEmployeeAuditLog } from "@/modules/employees/services/employee-audit";

/**
 * "Barazo neton me rezidentët": for an employee outside Trust (a foreign
 * national exempt from pension contributions), the gross that gives the same
 * net as a resident on today's gross. Reads the real payroll engine with the
 * company's live parameters; changes nothing in how payroll is calculated.
 *
 * Lowering a contractual gross needs the employee's written agreement, which is
 * why the flow is: preview → annex for signature → apply once signed.
 */
export interface NetEqualizationPreview {
  currentGross: string;
  /** Today: no Trust deducted. */
  currentNet: string;
  /** A resident on the same gross: 5% Trust deducted before tax. */
  residentNet: string;
  /** Gross that gives `residentNet` with no Trust — never below the legal minimum wage. */
  equalizedGross: string;
  /** Net at `equalizedGross`: equals `residentNet` unless the minimum wage stopped it. */
  equalizedNet: string;
  /** Statutory minimum monthly gross for this month. */
  minimumGross: string;
  /** Full equalization would need a gross below the minimum wage. */
  cappedAtMinimum: boolean;
  /** Company cost today (no employer Trust) minus cost at the equalized gross. */
  monthlySaving: string;
  /** The equalized gross is not lower than today's: nothing can be changed. */
  nothingToChange: boolean;
}

export type NetEqualizationError =
  | "NOT_FOUND"
  | "NOT_ELIGIBLE"
  | "NO_PARAMETERS"
  | "BELOW_MINIMUM"
  | "CALCULATION_FAILED";

export async function previewNetEqualization(
  companyId: string,
  employeeId: string,
  now = new Date(),
): Promise<{ ok: true; preview: NetEqualizationPreview } | { ok: false; code: NetEqualizationError }> {
  const emp = await prisma.employee.findFirst({
    where: { id: employeeId, companyId },
    select: {
      status: true,
      employmentType: true,
      compensationBasis: true,
      baseSalaryMonthly: true,
      applyTrust: true,
      applyTax: true,
      employerPrimacy: true,
    },
  });
  if (!emp) return { ok: false, code: "NOT_FOUND" };
  if (
    emp.applyTrust ||
    emp.status === "TERMINATED" ||
    emp.employmentType !== "EMPLOYEE" ||
    emp.compensationBasis !== "GROSS_MONTHLY" ||
    emp.baseSalaryMonthly.lte(0)
  ) {
    return { ok: false, code: "NOT_ELIGIBLE" };
  }

  const ctx = await loadPayrollLegislationContext(companyId, now.getUTCFullYear(), now.getUTCMonth() + 1);
  if (!ctx) return { ok: false, code: "NO_PARAMETERS" };

  const gross = emp.baseSalaryMonthly.toFixed(2);
  const line = (applyTrust: boolean) =>
    calculateEmployeeLine(
      {
        employmentType: "EMPLOYEE",
        employerPrimacy: emp.employerPrimacy,
        hours: { regularHours: "0" },
        rates: { hourlyRate: "1" },
        grossSalaryOverride: gross,
        bonusAmount: "0",
        otherDeductions: "0",
        enforceMinimumGross: false,
        applyTrust,
        applyTax: emp.applyTax,
      },
      ctx.snapshot,
    );
  const current = line(false);
  const resident = line(true);
  if (!current.ok || !resident.ok) return { ok: false, code: "CALCULATION_FAILED" };

  // Solve the pure equation first, then hold it at the minimum wage: a gross
  // below the statutory minimum is not an option, whatever the net says.
  const solved = solveEquivalentMonthlyGrossForTargetNet({
    targetNet: resident.value.netPay,
    snapshot: ctx.snapshot,
    employerPrimacy: emp.employerPrimacy,
    enforceMinimumGross: false,
    applyTrust: false,
    applyTax: emp.applyTax,
  });
  if (!solved) return { ok: false, code: "CALCULATION_FAILED" };

  const minimum = D(ctx.snapshot.minimumMonthlyGross);
  const cappedAtMinimum = D(solved.gross).lt(minimum);
  const equalized = cappedAtMinimum ? minimum : D(solved.gross);
  const atEqualized = calculateEmployeeLine(
    {
      employmentType: "EMPLOYEE",
      employerPrimacy: emp.employerPrimacy,
      hours: { regularHours: "0" },
      rates: { hourlyRate: "1" },
      grossSalaryOverride: equalized.toFixed(2),
      bonusAmount: "0",
      otherDeductions: "0",
      enforceMinimumGross: false,
      applyTrust: false,
      applyTax: emp.applyTax,
    },
    ctx.snapshot,
  );
  if (!atEqualized.ok) return { ok: false, code: "CALCULATION_FAILED" };

  return {
    ok: true,
    preview: {
      currentGross: gross,
      currentNet: D(current.value.netPay).toFixed(2),
      residentNet: D(resident.value.netPay).toFixed(2),
      equalizedGross: equalized.toFixed(2),
      equalizedNet: D(atEqualized.value.netPay).toFixed(2),
      minimumGross: minimum.toFixed(2),
      cappedAtMinimum,
      monthlySaving: D(gross).minus(equalized).toFixed(2),
      nothingToChange: equalized.gte(D(gross)),
    },
  };
}

/**
 * Applies the equalized gross after the employee signed the annex. Recomputes
 * the figure on the server (never trusts the client's number) and refuses if
 * the salary changed since the preview.
 */
export async function applyNetEqualization(params: {
  companyId: string;
  employeeId: string;
  expectedCurrentGross: string;
  effectiveFrom: Date;
  actorUserId: string;
  /** The signed annex: its salary baseline moves to the new gross, so the next annex does not see a change again. */
  annexId?: string | null;
}): Promise<{ ok: true; newGross: string } | { ok: false; code: NetEqualizationError | "STALE" }> {
  const res = await previewNetEqualization(params.companyId, params.employeeId);
  if (!res.ok) return res;
  const p = res.preview;
  if (p.currentGross !== D(params.expectedCurrentGross).toFixed(2)) return { ok: false, code: "STALE" };
  if (p.nothingToChange) return { ok: false, code: "BELOW_MINIMUM" };

  const previous = new Prisma.Decimal(p.currentGross);
  const next = new Prisma.Decimal(p.equalizedGross);
  await prisma.$transaction(async (tx) => {
    const updated = await tx.employee.updateMany({
      where: { id: params.employeeId, companyId: params.companyId, baseSalaryMonthly: previous },
      data: { baseSalaryMonthly: next },
    });
    if (updated.count !== 1) throw new Error("STALE");
    await tx.employeeSalaryChange.create({
      data: {
        companyId: params.companyId,
        employeeId: params.employeeId,
        effectiveFrom: params.effectiveFrom,
        previousBaseSalary: previous,
        newBaseSalary: next,
        compensationBasis: "GROSS_MONTHLY",
        reason: `Barazim i netos me rezidentët (pa Trust): neto ${p.equalizedNet} €${
          p.cappedAtMinimum ? " (i kufizuar nga paga minimale)" : ""
        }, sipas aneksit të nënshkruar.`,
        changedById: params.actorUserId,
      },
    });
    if (params.annexId) {
      await tx.employeeContractAnnex.updateMany({
        where: { id: params.annexId, employeeId: params.employeeId, companyId: params.companyId },
        data: { snapshotBaseSalary: next },
      });
    }
  });

  await appendEmployeeAuditLog({
    companyId: params.companyId,
    employeeId: params.employeeId,
    action: "NET_EQUALIZATION_APPLIED",
    actorUserId: params.actorUserId,
    diff: {
      baseSalaryMonthly: { from: p.currentGross, to: p.equalizedGross },
      residentNet: p.residentNet,
      effectiveFrom: params.effectiveFrom.toISOString().slice(0, 10),
    },
  });
  return { ok: true, newGross: p.equalizedGross };
}
