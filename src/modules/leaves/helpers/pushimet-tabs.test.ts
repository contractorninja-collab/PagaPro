import { describe, expect, it } from "vitest";
import { parsePushimetTab } from "@/modules/leaves/helpers/pushimet-tabs";
import { leaveRulesUpdateSchema } from "@/modules/leaves/validators/leave-schemas";

describe("parsePushimetTab", () => {
  it("reads the four tabs", () => {
    expect(parsePushimetTab("kalendari")).toBe("kalendari");
    expect(parsePushimetTab("bilancet")).toBe("bilancet");
    expect(parsePushimetTab("rregullat")).toBe("rregullat");
    expect(parsePushimetTab("kerkesat")).toBe("kerkesat");
  });

  it("falls back to Kërkesat for anything else", () => {
    expect(parsePushimetTab(null)).toBe("kerkesat");
    expect(parsePushimetTab("")).toBe("kerkesat");
    expect(parsePushimetTab("KALENDARI")).toBe("kerkesat");
    expect(parsePushimetTab("toString")).toBe("kerkesat");
  });
});

describe("leaveRulesUpdateSchema", () => {
  const base = {
    tenureEnabled: true,
    carryOverExpiryMonth: 6,
    carryOverExpiryDay: 30,
    allowNegativeBalance: false,
    warnInsufficientBalance: true,
    warnCarryOverExpiry: true,
    enforceSplitLeaveRule: false,
  };

  it("accepts the legal default of 30 June", () => {
    expect(leaveRulesUpdateSchema.safeParse(base).success).toBe(true);
  });

  it("rejects a date that does not exist every year", () => {
    for (const [m, d] of [
      [2, 29],
      [6, 31],
      [4, 31],
    ]) {
      const r = leaveRulesUpdateSchema.safeParse({ ...base, carryOverExpiryMonth: m, carryOverExpiryDay: d });
      expect(r.success).toBe(false);
      if (!r.success) expect(r.error.issues[0]?.path).toEqual(["carryOverExpiryDay"]);
    }
  });

  it("accepts month ends that always exist", () => {
    expect(leaveRulesUpdateSchema.safeParse({ ...base, carryOverExpiryMonth: 2, carryOverExpiryDay: 28 }).success).toBe(true);
    expect(leaveRulesUpdateSchema.safeParse({ ...base, carryOverExpiryMonth: 12, carryOverExpiryDay: 31 }).success).toBe(true);
  });
});
