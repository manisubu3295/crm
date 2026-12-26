import crypto from "crypto";
import type { Pool } from "pg";

const PREFIX = "crm_live_";

export const API_SCOPES = [
  "leads:read", "leads:write", "activities:write", "tasks:write",
  "messages:draft", "messages:approve", "messages:send_approved",
] as const;

/** messages:approve is left out: a key that can draft and approve needs no human at all. */
export const DEFAULT_SCOPES = API_SCOPES.filter((s) => s !== "messages:approve");

/** The tenant is part of the key, so callers send only `Authorization: Bearer <key>`. */
export function generateApiKey(tenantId: string): { key: string; hash: string; preview: string } {
  const key = `${PREFIX}${tenantId}_${crypto.randomBytes(24).toString("hex")}`;
  return { key, hash: hashApiKey(key), preview: key.slice(-4) };
}

export function tenantFromKey(key: string): string | null {
  return key.match(/^crm_live_(.+)_[0-9a-f]{48}$/)?.[1] ?? null;
}

export function hashApiKey(key: string): string {
  return crypto.createHash("sha256").update(key).digest("hex");
}

export const apiKeyService = {
  async verify(db: Pool, presentedKey: string): Promise<{ id: string; label: string; scopes: string[] } | null> {
    const hash = hashApiKey(presentedKey);
    const row = await db.query(
      "SELECT id, label, scopes FROM api_keys WHERE key_hash = $1 AND is_active = TRUE",
      [hash]
    );
    if (!row.rows[0]) return null;
    // Fire-and-forget — a slow/failed usage-timestamp update shouldn't block the request
    db.query("UPDATE api_keys SET last_used_at = now() WHERE id = $1", [row.rows[0].id]).catch(() => {});
    return { id: row.rows[0].id, label: row.rows[0].label, scopes: row.rows[0].scopes ?? [] };
  },
};
