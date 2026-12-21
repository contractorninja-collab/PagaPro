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

/**
 * Leave-created timeline rows used to be written as "PUSHIM_VJETOR: 2026-12-28 / 2026-12-28"
 * — the enum and ISO dates, shown verbatim in the activity feed. New rows are
 * written in words; this reads the old ones the same way. Anything else passes through.
 */
const LEGACY_LEAVE_BODY = /^([A-Z_]+): (\d{4}-\d{2}-\d{2}) \/ (\d{4}-\d{2}-\d{2})$/;

export function humanizeLeaveTimelineBody(
  body: string | null,
  typeLabels: Readonly<Record<string, string>>,
): string | null {
  if (!body) return body;
  const m = LEGACY_LEAVE_BODY.exec(body.trim());
  if (!m) return body;
  const [, type, start, end] = m;
  const label = typeLabels[type!];
  if (!label) return body;
  return `${label} · ${formatLeaveRange(`${start}T00:00:00.000Z`, `${end}T00:00:00.000Z`)}`;
}
