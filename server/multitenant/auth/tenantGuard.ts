import type { Response, NextFunction } from "express";
import type { TenantRequest } from "../types.js";
import { verifyToken } from "./jwt.js";
import { getPool } from "../tenant/dbPool.js";
import { TENANT_ID } from "../tenant/registry.js";
import logger from "../logger.js";

// Attaches the database to the request
export async function tenantFromHeader(
  req: TenantRequest,
  res: Response,
  next: NextFunction
) {
  try {
    req.tenantId = TENANT_ID;
    req.db = await getPool(TENANT_ID);
    next();
  } catch (err) {
    logger.error({ err }, "Failed to get DB pool");
    res.status(503).json({ ok: false, code: "DB_UNAVAILABLE", message: "Database unavailable" });
  }
}

// Verifies JWT
export function authAndTenantGuard(
  req: TenantRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers["authorization"];
  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ ok: false, code: "MISSING_TOKEN", message: "Bearer token required" });
    return;
  }

  const token = authHeader.slice(7);
  try {
    const payload = verifyToken(token);

    if (payload.tenantId !== req.tenantId) {
      res.status(403).json({ ok: false, code: "TENANT_MISMATCH", message: "Token tenant mismatch" });
      return;
    }

    req.user = payload;
    next();
  } catch {
    res.status(401).json({ ok: false, code: "INVALID_TOKEN", message: "Invalid or expired token" });
  }
}

// Role-based guard factory
export function requireRole(...roles: string[]) {
  return (req: TenantRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ ok: false, code: "FORBIDDEN", message: "Insufficient permissions" });
      return;
    }
    next();
  };
}
