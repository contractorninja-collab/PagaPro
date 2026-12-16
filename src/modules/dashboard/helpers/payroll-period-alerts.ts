import { payrollMonthLabel, payrollMonthNameSq } from "@/modules/payroll/helpers/month-label";
import type { OperationalAlert } from "../types/dashboard-types";
import { daysBetweenUtc } from "./dashboard-time";

/** Days before a month ends when the "period is coming up" heads-up starts. */
export const PAYROLL_HEADS_UP_DAYS = 3;
/** The overdue reminder turns critical this many days before the ATK deadline. */
const ATK_CRITICAL_DAYS = 3;

export interface PayrollPeriodState {
  year: number;
  month: number;
  /** A payroll row exists for this period. */
  exists: boolean;
}

function monthIndex(year: number, month: number) {
  return year * 12 + (month - 1);
}

/** Last calendar day of the month, at 00:00 UTC. */
function lastDayOf(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0));
}

/** ATK monthly declaration for a period is due on the 15th of the next month. */
function atkDueDate(year: number, month: number) {
  return new Date(Date.UTC(year, month, 15));
}

function overdueAlert(id: string, p: PayrollPeriodState, today: Date): OperationalAlert {
  const due = atkDueDate(p.year, p.month);
  const daysLeft = daysBetweenUtc(today, due);
  const dueLabel = `15 ${payrollMonthNameSq(due.getUTCMonth() + 1)}`;
  return {
    id,
    severity: daysLeft <= ATK_CRITICAL_DAYS ? "critical" : "warning",
    title: `Pagat për ${payrollMonthLabel(p.year, p.month)} nuk janë krijuar`,
    detail:
      daysLeft > 0
        ? `Deklarata në ATK skadon më ${dueLabel} (${daysLeft === 1 ? "1 ditë" : `${daysLeft} ditë`}).`
        : daysLeft === 0
          ? "Deklarata në ATK skadon sot."
          : `Afati i deklaratës në ATK (${dueLabel}) ka kaluar.`,
    href: "/pagat",
    actionLabel: "Krijo payroll-in",
  };
}

/**
 * Payroll reminders that follow the calendar instead of firing on the 1st.
 *
 * A month's payroll is run at its end, so on 1 December "no payroll for
 * December" is not a problem yet. The timeline for a period:
 * - until 3 days before the month ends: nothing;
 * - the last 3 days: "the payroll period is coming up" (heads-up);
 * - after the month has ended, still not created: overdue, critical in the
 *   3 days before the ATK deadline (15th of the next month) and after it.
 *
 * `viewed` is the period the dashboard shows (the current month by default).
 * `previous` is the month before it — checked only while viewing the current
 * month, and only when the company has run payroll before (`expected`), so a
 * company that just started does not get told off for a month it never ran.
 */
export function payrollPeriodAlerts(input: {
  today: Date;
  viewed: PayrollPeriodState;
  previous?: PayrollPeriodState & { expected: boolean };
}): OperationalAlert[] {
  const { today, viewed, previous } = input;
  const alerts: OperationalAlert[] = [];
  const current = monthIndex(today.getUTCFullYear(), today.getUTCMonth() + 1);
  const viewedIdx = monthIndex(viewed.year, viewed.month);

  if (previous && viewedIdx === current && !previous.exists && previous.expected) {
    alerts.push(overdueAlert("payroll-previous-missing", previous, today));
  }

  if (!viewed.exists) {
    if (viewedIdx < current) {
      alerts.push(overdueAlert("payroll-missing", viewed, today));
    } else if (viewedIdx === current) {
      const end = lastDayOf(viewed.year, viewed.month);
      const daysToEnd = daysBetweenUtc(today, end);
      if (daysToEnd <= PAYROLL_HEADS_UP_DAYS) {
        const endLabel = `${end.getUTCDate()} ${payrollMonthNameSq(viewed.month)}`;
        alerts.push({
          id: "payroll-upcoming",
          severity: "warning",
          title: `Periudha e pagave po afrohet: ${payrollMonthLabel(viewed.year, viewed.month)}`,
          detail:
            daysToEnd === 0
              ? "Muaji mbyllet sot. Krijoni payroll-in që pagat të jenë gati."
              : `Muaji mbyllet më ${endLabel} (${daysToEnd === 1 ? "1 ditë" : `${daysToEnd} ditë`}). Krijoni payroll-in që pagat të jenë gati.`,
          href: "/pagat",
          actionLabel: "Krijo payroll-in",
        });
      }
    }
    // A future month: nothing to do yet.
  }

  return alerts;
}

export interface AtkPeriodRow {
  year: number;
  month: number;
  payrollId: string | null;
  /** Marked "deklaruar" (PayrollAtkFiling.declaredOn). */
  declared: boolean;
}

export interface AtkFocus {
  year: number;
  month: number;
  dueIso: string;
  payrollId: string | null;
  /** The deadline has passed and the declaration is not marked as filed. */
  overdue: boolean;
}

/**
 * Which ATK declaration matters today. On the 15th the declaration for the
 * PREVIOUS month is due (15 December → November), so:
 * - 1st–15th: last month's declaration, unless it is already marked filed;
 * - after the 15th: last month's if it is still not filed (overdue),
 *   otherwise this month's (due the 15th of next month).
 * A last month the company never ran payroll for is skipped unless payroll
 * was expected (`previousExpected`) — then it is still the one that's due.
 */
export function atkFocus(input: {
  today: Date;
  previous: AtkPeriodRow;
  current: AtkPeriodRow;
  previousExpected: boolean;
}): AtkFocus | null {
  const { today, previous, current, previousExpected } = input;
  const day = today.getUTCDate();
  const prevRelevant = !previous.declared && (previous.payrollId != null || previousExpected);
  if (prevRelevant && (day <= 15 || previous.payrollId != null)) {
    return {
      year: previous.year,
      month: previous.month,
      dueIso: atkDueDate(previous.year, previous.month).toISOString(),
      payrollId: previous.payrollId,
      overdue: day > 15,
    };
  }
  if (current.declared) return null;
  return {
    year: current.year,
    month: current.month,
    dueIso: atkDueDate(current.year, current.month).toISOString(),
    payrollId: current.payrollId,
    overdue: false,
  };
}
