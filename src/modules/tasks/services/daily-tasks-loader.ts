import type { DashboardFilters, DashboardOperationalPayload } from "@/modules/dashboard/types/dashboard-types";
import { buildAtkDeadline } from "@/modules/dashboard/helpers/atk-deadline";
import { kosovoTodayIso } from "@/modules/payroll/atk/atk-overview";
import { taskAllowedByPrefs } from "@/modules/dashboard/helpers/notification-prefs";
import { loadNotificationPrefs } from "@/modules/dashboard/services/notification-prefs-service";
import { applyTaskStates, buildDailyTasks, countDoneToday } from "../rules/build-daily-tasks";
import type { DailyTasksView } from "../types";
import { loadTaskSignals } from "./task-signals-service";
import { loadTaskStates, reconcileTaskStates } from "./task-state-service";

/** The unfiltered Paneli (this month, every department) is the only complete list. */
export function isTrackedView(filters: DashboardFilters, now: Date): boolean {
  return (
    filters.departmentId == null &&
    filters.year === now.getUTCFullYear() &&
    filters.month === now.getUTCMonth() + 1
  );
}

/**
 * "Sot për ty" for one company: computed tasks, minus what is snoozed or
 * dismissed, plus today's progress. Writes task states only for the
 * unfiltered view — a filtered list is partial, and reconciling it would
 * mark everything outside the filter as done.
 */
export async function loadDailyTasksView(input: {
  companyId: string;
  data: DashboardOperationalPayload;
  now?: Date;
}): Promise<DailyTasksView> {
  const now = input.now ?? new Date();
  const { data } = input;
  const tracked = isTrackedView(data.filters, now);
  const signals = await loadTaskSignals(input.companyId, now);
  const atkItem = buildAtkDeadline(data, now);

  const prefs = await loadNotificationPrefs(input.companyId);
  const built = buildDailyTasks({
    today: now,
    alerts: data.alerts,
    contractExpiries: data.contractExpiries,
    leavePending: data.leavePending,
    pendingLeaveTotal: data.summary.leaveRequestsPending,
    expiringContractsTotal: data.summary.contractsExpiring,
    atk: data.atk && atkItem ? { focus: data.atk, ...atkItem } : null,
    todayIso: kosovoTodayIso(now),
    signals,
  });
  // Konfigurime → Njoftimet (alert-derived tasks are already filtered upstream).
  const tasks = built.filter((t) => taskAllowedByPrefs(t.kind, prefs));

  // In-progress subtasks are open too, so reconcile keeps them until "Kryer".
  const keys = tasks.flatMap((t) => [
    t.key,
    ...(t.items ?? []).filter((i) => i.status === "in-progress").map((i) => i.itemKey),
  ]);
  const states = tracked
    ? await reconcileTaskStates(input.companyId, keys, now)
    : await loadTaskStates(input.companyId, keys);
  const { visible, snoozedCount } = applyTaskStates(tasks, states, now);

  return { tasks: visible, snoozedCount, doneToday: countDoneToday(states, now), tracked };
}
