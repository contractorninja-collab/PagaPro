import type { PayrollPeriodStatus } from "@prisma/client";
import { isAtkStatusEligible } from "@/modules/payroll/atk/atk-export-eligibility";

/**
 * Where one month stands against its monthly ATK declaration.
 *
 * The app cannot see the ATK portal: filing and payment happen outside
 * PagaPRO and are recorded here by hand.
 *
 * - `done`         declared in EDI and paid
 * - `declared`     declared, payment not yet recorded
 * - `ready`        approved, workbook generated, not yet declared
 * - `no_file`      approved, no workbook yet
 * - `in_progress`  payroll exists but is not approved
 * - `missing`      no payroll for a month that has ended
 * - `open`         the month has not ended yet, nothing to declare
 */
export type AtkMonthState =
  | "done"
  | "declared"
  | "ready"
  | "no_file"
  | "in_progress"
  | "missing"
  | "open";

export interface AtkMonthInput {
  year: number;
  /** 1–12 */
  month: number;
  payrollStatus: PayrollPeriodStatus | null;
  hasActiveExport: boolean;
  /** A declaration date has been recorded for the month. */
  declared?: boolean;
  /** A payment date has been recorded for the month. */
  paid?: boolean;
}

export interface AtkMonthAssessment {
  state: AtkMonthState;
  /** Deadline as an ISO date (YYYY-MM-DD, the 15th of the following month). */
  dueDate: string;
  /** Whole days from `now` (Kosovo calendar day) to the deadline; negative once passed. */
  daysLeft: number;
  /** Deadline passed and the month is not both declared and paid. */
  overdue: boolean;
  /** The calendar month is over (Kosovo time). */
  monthEnded: boolean;
}

const KOSOVO_TZ = "Europe/Belgrade";

/** Today's calendar date in Kosovo as a UTC-midnight timestamp. */
function kosovoToday(now: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: KOSOVO_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return Date.UTC(get("year"), get("month") - 1, get("day"));
}

/** The monthly declaration is due on the 15th of the following month. */
export function atkDueDate(year: number, month: number): Date {
  return new Date(Date.UTC(year, month, 15)); // `month` is 1-based, so this is the next month
}

export function assessAtkMonth(
  input: AtkMonthInput,
  now: Date,
): AtkMonthAssessment {
  const due = atkDueDate(input.year, input.month);
  const today = kosovoToday(now);
  const daysLeft = Math.round((due.getTime() - today) / 86_400_000);
  const monthEnded = today >= Date.UTC(input.year, input.month, 1);

  let state: AtkMonthState;
  if (input.payrollStatus == null) state = monthEnded ? "missing" : "open";
  else if (!isAtkStatusEligible(input.payrollStatus)) state = "in_progress";
  else if (input.declared) state = input.paid ? "done" : "declared";
  else state = input.hasActiveExport ? "ready" : "no_file";

  return {
    state,
    dueDate: due.toISOString().slice(0, 10),
    daysLeft,
    // Declaration and payment share the deadline: the month is settled only
    // once both are recorded.
    overdue: daysLeft < 0 && state !== "done" && state !== "open",
    monthEnded,
  };
}

/**
 * Months to list for a year, newest first: from the company's first payroll
 * (months before it predate PagaPRO and would only read as missed filings) up
 * to the current month. None before the first payroll or in a future year.
 */
export function atkMonthsForYear(
  year: number,
  now: Date,
  firstPeriod: { year: number; month: number } | null,
): number[] {
  if (!firstPeriod || year < firstPeriod.year) return [];
  const today = new Date(kosovoToday(now));
  const thisYear = today.getUTCFullYear();
  if (year > thisYear) return [];
  const last = year === thisYear ? today.getUTCMonth() + 1 : 12;
  const first = year === firstPeriod.year ? firstPeriod.month : 1;
  const out: number[] = [];
  for (let m = last; m >= first; m--) out.push(m);
  return out;
}

export type AtkFilingDateProblem = "invalid" | "future" | "before_period";

/**
 * A recorded declaration or payment date must be a real calendar date, not in
 * the future (Kosovo time), and not before the payroll month starts.
 */
export function checkAtkFilingDate(
  isoDate: string,
  year: number,
  month: number,
  now: Date,
): AtkFilingDateProblem | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return "invalid";
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(t);
  if (
    d.getUTCFullYear() !== Number(m[1]) ||
    d.getUTCMonth() !== Number(m[2]) - 1 ||
    d.getUTCDate() !== Number(m[3])
  ) {
    return "invalid";
  }
  if (t > kosovoToday(now)) return "future";
  if (t < Date.UTC(year, month - 1, 1)) return "before_period";
  return null;
}

/** Today's date in Kosovo as YYYY-MM-DD. */
export function kosovoTodayIso(now: Date): string {
  return new Date(kosovoToday(now)).toISOString().slice(0, 10);
}
