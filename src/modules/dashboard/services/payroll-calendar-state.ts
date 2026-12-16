import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { atkFocus, type AtkFocus } from "../helpers/payroll-period-alerts";

export interface PayrollCalendarState {
  /** Last month (relative to today): its payroll, and whether one was expected. */
  previousPayroll: { exists: boolean; expected: boolean };
  /** The ATK declaration that matters today, or null when nothing is due. */
  atk: AtkFocus | null;
}

/**
 * Company-wide, date-driven payroll facts for reminders — independent of the
 * month the dashboard is filtered to. Three small queries.
 */
export const loadPayrollCalendarState = cache(
  async (companyId: string, now: Date = new Date()): Promise<PayrollCalendarState> => {
    const cy = now.getUTCFullYear();
    const cm = now.getUTCMonth() + 1;
    const py = cm === 1 ? cy - 1 : cy;
    const pm = cm === 1 ? 12 : cm - 1;

    const [rows, earlier] = await Promise.all([
      prisma.payroll.findMany({
        where: {
          companyId,
          OR: [
            { year: py, month: pm },
            { year: cy, month: cm },
          ],
        },
        select: { id: true, year: true, month: true, atkFiling: { select: { declaredOn: true } } },
      }),
      prisma.payroll.findFirst({
        where: { companyId, OR: [{ year: { lt: py } }, { year: py, month: { lt: pm } }] },
        select: { id: true },
      }),
    ]);

    const row = (y: number, m: number) => {
      const r = rows.find((x) => x.year === y && x.month === m);
      return { year: y, month: m, payrollId: r?.id ?? null, declared: Boolean(r?.atkFiling?.declaredOn) };
    };
    const previous = row(py, pm);
    const expected = earlier != null;

    return {
      previousPayroll: { exists: previous.payrollId != null, expected },
      atk: atkFocus({ today: now, previous, current: row(cy, cm), previousExpected: expected }),
    };
  },
);
