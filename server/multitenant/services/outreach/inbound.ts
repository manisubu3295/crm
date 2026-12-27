/** What an incoming reply does to a lead. */
import crypto from "crypto";
import type { Pool } from "pg";
import { phoneKey, sqlPhoneKey, iso } from "./util.js";
import { audit, SYSTEM_ACTOR } from "./audit.js";
import { getSettings, toApiStage } from "./stages.js";
import { emitEvent } from "./events.js";
import { classifyReply, HOT_INTENTS, INTENT_LABEL } from "./replyIntent.js";
import { stop } from "./sequences.js";
import { emitToTenant } from "../../lib/socketEmitter.js";

const OPT_OUT_EXACT = /^\s*(stop|stop all|unsubscribe|opt[ -]?out)\s*[.!]*\s*$/i;
const OPT_OUT_PHRASE =
  /\b(unsubscribe|remove me|(don'?t|do not) (contact|message|msg|text|call) me|stop (messaging|sending|contacting|texting))\b|அனுப்ப\s*வேண்டாம்|அனுப்பாதீ/i;

export const isOptOut = (text: string) => OPT_OUT_EXACT.test(text) || OPT_OUT_PHRASE.test(text);

/** All lead ids sharing a number, most recently contacted first. */
export async function findLeadsByPhone(db: Pool, from: string): Promise<string[]> {
  const key = phoneKey(from);
  if (!key) return [];
  const r = await db.query(
    `SELECT id FROM leads WHERE ${sqlPhoneKey("whatsapp_number")} = $1 OR ${sqlPhoneKey("phone")} = $1
     ORDER BY last_contacted_at DESC NULLS LAST, created_at DESC`,
    [key]
  );
  return r.rows.map((x) => x.id);
}

export async function applyInboundReply(
  db: Pool,
  tenantId: string,
  args: { leadIds: string[]; text: string; at: Date; messageId?: string; createReviewTask: boolean }
): Promise<{ optedOut: boolean }> {
  const [leadId] = args.leadIds;
  if (!leadId) return { optedOut: false };
  const settings = await getSettings(db);
  const optedOut = isOptOut(args.text);

  await db.query("UPDATE leads SET last_reply_at = $2, updated_at = now() WHERE id = ANY($1)", [args.leadIds, args.at]);
  await db.query(
    "UPDATE outreach_messages SET status='replied', updated_at=now() WHERE lead_id = ANY($1) AND status IN ('sent','delivered','read')",
    [args.leadIds]
  );

  await stop(db, args.leadIds, optedOut ? "Opted out" : "Customer replied");
  // Writing to us is consent to be answered and followed up; STOP withdraws it.
  await db.query(
    optedOut
      ? "UPDATE leads SET consent_status='refused', consent_source='replied STOP', consent_at=now() WHERE id = ANY($1)"
      : "UPDATE leads SET consent_status='opted_in', consent_source='wrote to us on WhatsApp', consent_at=now() WHERE id = ANY($1) AND consent_status='unknown'",
    [args.leadIds]
  );
  const intent = optedOut ? "not_interested" : classifyReply(args.text);
  await db.query("UPDATE leads SET reply_intent=$2 WHERE id = ANY($1)", [args.leadIds, intent]);

  // Opt-out is honoured for every tenant, and for every record with this number.
  if (optedOut) {
    const before = await db.query("SELECT id, stage FROM leads WHERE id = ANY($1)", [args.leadIds]);
    await db.query("UPDATE leads SET opt_out = TRUE, do_not_contact = TRUE, updated_at = now() WHERE id = ANY($1)", [args.leadIds]);
    await db.query(
      `UPDATE outreach_messages SET status='cancelled', error_message='Customer opted out', updated_at=now()
       WHERE lead_id = ANY($1) AND status IN ('pending_approval','approved')`,
      [args.leadIds]
    );
    const hasStage = await db.query("SELECT 1 FROM pipeline_stages WHERE key='do_not_contact'");
    const target = hasStage.rows[0] ? "do_not_contact" : "lost";
    for (const l of before.rows) {
      if (l.stage !== target && l.stage !== "admitted") {
        await db.query("UPDATE leads SET stage=$2 WHERE id=$1", [l.id, target]);
        await db.query(
          "INSERT INTO lead_stage_history (lead_id, from_stage, to_stage, note) VALUES ($1,$2,$3,'Customer opted out')",
          [l.id, l.stage, target]
        );
        emitEvent(db, tenantId, "lead.stage_changed", { lead_id: l.id, from_stage: toApiStage(l.stage), to_stage: toApiStage(target) });
      }
      await audit(db, SYSTEM_ACTOR, "lead.opted_out", "lead", l.id);
      emitEvent(db, tenantId, "lead.updated", { lead_id: l.id });
      emitEvent(db, tenantId, "lead.opted_out", { lead_id: l.id });
    }
  }

  emitEvent(db, tenantId, "message.reply_received", { lead_id: leadId });
  if (optedOut || !settings.is_enabled) {
    await emitWhatsAppReply(db, tenantId, leadId, args.messageId, args.text, args.at);
    return { optedOut };
  }

  const lead = (await db.query("SELECT stage, full_name, assigned_to FROM leads WHERE id=$1", [leadId])).rows[0];
  if (!["admitted", "lost", "do_not_contact", "not_interested", "replied"].includes(lead.stage)) {
    await db.query("UPDATE leads SET stage='replied' WHERE id=$1", [leadId]);
    await db.query(
      "INSERT INTO lead_stage_history (lead_id, from_stage, to_stage, note) VALUES ($1,$2,'replied','Customer replied')",
      [leadId, lead.stage]
    );
    emitEvent(db, tenantId, "lead.stage_changed", { lead_id: leadId, from_stage: toApiStage(lead.stage), to_stage: "replied" });
    emitToTenant(tenantId, "lead:stage_changed", { leadId, from: lead.stage, to: "replied" });
  }

  if (intent === "not_interested") {
    const stage = await db.query("SELECT 1 FROM pipeline_stages WHERE key='not_interested'");
    if (stage.rows[0] && !["admitted", "lost", "do_not_contact", "not_interested"].includes(lead.stage)) {
      await db.query("UPDATE leads SET stage='not_interested' WHERE id=$1", [leadId]);
      await db.query(
        "INSERT INTO lead_stage_history (lead_id, from_stage, to_stage, note) VALUES ($1,'replied','not_interested','Said not interested')",
        [leadId]
      );
    }
    await emitWhatsAppReply(db, tenantId, leadId, args.messageId, args.text, args.at);
    return { optedOut };
  }

  if (args.createReviewTask) {
    const assignee: string | undefined = lead.assigned_to ?? (await db.query(
      "SELECT id FROM users WHERE role IN ('admin','manager') AND is_active ORDER BY created_at LIMIT 1"
    )).rows[0]?.id;
    // One open review task per lead; a chatty customer shouldn't create ten.
    const open = await db.query(
      "SELECT 1 FROM tasks WHERE lead_id=$1 AND status IN ('pending','in_progress') AND title LIKE 'Review reply%'",
      [leadId]
    );
    if (assignee && !open.rows[0]) {
      await db.query(
        `INSERT INTO tasks (lead_id, assigned_to, task_type, title, description, status, priority, due_at)
         VALUES ($1,$2,'follow_up',$3,$4,'pending',$5, now() + interval '1 hour')`,
        [leadId, assignee, `Review reply from ${lead.full_name}: ${INTENT_LABEL[intent]}`.slice(0, 300), args.text.slice(0, 2000),
         HOT_INTENTS.includes(intent) ? "urgent" : "high"]
      );
    }
  }
  await emitWhatsAppReply(db, tenantId, leadId, args.messageId, args.text, args.at);
  return { optedOut };
}

async function emitWhatsAppReply(db: Pool, tenantId: string, leadId: string, messageId: string | undefined, body: string, receivedAt: Date) {
  const r = await db.query(
    "SELECT id, company_name, product_interest, stage, city FROM leads WHERE id=$1",
    [leadId]
  );
  const lead = r.rows[0];
  if (!lead) return;
  emitEvent(db, tenantId, "whatsapp.reply.received", {
    lead: {
      id: lead.id,
      company_name: lead.company_name,
      product_interest: lead.product_interest,
      stage: toApiStage(lead.stage),
      city: lead.city,
    },
    message: {
      id: messageId ?? crypto.randomUUID(),
      channel: "whatsapp",
      body,
      received_at: iso(receivedAt),
    },
  });
}
