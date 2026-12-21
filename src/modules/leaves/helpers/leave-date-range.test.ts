import { describe, expect, it } from "vitest";
import { formatLeaveRange, humanizeLeaveTimelineBody } from "./leave-date-range";

describe("formatLeaveRange", () => {
  it("writes a single day once", () => {
    expect(formatLeaveRange("2026-12-22T00:00:00.000Z", "2026-12-22T00:00:00.000Z")).toBe("22 dhj 2026");
  });
  it("collapses a range inside one month", () => {
    expect(formatLeaveRange("2026-12-22T00:00:00.000Z", "2026-12-29T00:00:00.000Z")).toBe("22–29 dhj 2026");
  });
  it("names both months inside one year", () => {
    expect(formatLeaveRange("2026-11-29T00:00:00.000Z", "2026-12-03T00:00:00.000Z")).toBe("29 nën → 3 dhj 2026");
  });
  it("writes both years across a new year", () => {
    expect(formatLeaveRange("2026-12-29T00:00:00.000Z", "2027-01-04T00:00:00.000Z")).toBe(
      "29 dhj 2026 → 4 jan 2027",
    );
  });
  it("reads the UTC date, not the local one", () => {
    expect(formatLeaveRange("2026-03-01T00:00:00.000Z", "2026-03-01T23:30:00.000Z")).toBe("1 mar 2026");
  });
  it("returns a dash for unparseable input", () => {
    expect(formatLeaveRange("nope", "2026-03-01")).toBe("—");
  });
});

describe("humanizeLeaveTimelineBody", () => {
  const labels = { PUSHIM_VJETOR: "Pushim vjetor" };

  it("reads the old enum-and-ISO body in words", () => {
    expect(humanizeLeaveTimelineBody("PUSHIM_VJETOR: 2026-12-28 / 2026-12-28", labels)).toBe(
      "Pushim vjetor · 28 dhj 2026",
    );
    expect(humanizeLeaveTimelineBody("PUSHIM_VJETOR: 2027-01-04 / 2027-01-15", labels)).toBe(
      "Pushim vjetor · 4–15 jan 2027",
    );
  });

  it("leaves anything else alone", () => {
    expect(humanizeLeaveTimelineBody(null, labels)).toBeNull();
    expect(humanizeLeaveTimelineBody("Pushim vjetor · 28 dhj 2026", labels)).toBe("Pushim vjetor · 28 dhj 2026");
    expect(humanizeLeaveTimelineBody("UNKNOWN_TYPE: 2026-12-28 / 2026-12-28", labels)).toBe(
      "UNKNOWN_TYPE: 2026-12-28 / 2026-12-28",
    );
  });
});
