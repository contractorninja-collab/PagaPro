import type { PayrollPeriodStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { D } from "@/modules/payroll/calculation/money/decimal";
import { roundMoneyEUR } from "@/modules/payroll/calculation/money/rounding";
import {
  assessAtkMonth,
  atkMonthsForYear,
  type AtkMonthAssessment,
} from "@/modules/payroll/atk/atk-overview";
import {
  canSeeSalaryAggregates,
  type SalaryViewer,
} from "@/server/salary-redaction";

export interface AtkOverviewMonth extends AtkMonthAssessment {
  year: number;
  month: number;
  payrollId: string | null;
  payrollStatus: PayrollPeriodStatus | null;
  /** Employees in the declaration (contractors are not declared). */
  employeeCount: number;
  /** Plain decimal strings, or null when this viewer may not see totals. */
  pit: string | null;
  pensionEmployee: string | null;
  pensionEmployer: string | null;
  /** Both 5% shares together. */
  pensionTotal: string | null;
  total: string | null;
  activeExport: { id: string; filename: string; generatedAt: Date } | null;
  /** What was recorded by hand about the filing outside PagaPRO. */
  filing: {
    declaredOn: string | null;
    declaredReference: string | null;
    declaredByLabel: string | null;
    paidOn: string | null;
    paidByLabel: string | null;
  };
}

export interface AtkOverview {
  year: number;
  months: AtkOverviewMonth[];
  /** From the first payroll's year to the current year — for the year switcher. */
  years: number[];
  /** No payroll exists yet, so there is nothing to declare. */
  noPayrolls: boolean;
  /** Sum over the listed months; null when amounts are hidden. */
  yearTotal: string | null;
  amountsVisible: boolean;
}

function isoDay(d: Date | null | undefined): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

function personLabel(
  u: { displayName: string | null; email: string } | null | undefined,
) {
  return u ? u.displayName?.trim() || u.email : null;
}

/**
 * One row per month of `year`: the payroll's state, what it owes ATK (PIT and
 * both pension shares, contractors excluded exactly as the workbook excludes
 * them), whether the official workbook exists, and the declaration and
 * payment dates recorded for it.
 */
export async function getAtkOverview(
  companyId: string,
  year: number,
  viewer: SalaryViewer,
  now = new Date(),
): Promise<AtkOverview> {
  const [payrolls, sums, counts, firstPeriod, confidentialCount] =
    await Promise.all([
      prisma.payroll.findMany({
        where: { companyId, year },
        select: {
          id: true,
          month: true,
          status: true,
          atkExports: {
            where: { isArchived: false },
            orderBy: { generatedAt: "desc" },
            take: 1,
            select: { id: true, filename: true, generatedAt: true },
          },
          atkFiling: {
            select: {
              declaredOn: true,
              declaredReference: true,
              paidOn: true,
              declaredBy: { select: { displayName: true, email: true } },
              paidBy: { select: { displayName: true, email: true } },
            },
          },
        },
      }),
      prisma.payrollEntry.groupBy({
        by: ["payrollId"],
        where: {
          payroll: { companyId, year },
          employmentTypeSnapshot: { not: "CONTRACTOR" },
        },
        _sum: {
          pitWithheld: true,
          pensionEmployee: true,
          pensionEmployer: true,
        },
      }),
      prisma.payrollEntry.groupBy({
        by: ["payrollId"],
        where: {
          payroll: { companyId, year },
          employmentTypeSnapshot: { not: "CONTRACTOR" },
        },
        _count: { _all: true },
      }),
      prisma.payroll.findFirst({
        where: { companyId },
        select: { year: true, month: true },
        orderBy: [{ year: "asc" }, { month: "asc" }],
      }),
      prisma.employee.count({ where: { companyId, salaryConfidential: true } }),
    ]);

  const amountsVisible = canSeeSalaryAggregates(viewer, {
    anyConfidential: confidentialCount > 0,
  });
  const byMonth = new Map(payrolls.map((p) => [p.month, p]));
  const sumByPayroll = new Map(sums.map((s) => [s.payrollId, s._sum]));
  const countByPayroll = new Map(
    counts.map((c) => [c.payrollId, c._count._all]),
  );

  let yearTotal = D(0);
  const months: AtkOverviewMonth[] = atkMonthsForYear(
    year,
    now,
    firstPeriod,
  ).map((month) => {
    const p = byMonth.get(month) ?? null;
    const exp = p?.atkExports[0] ?? null;
    const assessment = assessAtkMonth(
      {
        year,
        month,
        payrollStatus: p?.status ?? null,
        hasActiveExport: Boolean(exp),
        declared: Boolean(p?.atkFiling?.declaredOn),
        paid: Boolean(p?.atkFiling?.paidOn),
      },
      now,
    );
    const s = p ? sumByPayroll.get(p.id) : undefined;
    const pit = roundMoneyEUR(D(s?.pitWithheld?.toString() ?? "0"));
    const pe = roundMoneyEUR(D(s?.pensionEmployee?.toString() ?? "0"));
    const pr = roundMoneyEUR(D(s?.pensionEmployer?.toString() ?? "0"));
    const total = pit.plus(pe).plus(pr);
    if (p) yearTotal = yearTotal.plus(total);
    const show = amountsVisible && Boolean(p);
    return {
      ...assessment,
      year,
      month,
      payrollId: p?.id ?? null,
      payrollStatus: p?.status ?? null,
      employeeCount: p ? (countByPayroll.get(p.id) ?? 0) : 0,
      pit: show ? pit.toFixed(2) : null,
      pensionEmployee: show ? pe.toFixed(2) : null,
      pensionEmployer: show ? pr.toFixed(2) : null,
      pensionTotal: show ? pe.plus(pr).toFixed(2) : null,
      total: show ? total.toFixed(2) : null,
      activeExport: exp,
      filing: {
        declaredOn: isoDay(p?.atkFiling?.declaredOn),
        declaredReference: p?.atkFiling?.declaredReference ?? null,
        declaredByLabel: personLabel(p?.atkFiling?.declaredBy),
        paidOn: isoDay(p?.atkFiling?.paidOn),
        paidByLabel: personLabel(p?.atkFiling?.paidBy),
      },
    };
  });

  const thisYear = now.getUTCFullYear();
  const years: number[] = [];
  for (let y = thisYear; y >= (firstPeriod?.year ?? thisYear); y--)
    years.push(y);

  return {
    year,
    months,
    years,
    yearTotal: amountsVisible ? roundMoneyEUR(yearTotal).toFixed(2) : null,
    amountsVisible,
    noPayrolls: firstPeriod == null,
  };
}
