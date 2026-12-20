import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { D } from "@/modules/payroll/calculation/money/decimal";
import { roundMoneyEUR } from "@/modules/payroll/calculation/money/rounding";
import { probationEndIso, PROBATION_LEAD_DAYS, PROBATION_TRAIL_DAYS } from "../rules/build-daily-tasks";
import type { SubtaskStatus, TaskEmployeeRef, TaskSignals } from "../types";
import { subtaskKey, UPLOAD_SUBTASK_GROUPS } from "../rules/subtasks";
import {
  companyRequiresMedicalCertificate,
  FINAL_CONTRACT_ARTIFACT,
  lacksValidDocument,
  NO_IBAN_WHERE,
} from "@/modules/employee-documents/services/dossier-status-service";
import { IDENTITY_DOCUMENT_TYPES } from "@/modules/employee-documents/helpers/document-types";

function ymd(iso: string): [number, number, number] {
  const [y = 1970, m = 1, d = 1] = iso.slice(0, 10).split("-").map(Number);
  return [y, m, d];
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Probation in Kosovo is at most 6 months; look back far enough to cover it plus the trail. */
const PROBATION_LOOKBACK_DAYS = 6 * 31 + PROBATION_TRAIL_DAYS + 1;
/** Unpaid ATK periods older than this are history, not a task. */
const ATK_UNPAID_LOOKBACK_MONTHS = 3;

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function fullName(e: { firstName: string; lastName: string }) {
  return `${e.firstName} ${e.lastName}`.trim();
}

/**
 * The checks "Sot për ty" adds on top of the dashboard payload. Company-wide,
 * independent of the dashboard filters. Five small queries, scoped by companyId.
 */
export const loadTaskSignals = cache(
  async (companyId: string, now: Date = new Date()): Promise<TaskSignals> => {
    const active = { companyId, status: { not: "TERMINATED" as const } };
    const probationFloor = new Date(now.getTime() - PROBATION_LOOKBACK_DAYS * DAY_MS);
    const cy = now.getUTCFullYear();
    const cm = now.getUTCMonth() + 1;
    const floorIdx = cy * 12 + (cm - 1) - ATK_UNPAID_LOOKBACK_MONTHS;
    const floorYear = Math.floor(floorIdx / 12);
    const floorMonth = (floorIdx % 12) + 1;

    const [requireMedical, openSubtasks] = await Promise.all([
      companyRequiresMedicalCertificate(companyId),
      // Uploads started from a task and not yet confirmed with "Kryer".
      prisma.dailyTaskState.findMany({
        where: {
          companyId,
          dismissedAt: null,
          OR: UPLOAD_SUBTASK_GROUPS.map((g) => ({ taskKey: { startsWith: subtaskKey(g, "") } })),
        },
        select: { taskKey: true },
      }),
    ]);
    const [noContract, missingIban, salaryPending, probation, unpaid, missingIdentity, missingMedical] =
      await Promise.all([
      // "Done" = a final generated contract exists (the user's rule for now).
      prisma.employee.findMany({
        where: {
          ...active,
          employmentType: "EMPLOYEE",
          documentGenerationArtifacts: { none: FINAL_CONTRACT_ARTIFACT },
        },
        select: { id: true, firstName: true, lastName: true, hireDate: true },
        orderBy: [{ hireDate: "desc" }],
        take: 50,
      }),
      // Both records are kept in step on save; an employee with neither has no account.
      prisma.employee.findMany({
        where: { ...active, ...NO_IBAN_WHERE },
        select: { id: true, firstName: true, lastName: true },
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
        take: 50,
      }),
      prisma.employee.findMany({
        where: { ...active, salaryPending: true },
        select: { id: true, firstName: true, lastName: true },
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
        take: 50,
      }),
      prisma.employee.findMany({
        where: {
          ...active,
          probationMonths: { gt: 0 },
          OR: [
            { contractStartDate: { gte: probationFloor } },
            { contractStartDate: null, hireDate: { gte: probationFloor } },
          ],
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          hireDate: true,
          contractStartDate: true,
          probationMonths: true,
        },
      }),
      prisma.payrollAtkFiling.findMany({
        where: {
          companyId,
          declaredOn: { not: null },
          paidOn: null,
          payroll: {
            OR: [{ year: { gt: floorYear } }, { year: floorYear, month: { gte: floorMonth } }],
          },
        },
        select: { payroll: { select: { id: true, year: true, month: true } } },
      }),
      // Letërnjoftim or passport, not expired — required for everyone on the payroll.
      prisma.employee.findMany({
        where: { ...active, ...lacksValidDocument(IDENTITY_DOCUMENT_TYPES, now) },
        select: { id: true, firstName: true, lastName: true },
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
        take: 50,
      }),
      // Only when the company asked for it in Konfigurime.
      requireMedical
        ? prisma.employee.findMany({
            where: {
              ...active,
              employmentType: "EMPLOYEE",
              ...lacksValidDocument(["MEDICAL_CERTIFICATE"], now),
            },
            select: { id: true, firstName: true, lastName: true },
            orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
            take: 50,
          })
        : Promise.resolve([]),
    ]);

    // People whose file is in but who have not been ticked off yet stay on the
    // list as "in progress"; the rest of the list is still to do.
    const withProgress = async (
      group: (typeof UPLOAD_SUBTASK_GROUPS)[number],
      missing: Array<{ id: string; firstName: string; lastName: string }>,
      enabled: boolean,
    ): Promise<Array<TaskEmployeeRef & { status: SubtaskStatus }>> => {
      if (!enabled) return [];
      const prefix = subtaskKey(group, "");
      const missingIds = new Set(missing.map((e) => e.id));
      const startedIds = openSubtasks
        .filter((r) => r.taskKey.startsWith(prefix))
        .map((r) => r.taskKey.slice(prefix.length))
        .filter((id) => !missingIds.has(id));
      const started = startedIds.length
        ? await prisma.employee.findMany({
            where: { ...active, id: { in: startedIds } },
            select: { id: true, firstName: true, lastName: true },
            orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
          })
        : [];
      return [
        ...started.map((e) => ({ employeeId: e.id, name: fullName(e), status: "in-progress" as const })),
        ...missing.map((e) => ({ employeeId: e.id, name: fullName(e), status: "todo" as const })),
      ];
    };
    const [identityItems, medicalItems] = await Promise.all([
      withProgress("id-missing", missingIdentity, true),
      withProgress("medical-missing", missingMedical, requireMedical),
    ]);

    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const probationEnding = probation
      .map((e) => {
        const start = e.contractStartDate ?? e.hireDate;
        const endIso = probationEndIso(isoDate(start), e.probationMonths ?? 0);
        const [y, m, d] = ymd(endIso);
        const days = Math.round((Date.UTC(y, m - 1, d) - today) / DAY_MS);
        return { employeeId: e.id, name: fullName(e), endIso, days };
      })
      .filter((p) => p.days <= PROBATION_LEAD_DAYS && p.days >= -PROBATION_TRAIL_DAYS)
      .map((p) => ({ employeeId: p.employeeId, name: p.name, endIso: p.endIso }));

    // What the unpaid months owe — same sums as the ATK page (contractors excluded).
    const unpaidIds = unpaid.map((f) => f.payroll.id);
    const owed = unpaidIds.length
      ? await prisma.payrollEntry.groupBy({
          by: ["payrollId"],
          where: { payrollId: { in: unpaidIds }, payroll: { companyId }, employmentTypeSnapshot: { not: "CONTRACTOR" } },
          _sum: { pitWithheld: true, pensionEmployee: true, pensionEmployer: true },
        })
      : [];
    const owedBy = new Map(owed.map((o) => [o.payrollId, o._sum]));

    return {
      noContract: noContract.map((e) => ({
        employeeId: e.id,
        name: fullName(e),
        hireDateIso: isoDate(e.hireDate),
      })),
      missingIban: missingIban.map((e) => ({ employeeId: e.id, name: fullName(e) })),
      salaryPending: salaryPending.map((e) => ({ employeeId: e.id, name: fullName(e) })),
      missingIdentity: identityItems,
      missingMedical: medicalItems,
      probationEnding,
      atkUnpaid: unpaid
        .map((f) => f.payroll)
        .sort((a, b) => a.year - b.year || a.month - b.month)
        .map((p) => ({
          year: p.year,
          month: p.month,
          payrollId: p.id,
          dueIso: isoDate(new Date(Date.UTC(p.year, p.month, 15))),
          ...amountsOf(owedBy.get(p.id)),
        })),
    };
  },
);

function amountsOf(
  sum: { pitWithheld: unknown; pensionEmployee: unknown; pensionEmployer: unknown } | undefined,
): { pit: string; pension: string } | Record<string, never> {
  if (!sum) return {};
  const v = (x: unknown) => roundMoneyEUR(D(x == null ? "0" : String(x)));
  return {
    pit: v(sum.pitWithheld).toFixed(2),
    pension: v(sum.pensionEmployee).plus(v(sum.pensionEmployer)).toFixed(2),
  };
}
