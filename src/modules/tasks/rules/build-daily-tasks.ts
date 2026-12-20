import { payrollMonthLabel, payrollMonthNameSq } from "@/modules/payroll/helpers/month-label";
import { D } from "@/modules/payroll/calculation/money/decimal";
import { formatEur } from "@/modules/employees/components/employees-labels";
import type { AtkFocus } from "@/modules/dashboard/helpers/payroll-period-alerts";
import type {
  ContractExpiryRow,
  LeavePendingRow,
  OperationalAlert,
} from "@/modules/dashboard/types/dashboard-types";
import type {
  DailyTask,
  TaskSection,
  TaskSeverity,
  TaskSignals,
  TaskStateRow,
} from "../types";
import { subtaskKey, type UploadSubtaskGroup } from "./subtasks";

/**
 * Pure: turns what Paneli already knows, plus the task signals, into the
 * "Sot për ty" list. No IO, no clock of its own — `today` is passed in.
 */

function ymd(iso: string): [number, number, number] {
  const [y = 1970, m = 1, d = 1] = iso.slice(0, 10).split("-").map(Number);
  return [y, m, d];
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Probation reminders start this many days before the end and stay this many after. */
export const PROBATION_LEAD_DAYS = 14;
export const PROBATION_TRAIL_DAYS = 7;

const SECTION_RANK: Record<TaskSection, number> = { today: 0, week: 1, later: 2 };
const SEVERITY_RANK: Record<TaskSeverity, number> = { critical: 0, warning: 1, info: 2 };

/** Alerts the task list covers in its own words, or that are not tasks at all. */
const PAYROLL_ALERT_STAGE: Record<string, string> = {
  "payroll-previous-missing": "create",
  "payroll-missing": "create",
  "payroll-upcoming": "create",
  "payroll-draft": "draft",
  "payroll-reviewed": "reviewed",
  "payroll-approved": "approved",
};
const NOT_A_TASK = new Set(["payroll-locked-ok"]);

function utcDay(d: Date): number {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function isoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function daysUntil(today: Date, iso: string): number {
  const [y, m, d] = ymd(iso);
  return Math.round((Date.UTC(y, m - 1, d) - utcDay(today)) / DAY_MS);
}

function ym(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function dayLabel(iso: string): string {
  const [, m, d] = ymd(iso);
  return `${d} ${payrollMonthNameSq(m)}`;
}

function whenLabel(days: number, iso: string): string {
  if (days === 0) return "sot";
  if (days === 1) return "nesër";
  return `më ${dayLabel(iso)}`;
}

/** Overdue, due today or critical → Sot; within a week → Këtë javë; the rest later. */
export function sectionFor(days: number | null, severity: TaskSeverity): TaskSection {
  if (severity === "critical") return "today";
  if (days != null) {
    if (days <= 0) return "today";
    if (days <= 7) return "week";
    return "later";
  }
  return severity === "warning" ? "week" : "later";
}

/** "Për t'u paguar: 1366,40 € (tatimi 744,90 € + trusti 621,50 €)" */
export function owedLine(pit: string, pension: string): string {
  const total = D(pit).plus(D(pension)).toFixed(2);
  return `Për t'u paguar: ${formatEur(total)} (tatimi ${formatEur(pit)} + trusti ${formatEur(pension)})`;
}

function plural(n: number, one: string, many: string) {
  return n === 1 ? one : many;
}

export interface BuildDailyTasksInput {
  today: Date;
  alerts: OperationalAlert[];
  contractExpiries: ContractExpiryRow[];
  leavePending: LeavePendingRow[];
  /** Real totals — the row slices are capped, so an aggregate alert may still be needed. */
  pendingLeaveTotal: number;
  expiringContractsTotal: number;
  atk: {
    focus: AtkFocus;
    title: string;
    detail: string;
    severity: TaskSeverity;
    href: string;
    actionLabel?: string;
  } | null;
  signals: TaskSignals;
  /** Today in Kosovo, YYYY-MM-DD — the ATK filing dialog's max date. Without it, no inline dialog. */
  todayIso?: string;
}

export function buildDailyTasks(input: BuildDailyTasksInput): DailyTask[] {
  const { today, signals } = input;
  const tasks: DailyTask[] = [];
  const cy = today.getUTCFullYear();
  const cm = today.getUTCMonth() + 1;
  const prevYm = cm === 1 ? ym(cy - 1, 12) : ym(cy, cm - 1);
  const monthEndIso = isoDay(Date.UTC(cy, cm, 0));
  const daysToMonthEnd = daysUntil(today, monthEndIso);

  const leaveFullyListed = input.leavePending.length >= input.pendingLeaveTotal;
  const contractsFullyListed = input.contractExpiries.length >= input.expiringContractsTotal;

  // 1 — dashboard alerts.
  for (const alert of input.alerts) {
    if (NOT_A_TASK.has(alert.id)) continue;
    if (alert.id === "leave-backlog" && input.leavePending.length > 0 && leaveFullyListed) continue;
    if (alert.id === "contracts-expiring" && input.contractExpiries.length > 0 && contractsFullyListed) {
      continue;
    }

    const stage = PAYROLL_ALERT_STAGE[alert.id];
    if (stage) {
      // A payroll is run at month end: the date that matters is the last day
      // of its month; once that has passed it is today's job.
      const period = alert.id === "payroll-previous-missing" ? prevYm : ym(cy, cm);
      const due = alert.id === "payroll-previous-missing" ? isoDay(utcDay(today)) : monthEndIso;
      tasks.push({
        key: `payroll:${period}:${stage}`,
        kind: "payroll",
        title: alert.title,
        detail: alert.detail ?? "",
        severity: alert.severity,
        dueIso: due,
        section: sectionFor(daysUntil(today, due), alert.severity),
        href: alert.href ?? "/pagat",
        actionLabel: alert.actionLabel ?? "Hap Pagat",
        minutes: stage === "create" ? 20 : 10,
        dismissible: false,
      });
      continue;
    }

    tasks.push({
      key: `alert:${alert.id}`,
      kind: "alert",
      title: alert.title,
      detail: alert.detail ?? "",
      severity: alert.severity,
      dueIso: null,
      section: sectionFor(null, alert.severity),
      href: alert.href?.startsWith("#") ? "/pushimet" : (alert.href ?? "/paneli"),
      actionLabel: alert.actionLabel ?? "Shiko",
      minutes: 5,
      dismissible: true,
    });
  }

  // 2 — the ATK declaration for the month that matters now.
  if (input.atk) {
    const { focus } = input.atk;
    const days = daysUntil(today, focus.dueIso);
    tasks.push({
      key: `atk-declare:${ym(focus.year, focus.month)}`,
      kind: "atk-declare",
      title: input.atk.title,
      detail: input.atk.detail,
      severity: input.atk.severity,
      dueIso: focus.dueIso.slice(0, 10),
      section: days <= 3 ? "today" : sectionFor(days, input.atk.severity),
      href: input.atk.href,
      actionLabel: input.atk.actionLabel ?? "Deklaro",
      minutes: 15,
      dismissible: false,
      ...(focus.payrollId && input.todayIso
        ? {
            atkFiling: {
              mode: "declare" as const,
              payrollId: focus.payrollId,
              monthLabel: payrollMonthLabel(focus.year, focus.month),
              minDate: `${ym(focus.year, focus.month)}-01`,
              todayIso: input.todayIso,
            },
          }
        : {}),
    });
  }

  // 3 — declared but not paid.
  for (const p of signals.atkUnpaid) {
    const days = daysUntil(today, p.dueIso);
    const severity: TaskSeverity = days <= 3 ? "critical" : days <= 7 ? "warning" : "info";
    const dueLabel = dayLabel(p.dueIso);
    tasks.push({
      key: `atk-pay:${ym(p.year, p.month)}`,
      kind: "atk-pay",
      title: `Paguani tatimin dhe kontributet për ${payrollMonthLabel(p.year, p.month)}`,
      detail:
        days < 0
          ? `Deklarata është dorëzuar, por pagesa nuk është shënuar. Afati ishte ${dueLabel}.`
          : `Deklarata është dorëzuar. Paguani dhe shënojeni si të paguar deri ${days === 0 ? "sot" : `më ${dueLabel}`}.`,
      severity,
      dueIso: p.dueIso.slice(0, 10),
      section: sectionFor(days, severity),
      href: `/pagat/atk?viti=${p.year}`,
      actionLabel: "Shëno pagesën",
      minutes: 10,
      dismissible: false,
      ...(p.pit != null && p.pension != null ? { amountLine: owedLine(p.pit, p.pension) } : {}),
      ...(input.todayIso
        ? {
            atkFiling: {
              mode: "pay" as const,
              payrollId: p.payrollId,
              monthLabel: payrollMonthLabel(p.year, p.month),
              minDate: `${ym(p.year, p.month)}-01`,
              todayIso: input.todayIso,
            },
          }
        : {}),
    });
  }

  // 4 — contracts that end, one task each.
  for (const c of input.contractExpiries) {
    const expired = c.urgency === "expired";
    const severity: TaskSeverity =
      expired || c.urgency === "7" ? "critical" : c.urgency === "14" ? "warning" : "info";
    tasks.push({
      key: `contract:${c.employeeId}:${c.endDateIso.slice(0, 10)}`,
      kind: "contract-expiry",
      title: expired
        ? `Kontrata e ${c.employeeName} ka skaduar`
        : `Kontrata e ${c.employeeName} skadon ${whenLabel(c.daysRemaining, c.endDateIso)}`,
      detail: expired
        ? `Skadoi më ${dayLabel(c.endDateIso)}. Rinovojeni ose përfundoni marrëdhënien e punës.`
        : `${c.jobTitle ?? "Pa pozitë"} · ${c.daysRemaining === 1 ? "1 ditë" : `${c.daysRemaining} ditë`} të mbetura. Vendosni nëse e rinovoni.`,
      severity,
      dueIso: c.endDateIso.slice(0, 10),
      // Renewing takes lead time, so a contract lands in Sot a week ahead.
      section: severity === "critical" ? "today" : c.urgency === "14" ? "week" : "later",
      href: `/punonjesit/${c.employeeId}`,
      actionLabel: "Rinovo",
      minutes: 10,
      dismissible: true,
    });
  }

  // 5 — leave requests waiting for a decision.
  for (const row of input.leavePending) {
    const days = daysUntil(today, row.startDateIso);
    tasks.push({
      key: `leave:${row.id}`,
      kind: "leave",
      title: `${row.employeeName} kërkon pushim`,
      detail: `${dayLabel(row.startDateIso)} – ${dayLabel(row.endDateIso)}`,
      severity: days <= 2 ? "warning" : "info",
      dueIso: row.startDateIso.slice(0, 10),
      section: days <= 2 ? "today" : "week",
      href: "/pushimet",
      actionLabel: "Shiko",
      minutes: 1,
      leaveId: row.id,
      leaveEmployeeId: row.employeeId,
      dismissible: false,
    });
  }

  // 6 — employee files: grouped, one checklist each.
  if (signals.noContract.length > 0) {
    const list = signals.noContract;
    const n = list.length;
    tasks.push({
      key: "no-contract",
      kind: "no-contract",
      title: n === 1 ? `${list[0]?.name ?? ""} nuk ka kontratë pune` : `${n} punonjës pa kontratë pune`,
      detail: "Gjeneroni kontratën te Dokumentet. Ligji kërkon kontratë me shkrim për çdo punonjës.",
      severity: "warning",
      dueIso: null,
      section: "week",
      href: "/dokumentet?category=CONTRACT#dokument-i-ri",
      actionLabel: plural(n, "Krijo kontratën", "Krijo kontratat"),
      minutes: 5 * n,
      items: list.map((e) => ({
        id: e.employeeId,
        label: e.name,
        href: `/dokumentet?category=CONTRACT&employeeId=${encodeURIComponent(e.employeeId)}#dokument-i-ri`,
        hint: `Punësuar më ${dayLabel(e.hireDateIso)}`,
        status: "todo" as const,
        itemKey: subtaskKey("no-contract", e.employeeId),
        actionLabel: "Krijo",
      })),
      dismissible: false,
    });
  }

  if (signals.missingIban.length > 0) {
    const list = signals.missingIban;
    const n = list.length;
    tasks.push({
      key: "iban-missing",
      kind: "iban-missing",
      title: n === 1 ? `${list[0]?.name ?? ""} nuk ka IBAN` : `${n} punonjës pa IBAN`,
      detail: "Pa llogari bankare paga nuk mund të përfshihet në listën e pagesave për bankë.",
      severity: "warning",
      dueIso: null,
      section: daysToMonthEnd <= 3 ? "today" : "week",
      href: n === 1 ? `/punonjesit/${list[0]?.employeeId ?? ""}` : "/punonjesit",
      actionLabel: "Shto IBAN",
      minutes: 2 * n,
      items: list.map((e) => ({
        id: e.employeeId,
        label: e.name,
        href: `/punonjesit/${e.employeeId}`,
        status: "todo" as const,
        itemKey: subtaskKey("iban-missing", e.employeeId),
        actionLabel: "Shto IBAN",
      })),
      dismissible: false,
    });
  }

  if (signals.salaryPending.length > 0) {
    const list = signals.salaryPending;
    const n = list.length;
    tasks.push({
      key: "salary-missing",
      kind: "salary-missing",
      title: n === 1 ? `${list[0]?.name ?? ""} nuk ka pagë të caktuar` : `${n} punonjës pa pagë të caktuar`,
      detail: "Vendosni pagën bruto para payroll-it të ardhshëm.",
      severity: daysToMonthEnd <= 3 ? "critical" : "warning",
      dueIso: monthEndIso,
      section: daysToMonthEnd <= 3 ? "today" : "week",
      href: n === 1 ? `/punonjesit/${list[0]?.employeeId ?? ""}` : "/punonjesit",
      actionLabel: "Vendos pagën",
      minutes: 2 * n,
      items: list.map((e) => ({
        id: e.employeeId,
        label: e.name,
        href: `/punonjesit/${e.employeeId}`,
        status: "todo" as const,
        itemKey: subtaskKey("salary-missing", e.employeeId),
        actionLabel: "Vendos pagën",
      })),
      dismissible: false,
    });
  }

  // 6b — the dossier: identity for everyone, a medical certificate where the company asks.
  const uploadTask = (
    key: UploadSubtaskGroup,
    list: TaskSignals["missingIdentity"],
    copy: {
      one: (name: string) => string;
      many: (n: number) => string;
      waiting: (n: number) => string;
      detail: string;
      action: string;
      type: "ID_CARD" | "MEDICAL_CERTIFICATE";
    },
  ) => {
    const todo = list.filter((e) => e.status === "todo");
    const inProgress = list.length - todo.length;
    const n = todo.length;
    const title =
      n === 0
        ? copy.waiting(inProgress)
        : n === 1
          ? copy.one(todo[0]?.name ?? "")
          : copy.many(n);
    tasks.push({
      key,
      kind: key,
      title,
      detail:
        inProgress > 0
          ? `${inProgress === 1 ? "1 e ngarkuar pret" : `${inProgress} të ngarkuara presin`} konfirmimin «Kryer». ${copy.detail}`
          : copy.detail,
      severity: "warning",
      dueIso: null,
      section: "week",
      href: `/punonjesit/${list[0]?.employeeId ?? ""}?ngarko=${copy.type}`,
      actionLabel: copy.action,
      minutes: 2 * n + inProgress,
      items: list.map((e) => ({
        id: e.employeeId,
        label: e.name,
        href: `/punonjesit/${e.employeeId}?ngarko=${copy.type}`,
        status: e.status,
        itemKey: subtaskKey(key, e.employeeId),
        uploadType: copy.type,
      })),
      dismissible: false,
    });
  };

  if (signals.missingIdentity.length > 0) {
    uploadTask("id-missing", signals.missingIdentity, {
      one: (name) => `${name} nuk ka letërnjoftim në dosje`,
      many: (n) => `${n} punonjës pa letërnjoftim në dosje`,
      waiting: (n) => (n === 1 ? "1 letërnjoftim pret konfirmimin" : `${n} letërnjoftime presin konfirmimin`),
      detail: "Fotografojeni letërnjoftimin ose pasaportën dhe ruajeni këtu.",
      action: "Ngarko letërnjoftimin",
      type: "ID_CARD",
    });
  }

  if (signals.missingMedical.length > 0) {
    uploadTask("medical-missing", signals.missingMedical, {
      one: (name) => `${name} nuk ka vërtetim mjekësor`,
      many: (n) => `${n} punonjës pa vërtetim mjekësor`,
      waiting: (n) => (n === 1 ? "1 vërtetim mjekësor pret konfirmimin" : `${n} vërtetime mjekësore presin konfirmimin`),
      detail: "Kompania e kërkon vërtetimin mjekësor për çdo punonjës.",
      action: "Ngarko vërtetimin",
      type: "MEDICAL_CERTIFICATE",
    });
  }

  // 7 — probation ends: a decision only the employer can make, so the user closes it.
  for (const p of signals.probationEnding) {
    const days = daysUntil(today, p.endIso);
    if (days > PROBATION_LEAD_DAYS || days < -PROBATION_TRAIL_DAYS) continue;
    const severity: TaskSeverity = days <= 3 ? "warning" : "info";
    tasks.push({
      key: `probation:${p.employeeId}:${p.endIso.slice(0, 10)}`,
      kind: "probation",
      title:
        days < 0
          ? `Prova e ${p.name} ka mbaruar`
          : `Prova e ${p.name} mbaron ${whenLabel(days, p.endIso)}`,
      detail: "Vendosni nëse vazhdon punën. Kur të keni vendosur, shënojeni si të kryer.",
      severity,
      dueIso: p.endIso.slice(0, 10),
      section: sectionFor(days, severity),
      href: `/punonjesit/${p.employeeId}`,
      actionLabel: "Hap profilin",
      minutes: 5,
      dismissible: true,
    });
  }

  return sortTasks(tasks);
}

export function sortTasks(tasks: DailyTask[]): DailyTask[] {
  return [...tasks].sort((a, b) => {
    const s = SECTION_RANK[a.section] - SECTION_RANK[b.section];
    if (s !== 0) return s;
    const v = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (v !== 0) return v;
    if (a.dueIso !== b.dueIso) {
      if (a.dueIso == null) return 1;
      if (b.dueIso == null) return -1;
      return a.dueIso < b.dueIso ? -1 : 1;
    }
    return a.title.localeCompare(b.title, "sq");
  });
}

/** A dismissal holds while the task is still there; snoozes hold until their time. */
export function applyTaskStates(
  tasks: DailyTask[],
  states: TaskStateRow[],
  now: Date,
): { visible: DailyTask[]; snoozedCount: number } {
  const byKey = new Map(states.map((s) => [s.taskKey, s]));
  const visible: DailyTask[] = [];
  let snoozedCount = 0;
  for (const t of tasks) {
    const s = byKey.get(t.key);
    if (s?.dismissedAt && !s.resolvedAt) continue;
    if (s?.snoozedUntil && s.snoozedUntil.getTime() > now.getTime()) {
      snoozedCount += 1;
      continue;
    }
    visible.push(t);
  }
  return { visible, snoozedCount };
}

/** Closed today, either by fixing the data or by dismissing. */
export function countDoneToday(states: TaskStateRow[], now: Date): number {
  const start = utcDay(now);
  return states.filter((s) =>
    s.dismissedAt
      ? s.dismissedAt.getTime() >= start
      : s.resolvedAt != null && s.resolvedAt.getTime() >= start,
  ).length;
}

/** Probation end = contract start (or hire date) + probationMonths, same day of month, clamped. */
export function probationEndIso(startIso: string, months: number): string {
  const [y, m, d] = ymd(startIso);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return isoDay(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(d, lastDay)));
}
