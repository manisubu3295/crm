import type { Response, NextFunction } from "express";
import type { TenantRequest } from "../types.js";
import { getPool } from "../tenant/dbPool.js";
import { TENANT_ID } from "../tenant/registry.js";
import { apiKeyService } from "../services/apiKeyService.js";
import logger from "../logger.js";

/** Requires a valid X-Api-Key. Used by the inbound integration endpoint. */
export async function apiKeyFromParam(req: TenantRequest, res: Response, next: NextFunction) {
  await verifyAndAttach(req, res, next, TENANT_ID);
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
