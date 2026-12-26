/** This deployment serves one business with one database. The rest of the code still
 * passes an id around (queue jobs, socket rooms), so there is exactly one. */
import type { TenantRegistry } from "../types.js";
import { env } from "../env.js";

export const TENANT_ID = "main";

const registry: TenantRegistry = { tenants: { [TENANT_ID]: { dbUrl: env.DATABASE_URL, displayName: "CRM" } } };

export function getRegistry(): TenantRegistry {
  return registry;
}
