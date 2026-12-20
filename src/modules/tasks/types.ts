/**
 * "Sot për ty" — the Paneli task list.
 *
 * A task is never stored as such: it is derived from live data on every load
 * (a missing IBAN, a contract that ends, a leave request waiting). Fixing the
 * data closes the task. `DailyTaskState` only remembers what the user did with
 * it — snoozed, dismissed — and when it first appeared and went away.
 */

export type TaskSeverity = "critical" | "warning" | "info";
export type TaskSection = "today" | "week" | "later";

export type TaskKind =
  | "payroll"
  | "atk-declare"
  | "atk-pay"
  | "contract-expiry"
  | "leave"
  | "no-contract"
  | "iban-missing"
  | "salary-missing"
  | "id-missing"
  | "medical-missing"
  | "probation"
  | "alert";

/**
 * A person inside a grouped task. "todo" until the file is uploaded; an
 * upload makes it "in-progress" until the user confirms with "Kryer", which
 * takes the name off the list.
 */
export type SubtaskStatus = "todo" | "in-progress";

export interface TaskItem {
  id: string;
  label: string;
  href: string;
  /** Extra line under the name, e.g. the hire date. */
  hint?: string;
  status: SubtaskStatus;
  /** DailyTaskState key of this subtask, e.g. "id-missing:item:<employeeId>". */
  itemKey: string;
  /** Upload subtasks: the type the inline upload opens with. */
  uploadType?: "ID_CARD" | "MEDICAL_CERTIFICATE";
  /** Link subtasks (IBAN, salary, contract): the button text. */
  actionLabel?: string;
}

export interface DailyTask {
  /** Stable across loads; the DailyTaskState row is keyed on it. */
  key: string;
  kind: TaskKind;
  title: string;
  detail: string;
  severity: TaskSeverity;
  /** YYYY-MM-DD, or null when the task has no date of its own. */
  dueIso: string | null;
  section: TaskSection;
  href: string;
  actionLabel: string;
  /** Rough minutes it takes — summed into "rreth N minuta" in the header. */
  minutes: number;
  /** Per-employee checklist for grouped tasks. */
  items?: TaskItem[];
  /** Leave requests get the inline Mirato / Refuzo buttons. */
  leaveId?: string;
  leaveEmployeeId?: string;
  /**
   * ATK tasks with a payroll: the button opens the filing dialog on Paneli —
   * "declare" (with an "also paid" box) or "pay".
   */
  atkFiling?: { mode: "declare" | "pay"; payrollId: string; monthLabel: string; minDate: string; todayIso: string };
  /** "Për t'u paguar: …" — money; the page drops it for viewers without salary aggregates. */
  amountLine?: string;
  /** Some tasks only go away when the data is fixed; those can be snoozed, not dismissed. */
  dismissible: boolean;
}

export interface TaskEmployeeRef {
  employeeId: string;
  name: string;
}

/** DB-backed checks beyond what the dashboard payload already carries. */
export interface TaskSignals {
  noContract: Array<TaskEmployeeRef & { hireDateIso: string }>;
  missingIban: TaskEmployeeRef[];
  salaryPending: TaskEmployeeRef[];
  /** No valid letërnjoftim or passport (todo), or uploaded but not yet confirmed (in-progress). */
  missingIdentity: Array<TaskEmployeeRef & { status: SubtaskStatus }>;
  /** Same, for the medical certificate — only filled when the company requires one. */
  missingMedical: Array<TaskEmployeeRef & { status: SubtaskStatus }>;
  probationEnding: Array<TaskEmployeeRef & { endIso: string }>;
  atkUnpaid: Array<{
    year: number;
    month: number;
    payrollId: string;
    dueIso: string;
    /** Decimal strings (employees only, contractors excluded), as on the ATK page. */
    pit?: string;
    pension?: string;
  }>;
}

export interface TaskStateRow {
  taskKey: string;
  firstSeenAt: Date;
  resolvedAt: Date | null;
  snoozedUntil: Date | null;
  dismissedAt: Date | null;
}

/** What the panel receives: the open tasks plus today's progress. */
export interface DailyTasksView {
  tasks: DailyTask[];
  /** Hidden until a later day. */
  snoozedCount: number;
  /** Closed today, by fixing the data or by dismissing. */
  doneToday: number;
  /** False when Paneli is filtered (another month or a department) — then nothing is written. */
  tracked: boolean;
}
