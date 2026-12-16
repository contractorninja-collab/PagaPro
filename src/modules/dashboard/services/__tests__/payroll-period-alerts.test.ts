import { describe, expect, it } from "vitest";
import { atkFocus, payrollPeriodAlerts } from "../../helpers/payroll-period-alerts";

const d = (iso: string) => new Date(`${iso}T09:00:00.000Z`);
const dec = { year: 2026, month: 12 };
const nov = { year: 2026, month: 11 };

describe("payrollPeriodAlerts", () => {
  it("says nothing on 1 December about December's payroll", () => {
    expect(payrollPeriodAlerts({ today: d("2026-12-01"), viewed: { ...dec, exists: false } })).toEqual([]);
    expect(payrollPeriodAlerts({ today: d("2026-12-27"), viewed: { ...dec, exists: false } })).toEqual([]);
  });

  it("gives a heads-up from 3 days before the month ends", () => {
    const [a] = payrollPeriodAlerts({ today: d("2026-12-28"), viewed: { ...dec, exists: false } });
    expect(a?.id).toBe("payroll-upcoming");
    expect(a?.title).toBe("Periudha e pagave po afrohet: Dhjetor 2026");
    expect(a?.detail).toBe("Muaji mbyllet më 31 Dhjetor (3 ditë). Krijoni payroll-in që pagat të jenë gati.");
    const [last] = payrollPeriodAlerts({ today: d("2026-12-31"), viewed: { ...dec, exists: false } });
    expect(last?.detail).toBe("Muaji mbyllet sot. Krijoni payroll-in që pagat të jenë gati.");
  });

  it("is silent once the payroll exists", () => {
    expect(payrollPeriodAlerts({ today: d("2026-12-30"), viewed: { ...dec, exists: true } })).toEqual([]);
  });

  it("flags last month's missing payroll against its ATK deadline (15th)", () => {
    const [a] = payrollPeriodAlerts({
      today: d("2026-12-05"),
      viewed: { ...dec, exists: false },
      previous: { ...nov, exists: false, expected: true },
    });
    expect(a?.id).toBe("payroll-previous-missing");
    expect(a?.title).toBe("Pagat për Nëntor 2026 nuk janë krijuar");
    expect(a?.detail).toBe("Deklarata në ATK skadon më 15 Dhjetor (10 ditë).");
    expect(a?.severity).toBe("warning");

    const [late] = payrollPeriodAlerts({
      today: d("2026-12-13"),
      viewed: { ...dec, exists: false },
      previous: { ...nov, exists: false, expected: true },
    });
    expect(late?.severity).toBe("critical");
  });

  it("does not nag a company that never ran payroll before", () => {
    expect(
      payrollPeriodAlerts({
        today: d("2026-12-05"),
        viewed: { ...dec, exists: false },
        previous: { ...nov, exists: false, expected: false },
      }),
    ).toEqual([]);
  });
});

describe("atkFocus", () => {
  const row = (p: { year: number; month: number }, payrollId: string | null, declared = false) => ({
    ...p,
    payrollId,
    declared,
  });

  it("1–15 December: November's declaration, due 15 December", () => {
    const f = atkFocus({ today: d("2026-12-10"), previous: row(nov, "p-nov"), current: row(dec, null), previousExpected: true });
    expect(f).toMatchObject({ year: 2026, month: 11, overdue: false, payrollId: "p-nov" });
    expect(f?.dueIso).toBe("2026-12-15T00:00:00.000Z");
  });

  it("after November is filed: December's declaration, due 15 January", () => {
    const f = atkFocus({
      today: d("2026-12-10"),
      previous: row(nov, "p-nov", true),
      current: row(dec, "p-dec"),
      previousExpected: true,
    });
    expect(f).toMatchObject({ year: 2026, month: 12, overdue: false });
    expect(f?.dueIso).toBe("2027-01-15T00:00:00.000Z");
  });

  it("after the 15th with November unfiled: overdue", () => {
    const f = atkFocus({ today: d("2026-12-16"), previous: row(nov, "p-nov"), current: row(dec, null), previousExpected: true });
    expect(f).toMatchObject({ year: 2026, month: 11, overdue: true });
  });

  it("a company with no earlier payroll looks ahead to this month", () => {
    const f = atkFocus({ today: d("2026-12-10"), previous: row(nov, null), current: row(dec, null), previousExpected: false });
    expect(f).toMatchObject({ year: 2026, month: 12 });
  });
});
