"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { permissionSubjectOf, requireCapability } from "@/server/company-context";
import { can } from "@/server/permissions";
import { formatMoneyEUR } from "@/modules/documents/context/format";
import { createEmployeeContractAnnex } from "@/modules/annex/services/annex-service";
import { registerAnnexArtifact } from "@/modules/annex/documents/register-annex-artifact";
import {
  applyNetEqualization,
  previewNetEqualization,
  type NetEqualizationError,
  type NetEqualizationPreview,
} from "./net-equalization-service";

export type NetEqualizationResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : { data: T }))
  | { ok: false; error: string };

const MESSAGES: Record<NetEqualizationError | "STALE", string> = {
  NOT_FOUND: "Punonjësi nuk u gjet.",
  NOT_ELIGIBLE: "Barazimi vlen vetëm për punonjës me pagë bruto mujore pa Trust.",
  NO_PARAMETERS: "Mungojnë parametrat e pagës për kompaninë.",
  BELOW_MINIMUM: "Paga bruto nuk mund të ulet nën pagën minimale ligjore.",
  CALCULATION_FAILED: "Llogaritja dështoi.",
  STALE: "Paga ndryshoi ndërkohë. Hapeni përsëri barazimin.",
};

/** Salary changes are for members who see full salaries and may edit employees. */
async function gate() {
  const ctx = await requireCapability("employees.write");
  if (!ctx.ok) return { ok: false as const, error: ctx.error };
  if (!can(permissionSubjectOf(ctx.context), "salaries.full")) {
    return { ok: false as const, error: "Vetëm përdoruesit me qasje të plotë në paga mund ta bëjnë këtë." };
  }
  return ctx;
}

const idSchema = z.object({ employeeId: z.string().min(1) });
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Zgjidhni datën.");

export async function previewNetEqualizationAction(
  raw: unknown,
): Promise<NetEqualizationResult<NetEqualizationPreview>> {
  const ctx = await gate();
  if (!ctx.ok) return { ok: false, error: ctx.error };
  const parsed = idSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Kërkesë e pavlefshme." };
  const res = await previewNetEqualization(ctx.context.companyId, parsed.data.employeeId);
  if (!res.ok) return { ok: false, error: MESSAGES[res.code] };
  return { ok: true, data: res.preview };
}

/** Step 1: the contract annex (salary from → to) for the employee to sign. Salary unchanged. */
export async function createNetEqualizationAnnexAction(
  raw: unknown,
): Promise<NetEqualizationResult<{ annexId: string; annexNumber: number }>> {
  const ctx = await gate();
  if (!ctx.ok) return { ok: false, error: ctx.error };
  const parsed = idSchema.extend({ effectiveDate: dateSchema }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Zgjidhni datën e hyrjes në fuqi." };
  const { companyId, user } = ctx.context;

  const res = await previewNetEqualization(companyId, parsed.data.employeeId);
  if (!res.ok) return { ok: false, error: MESSAGES[res.code] };
  if (res.preview.nothingToChange) return { ok: false, error: MESSAGES.BELOW_MINIMUM };

  const annex = await createEmployeeContractAnnex(
    companyId,
    {
      employeeId: parsed.data.employeeId,
      effectiveDate: new Date(`${parsed.data.effectiveDate}T00:00:00.000Z`),
      changes: [
        {
          category: "SALARY",
          label: "Paga bazë mujore",
          from: formatMoneyEUR(res.preview.currentGross),
          to: formatMoneyEUR(res.preview.equalizedGross),
        },
      ],
    },
    user.id,
  );
  if (!annex.ok) return { ok: false, error: annex.error };
  await registerAnnexArtifact({
    companyId,
    annexId: annex.id,
    employeeId: parsed.data.employeeId,
    actorUserId: user.id,
  });
  revalidatePath(`/punonjesit/${parsed.data.employeeId}`);
  revalidatePath("/dokumentet");
  return { ok: true, data: { annexId: annex.id, annexNumber: annex.annexNumber } };
}

/** Step 2: once the annex is signed, the new gross goes into the profile. */
export async function applyNetEqualizationAction(
  raw: unknown,
): Promise<NetEqualizationResult<{ newGross: string }>> {
  const ctx = await gate();
  if (!ctx.ok) return { ok: false, error: ctx.error };
  const parsed = idSchema
    .extend({
      expectedCurrentGross: z.string().regex(/^\d+(\.\d{1,2})?$/),
      effectiveDate: dateSchema,
      annexId: z.string().min(1).nullable().optional(),
      signed: z.literal(true, { message: "Konfirmoni që aneksi është nënshkruar." }),
    })
    .safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Kërkesë e pavlefshme." };
  const { companyId, user } = ctx.context;
  try {
    const res = await applyNetEqualization({
      companyId,
      employeeId: parsed.data.employeeId,
      expectedCurrentGross: parsed.data.expectedCurrentGross,
      effectiveFrom: new Date(`${parsed.data.effectiveDate}T00:00:00.000Z`),
      actorUserId: user.id,
      annexId: parsed.data.annexId ?? null,
    });
    if (!res.ok) return { ok: false, error: MESSAGES[res.code] };
    revalidatePath(`/punonjesit/${parsed.data.employeeId}`);
    revalidatePath("/punonjesit");
    return { ok: true, data: { newGross: res.newGross } };
  } catch (err) {
    if (err instanceof Error && err.message === "STALE") return { ok: false, error: MESSAGES.STALE };
    console.error("[pagapro] applyNetEqualizationAction failed", err);
    return { ok: false, error: "Ndryshimi i pagës dështoi." };
  }
}
