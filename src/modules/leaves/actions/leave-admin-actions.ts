"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runMonthlyLeaveAccrualForCompany } from "@/modules/leaves/services/leave-accrual-service";
import { updateLeaveRules } from "@/modules/leaves/services/leave-rules-service";
import { leaveRulesUpdateSchema } from "@/modules/leaves/validators/leave-schemas";
import { requireCapability } from "@/server/company-context";

const monthlyAccrualBodySchema = z.object({
  periodYear: z.number().int().min(1970).max(2100),
  periodMonth: z.number().int().min(1).max(12),
});

export type LeaveAdminActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

/** HR: post Art 36 monthly accrual ledger rows for all eligible employees (idempotent per employee-month). */
export async function postMonthlyLeaveAccrualAction(
  raw: unknown,
): Promise<LeaveAdminActionResult<{ created: number; skipped: number }>> {
  const ctx = await requireCapability("leave.write");
  if (!ctx.ok) return { ok: false, error: ctx.error };
  const { companyId } = ctx.context;

  const parsed = monthlyAccrualBodySchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Viti ose muaji nuk janë të vlefshëm." };

  try {
    const data = await runMonthlyLeaveAccrualForCompany({
      companyId,
      periodYear: parsed.data.periodYear,
      periodMonth: parsed.data.periodMonth,
    });
    revalidatePath("/pushimet");
    revalidatePath("/konfigurime");
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Akumulimi dështoi." };
  }
}

/**
 * The Rregullat tab's save. Gated on company.settings, like every other change
 * to how the company's rules work.
 */
export async function saveLeaveRulesAction(
  raw: unknown,
): Promise<
  | { ok: true; data: { recomputed: boolean } }
  | { ok: false; error: string; fieldErrors?: Record<string, string> }
> {
  const ctx = await requireCapability("company.settings");
  if (!ctx.ok) return { ok: false, error: ctx.error };
  const { companyId } = ctx.context;

  const parsed = leaveRulesUpdateSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".");
      if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, error: "Kontrolloni fushat e shënuara.", fieldErrors };
  }

  try {
    const r = await updateLeaveRules(companyId, parsed.data);
    if (!r.ok) {
      return {
        ok: false,
        error: "Kompania nuk ka ende konfigurim. Ruani njëherë Konfigurimet dhe provoni sërish.",
      };
    }
    revalidatePath("/pushimet");
    revalidatePath("/konfigurime");
    return { ok: true, data: { recomputed: r.recomputed } };
  } catch (e) {
    console.error("[saveLeaveRulesAction] failed:", e);
    return { ok: false, error: "Ruajtja dështoi papritur." };
  }
}
