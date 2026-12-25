"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/server/company-context";
import { appendEmployeeAuditLog } from "@/modules/employees/services/employee-audit";

const schema = z.object({ employeeId: z.string().min(1), consent: z.boolean() });

export type WhatsAppConsentResult = { ok: true } | { ok: false; error: string };

/**
 * Records (or withdraws) an employee's consent to WhatsApp messages. The
 * employer collects it — on paper or in person — and HR records the date here;
 * the audit row keeps who recorded it. Withdrawal stops every future message.
 */
export async function setWhatsAppConsentAction(raw: unknown): Promise<WhatsAppConsentResult> {
  const gate = await requireCapability("employees.write");
  if (!gate.ok) return { ok: false, error: gate.error };
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Kërkesë e pavlefshme." };
  const { companyId, user } = gate.context;
  const { employeeId, consent } = parsed.data;

  const now = new Date();
  const updated = await prisma.employee.updateMany({
    where: { id: employeeId, companyId },
    data: consent
      ? { whatsappConsentAt: now, whatsappConsentRecordedById: user.id }
      : { whatsappConsentAt: null, whatsappConsentRecordedById: user.id },
  });
  if (updated.count !== 1) return { ok: false, error: "Punonjësi nuk u gjet." };

  await appendEmployeeAuditLog({
    companyId,
    employeeId,
    action: consent ? "WHATSAPP_CONSENT_RECORDED" : "WHATSAPP_CONSENT_WITHDRAWN",
    actorUserId: user.id,
    diff: { whatsappConsentAt: consent ? now.toISOString() : null },
  });
  revalidatePath(`/punonjesit/${employeeId}`);
  return { ok: true };
}
