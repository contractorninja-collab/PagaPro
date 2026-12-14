import { describe, expect, it } from "vitest";
import {
  assessAtkMonth,
  atkDueDate,
  atkMonthsForYear,
  checkAtkFilingDate,
} from "./atk-overview";

// 13 Dec 2026, 19:00 UTC = 20:00 in Kosovo (CET).
const NOW = new Date("2026-12-13T19:00:00Z");

describe("atkDueDate", () => {
  it("is the 15th of the following month, rolling over the year", () => {
    expect(atkDueDate(2026, 11).toISOString().slice(0, 10)).toBe("2026-12-15");
    expect(atkDueDate(2026, 12).toISOString().slice(0, 10)).toBe("2027-01-15");
  });
});

describe("assessAtkMonth", () => {
  it("marks a declared and paid month as done, never overdue", () => {
    const r = assessAtkMonth(
      {
        year: 2026,
        month: 10,
        payrollStatus: "LOCKED",
        hasActiveExport: true,
        declared: true,
        paid: true,
      },
      NOW,
    );
    expect(r).toMatchObject({
      state: "done",
      dueDate: "2026-11-15",
      overdue: false,
    });
    expect(r.daysLeft).toBe(-28);
  });

  it("keeps a month with a workbook but no declaration open, and overdue after the 15th", () => {
    expect(
      assessAtkMonth(
        {
          year: 2026,
          month: 11,
          payrollStatus: "APPROVED",
          hasActiveExport: true,
        },
        NOW,
      ),
    ).toMatchObject({ state: "ready", overdue: false });
    expect(
      assessAtkMonth(
        {
          year: 2026,
          month: 10,
          payrollStatus: "LOCKED",
          hasActiveExport: true,
        },
        NOW,
      ),
    ).toMatchObject({ state: "ready", overdue: true });
  });

  it("treats declared-but-unpaid as unsettled once the deadline passes", () => {
    expect(
      assessAtkMonth(
        {
          year: 2026,
          month: 10,
          payrollStatus: "LOCKED",
          hasActiveExport: true,
          declared: true,
        },
        NOW,
      ),
    ).toMatchObject({ state: "declared", overdue: true });
  });

  it("accepts a declaration without a PagaPRO workbook (filed by hand in EDI)", () => {
    expect(
      assessAtkMonth(
        {
          year: 2026,
          month: 10,
          payrollStatus: "ARCHIVED",
          hasActiveExport: false,
          declared: true,
          paid: true,
        },
        NOW,
      ).state,
    ).toBe("done");
  });

  it("ignores recorded filings on a payroll that is not approved", () => {
    expect(
      assessAtkMonth(
        {
          year: 2026,
          month: 11,
          payrollStatus: "DRAFT",
          hasActiveExport: false,
          declared: true,
          paid: true,
        },
        NOW,
      ).state,
    ).toBe("in_progress");
  });

  it("flags an approved month without a workbook, overdue once the 15th passes", () => {
    const due = assessAtkMonth(
      {
        year: 2026,
        month: 11,
        payrollStatus: "APPROVED",
        hasActiveExport: false,
      },
      NOW,
    );
    expect(due).toMatchObject({
      state: "no_file",
      daysLeft: 2,
      overdue: false,
    });
    const late = assessAtkMonth(
      {
        year: 2026,
        month: 10,
        payrollStatus: "ARCHIVED",
        hasActiveExport: false,
      },
      NOW,
    );
    expect(late).toMatchObject({ state: "no_file", overdue: true });
  });

  it("treats a draft or reviewed payroll as in progress", () => {
    expect(
      assessAtkMonth(
        {
          year: 2026,
          month: 11,
          payrollStatus: "REVIEWED",
          hasActiveExport: false,
        },
        NOW,
      ).state,
    ).toBe("in_progress");
    // A workbook cannot exist before approval; even if one did, the month is not ready.
    expect(
      assessAtkMonth(
        { year: 2026, month: 9, payrollStatus: "DRAFT", hasActiveExport: true },
        NOW,
      ),
    ).toMatchObject({ state: "in_progress", overdue: true });
  });

  it("separates the running month from an ended month with no payroll", () => {
    expect(
      assessAtkMonth(
        { year: 2026, month: 12, payrollStatus: null, hasActiveExport: false },
        NOW,
      ),
    ).toMatchObject({
      state: "open",
      dueDate: "2027-01-15",
      daysLeft: 33,
      overdue: false,
    });
    expect(
      assessAtkMonth(
        { year: 2026, month: 8, payrollStatus: null, hasActiveExport: false },
        NOW,
      ),
    ).toMatchObject({ state: "missing", overdue: true });
  });

  it("counts days on the Kosovo calendar, not UTC", () => {
    // 23:30 UTC on 14 Dec is already 15 Dec in Kosovo: the deadline is today.
    const r = assessAtkMonth(
      {
        year: 2026,
        month: 11,
        payrollStatus: "APPROVED",
        hasActiveExport: false,
      },
      new Date("2026-12-14T23:30:00Z"),
    );
    expect(r.daysLeft).toBe(0);
    expect(r.overdue).toBe(false);
  });
});

describe("atkMonthsForYear", () => {
  const START_2025_MAR = { year: 2025, month: 3 };

  it("lists the current year up to this month, newest first", () => {
    expect(atkMonthsForYear(2026, NOW, START_2025_MAR)).toEqual([
      12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1,
    ]);
    expect(
      atkMonthsForYear(2026, new Date("2026-03-02T10:00:00Z"), START_2025_MAR),
    ).toEqual([3, 2, 1]);
  });

  it("starts at the first payroll, so earlier months never read as missed", () => {
    expect(atkMonthsForYear(2025, NOW, START_2025_MAR)).toEqual([
      12, 11, 10, 9, 8, 7, 6, 5, 4, 3,
    ]);
    expect(atkMonthsForYear(2026, NOW, { year: 2026, month: 12 })).toEqual([
      12,
    ]);
    expect(atkMonthsForYear(2024, NOW, START_2025_MAR)).toEqual([]);
  });

  it("lists nothing for a future year or a company with no payroll", () => {
    expect(atkMonthsForYear(2027, NOW, START_2025_MAR)).toEqual([]);
    expect(atkMonthsForYear(2026, NOW, null)).toEqual([]);
  });
});

describe("checkAtkFilingDate", () => {
  it("accepts a past date inside or after the payroll month", () => {
    expect(checkAtkFilingDate("2026-12-10", 2026, 11, NOW)).toBeNull();
    expect(checkAtkFilingDate("2026-11-30", 2026, 11, NOW)).toBeNull();
    expect(checkAtkFilingDate("2026-12-13", 2026, 11, NOW)).toBeNull();
  });

  it("rejects malformed, impossible, future and too-early dates", () => {
    expect(checkAtkFilingDate("10.12.2026", 2026, 11, NOW)).toBe("invalid");
    expect(checkAtkFilingDate("2026-02-30", 2026, 1, NOW)).toBe("invalid");
    expect(checkAtkFilingDate("2026-12-14", 2026, 11, NOW)).toBe("future");
    expect(checkAtkFilingDate("2026-10-31", 2026, 11, NOW)).toBe(
      "before_period",
    );
  });
});
