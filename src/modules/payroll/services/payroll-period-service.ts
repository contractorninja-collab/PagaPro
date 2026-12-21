import { Prisma } from "@prisma/client";
import type { Employee, PayrollEntryStatus, PayrollPeriodStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  redactPayrollDetail,
  redactPayrollListRow,
  type RedactedPayrollDetail,
  type SalaryViewer,
} from "@/server/salary-redaction";
import { calendarDaysInMonth, payrollAnchorDateUtc } from "@/modules/payroll/helpers/payroll-anchor";
import { kosovoLegalValuesOn } from "@/modules/payroll/calculation/legislation/kosovo-legal-values";
import { payrollMonthLabel } from "@/modules/payroll/helpers/month-label";
import { decimalToPlain } from "@/modules/payroll/helpers/money-format";
import { loadPayrollLegislationContext, resolvePayrollParameterSetIdForMonth } from "@/modules/payroll/services/payroll-settings-service";
import { appendPayrollAuditLog, appendPayrollDomainActivity } from "@/modules/payroll/services/payroll-audit-service";
import { PAYROLL_TIMELINE } from "@/modules/payroll/constants/timeline";
import {
  periodBoundsUtc,
} from "@/modules/payroll/services/payroll-calendar-service";
import { approximateLeaveHoursForPayrollMonth } from "@/modules/payroll/services/payroll-leave-integration-service";
import { recordLeavePayrollRegenerationLeaveAudit } from "@/modules/leaves/payroll/payroll-sync-audit";
import { resolvePayrollMonthWorkingTime, parseIsoDateJsonList } from "@/modules/payroll/services/payroll-working-time-service";
import {
  computePayrollSpreadsheetLine,
  type PayrollMonthCalendarSnapshot,
  type SpreadsheetLineComputationInput,
} from "@/modules/payroll/calculation/payroll-spreadsheet-line";
import { statutorySickLeavePayPercent } from "@/modules/payroll/calculation/legislation/sick-pay";
import { generatePayrollPdfArtifacts } from "@/modules/payroll/services/payroll-pdf-service";
import { countWeekdaysInclusiveUtc } from "@/modules/payroll/helpers/weekday-count";
import {
  countWorkingDaysInWindow,
  resolveEmploymentWindow,
  type EmploymentWindow,
} from "@/modules/payroll/calculation/employment-window";

const EDITABLE: PayrollPeriodStatus[] = ["DRAFT"];

export function payrollNotEditableMessage(status: PayrollPeriodStatus): string | null {
  if (!EDITABLE.includes(status)) {
    return "Ky payroll nuk mund të modifikohet në këtë status (vetëm DRAFT).";
  }
  return null;
}

/** Statuset që përfshihen në payroll mujor (pagë aktive / pushim të paguar). */
const PAYROLL_ELIGIBLE_EMPLOYMENT_STATUSES = ["ACTIVE", "ON_LEAVE"] as const;

/** Plain JSON for data passed across RSC → client boundaries (avoids prototype/BigInt/Decimal surprises). */
function jsonSerializableClone(value: unknown): unknown {
  if (value === undefined || value === null) return value;
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return null;
  }
}

/** Plain JSON for Prisma `Json` columns (`calculationBreakdown`). */
function payrollCalculationBreakdownAsJson(breakdown: Record<string, unknown>): object {
  return JSON.parse(JSON.stringify(breakdown)) as object;
}

/**
 * The days each candidate was actually employed inside the payroll month.
 *
 * Employees with no period rows fall back to their hire/termination dates, so
 * anyone predating the EmploymentPeriod table keeps behaving exactly as before
 * — dropping them from payroll would be a worse bug than the one this fixes.
 */
async function resolveEmploymentWindowsForEmployees(
  companyId: string,
  employees: Employee[],
  start: Date,
  end: Date,
): Promise<Record<string, EmploymentWindow>> {
  if (employees.length === 0) return {};

  const periods = await prisma.employmentPeriod.findMany({
    where: { companyId, employeeId: { in: employees.map((e) => e.id) } },
    select: { employeeId: true, startedAt: true, endedAt: true },
    orderBy: { startedAt: "asc" },
  });

  const byEmployee = new Map<string, { startedAt: Date; endedAt: Date | null }[]>();
  for (const p of periods) {
    const list = byEmployee.get(p.employeeId) ?? [];
    list.push({ startedAt: p.startedAt, endedAt: p.endedAt });
    byEmployee.set(p.employeeId, list);
  }

  const out: Record<string, EmploymentWindow> = {};
  for (const employee of employees) {
    out[employee.id] = resolveEmploymentWindow({
      periods: byEmployee.get(employee.id) ?? [],
      hireDate: employee.hireDate,
      terminationDate: employee.terminationDate,
      monthStart: start,
      monthEnd: end,
    });
  }
  return out;
}

async function findEmployeesEligibleForPayrollMonth(
  companyId: string,
  year: number,
  month: number,
  start: Date,
  end: Date,
): Promise<
  { ok: true; employees: Employee[]; windows: Record<string, EmploymentWindow> } | { ok: false; error: string }
> {
  const eligibleWhere = {
    companyId,
    employmentType: "EMPLOYEE" as const,
    // A profile whose salary Finance has not set yet cannot be calculated —
    // and the engine's behavior on a 0 salary ranges from a silent zero row
    // to aborting the whole company's run. Excluded until completed.
    salaryPending: false,
    hireDate: { lte: end },
    OR: [
      {
        status: { in: [...PAYROLL_ELIGIBLE_EMPLOYMENT_STATUSES] },
        OR: [{ terminationDate: null }, { terminationDate: { gte: start } }],
      },
      // Someone who left during this month is still owed pay for the days worked,
      // and their status is already TERMINATED by the time payroll runs. Without
      // this branch the final salary can never be calculated or recalculated.
      { status: "TERMINATED" as const, terminationDate: { gte: start } },
    ],
  };

  const candidates = await prisma.employee.findMany({
    where: eligibleWhere,
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });

  // The WHERE above is a superset: it reads two Employee columns, which cannot
  // express a gap in employment. Someone re-hired after a break has a cleared
  // terminationDate and their original hireDate, so every month in between still
  // matches. The employment periods are what settle it.
  const windows = await resolveEmploymentWindowsForEmployees(companyId, candidates, start, end);
  const employees = candidates.filter((e) => windows[e.id]?.employed);

  if (employees.length > 0) {
    return { ok: true, employees, windows };
  }

  const totalInCompany = await prisma.employee.count({ where: { companyId } });
  if (totalInCompany === 0) {
    return {
      ok: false,
      error:
        "Nuk ka punonjës të regjistruar për këtë kompani. Shtoni punonjës te moduli Punonjësit, pastaj ripëllogaritni payroll-in.",
    };
  }

  const activeLike = await prisma.employee.count({
    where: {
      companyId,
      status: { in: [...PAYROLL_ELIGIBLE_EMPLOYMENT_STATUSES] },
    },
  });

  if (activeLike === 0) {
    return {
      ok: false,
      error:
        "Nuk ka punonjës me status ACTIVE ose ON_LEAVE për këtë kompani, dhe asnjë i larguar brenda kësaj periudhe. Payroll përfshin këta statusa, si dhe punonjësit e larguar gjatë muajit (për ditët e punuara).",
    };
  }

  const hiredAfterPeriod = await prisma.employee.count({
    where: {
      companyId,
      status: { in: [...PAYROLL_ELIGIBLE_EMPLOYMENT_STATUSES] },
      hireDate: { gt: end },
    },
  });

  if (hiredAfterPeriod > 0) {
    return {
      ok: false,
      error: `Ka punonjës aktivë, por data e punësimit është pas fundit të muajit të pagës (${payrollMonthLabel(year, month)}). Zgjidhni një muaj më të vonë ose korrigjoni datën e punësimit te punonjësi.`,
    };
  }

  const terminatedBefore = await prisma.employee.count({
    where: {
      companyId,
      terminationDate: { lt: start },
    },
  });

  if (terminatedBefore > 0) {
    return {
      ok: false,
      error:
        "Punonjësit me të cilët përpoqeni të përdorni payroll-in janë shënuar si të larguar para fillimit të këtij muaji; nuk përfshihen në këtë periudhë.",
    };
  }

  return {
    ok: false,
    error:
      "Nuk u gjet asnjë punonjës për këtë muaj pagë. Verifikoni që kompania aktive (cookie pp_active_company_id) përputhet me kompaninë ku është regjistruar punonjësi.",
  };
}

export async function listPayrollsForCompany(companyId: string, viewer: SalaryViewer, year?: number) {
  const rows = await prisma.payroll.findMany({
    where: {
      companyId,
      ...(year != null ? { year } : {}),
    },
    include: {
      _count: { select: { entries: true } },
    },
    orderBy: [{ year: "desc" }, { month: "desc" }],
  });

  const totals = await prisma.payrollEntry.groupBy({
    by: ["payrollId"],
    where: { payroll: { companyId } },
    _sum: {
      grossSalary: true,
      netPay: true,
    },
  });
  const grossMap = new Map(totals.map((t) => [t.payrollId, t._sum.grossSalary]));
  const netMap = new Map(totals.map((t) => [t.payrollId, t._sum.netPay]));

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { legalName: true, tradeName: true },
  });
  const companyLabel = company?.tradeName?.trim() || company?.legalName || "";

  // One count decides whether STANDARD viewers may see period totals at all —
  // a total minus their visible rows would reveal the confidential remainder.
  const confidentialCount = await prisma.employee.count({
    where: { companyId, salaryConfidential: true },
  });
  const anyConfidential = confidentialCount > 0;

  return rows.map((p) => redactPayrollListRow({
    id: p.id,
    year: p.year,
    month: p.month,
    monthLabel: payrollMonthLabel(p.year, p.month),
    companyLabel,
    employeeCount: p._count.entries,
    totalGross: decimalToPlain(grossMap.get(p.id)) as string | null,
    totalNet: decimalToPlain(netMap.get(p.id)) as string | null,
    status: p.status,
    createdAt: p.createdAt.toISOString(),
  }, viewer, { anyConfidential }));
}

async function getPayrollDetailRaw(companyId: string, payrollId: string) {
  const payroll = await prisma.payroll.findFirst({
    where: { id: payrollId, companyId },
    include: {
      parameterSet: true,
      snapshot: true,
      generatedDocuments: {
        orderBy: { generatedAt: "desc" },
        include: {
          employee: { select: { firstName: true, lastName: true } },
        },
      },
      atkExports: {
        orderBy: { generatedAt: "desc" },
        include: {
          generatedBy: { select: { email: true, displayName: true } },
        },
      },
      entries: {
        include: {
          employee: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              personalId: true,
              employmentType: true,
              jobTitle: true,
              salaryConfidential: true,
              salaryPending: true,
            },
          },
          adjustments: true,
        },
        orderBy: [{ employee: { lastName: "asc" } }, { employee: { firstName: "asc" } }],
      },
    },
  });

  if (!payroll) return null;

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { legalName: true, tradeName: true, timeClockEnabled: true },
  });

  /**
   * Rows whose hour columns the badge clock owns: the module is on and the
   * employee actually punched in this month. The spreadsheet greys those cells
   * and the action layer refuses hand edits to them — Prezenca is where such
   * hours are corrected.
   */
  const clockOwnedEmployeeIds = new Set<string>();
  if (company?.timeClockEnabled) {
    const monthStart = new Date(Date.UTC(payroll.year, payroll.month - 1, 1));
    const monthEnd = new Date(Date.UTC(payroll.year, payroll.month, 0, 23, 59, 59, 999));
    const dayMs = 24 * 60 * 60 * 1000;
    const punched = await prisma.timeClockPunch.groupBy({
      by: ["employeeId"],
      where: {
        companyId,
        voidedAt: null,
        occurredAt: {
          gte: new Date(monthStart.getTime() - dayMs),
          lte: new Date(monthEnd.getTime() + dayMs),
        },
      },
    });
    for (const p of punched) clockOwnedEmployeeIds.add(p.employeeId);
  }

  const activities = await prisma.domainActivity.findMany({
    where: { companyId, entityType: "Payroll", entityId: payrollId },
    orderBy: { occurredAt: "desc" },
    take: 50,
  });

  const audits = await prisma.auditLog.findMany({
    where: { companyId, entityType: "Payroll", entityId: payrollId },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  const corrections = await prisma.payrollCorrection.findMany({
    where: { companyId, payrollId },
    orderBy: { createdAt: "desc" },
    include: {
      employee: { select: { firstName: true, lastName: true, personalId: true } },
    },
  });

  const sumGross = payroll.entries.reduce((a, e) => a.plus(e.grossSalary), new Prisma.Decimal(0));
  const sumNet = payroll.entries.reduce((a, e) => a.plus(e.netPay), new Prisma.Decimal(0));
  const sumEmployerCost = payroll.entries.reduce((a, e) => a.plus(e.employerTotalCost), new Prisma.Decimal(0));
  const sumTaxable = payroll.entries.reduce((a, e) => a.plus(e.taxableIncome), new Prisma.Decimal(0));
  const sumPit = payroll.entries.reduce((a, e) => a.plus(e.pitWithheld), new Prisma.Decimal(0));
  const sumPensionEmployee = payroll.entries.reduce((a, e) => a.plus(e.pensionEmployee), new Prisma.Decimal(0));
  const sumPensionEmployer = payroll.entries.reduce((a, e) => a.plus(e.pensionEmployer), new Prisma.Decimal(0));

  const settings = await prisma.payrollSettings.findUnique({ where: { companyId } });
  // The statutory values in force for this payroll's month (they change on the
  // 1st, so the anchor mode cannot pick a different row).
  const legal = kosovoLegalValuesOn(payrollAnchorDateUtc(payroll.year, payroll.month, "PERIOD_END"));
  const wt = await resolvePayrollMonthWorkingTime(companyId, payroll.year, payroll.month);

  // A non-empty inclusion list restricts the payroll to those employees; an empty
  // one means every eligible employee. Surfaced so the restriction is visible
  // rather than looking like employees are missing.
  const restrictedToEmployeeCount = await prisma.payrollIncludedEmployee.count({
    where: { payrollId },
  });

  return {
    restrictedToEmployeeCount,
    payroll: {
      id: payroll.id,
      year: payroll.year,
      month: payroll.month,
      monthLabel: payrollMonthLabel(payroll.year, payroll.month),
      currency: payroll.currency,
      status: payroll.status,
      notes: payroll.notes,
      parameterSetId: payroll.parameterSetId,
      lockedAt: payroll.lockedAt?.toISOString() ?? null,
      reviewedAt: payroll.reviewedAt?.toISOString() ?? null,
      approvedAt: payroll.approvedAt?.toISOString() ?? null,
      archivedAt: payroll.archivedAt?.toISOString() ?? null,
      expectedWorkingDays: payroll.expectedWorkingDays,
      expectedRegularHours: payroll.expectedRegularHours?.toString() ?? null,
      validatedAt: payroll.validatedAt?.toISOString() ?? null,
      validationWarnings: Array.isArray(payroll.validationWarnings)
        ? payroll.validationWarnings.filter((x): x is string => typeof x === "string")
        : [],
      createdAt: payroll.createdAt.toISOString(),
      updatedAt: payroll.updatedAt.toISOString(),
    },
    companyLabel: company?.tradeName?.trim() || company?.legalName || "",
    totals: {
      gross: decimalToPlain(sumGross),
      net: decimalToPlain(sumNet),
      employerTotalCost: decimalToPlain(sumEmployerCost),
      taxableIncome: decimalToPlain(sumTaxable),
      pitWithheld: decimalToPlain(sumPit),
      pensionEmployee: decimalToPlain(sumPensionEmployee),
      pensionEmployer: decimalToPlain(sumPensionEmployer),
      headcount: payroll.entries.length,
    },
    operationalSettings: settings
      ? {
          minimumSalaryMonthly: legal.minimumMonthlyGross,
          minimumSalaryScheduledAmount: null,
          minimumSalaryScheduledEffectiveFrom: null,
          pensionEmployeePercent: legal.pensionEmployeeRate,
          pensionEmployerPercent: legal.pensionEmployerRate,
          overtimeMultiplier: settings.overtimeMultiplier.toString(),
          weekendMultiplier: settings.weekendMultiplier.toString(),
          holidayMultiplier: settings.holidayMultiplier.toString(),
          nightWorkMultiplier: settings.nightWorkMultiplier.toString(),
          sickLeavePayPercent: statutorySickLeavePayPercent(settings.sickLeavePayPercent.toString()),
          overtimeWeeklyCapHours: settings.overtimeWeeklyCapHours.toString(),
          standardWeeklyHours: settings.standardWeeklyHours.toString(),
          hoursPerWorkingDay: settings.hoursPerWorkingDay.toString(),
          overtimeWeeklyThresholdHours: settings.overtimeWeeklyThresholdHours.toString(),
          nightWorkPeriodDescription: settings.nightWorkPeriodDescription,
          payrollExtraHolidayDates: parseIsoDateJsonList(settings.payrollExtraHolidayDates),
          payrollExcludedHolidayDates: parseIsoDateJsonList(settings.payrollExcludedHolidayDates),
        }
      : null,
    workingCalendar: wt
      ? {
          expectedWorkingDays: wt.expectedWorkingDays,
          expectedRegularHours: wt.expectedRegularHours,
          hoursPerWorkingDay: wt.hoursPerWorkingDay,
          weekdayPublicHolidayDates: wt.weekdayPublicHolidayDates,
        }
      : null,
    entries: payroll.entries.map((e) => ({
      id: e.id,
      employeeId: e.employeeId,
      employeeName: `${e.employee.firstName} ${e.employee.lastName}`,
      jobTitle: e.jobTitleSnapshot ?? e.employee.jobTitle ?? "",
      personalId: e.employee.personalId,
      employmentType: e.employmentTypeSnapshot,
      /** High-level personnel — STANDARD-tier viewers get this row masked. */
      salaryConfidential: e.employee.salaryConfidential,
      /** Profile still waiting for Finance to set a salary. */
      salaryPending: e.employee.salaryPending,
      isLocked: e.isLocked,
      expectedWorkingDays: e.expectedWorkingDays,
      expectedRegularHours: e.expectedRegularHours != null ? decimalToPlain(e.expectedRegularHours) : null,
      actualRegularHours: decimalToPlain(e.actualRegularHours),
      paidLeaveHours: decimalToPlain(e.paidLeaveHours),
      sickLeaveHours: decimalToPlain(e.sickLeaveHours),
      unpaidLeaveHours: decimalToPlain(e.unpaidLeaveHours),
      overtimeHours: decimalToPlain(e.overtimeHours),
      weekendHours: decimalToPlain(e.weekendHours),
      holidayHours: decimalToPlain(e.holidayHours),
      nightHours: decimalToPlain(e.nightHours),
      hourlyRate: decimalToPlain(e.hourlyRate),
      regularPay: decimalToPlain(e.regularPay),
      paidLeavePay: decimalToPlain(e.paidLeavePay),
      sickLeavePay: decimalToPlain(e.sickLeavePay),
      unpaidLeaveDeduction: decimalToPlain(e.unpaidLeaveDeduction),
      overtimeAmount: decimalToPlain(e.overtimeAmount),
      holidayAmount: decimalToPlain(e.holidayAmount),
      weekendAmount: decimalToPlain(e.weekendAmount),
      nightAmount: decimalToPlain(e.nightAmount),
      bonuses: decimalToPlain(e.bonuses),
      salaryAdvanceDeduction: decimalToPlain(e.salaryAdvanceDeduction),
      grossSalary: decimalToPlain(e.grossSalary),
      taxableIncome: decimalToPlain(e.taxableIncome),
      pitWithheld: decimalToPlain(e.pitWithheld),
      pensionEmployee: decimalToPlain(e.pensionEmployee),
      pensionEmployer: decimalToPlain(e.pensionEmployer),
      otherDeductions: decimalToPlain(e.otherDeductions),
      employerTotalCost: decimalToPlain(e.employerTotalCost),
      netPay: decimalToPlain(e.netPay),
      manualGrossOverride: e.manualGrossOverride?.toString() ?? null,
      manualNetOverride: e.manualNetOverride?.toString() ?? null,
      manualGrossReason: e.manualGrossReason,
      manualNetReason: e.manualNetReason,
      notes: e.notes,
      paidDays: decimalToPlain(e.paidDays),
      timeClockOwned: clockOwnedEmployeeIds.has(e.employee.id),
      breakdown: jsonSerializableClone(e.calculationBreakdown),
      adjustments: e.adjustments.map((a) => ({
        id: a.id,
        kind: a.kind,
        label: a.label,
        amount: decimalToPlain(a.amount),
      })),
    })),
    snapshot: payroll.snapshot
      ? {
          id: payroll.snapshot.id,
          capturedAt: payroll.snapshot.capturedAt.toISOString(),
          checksum: payroll.snapshot.checksum,
        }
      : null,
    documents: payroll.generatedDocuments.map((d) => ({
      id: d.id,
      kind: d.kind,
      filename: d.filename,
      generatedAt: d.generatedAt.toISOString(),
      employeeId: d.employeeId,
      employeeName: d.employee ? `${d.employee.firstName} ${d.employee.lastName}` : null,
    })),
    atkExports: payroll.atkExports.map((x) => ({
      id: x.id,
      filename: x.filename,
      downloadUrl: x.generatedFileUrl,
      snapshotHashPrefix: x.snapshotHash.slice(0, 12),
      snapshotHash: x.snapshotHash,
      isArchived: x.isArchived,
      generatedAt: x.generatedAt.toISOString(),
      generatedByLabel: x.generatedBy?.displayName?.trim() || x.generatedBy?.email || null,
    })),
    timeline: activities.map((a) => ({
      id: a.id,
      verb: a.verb,
      summary: a.summary,
      occurredAt: a.occurredAt.toISOString(),
      payload: jsonSerializableClone(a.payload),
    })),
    auditTrail: audits.map((a) => ({
      id: a.id,
      action: a.action,
      createdAt: a.createdAt.toISOString(),
      diff: jsonSerializableClone(a.diff),
    })),
    corrections: corrections.map((c) => ({
      id: c.id,
      employeeId: c.employeeId,
      employeeName: `${c.employee.firstName} ${c.employee.lastName}`,
      personalId: c.employee.personalId,
      kind: c.kind,
      amount: decimalToPlain(c.amount),
      reason: c.reason,
      createdAt: c.createdAt.toISOString(),
    })),
  };
}

export async function createPayrollDraft(
  companyId: string,
  year: number,
  month: number,
  actorUserId?: string | null,
  employeeIds?: string[],
): Promise<
  | { ok: true; id: string }
  | { ok: false; code: "DUPLICATE" | "NO_PARAMS" | "INVALID_SELECTION" | "ERROR"; message?: string }
> {
  try {
    const existing = await prisma.payroll.findUnique({
      where: { companyId_year_month: { companyId, year, month } },
    });
    if (existing) return { ok: false, code: "DUPLICATE", message: "Ekziston tashmë një payroll për këtë muaj." };

    const parameterSetId = await resolvePayrollParameterSetIdForMonth(companyId, year, month);
    if (!parameterSetId) return { ok: false, code: "NO_PARAMS", message: "Mungon një set parametrash për këtë periudhë." };

    let validatedIds: string[] = [];
    if (employeeIds && employeeIds.length > 0) {
      const valid = await prisma.employee.findMany({
        where: { companyId, id: { in: employeeIds }, employmentType: "EMPLOYEE" },
        select: { id: true },
      });
      validatedIds = valid.map((v) => v.id);
      if (validatedIds.length !== employeeIds.length) {
        return {
          ok: false,
          code: "INVALID_SELECTION",
          message: "Disa ID nuk janë punonjës të vlefshëm të kësaj kompanie.",
        };
      }
    }

    const payroll = await prisma.payroll.create({
      data: {
        companyId,
        year,
        month,
        status: "DRAFT",
        parameterSetId,
        createdById: actorUserId ?? undefined,
      },
    });

    if (validatedIds.length > 0) {
      await prisma.payrollIncludedEmployee.createMany({
        data: validatedIds.map((employeeId) => ({ payrollId: payroll.id, employeeId })),
      });
    }

    await appendPayrollDomainActivity({
      companyId,
      payrollId: payroll.id,
      verb: "CREATED",
      summary: `Payroll u krijua për ${payrollMonthLabel(year, month)}.`,
      actorUserId,
      payload: { event: PAYROLL_TIMELINE.CREATED },
    });
    await appendPayrollAuditLog({
      companyId,
      payrollId: payroll.id,
      action: "CREATE",
      actorUserId,
      diff: { year, month, employeeIds: validatedIds },
    });

    return { ok: true, id: payroll.id };
  } catch (e) {
    return { ok: false, code: "ERROR", message: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Caps pay at the termination date for anyone who left during the period, so a
 * rebuild pro-rates a leaver instead of paying them a whole month. Callers that
 * know the last working day (the termination workflow) override these.
 */
/**
 * Last day worked this month for everyone leaving in it. `Employee.terminationDate`
 * is only written when a termination is completed, and completion comes after the
 * final payroll — so an approved, not-yet-completed termination supplies its own
 * last working day, or a recalculation would pay the leaver a full month.
 */
async function terminationDayCaps(
  companyId: string,
  employees: Employee[],
  start: Date,
  end: Date,
): Promise<Record<string, Date>> {
  const caps: Record<string, Date> = {};
  const approved = await prisma.termination.findMany({
    where: {
      companyId,
      status: "APPROVED",
      employeeId: { in: employees.map((e) => e.id) },
      lastWorkingDay: { gte: start, lte: end },
    },
    select: { employeeId: true, lastWorkingDay: true },
  });
  for (const t of approved) caps[t.employeeId] = t.lastWorkingDay;
  for (const employee of employees) {
    const left = employee.terminationDate;
    if (left && left >= start && left <= end) caps[employee.id] = left;
  }
  return caps;
}

async function createPayrollEntriesForEmployeesTx(
  tx: Prisma.TransactionClient,
  params: {
    companyId: string;
    payrollId: string;
    payrollYear: number;
    payrollMonth: number;
    employees: Employee[];
    ctx: NonNullable<Awaited<ReturnType<typeof loadPayrollLegislationContext>>>;
    wt: NonNullable<Awaited<ReturnType<typeof resolvePayrollMonthWorkingTime>>>;
    sickPct: string;
    lastWorkingDayByEmployeeId?: Record<string, Date>;
    /** Days actually employed this month, per employee — drives the pro-rata. */
    employmentWindows?: Record<string, EmploymentWindow>;
    entryStatus: PayrollEntryStatus;
    lineOverridesByEmployeeId?: Record<string, Partial<SpreadsheetLineComputationInput>>;
  },
): Promise<{ aggPaidLeaveHrs: number; aggSickLeaveHrs: number; aggUnpaidLeaveHrs: number }> {
  const wd = params.wt.expectedWorkingDays;
  // The full-month figure already excludes weekday public holidays, so a partial
  // window has to exclude them too — otherwise a short month credits a day the
  // denominator removed.
  const holidayIsoDates = new Set(params.wt.weekdayPublicHolidayDates ?? []);
  const { start, end } = periodBoundsUtc(params.payrollYear, params.payrollMonth);
  const days = calendarDaysInMonth(params.payrollYear, params.payrollMonth);

  const calendarSnapshot: PayrollMonthCalendarSnapshot = {
    expectedWorkingDays: params.wt.expectedWorkingDays,
    expectedRegularHours: params.wt.expectedRegularHours,
    hoursPerWorkingDay: params.wt.hoursPerWorkingDay,
    weekdayPublicHolidayDates: params.wt.weekdayPublicHolidayDates,
    overtimeWeeklyThresholdHours: params.wt.overtimeWeeklyThresholdHours,
    overtimeWarningWeeklyHours: params.wt.overtimeWarningWeeklyHours,
    standardWeeklyHours: params.wt.standardWeeklyHours,
    nightWorkPeriodDescription: params.wt.nightWorkPeriodDescription,
  };

  // Resolved once; the snapshot must say where the person worked THIS month,
  // and the name survives even if the department is later renamed or removed.
  const departments = await tx.department.findMany({
    where: { companyId: params.companyId },
    select: { id: true, name: true },
  });
  const departmentNameById = new Map(departments.map((d) => [d.id, d.name]));

  let aggPaidLeaveHrs = 0;
  let aggSickLeaveHrs = 0;
  let aggUnpaidLeaveHrs = 0;

  for (const emp of params.employees) {
    const leaveReqs = await tx.leaveRequest.findMany({
      where: {
        companyId: params.companyId,
        employeeId: emp.id,
        status: "APPROVED",
        affectsPayroll: true,
        AND: [{ startDate: { lte: end } }, { endDate: { gte: start } }],
      },
      select: {
        id: true,
        type: true,
        startDate: true,
        endDate: true,
        isPaid: true,
        affectsPayroll: true,
        subtype: true,
        interruptedByLeaveRequestId: true,
        metricsRuleVersion: true,
        dayPart: true,
      },
    });

    // Orët ditore të PUNONJËSIT (part-time-aware); 0/e pavlefshme → norma e kompanisë.
    const rawDailyH = Math.min(
      new Prisma.Decimal(emp.weeklyHours).div(new Prisma.Decimal(5)).toNumber(),
      Number(params.wt.hoursPerWorkingDay),
    );
    const dailyH =
      Number.isFinite(rawDailyH) && rawDailyH > 0 ? rawDailyH : Number(params.wt.hoursPerWorkingDay);
    const leaveHrs = await approximateLeaveHoursForPayrollMonth({
      companyId: params.companyId,
      requests: leaveReqs,
      monthStart: start,
      monthEnd: end,
      dailyHours: dailyH,
    });

    aggPaidLeaveHrs += leaveHrs.paidLeaveHours;
    aggSickLeaveHrs += leaveHrs.sickLeaveHours;
    aggUnpaidLeaveHrs += leaveHrs.unpaidLeaveHours;

    // Orët mujore të PUNONJËSIT: ditë pune × orët e tij ditore. Për një punonjës
    // 20h/javë kjo është gjysma e muajit të kompanisë — orët e pritura, orët e
    // pushimit dhe emëruesi i normës orare duhet të ndajnë të njëjtën shkallë,
    // përndryshe zbritjet (mjekësore <100%, pa pagesë) nënvlerësohen.
    const empFullMonthHours = wd * dailyH;

    let lineWd = wd;
    let expHoursForLine = empFullMonthHours;
    const lwCap = params.lastWorkingDayByEmployeeId?.[emp.id];
    const employmentWindow = params.employmentWindows?.[emp.id];

    // Pro-rata used to run only when a termination cap existed, so a leaver was
    // pro-rated and a joiner was not — someone hired on the 20th was paid the
    // whole month, and every gap month of a re-hired employee was too. The days
    // now come from the window the person was actually employed, and the
    // termination workflow's own last-working-day still caps it on top.
    if (employmentWindow || lwCap) {
      const capped: EmploymentWindow | undefined = employmentWindow
        ? lwCap
          ? {
              ...employmentWindow,
              segments: employmentWindow.segments
                .map((s) => ({ start: s.start, end: s.end.getTime() < lwCap.getTime() ? s.end : lwCap }))
                .filter((s) => s.start.getTime() <= s.end.getTime()),
            }
          : employmentWindow
        : undefined;

      if (capped) {
        lineWd = Math.max(0, countWorkingDaysInWindow(capped, holidayIsoDates));
      } else if (lwCap) {
        // No window (should not happen, but a payroll line must never guess high).
        const effectiveEnd = lwCap.getTime() < end.getTime() ? lwCap : end;
        const effectiveStart = emp.hireDate.getTime() > start.getTime() ? emp.hireDate : start;
        lineWd = Math.max(0, countWeekdaysInclusiveUtc(effectiveStart, effectiveEnd));
      }
      expHoursForLine = lineWd * dailyH;
    }

    const paid = leaveHrs.paidLeaveHours;
    const sick = leaveHrs.sickLeaveHours;
    const unpaid = leaveHrs.unpaidLeaveHours;
    // Orët pa pagesë mbeten BRENDA orëve të rregullta — motori i zbret një herë si
    // unpaidLeaveDeduction. (Zbritja e mëparshme edhe nga regularPay edhe si deduction
    // e ndëshkonte punonjësin dyfish për çdo orë pa pagesë.)
    const actualReg = Math.max(0, expHoursForLine - paid - sick);

    const lineInput: SpreadsheetLineComputationInput = {
      expectedWorkingDays: lineWd,
      expectedRegularHours: expHoursForLine.toFixed(2),
      actualRegularHours: actualReg.toFixed(2),
      paidLeaveHours: leaveHrs.paidLeaveHours.toFixed(2),
      sickLeaveHours: leaveHrs.sickLeaveHours.toFixed(2),
      unpaidLeaveHours: leaveHrs.unpaidLeaveHours.toFixed(2),
      overtimeHours: "0",
      weekendHours: "0",
      holidayHours: "0",
      nightHours: "0",
      bonuses: "0",
      otherDeductions: "0",
      salaryAdvanceDeduction: "0",
      ...params.lineOverridesByEmployeeId?.[emp.id],
    };

    const calc = computePayrollSpreadsheetLine(
      {
        employmentType: emp.employmentType,
        employerPrimacy: emp.employerPrimacy,
        baseSalaryMonthly: emp.baseSalaryMonthly.toString(),
        compensationBasis: emp.compensationBasis,
        targetNetMonthly: emp.targetNetMonthly?.toString() ?? null,
        hourlyRate: emp.hourlyRate?.toString() ?? null,
        exemptFromMinimumSalary: emp.exemptFromMinimumSalary,
        applyTrust: emp.applyTrust,
        applyTax: emp.applyTax,
      },
      lineInput,
      params.ctx.snapshot,
      params.sickPct,
      {
        // Kalendari i shkallëzuar për punonjësin: emëruesi i normës orare në motor
        // është expectedRegularHours i muajit të PLOTË të punonjësit (88h për 20h/javë),
        // jo i kompanisë me kohë të plotë.
        ...calendarSnapshot,
        expectedRegularHours: empFullMonthHours.toFixed(2),
        hoursPerWorkingDay: String(dailyH),
      },
    );

    if (!calc.ok) {
      // Below-minimum is a WARNING on an ok line now, never an issue here —
      // what remains are genuine computation failures. Name the person.
      const who = `${emp.firstName} ${emp.lastName}`.trim();
      throw new Error(`${who}: ${calc.issues.map((i) => i.message).join("; ")}`);
    }

    const v = calc.value;

    await tx.payrollEntry.create({
      data: {
        payrollId: params.payrollId,
        employeeId: emp.id,
        status: params.entryStatus,
        employmentTypeSnapshot: emp.employmentType,
        employerPrimacySnapshot: emp.employerPrimacy,
        calendarDaysInMonth: days,
        paidDays: new Prisma.Decimal(lineWd),
        jobTitleSnapshot: emp.jobTitle,
        departmentIdSnapshot: emp.departmentId,
        departmentNameSnapshot: emp.departmentId
          ? departmentNameById.get(emp.departmentId) ?? null
          : null,
        compensationBasisSnapshot: emp.compensationBasis,
        contractGrossMonthlySnapshot: emp.baseSalaryMonthly,
        contractNetMonthlySnapshot: emp.targetNetMonthly,
        expectedWorkingDays: lineWd,
        expectedRegularHours: new Prisma.Decimal(lineInput.expectedRegularHours),
        actualRegularHours: new Prisma.Decimal(lineInput.actualRegularHours),
        paidLeaveHours: new Prisma.Decimal(lineInput.paidLeaveHours),
        sickLeaveHours: new Prisma.Decimal(lineInput.sickLeaveHours),
        unpaidLeaveHours: new Prisma.Decimal(lineInput.unpaidLeaveHours),
        overtimeHours: new Prisma.Decimal(lineInput.overtimeHours),
        weekendHours: new Prisma.Decimal(lineInput.weekendHours),
        holidayHours: new Prisma.Decimal(lineInput.holidayHours),
        nightHours: new Prisma.Decimal(lineInput.nightHours),
        hourlyRate: new Prisma.Decimal(v.hourlyRate),
        regularPay: new Prisma.Decimal(v.regularPay),
        paidLeavePay: new Prisma.Decimal(v.paidLeavePay),
        sickLeavePay: new Prisma.Decimal(v.sickLeavePay),
        unpaidLeaveDeduction: new Prisma.Decimal(v.unpaidLeaveDeduction),
        overtimeAmount: new Prisma.Decimal(v.overtimeAmount),
        weekendAmount: new Prisma.Decimal(v.weekendAmount),
        holidayAmount: new Prisma.Decimal(v.holidayAmount),
        nightAmount: new Prisma.Decimal(v.nightAmount),
        bonuses: new Prisma.Decimal(v.bonuses),
        salaryAdvanceDeduction: new Prisma.Decimal(v.salaryAdvanceDeduction),
        grossSalary: new Prisma.Decimal(v.grossSalary),
        taxableIncome: new Prisma.Decimal(v.taxableIncome),
        pitWithheld: new Prisma.Decimal(v.pitWithheld),
        pensionEmployee: new Prisma.Decimal(v.pensionEmployee),
        pensionEmployer: new Prisma.Decimal(v.pensionEmployer),
        otherDeductions: new Prisma.Decimal(v.otherDeductions),
        netPay: new Prisma.Decimal(v.netPay),
        employerTotalCost: new Prisma.Decimal(v.employerTotalCost),
        calculationBreakdown: payrollCalculationBreakdownAsJson({
          ...(v.breakdown as Record<string, unknown>),
          terminationPartialMonth: lwCap ? true : undefined,
        }),
        otherEmployerCosts: new Prisma.Decimal(0),
      },
    });
  }

  return { aggPaidLeaveHrs, aggSickLeaveHrs, aggUnpaidLeaveHrs };
}

/** Recalculate payroll rows for a subset of employees without wiping the entire payroll. */
export async function recalculatePayrollEntriesForEmployees(params: {
  companyId: string;
  payrollId: string;
  employeeIds: string[];
  lastWorkingDayByEmployeeId?: Record<string, Date>;
  entryStatus?: PayrollEntryStatus;
  actorUserId?: string | null;
  /** When false, skip updating payroll shell expected hours/days (used for partial runs). Default false. */
  updatePayrollAggregateMeta?: boolean;
  lineOverridesByEmployeeId?: Record<string, Partial<SpreadsheetLineComputationInput>>;
  /**
   * Optimistic guard: entry `updatedAt` per employee siç u lexua nga thirrësi. Rikontrollohet
   * BRENDA transaksionit — nëse rreshti është ndryshuar ndërkohë (p.sh. një edit i njëkohshëm
   * në spreadsheet), ripëllogaritja ndalet në vend që të mbishkruajë ndryshimin.
   */
  guardEntryUpdatedAtByEmployeeId?: Record<string, Date>;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const employeeIds = [...new Set(params.employeeIds)].filter(Boolean);
  if (employeeIds.length === 0) {
    return { ok: false, error: "Lista e punonjësve është bosh." };
  }

  const payroll = await prisma.payroll.findFirst({
    where: { id: params.payrollId, companyId: params.companyId },
  });
  if (!payroll) return { ok: false, error: "Payroll nuk u gjet." };
  if (payroll.status !== "DRAFT") {
    return { ok: false, error: "Ripëllogaritja lejohet vetëm për payroll në DRAFT." };
  }

  const ctx = await loadPayrollLegislationContext(params.companyId, payroll.year, payroll.month);
  if (!ctx) return { ok: false, error: "Nuk mund të ngarkohen parametrat për këtë periudhë." };

  const settingsRow = await prisma.payrollSettings.findUnique({ where: { companyId: params.companyId } });
  const sickPct = statutorySickLeavePayPercent(settingsRow?.sickLeavePayPercent.toString());

  const wt = await resolvePayrollMonthWorkingTime(params.companyId, payroll.year, payroll.month);
  if (!wt) return { ok: false, error: "Nuk mund të ngarkohet kalendari i punës nga PayrollSettings." };

  const { start, end } = periodBoundsUtc(payroll.year, payroll.month);

  const picked = await findEmployeesEligibleForPayrollMonth(params.companyId, payroll.year, payroll.month, start, end);
  if (!picked.ok) return { ok: false, error: picked.error };

  const inclusion = await prisma.payrollIncludedEmployee.findMany({
    where: { payrollId: params.payrollId },
    select: { employeeId: true },
  });
  const inclSet = new Set(inclusion.map((i) => i.employeeId));

  const eligibleFiltered = picked.employees.filter((e) => inclSet.size === 0 || inclSet.has(e.id));
  const idSet = new Set(eligibleFiltered.map((e) => e.id));
  for (const id of employeeIds) {
    if (!idSet.has(id)) {
      return {
        ok: false,
        error:
          "Një ose më shumë punonjës nuk janë të përfshirë në këtë payroll ose nuk janë të përshtatshëm (status / data punësimit).",
      };
    }
  }

  const employees = eligibleFiltered.filter((e) => employeeIds.includes(e.id));
  const entryStatus = params.entryStatus ?? "FINAL";
  const leaverCaps = await terminationDayCaps(params.companyId, employees, start, end);

  let leaveTotals = { aggPaidLeaveHrs: 0, aggSickLeaveHrs: 0, aggUnpaidLeaveHrs: 0 };

  try {
    await prisma.$transaction(async (tx) => {
      // Rikontroll statusi BRENDA transaksionit — payroll-i mund të jetë kaluar në
      // shqyrtim/miratim midis kontrollit të mësipërm dhe këtij transaksioni.
      const fresh = await tx.payroll.findUnique({
        where: { id: params.payrollId },
        select: { status: true },
      });
      if (!fresh || fresh.status !== "DRAFT") {
        throw new Error("Payroll nuk është më në DRAFT — ripëllogaritja u ndal.");
      }

      if (params.guardEntryUpdatedAtByEmployeeId) {
        for (const [employeeId, expectedUpdatedAt] of Object.entries(params.guardEntryUpdatedAtByEmployeeId)) {
          const cur = await tx.payrollEntry.findUnique({
            where: { payrollId_employeeId: { payrollId: params.payrollId, employeeId } },
            select: { updatedAt: true },
          });
          if (!cur || cur.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
            throw new Error(
              "Rreshti u ndryshua nga një veprim tjetër gjatë sinkronizimit — provoni sërish.",
            );
          }
        }
      }

      await tx.payrollEntry.deleteMany({
        where: { payrollId: params.payrollId, employeeId: { in: employeeIds } },
      });

      leaveTotals = await createPayrollEntriesForEmployeesTx(tx, {
        companyId: params.companyId,
        payrollId: params.payrollId,
        payrollYear: payroll.year,
        payrollMonth: payroll.month,
        employees,
        ctx,
        wt,
        sickPct,
        lastWorkingDayByEmployeeId: {
          ...leaverCaps,
          ...(params.lastWorkingDayByEmployeeId ?? {}),
        },
        entryStatus,
        employmentWindows: picked.windows,
        lineOverridesByEmployeeId: params.lineOverridesByEmployeeId,
      });

      if (params.updatePayrollAggregateMeta) {
        await tx.payroll.update({
          where: { id: params.payrollId },
          data: {
            parameterSetId: ctx.parameterSetId,
            expectedWorkingDays: wt.expectedWorkingDays,
            expectedRegularHours: new Prisma.Decimal(wt.expectedRegularHours),
          },
        });
      }
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: msg };
  }

  await recordLeavePayrollRegenerationLeaveAudit({
    companyId: params.companyId,
    payrollId: params.payrollId,
    actorUserId: params.actorUserId,
    headcount: employees.length,
    payrollYear: payroll.year,
    payrollMonth: payroll.month,
    leaveTotals: {
      paidLeaveHours: leaveTotals.aggPaidLeaveHrs,
      sickLeaveHours: leaveTotals.aggSickLeaveHrs,
      unpaidLeaveHours: leaveTotals.aggUnpaidLeaveHrs,
    },
  });

  return { ok: true };
}

/**
 * Drops the payroll's employee restriction so the month covers every eligible
 * employee again, then rebuilds it.
 *
 * A payroll can be limited to a chosen list; until this existed the limit could
 * only be set, never lifted, which left months stuck showing a subset.
 */
export async function includeAllEmployeesInPayroll(
  companyId: string,
  payrollId: string,
  actorUserId?: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const payroll = await prisma.payroll.findFirst({
    where: { id: payrollId, companyId },
    select: { id: true, status: true, year: true, month: true },
  });
  if (!payroll) return { ok: false, error: "Payroll nuk u gjet." };
  if (payroll.status !== "DRAFT") {
    return { ok: false, error: "Ndryshimi i listës lejohet vetëm për payroll në DRAFT." };
  }

  const removed = await prisma.payrollIncludedEmployee.deleteMany({ where: { payrollId } });
  if (removed.count === 0) {
    return { ok: false, error: "Ky payroll nuk ka kufizim punonjësish — përfshin të gjithë të përshtatshmit." };
  }

  await appendPayrollDomainActivity({
    companyId,
    payrollId,
    verb: "UPDATED",
    summary: `U hoq kufizimi i punonjësve (${removed.count}); payroll-i përfshin të gjithë të përshtatshmit.`,
    actorUserId,
  });

  return regeneratePayrollEntriesAndCalculate(companyId, payrollId, actorUserId);
}

export async function regeneratePayrollEntriesAndCalculate(
  companyId: string,
  payrollId: string,
  actorUserId?: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const payroll = await prisma.payroll.findFirst({
    where: { id: payrollId, companyId },
  });
  if (!payroll) return { ok: false, error: "Payroll nuk u gjet." };
  if (payroll.status !== "DRAFT") {
    return { ok: false, error: "Ripëllogaritja lejohet vetëm për payroll në DRAFT." };
  }

  const ctx = await loadPayrollLegislationContext(companyId, payroll.year, payroll.month);
  if (!ctx) return { ok: false, error: "Nuk mund të ngarkohen parametrat për këtë periudhë." };

  const settingsRow = await prisma.payrollSettings.findUnique({ where: { companyId } });
  const sickPct = statutorySickLeavePayPercent(settingsRow?.sickLeavePayPercent.toString());

  const wt = await resolvePayrollMonthWorkingTime(companyId, payroll.year, payroll.month);
  if (!wt) return { ok: false, error: "Nuk mund të ngarkohet kalendari i punës nga PayrollSettings." };

  const { start, end } = periodBoundsUtc(payroll.year, payroll.month);

  const picked = await findEmployeesEligibleForPayrollMonth(companyId, payroll.year, payroll.month, start, end);
  if (!picked.ok) return { ok: false, error: picked.error };

  const inclusion = await prisma.payrollIncludedEmployee.findMany({
    where: { payrollId },
    select: { employeeId: true },
  });
  const inclSet = new Set(inclusion.map((i) => i.employeeId));

  const employees = picked.employees.filter((e) => inclSet.size === 0 || inclSet.has(e.id));
  const leaverCaps = await terminationDayCaps(companyId, employees, start, end);

  // The rebuild below deletes every entry first. Refuse rather than empty a draft
  // that cannot be repopulated — that silently destroyed calculated lines.
  if (employees.length === 0) {
    return {
      ok: false,
      error:
        inclSet.size > 0
          ? "Ky payroll është i kufizuar te një listë punonjësish që nuk janë më të përshtatshëm për këtë muaj. Rreshtat ekzistues nuk u prekën. Hiqni kufizimin ose krijoni payroll të ri për muajin."
          : "Nuk u gjet asnjë punonjës i përshtatshëm për këtë muaj. Rreshtat ekzistues nuk u prekën.",
    };
  }

  let aggPaidLeaveHrs = 0;
  let aggSickLeaveHrs = 0;
  let aggUnpaidLeaveHrs = 0;

  try {
    await prisma.$transaction(async (tx) => {
      await tx.payrollEntry.deleteMany({ where: { payrollId } });

      const totals = await createPayrollEntriesForEmployeesTx(tx, {
        companyId,
        payrollId,
        payrollYear: payroll.year,
        payrollMonth: payroll.month,
        employees,
        ctx,
        wt,
        sickPct,
        lastWorkingDayByEmployeeId: leaverCaps,
        employmentWindows: picked.windows,
        entryStatus: "FINAL",
      });
      aggPaidLeaveHrs = totals.aggPaidLeaveHrs;
      aggSickLeaveHrs = totals.aggSickLeaveHrs;
      aggUnpaidLeaveHrs = totals.aggUnpaidLeaveHrs;

      await tx.payroll.update({
        where: { id: payrollId },
        data: {
          parameterSetId: ctx.parameterSetId,
          expectedWorkingDays: wt.expectedWorkingDays,
          expectedRegularHours: new Prisma.Decimal(wt.expectedRegularHours),
        },
      });
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: msg };
  }

  await recordLeavePayrollRegenerationLeaveAudit({
    companyId,
    payrollId,
    actorUserId,
    headcount: employees.length,
    payrollYear: payroll.year,
    payrollMonth: payroll.month,
    leaveTotals: {
      paidLeaveHours: aggPaidLeaveHrs,
      sickLeaveHours: aggSickLeaveHrs,
      unpaidLeaveHours: aggUnpaidLeaveHrs,
    },
  });

  await clearPayrollValidation(payrollId);

  return { ok: true };
}

/**
 * Validation describes the rows as they were when it ran. Rebuilding or editing
 * them invalidates it, so the flag is cleared — otherwise the workflow would go
 * on offering "Mirato" on the strength of checks that no longer apply.
 */
async function clearPayrollValidation(payrollId: string): Promise<void> {
  await prisma.payroll
    .updateMany({
      where: { id: payrollId, status: "DRAFT", NOT: { validatedAt: null } },
      data: { validatedAt: null, validationWarnings: Prisma.DbNull },
    })
    .catch(() => {});
}

export async function reviewPayrollExplicit(
  companyId: string,
  payrollId: string,
  actorUserId?: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const payroll = await prisma.payroll.findFirst({ where: { id: payrollId, companyId } });
  if (!payroll) return { ok: false, error: "Payroll nuk u gjet." };
  if (payroll.status !== "DRAFT") return { ok: false, error: "Vetëm payroll-i në DRAFT kalon në REVIEWED manualisht." };
  // Valido first — this was the side door around the check in approvePayroll:
  // DRAFT→REVIEWED here, then approve accepts REVIEWED without ever validating.
  // clearPayrollValidation wipes validatedAt on any edit, so the gate is real.
  if (payroll.validatedAt == null) {
    return { ok: false, error: "Ekzekutoni «Valido» para se ta shënoni si të shqyrtuar." };
  }

  await prisma.payroll.update({
    where: { id: payrollId },
    data: {
      status: "REVIEWED",
      reviewedAt: new Date(),
      reviewedById: actorUserId ?? undefined,
    },
  });

  await appendPayrollDomainActivity({
    companyId,
    payrollId,
    verb: "UPDATED",
    summary: "Payroll u shënua si i shqyrtuar.",
    actorUserId,
    payload: { event: PAYROLL_TIMELINE.REVIEWED },
  });

  return { ok: true };
}

export async function approvePayroll(
  companyId: string,
  payrollId: string,
  actorUserId?: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const payroll = await prisma.payroll.findFirst({
    where: { id: payrollId, companyId },
    include: { _count: { select: { entries: true } } },
  });
  if (!payroll) return { ok: false, error: "Payroll nuk u gjet." };
  // The workflow now runs DRAFT → APPROVED directly. REVIEWED is still accepted
  // so payrolls that entered that state under the old chain can still move on.
  if (payroll.status !== "DRAFT" && payroll.status !== "REVIEWED") {
    return { ok: false, error: "Miratimi kërkon payroll në draft." };
  }
  if (payroll._count.entries === 0) return { ok: false, error: "S’ka rreshta pagë për të miratuar." };
  // Valido-before-Mirato was client-side folklore until now: the detail page
  // enforced it in the button gating while this service accepted any DRAFT.
  // REVIEWED rows are exempt — legacy periods predate the validation step.
  if (payroll.status === "DRAFT" && payroll.validatedAt == null) {
    return { ok: false, error: "Ekzekutoni «Valido» para miratimit." };
  }

  await prisma.payroll.update({
    where: { id: payrollId },
    data: {
      status: "APPROVED",
      approvedAt: new Date(),
      approvedById: actorUserId ?? undefined,
    },
  });

  await appendPayrollDomainActivity({
    companyId,
    payrollId,
    verb: "APPROVED",
    summary: "Payroll u miratua për kyçje.",
    actorUserId,
    payload: { event: PAYROLL_TIMELINE.APPROVED },
  });
  await appendPayrollAuditLog({
    companyId,
    payrollId,
    action: "APPROVE",
    actorUserId,
  });

  return { ok: true };
}

export async function lockPayrollWithSnapshot(
  companyId: string,
  payrollId: string,
  actorUserId?: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const payroll = await prisma.payroll.findFirst({
    where: { id: payrollId, companyId },
    include: {
      entries: {
        include: {
          employee: { select: { id: true, firstName: true, lastName: true, personalId: true } },
          adjustments: true,
        },
      },
      company: { select: { legalName: true, tradeName: true } },
    },
  });

  if (!payroll) return { ok: false, error: "Payroll nuk u gjet." };
  if (payroll.status !== "APPROVED") return { ok: false, error: "Kyçja kërkon status APPROVED." };

  const payload = {
    version: 1 as const,
    capturedAt: new Date().toISOString(),
    payroll: {
      id: payroll.id,
      year: payroll.year,
      month: payroll.month,
      currency: payroll.currency,
      company: payroll.company.tradeName ?? payroll.company.legalName,
    },
    entries: payroll.entries.map((e) => ({
      employeeId: e.employeeId,
      name: `${e.employee.firstName} ${e.employee.lastName}`,
      personalId: e.employee.personalId,
      grossSalary: e.grossSalary.toString(),
      netPay: e.netPay.toString(),
      taxableIncome: e.taxableIncome.toString(),
      pitWithheld: e.pitWithheld.toString(),
      pensionEmployee: e.pensionEmployee.toString(),
      pensionEmployer: e.pensionEmployer.toString(),
      bonuses: e.bonuses.toString(),
      otherDeductions: e.otherDeductions.toString(),
      breakdown: jsonSerializableClone(e.calculationBreakdown),
      adjustments: e.adjustments.map((a) => ({
        kind: a.kind,
        label: a.label,
        amount: a.amount.toString(),
      })),
    })),
  };

  const pdfRes = await generatePayrollPdfArtifacts({ companyId, payrollId, actorUserId });
  if (!pdfRes.ok) return pdfRes;

  await prisma.$transaction(async (tx) => {
    await tx.payrollSnapshot.create({
      data: {
        payrollId,
        companyId,
        capturedByUserId: actorUserId ?? undefined,
        payload: payload as object,
      },
    });

    await tx.payrollEntry.updateMany({
      where: { payrollId },
      data: { isLocked: true },
    });

    await tx.payroll.update({
      where: { id: payrollId },
      data: {
        status: "LOCKED",
        lockedAt: new Date(),
        lockedById: actorUserId ?? undefined,
      },
    });
  });

  await appendPayrollDomainActivity({
    companyId,
    payrollId,
    verb: "LOCKED",
    summary: "Payroll u kyç dhe snapshot-i u ruajt.",
    actorUserId,
    payload: { event: PAYROLL_TIMELINE.LOCKED },
  });
  await appendPayrollAuditLog({
    companyId,
    payrollId,
    action: "LOCK",
    actorUserId,
  });

  return { ok: true };
}

export async function archivePayroll(
  companyId: string,
  payrollId: string,
  actorUserId?: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const payroll = await prisma.payroll.findFirst({ where: { id: payrollId, companyId } });
  if (!payroll) return { ok: false, error: "Payroll nuk u gjet." };
  if (payroll.status !== "LOCKED") return { ok: false, error: "Arkivimi kërkon payroll të kyçur." };

  await prisma.payroll.update({
    where: { id: payrollId },
    data: {
      status: "ARCHIVED",
      archivedAt: new Date(),
      archivedById: actorUserId ?? undefined,
    },
  });

  await appendPayrollDomainActivity({
    companyId,
    payrollId,
    verb: "ARCHIVED",
    summary: "Payroll u arkivua.",
    actorUserId,
    payload: { event: PAYROLL_TIMELINE.ARCHIVED },
  });

  return { ok: true };
}

export type PayrollEntrySpreadsheetPatch = {
  bonuses?: string;
  otherDeductions?: string;
  salaryAdvanceDeduction?: string;
  actualRegularHours?: string;
  paidLeaveHours?: string;
  sickLeaveHours?: string;
  unpaidLeaveHours?: string;
  overtimeHours?: string;
  weekendHours?: string;
  holidayHours?: string;
  nightHours?: string;
  /**
   * Uplift-only stacked hours (multiplier − 1). Written by the time-clock sync;
   * the spreadsheet has no cell for them, so hand edits leave them untouched.
   */
  overtimeStackHours?: string;
  nightStackHours?: string;
  manualGrossOverride?: string | null;
  manualNetOverride?: string | null;
  manualGrossReason?: string | null;
  manualNetReason?: string | null;
  notes?: string | null;
};

export async function updatePayrollEntryAmounts(
  companyId: string,
  entryId: string,
  patch: PayrollEntrySpreadsheetPatch,
  actorUserId?: string | null,
  options?: { expectedUpdatedAt?: Date },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const entry = await prisma.payrollEntry.findFirst({
    where: { id: entryId, payroll: { companyId } },
    include: { payroll: true, employee: true },
  });

  if (!entry) return { ok: false, error: "Rreshti nuk u gjet." };
  if (
    options?.expectedUpdatedAt &&
    entry.updatedAt.getTime() !== options.expectedUpdatedAt.getTime()
  ) {
    return {
      ok: false,
      error: "Rreshti u ndryshua nga një veprim tjetër gjatë sinkronizimit — provoni sërish.",
    };
  }
  const notEditable = payrollNotEditableMessage(entry.payroll.status);
  if (notEditable) return { ok: false, error: notEditable };

  try {
  const grossOv =
    patch.manualGrossOverride !== undefined ? patch.manualGrossOverride : entry.manualGrossOverride?.toString() ?? null;
  const netOv =
    patch.manualNetOverride !== undefined ? patch.manualNetOverride : entry.manualNetOverride?.toString() ?? null;
  const grossReason =
    patch.manualGrossReason !== undefined ? patch.manualGrossReason : entry.manualGrossReason ?? null;
  const netReason = patch.manualNetReason !== undefined ? patch.manualNetReason : entry.manualNetReason ?? null;

  if (grossOv != null && grossOv.trim() !== "" && !(grossReason?.trim())) {
    return { ok: false, error: "Mbivendosja e bruto kërkon arsye." };
  }
  if (netOv != null && netOv.trim() !== "" && !(netReason?.trim())) {
    return { ok: false, error: "Mbivendosja e neto kërkon arsye." };
  }

  const ctx = await loadPayrollLegislationContext(companyId, entry.payroll.year, entry.payroll.month);
  if (!ctx) return { ok: false, error: "Nuk mund të ngarkohen parametrat." };

  const settingsRow = await prisma.payrollSettings.findUnique({ where: { companyId } });
  const sickPct = statutorySickLeavePayPercent(settingsRow?.sickLeavePayPercent.toString());

  const wt = await resolvePayrollMonthWorkingTime(companyId, entry.payroll.year, entry.payroll.month);
  if (!wt) return { ok: false, error: "Nuk mund të ngarkohet kalendari i punës nga PayrollSettings." };

  // Rreshti mban orët/ditët e veta të pritura (pro-rata për muaj të pjesshëm — largim
  // ose punësim mes muajit); kalendari mban muajin e PLOTË TË PUNONJËSIT (ditë pune ×
  // orët e tij ditore, part-time-aware), i cili shërben si emërues i normës orare në
  // motor — i njëjti shkallëzim si rruga e krijimit. Mos i përzie: preferimi i nivelit
  // payroll këtu e rikthente një rresht të pjesshëm/part-time në muaj të plotë të
  // kompanisë me çdo edit qelize.
  const fullMonthWd = entry.payroll.expectedWorkingDays ?? wt.expectedWorkingDays;
  const rawDailyH = Math.min(
    new Prisma.Decimal(entry.employee.weeklyHours).div(new Prisma.Decimal(5)).toNumber(),
    Number(wt.hoursPerWorkingDay),
  );
  const dailyH =
    Number.isFinite(rawDailyH) && rawDailyH > 0 ? rawDailyH : Number(wt.hoursPerWorkingDay);
  const fullMonthHours = (fullMonthWd * dailyH).toFixed(2);

  /**
   * The stored expected hours are a snapshot from the moment the payroll was
   * drafted. A termination recorded AFTER drafting never reached that
   * snapshot, so a leaver's row still expected a full month — the engine then
   * saw no partial period and enforced the monthly minimum against lawful
   * pro-rata pay. Re-derive the employment window fresh on every recalc; the
   * row can only shrink toward the real window, never grow past its snapshot.
   */
  const monthStart = new Date(Date.UTC(entry.payroll.year, entry.payroll.month - 1, 1));
  const monthEnd = new Date(Date.UTC(entry.payroll.year, entry.payroll.month, 0, 23, 59, 59, 999));
  const freshWindows = await resolveEmploymentWindowsForEmployees(
    companyId,
    [entry.employee],
    monthStart,
    monthEnd,
  );
  const freshWindow = freshWindows[entry.employeeId];

  /**
   * The Largimet workflow knows the last working day BEFORE the employee row
   * is formally terminated — creation caps by it, so recalc must too, or a
   * leaver whose outcome is not yet applied keeps a full-month expectation.
   */
  const activeTermination = await prisma.termination.findFirst({
    where: {
      companyId,
      employeeId: entry.employeeId,
      status: { not: "CANCELLED" },
      lastWorkingDay: { gte: monthStart, lte: monthEnd },
    },
    orderBy: { lastWorkingDay: "desc" },
    select: { lastWorkingDay: true },
  });
  const lwCap = activeTermination?.lastWorkingDay ?? null;

  const snapshotWd = entry.expectedWorkingDays
    ? Number(entry.expectedWorkingDays)
    : fullMonthWd;
  let wd: number = Number.isFinite(snapshotWd) ? snapshotWd : fullMonthWd;
  const holidaySet = new Set(wt.weekdayPublicHolidayDates ?? []);
  if (freshWindow?.employed) {
    const capped: EmploymentWindow = lwCap
      ? {
          ...freshWindow,
          segments: freshWindow.segments
            .map((seg) => ({
              start: seg.start,
              end: seg.end.getTime() < lwCap.getTime() ? seg.end : lwCap,
            }))
            .filter((seg) => seg.start.getTime() <= seg.end.getTime()),
        }
      : freshWindow;
    const freshWd = Math.max(0, countWorkingDaysInWindow(capped, holidaySet));
    if (freshWd < wd) wd = freshWd;
  } else if (lwCap) {
    const effectiveStart =
      entry.employee.hireDate.getTime() > monthStart.getTime()
        ? entry.employee.hireDate
        : monthStart;
    const cappedWd = Math.max(
      0,
      countWorkingDaysInWindow(
        { employed: true, partial: true, segments: [{ start: effectiveStart, end: lwCap }] },
        holidaySet,
      ),
    );
    if (cappedWd < wd) wd = cappedWd;
  }
  const expHours =
    wd !== snapshotWd || entry.expectedRegularHours == null
      ? (wd * dailyH).toFixed(2)
      : entry.expectedRegularHours.toString();

  const calendarSnapshot: PayrollMonthCalendarSnapshot = {
    expectedWorkingDays: fullMonthWd,
    expectedRegularHours: fullMonthHours,
    hoursPerWorkingDay: String(dailyH),
    weekdayPublicHolidayDates: wt.weekdayPublicHolidayDates,
    overtimeWeeklyThresholdHours: wt.overtimeWeeklyThresholdHours,
    overtimeWarningWeeklyHours: wt.overtimeWarningWeeklyHours,
    standardWeeklyHours: wt.standardWeeklyHours,
    nightWorkPeriodDescription: wt.nightWorkPeriodDescription,
  };

  const pick = (p: string | undefined, d: Prisma.Decimal) => (p !== undefined ? p : d.toString());

  const lineInput: SpreadsheetLineComputationInput = {
    expectedWorkingDays: wd,
    expectedRegularHours: expHours,
    actualRegularHours: pick(patch.actualRegularHours, entry.actualRegularHours),
    paidLeaveHours: pick(patch.paidLeaveHours, entry.paidLeaveHours),
    sickLeaveHours: pick(patch.sickLeaveHours, entry.sickLeaveHours),
    unpaidLeaveHours: pick(patch.unpaidLeaveHours, entry.unpaidLeaveHours),
    overtimeHours: pick(patch.overtimeHours, entry.overtimeHours),
    weekendHours: pick(patch.weekendHours, entry.weekendHours),
    holidayHours: pick(patch.holidayHours, entry.holidayHours),
    nightHours: pick(patch.nightHours, entry.nightHours),
    overtimeStackHours: pick(patch.overtimeStackHours, entry.overtimeStackHours),
    nightStackHours: pick(patch.nightStackHours, entry.nightStackHours),
    bonuses: pick(patch.bonuses, entry.bonuses),
    otherDeductions: pick(patch.otherDeductions, entry.otherDeductions),
    salaryAdvanceDeduction: pick(patch.salaryAdvanceDeduction, entry.salaryAdvanceDeduction),
    manualGrossOverride: grossOv != null && grossOv.trim() !== "" ? grossOv : null,
    manualNetOverride: netOv != null && netOv.trim() !== "" ? netOv : null,
  };

  const emp = entry.employee;
  const calc = computePayrollSpreadsheetLine(
    {
      employmentType: emp.employmentType,
      employerPrimacy: emp.employerPrimacy,
      baseSalaryMonthly: emp.baseSalaryMonthly.toString(),
      compensationBasis: emp.compensationBasis,
      targetNetMonthly: emp.targetNetMonthly?.toString() ?? null,
      hourlyRate: emp.hourlyRate?.toString() ?? null,
      exemptFromMinimumSalary: emp.exemptFromMinimumSalary,
      applyTrust: emp.applyTrust,
      applyTax: emp.applyTax,
    },
    lineInput,
    ctx.snapshot,
    sickPct,
    calendarSnapshot,
  );

  if (!calc.ok) {
    // Below-minimum is a WARNING on an ok line now, never an issue here.
    return { ok: false, error: calc.issues.map((i) => i.message).join("; ") };
  }

  const v = calc.value;

  // Ruaj shënuesin e muajit të pjesshëm — motori nuk e emeton, por sinkronizimi i
  // pushimeve mbështetet tek ai për të rimbajtur kufirin e largimit.
  const prevBreakdown = entry.calculationBreakdown as { terminationPartialMonth?: unknown } | null;
  let breakdownPlain: object;
  try {
    breakdownPlain = payrollCalculationBreakdownAsJson({
      ...(v.breakdown as Record<string, unknown>),
      ...(prevBreakdown?.terminationPartialMonth === true ? { terminationPartialMonth: true } : {}),
    });
  } catch {
    return { ok: false, error: "Rezultati i llogaritjes nuk mund të ruhet (serializim JSON)." };
  }

  const updateData: Prisma.PayrollEntryUpdateManyMutationInput = {
      expectedWorkingDays: wd,
      expectedRegularHours: new Prisma.Decimal(expHours),
      actualRegularHours: new Prisma.Decimal(lineInput.actualRegularHours),
      paidLeaveHours: new Prisma.Decimal(lineInput.paidLeaveHours),
      sickLeaveHours: new Prisma.Decimal(lineInput.sickLeaveHours),
      unpaidLeaveHours: new Prisma.Decimal(lineInput.unpaidLeaveHours),
      overtimeHours: new Prisma.Decimal(lineInput.overtimeHours),
      weekendHours: new Prisma.Decimal(lineInput.weekendHours),
      holidayHours: new Prisma.Decimal(lineInput.holidayHours),
      nightHours: new Prisma.Decimal(lineInput.nightHours),
      overtimeStackHours: new Prisma.Decimal(lineInput.overtimeStackHours ?? "0"),
      nightStackHours: new Prisma.Decimal(lineInput.nightStackHours ?? "0"),
      hourlyRate: new Prisma.Decimal(v.hourlyRate),
      regularPay: new Prisma.Decimal(v.regularPay),
      paidLeavePay: new Prisma.Decimal(v.paidLeavePay),
      sickLeavePay: new Prisma.Decimal(v.sickLeavePay),
      unpaidLeaveDeduction: new Prisma.Decimal(v.unpaidLeaveDeduction),
      overtimeAmount: new Prisma.Decimal(v.overtimeAmount),
      weekendAmount: new Prisma.Decimal(v.weekendAmount),
      holidayAmount: new Prisma.Decimal(v.holidayAmount),
      nightAmount: new Prisma.Decimal(v.nightAmount),
      bonuses: new Prisma.Decimal(v.bonuses),
      salaryAdvanceDeduction: new Prisma.Decimal(v.salaryAdvanceDeduction),
      grossSalary: new Prisma.Decimal(v.grossSalary),
      taxableIncome: new Prisma.Decimal(v.taxableIncome),
      pitWithheld: new Prisma.Decimal(v.pitWithheld),
      pensionEmployee: new Prisma.Decimal(v.pensionEmployee),
      pensionEmployer: new Prisma.Decimal(v.pensionEmployer),
      otherDeductions: new Prisma.Decimal(v.otherDeductions),
      netPay: new Prisma.Decimal(v.netPay),
      employerTotalCost: new Prisma.Decimal(v.employerTotalCost),
      calculationBreakdown: breakdownPlain,
      manualGrossOverride:
        grossOv != null && grossOv.trim() !== "" ? new Prisma.Decimal(grossOv) : null,
      manualNetOverride: netOv != null && netOv.trim() !== "" ? new Prisma.Decimal(netOv) : null,
      manualGrossReason: grossReason ?? null,
      manualNetReason: netReason ?? null,
      notes: patch.notes !== undefined ? patch.notes : entry.notes,
  };

  if (options?.expectedUpdatedAt) {
    const guarded = await prisma.payrollEntry.updateMany({
      where: { id: entryId, updatedAt: options.expectedUpdatedAt },
      data: updateData,
    });
    if (guarded.count !== 1) {
      return {
        ok: false,
        error: "Rreshti u ndryshua nga një veprim tjetër gjatë sinkronizimit — provoni sërish.",
      };
    }
  } else {
    await prisma.payrollEntry.update({
      where: { id: entryId },
      data: updateData,
    });
  }

  await appendPayrollAuditLog({
    companyId,
    payrollId: entry.payrollId,
    action: "UPDATE_ENTRY",
    actorUserId,
    diff: { entryId, patch },
  });

  await clearPayrollValidation(entry.payrollId);

  return { ok: true };
  } catch (e) {
    console.error("[updatePayrollEntryAmounts]", e);
    const msg = e instanceof Error ? e.message : "Gabim i papritur gjatë llogaritjes ose ruajtjes.";
    return { ok: false, error: msg };
  }
}

export async function patchPayrollEntriesBulk(
  companyId: string,
  payrollId: string,
  rows: { entryId: string; patch: PayrollEntrySpreadsheetPatch }[],
  actorUserId?: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const payroll = await prisma.payroll.findFirst({ where: { id: payrollId, companyId } });
  if (!payroll) return { ok: false, error: "Payroll nuk u gjet." };
  const bulkNotEditable = payrollNotEditableMessage(payroll.status);
  if (bulkNotEditable) return { ok: false, error: bulkNotEditable };

  for (const row of rows) {
    const belongs = await prisma.payrollEntry.findFirst({
      where: { id: row.entryId, payrollId },
      select: { id: true },
    });
    if (!belongs) {
      return { ok: false, error: "Një rresht nuk i përket këtij payroll-i." };
    }
    const res = await updatePayrollEntryAmounts(companyId, row.entryId, row.patch, actorUserId);
    if (!res.ok) return res;
  }

  return { ok: true };
}

export async function returnPayrollReviewToDraft(
  companyId: string,
  payrollId: string,
  actorUserId?: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const payroll = await prisma.payroll.findFirst({ where: { id: payrollId, companyId } });
  if (!payroll) return { ok: false, error: "Payroll nuk u gjet." };
  /**
   * "Kthehu" reaches back from every step before the freeze. Locking writes a
   * compliance snapshot, so LOCKED and ARCHIVED are deliberately one-way.
   */
  if (payroll.status !== "REVIEWED" && payroll.status !== "APPROVED") {
    return { ok: false, error: "Kthimi lejohet vetëm para kyçjes së payroll-it." };
  }

  await prisma.payroll.update({
    where: { id: payrollId },
    data: {
      status: "DRAFT",
      reviewedAt: null,
      reviewedById: null,
      // Undoing an approval must also clear who approved it and when.
      approvedAt: null,
      approvedById: null,
    },
  });

  await appendPayrollDomainActivity({
    companyId,
    payrollId,
    verb: "UPDATED",
    summary: "Payroll u kthye në DRAFT për redaktim.",
    actorUserId,
  });
  await appendPayrollAuditLog({
    companyId,
    payrollId,
    action: "RETURN_TO_DRAFT",
    actorUserId,
  });

  return { ok: true };
}

export async function validatePayrollSpreadsheet(
  companyId: string,
  payrollId: string,
): Promise<{ ok: true; warnings: string[] } | { ok: false; error: string }> {
  const payroll = await prisma.payroll.findFirst({
    where: { id: payrollId, companyId },
    include: { entries: true },
  });
  if (!payroll) return { ok: false, error: "Payroll nuk u gjet." };

  const settings = await prisma.payrollSettings.findUnique({ where: { companyId } });
  const weeklyOtCap = settings?.overtimeWeeklyCapHours?.toNumber() ?? 8;

  const warnings: string[] = [];

  for (const e of payroll.entries) {
    const ot = e.overtimeHours.toNumber();
    if (ot > weeklyOtCap * 4.5) {
      warnings.push(
        `Punonjësi ${e.employeeId}: overtime mujore (${ot}h) tejkalon pragun për sinjalizim (${weeklyOtCap}h/javë × ~4.5).`,
      );
    }
  }

  await prisma.payroll.update({
    where: { id: payrollId },
    data: {
      validatedAt: new Date(),
      validationWarnings: warnings.length ? warnings : Prisma.DbNull,
    },
  });

  return { ok: true, warnings };
}

type PayrollDetailRaw = NonNullable<Awaited<ReturnType<typeof getPayrollDetailRaw>>>;

/**
 * The one public reader of a payroll period. The viewer is REQUIRED so no
 * call site can fetch amounts without saying who is looking; the returned
 * type carries `string | null` money fields, which is how the compiler
 * enumerates every consumer that assumed amounts are always present.
 */
export async function getPayrollDetailDto(
  companyId: string,
  payrollId: string,
  viewer: SalaryViewer,
) {
  const raw = await getPayrollDetailRaw(companyId, payrollId);
  if (!raw) return null;
  return redactPayrollDetail(raw, viewer) as RedactedPayrollDetail<PayrollDetailRaw>;
}

export type PayrollDetailDto = NonNullable<Awaited<ReturnType<typeof getPayrollDetailDto>>>;

/**
 * The payroll "Muaji aktual" opens: this calendar month's period if it exists,
 * otherwise the newest one still being worked on, otherwise none.
 */
export async function findCurrentPayrollId(companyId: string, now = new Date()): Promise<string | null> {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  const thisMonth = await prisma.payroll.findFirst({
    where: { companyId, year, month },
    select: { id: true },
  });
  if (thisMonth) return thisMonth.id;
  const open = await prisma.payroll.findFirst({
    where: { companyId, status: { in: ["DRAFT", "REVIEWED", "APPROVED"] } },
    orderBy: [{ year: "desc" }, { month: "desc" }],
    select: { id: true },
  });
  return open?.id ?? null;
}
