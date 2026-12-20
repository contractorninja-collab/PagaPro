import type { PitBandSnapshot } from "../types";
import {
  KOSOVO_DEFAULT_PENSION_EMPLOYEE_RATE,
  KOSOVO_DEFAULT_PENSION_EMPLOYER_RATE,
  KOSOVO_MONTHLY_PIT_BANDS,
} from "@/modules/payroll/constants/kosovo-payroll";

/**
 * Kosovo's statutory payroll values, managed by PagaPRO — not by each
 * company. One dated table: payroll takes the row in force for the payroll
 * month, Konfigurimet shows it read-only with its source, and when the law
 * changes a new row goes here and every company follows from that month.
 *
 * A locked payroll keeps the snapshot it was calculated with.
 *
 * Pure — no DB, no IO.
 */
export interface KosovoLegalValues {
  /** YYYY-MM-DD, inclusive. */
  effectiveFrom: string;
  /** Gross, euro. Below it the payroll warns; it does not change any amount. */
  minimumMonthlyGross: string;
  minimumWageSource: string;
  /** Trust (pension) rates on gross, decimal fractions. */
  pensionEmployeeRate: string;
  pensionEmployerRate: string;
  pensionSource: string;
  pitBands: readonly PitBandSnapshot[];
  pitSource: string;
}

const PENSION_SOURCE = "Ligji për Fondet Pensionale të Kosovës — 5% punonjësi + 5% punëdhënësi";
const PIT_SOURCE =
  "Ligji nr. 05/L-028 për Tatimin në të Ardhurat Personale, ndryshuar me Ligjin nr. 08/L-142 — 0% deri 250 €, 8% deri 450 €, 10% mbi";

const BASE = {
  pensionEmployeeRate: KOSOVO_DEFAULT_PENSION_EMPLOYEE_RATE,
  pensionEmployerRate: KOSOVO_DEFAULT_PENSION_EMPLOYER_RATE,
  pensionSource: PENSION_SOURCE,
  pitBands: KOSOVO_MONTHLY_PIT_BANDS,
  pitSource: PIT_SOURCE,
} as const;

/** Oldest first. Add a row when the law changes; never edit a past one. */
export const KOSOVO_LEGAL_VALUES: readonly KosovoLegalValues[] = [
  {
    ...BASE,
    // Decision 02/218 (28.08.2024) replaced the 2011 age-based 130/170 € floor.
    // Earlier dates fall back to this row; PagaPRO holds no payrolls before it.
    effectiveFrom: "2024-10-01",
    minimumMonthlyGross: "350",
    minimumWageSource: "Vendimi i Qeverisë nr. 02/218 (28.08.2024) — 350 € nga 1 tetori 2024",
  },
  {
    ...BASE,
    effectiveFrom: "2026-01-01",
    minimumMonthlyGross: "425",
    minimumWageSource: "Vendimi i Qeverisë nr. 10/273 (31.10.2025) — 425 € nga 1 janari 2026",
  },
  {
    ...BASE,
    effectiveFrom: "2026-07-01",
    minimumMonthlyGross: "500",
    minimumWageSource: "Vendimi i Qeverisë nr. 10/273 (31.10.2025) — 500 € nga 1 korriku 2026",
  },
];

function isoDay(d: Date | string): string {
  return typeof d === "string" ? d.slice(0, 10) : d.toISOString().slice(0, 10);
}

/** The row in force on a date (UTC day). Before the first row, the first row. */
export function kosovoLegalValuesOn(date: Date | string): KosovoLegalValues {
  const day = isoDay(date);
  let current = KOSOVO_LEGAL_VALUES[0]!;
  for (const row of KOSOVO_LEGAL_VALUES) {
    if (row.effectiveFrom <= day) current = row;
  }
  return current;
}

/** The next scheduled change after a date, if one is already in the table. */
export function nextKosovoLegalChange(date: Date | string): KosovoLegalValues | null {
  const day = isoDay(date);
  return KOSOVO_LEGAL_VALUES.find((r) => r.effectiveFrom > day) ?? null;
}

/** Trust rate as percent points for display: "0.05" → "5". */
export function ratePercent(rate: string): string {
  const n = Number(rate) * 100;
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}
