import { describe, expect, it } from "vitest";
import { companyReadiness, readinessScore, type ReadinessSource } from "../company-readiness";

const ready: ReadinessSource = {
  companyLogoStorageKey: null,
  company: { legalName: "Fokus", fiscalNumber: "811234567", addressLine: "Prishtinë" },
  representatives: [{ employeeId: "e1", fullName: "Arta Krasniqi" }],
  configuration: {
    minimumSalaryCurrent: "350",
    trustContributionPercent: "5",
    standardWeeklyHours: "40",
    annualLeaveDaysDefault: "20",
    workingDaysPerWeek: "5",
  },
  holidaySettings: { defaultYear: 2027, holidays: [{}] },
  jobTitles: [{ status: "ACTIVE" }],
  employees: [{ id: "e1" }],
};

describe("companyReadiness", () => {
  it("is ready without the optional logo", () => {
    expect(readinessScore(companyReadiness(ready))).toEqual({ done: 6, total: 6, ready: true });
  });

  it("flags a signer who is no longer an active employee", () => {
    const checks = companyReadiness({ ...ready, employees: [] });
    const signer = checks.find((c) => c.id === "autorizuari");
    expect(signer?.ok).toBe(false);
    expect(signer?.hint).toBe("Arta Krasniqi nuk është më punonjës aktiv. Zgjidhni dikë tjetër.");
  });

  it("names what is missing and the year without holidays", () => {
    const checks = companyReadiness({
      ...ready,
      company: { ...ready.company, fiscalNumber: null, addressLine: " " },
      holidaySettings: { defaultYear: 2027, holidays: [] },
    });
    expect(checks.find((c) => c.id === "kompania")?.hint).toBe("Mungon: NUI, adresa.");
    expect(checks.find((c) => c.id === "festat")?.label).toBe("Festat e 2027");
    expect(readinessScore(checks)).toEqual({ done: 4, total: 6, ready: false });
  });
});
