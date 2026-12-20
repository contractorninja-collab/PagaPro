import { describe, expect, it } from "vitest";
import { dirtySections, isSavableSection, mergeSectionConfiguration } from "../settings-sections";

const cfg: Record<string, string | boolean | null> = {
  minimumSalaryCurrent: "350",
  annualLeaveDaysDefault: "20",
  notifyPayrollReminders: true,
  requireMedicalCertificate: false,
};
const co: Record<string, string | null> = { legalName: "Fokus", fiscalNumber: "811", addressLine: null };

describe("settings sections", () => {
  it("takes only the saved section's keys from the draft", () => {
    const draft = { ...cfg, minimumSalaryCurrent: "400", annualLeaveDaysDefault: "25" };
    expect(mergeSectionConfiguration("pagat", cfg, draft)).toEqual({ ...cfg, minimumSalaryCurrent: "400" });
    expect(mergeSectionConfiguration("pushimet", cfg, draft)).toEqual({ ...cfg, annualLeaveDaysDefault: "25" });
    expect(mergeSectionConfiguration("kompania", cfg, draft)).toEqual(cfg);
  });

  it("marks only the sections whose fields changed", () => {
    const stored = { company: co, configuration: cfg, representativeIds: ["e1"], logoChanged: false };
    expect([...dirtySections(stored, stored)]).toEqual([]);
    const draft = {
      company: { ...co, addressLine: "Rr. Nëna Terezë" },
      configuration: { ...cfg, notifyPayrollReminders: false },
      representativeIds: ["e2"],
      logoChanged: true,
    };
    expect([...dirtySections(stored, draft)].sort()).toEqual(["autorizuari", "dokumentet", "kompania", "njoftimet"]);
  });

  it("treats empty and null as the same value", () => {
    const stored = { company: co, configuration: { ...cfg, minimumSalaryCurrent: null }, representativeIds: [], logoChanged: false };
    const draft = { ...stored, configuration: { ...cfg, minimumSalaryCurrent: undefined as unknown as null } };
    expect(dirtySections(stored, draft).has("pagat")).toBe(false);
  });

  it("knows which tabs save as a section", () => {
    expect(isSavableSection("pagat")).toBe(true);
    expect(isSavableSection("festat")).toBe(false);
    expect(isSavableSection(null)).toBe(false);
  });
});
