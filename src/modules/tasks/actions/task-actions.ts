"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCompanyContext, companyContextErrorMessage } from "@/server/company-context";
import { updateTaskState } from "../services/task-state-service";

type ActionResult = { ok: true } | { ok: false; error: string };

const DAY_MS = 24 * 60 * 60 * 1000;

const taskKeySchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[a-z-]+(:[A-Za-z0-9_-]+)*$/, "Detyrë e pavlefshme.");

/** Tasks that only close when the data is fixed are not in this list. */
const DISMISSIBLE_PREFIXES = ["alert:", "contract:", "probation:"];

const snoozeSchema = z.object({
  taskKey: taskKeySchema,
  days: z.union([z.literal(1), z.literal(3), z.literal(7)]),
});

const dismissSchema = z.object({
  taskKey: taskKeySchema.refine((k) => DISMISSIBLE_PREFIXES.some((p) => k.startsWith(p)), {
    message: "Kjo detyrë mbyllet vetëm kur plotësohen të dhënat.",
  }),
  reason: z.string().trim().max(300).optional(),
});

const restoreSchema = z.object({ taskKey: taskKeySchema });

/** Members who can change anything; READ_ONLY sees the list but cannot act on it. */
async function taskContext() {
  const ctx = await getCompanyContext();
  if (!ctx.ok) return { ok: false as const, error: companyContextErrorMessage(ctx.reason) };
  if (ctx.context.role === "READ_ONLY") {
    return { ok: false as const, error: "Roli juaj lejon vetëm shikimin." };
  }
  return { ok: true as const, context: ctx.context };
}

/** Snooze to the start of the day N days from now, so it comes back in the morning. */
function snoozeUntil(days: number, now: Date): Date {
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return new Date(start + days * DAY_MS);
}

export async function snoozeTaskAction(input: unknown): Promise<ActionResult> {
  const ctx = await taskContext();
  if (!ctx.ok) return ctx;
  const parsed = snoozeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Të dhëna të pavlefshme." };

  const now = new Date();
  await updateTaskState(ctx.context.companyId, parsed.data.taskKey, ctx.context.user.id, {
    kind: "snooze",
    until: snoozeUntil(parsed.data.days, now),
  }, now);
  revalidatePath("/paneli");
  return { ok: true };
}

export async function dismissTaskAction(input: unknown): Promise<ActionResult> {
  const ctx = await taskContext();
  if (!ctx.ok) return ctx;
  const parsed = dismissSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Të dhëna të pavlefshme." };

  await updateTaskState(ctx.context.companyId, parsed.data.taskKey, ctx.context.user.id, {
    kind: "dismiss",
    reason: parsed.data.reason ? parsed.data.reason : null,
  });
  revalidatePath("/paneli");
  return { ok: true };
}

export async function restoreTaskAction(input: unknown): Promise<ActionResult> {
  const ctx = await taskContext();
  if (!ctx.ok) return ctx;
  const parsed = restoreSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Detyrë e pavlefshme." };

  await updateTaskState(ctx.context.companyId, parsed.data.taskKey, ctx.context.user.id, {
    kind: "restore",
  });
  revalidatePath("/paneli");
  return { ok: true };
}
