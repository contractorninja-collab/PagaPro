import { prisma } from "@/lib/prisma";
import { isAtkStatusEligible } from "@/modules/payroll/atk/atk-export-eligibility";
import {
  checkAtkFilingDate,
  type AtkFilingDateProblem,
} from "@/modules/payroll/atk/atk-overview";
import { appendPayrollDomainActivity } from "@/modules/payroll/services/payroll-audit-service";
import { payrollMonthLabel } from "@/modules/payroll/helpers/month-label";

export type AtkFilingKind = "declared" | "paid";

export type AtkFilingResult =
  | { ok: true }
  | { ok: false; code: "NOT_FOUND" | "NOT_APPROVED" | AtkFilingDateProblem };

function toDbDate(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

async function loadPayroll(companyId: string, payrollId: string) {
  return prisma.payroll.findFirst({
    where: { id: payrollId, companyId },
    select: {
      id: true,
      year: true,
      month: true,
      status: true,
      atkFiling: { select: { declaredOn: true } },
    },
  });
}

/**
 * Records the date a month's declaration was filed in EDI or its tax and
 * pension were paid. Only for an approved (or locked/archived) payroll: a
 * draft's figures can still change, so nothing about it can be declared.
 */
export async function recordAtkFiling(params: {
  companyId: string;
  payrollId: string;
  kind: AtkFilingKind;
  date: string;
  reference?: string | null;
  actorUserId: string;
  now?: Date;
}): Promise<AtkFilingResult> {
  const payroll = await loadPayroll(params.companyId, params.payrollId);
  if (!payroll) return { ok: false, code: "NOT_FOUND" };
  if (!isAtkStatusEligible(payroll.status))
    return { ok: false, code: "NOT_APPROVED" };
  const problem = checkAtkFilingDate(
    params.date,
    payroll.year,
    payroll.month,
    params.now ?? new Date(),
  );
  if (problem) return { ok: false, code: problem };

  const now = new Date();
  const fields =
    params.kind === "declared"
      ? {
          declaredOn: toDbDate(params.date),
          declaredReference: params.reference?.trim() || null,
          declaredRecordedAt: now,
          declaredById: params.actorUserId,
        }
      : {
          paidOn: toDbDate(params.date),
          paidRecordedAt: now,
          paidById: params.actorUserId,
        };

  await prisma.payrollAtkFiling.upsert({
    where: { payrollId: payroll.id },
    create: { companyId: params.companyId, payrollId: payroll.id, ...fields },
    update: fields,
  });

  const label = payrollMonthLabel(payroll.year, payroll.month);
  await appendPayrollDomainActivity({
    companyId: params.companyId,
    payrollId: payroll.id,
    verb: "UPDATED",
    summary:
      params.kind === "declared"
        ? `Deklarata ATK për ${label} u shënua si e dorëzuar (${params.date}).`
        : `Pagesa ATK për ${label} u shënua si e kryer (${params.date}).`,
    actorUserId: params.actorUserId,
    payload: {
      event:
        params.kind === "declared"
          ? "ATK_DECLARED_RECORDED"
          : "ATK_PAID_RECORDED",
      date: params.date,
      ...(params.kind === "declared" && params.reference?.trim()
        ? { reference: params.reference.trim() }
        : {}),
    },
  });
  return { ok: true };
}

/** Removes a recorded declaration or payment date (a mistake, a wrong month). */
export async function clearAtkFiling(params: {
  companyId: string;
  payrollId: string;
  kind: AtkFilingKind;
  actorUserId: string;
}): Promise<AtkFilingResult> {
  const payroll = await loadPayroll(params.companyId, params.payrollId);
  if (!payroll) return { ok: false, code: "NOT_FOUND" };

  const fields =
    params.kind === "declared"
      ? {
          declaredOn: null,
          declaredReference: null,
          declaredRecordedAt: null,
          declaredById: null,
        }
      : { paidOn: null, paidRecordedAt: null, paidById: null };
  await prisma.payrollAtkFiling.updateMany({
    where: { payrollId: payroll.id, companyId: params.companyId },
    data: fields,
  });

  const label = payrollMonthLabel(payroll.year, payroll.month);
  await appendPayrollDomainActivity({
    companyId: params.companyId,
    payrollId: payroll.id,
    verb: "UPDATED",
    summary:
      params.kind === "declared"
        ? `U hoq shënimi i deklaratës ATK për ${label}.`
        : `U hoq shënimi i pagesës ATK për ${label}.`,
    actorUserId: params.actorUserId,
    payload: {
      event:
        params.kind === "declared"
          ? "ATK_DECLARED_CLEARED"
          : "ATK_PAID_CLEARED",
    },
  });
  return { ok: true };
}
