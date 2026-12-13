import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { decryptField, encryptField, isEncryptedField } from "@/lib/field-crypto";

const KEY = Buffer.alloc(32, 7).toString("base64");

describe("field-crypto", () => {
  const original = process.env.FIELD_ENCRYPTION_KEY;

  beforeEach(() => {
    process.env.FIELD_ENCRYPTION_KEY = KEY;
  });
  afterEach(() => {
    if (original === undefined) delete process.env.FIELD_ENCRYPTION_KEY;
    else process.env.FIELD_ENCRYPTION_KEY = original;
  });

  it("round-trips an IBAN", () => {
    const stored = encryptField("XK051212001234567890");
    expect(isEncryptedField(stored)).toBe(true);
    expect(stored).not.toContain("1212001234567890");
    expect(decryptField(stored)).toBe("XK051212001234567890");
  });

  it("uses a fresh IV per call — equal plaintexts encrypt differently", () => {
    expect(encryptField("XK05")).not.toBe(encryptField("XK05"));
  });

  it("passes legacy plaintext through decrypt unchanged", () => {
    expect(decryptField("XK051212001234567890")).toBe("XK051212001234567890");
  });

  it("never double-encrypts", () => {
    const once = encryptField("XK05");
    expect(encryptField(once)).toBe(once);
  });

  it("returns a placeholder, not a throw, for a tampered value", () => {
    const stored = encryptField("XK051212001234567890");
    const tampered = stored.slice(0, -4) + "AAAA";
    expect(decryptField(tampered)).toBe("***");
  });

  it("blocks sensitive writes when no key is configured", () => {
    delete process.env.FIELD_ENCRYPTION_KEY;
    expect(() => encryptField("XK05")).toThrow("encryption is unavailable");
  });

  it("blocks sensitive writes with an invalid key without breaking existing reads", () => {
    const stored = encryptField("XK05");
    process.env.FIELD_ENCRYPTION_KEY = "invalid-key";
    expect(() => encryptField("XK06")).toThrow("encryption is unavailable");
    expect(decryptField(stored)).toBe("***");
    expect(decryptField("legacy account")).toBe("legacy account");
  });

  it("does not require a key to clear a value or retain existing ciphertext", () => {
    const stored = encryptField("XK05");
    delete process.env.FIELD_ENCRYPTION_KEY;
    expect(encryptField("")).toBe("");
    expect(encryptField(stored)).toBe(stored);
  });
});
