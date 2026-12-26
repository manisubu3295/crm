/** Raises task.due once per task. A plain timer, so it works without Redis. */
import { getRegistry } from "../../tenant/registry.js";
import { getPool } from "../../tenant/dbPool.js";
import { emitEvent } from "./events.js";
import logger from "../../logger.js";

export async function sweepDueTasks(): Promise<void> {
  for (const tenantId of Object.keys(getRegistry().tenants)) {
    try {
      const db = await getPool(tenantId);
      const due = await db.query(
        `UPDATE tasks SET due_notified_at = now()
         WHERE due_notified_at IS NULL AND due_at <= now() AND status IN ('pending','in_progress')
         RETURNING id, lead_id`
      );
      for (const t of due.rows) emitEvent(db, tenantId, "task.due", { task_id: t.id, lead_id: t.lead_id });
    } catch (err) {
      logger.warn({ err, tenantId }, "task.due sweep failed");
    }
  }
}

export function startTaskDueSweeper(): () => void {
  const timer = setInterval(() => void sweepDueTasks(), 60_000);
  return () => clearInterval(timer);
}
