import { describe, expect, it } from "vitest";
import { contractEndState, formatTenure, monthsBetween } from "./employee-list-views";

describe("contractEndState", () => {
  const today = "2026-12-13T10:00:00.000Z";
  it("is none without an end date", () => {
    expect(contractEndState(null, today)).toEqual({ kind: "none" });
  });
  it("warns within 60 days, counting whole days", () => {
    expect(contractEndState("2026-12-31T00:00:00.000Z", today)).toEqual({ kind: "soon", daysLeft: 18 });
    expect(contractEndState("2027-02-11T00:00:00.000Z", today)).toEqual({ kind: "soon", daysLeft: 60 });
    expect(contractEndState("2026-12-13T00:00:00.000Z", today)).toEqual({ kind: "soon", daysLeft: 0 });
  });
  it("is ok beyond 60 days", () => {
    expect(contractEndState("2027-02-12T00:00:00.000Z", today)).toEqual({ kind: "ok" });
  });
  it("reports how long ago an end date passed", () => {
    expect(contractEndState("2026-12-10T00:00:00.000Z", today)).toEqual({ kind: "expired", daysAgo: 3 });
  });
});

describe("formatTenure", () => {
  it("counts whole months", () => {
    expect(monthsBetween("2023-02-01", "2026-11-30")).toBe(45);
    expect(formatTenure("2023-02-01", "2026-11-30")).toBe("3 v 9 m");
    expect(formatTenure("2023-02-01", "2026-12-01")).toBe("3 v 10 m");
  });
  it("drops the zero part", () => {
    expect(formatTenure("2025-05-01", "2025-12-31")).toBe("7 m");
    expect(formatTenure("2025-01-15", "2026-01-15")).toBe("1 v");
  });
  it("marks a stay shorter than a month", () => {
    expect(formatTenure("2026-03-10", "2026-03-30")).toBe("< 1 m");
    expect(formatTenure("2026-03-10", "2026-03-01")).toBe("< 1 m");
  });
});
