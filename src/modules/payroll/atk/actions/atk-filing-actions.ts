"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  clearAtkFiling,
  recordAtkFiling,
  type AtkFilingResult,
} from "@/modules/payroll/atk/services/atk-filing-service";
import { requireCapability } from "@/server/company-context";

export type AtkFilingActionResult =
  | { ok: true }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

const recordSchema = z.object({
  payrollId: z.string().min(1),
  kind: z.enum(["declared", "paid"]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Zgjidhni datën."),
  reference: z
    .string()
    .max(120, "Referenca është shumë e gjatë.")
    .optional()
    .nullable(),
});

const clearSchema = z.object({
  payrollId: z.string().min(1),
  kind: z.enum(["declared", "paid"]),
});

function message(
  result: Extract<AtkFilingResult, { ok: false }>,
): AtkFilingActionResult {
  switch (result.code) {
    case "NOT_FOUND":
      return { ok: false, error: "Paga e këtij muaji nuk u gjet." };
    case "NOT_APPROVED":
      return {
        ok: false,
        error:
          "Deklarimi shënohet vetëm pasi paga e muajit të jetë e miratuar.",
      };
    case "invalid":
      return {
        ok: false,
        error: "Data nuk është e vlefshme.",
        fieldErrors: { date: "Data nuk është e vlefshme." },
      };
    case "future":
      return {
        ok: false,
        error: "Data nuk mund të jetë në të ardhmen.",
        fieldErrors: { date: "Data nuk mund të jetë në të ardhmen." },
      };
    case "before_period":
      return {
        ok: false,
        error: "Data nuk mund të jetë para muajit të pagës.",
        fieldErrors: { date: "Data nuk mund të jetë para muajit të pagës." },
      };
  }
}

/** Records the EDI declaration date or the payment date for one payroll month. */
export async function recordAtkFilingAction(
  raw: unknown,
): Promise<AtkFilingActionResult> {
  const gate = await requireCapability("payroll.prepare");
  if (!gate.ok) return { ok: false, error: gate.error };
  const parsed = recordSchema.safeParse(raw);
  if (!parsed.success) {
    const date = parsed.error.issues.find((i) => i.path[0] === "date")?.message;
    const reference = parsed.error.issues.find(
      (i) => i.path[0] === "reference",
    )?.message;
    return {
      ok: false,
      error: "Ju lutem korrigjoni fushat.",
      fieldErrors: {
        ...(date ? { date } : {}),
        ...(reference ? { reference } : {}),
      },
    };
  }
  const { companyId, user } = gate.context;
  const result = await recordAtkFiling({
    companyId,
    payrollId: parsed.data.payrollId,
    kind: parsed.data.kind,
    date: parsed.data.date,
    reference: parsed.data.kind === "declared" ? parsed.data.reference : null,
    actorUserId: user.id,
  });
  if (!result.ok) return message(result);
  revalidatePath("/pagat/atk");
  return { ok: true };
}

/** Removes a recorded declaration or payment date. */
export async function clearAtkFilingAction(
  raw: unknown,
): Promise<AtkFilingActionResult> {
  const gate = await requireCapability("payroll.prepare");
  if (!gate.ok) return { ok: false, error: gate.error };
  const parsed = clearSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Kërkesë e pavlefshme." };
  const { companyId, user } = gate.context;
  const result = await clearAtkFiling({
    companyId,
    payrollId: parsed.data.payrollId,
    kind: parsed.data.kind,
    actorUserId: user.id,
  });
  if (!result.ok) return message(result);
  revalidatePath("/pagat/atk");
  return { ok: true };
}
