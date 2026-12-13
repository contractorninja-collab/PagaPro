import { describe, expect, it } from "vitest";
import { formatEur, formatSqDate, formatSqDateTime } from "./employees-labels";

describe("formatEur", () => {
  // Node ships full ICU, so Intl is the reference the hand-built output must match.
  const intl = new Intl.NumberFormat("sq-XK", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  it.each([
    0, 0.5, 1.005, 9.99, 999.999, 1000, 9999.99, 10000, 13041, 123456.78, 1234567.5,
    98765432.1, -0.01, -15.5, -1234.56, -12345.67,
  ])("matches Intl sq-XK for %s", (n) => {
    expect(formatEur(n)).toBe(intl.format(n));
  });

  it("formats decimal strings and redacted values", () => {
    expect(formatEur("13041.00")).toBe("13 041,00 €");
    expect(formatEur("600")).toBe("600,00 €");
    expect(formatEur(null)).toBe("—");
    expect(formatEur("abc")).toBe("—");
  });
});

describe("formatSqDate", () => {
  it("prints a UTC-midnight date the same way everywhere", () => {
    expect(formatSqDate("2027-01-18T00:00:00.000Z")).toBe("18 jan 2027");
    expect(formatSqDate("2026-11-05")).toBe("05 nën 2026");
    expect(formatSqDate(null)).toBe("—");
    expect(formatSqDate("nope")).toBe("—");
  });
});

describe("formatSqDateTime", () => {
  it("prints Kosovo local time with an Albanian month", () => {
    // 13:50 UTC in December is 14:50 in Prishtina (CET).
    expect(formatSqDateTime("2026-12-13T13:50:35.000Z")).toBe("13 dhj 2026, 14:50");
    // Summer time: 22:30 UTC on 30 June is 00:30 on 1 July.
    expect(formatSqDateTime("2026-06-30T22:30:00.000Z")).toBe("01 kor 2026, 00:30");
    expect(formatSqDateTime(null)).toBe("—");
  });
});
