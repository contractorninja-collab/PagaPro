import type { LeaveDayPart } from "@prisma/client";

/**
 * Half-day annual leave (opt-in per company): a request with a `dayPart`
 * covers one working day and counts half of it — 0.5 working days and half
 * the day's hours (4h of an 8h day). Pure, so every place that turns a
 * request's dates into days applies the same factor.
 */
export const HALF_DAY_FACTOR = 0.5;

export function dayPartFactor(dayPart: LeaveDayPart | null | undefined): number {
  return dayPart ? HALF_DAY_FACTOR : 1;
}

/** Scales working days and hours for a half-day request; whole days pass through. */
export function applyDayPart<T extends { workingDays: number; totalHours: string }>(
  metrics: T,
  dayPart: LeaveDayPart | null | undefined,
): T {
  const factor = dayPartFactor(dayPart);
  if (factor === 1) return metrics;
  return {
    ...metrics,
    workingDays: metrics.workingDays * factor,
    totalHours: (Number(metrics.totalHours) * factor).toFixed(2),
  };
}

/**
 * Two half days on the same date overlap only when they claim the same half:
 * a morning and an afternoon request for one day can both stand.
 */
export function dayPartsOverlap(
  a: LeaveDayPart | null | undefined,
  b: LeaveDayPart | null | undefined,
): boolean {
  if (!a || !b) return true;
  return a === b;
}
