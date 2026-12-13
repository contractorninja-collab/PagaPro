import { AsyncLocalStorage } from "node:async_hooks";
import { cookies, headers } from "next/headers";
import { isAdminHost, normalizeRequestHost, tenantSlugFromHost } from "@/server/tenant-domain";
import { signDatabaseContext } from "./scoped-pg.cjs";

interface DatabaseScope {
  purpose?: "request" | "login" | "login_verified" | "maintenance" | "device" | "pairing" | "pairing_verified";
  loginEmail?: string;
  authUserId?: string;
  companyId?: string;
  deviceToken?: string;
  pairingCode?: string;
  deviceId?: string;
}

const scopeStorage = new AsyncLocalStorage<DatabaseScope>();

/** Call only after the matching credential/capability has been verified. */
export function withDatabaseScope<T>(scope: DatabaseScope, operation: () => T | PromiseLike<T>): Promise<T> {
  // Prisma promises are lazy. Await inside the scope so their execution cannot
  // be deferred until after AsyncLocalStorage.run has restored the caller.
  return scopeStorage.run({ ...scopeStorage.getStore(), ...scope }, async () => await operation());
}

export async function getSignedDatabaseContext() {
  const scope = scopeStorage.getStore() ?? {};
  let sessionToken = "";
  let companyId = "";
  let host: string | null = null;
  try {
    const jar = await cookies();
    sessionToken = jar.get("pp_session")?.value ?? "";
    companyId = jar.get("pp_active_company_id")?.value?.trim() ?? "";
    const hdrs = await headers();
    host = normalizeRequestHost(hdrs.get("x-forwarded-host") ?? hdrs.get("host"));
  } catch {
    // Outside a request there is NO implicit elevated access. Maintenance
    // scripts opt in through maintenanceAdapter; background jobs authenticate
    // their secret before using withDatabaseScope({purpose: 'maintenance'}).
  }
  return signDatabaseContext({
    purpose: "request",
    sessionToken,
    companyId,
    host: isAdminHost(host) ? "" : host ?? "",
    tenantSlug: tenantSlugFromHost(host) ?? "",
    ...scope,
  });
}
