"use server";

import { revalidatePath } from "next/cache";
import { companyContextErrorMessage, getCompanyContext } from "@/server/company-context";
import { destroyOtherSessionsForUser } from "@/modules/auth/services/session";
import { updateDisplayName } from "@/modules/account/services/account-service";
import { displayNameSchema } from "@/modules/account/validations/account-schemas";

export type AccountActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

export async function updateDisplayNameAction(
  raw: unknown,
): Promise<AccountActionResult<{ changed: boolean }>> {
  const ctx = await getCompanyContext();
  if (!ctx.ok) return { ok: false, error: companyContextErrorMessage(ctx.reason) };
  const { user, companyId } = ctx.context;

  const parsed = displayNameSchema.safeParse(raw);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message ?? "Emri nuk është i vlefshëm.";
    return { ok: false, error: msg, fieldErrors: { displayName: msg } };
  }

  try {
    const res = await updateDisplayName(user.id, companyId, parsed.data.displayName);
    if (!res.ok) return { ok: false, error: "Llogaria nuk u gjet." };
    // The name sits in the top bar of every page.
    revalidatePath("/", "layout");
    return { ok: true, data: { changed: res.changed } };
  } catch (err) {
    console.error("[updateDisplayNameAction] unexpected:", err);
    return { ok: false, error: "Emri nuk u ruajt. Provoni përsëri." };
  }
}

export async function signOutOtherDevicesAction(): Promise<AccountActionResult<{ ended: number }>> {
  const ctx = await getCompanyContext();
  if (!ctx.ok) return { ok: false, error: companyContextErrorMessage(ctx.reason) };

  try {
    const ended = await destroyOtherSessionsForUser(ctx.context.user.id);
    revalidatePath("/profili");
    return { ok: true, data: { ended } };
  } catch (err) {
    console.error("[signOutOtherDevicesAction] unexpected:", err);
    return { ok: false, error: "Daljet nga pajisjet e tjera dështuan. Provoni përsëri." };
  }
}
