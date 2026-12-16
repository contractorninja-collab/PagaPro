import { describe, expect, it } from "vitest";
import { contractTermFromGeneration } from "../helpers/contract-term-from-generation";

const start = new Date("2026-12-16T00:00:00.000Z");
const end = new Date("2027-12-16T00:00:00.000Z");

describe("contractTermFromGeneration", () => {
  it("fixed-term and internship contracts save their end date", () => {
    for (const subtype of ["AFAT_I_CAKTUAR", "PRAKTIKANT"] as const) {
      expect(contractTermFromGeneration({ subtype, contractStartDate: start, contractEndDate: end })).toEqual({
        contractType: "FIXED_TERM",
        contractStartDate: start,
        contractEndDate: end,
      });
    }
  });

  it("an open-ended contract clears any earlier end date", () => {
    expect(
      contractTermFromGeneration({ subtype: "AFAT_I_PACAKTUAR", contractStartDate: start, contractEndDate: null }),
    ).toEqual({ contractType: "INDEFINITE", contractStartDate: start, contractEndDate: null });
  });

  it("a specific-task contract keeps an end date only if one was given", () => {
    expect(
      contractTermFromGeneration({ subtype: "KONTRATE_SPECIFIKE", contractStartDate: start, contractEndDate: null }),
    ).toEqual({ contractType: "SPECIFIC_TASK", contractStartDate: start, contractEndDate: null });
  });

  it("changes nothing for annexes, regenerations, or a fixed-term contract missing its end date", () => {
    expect(contractTermFromGeneration({ subtype: null, contractStartDate: start, contractEndDate: end })).toBeNull();
    expect(
      contractTermFromGeneration({ subtype: "AFAT_I_CAKTUAR", contractStartDate: undefined, contractEndDate: end }),
    ).toBeNull();
    expect(
      contractTermFromGeneration({ subtype: "AFAT_I_CAKTUAR", contractStartDate: start, contractEndDate: null }),
    ).toBeNull();
  });
});
