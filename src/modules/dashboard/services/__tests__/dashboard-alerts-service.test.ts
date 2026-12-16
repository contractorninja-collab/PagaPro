import { describe, expect, it } from "vitest";
import { buildOperationalAlerts } from "../dashboard-alerts-service";
import type { AlertBuilderInput } from "../dashboard-alerts-service";
import type { DashboardOperationalPayload } from "../../types/dashboard-types";

const basePayload: Pick<
  DashboardOperationalPayload,
  "filters" | "summary" | "payroll" | "contractExpiries"
> = {
  filters: { year: 2026, month: 6, departmentId: null },
  summary: {
    activeEmployees: 3,
    contractsExpiring: 0,
    payrollsInDraft: 0,
    leaveRequestsPending: 0,
    documentsGeneratedThisMonth: 0,
    employeesTerminatedThisMonth: 0,
  },
  payroll: {
    payrollId: "pay-1",
    year: 2026,
    month: 6,
    status: "LOCKED",
    employeeCount: 3,
    totals: { grossSalary: "0", netPay: "0", employerTotalCost: "0" },
    reviewedAtIso: null,
    approvedAtIso: null,
    lockedAtIso: null,
  },
  contractExpiries: [],
};

const alertExtras: Omit<AlertBuilderInput, keyof typeof basePayload> = {
  payrollSettingsPresent: true,
  belowMinimumEmployees: 0,
  documentsMissingCount: 0,
  documentsMissingEmployees: [],
  openPayrollCorrections: 0,
  expiringContractsTotal: 0,
  expiringResidencePermits: 0,
  expiredResidencePermits: 0,
  expiringEmployeeDocuments: 0,
  expiredEmployeeDocuments: 0,
  payrollRowExists: true,
  registerPdfGenerated: true,
};

describe("buildOperationalAlerts employee document expiry", () => {
  it("emits nothing when no dossier document is near expiry", () => {
    const alerts = buildOperationalAlerts({ ...basePayload, ...alertExtras });
    expect(alerts.find((a) => a.id === "employee-documents-expiring")).toBeUndefined();
  });

  it("warns when documents approach expiry and none are past it", () => {
    const alerts = buildOperationalAlerts({
      ...basePayload,
      ...alertExtras,
      expiringEmployeeDocuments: 3,
      expiredEmployeeDocuments: 0,
    });
    const alert = alerts.find((a) => a.id === "employee-documents-expiring");
    expect(alert?.severity).toBe("warning");
    expect(alert?.title).toBe("3 dokumente të dosjes në skadencë (60 ditë)");
  });

  it("escalates to critical with expired-count wording when any document is past expiry", () => {
    const alerts = buildOperationalAlerts({
      ...basePayload,
      ...alertExtras,
      expiringEmployeeDocuments: 2,
      expiredEmployeeDocuments: 1,
    });
    const alert = alerts.find((a) => a.id === "employee-documents-expiring");
    expect(alert?.severity).toBe("critical");
    expect(alert?.title).toBe("1 dokument i dosjes i skaduar");
  });
});

describe("buildOperationalAlerts missing docs routing", () => {
  it("links to employee profile with edit=documents when one employee is flagged", () => {
    const alerts = buildOperationalAlerts({
      ...basePayload,
      ...alertExtras,
      documentsMissingCount: 1,
      documentsMissingEmployees: [{ id: "emp-1", fullName: "Arben Krasniqi" }],
    });

    const alert = alerts.find((a) => a.id === "documents-missing-flag");
    expect(alert?.title).toBe("Arben Krasniqi ka dokumentacion të paplotë");
    expect(alert?.href).toBe("/punonjesit/emp-1?edit=documents");
    expect(alert?.actionLabel).toBe("Rishiko punonjësin");
  });

  it("links to filtered employees list when multiple employees are flagged", () => {
    const alerts = buildOperationalAlerts({
      ...basePayload,
      ...alertExtras,
      documentsMissingCount: 2,
      documentsMissingEmployees: [
        { id: "emp-1", fullName: "Arben Krasniqi" },
        { id: "emp-2", fullName: "Blerta Hoxha" },
      ],
    });

    const alert = alerts.find((a) => a.id === "documents-missing-flag");
    expect(alert?.title).toBe("2 punonjës kanë dokumentacion të paplotë");
    expect(alert?.href).toBe("/punonjesit?documentsMissing=1");
    expect(alert?.actionLabel).toBe("Rishiko punonjësit");
  });

  it("reports the true total even though only a sample of employees is loaded", () => {
    // The dashboard fetches at most two rows; the count comes from a separate
    // COUNT, so a company with 40 flagged employees must not read as "2".
    const alerts = buildOperationalAlerts({
      ...basePayload,
      ...alertExtras,
      documentsMissingCount: 40,
      documentsMissingEmployees: [
        { id: "emp-1", fullName: "Arben Krasniqi" },
        { id: "emp-2", fullName: "Blerta Hoxha" },
      ],
    });

    const alert = alerts.find((a) => a.id === "documents-missing-flag");
    expect(alert?.title).toBe("40 punonjës kanë dokumentacion të paplotë");
    expect(alert?.href).toBe("/punonjesit?documentsMissing=1");
  });
});

describe("buildOperationalAlerts residence permits (Shtetas i huaj)", () => {
  it("emits no permit alert when nothing expires", () => {
    const alerts = buildOperationalAlerts({ ...basePayload, ...alertExtras });
    expect(alerts.find((a) => a.id === "residence-permits-expiring")).toBeUndefined();
  });

  it("warns when permits expire within 60 days", () => {
    const alerts = buildOperationalAlerts({
      ...basePayload,
      ...alertExtras,
      expiringResidencePermits: 2,
      expiredResidencePermits: 0,
    });
    const alert = alerts.find((a) => a.id === "residence-permits-expiring");
    expect(alert?.severity).toBe("warning");
    expect(alert?.title).toBe("2 leje qëndrimi në skadencë (60 ditë)");
  });

  it("escalates to critical when a permit is already expired", () => {
    const alerts = buildOperationalAlerts({
      ...basePayload,
      ...alertExtras,
      expiringResidencePermits: 3,
      expiredResidencePermits: 1,
    });
    const alert = alerts.find((a) => a.id === "residence-permits-expiring");
    expect(alert?.severity).toBe("critical");
    expect(alert?.title).toBe("1 leje qëndrimi e skaduar");
    // critical sorts first
    expect(alerts[0]?.id).toBe("residence-permits-expiring");
  });
});

describe("buildOperationalAlerts contract expiry", () => {
  const row = (urgency: "expired" | "7" | "14" | "30" | "60", daysRemaining: number) => ({
    employeeId: `e-${urgency}`,
    employeeName: "Arta Krasniqi",
    jobTitle: null,
    contractTerm: "FIXED_TERM" as const,
    endDateIso: "2027-03-11T00:00:00.000Z",
    daysRemaining,
    urgency,
  });

  it("uses the 60-day window and links to the full list", () => {
    const alerts = buildOperationalAlerts({
      ...basePayload,
      ...alertExtras,
      expiringContractsTotal: 2,
      contractExpiries: [row("60", 45), row("30", 20)],
    });
    const alert = alerts.find((a) => a.id === "contracts-expiring");
    expect(alert?.title).toBe("2 kontrata në skadencë (60 ditë)");
    expect(alert?.severity).toBe("warning");
    expect(alert?.href).toBe("/punonjesit?kontrata=skadon");
  });

  it("is critical when a contract has already ended", () => {
    const alerts = buildOperationalAlerts({
      ...basePayload,
      ...alertExtras,
      expiringContractsTotal: 1,
      contractExpiries: [row("expired", -3)],
    });
    const alert = alerts.find((a) => a.id === "contracts-expiring");
    expect(alert?.title).toBe("1 kontratë në skadencë (60 ditë)");
    expect(alert?.severity).toBe("critical");
  });
});
