import { describe, expect, it } from "vitest";
import { applyDayPart, dayPartsOverlap } from "./day-part";

describe("half-day annual leave", () => {
  it("halves days and hours for a half day, leaves whole days alone", () => {
    const whole = { workingDays: 1, totalHours: "8.00", calendarDays: 1 };
    expect(applyDayPart(whole, null)).toEqual(whole);
    expect(applyDayPart(whole, "MORNING")).toEqual({ workingDays: 0.5, totalHours: "4.00", calendarDays: 1 });
  });

  it("a holiday or weekend half day still counts nothing", () => {
    expect(applyDayPart({ workingDays: 0, totalHours: "0.00" }, "AFTERNOON")).toEqual({
      workingDays: 0,
      totalHours: "0.00",
    });
  });

  it("morning and afternoon of one day do not overlap; the same half does", () => {
    expect(dayPartsOverlap("MORNING", "AFTERNOON")).toBe(false);
    expect(dayPartsOverlap("MORNING", "MORNING")).toBe(true);
    expect(dayPartsOverlap(null, "MORNING")).toBe(true);
  });
});
