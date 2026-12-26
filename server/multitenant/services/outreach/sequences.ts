/** Follow-up sequences: approved templates sent days apart, stopping the moment someone replies. */
import type { Pool } from "pg";
import { sendAutomated } from "./auto.js";

const CLOSED = ["admitted", "lost", "not_interested", "do_not_contact"];

export async function enroll(db: Pool, sequenceId: string, filter: { stage?: string; product?: string; leadIds?: string[] }) {
  const conds = ["consent_status = 'opted_in'", "NOT opt_out", "NOT do_not_contact", "NOT auto_messaging_blocked", `stage <> ALL($2)`];
  const params: unknown[] = [sequenceId, CLOSED];
  if (filter.stage) { params.push(filter.stage); conds.push(`stage = $${params.length}`); }
  if (filter.product) { params.push(filter.product); conds.push(`product_interest = $${params.length}`); }
  if (filter.leadIds) { params.push(filter.leadIds); conds.push(`id = ANY($${params.length}::uuid[])`); }
  const r = await db.query(
    `INSERT INTO sequence_enrollments (sequence_id, lead_id, next_run_at)
     SELECT $1, id, now() + make_interval(days => coalesce((SELECT delay_days FROM sequence_steps WHERE sequence_id=$1 AND step_no=1), 0))
     FROM leads WHERE ${conds.join(" AND ")} LIMIT 500
     ON CONFLICT (sequence_id, lead_id) DO NOTHING`,
    params
  );
  return r.rowCount ?? 0;
}

export async function stop(db: Pool, leadIds: string[], reason: string) {
  await db.query(
    "UPDATE sequence_enrollments SET status='stopped', stop_reason=$2 WHERE lead_id = ANY($1) AND status='active'",
    [leadIds, reason]
  );
}

export async function runSequences(db: Pool, tenantId: string): Promise<void> {
  const due = await db.query(
    `SELECT e.*, l.stage, l.opt_out, l.do_not_contact, l.consent_status, l.last_reply_at, s.is_active
     FROM sequence_enrollments e
     JOIN leads l ON l.id = e.lead_id
     JOIN sequences s ON s.id = e.sequence_id
     WHERE e.status = 'active' AND e.next_run_at <= now() AND s.is_active
     ORDER BY e.next_run_at LIMIT 20`
  );
  for (const e of due.rows) {
    const why = e.opt_out || e.do_not_contact ? "Opted out"
      : e.consent_status !== "opted_in" ? "No consent"
      : CLOSED.includes(e.stage) ? "Lead closed"
      : e.last_reply_at && new Date(e.last_reply_at) > new Date(e.created_at) ? "Customer replied"
      : null;
    if (why) { await stop(db, [e.lead_id], why); continue; }

    const steps = await db.query("SELECT * FROM sequence_steps WHERE sequence_id=$1 AND step_no >= $2 ORDER BY step_no LIMIT 2",
      [e.sequence_id, e.next_step]);
    const [step, following] = steps.rows;
    if (!step) {
      await db.query("UPDATE sequence_enrollments SET status='completed' WHERE id=$1", [e.id]);
      continue;
    }
    const result = await sendAutomated(db, tenantId, { leadId: e.lead_id, origin: "sequence", templateId: step.template_id });
    if (result.status === "failed") {
      await db.query("UPDATE sequence_enrollments SET status='stopped', stop_reason=$2 WHERE id=$1",
        [e.id, String(result.reason).slice(0, 200)]);
      continue;
    }
    await db.query(
      `UPDATE sequence_enrollments SET next_step=$2, status=$3, next_run_at = now() + make_interval(days => $4) WHERE id=$1`,
      [e.id, step.step_no + 1, following ? "active" : "completed", following?.delay_days ?? 0]
    );
  }
}
