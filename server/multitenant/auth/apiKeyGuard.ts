import type { Response, NextFunction } from "express";
import type { TenantRequest } from "../types.js";
import { getPool } from "../tenant/dbPool.js";
import { getRegistry } from "../tenant/registry.js";
import { apiKeyService } from "../services/apiKeyService.js";
import logger from "../logger.js";

/** Resolves tenant from the :tenantId URL param, then requires a valid X-Api-Key.
 * Used by the generic inbound integration endpoint (external systems push data in). */
export async function apiKeyFromParam(req: TenantRequest, res: Response, next: NextFunction) {
  const tenantId = req.params["tenantId"];
  if (!tenantId || !getRegistry().tenants[tenantId]) {
    res.status(404).json({ ok: false, code: "TENANT_NOT_FOUND", message: "Unknown tenant" });
    return;
  }
  await verifyAndAttach(req, res, next, tenantId);
}

/** Resolves tenant from the X-Tenant header, then requires a valid X-Api-Key.
 * Used by the read-only /api/v1 integration API (external systems pull data out). */
export async function apiKeyFromHeader(req: TenantRequest, res: Response, next: NextFunction) {
  const tenantId = req.headers["x-tenant"] as string | undefined;
  if (!tenantId || !getRegistry().tenants[tenantId]) {
    res.status(400).json({ ok: false, code: "MISSING_TENANT", message: "X-Tenant header required" });
    return;
  }
  await verifyAndAttach(req, res, next, tenantId);
}

async function verifyAndAttach(req: TenantRequest, res: Response, next: NextFunction, tenantId: string) {
  const apiKey = req.headers["x-api-key"] as string | undefined;
  if (!apiKey) {
    res.status(401).json({ ok: false, code: "MISSING_API_KEY", message: "X-Api-Key header required" });
    return;
  }

  try {
    const db = await getPool(tenantId);
    const verified = await apiKeyService.verify(db, apiKey);
    if (!verified) {
      res.status(401).json({ ok: false, code: "INVALID_API_KEY", message: "Invalid or inactive API key" });
      return;
    }
    req.tenantId = tenantId;
    req.db = db;
    next();
  } catch (err) {
    logger.error({ err, tenantId }, "API key auth failed");
    res.status(503).json({ ok: false, code: "DB_UNAVAILABLE", message: "Database unavailable" });
  }
}
