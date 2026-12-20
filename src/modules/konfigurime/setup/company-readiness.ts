/**
 * "Kompania gati N/M" — the onboarding check that stays useful after setup.
 *
 * The first-run wizard (setup-steps) walks a new company through the order
 * that works. Once it is done this takes over: the same facts, re-read on
 * every visit, so things that go stale later show up too — a signer who
 * left the company, a new year without holidays.
 *
 * Pure — derived from the Konfigurimet page DTO, nothing stored.
 */

import type { KonfigurimeTabId } from "@/components/konfigurime/konfigurime-tabs";

export interface ReadinessCheck {
  id: "kompania" | "autorizuari" | "pagat" | "pushimet" | "festat" | "pozitat" | "logoja";
  label: string;
  ok: boolean;
  /** What to fix, when not ok. */
  hint: string | null;
  tab: KonfigurimeTabId;
  optional: boolean;
}

export interface ReadinessSource {
  companyLogoStorageKey: string | null;
  company: { legalName: string; fiscalNumber: string | null; addressLine: string | null };
  representatives: { employeeId: string | null; fullName: string }[];
  configuration: {
    minimumSalaryCurrent: string | null;
    trustContributionPercent: string | null;
    standardWeeklyHours: string | null;
    annualLeaveDaysDefault: string | null;
    workingDaysPerWeek: string | null;
  };
  holidaySettings: { defaultYear: number; holidays: unknown[] };
  jobTitles: { status: string }[];
  /** ACTIVE employees only. */
  employees: { id: string }[];
}

const filled = (v: string | null | undefined) => v != null && v.trim().length > 0;

function missing(parts: Array<[boolean, string]>): string | null {
  const gaps = parts.filter(([ok]) => !ok).map(([, name]) => name);
  return gaps.length ? `Mungon: ${gaps.join(", ")}.` : null;
}

export function companyReadiness(src: ReadinessSource): ReadinessCheck[] {
  const company = missing([
    [filled(src.company.legalName), "emri"],
    [filled(src.company.fiscalNumber), "NUI"],
    [filled(src.company.addressLine), "adresa"],
  ]);

  const signer = src.representatives.find((r) => r.employeeId);
  const signerActive = signer != null && src.employees.some((e) => e.id === signer.employeeId);
  const signerHint = !signer
    ? "Zgjidhni personin që nënshkruan kontratat dhe dokumentet."
    : signerActive
      ? null
      : `${signer.fullName || "Personi i zgjedhur"} nuk është më punonjës aktiv. Zgjidhni dikë tjetër.`;

  const c = src.configuration;
  const payroll = missing([
    [filled(c.minimumSalaryCurrent), "paga minimale"],
    [filled(c.trustContributionPercent), "përqindja e Trustit"],
    [filled(c.standardWeeklyHours), "orët javore"],
  ]);
  const leave = missing([
    [filled(c.annualLeaveDaysDefault), "ditët vjetore"],
    [filled(c.workingDaysPerWeek), "ditët e punës në javë"],
  ]);

  const year = src.holidaySettings.defaultYear;
  const hasHolidays = src.holidaySettings.holidays.length > 0;
  const hasJobTitle = src.jobTitles.some((j) => j.status === "ACTIVE");

  return [
    { id: "kompania", label: "Të dhënat e kompanisë", ok: company == null, hint: company, tab: "kompania", optional: false },
    { id: "autorizuari", label: "Personi i autorizuar", ok: signerActive, hint: signerHint, tab: "autorizuari", optional: false },
    { id: "pozitat", label: "Pozitat e punës", ok: hasJobTitle, hint: hasJobTitle ? null : "Krijoni të paktën një pozitë.", tab: "pozitat", optional: false },
    { id: "pagat", label: "Parametrat e pagës", ok: payroll == null, hint: payroll, tab: "pagat", optional: false },
    { id: "pushimet", label: "Politika e pushimeve", ok: leave == null, hint: leave, tab: "pushimet", optional: false },
    {
      id: "festat",
      label: `Festat e ${year}`,
      ok: hasHolidays,
      hint: hasHolidays ? null : `Nuk ka asnjë festë për ${year}. Pa to, ditët e punës dhe pushimet llogariten gabim.`,
      tab: "festat",
      optional: false,
    },
    {
      id: "logoja",
      label: "Logoja",
      ok: filled(src.companyLogoStorageKey),
      hint: filled(src.companyLogoStorageKey) ? null : "Shfaqet në krye të dokumenteve.",
      tab: "dokumentet",
      optional: true,
    },
  ];
}

export function readinessScore(checks: ReadinessCheck[]): { done: number; total: number; ready: boolean } {
  const required = checks.filter((c) => !c.optional);
  const done = required.filter((c) => c.ok).length;
  return { done, total: required.length, ready: done === required.length };
}
