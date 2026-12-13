import Decimal from "decimal.js";
import type { EmploymentStatus, EmploymentType, Gender, WorkArrangement } from "@prisma/client";

export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  EMPLOYEE: "Punonjës",
  CONTRACTOR: "Kontraktor",
};

export const EMPLOYMENT_STATUS_LABELS: Record<EmploymentStatus, string> = {
  ACTIVE: "Aktiv",
  INACTIVE: "Jo aktiv",
  ON_LEAVE: "Në pushim",
  SUSPENDED: "Pezulluar",
  TERMINATED: "I larguar",
};

export const WORK_ARRANGEMENT_LABELS: Record<WorkArrangement, string> = {
  ON_SITE: "Fizik",
  REMOTE: "Remote",
  HYBRID: "Hybrid",
};

/**
 * Every value the column can hold, for display.
 *
 * OTHER and UNSPECIFIED are no longer offered anywhere — see GENDER_OPTIONS —
 * but they stay listed here so a record saved before that still shows a name
 * instead of a blank where its gender should be.
 */
export const GENDER_LABELS: Record<Gender, string> = {
  MALE: "Mashkull",
  FEMALE: "Femër",
  OTHER: "Tjetër",
  UNSPECIFIED: "Pa specifikuar",
};

/** The choices offered when picking a gender. */
export const GENDER_OPTIONS = [
  { value: "MALE", label: GENDER_LABELS.MALE },
  { value: "FEMALE", label: GENDER_LABELS.FEMALE },
] as const;

export function formatEur(amount: string | number | null): string {
  if (amount == null) return "—"; // redacted for this viewer
  const n = typeof amount === "string" ? Number(amount) : amount;
  if (!Number.isFinite(n)) return "—";
  // Spelled out instead of Intl.NumberFormat("sq-XK"): browsers without
  // Albanian locale data print "€13,041.00" where the server prints
  // "13 041,00 €", and every client component showing money then failed
  // hydration. This reproduces the sq-XK output exactly: no-break-space groups
  // only from five integer digits up, decimal comma, " €" suffix.
  // Decimal reads the number by its shortest decimal spelling, as Intl does, so
  // 1.005 rounds half-up to 1,01 (Number#toFixed would give 1,00).
  const fixed = new Decimal(Math.abs(n)).toFixed(2, Decimal.ROUND_HALF_UP);
  const [int, frac] = fixed.split(".") as [string, string];
  const grouped = int.length >= 5 ? int.replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0") : int;
  return `${n < 0 ? "-" : ""}${grouped},${frac}\u00a0€`;
}

export function formatSqDate(iso: string | undefined | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  // Built by hand rather than with Intl: Node's ICU printed "sq-AL" as
  // "Jan 18, 2027" while browsers print "18 jan 2027", so every client
  // component using this failed hydration. Dates are stored as UTC midnights.
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${day} ${MONTHS_SQ_SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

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

/**
 * "13 dhj 2026, 14:50" in Kosovo time, for timestamps (audit rows, events).
 * Built from numeric parts for the same reason as formatSqDate: Intl's Albanian
 * output and the runtime's own time zone both differ between server and browser.
 */
const SQ_STAMP_PARTS = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Belgrade",
  year: "numeric",
  month: "numeric",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function formatSqDateTime(iso: string | undefined | null): string {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "—";
  const p: Record<string, string> = {};
  for (const part of SQ_STAMP_PARTS.formatToParts(new Date(t))) p[part.type] = part.value;
  return `${p.day} ${MONTHS_SQ_SHORT[Number(p.month) - 1]} ${p.year}, ${p.hour}:${p.minute}`;
}

export function isoDateInput(iso: string | undefined | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}
