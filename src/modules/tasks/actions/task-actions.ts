"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCompanyContext, companyContextErrorMessage } from "@/server/company-context";
import { prisma } from "@/lib/prisma";
import { updateTaskState } from "../services/task-state-service";
import { parseUploadSubtaskKey } from "../rules/subtasks";
import { lacksValidDocument } from "@/modules/employee-documents/services/dossier-status-service";
import { IDENTITY_DOCUMENT_TYPES } from "@/modules/employee-documents/helpers/document-types";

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

const subtaskSchema = z.object({ taskKey: taskKeySchema });

const SUBTASK_DOCUMENT_TYPES = {
  "id-missing": IDENTITY_DOCUMENT_TYPES,
  "medical-missing": ["MEDICAL_CERTIFICATE"],
} as const;

/** Does the employee (in this company) now hold a valid document of the subtask's type? */
async function subtaskDocumentPresent(companyId: string, taskKey: string): Promise<boolean | null> {
  const parsed = parseUploadSubtaskKey(taskKey);
  if (!parsed) return null;
  const missing = await prisma.employee.findFirst({
    where: {
      id: parsed.employeeId,
      companyId,
      ...lacksValidDocument(SUBTASK_DOCUMENT_TYPES[parsed.group], new Date()),
    },
    select: { id: true },
  });
  return missing == null;
}

/** Called right after an upload from "Sot për ty": the person moves to "in progress". */
export async function startSubtaskAction(input: unknown): Promise<ActionResult> {
  const ctx = await taskContext();
  if (!ctx.ok) return ctx;
  const parsed = subtaskSchema.safeParse(input);
  if (!parsed.success || !parseUploadSubtaskKey(parsed.data.taskKey)) {
    return { ok: false, error: "Detyrë e pavlefshme." };
  }
  const employeeId = parseUploadSubtaskKey(parsed.data.taskKey)?.employeeId ?? "";
  const employee = await prisma.employee.findFirst({
    where: { id: employeeId, companyId: ctx.context.companyId },
    select: { id: true },
  });
  if (!employee) return { ok: false, error: "Punonjësi nuk u gjet." };

  await updateTaskState(ctx.context.companyId, parsed.data.taskKey, ctx.context.user.id, { kind: "start" });
  revalidatePath("/paneli");
  return { ok: true };
}

/** "Kryer": only once the file is really in the dossier. */
export async function completeSubtaskAction(input: unknown): Promise<ActionResult> {
  const ctx = await taskContext();
  if (!ctx.ok) return ctx;
  const parsed = subtaskSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Detyrë e pavlefshme." };

  const present = await subtaskDocumentPresent(ctx.context.companyId, parsed.data.taskKey);
  if (present == null) return { ok: false, error: "Detyrë e pavlefshme." };
  if (!present) return { ok: false, error: "Ngarkoni dokumentin para se ta shënoni si të kryer." };

  await updateTaskState(ctx.context.companyId, parsed.data.taskKey, ctx.context.user.id, {
    kind: "dismiss",
    reason: "Dokumenti u ngarkua",
  });
  // No revalidatePath: the panel shows the tick first, then refreshes itself.
  return { ok: true };
}
