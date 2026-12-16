import { prisma } from "@/lib/prisma";
import { TERMINATION_TYPE_LABELS } from "@/modules/terminations/types";
import type { ContractorHoursMap, LeaverCaseMap } from "@/modules/employees/types";

/**
 * Worked hours this calendar month per employee, from the time clock's stored
 * day totals. The Prezenca screen recomputes days when it opens; this list
 * reads what is stored, which is current to the last punch or correction.
 */
export async function getHoursThisMonth(
  companyId: string,
  employeeIds: string[],
  now: Date = new Date(),
): Promise<ContractorHoursMap> {
  if (employeeIds.length === 0) return {};
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const rows = await prisma.timeClockDay.groupBy({
    by: ["employeeId"],
    where: { companyId, employeeId: { in: employeeIds }, workDate: { gte: start, lt: end } },
    _sum: { workedMinutes: true },
  });
  const out: ContractorHoursMap = {};
  for (const r of rows) out[r.employeeId] = Math.round(((r._sum.workedMinutes ?? 0) / 60) * 10) / 10;
  return out;
}

/**
 * The most recent completed departure case per employee. Leavers recorded
 * before Largimet existed have none — the list says so instead of guessing.
 */
export async function getLeaverCases(companyId: string, employeeIds: string[]): Promise<LeaverCaseMap> {
  if (employeeIds.length === 0) return {};
  const rows = await prisma.termination.findMany({
    where: { companyId, employeeId: { in: employeeIds }, status: "COMPLETED" },
    orderBy: [{ terminationDate: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      employeeId: true,
      type: true,
      terminationDate: true,
      generatedDocument: { select: { id: true, title: true, generatedPdfStorageKey: true } },
    },
  });
  const out: LeaverCaseMap = {};
  for (const r of rows) {
    if (out[r.employeeId]) continue;
    out[r.employeeId] = {
      terminationId: r.id,
      type: r.type,
      typeLabel: TERMINATION_TYPE_LABELS[r.type],
      terminationDate: r.terminationDate.toISOString(),
      documentId: r.generatedDocument?.id ?? null,
      documentTitle: r.generatedDocument?.title ?? null,
      documentHasPdf: Boolean(r.generatedDocument?.generatedPdfStorageKey),
    };
  }
  return out;
}
