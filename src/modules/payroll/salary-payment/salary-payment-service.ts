import { prisma } from "@/lib/prisma";
import { isAtkStatusEligible } from "@/modules/payroll/atk/atk-export-eligibility";
import { checkAtkFilingDate, type AtkFilingDateProblem } from "@/modules/payroll/atk/atk-overview";
import { appendPayrollDomainActivity } from "@/modules/payroll/services/payroll-audit-service";
import { payrollMonthLabel } from "@/modules/payroll/helpers/month-label";

/**
 * "Pagat u paguan": the date the net salaries reached employees. PagaPRO
 * cannot see the bank transfer, so someone records it — and that is the
 * moment employees are told. Separate from the ATK payment (tax + pension).
 * Recording it changes no amount; the payroll stays exactly as approved.
 */
export type SalaryPaymentResult =
  | { ok: true; year: number; month: number; employeeIds: string[] }
  | { ok: false; code: "NOT_FOUND" | "NOT_APPROVED" | AtkFilingDateProblem };

function toDbDate(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

export async function recordSalariesPaid(params: {
  companyId: string;
  payrollId: string;
  date: string;
  actorUserId: string;
  now?: Date;
}): Promise<SalaryPaymentResult> {
  const payroll = await prisma.payroll.findFirst({
    where: { id: params.payrollId, companyId: params.companyId },
    select: { id: true, year: true, month: true, status: true },
  });
  if (!payroll) return { ok: false, code: "NOT_FOUND" };
  if (!isAtkStatusEligible(payroll.status)) return { ok: false, code: "NOT_APPROVED" };
  const problem = checkAtkFilingDate(params.date, payroll.year, payroll.month, params.now ?? new Date());
  if (problem) return { ok: false, code: problem };

  await prisma.payroll.updateMany({
    where: { id: payroll.id, companyId: params.companyId },
    data: {
      salariesPaidOn: toDbDate(params.date),
      salariesPaidRecordedAt: new Date(),
      salariesPaidById: params.actorUserId,
    },
  });

  const entries = await prisma.payrollEntry.findMany({
    where: { payrollId: payroll.id, payroll: { companyId: params.companyId } },
    select: { employeeId: true },
  });

  await appendPayrollDomainActivity({
    companyId: params.companyId,
    payrollId: payroll.id,
    verb: "UPDATED",
    summary: `Pagat e ${payrollMonthLabel(payroll.year, payroll.month)} u shënuan si të paguara punonjësve (${params.date}).`,
    actorUserId: params.actorUserId,
    payload: { event: "SALARIES_PAID_RECORDED", date: params.date },
  });

  return {
    ok: true,
    year: payroll.year,
    month: payroll.month,
    employeeIds: [...new Set(entries.map((e) => e.employeeId))],
  };
}

/** Removes the record (a wrong date). Messages already sent stay sent. */
export async function clearSalariesPaid(params: {
  companyId: string;
  payrollId: string;
  actorUserId: string;
}): Promise<{ ok: true } | { ok: false; code: "NOT_FOUND" }> {
  const payroll = await prisma.payroll.findFirst({
    where: { id: params.payrollId, companyId: params.companyId },
    select: { id: true, year: true, month: true },
  });
  if (!payroll) return { ok: false, code: "NOT_FOUND" };
  await prisma.payroll.updateMany({
    where: { id: payroll.id, companyId: params.companyId },
    data: { salariesPaidOn: null, salariesPaidRecordedAt: null, salariesPaidById: null },
  });
  await appendPayrollDomainActivity({
    companyId: params.companyId,
    payrollId: payroll.id,
    verb: "UPDATED",
    summary: `U hoq shënimi i pagesës së pagave për ${payrollMonthLabel(payroll.year, payroll.month)}.`,
    actorUserId: params.actorUserId,
    payload: { event: "SALARIES_PAID_CLEARED" },
  });
  return { ok: true };
}

export interface SalaryPaymentStatusDto {
  paidOn: string | null;
  /** WhatsApp messages for this month, by outcome. Null when nothing was queued. */
  whatsapp: { sent: number; pending: number; failed: number; skipped: number } | null;
}

export function salaryPaidDedupeKey(payrollId: string, employeeId: string): string {
  return `salary_paid:${payrollId}:${employeeId}`;
}

export async function getSalaryPaymentStatus(companyId: string, payrollId: string): Promise<SalaryPaymentStatusDto> {
  const [payroll, groups] = await Promise.all([
    prisma.payroll.findFirst({ where: { id: payrollId, companyId }, select: { salariesPaidOn: true } }),
    prisma.notificationOutbox.groupBy({
      by: ["status"],
      where: { companyId, topic: "SALARY_PAID", dedupeKey: { startsWith: `salary_paid:${payrollId}:` } },
      _count: { _all: true },
    }),
  ]);
  const count = (s: string) => groups.find((g) => g.status === s)?._count._all ?? 0;
  return {
    paidOn: payroll?.salariesPaidOn ? payroll.salariesPaidOn.toISOString().slice(0, 10) : null,
    whatsapp:
      groups.length === 0
        ? null
        : { sent: count("SENT"), pending: count("PENDING"), failed: count("FAILED"), skipped: count("SKIPPED") },
  };
}
