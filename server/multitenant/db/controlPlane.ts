import pg from "pg";
import { env } from "../env.js";
import logger from "../logger.js";

const { Pool } = pg;

let _pool: pg.Pool | null = null;

/** Whether the Postgres-backed control-plane registry is active for this deployment. */
export function isControlPlaneEnabled(): boolean {
  return !!env.CONTROL_PLANE_DB_URL;
}

export function getControlPlanePool(): pg.Pool {
  if (!env.CONTROL_PLANE_DB_URL) {
    throw new Error("CONTROL_PLANE_DB_URL not configured");
  }
  if (!_pool) {
    _pool = new Pool({ connectionString: env.CONTROL_PLANE_DB_URL, max: 5 });
  }
  return _pool;
}

/**
 * id doubles as the tenant slug (same value used as the X-Tenant header and as the
 * legacy JSON registry key) — kept as one column rather than a separate slug to avoid
 * two names for the same identifier.
 */
export async function ensureControlPlaneReady(): Promise<void> {
  if (!isControlPlaneEnabled()) return;
  const pool = getControlPlanePool();
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS tenants (
        id            VARCHAR(64) PRIMARY KEY,
        db_url        TEXT NOT NULL,
        display_name  VARCHAR(150) NOT NULL,
        status        VARCHAR(20) NOT NULL DEFAULT 'active',
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    logger.info("Control-plane schema ready");
  } finally {
    client.release();
  }
}

export async function closeControlPlanePool(): Promise<void> {
  if (_pool) {
    await _pool.end();
    _pool = null;
  }
}
