/** A plain one-minute timer for everything that happens with the passage of time. */
import type { Pool } from "pg";
import { getRegistry } from "../../tenant/registry.js";
import { getPool } from "../../tenant/dbPool.js";
import { automationService } from "../automationService.js";
import { sweepDueTasks } from "./taskDue.js";
import { sendWaiting } from "./auto.js";
import { runSequences } from "./sequences.js";
import { dailyReport, once } from "./report.js";
import { waTemplateService, TemplateError } from "../waTemplateService.js";
import logger from "../../logger.js";

/** Fires the time-based automation triggers, each once per occasion. */
export async function fireTimedTriggers(db: Pool, tenantId: string): Promise<void> {
  const quiet = await db.query(
    `SELECT id, last_contacted_at FROM leads
     WHERE last_contacted_at BETWEEN now() - interval '72 hours' AND now() - interval '24 hours'
       AND (last_reply_at IS NULL OR last_reply_at < last_contacted_at)
       AND stage NOT IN ('admitted','lost','not_interested','do_not_contact') AND NOT is_test
     LIMIT 200`
  );
  for (const l of quiet.rows) {
    // Keyed by lead only, so our own follow-up can never set off another follow-up.
    if (await once(db, `no_response_24h:${l.id}`)) await automationService.processEvent(db, tenantId, "no_response_24h", l.id);
  }

  const unpaid = await db.query(
    `SELECT id, lead_id, amount FROM payments
     WHERE status = 'pending' AND created_at BETWEEN now() - interval '7 days' AND now() - interval '24 hours'
     LIMIT 200`
  );
  for (const p of unpaid.rows) {
    if (await once(db, `payment_pending_24h:${p.id}`)) {
      await automationService.processEvent(db, tenantId, "payment_pending_24h", p.lead_id, { amount: p.amount });
    }
  }
}

const META_SYNC_INTERVAL_MS = 15 * 60_000;
const lastMetaSync = new Map<string, number>();

/** Pulls template approval status from Meta every 15 minutes and notifies admins on changes. */
export async function syncMetaTemplatesIfDue(db: Pool, tenantId: string, now = Date.now()): Promise<boolean> {
  if (now - (lastMetaSync.get(tenantId) ?? 0) < META_SYNC_INTERVAL_MS) return false;
  lastMetaSync.set(tenantId, now);
  try {
    await waTemplateService.sync(db, tenantId);
    return true;
  } catch (err) {
    if (err instanceof TemplateError) return false; // WhatsApp not connected or META_WABA_ID not set
    throw err;
  }
}

let running = false;

export async function tick(): Promise<void> {
  if (running) return;
  running = true;
  try {
    await sweepDueTasks();
    for (const tenantId of Object.keys(getRegistry().tenants)) {
      const db = await getPool(tenantId);
      const jobs: Array<[string, () => Promise<unknown>]> = [
        ["timed triggers", () => fireTimedTriggers(db, tenantId)],
        ["sequences", () => runSequences(db, tenantId)],
        ["waiting messages", () => sendWaiting(db, tenantId)],
        ["meta templates", () => syncMetaTemplatesIfDue(db, tenantId)],
        ["daily report", () => dailyReport(db, tenantId)],
      ];
      // One failing job must not stop the others.
      for (const [name, job] of jobs) await job().catch((err) => logger.warn({ err, tenantId }, `Scheduled ${name} failed`));
    }
  } finally {
    running = false;
  }
}

export function startScheduler(): () => void {
  const timer = setInterval(() => void tick(), 60_000);
  return () => clearInterval(timer);
}
