/**
 * A leave period as one compact string: "22–29 dhj 2026", "29 nën → 3 dhj 2026",
 * "29 dhj 2026 → 3 jan 2027". The year is written once when both ends share it.
 *
 * Built from UTC parts with a fixed month list rather than Intl: leave dates are
 * stored as UTC midnights, and Intl's "sq-AL" output differs between the server's
 * ICU and the browser's, which made the same row hydrate with two spellings.
 */
const MONTHS_SQ_SHORT = [
  "jan",
  "shk",
  "mar",
  "pri",
  "maj",
  "qer",
  "kor",
  "gus",
  "sht",
  "tet",
  "nën",
  "dhj",
] as const;

function parts(iso: string): { d: number; m: number; y: number } | null {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const date = new Date(t);
  return { d: date.getUTCDate(), m: date.getUTCMonth(), y: date.getUTCFullYear() };
}

export function formatLeaveRange(
  startIso: string,
  endIso: string,
  /** Half-day annual leave: "5 jan 2027 · gjysmë dite, paradite". */
  dayPart?: "MORNING" | "AFTERNOON" | null,
): string {
  const a = parts(startIso);
  const b = parts(endIso);
  if (!a || !b) return "—";
  const month = (p: { m: number }) => MONTHS_SQ_SHORT[p.m];
  if (dayPart) {
    return `${a.d} ${month(a)} ${a.y} · gjysmë dite, ${dayPart === "MORNING" ? "paradite" : "pasdite"}`;
  }
  if (a.y === b.y && a.m === b.m && a.d === b.d) return `${a.d} ${month(a)} ${a.y}`;
  if (a.y === b.y && a.m === b.m) return `${a.d}–${b.d} ${month(a)} ${a.y}`;
  if (a.y === b.y) return `${a.d} ${month(a)} → ${b.d} ${month(b)} ${b.y}`;
  return `${a.d} ${month(a)} ${a.y} → ${b.d} ${month(b)} ${b.y}`;
}
