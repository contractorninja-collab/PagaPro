import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const security = ["20261213184612_company_isolation", "20261213190844_tenant_host_resolution", "20261213191936_retire_unscoped_runtime"];
async function run(schema: string, pending: string[], dryRun = false) {
  const calls: string[][] = [];
  const state = { env: {}, argv: dryRun ? ["--dry-run"] : [], execPath: "node", cwd: () => "/app", exitCode: 0 };
  const requireMock = Object.assign((name: string) => {
    if (name === "dotenv") return { config() {} };
    if (name === "node:fs") return { existsSync: () => true, readdirSync: () => pending.map(name => ({ name, isDirectory: () => true })), readFileSync: () => "SELECT 1;" };
    if (name === "node:path") return { join: (...parts: string[]) => parts.join("/") };
    if (name === "node:child_process") return { spawnSync: (_: string, args: string[]) => { calls.push(args.slice(1)); return { status: 0 }; } };
    if (name === "pg") return { Client: class { async connect() {} async query() { return { rows: [] }; } async end() {} } };
    if (name === "./lib/deploy-guard.cjs") return {
      resolveConnectionString: () => "postgres://admin:unused@localhost/db",
      describeDeployTarget: () => ({ hasConnection: true, targetSchema: schema }),
      evaluateSchemaChange: () => ({ allowed: true }), formatTarget: () => schema,
    };
    throw new Error(name);
  }, { resolve: () => "prisma-cli" });
  vm.runInNewContext(readFileSync("scripts/run-migrations.cjs", "utf8"), { require: requireMock, process: state, URL, console: { log() {}, warn() {}, error() {} } });
  await new Promise(resolve => setImmediate(resolve));
  expect(state.exitCode).toBe(0);
  return calls;
}

describe("migration schema isolation", () => {
  it("never executes production security SQL in preview, but still deploys ordinary schema migrations", async () => {
    expect(await run("pagapro_preview", [...security, "20261214000000_feature"])).toEqual([
      ...security.map(name => ["migrate", "resolve", "--applied", name]), ["migrate", "deploy"],
    ]);
  });
  it("does not skip the security migrations on production", async () => {
    expect(await run("pagapro", security)).toEqual([["migrate", "deploy"]]);
  });
  it("only baselines non-applicable migrations when nothing else is pending", async () => {
    expect(await run("public", security)).toEqual(security.map(name => ["migrate", "resolve", "--applied", name]));
  });
  it("does not alter migration history during a dry run", async () => {
    expect(await run("pagapro_preview", security, true)).toEqual([]);
  });
});
