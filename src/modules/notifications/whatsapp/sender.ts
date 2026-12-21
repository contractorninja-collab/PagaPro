import { WHATSAPP_TEMPLATES, renderWhatsAppPreview, type WhatsAppMessagePayload } from "./templates";

export type WhatsAppSendResult =
  | { ok: true; providerMessageId: string }
  /** `retryable`: a timeout or rate limit, worth another try later. */
  | { ok: false; error: string; retryable: boolean };

export interface WhatsAppSender {
  readonly kind: "fake" | "meta";
  send(to: string, payload: WhatsAppMessagePayload): Promise<WhatsAppSendResult>;
}

/**
 * Default until Meta is connected: sends nothing, logs the rendered text and
 * reports success, so the whole flow (queue → send → SENT) runs end to end.
 */
export const fakeWhatsAppSender: WhatsAppSender = {
  kind: "fake",
  async send(to, payload) {
    console.info(`[pagapro] whatsapp(fake) → ${to}: ${renderWhatsAppPreview(payload)}`);
    return { ok: true, providerMessageId: `fake-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` };
  },
};

const GRAPH_VERSION = "v23.0";

/**
 * Meta WhatsApp Cloud API, used when WHATSAPP_PHONE_NUMBER_ID and
 * WHATSAPP_ACCESS_TOKEN are set. One PagaPRO number sends for every company.
 */
export function metaWhatsAppSender(phoneNumberId: string, accessToken: string): WhatsAppSender {
  return {
    kind: "meta",
    async send(to, payload) {
      const template = WHATSAPP_TEMPLATES[payload.template];
      let res: Response;
      try {
        res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`, {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: to.replace(/^\+/, ""),
            type: "template",
            template: {
              name: template.name,
              language: { code: template.language },
              components: [
                { type: "body", parameters: payload.params.map((text) => ({ type: "text", text })) },
              ],
            },
          }),
          signal: AbortSignal.timeout(15_000),
        });
      } catch (err) {
        return { ok: false, error: `network: ${(err as Error).message}`, retryable: true };
      }
      const body = (await res.json().catch(() => null)) as {
        messages?: Array<{ id?: string }>;
        error?: { code?: number; message?: string };
      } | null;
      const id = body?.messages?.[0]?.id;
      if (res.ok && id) return { ok: true, providerMessageId: id };
      const code = body?.error?.code;
      const error = `meta ${res.status}${code ? ` (${code})` : ""}: ${body?.error?.message ?? "pa përgjigje"}`;
      // 429 / 5xx and Meta's throughput codes are temporary; template, number
      // and permission errors are not and would fail the same way again.
      const retryable = res.status === 429 || res.status >= 500 || code === 130429 || code === 131056;
      return { ok: false, error: error.slice(0, 500), retryable };
    },
  };
}

/**
 * In production the test sender would mark messages SENT that never reached a
 * phone, so there nothing is queued until Meta is connected.
 */
export function whatsappSendingAvailable(): boolean {
  const hasMeta = Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() && process.env.WHATSAPP_ACCESS_TOKEN?.trim());
  return hasMeta || process.env.NODE_ENV !== "production";
}

export function getWhatsAppSender(): WhatsAppSender {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  if (phoneNumberId && accessToken) return metaWhatsAppSender(phoneNumberId, accessToken);
  return fakeWhatsAppSender;
}
