import { payrollMonthLabel, payrollMonthNameSq } from "@/modules/payroll/helpers/month-label";
import type { DashboardOperationalPayload } from "../types/dashboard-types";
import { daysBetweenUtc } from "./dashboard-time";

/** ATK monthly-declaration deadline row, ready to show. */
export interface AtkDeadlineItem {
  title: string;
  detail: string;
  severity: "critical" | "warning" | "info";
  href: string;
  /** "Deklaro" when the month has a payroll; "Krijo pagën" when it does not. */
  actionLabel: string;
}

/**
 * The ATK declaration for a month is due on the 15th of the next month, so the
 * card follows the calendar, not the month on screen: 1–15 December shows
 * November's declaration; after it is marked filed, December's (15 January).
 * An unfiled one past its 15th stays, as overdue. See `atkFocus`.
 */
export function buildAtkDeadline(data: Pick<DashboardOperationalPayload, "atk">, now: Date): AtkDeadlineItem | null {
  const atk = data.atk;
  if (!atk) return null;
  const due = new Date(atk.dueIso);
  const daysLeft = daysBetweenUtc(now, due);
  const period = payrollMonthLabel(atk.year, atk.month);
  const dueLabel = `15 ${payrollMonthNameSq(due.getUTCMonth() + 1)}`;
  // Straight to the payroll's ATK tab, where the download is highlighted.
  const href = atk.payrollId ? `/pagat/${atk.payrollId}?tab=atk&deklaro=1` : "/pagat";
  const actionLabel = atk.payrollId ? "Deklaro" : "Krijo pagën";
  const steps = atk.payrollId
    ? "Shkarkoni dokumentin ATK, dorëzojeni dhe shënojeni si të deklaruar."
    : `Nuk ka pagë për ${period}. Krijojeni para deklarimit.`;

  if (atk.overdue) {
    const late = -daysLeft;
    return {
      title: `Deklarata ATK për ${period} ka kaluar afatin`,
      detail: `Afati ishte ${dueLabel} (${late === 1 ? "1 ditë më parë" : `${late} ditë më parë`}). ${steps}`,
      severity: "critical",
      href,
      actionLabel,
    };
  }

  const remaining =
    daysLeft === 0 ? "Sot është dita e fundit" : daysLeft === 1 ? "1 ditë e mbetur" : `${daysLeft} ditë të mbetura`;
  return {
    title: `Deklarata ATK për ${period} skadon më ${dueLabel}`,
    detail: `${remaining}. ${steps}`,
    severity: daysLeft <= 3 ? "critical" : daysLeft <= 7 ? "warning" : "info",
    href,
    actionLabel,
  };
}

