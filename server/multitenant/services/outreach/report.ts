/** Daily summary and the alerts an unattended system needs. */
import type { Pool } from "pg";
import { notificationService } from "../notificationService.js";
import { BUSINESS_TZ } from "./util.js";

/** True the first time a key is seen. */
export async function once(db: Pool, key: string): Promise<boolean> {
  const r = await db.query("INSERT INTO trigger_log (key) VALUES ($1) ON CONFLICT DO NOTHING", [key]);
  return !!r.rowCount;
}

export async function notifyAdmins(db: Pool, tenantId: string, type: string, title: string, body?: string) {
  const admins = await db.query("SELECT id FROM users WHERE role IN ('admin','manager') AND is_active");
  for (const u of admins.rows) await notificationService.notify(db, tenantId, u.id, type, title.slice(0, 300), { body });
}

export async function todaySummary(db: Pool) {
  const today = `(now() AT TIME ZONE '${BUSINESS_TZ}')::date`;
  const day = (col: string) => `(${col} AT TIME ZONE '${BUSINESS_TZ}')::date = ${today}`;
  const [m, l, hot, waiting] = await Promise.all([
    db.query(
      `SELECT count(*) FILTER (WHERE sent_at IS NOT NULL AND ${day("sent_at")} AND NOT simulated)::int AS sent,
              count(*) FILTER (WHERE delivered_at IS NOT NULL AND ${day("delivered_at")})::int AS delivered,
              count(*) FILTER (WHERE status='failed' AND ${day("updated_at")})::int AS failed
       FROM outreach_messages`
    ),
    db.query(
      `SELECT count(*) FILTER (WHERE ${day("created_at")})::int AS new_leads,
              count(*) FILTER (WHERE last_reply_at IS NOT NULL AND ${day("last_reply_at")})::int AS replied,
              count(*) FILTER (WHERE admitted_at IS NOT NULL AND ${day("admitted_at")})::int AS won
       FROM leads`
    ),
    db.query(
      `SELECT id, full_name, company_name, phone, reply_intent, last_reply_at FROM leads
       WHERE reply_intent IN ('demo','price','interested') AND stage NOT IN ('admitted','lost','do_not_contact','not_interested')
         AND last_reply_at > now() - interval '7 days'
       ORDER BY last_reply_at DESC LIMIT 20`
    ),
    db.query(
      `SELECT count(*) FILTER (WHERE status='pending_approval')::int AS to_approve,
              count(*) FILTER (WHERE status='approved')::int AS waiting
       FROM outreach_messages`
    ),
  ]);
  return { ...m.rows[0], ...l.rows[0], ...waiting.rows[0], call_now: hot.rows };
}

/** Once a day after 6 PM India time. */
export async function dailyReport(db: Pool, tenantId: string, now = new Date()): Promise<boolean> {
  const local = new Date(now.getTime() + 330 * 60_000);
  if (local.getUTCHours() < 18) return false;
  const date = local.toISOString().slice(0, 10);
  if (!(await once(db, `daily-report:${date}`))) return false;
  const s = await todaySummary(db);
  await db.query("INSERT INTO daily_reports (report_date, data) VALUES ($1,$2) ON CONFLICT DO NOTHING", [date, JSON.stringify(s)]);
  await notifyAdmins(db, tenantId, "daily_report",
    `Today: ${s.sent} sent, ${s.replied} replied, ${s.won} won, ${s.failed} failed, ${s.call_now.length} to call`);
  return true;
}

/** A payment problem stops every message, so say so at once. */
export async function alertDeliveryFailure(db: Pool, tenantId: string, reason: string) {
  if (!/\b131042\b|payment/i.test(reason)) return;
  if (!(await once(db, `alert-payment:${new Date().toISOString().slice(0, 10)}`))) return;
  await notifyAdmins(db, tenantId, "alert", "WhatsApp messages are failing: check the payment method in Meta", reason);
}
