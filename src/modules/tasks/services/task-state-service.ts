import { prisma } from "@/lib/prisma";
import type { TaskStateRow } from "../types";

const STATE_SELECT = {
  taskKey: true,
  firstSeenAt: true,
  resolvedAt: true,
  snoozedUntil: true,
  dismissedAt: true,
} as const;

function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/**
 * Brings the stored states in line with the tasks computed right now:
 * - a task seen for the first time gets a row;
 * - a task that has gone away (the data was fixed) is marked resolved;
 * - a resolved task that is back (e.g. an IBAN removed again) reopens,
 *   with its old snooze and dismissal cleared — it is a new occurrence.
 *
 * Only called for the unfiltered Paneli, where the computed list is complete.
 * Returns every state the panel needs: the open keys plus today's closures.
 */
export async function reconcileTaskStates(
  companyId: string,
  openKeys: string[],
  now: Date = new Date(),
): Promise<TaskStateRow[]> {
  const dayStart = startOfUtcDay(now);
  const existing = await prisma.dailyTaskState.findMany({
    where: {
      companyId,
      OR: [{ taskKey: { in: openKeys } }, { resolvedAt: null }],
    },
    select: STATE_SELECT,
  });
  const known = new Map(existing.map((s) => [s.taskKey, s]));
  const open = new Set(openKeys);

  const toCreate = openKeys.filter((k) => !known.has(k));
  const toReopen = existing.filter((s) => open.has(s.taskKey) && s.resolvedAt).map((s) => s.taskKey);
  const toResolve = existing.filter((s) => !open.has(s.taskKey) && !s.resolvedAt).map((s) => s.taskKey);

  if (toCreate.length + toReopen.length + toResolve.length > 0) {
    await prisma.$transaction([
      prisma.dailyTaskState.createMany({
        data: toCreate.map((taskKey) => ({ companyId, taskKey, firstSeenAt: now })),
        skipDuplicates: true,
      }),
      prisma.dailyTaskState.updateMany({
        where: { companyId, taskKey: { in: toReopen } },
        data: {
          resolvedAt: null,
          snoozedUntil: null,
          dismissedAt: null,
          dismissReason: null,
          dismissedById: null,
        },
      }),
      prisma.dailyTaskState.updateMany({
        where: { companyId, taskKey: { in: toResolve }, resolvedAt: null },
        data: { resolvedAt: now },
      }),
    ]);
  }

  return loadTaskStates(companyId, openKeys, dayStart);
}

/** Read-only: the states for the given keys plus everything closed since `dayStart`. */
export async function loadTaskStates(
  companyId: string,
  openKeys: string[],
  dayStart: Date = startOfUtcDay(new Date()),
): Promise<TaskStateRow[]> {
  return prisma.dailyTaskState.findMany({
    where: {
      companyId,
      OR: [
        { taskKey: { in: openKeys } },
        { resolvedAt: { gte: dayStart } },
        { dismissedAt: { gte: dayStart } },
      ],
    },
    select: STATE_SELECT,
  });
}

export type TaskStateMutation =
  | { kind: "snooze"; until: Date }
  | { kind: "dismiss"; reason: string | null }
  | { kind: "restore" }
  /** A subtask's file was uploaded: (re)open it as in progress. */
  | { kind: "start" };

/** Upsert, so acting on a task the reconcile has not stored yet still works. */
export async function updateTaskState(
  companyId: string,
  taskKey: string,
  actorUserId: string,
  mutation: TaskStateMutation,
  now: Date = new Date(),
): Promise<{ ok: true }> {
  const data =
    mutation.kind === "snooze"
      ? { snoozedUntil: mutation.until, updatedById: actorUserId }
      : mutation.kind === "dismiss"
        ? {
            dismissedAt: now,
            dismissReason: mutation.reason,
            dismissedById: actorUserId,
            updatedById: actorUserId,
          }
        : mutation.kind === "start"
          ? {
              resolvedAt: null,
              snoozedUntil: null,
              dismissedAt: null,
              dismissReason: null,
              dismissedById: null,
              updatedById: actorUserId,
            }
          : {
              snoozedUntil: null,
              dismissedAt: null,
              dismissReason: null,
              dismissedById: null,
              updatedById: actorUserId,
            };

  await prisma.dailyTaskState.upsert({
    where: { companyId_taskKey: { companyId, taskKey } },
    create: { companyId, taskKey, firstSeenAt: now, ...data },
    update: data,
  });
  return { ok: true };
}
