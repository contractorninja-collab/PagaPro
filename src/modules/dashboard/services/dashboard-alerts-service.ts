import { payrollMonthLabel } from "@/modules/payroll/helpers/month-label";
import { payrollPeriodAlerts } from "../helpers/payroll-period-alerts";
import type { DashboardOperationalPayload, DocumentsMissingEmployeeRef, OperationalAlert } from "../types/dashboard-types";
import { missingDocsHref } from "./dashboard-missing-docs-routing";
/**
 * Only the four payload slices the rules actually branch on — narrowing this
 * keeps new dashboard sections from having to be invented by every caller that
 * just wants a count.
 */
export type AlertBuilderInput = Pick<
  DashboardOperationalPayload,
  "filters" | "summary" | "payroll" | "contractExpiries"
> & {
  payrollSettingsPresent: boolean;
  belowMinimumEmployees: number;
  /**
   * How many employees have incomplete paperwork. Separate from the sample below
   * because the list is only fetched a couple of rows deep — the wording needs
   * the true total, the link only needs to know whether it is exactly one.
   */
  documentsMissingCount: number;
  documentsMissingEmployees: DocumentsMissingEmployeeRef[];
  openPayrollCorrections: number;
  expiringContractsTotal: number;
  /** Foreign nationals whose residence permit expires within 60 days (incl. already expired). */
  expiringResidencePermits: number;
  /** Subset of the above already past their expiry date. */
  expiredResidencePermits: number;
  /** Uploaded employee documents whose expiresAt falls within 60 days (incl. already expired). */
  expiringEmployeeDocuments: number;
  /** Subset of the above already past their expiry date. */
  expiredEmployeeDocuments: number;
  payrollRowExists: boolean;
  registerPdfGenerated: boolean;
  /**
   * The month before the viewed one: does its payroll exist, and has the
   * company run payroll before it (so a missing one is really overdue)?
   */
  previousPayroll?: { exists: boolean; expected: boolean };
  /** Injected for tests; defaults to the current time. */
  now?: Date;
};

export function buildOperationalAlerts(input: AlertBuilderInput): OperationalAlert[] {
  const alerts: OperationalAlert[] = [];
  const periodLabel = payrollMonthLabel(input.filters.year, input.filters.month);
  const payrollHref = input.payroll.payrollId ? `/pagat/${input.payroll.payrollId}` : "/pagat";
  const status = input.payroll.status;

  // Calendar-aware: a heads-up 3 days before the month ends, "overdue" only
  // once the month is over — never "missing" on the 1st (see helper).
  const { year, month } = input.filters;
  const prevYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;
  alerts.push(
    ...payrollPeriodAlerts({
      today: input.now ?? new Date(),
      viewed: { year, month, exists: input.payrollRowExists },
      previous: input.previousPayroll
        ? { year: prevYear, month: prevMonth, ...input.previousPayroll }
        : undefined,
    }),
  );

  if (input.expiringContractsTotal > 0) {
    alerts.push({
      id: "contracts-expiring",
      severity: input.contractExpiries.some((c) => c.urgency === "expired" || c.urgency === "7")
        ? "critical"
        : "warning",
      title:
        input.expiringContractsTotal === 1
          ? "1 kontratë në skadencë (60 ditë)"
          : `${input.expiringContractsTotal} kontrata në skadencë (60 ditë)`,
      detail: "Përfshin edhe kontratat që kanë skaduar. Rinovoni me aneks ose mbyllni marrëdhënien e punës.",
      // The full list — Paneli shows only the most urgent handful.
      href: "/punonjesit?kontrata=skadon",
      actionLabel: "Shiko kontratat",
    });
  }

  if (input.expiringResidencePermits > 0) {
    const n = input.expiringResidencePermits;
    const expired = input.expiredResidencePermits;
    alerts.push({
      id: "residence-permits-expiring",
      severity: expired > 0 ? "critical" : "warning",
      title:
        expired > 0
          ? expired === 1
            ? "1 leje qëndrimi e skaduar"
            : `${expired} leje qëndrimi të skaduara`
          : n === 1
            ? "1 leje qëndrimi në skadencë (60 ditë)"
            : `${n} leje qëndrimi në skadencë (60 ditë)`,
      detail:
        "Punësimi i shtetasve të huaj pa leje të vlefshme qëndrimi është shkelje ligjore — rinovoni lejet.",
      href: "/punonjesit",
      actionLabel: "Shiko punonjësit",
    });
  }

  if (input.expiringEmployeeDocuments > 0) {
    const n = input.expiringEmployeeDocuments;
    const expired = input.expiredEmployeeDocuments;
    alerts.push({
      id: "employee-documents-expiring",
      severity: expired > 0 ? "critical" : "warning",
      title:
        expired > 0
          ? expired === 1
            ? "1 dokument i dosjes i skaduar"
            : `${expired} dokumente të dosjes të skaduara`
          : n === 1
            ? "1 dokument i dosjes në skadencë (60 ditë)"
            : `${n} dokumente të dosjes në skadencë (60 ditë)`,
      detail:
        "Dokumente të ngarkuara me datë skadence — rinovoni ose ngarkoni versionin e ri në dosjen e punonjësit.",
      href: "/punonjesit",
      actionLabel: "Shiko punonjësit",
    });
  }

  if (input.payrollRowExists && input.payroll.status === "DRAFT") {
    alerts.push({
      id: "payroll-draft",
      severity: "warning",
      title: `Pagë «${periodLabel}» ende në draft`,
      detail: "Plotësoni shpërndarjen dhe kaloni në shqyrtim ose miratim.",
      href: input.payroll.payrollId ? `/pagat/${input.payroll.payrollId}` : "/pagat",
      actionLabel: "Vazhdo payroll-in",
    });
  }

  if (input.payrollRowExists && input.payroll.status === "REVIEWED") {
    alerts.push({
      id: "payroll-reviewed",
      severity: "info",
      title: `Pagë «${periodLabel}» në shqyrtim`,
      detail: "Miratoni para kyçjes përfundimtare.",
      href: payrollHref,
      actionLabel: "Mirato pagat",
    });
  }

  if (input.payrollRowExists && input.payroll.status === "APPROVED") {
    alerts.push({
      id: "payroll-approved",
      severity: "warning",
      title: `Pagë «${periodLabel}» e miratuar — kërkon kyçje`,
      detail: "Përfundoni miratimin përpara eksportit zyrtar.",
      href: payrollHref,
      actionLabel: "Përfundo pagat",
    });
  }

  if (
    input.payrollRowExists &&
    input.payroll.payrollId &&
    !input.registerPdfGenerated &&
    status != null &&
    ["REVIEWED", "APPROVED", "LOCKED"].includes(status)
  ) {
    alerts.push({
      id: "register-pdf-missing",
      severity: "info",
      title: "Lista e pagave për financa nuk është gjeneruar",
      detail: "Gjeneroni PDF-in me totale për departamentin financiar.",
      href: payrollHref,
      actionLabel: "Gjenero listën",
    });
  }

  if (!input.payrollSettingsPresent) {
    alerts.push({
      id: "payroll-settings-missing",
      severity: "warning",
      title: "Parametrat operativë të pagës mungojnë",
      detail: "Plotësoni konfigurimin e kompanisë për validimin e pagës.",
      href: "/konfigurime",
      actionLabel: "Hap konfigurimin",
    });
  }

  if (input.belowMinimumEmployees > 0) {
    const n = input.belowMinimumEmployees;
    alerts.push({
      id: "below-minimum-salary",
      severity: "critical",
      title:
        n === 1
          ? "1 punonjës nën pagën minimale të konfiguruar"
          : `${n} punonjës nën pagën minimale të konfiguruar`,
      detail: "Verifikoni bazën mujore bruto kundrejt politikës aktive.",
      href: "/punonjesit",
      actionLabel: "Shiko punonjësit",
    });
  }

  if (input.documentsMissingCount > 0) {
    const employees = input.documentsMissingEmployees;
    const n = input.documentsMissingCount;
    const single = n === 1 ? (employees[0] ?? null) : null;
    alerts.push({
      id: "documents-missing-flag",
      severity: "warning",
      title:
        single != null
          ? `${single.fullName} ka dokumentacion të paplotë`
          : `${n} punonjës kanë dokumentacion të paplotë`,
      detail: "Kjo mund të ndikojë në raportet operative.",
      href: missingDocsHref(employees),
      actionLabel: n === 1 ? "Rishiko punonjësin" : "Rishiko punonjësit",
    });
  }

  if (input.openPayrollCorrections > 0) {
    alerts.push({
      id: "payroll-corrections-open",
      severity: "info",
      title: `${input.openPayrollCorrections} korrigjime pagë të hapura`,
      detail: "Shqyrtimi i korrigjimeve përpara kyçjes përfundimtare.",
      href: "/pagat",
      actionLabel: "Shiko korrigjimet",
    });
  }

  if (input.summary.leaveRequestsPending > 0) {
    const n = input.summary.leaveRequestsPending;
    alerts.push({
      id: "leave-backlog",
      severity: "info",
      title:
        n === 1 ? "1 kërkesë pushimi në pritje" : `${n} kërkesa pushimi në pritje`,
      detail: "Miratoni ose refuzoni për të mbajtur kalendarin të saktë.",
      href: "#leave-requests",
      actionLabel: "Shiko pushimet",
    });
  }

  const severityOrder = { critical: 0, warning: 1, info: 2 };
  alerts.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  if (alerts.length === 0 && input.payrollRowExists && status === "LOCKED") {
    alerts.push({
      id: "payroll-locked-ok",
      severity: "info",
      title: `Pagë «${periodLabel}» e kyçur`,
      detail: "Asnjë veprim i menjëhershëm — mund të shikoni detajet ose eksportet.",
      href: payrollHref,
      actionLabel: "Shiko payroll-in",
    });
  }

  return alerts;
}
