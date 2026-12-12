import { describe, expect, it } from "vitest";
import type { TemplateMappingJson } from "../types/template-mapping";
import { validateResolvedValues } from "../validators/document-template-validator";

const placeholders = (keys: string[], required = false): TemplateMappingJson => ({
  blankFields: [],
  placeholders: keys.map((key) => ({ key, required, fallback: "" })),
});

describe("validateResolvedValues", () => {
  it("requires the issue floor even where the mapping marks it optional", () => {
    // The bundled contract mappings ship NUI and signer as required: false.
    const errors = validateResolvedValues(
      placeholders(["company_nui", "authorized_person_name", "employee_department"]),
      { company_nui: "", authorized_person_name: "", employee_department: "" },
    );
    expect(errors.map((e) => e.key)).toEqual(["company_nui", "authorized_person_name"]);
  });

  it("labels fields in Albanian from the registry", () => {
    const [err] = validateResolvedValues(placeholders(["company_nui"]), {});
    expect(err?.label).toBe("NUI (numri fiskal)");
    expect(err?.message).toBe("NUI (numri fiskal) mungon.");
  });

  it("leaves optional fields optional", () => {
    expect(
      validateResolvedValues(placeholders(["employee_qualification", "termination_reason"]), {}, {
        category: "TERMINATION",
      }),
    ).toEqual([]);
  });

  it("checks only keys the template uses", () => {
    // An open-ended contract has no end date to fill.
    const errors = validateResolvedValues(placeholders(["company_name"]), { company_name: "Shpk" });
    expect(errors).toEqual([]);
  });

  it("is satisfied by a value, an override already merged in, or a fallback", () => {
    const mapping: TemplateMappingJson = {
      blankFields: [],
      placeholders: [
        { key: "company_nui", required: false, fallback: "" },
        { key: "document_place", required: false, fallback: "Prishtinë" },
      ],
    };
    expect(validateResolvedValues(mapping, { company_nui: "811234567" })).toEqual([]);
  });

  it("treats whitespace as empty", () => {
    expect(validateResolvedValues(placeholders(["company_nui"]), { company_nui: "   " })).toHaveLength(1);
  });

  it("uses the category registry, so a warning without its summary is caught before render", () => {
    const errors = validateResolvedValues(placeholders(["warning_summary"]), {}, { category: "WARNING" });
    expect(errors.map((e) => e.key)).toEqual(["warning_summary"]);
  });

  it("asks for a key once even when the template prints it twice", () => {
    const mapping: TemplateMappingJson = {
      blankFields: [
        { index: 1, placeholderKey: "employee_name", label: "Emri i punonjësit", required: true },
        { index: 9, placeholderKey: "employee_name", label: "Emri i punonjësit", required: true },
      ],
      placeholders: [],
    };
    expect(validateResolvedValues(mapping, {})).toHaveLength(1);
  });

  it("names a known field by its registry label, not the paragraph text stored with the blank", () => {
    const mapping: TemplateMappingJson = {
      blankFields: [
        { index: 2, placeholderKey: "authorized_person_name", label: "të cilin e përfaqëson: ______", required: false },
        { index: 7, placeholderKey: "shift_pattern", label: "Turni", required: true },
      ],
      placeholders: [],
    };
    expect(validateResolvedValues(mapping, {}).map((e) => e.label)).toEqual([
      "Emri i personit të autorizuar",
      "Turni",
    ]);
  });

  describe("termination templates", () => {
    const termination = placeholders(["termination_reason", "termination_details"]);
    const empty = { termination_reason: "", termination_details: "" };
    const missing = (terminationWorkflowKey: string | null) =>
      validateResolvedValues(termination, empty, { category: "TERMINATION", terminationWorkflowKey }).map(
        (e) => e.key,
      );

    it("requires the reason on an employer's decision", () => {
      expect(missing("NGA_PUNEDHENESI")).toEqual(["termination_reason"]);
      expect(missing("PA_PARALAJMERIM")).toEqual(["termination_reason"]);
    });

    it("does not ask a resignation or a mutual agreement for a reason", () => {
      expect(missing("LARGIM_VULLNETAR")).toEqual([]);
      expect(missing("MARREVESHJE_E_DYANSHME")).toEqual([]);
      expect(missing(null)).toEqual([]);
    });

    it("requires the details on a manual decision, as the case form does", () => {
      expect(missing("MANUAL")).toEqual(["termination_details"]);
    });

    it("labels the reason in Albanian and is satisfied once it is given", () => {
      const [err] = validateResolvedValues(termination, empty, {
        category: "TERMINATION",
        terminationWorkflowKey: "NGA_PUNEDHENESI",
      });
      expect(err?.label).toBe("Arsyeja");
      expect(
        validateResolvedValues(termination, { termination_reason: "Shkelje e rëndë e detyrave" }, {
          category: "TERMINATION",
          terminationWorkflowKey: "NGA_PUNEDHENESI",
        }),
      ).toEqual([]);
    });
  });
});
