import type { NotificationTopic, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { toWhatsAppNumber } from "@/modules/notifications/whatsapp/phone";
import { whatsappSendingAvailable } from "@/modules/notifications/whatsapp/sender";
import type { WhatsAppMessagePayload } from "@/modules/notifications/whatsapp/templates";

export interface EmployeeWhatsAppMessage {
  employeeId: string;
  topic: Extract<NotificationTopic, "SALARY_PAID" | "LEAVE_DECIDED">;
  payload: WhatsAppMessagePayload;
  /** Same event + same person = same key, so a repeated click cannot resend. */
  dedupeKey: string;
}

export interface WhatsAppQueueSummary {
  /** The company switch is off: nothing was written. */
  disabled: boolean;
  queued: number;
  alreadyQueued: number;
  skipped: { noConsent: number; noPhone: number; badPhone: number };
}

export const EMPTY_QUEUE_SUMMARY: WhatsAppQueueSummary = {
  disabled: true,
  queued: 0,
  alreadyQueued: 0,
  skipped: { noConsent: 0, noPhone: 0, badPhone: 0 },
};

/** The company switch is on and a real sender exists (see whatsappSendingAvailable). */
export async function companyWhatsAppEnabled(companyId: string): Promise<boolean> {
  if (!whatsappSendingAvailable()) return false;
  const c = await prisma.companyConfiguration.findUnique({
    where: { companyId },
    select: { notifyEmployeesWhatsApp: true },
  });
  return c?.notifyEmployeesWhatsApp ?? false;
}

export async function companySenderName(companyId: string): Promise<string> {
  const c = await prisma.company.findFirst({
    where: { id: companyId },
    select: { tradeName: true, legalName: true },
  });
  return c?.tradeName?.trim() || c?.legalName || "Punëdhënësi";
}

/**
 * Writes one outbox row per employee message. Employees who cannot receive
 * one (no consent, no number, a landline) get a SKIPPED row with the reason,
 * so HR can later see who was not told and why — instead of silence.
 */
export async function queueEmployeeWhatsApp(
  companyId: string,
  messages: EmployeeWhatsAppMessage[],
  now = new Date(),
): Promise<WhatsAppQueueSummary> {
  if (messages.length === 0) return { ...EMPTY_QUEUE_SUMMARY, disabled: false };
  if (!(await companyWhatsAppEnabled(companyId))) return EMPTY_QUEUE_SUMMARY;

  const [employees, existing] = await Promise.all([
    prisma.employee.findMany({
      where: { companyId, id: { in: [...new Set(messages.map((m) => m.employeeId))] } },
      select: { id: true, phone: true, whatsappConsentAt: true },
    }),
    prisma.notificationOutbox.findMany({
      where: { dedupeKey: { in: messages.map((m) => m.dedupeKey) } },
      select: { dedupeKey: true },
    }),
  ]);
  const byId = new Map(employees.map((e) => [e.id, e]));
  const seen = new Set(existing.map((r) => r.dedupeKey));

  const summary: WhatsAppQueueSummary = {
    disabled: false,
    queued: 0,
    alreadyQueued: 0,
    skipped: { noConsent: 0, noPhone: 0, badPhone: 0 },
  };
  const rows: Prisma.NotificationOutboxCreateManyInput[] = [];

  for (const m of messages) {
    const employee = byId.get(m.employeeId);
    if (!employee) continue; // not in this company: never write across tenants
    if (seen.has(m.dedupeKey)) {
      summary.alreadyQueued++;
      continue;
    }
    seen.add(m.dedupeKey);

    const base = {
      companyId,
      employeeId: employee.id,
      channel: "WHATSAPP" as const,
      topic: m.topic,
      payload: m.payload as unknown as Prisma.InputJsonValue,
      dedupeKey: m.dedupeKey,
      scheduledFor: now,
    };

    if (!employee.whatsappConsentAt) {
      summary.skipped.noConsent++;
      rows.push({ ...base, status: "SKIPPED", processedAt: now, lastError: "Pa pëlqim për WhatsApp" });
      continue;
    }
    const number = toWhatsAppNumber(employee.phone);
    if (!number.ok) {
      if (number.reason === "missing") summary.skipped.noPhone++;
      else summary.skipped.badPhone++;
      rows.push({
        ...base,
        status: "SKIPPED",
        processedAt: now,
        lastError:
          number.reason === "missing"
            ? "Pa numër telefoni"
            : number.reason === "landline"
              ? "Numër fiks: nuk merr WhatsApp"
              : "Numër telefoni i pavlefshëm",
      });
      continue;
    }
    summary.queued++;
    rows.push({ ...base, recipient: number.e164, status: "PENDING" });
  }

  if (rows.length > 0) await prisma.notificationOutbox.createMany({ data: rows, skipDuplicates: true });
  return summary;
}
