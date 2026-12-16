import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const { isTransientStorageError, withStorageRetry } = require("../../../scripts/storage-retry.cjs") as {
  isTransientStorageError: (e: unknown) => boolean;
  withStorageRetry: <T>(
    label: string,
    attempt: () => Promise<T>,
    options?: { delaysMs?: number[]; log?: (l: string) => void; sleep?: (ms: number) => Promise<void> },
  ) => Promise<T>;
};

const quiet = { delaysMs: [1, 1, 1], log: () => {}, sleep: async () => {} };

describe("isTransientStorageError", () => {
  it("treats the Supabase timeout that failed the deploy as transient", () => {
    expect(isTransientStorageError({ message: "The connection to the database timed out" })).toBe(true);
  });

  it("treats 5xx, 429 and dropped connections as transient", () => {
    expect(isTransientStorageError({ statusCode: "503", message: "x" })).toBe(true);
    expect(isTransientStorageError({ status: 429, message: "x" })).toBe(true);
    expect(isTransientStorageError(Object.assign(new Error("fetch failed"), { cause: { code: "ECONNRESET" } }))).toBe(
      true,
    );
  });

  it("does not retry a missing object or a permission error", () => {
    expect(isTransientStorageError({ statusCode: "404", message: "Object not found" })).toBe(false);
    expect(isTransientStorageError({ statusCode: "403", message: "new row violates row-level security" })).toBe(false);
    expect(isTransientStorageError(null)).toBe(false);
  });
});

describe("withStorageRetry", () => {
  it("retries a returned timeout and hands back the success", async () => {
    const attempt = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: { message: "The connection to the database timed out" } })
      .mockResolvedValueOnce({ data: "blob", error: null });
    await expect(withStorageRetry("get k", attempt, quiet)).resolves.toEqual({ data: "blob", error: null });
    expect(attempt).toHaveBeenCalledTimes(2);
  });

  it("retries a thrown network error", async () => {
    const attempt = vi.fn().mockRejectedValueOnce(new Error("socket hang up")).mockResolvedValueOnce({ error: null });
    await expect(withStorageRetry("put k", attempt, quiet)).resolves.toEqual({ error: null });
    expect(attempt).toHaveBeenCalledTimes(2);
  });

  it("returns a 404 at once so the caller can read it as absent", async () => {
    const notFound = { data: null, error: { statusCode: "404", message: "Object not found" } };
    const attempt = vi.fn().mockResolvedValue(notFound);
    await expect(withStorageRetry("get k", attempt, quiet)).resolves.toBe(notFound);
    expect(attempt).toHaveBeenCalledTimes(1);
  });

  it("gives up after the last delay and returns the error, never a false success", async () => {
    const timeout = { data: null, error: { message: "timed out" } };
    const attempt = vi.fn().mockResolvedValue(timeout);
    await expect(withStorageRetry("get k", attempt, quiet)).resolves.toBe(timeout);
    expect(attempt).toHaveBeenCalledTimes(4);
  });

  it("rethrows a thrown error once attempts are exhausted", async () => {
    const attempt = vi.fn().mockRejectedValue(new Error("ETIMEDOUT"));
    await expect(withStorageRetry("get k", attempt, quiet)).rejects.toThrow("ETIMEDOUT");
    expect(attempt).toHaveBeenCalledTimes(4);
  });

  it("waits 1s, 2s, 4s by default", async () => {
    const waits: number[] = [];
    const attempt = vi.fn().mockResolvedValue({ error: { message: "timed out" } });
    await withStorageRetry("get k", attempt, { log: () => {}, sleep: async (ms) => void waits.push(ms) });
    expect(waits).toEqual([1000, 2000, 4000]);
  });
});
