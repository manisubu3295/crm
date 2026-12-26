import type { Pool, PoolClient } from "pg";

export type Actor = { type: "api_key" | "user" | "system"; id: string | null; name: string };

export const SYSTEM_ACTOR: Actor = { type: "system", id: null, name: "system" };

export const actorLabel = (a: Actor) => `${a.type}:${a.name}`;

export async function audit(
  db: Pool | PoolClient,
  actor: Actor,
  action: string,
  entityType: string | null,
  entityId: string | null,
  details: Record<string, unknown> = {}
): Promise<void> {
  await db.query(
    `INSERT INTO audit_logs (actor_type, actor_id, actor_name, action, entity_type, entity_id, details)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [actor.type, actor.id, actor.name, action, entityType, entityId, JSON.stringify(details)]
  );
}

export async function userActor(db: Pool, userId: string): Promise<Actor> {
  const r = await db.query("SELECT username FROM users WHERE id = $1", [userId]);
  return { type: "user", id: userId, name: r.rows[0]?.username ?? userId };
}
