import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => { throw new Error("outside a request"); },
  headers: async () => { throw new Error("outside a request"); },
}));

import { getSignedDatabaseContext, withDatabaseScope } from "./database-context";

beforeEach(() => vi.stubEnv("PAGAPRO_RLS_CONTEXT_KEY", "34".repeat(32)));
afterEach(() => vi.unstubAllEnvs());

describe("trusted database scopes", () => {
  it("executes lazy Prisma-style promises before leaving their scope", async () => {
    const context = await withDatabaseScope({ purpose: "pairing_verified", deviceId: "device-A" }, () => ({
      get then() {
        const promise = getSignedDatabaseContext();
        return promise.then.bind(promise);
      },
    }));
    expect(JSON.parse(context.payload)).toMatchObject({ purpose: "pairing_verified", deviceId: "device-A" });
    expect(JSON.parse((await getSignedDatabaseContext()).payload).deviceId).toBeUndefined();
  });

  it("restores a parent scope after a nested operation", async () => {
    await withDatabaseScope({ purpose: "login", loginEmail: "test@example.invalid" }, async () => {
      await withDatabaseScope({ purpose: "login_verified", authUserId: "user-A" }, async () => {
        expect(JSON.parse((await getSignedDatabaseContext()).payload)).toMatchObject({
          purpose: "login_verified", authUserId: "user-A", loginEmail: "test@example.invalid",
        });
      });
      const parent = JSON.parse((await getSignedDatabaseContext()).payload);
      expect(parent.purpose).toBe("login");
      expect(parent.authUserId).toBeUndefined();
    });
  });

  it("does not turn work outside a request into a maintenance context", async () => {
    const context = JSON.parse((await getSignedDatabaseContext()).payload);
    expect(context).toMatchObject({ purpose: "request", sessionToken: "", companyId: "" });
  });
});
