import crypto from "crypto";
import type { Pool } from "pg";

const PREFIX = "crm_live_";

export function generateApiKey(): { key: string; hash: string; preview: string } {
  const raw = crypto.randomBytes(24).toString("hex");
  const key = `${PREFIX}${raw}`;
  return { key, hash: hashApiKey(key), preview: key.slice(-4) };
}

export function hashApiKey(key: string): string {
  return crypto.createHash("sha256").update(key).digest("hex");
}

export const apiKeyService = {
  async verify(db: Pool, presentedKey: string): Promise<{ id: string; scopes: string[] } | null> {
    const hash = hashApiKey(presentedKey);
    const row = await db.query(
      "SELECT id, scopes FROM api_keys WHERE key_hash = $1 AND is_active = TRUE",
      [hash]
    );
    if (!row.rows[0]) return null;
    // Fire-and-forget — a slow/failed usage-timestamp update shouldn't block the request
    db.query("UPDATE api_keys SET last_used_at = now() WHERE id = $1", [row.rows[0].id]).catch(() => {});
    return { id: row.rows[0].id, scopes: row.rows[0].scopes ?? [] };
  },
};
