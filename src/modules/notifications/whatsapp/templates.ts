/**
 * Business-initiated WhatsApp messages must use templates Meta approved in
 * advance. These are the texts to submit (category UTILITY, language "sq");
 * `name` must match the approved template exactly. Parameters fill {{1}}, {{2}}…
 * in order. No amounts: a message on a lock screen must not show a salary.
 *
 * The employer's name comes first in every message: all companies send from
 * the one PagaPRO number, and this is how the employee knows who is writing.
 */
export const WHATSAPP_TEMPLATES = {
  salary_paid: {
    name: "pagapro_salary_paid",
    language: "sq",
    body: "{{1}}: Paga juaj për {{2}} u pagua më {{3}}. Njoftim automatik nga PagaPRO.",
    params: ["company", "month", "date"],
  },
  leave_approved: {
    name: "pagapro_leave_approved",
    language: "sq",
    body: "{{1}}: Kërkesa juaj për {{2}} ({{3}}) u miratua. Njoftim automatik nga PagaPRO.",
    params: ["company", "leaveType", "dates"],
  },
  leave_rejected: {
    name: "pagapro_leave_rejected",
    language: "sq",
    body: "{{1}}: Kërkesa juaj për {{2}} ({{3}}) nuk u miratua. Për arsyen, drejtohuni te punëdhënësi. Njoftim automatik nga PagaPRO.",
    params: ["company", "leaveType", "dates"],
  },
} as const;

export type WhatsAppTemplateKey = keyof typeof WHATSAPP_TEMPLATES;

/** What the outbox stores: enough to send, and to show what was sent. */
export interface WhatsAppMessagePayload {
  template: WhatsAppTemplateKey;
  /** Positional values for {{1}}, {{2}}… */
  params: string[];
}

export function renderWhatsAppPreview(payload: WhatsAppMessagePayload): string {
  const body: string = WHATSAPP_TEMPLATES[payload.template].body;
  return body.replace(/\{\{(\d+)\}\}/g, (_, n: string) => payload.params[Number(n) - 1] ?? "");
}

export function isWhatsAppPayload(value: unknown): value is WhatsAppMessagePayload {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.template === "string" &&
    v.template in WHATSAPP_TEMPLATES &&
    Array.isArray(v.params) &&
    v.params.every((p) => typeof p === "string")
  );
}
