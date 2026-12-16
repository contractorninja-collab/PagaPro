import type { ContractTermType, DocumentTemplateSubtype } from "@prisma/client";

export interface ContractTermUpdate {
  contractType: ContractTermType;
  contractStartDate: Date;
  contractEndDate: Date | null;
}

/**
 * What a freshly generated employment contract says about the employee's
 * contract term, so the employee record (which drives expiry reminders)
 * matches the signed document.
 *
 * Returns null when the generation says nothing about the term:
 * - no subtype (annexes, other contract-category templates);
 * - no start date — a regeneration of an earlier document, which re-renders
 *   from the employee's stored dates rather than setting new ones;
 * - a fixed-term subtype without an end date (the composer requires one, so
 *   this is a malformed request; never turn it into an open-ended contract).
 */
export function contractTermFromGeneration(input: {
  subtype: DocumentTemplateSubtype | null;
  contractStartDate: Date | undefined;
  contractEndDate: Date | null | undefined;
}): ContractTermUpdate | null {
  const { subtype, contractStartDate, contractEndDate } = input;
  if (!subtype || !contractStartDate) return null;
  switch (subtype) {
    case "AFAT_I_CAKTUAR":
    case "PRAKTIKANT":
      return contractEndDate
        ? { contractType: "FIXED_TERM", contractStartDate, contractEndDate }
        : null;
    case "AFAT_I_PACAKTUAR":
      return { contractType: "INDEFINITE", contractStartDate, contractEndDate: null };
    case "KONTRATE_SPECIFIKE":
      return {
        contractType: "SPECIFIC_TASK",
        contractStartDate,
        contractEndDate: contractEndDate ?? null,
      };
  }
}
