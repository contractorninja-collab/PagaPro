import { describe, expect, it } from "vitest";
import { ALL_NOTIFICATIONS_ON, filterAlertsByPrefs, taskAllowedByPrefs } from "../notification-prefs";

describe("notification prefs", () => {
  const alerts = [
    { id: "payroll-upcoming" },
    { id: "contracts-expiring" },
    { id: "below-minimum-salary" },
    { id: "leave-backlog" },
    { id: "documents-missing-flag" },
  ];

  it("hides only the switched-off group and never the payroll errors", () => {
    const off = { ...ALL_NOTIFICATIONS_ON, payroll: false, employees: false };
    expect(filterAlertsByPrefs(alerts, off).map((a) => a.id)).toEqual([
      "contracts-expiring",
      "below-minimum-salary",
      "leave-backlog",
    ]);
  });

  it("maps task kinds to their switch", () => {
    const noLeave = { ...ALL_NOTIFICATIONS_ON, leave: false };
    expect(taskAllowedByPrefs("leave", noLeave)).toBe(false);
    expect(taskAllowedByPrefs("atk-declare", noLeave)).toBe(true);
    expect(taskAllowedByPrefs("alert", { contracts: false, payroll: false, leave: false, employees: false })).toBe(true);
  });
});
