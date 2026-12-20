import type { TaskKind } from "@/modules/tasks/types";
import type { OperationalAlert } from "../types/dashboard-types";

/**
 * Konfigurime → Njoftimet: which reminders the company wants on Paneli,
 * "Sot për ty" and the bell. One switch per group. Errors that make the
 * numbers wrong (no payroll settings, pay below the minimum) are never
 * switchable — they are not reminders.
 */
export interface NotificationPrefs {
  contracts: boolean;
  payroll: boolean;
  leave: boolean;
  employees: boolean;
}

export type NotificationGroup = keyof NotificationPrefs;

export const ALL_NOTIFICATIONS_ON: NotificationPrefs = {
  contracts: true,
  payroll: true,
  leave: true,
  employees: true,
};

const ALERT_GROUP: Record<string, NotificationGroup> = {
  "contracts-expiring": "contracts",
  "payroll-upcoming": "payroll",
  "payroll-missing": "payroll",
  "payroll-previous-missing": "payroll",
  "payroll-draft": "payroll",
  "payroll-reviewed": "payroll",
  "payroll-approved": "payroll",
  "payroll-locked-ok": "payroll",
  "payroll-corrections-open": "payroll",
  "register-pdf-missing": "payroll",
  "leave-backlog": "leave",
  "residence-permits-expiring": "employees",
  "employee-documents-expiring": "employees",
  "documents-missing-flag": "employees",
};

const TASK_GROUP: Partial<Record<TaskKind, NotificationGroup>> = {
  "contract-expiry": "contracts",
  payroll: "payroll",
  "atk-declare": "payroll",
  "atk-pay": "payroll",
  leave: "leave",
  "no-contract": "employees",
  "iban-missing": "employees",
  "salary-missing": "employees",
  "id-missing": "employees",
  "medical-missing": "employees",
  probation: "employees",
};

/** Null = always shown (an error, not a reminder). */
export function alertGroup(id: string): NotificationGroup | null {
  return ALERT_GROUP[id] ?? null;
}

export function taskGroup(kind: TaskKind): NotificationGroup | null {
  return TASK_GROUP[kind] ?? null;
}

export function filterAlertsByPrefs<T extends Pick<OperationalAlert, "id">>(
  alerts: T[],
  prefs: NotificationPrefs,
): T[] {
  return alerts.filter((a) => {
    const g = alertGroup(a.id);
    return g == null || prefs[g];
  });
}

export function taskAllowedByPrefs(kind: TaskKind, prefs: NotificationPrefs): boolean {
  const g = taskGroup(kind);
  return g == null || prefs[g];
}
