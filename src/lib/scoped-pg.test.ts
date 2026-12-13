import { AsyncLocalStorage } from "node:async_hooks";
import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { scopedAdapter, signDatabaseContext } from "./scoped-pg.cjs";

const result = { columnNames: [], columnTypes: [], rows: [] };
const query = { sql: "SELECT protected_data", args: [], argTypes: [] };

function fixture() {
  const transactions: ReturnType<typeof transaction>[] = [];
  function transaction() {
    return {
      provider: "postgres" as const, adapterName: "test", options: { usePhantomQuery: false },
      queryRaw: vi.fn().mockResolvedValue(result), executeRaw: vi.fn().mockResolvedValue(0),
      commit: vi.fn().mockResolvedValue(undefined), rollback: vi.fn().mockResolvedValue(undefined),
    };
  }
  const startTransaction = vi.fn(async () => {
    const tx = transaction(); transactions.push(tx); return tx;
  });
  const inner = {
    provider: "postgres" as const, adapterName: "test", startTransaction,
    queryRaw: vi.fn(), executeRaw: vi.fn(), executeScript: vi.fn(), dispose: vi.fn(),
  };
  const base = { provider: "postgres" as const, adapterName: "test", connect: async () => inner };
  return { base, inner, transactions };
}

afterEach(() => vi.unstubAllEnvs());

describe("transaction-local tenant context", () => {
  it("sets signed context before a single query, then commits", async () => {
    const f = fixture();
    const connection = await scopedAdapter(f.base, async () => ({ payload: "A", signature: "signed-A" })).connect();
    await connection.queryRaw(query);
    const tx = f.transactions[0]!;
    expect(tx.queryRaw.mock.calls[0]![0]).toMatchObject({ args: ["A", "signed-A"] });
    expect(tx.queryRaw.mock.calls[0]![0].sql).toContain("$1, true");
    expect(tx.queryRaw.mock.calls[1]![0]).toBe(query);
    expect(tx.commit).toHaveBeenCalledOnce();
    expect(tx.executeRaw).toHaveBeenCalledExactlyOnceWith({ sql: "COMMIT", args: [], argTypes: [] });
    expect(tx.executeRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.commit.mock.invocationCallOrder[0]!);
    expect(f.inner.queryRaw).not.toHaveBeenCalled();
  });

  it("initializes existing Prisma transactions once instead of nesting transactions", async () => {
    const f = fixture();
    const connection = await scopedAdapter(f.base, async () => ({ payload: "A", signature: "sig" })).connect();
    const tx = await connection.startTransaction("SERIALIZABLE");
    await tx.queryRaw(query); await tx.executeRaw(query); await tx.rollback();
    expect(f.inner.startTransaction).toHaveBeenCalledExactlyOnceWith("SERIALIZABLE");
    expect(f.transactions[0]!.queryRaw).toHaveBeenCalledTimes(2);
    expect(f.transactions[0]!.rollback).toHaveBeenCalledOnce();
  });

  it("rolls back when an RLS-protected query is rejected", async () => {
    const f = fixture();
    const connection = await scopedAdapter(f.base, async () => ({ payload: "A", signature: "sig" })).connect();
    const tx = await connection.startTransaction();
    await tx.rollback();
    f.inner.startTransaction.mockImplementationOnce(async () => {
      const next = f.transactions[0]!;
      next.queryRaw.mockResolvedValueOnce(result).mockRejectedValueOnce(new Error("RLS rejected"));
      return next;
    });
    await expect(connection.queryRaw(query)).rejects.toThrow("RLS rejected");
    expect(f.transactions[0]!.commit).not.toHaveBeenCalled();
    expect(f.transactions[0]!.executeRaw).toHaveBeenCalledWith({ sql: "ROLLBACK", args: [], argTypes: [] });
    expect(f.transactions[0]!.rollback).toHaveBeenCalledTimes(2);
  });

  it("keeps concurrent request contexts separate", async () => {
    const storage = new AsyncLocalStorage<string>();
    const f = fixture();
    const connection = await scopedAdapter(f.base, async () => {
      await Promise.resolve();
      return { payload: storage.getStore()!, signature: "sig" };
    }).connect();
    await Promise.all([
      storage.run("company-A", () => connection.queryRaw(query)),
      storage.run("company-B", () => connection.queryRaw(query)),
    ]);
    expect(f.transactions.map(tx => tx.queryRaw.mock.calls[0]![0].args[0]).sort()).toEqual(["company-A", "company-B"]);
    for (const tx of f.transactions) expect(tx.commit).toHaveBeenCalledOnce();
  });

  it("does not open a transaction when context signing fails", async () => {
    const f = fixture();
    const connection = await scopedAdapter(f.base, async () => { throw new Error("missing key"); }).connect();
    await expect(connection.executeRaw(query)).rejects.toThrow("missing key");
    expect(f.inner.startTransaction).not.toHaveBeenCalled();
  });

  it("rolls back SQL before releasing a client when context setup fails", async () => {
    const f = fixture();
    const initial = await f.inner.startTransaction();
    initial.queryRaw.mockRejectedValueOnce(new Error("context setup failed"));
    f.inner.startTransaction.mockResolvedValueOnce(initial);
    const connection = await scopedAdapter(f.base, async () => ({ payload: "A", signature: "sig" })).connect();
    await expect(connection.queryRaw(query)).rejects.toThrow("context setup failed");
    expect(initial.executeRaw).toHaveBeenCalledWith({ sql: "ROLLBACK", args: [], argTypes: [] });
    expect(initial.executeRaw.mock.invocationCallOrder[0]).toBeLessThan(initial.rollback.mock.invocationCallOrder[0]!);
  });
});

describe("database context signature", () => {
  it("signs the exact payload and bounds its lifetime", () => {
    const key = "12".repeat(32); vi.stubEnv("PAGAPRO_RLS_CONTEXT_KEY", key);
    const signed = signDatabaseContext({ companyId: "A", purpose: "request" });
    expect(signed.signature).toBe(createHmac("sha256", Buffer.from(key, "hex")).update(signed.payload).digest("hex"));
    expect(JSON.parse(signed.payload).expiresAt).toBeGreaterThan(Math.floor(Date.now() / 1000));
  });

  it("fails closed without a valid signing key", () => {
    vi.stubEnv("PAGAPRO_RLS_CONTEXT_KEY", "invalid");
    expect(() => signDatabaseContext({ purpose: "maintenance" })).toThrow("32 random bytes");
  });
});
