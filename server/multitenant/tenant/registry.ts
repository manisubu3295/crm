import fs from "fs";
import type { TenantRegistry, TenantConfig } from "../types.js";
import { env } from "../env.js";
import logger from "../logger.js";
import {
  isControlPlaneEnabled,
  getControlPlanePool,
  ensureControlPlaneReady,
} from "../db/controlPlane.js";

let _registry: TenantRegistry = { tenants: {} };

export async function loadRegistry(): Promise<void> {
  if (isControlPlaneEnabled()) {
    await ensureControlPlaneReady();
    const pool = getControlPlanePool();
    const { rows } = await pool.query<{ id: string; db_url: string; display_name: string }>(
      "SELECT id, db_url, display_name FROM tenants WHERE status = 'active'"
    );
    _registry = {
      tenants: Object.fromEntries(
        rows.map((r) => [r.id, { dbUrl: r.db_url, displayName: r.display_name }])
      ),
    };
    logger.info({ count: rows.length, source: "control-plane" }, "Tenant registry loaded");
    return;
  }

  try {
    const raw = fs.readFileSync(env.TENANT_REGISTRY_PATH, "utf-8");
    _registry = JSON.parse(raw) as TenantRegistry;
    logger.info(
      { count: Object.keys(_registry.tenants).length, source: "json-file" },
      "Tenant registry loaded"
    );
  } catch (err) {
    logger.warn({ err, path: env.TENANT_REGISTRY_PATH }, "Could not load tenant registry — starting empty");
  }
}

export function getRegistry(): TenantRegistry {
  return _registry;
}

export async function registerTenant(id: string, config: TenantConfig): Promise<void> {
  _registry.tenants[id] = config;

  if (isControlPlaneEnabled()) {
    const pool = getControlPlanePool();
    await pool.query(
      `INSERT INTO tenants (id, db_url, display_name)
       VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET db_url = EXCLUDED.db_url, display_name = EXCLUDED.display_name`,
      [id, config.dbUrl, config.displayName]
    );
  } else {
    fs.writeFileSync(env.TENANT_REGISTRY_PATH, JSON.stringify(_registry, null, 2));
  }

  logger.info(
    { tenantId: id, source: isControlPlaneEnabled() ? "control-plane" : "json-file" },
    "Tenant registered and persisted"
  );
}
