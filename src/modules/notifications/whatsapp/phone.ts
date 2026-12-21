/**
 * Employee phone numbers are free text ("044 123 456", "+383 49-123-456",
 * "0038344123456"). WhatsApp needs E.164 ("+38344123456"). Kosovo numbers
 * without a country code are read as +383; a Kosovo landline (038 …) cannot
 * receive WhatsApp and is rejected rather than queued to fail at Meta.
 */
export type WhatsAppNumberResult =
  | { ok: true; e164: string }
  | { ok: false; reason: "missing" | "invalid" | "landline" };

const KOSOVO_MOBILE = /^4[3-9]\d{6}$/;

export function toWhatsAppNumber(raw: string | null | undefined): WhatsAppNumberResult {
  const text = (raw ?? "").trim();
  if (!text) return { ok: false, reason: "missing" };

  let digits = text.replace(/[\s\-().\/]/g, "");
  if (!/^\+?\d+$/.test(digits)) return { ok: false, reason: "invalid" };

  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("383")) {
    // already carries the Kosovo code without a plus
  } else if (digits.startsWith("0")) digits = `383${digits.slice(1)}`;
  else if (KOSOVO_MOBILE.test(digits)) digits = `383${digits}`;
  else return { ok: false, reason: "invalid" };

  if (digits.startsWith("383")) {
    const national = digits.slice(3);
    if (KOSOVO_MOBILE.test(national)) return { ok: true, e164: `+${digits}` };
    if (/^[23]\d{7}$/.test(national)) return { ok: false, reason: "landline" };
    return { ok: false, reason: "invalid" };
  }

  // Diaspora and cross-border numbers: accept any plausible E.164.
  if (/^[1-9]\d{7,14}$/.test(digits)) return { ok: true, e164: `+${digits}` };
  return { ok: false, reason: "invalid" };
}
