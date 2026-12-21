/**
 * Konfigurimet save one section at a time. A section sends its own fields
 * and the server keeps the stored value of everything else — so an empty
 * field in "Personi i autorizuar" no longer blocks saving "Pagat", and
 * half-typed edits in another section are never saved by accident.
 *
 * Pure: the configurator builds its payload from this, tests read it directly.
 */

export type SavableSection = "kompania" | "autorizuari" | "dokumentet" | "pagat" | "pushimet" | "njoftimet";

export const SAVABLE_SECTIONS: readonly SavableSection[] = [
  "kompania",
  "autorizuari",
  "dokumentet",
  "pagat",
  "pushimet",
  "njoftimet",
];

export function isSavableSection(v: string | null | undefined): v is SavableSection {
  return v != null && (SAVABLE_SECTIONS as readonly string[]).includes(v);
}

/** Configuration keys each section owns. Kompania and Autorizuari own none. */
export const SECTION_CONFIG_KEYS = {
  kompania: [],
  autorizuari: [],
  dokumentet: ["contractReferencePrefix", "payrollPdfPrefix", "generalDocumentPrefix", "requireMedicalCertificate"],
  pagat: ["minimumSalaryCurrent", "minimumSalaryFromJuly1", "trustContributionPercent", "standardWeeklyHours"],
  pushimet: [
    "annualLeaveDaysDefault",
    "personalLeaveDaysDefault",
    "medicalLeaveDaysDefault",
    "workingDaysPerWeek",
    "annualLeaveAccrualMode",
    "annualLeaveRoundingMode",
    "allowNegativeAnnualLeaveBalance",
    "medicalLeavePolicyNote",
  ],
  njoftimet: ["notifyContractExpiring", "notifyPayrollReminders", "notifyLeaveApprovals", "notifyEmployeeWarnings", "notifyEmployeesWhatsApp"],
} as const satisfies Record<SavableSection, readonly string[]>;

/** Stored configuration with this section's keys taken from the draft. */
export function mergeSectionConfiguration<C extends Record<string, unknown>>(
  section: SavableSection,
  stored: C,
  draft: C,
): C {
  const out = { ...stored };
  for (const k of SECTION_CONFIG_KEYS[section] as readonly string[]) {
    (out as Record<string, unknown>)[k] = draft[k];
  }
  return out;
}

const same = (a: unknown, b: unknown) => (a ?? null) === (b ?? null);

export interface SectionDraftState<Co, C> {
  company: Co;
  configuration: C;
  /** Signer ids in order (null = an unfilled row). */
  representativeIds: (string | null)[];
  logoChanged: boolean;
}

/** Sections whose draft differs from what is stored — the nav dot and the Save button. */
export function dirtySections<Co extends Record<string, unknown>, C extends Record<string, unknown>>(
  stored: SectionDraftState<Co, C>,
  draft: SectionDraftState<Co, C>,
): Set<SavableSection> {
  const out = new Set<SavableSection>();
  if (Object.keys({ ...stored.company, ...draft.company }).some((k) => !same(stored.company[k], draft.company[k]))) {
    out.add("kompania");
  }
  if (
    stored.representativeIds.length !== draft.representativeIds.length ||
    stored.representativeIds.some((id, i) => !same(id, draft.representativeIds[i]))
  ) {
    out.add("autorizuari");
  }
  for (const section of ["dokumentet", "pagat", "pushimet", "njoftimet"] as const) {
    const keys = SECTION_CONFIG_KEYS[section] as readonly string[];
    if (keys.some((k) => !same(stored.configuration[k], draft.configuration[k]))) out.add(section);
  }
  if (draft.logoChanged) out.add("dokumentet");
  return out;
}
