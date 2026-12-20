import { describe, expect, it } from "vitest";
import {
  KOSOVO_LEGAL_VALUES,
  kosovoLegalValuesOn,
  nextKosovoLegalChange,
  ratePercent,
} from "../kosovo-legal-values";
import { KOSOVO_MINIMUM_MONTHLY_GROSS } from "../minimum-wage";

describe("Kosovo legal values", () => {
  it("steps the minimum wage on the decided dates", () => {
    expect(kosovoLegalValuesOn("2025-12-31").minimumMonthlyGross).toBe("350");
    expect(kosovoLegalValuesOn("2026-01-01").minimumMonthlyGross).toBe("425");
    expect(kosovoLegalValuesOn("2026-06-30").minimumMonthlyGross).toBe("425");
    expect(kosovoLegalValuesOn("2026-07-01").minimumMonthlyGross).toBe("500");
    expect(kosovoLegalValuesOn(new Date(Date.UTC(2026, 11, 31, 23, 59))).minimumMonthlyGross).toBe("500");
  });

  it("falls back to the first row before it", () => {
    expect(kosovoLegalValuesOn("2023-05-01").minimumMonthlyGross).toBe("350");
  });

  it("keeps Trust at 5% + 5%", () => {
    const v = kosovoLegalValuesOn("2026-12-20");
    expect([v.pensionEmployeeRate, v.pensionEmployerRate]).toEqual(["0.05", "0.05"]);
    expect(ratePercent(v.pensionEmployeeRate)).toBe("5");
  });

  it("knows the next scheduled change", () => {
    expect(nextKosovoLegalChange("2026-03-15")?.effectiveFrom).toBe("2026-07-01");
    expect(nextKosovoLegalChange("2026-12-20")).toBeNull();
  });

  it("is sorted and its latest row matches the engine default", () => {
    const dates = KOSOVO_LEGAL_VALUES.map((r) => r.effectiveFrom);
    expect([...dates].sort()).toEqual(dates);
    expect(KOSOVO_LEGAL_VALUES.at(-1)?.minimumMonthlyGross).toBe(KOSOVO_MINIMUM_MONTHLY_GROSS);
  });
});
