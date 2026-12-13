/**
 * Pure view helpers for the Punonjësit list's tailored tabs (Kontraktorët,
 * Ish-punonjësit). Dates come in as ISO strings; comparisons use UTC days so
 * the result does not shift with the viewer's time zone.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Contracts are flagged this many days before they end. */
export const CONTRACT_WARNING_DAYS = 60;

function utcDay(iso: string): number {
  const d = new Date(iso);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

export type ContractEndState =
  | { kind: "none" }
  | { kind: "ok" }
  | { kind: "soon"; daysLeft: number }
  | { kind: "expired"; daysAgo: number };

export function contractEndState(endIso: string | null, todayIso: string): ContractEndState {
  if (!endIso) return { kind: "none" };
  const diff = Math.round((utcDay(endIso) - utcDay(todayIso)) / DAY_MS);
  if (diff < 0) return { kind: "expired", daysAgo: -diff };
  if (diff <= CONTRACT_WARNING_DAYS) return { kind: "soon", daysLeft: diff };
  return { kind: "ok" };
}

/** Whole calendar months from start to end (end day counts once reached). */
export function monthsBetween(startIso: string, endIso: string): number {
  const s = new Date(startIso);
  const e = new Date(endIso);
  let months = (e.getUTCFullYear() - s.getUTCFullYear()) * 12 + (e.getUTCMonth() - s.getUTCMonth());
  if (e.getUTCDate() < s.getUTCDate()) months -= 1;
  return Math.max(0, months);
}

/** "3 v 10 m", "8 m", "1 v", or "< 1 m" for a stay shorter than a month. */
export function formatTenure(startIso: string, endIso: string): string {
  const total = monthsBetween(startIso, endIso);
  if (total === 0) return "< 1 m";
  const years = Math.floor(total / 12);
  const months = total % 12;
  if (years === 0) return `${months} m`;
  if (months === 0) return `${years} v`;
  return `${years} v ${months} m`;
}
