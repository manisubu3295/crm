/**
 * Every message the CRM decides to send by itself goes through here, and from here through
 * messageService.send — so the sending switch, test mode, daily limit, consent, sending hours,
 * opt-out and the approved-template rule apply to all of them.
 */
import type { Pool } from "pg";
import { messageService } from "./messageService.js";
import { approvedTemplate, leadValues, preview, render, variableNames } from "./templates.js";
import { getSettings } from "./stages.js";
import { nextSendingTime } from "./schedule.js";
import { SYSTEM_ACTOR } from "./audit.js";
import { ApiError } from "./util.js";
import logger from "../../logger.js";

export type Origin = "automation" | "sequence" | "broadcast" | "reminder" | "autopilot";

export type AutoMessage = {
  leadId: string;
  origin: Origin;
  channel?: "whatsapp" | "sms" | "email";
  /** Free text, used only inside WhatsApp's 24-hour reply window. */
  body?: string;
  subject?: string;
  templateId?: string;
  /** Picks an approved template saved with this trigger event. */
  trigger?: string;
  values?: Record<string, string>;
};

export type AutoResult = { status: "sent" | "waiting" | "failed" | "skipped"; reason?: string; messageId?: string };

export const inReplyWindow = (lead: any) =>
  !!lead.last_reply_at && Date.now() - new Date(lead.last_reply_at).getTime() < 24 * 3600_000;

/** Errors that only mean "not yet". */
const LATER = new Set(["OUTSIDE_SENDING_HOURS", "DAILY_LIMIT_REACHED", "AUTO_LIMIT_REACHED", "SENDING_DISABLED", "PROVIDER_NOT_CONNECTED"]);

export async function sendAutomated(db: Pool, tenantId: string, msg: AutoMessage): Promise<AutoResult> {
  const lead = (await db.query("SELECT * FROM leads WHERE id = $1", [msg.leadId])).rows[0];
  if (!lead) return { status: "skipped", reason: "Lead not found" };
  // People who refused are never queued, not even as a failed row.
  if (lead.opt_out || lead.do_not_contact || lead.auto_messaging_blocked) return { status: "skipped", reason: "Lead must not be messaged" };

  const channel = msg.channel ?? "whatsapp";
  const values = leadValues(lead, msg.values);
  let templateName: string | null = null;
  let language = "en";
  let variables: string[] = [];
  let paramNames: string[] | null = null;
  let body = render(msg.body ?? "", values);
  let problem: string | null = null;

  if (channel === "whatsapp") {
    const t = (msg.templateId ? await approvedTemplate(db, { id: msg.templateId }) : null)
      ?? (msg.trigger ? await approvedTemplate(db, { trigger: msg.trigger }) : null);
    if (t) {
      const names = variableNames(t.body);
      const missing = names.filter((n) => !values[n]);
      if (missing.length) problem = `No value for {{${missing[0]}}} in template ${t.meta_template_name}`;
      templateName = t.meta_template_name;
      language = t.meta_language;
      variables = names.map((n) => values[n] ?? "");
      paramNames = t.meta_named ? names : null;
      body = preview(t, variables);
    } else if (!inReplyWindow(lead)) {
      problem = "Needs an approved WhatsApp template (the customer has not written in the last 24 hours)";
    }
  }
  if (!problem && !body.trim()) problem = "Nothing to send";
  if (lead.consent_status !== "opted_in") problem = "No consent recorded for automatic messages to this lead";

  // The same message to the same lead is not repeated within a day.
  const repeat = await db.query(
    `SELECT 1 FROM outreach_messages WHERE lead_id=$1 AND origin <> 'manual' AND body=$2 AND created_at > now() - interval '20 hours'`,
    [msg.leadId, body || "(empty)"]
  );
  if (repeat.rows[0]) return { status: "skipped", reason: "Same message already handled today" };

  const row = await db.query(
    `INSERT INTO outreach_messages
       (lead_id, channel, template_name, template_variables, param_names, language, subject, body, status, origin, created_by, error_message)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'system:auto',$11) RETURNING id`,
    [msg.leadId, channel, templateName, JSON.stringify(variables), paramNames ? JSON.stringify(paramNames) : null, language,
     msg.subject ?? (channel === "email" ? "Message from us" : null), body || "(empty)",
     problem ? "failed" : "pending_approval", msg.origin, problem]
  );
  const id = row.rows[0].id as string;
  if (problem) return { status: "failed", reason: problem, messageId: id };

  await messageService.approve(db, tenantId, id, SYSTEM_ACTOR);
  return deliverQueued(db, tenantId, id);
}

/** Sends an approved automatic message now, or leaves it for later. */
export async function deliverQueued(db: Pool, tenantId: string, id: string): Promise<AutoResult> {
  try {
    await messageService.send(db, tenantId, id, SYSTEM_ACTOR);
    return { status: "sent", messageId: id };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    if (LATER.has(err.code)) {
      const when = err.code === "OUTSIDE_SENDING_HOURS"
        ? nextSendingTime(await getSettings(db))
        : new Date(Date.now() + 3600_000);
      await db.query("UPDATE outreach_messages SET scheduled_for=$2, error_message=$3, updated_at=now() WHERE id=$1 AND status='approved'",
        [id, when, err.message]);
      return { status: "waiting", reason: err.message, messageId: id };
    }
    await db.query("UPDATE outreach_messages SET status='failed', error_message=$2, updated_at=now() WHERE id=$1 AND status='approved'",
      [id, err.message]);
    logger.warn({ tenantId, messageId: id, reason: err.message }, "Automatic message not sent");
    return { status: "failed", reason: err.message, messageId: id };
  }
}

/** Retries waiting automatic messages and due scheduled messages; anything stale > 3 days past due is cancelled. */
export async function sendWaiting(db: Pool, tenantId: string): Promise<void> {
  await db.query(
    `UPDATE outreach_messages SET status='cancelled', error_message='Waited too long to send', updated_at=now()
     WHERE status='approved'
       AND (origin <> 'manual' OR scheduled_for IS NOT NULL)
       AND coalesce(scheduled_for, created_at) < now() - interval '3 days'`
  );
  const due = await db.query(
    `SELECT id FROM outreach_messages
     WHERE status='approved'
       AND (
         (origin <> 'manual' AND (scheduled_for IS NULL OR scheduled_for <= now()))
         OR (origin = 'manual' AND scheduled_for IS NOT NULL AND scheduled_for <= now())
       )
     ORDER BY coalesce(scheduled_for, created_at) LIMIT 20`
  );
  for (const m of due.rows) await deliverQueued(db, tenantId, m.id);
}

/** Autopilot: approve a drafted message without a person, only if it is safe to. */
export async function autoApprove(db: Pool, tenantId: string, messageId: string): Promise<boolean> {
  const settings = await getSettings(db);
  if (!settings.auto_approve) return false;
  const m = (await db.query(
    `SELECT m.*, l.consent_status FROM outreach_messages m JOIN leads l ON l.id = m.lead_id WHERE m.id=$1`,
    [messageId]
  )).rows[0];
  if (!m || m.status !== "pending_approval" || m.channel !== "whatsapp" || m.consent_status !== "opted_in") return false;
  // Only wording Meta has approved; free text always needs a person.
  if (!m.template_name || !(await approvedTemplate(db, { name: m.template_name, language: m.language }))) return false;
  await db.query("UPDATE outreach_messages SET origin='autopilot' WHERE id=$1", [messageId]);
  await messageService.approve(db, tenantId, messageId, SYSTEM_ACTOR);
  return true;
}
