import pg from "pg";
import { env } from "../env.js";
import { getRegistry, registerTenant } from "./registry.js";
import { ensureTenantReady } from "./ensureReady.js";
import logger from "../logger.js";

const SLUG_RE = /^[a-z][a-z0-9_]{2,31}$/;

export function isAutoProvisioningEnabled(): boolean {
  return !!env.PROVISIONING_DB_URL;
}

export function validateSlug(slug: string): void {
  if (!SLUG_RE.test(slug)) {
    throw new Error(
      "Tenant slug must be 3-32 characters, lowercase letters/digits/underscores, starting with a letter"
    );
  }
}

function buildTenantDbUrl(dbName: string): string {
  const url = new URL(env.PROVISIONING_DB_URL!);
  url.pathname = `/${dbName}`;
  return url.toString();
}

function quoteIdent(ident: string): string {
  return `"${ident.replace(/"/g, '""')}"`;
}

/**
 * Creates a fresh Postgres database for a new tenant, registers it, and runs all
 * migrations against it. Requires PROVISIONING_DB_URL (a superuser/admin connection
 * with CREATEDB privilege). Used by both the admin tenant-creation API and self-service
 * signup.
 */
export async function provisionTenantDb(slug: string, displayName: string): Promise<string> {
  validateSlug(slug);

  if (!env.PROVISIONING_DB_URL) {
    throw new Error("PROVISIONING_DB_URL not configured — automated provisioning unavailable");
  }

  if (getRegistry().tenants[slug]) {
    throw new Error(`Tenant slug already taken: ${slug}`);
  }

  const dbName = `crm_${slug}`;
  const { Client } = pg;
  const client = new Client({ connectionString: env.PROVISIONING_DB_URL });
  await client.connect();
  try {
    await client.query(`CREATE DATABASE ${quoteIdent(dbName)}`);
    logger.info({ slug, dbName }, "Tenant database created");
  } catch (err: any) {
    if (err?.code === "42P04") {
      throw new Error(`Tenant slug already taken: ${slug}`);
    }
    throw err;
  } finally {
    await client.end();
  }

  const dbUrl = buildTenantDbUrl(dbName);
  await registerTenant(slug, { dbUrl, displayName });
  await ensureTenantReady(slug);
  logger.info({ slug }, "Tenant provisioned and migrated");
  return dbUrl;
}
