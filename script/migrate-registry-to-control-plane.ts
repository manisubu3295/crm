// One-time: import tenants from the legacy JSON registry file into the Postgres
// control-plane DB. Run after setting CONTROL_PLANE_DB_URL in .env.
//
//   npx tsx script/migrate-registry-to-control-plane.ts
import fs from "fs";
import { env } from "../server/multitenant/env.js";
import { ensureControlPlaneReady, getControlPlanePool } from "../server/multitenant/db/controlPlane.js";
import type { TenantRegistry } from "../server/multitenant/types.js";

if (!env.CONTROL_PLANE_DB_URL) {
  console.error("CONTROL_PLANE_DB_URL is not set — nothing to migrate into.");
  process.exit(1);
}

const raw = fs.readFileSync(env.TENANT_REGISTRY_PATH, "utf-8");
const registry = JSON.parse(raw) as TenantRegistry;

await ensureControlPlaneReady();
const pool = getControlPlanePool();

for (const [id, config] of Object.entries(registry.tenants)) {
  await pool.query(
    `INSERT INTO tenants (id, db_url, display_name)
     VALUES ($1, $2, $3)
     ON CONFLICT (id) DO UPDATE SET db_url = EXCLUDED.db_url, display_name = EXCLUDED.display_name`,
    [id, config.dbUrl, config.displayName]
  );
  console.log(`✓ imported tenant "${id}"`);
}

console.log(`Done — ${Object.keys(registry.tenants).length} tenant(s) imported.`);
await pool.end();
