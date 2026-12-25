import { after } from "next/server";
import { processWhatsAppOutbox } from "./whatsapp-outbox-processor";

/**
 * Sends what was just queued once the response is on its way, so the person
 * pressing "Pagat u paguan" does not wait for 40 messages. The daily cron
 * sweep catches anything this run misses.
 */
export function sendQueuedWhatsAppSoon(companyId: string): void {
  after(async () => {
    try {
      await processWhatsAppOutbox({ companyId, limit: 500 });
    } catch (err) {
      console.error("[pagapro] whatsapp: immediate send failed; the daily sweep will retry", err);
    }
  });
}

/** "10.01.2027", the way dates are written in Kosovo. */
export function formatMessageDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}.${m}.${y}`;
}
