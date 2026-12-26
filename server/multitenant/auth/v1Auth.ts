/** Bearer API-key auth, scopes, rate limit and idempotency for /api/v1. */
import crypto from "crypto";
import type { Response, NextFunction, RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import type { TenantRequest } from "../types.js";
import { getPool } from "../tenant/dbPool.js";
import { getRegistry } from "../tenant/registry.js";
import { apiKeyService, tenantFromKey } from "../services/apiKeyService.js";
import { ApiError } from "../services/outreach/util.js";
import type { Actor } from "../services/outreach/audit.js";
import { env } from "../env.js";

export type V1Request = TenantRequest & { actor: Actor; scopes: string[] };

export const requireHttps: RequestHandler = (req, _res, next) => {
  const local = ["localhost", "127.0.0.1", "::1"].includes(req.hostname);
  if (env.NODE_ENV === "production" && !req.secure && !local) return next(new ApiError(403, "HTTPS_REQUIRED", "Use HTTPS"));
  next();
};

/** Guessing keys: only failed authentications count towards this one. */
export const authFailureLimit = rateLimit({
  windowMs: 15 * 60_000,
  max: 30,
  skipSuccessfulRequests: true,
  requestWasSuccessful: (_req, res) => res.statusCode !== 401,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, code: "RATE_LIMITED", message: "Too many failed authentication attempts" },
});

export const keyRateLimit = rateLimit({
  windowMs: 60_000,
  max: 120,
  keyGenerator: (req) => (req as unknown as V1Request).actor.id!,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, code: "RATE_LIMITED", message: "Rate limit is 120 requests per minute" },
});

export async function authenticate(req: V1Request, _res: Response, next: NextFunction) {
  try {
    const bearer = req.headers["authorization"]?.match(/^Bearer\s+(\S+)$/i)?.[1];
    const key = bearer ?? (req.headers["x-api-key"] as string | undefined);
    if (!key) throw new ApiError(401, "MISSING_API_KEY", "Send Authorization: Bearer <API_KEY>");

    // New keys name their tenant; keys issued before that still need X-Tenant.
    const tenantId = tenantFromKey(key) ?? (req.headers["x-tenant"] as string | undefined);
    const invalid = new ApiError(401, "INVALID_API_KEY", "Invalid or revoked API key");
    if (!tenantId || !getRegistry().tenants[tenantId]) throw invalid;

    const db = await getPool(tenantId);
    const verified = await apiKeyService.verify(db, key);
    if (!verified) throw invalid;

    req.tenantId = tenantId;
    req.db = db;
    req.scopes = verified.scopes;
    req.actor = { type: "api_key", id: verified.id, name: verified.label };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireScope(scope: string) {
  return ((req: V1Request, _res: Response, next: NextFunction) => {
    if (!req.scopes.includes(scope)) return next(new ApiError(403, "MISSING_SCOPE", `API key lacks scope: ${scope}`));
    next();
  }) as unknown as RequestHandler;
}

/** Replays the first successful response for a repeated Idempotency-Key.
 * Failures are not stored, so a corrected retry can go through. */
export function idempotent(required = false) {
  return (async (req: V1Request, res: Response, next: NextFunction) => {
    try {
      const key = (req.headers["idempotency-key"] as string | undefined)?.trim();
      if (!key) {
        if (required) throw new ApiError(400, "IDEMPOTENCY_KEY_REQUIRED", "Idempotency-Key header is required");
        return next();
      }
      if (key.length > 200) throw new ApiError(400, "INVALID_IDEMPOTENCY_KEY", "Idempotency-Key is too long");

      const actorId = req.actor.id!;
      const hash = crypto.createHash("sha256")
        .update(`${req.method} ${req.originalUrl} ${JSON.stringify(req.body ?? {})}`)
        .digest("hex");
      const claimed = await req.db.query(
        "INSERT INTO idempotency_keys (actor_id, key, request_hash) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING key",
        [actorId, key, hash]
      );
      if (!claimed.rows[0]) {
        const prior = (await req.db.query("SELECT * FROM idempotency_keys WHERE actor_id=$1 AND key=$2", [actorId, key])).rows[0];
        if (prior && prior.request_hash !== hash) {
          throw new ApiError(422, "IDEMPOTENCY_KEY_REUSED", "Idempotency-Key was used for a different request");
        }
        if (!prior?.status_code) throw new ApiError(409, "REQUEST_IN_PROGRESS", "The first request with this key is still running");
        res.setHeader("Idempotent-Replay", "true");
        res.status(prior.status_code).json(prior.response);
        return;
      }

      const json = res.json.bind(res);
      res.json = (body: unknown) => {
        res.json = json;
        const save = res.statusCode < 300
          ? req.db.query("UPDATE idempotency_keys SET status_code=$3, response=$4 WHERE actor_id=$1 AND key=$2",
              [actorId, key, res.statusCode, JSON.stringify(body)])
          : req.db.query("DELETE FROM idempotency_keys WHERE actor_id=$1 AND key=$2", [actorId, key]);
        // Stored before replying, so an immediate retry sees it.
        void save.catch(() => {}).then(() => json(body));
        return res;
      };
      next();
    } catch (err) {
      next(err);
    }
  }) as unknown as RequestHandler;
}
