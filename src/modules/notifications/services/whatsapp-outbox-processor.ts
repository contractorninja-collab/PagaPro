import { prisma } from "@/lib/prisma";
import { getWhatsAppSender, type WhatsAppSender } from "@/modules/notifications/whatsapp/sender";
import { isWhatsAppPayload } from "@/modules/notifications/whatsapp/templates";

export const MAX_WHATSAPP_ATTEMPTS = 5;
/** Minutes to wait after attempt n (1-based) before the next one. */
const BACKOFF_MINUTES = [1, 5, 30, 120];
/** A claimed row is invisible to other runs for this long. */
const LEASE_MS = 10 * 60 * 1000;

export interface OutboxRunSummary {
  sent: number;
  retrying: number;
  failed: number;
}

/**
 * Sends due WhatsApp rows. Each row is claimed with a conditional update
 * (status + attempts unchanged) before sending, so two runs at once — the
 * immediate one after "Pagat u paguan" and the cron sweep — cannot both send it.
 */
export async function processWhatsAppOutbox(opts: {
  companyId?: string;
  limit?: number;
  now?: Date;
  sender?: WhatsAppSender;
} = {}): Promise<OutboxRunSummary> {
  const now = opts.now ?? new Date();
  const sender = opts.sender ?? getWhatsAppSender();
  const summary: OutboxRunSummary = { sent: 0, retrying: 0, failed: 0 };

  const due = await prisma.notificationOutbox.findMany({
    where: {
      channel: "WHATSAPP",
      status: "PENDING",
      scheduledFor: { lte: now },
      ...(opts.companyId ? { companyId: opts.companyId } : {}),
    },
    orderBy: { scheduledFor: "asc" },
    take: opts.limit ?? 200,
    select: { id: true, attempts: true, recipient: true, payload: true },
  });

  for (const row of due) {
    const claimed = await prisma.notificationOutbox.updateMany({
      where: { id: row.id, status: "PENDING", attempts: row.attempts },
      data: { attempts: { increment: 1 }, scheduledFor: new Date(now.getTime() + LEASE_MS) },
    });
    if (claimed.count !== 1) continue;
    const attempt = row.attempts + 1;

    if (!row.recipient || !isWhatsAppPayload(row.payload)) {
      await prisma.notificationOutbox.update({
        where: { id: row.id },
        data: { status: "FAILED", processedAt: new Date(), lastError: "Mesazh i pavlefshëm në radhë" },
      });
      summary.failed++;
      continue;
    }

    const result = await sender.send(row.recipient, row.payload);
    if (result.ok) {
      await prisma.notificationOutbox.update({
        where: { id: row.id },
        data: {
          status: "SENT",
          sentAt: new Date(),
          processedAt: new Date(),
          providerMessageId: result.providerMessageId,
          lastError: null,
        },
      });
      summary.sent++;
    } else if (result.retryable && attempt < MAX_WHATSAPP_ATTEMPTS) {
      const wait = BACKOFF_MINUTES[Math.min(attempt, BACKOFF_MINUTES.length) - 1] ?? 120;
      await prisma.notificationOutbox.update({
        where: { id: row.id },
        data: { scheduledFor: new Date(Date.now() + wait * 60_000), lastError: result.error },
      });
      summary.retrying++;
    } else {
      await prisma.notificationOutbox.update({
        where: { id: row.id },
        data: { status: "FAILED", processedAt: new Date(), lastError: result.error },
      });
      summary.failed++;
    }
  }
  return summary;
}
