import { describe, expect, it } from "vitest";
import { toWhatsAppNumber } from "./phone";

describe("toWhatsAppNumber", () => {
  it.each([
    ["044 123 456", "+38344123456"],
    ["049-123-456", "+38349123456"],
    ["+383 45 123 456", "+38345123456"],
    ["00383 43 123 456", "+38343123456"],
    ["38348123456", "+38348123456"],
    ["44123456", "+38344123456"],
    ["(044) 123.456", "+38344123456"],
    ["+41 79 123 45 67", "+41791234567"],
    ["0041791234567", "+41791234567"],
  ])("%s → %s", (raw, e164) => {
    expect(toWhatsAppNumber(raw)).toEqual({ ok: true, e164 });
  });

  it("rejects a Kosovo landline", () => {
    expect(toWhatsAppNumber("038 123 456")).toEqual({ ok: false, reason: "landline" });
    expect(toWhatsAppNumber("+383 38 123 456")).toEqual({ ok: false, reason: "landline" });
  });

  it("rejects empty and junk", () => {
    expect(toWhatsAppNumber(null)).toEqual({ ok: false, reason: "missing" });
    expect(toWhatsAppNumber("  ")).toEqual({ ok: false, reason: "missing" });
    expect(toWhatsAppNumber("nuk ka")).toEqual({ ok: false, reason: "invalid" });
    expect(toWhatsAppNumber("044 12")).toEqual({ ok: false, reason: "invalid" });
    expect(toWhatsAppNumber("+383 44 1234567")).toEqual({ ok: false, reason: "invalid" });
  });
});
