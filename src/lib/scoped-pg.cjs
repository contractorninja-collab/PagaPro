/* eslint-disable @typescript-eslint/no-require-imports */
/* Shared by Next.js and the explicitly privileged deployment/maintenance scripts. */
const { createHmac } = require("node:crypto");

/** @param {Record<string, unknown>} claims */
function signDatabaseContext(claims) {
  const key = process.env.PAGAPRO_RLS_CONTEXT_KEY;
  if (!key || !/^[a-f0-9]{64}$/i.test(key)) {
    throw new Error("PAGAPRO_RLS_CONTEXT_KEY must contain 32 random bytes in hex");
  }
  const payload = JSON.stringify({ ...claims, expiresAt: Math.floor(Date.now() / 1000) + 900 });
  const signature = createHmac("sha256", Buffer.from(key, "hex")).update(payload).digest("hex");
  return { payload, signature };
}

/**
 * Set signed context inside the SAME transaction as every query. This works
 * with transaction poolers and both forms of Prisma $transaction; no context
 * is ever left on a pooled connection after commit/rollback.
 * @param {import('@prisma/driver-adapter-utils').SqlDriverAdapterFactory} base
 * @param {() => Promise<{payload: string, signature: string}>} getContext
 * @returns {import('@prisma/driver-adapter-utils').SqlDriverAdapterFactory}
 */
function scopedAdapter(base, getContext) {
  return {
    provider: base.provider,
    adapterName: base.adapterName,
    async connect() {
      const inner = await base.connect();
      /** @param {Parameters<typeof inner.startTransaction>[0]} [isolation] */
      async function start(isolation) {
        const context = await getContext();
        const tx = await inner.startTransaction(isolation);
        try {
          await tx.queryRaw({
            sql: "SELECT set_config('pagapro.context', $1, true), set_config('pagapro.signature', $2, true)",
            args: [context.payload, context.signature],
            argTypes: [
              { scalarType: "string", arity: "scalar" },
              { scalarType: "string", arity: "scalar" },
            ],
          });
          return tx;
        } catch (error) {
          await tx.executeRaw({ sql: "ROLLBACK", args: [], argTypes: [] }).catch(() => {});
          await tx.rollback().catch(() => {});
          throw error;
        }
      }
      /** @template T @param {(tx: Awaited<ReturnType<typeof start>>) => Promise<T>} query */
      async function run(query) {
        const tx = await start();
        try {
          const result = await query(tx);
          // Prisma's transaction commit()/rollback() methods release the pg
          // client only; the query engine normally sends the SQL terminator.
          // We own standalone transactions, so terminate them before release.
          await tx.executeRaw({ sql: "COMMIT", args: [], argTypes: [] });
          await tx.commit();
          return result;
        } catch (error) {
          await tx.executeRaw({ sql: "ROLLBACK", args: [], argTypes: [] }).catch(() => {});
          await tx.rollback().catch(() => {});
          throw error;
        }
      }
      return {
        provider: inner.provider,
        adapterName: inner.adapterName,
        /** @param {Parameters<typeof inner.queryRaw>[0]} query */
        queryRaw: (query) => run((tx) => tx.queryRaw(query)),
        /** @param {Parameters<typeof inner.executeRaw>[0]} query */
        executeRaw: (query) => run((tx) => tx.executeRaw(query)),
        startTransaction: start,
        async executeScript() {
          throw new Error("Schema scripts require a separate administrator connection");
        },
        getConnectionInfo: () => inner.getConnectionInfo?.() ?? { supportsRelationJoins: false },
        dispose: () => inner.dispose(),
      };
    },
  };
}

/** Explicitly used by CLI/build scripts, never by the request client.
 * @param {import('@prisma/driver-adapter-utils').SqlDriverAdapterFactory} base
 */
function maintenanceAdapter(base) {
  if (!process.env.PAGAPRO_RLS_CONTEXT_KEY) return base;
  return scopedAdapter(base, async () => signDatabaseContext({ purpose: "maintenance" }));
}

module.exports = { signDatabaseContext, scopedAdapter, maintenanceAdapter };
