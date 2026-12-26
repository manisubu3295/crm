/** Draft -> approve -> send. No API message leaves the CRM without passing send(). */
import crypto from "crypto";
import type { Pool } from "pg";
import { z } from "zod";
import { ApiError, BUSINESS_TZ, iso } from "./util.js";
import { actorLabel, audit, type Actor } from "./audit.js";
import { suppressionReason } from "./contactGuard.js";
import { getSettings } from "./stages.js";
import { alertDeliveryFailure } from "./report.js";
import { emitEvent } from "./events.js";
import { approvedTemplate, preview, variableNames } from "./templates.js";
import { withinSendingHours } from "./schedule.js";
import { dateTime, inTransaction } from "./leadApiService.js";
import { whatsappService, type WhatsAppConfig } from "../whatsappService.js";
import { emailService } from "../emailService.js";
import { smsService } from "../smsService.js";
import { integrationSettingsService } from "../integrationSettingsService.js";
import { emitToTenant } from "../../lib/socketEmitter.js";
import { env } from "../../env.js";
import logger from "../../logger.js";

export const MESSAGE_STATUSES = [
  "pending_approval", "approved", "queued", "sent", "delivered", "read", "replied", "failed", "cancelled", "rejected",
] as const;

type Channel = "whatsapp" | "sms" | "email";

const content = {
  channel: z.enum(["whatsapp", "sms", "email"]),
  template_name: z.string().trim().max(200).nullish(),
  template_variables: z.array(z.string().max(1000)).max(20).optional(),
  language: z.string().trim().min(2).max(20).optional(),
  subject: z.string().trim().max(500).nullish(),
  body: z.string().trim().min(1).max(4096),
  scheduled_for: dateTime.nullish(),
};

export const draftSchema = z.object(content).strict()
  .refine((m) => m.channel !== "email" || !!m.subject, { path: ["subject"], message: "subject is required for email" });

export const editSchema = z.object(content).omit({ channel: true }).partial().strict();

/** Fingerprint of exactly what the approver saw. */
export function contentHash(m: any): string {
  return crypto.createHash("sha256")
    .update(JSON.stringify([m.channel, m.template_name ?? null, m.template_variables ?? [], m.language, m.subject ?? null, m.body]))
    .digest("hex");
}

export function serializeMessage(r: any) {
  return {
    message_id: r.id as string,
    lead_id: r.lead_id,
    channel: r.channel,
    template_name: r.template_name,
    template_variables: r.template_variables,
    language: r.language,
    subject: r.subject,
    body: r.body,
    scheduled_for: iso(r.scheduled_for),
    status: r.status,
    simulated: r.simulated,
    created_by: r.created_by,
    created_at: iso(r.created_at),
    approved_by: r.approved_by,
    approved_at: iso(r.approved_at),
    sent_by: r.sent_by,
    sent_at: iso(r.sent_at),
    delivered_at: iso(r.delivered_at),
    read_at: iso(r.read_at),
    provider: r.provider,
    provider_message_id: r.provider_message_id,
    error_message: r.error_message,
    content_hash: contentHash(r),
  };
}

export async function providerStatus(db: Pool) {
  const [wa, mail, sms] = await Promise.all([
    integrationSettingsService.getConfig(db, "meta_whatsapp"),
    integrationSettingsService.getConfig(db, "sendgrid_email"),
    integrationSettingsService.getConfig(db, "msg91_sms"),
  ]);
  return {
    whatsapp: {
      provider: "Meta WhatsApp Business Cloud API",
      connected: !!(wa?.["accessToken"] && wa?.["phoneNumberId"]),
    },
    email: { provider: "SendGrid", connected: !!(mail?.["apiKey"] || env.SENDGRID_API_KEY) },
    sms: { provider: "MSG91", connected: !!(sms?.["authKey"] || env.MSG91_AUTH_KEY) },
  };
}

const PROVIDER_ID: Record<Channel, string> = { whatsapp: "meta_whatsapp", email: "sendgrid_email", sms: "msg91_sms" };

async function deliver(db: Pool, msg: any, lead: any): Promise<string> {
  if (msg.channel === "whatsapp") {
    const config = (await integrationSettingsService.getConfig<WhatsAppConfig>(db, "meta_whatsapp")) ?? undefined;
    const to = lead.whatsapp_number || lead.phone;
    if (msg.template_name) {
      const vars = msg.template_variables as string[];
      const names = msg.param_names as string[] | null;
      const parameters = vars.map((v, i) => ({ type: "text", text: v, ...(names ? { parameter_name: names[i] } : {}) }));
      const components = vars.length ? [{ type: "body", parameters }] : [];
      return whatsappService.sendTemplate(to, msg.template_name, components, config, msg.language);
    }
    return whatsappService.sendText(to, msg.body, config);
  }
  if (msg.channel === "email") {
    const config = (await integrationSettingsService.getConfig(db, "sendgrid_email")) ?? undefined;
    const html = msg.body.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
    return emailService.send(lead.email, msg.subject, html, lead.full_name, config);
  }
  const config = (await integrationSettingsService.getConfig(db, "msg91_sms")) ?? undefined;
  return smsService.send(lead.phone, msg.body, config);
}

async function load(db: Pool, id: string) {
  if (!z.string().uuid().safeParse(id).success) throw new ApiError(404, "MESSAGE_NOT_FOUND", "Message not found");
  const r = await db.query("SELECT *, updated_at::text AS version FROM outreach_messages WHERE id = $1", [id]);
  if (!r.rows[0]) throw new ApiError(404, "MESSAGE_NOT_FOUND", "Message not found");
  return r.rows[0];
}

async function draft(db: Pool, leadId: string, input: z.infer<typeof draftSchema>, actor: Actor) {
  const lead = (await db.query("SELECT * FROM leads WHERE id = $1", [leadId])).rows[0];
  if (!lead) throw new ApiError(404, "LEAD_NOT_FOUND", "Lead not found");
  const blocked = await suppressionReason(db, { leadId, phone: lead.whatsapp_number || lead.phone, email: lead.email }, false);
  if (blocked) throw new ApiError(403, "LEAD_SUPPRESSED", `Lead cannot be messaged: ${blocked}`);

  // A template message shows the approver the approved wording, not whatever text was supplied.
  let body = input.body;
  let paramNames: string[] | null = null;
  const template = input.channel === "whatsapp" && input.template_name
    ? await approvedTemplate(db, { name: input.template_name, language: input.language ?? "en" })
    : null;
  if (input.channel === "whatsapp" && input.template_name && !template) {
    throw new ApiError(
      400,
      "TEMPLATE_NOT_APPROVED",
      `WhatsApp template "${input.template_name}" (${input.language ?? "en"}) is not approved by Meta`
    );
  }
  if (template) {
    const names = variableNames(template.body);
    const given = input.template_variables ?? [];
    if (given.length !== names.length) {
      throw new ApiError(400, "TEMPLATE_VARIABLES", `Template ${template.meta_template_name} needs ${names.length} value(s), got ${given.length}`);
    }
    body = preview(template, given);
    if (template.meta_named) paramNames = names;
  }

  const r = await db.query(
    `INSERT INTO outreach_messages (lead_id, channel, template_name, template_variables, language, subject, body, scheduled_for, created_by, param_names)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [leadId, input.channel, input.template_name || null, JSON.stringify(input.template_variables ?? []), input.language ?? "en",
     input.subject ?? null, body, input.scheduled_for ?? null, actorLabel(actor), paramNames ? JSON.stringify(paramNames) : null]
  );
  await audit(db, actor, "message.drafted", "message", r.rows[0].id, { lead_id: leadId, channel: input.channel });
  return serializeMessage(r.rows[0]);
}

/** Any edit sends the message back to pending_approval. */
async function edit(db: Pool, id: string, input: z.infer<typeof editSchema>, actor: Actor) {
  const m = await load(db, id);
  const next = { ...m, ...Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) };
  const r = await db.query(
    `UPDATE outreach_messages SET template_name=$2, template_variables=$3, language=$4, subject=$5, body=$6, scheduled_for=$7,
       status='pending_approval', approved_by=NULL, approved_at=NULL, content_hash=NULL, updated_at=now()
     WHERE id=$1 AND status IN ('pending_approval','approved') RETURNING *`,
    [id, next.template_name || null, JSON.stringify(next.template_variables), next.language, next.subject, next.body, next.scheduled_for]
  );
  if (!r.rows[0]) throw new ApiError(409, "INVALID_STATUS", `A ${m.status} message cannot be edited`);
  await audit(db, actor, "message.edited", "message", id);
  return serializeMessage(r.rows[0]);
}

async function approve(db: Pool, tenantId: string, id: string, actor: Actor, expectedHash?: string) {
  const m = await load(db, id);
  if (expectedHash && expectedHash !== contentHash(m)) {
    throw new ApiError(409, "CONTENT_CHANGED", "The message changed since you reviewed it");
  }
  // The version check guards against an edit landing between load() and here.
  const r = await db.query(
    `UPDATE outreach_messages SET status='approved', approved_by=$2, approved_at=now(), content_hash=$3, updated_at=now()
     WHERE id=$1 AND status='pending_approval' AND updated_at::text = $4 RETURNING *`,
    [id, actorLabel(actor), contentHash(m), m.version]
  );
  if (!r.rows[0]) throw new ApiError(409, "INVALID_STATUS", `Only a pending_approval message can be approved (status is ${m.status})`);
  await audit(db, actor, "message.approved", "message", id, { content_hash: r.rows[0].content_hash });
  emitEvent(db, tenantId, "message.approved", { lead_id: m.lead_id, message_id: id });
  return serializeMessage(r.rows[0]);
}

async function close(db: Pool, id: string, to: "cancelled" | "rejected", actor: Actor) {
  const m = await load(db, id);
  const r = await db.query(
    `UPDATE outreach_messages SET status=$2, updated_at=now()
     WHERE id=$1 AND status IN ('pending_approval','approved') RETURNING *`,
    [id, to]
  );
  if (!r.rows[0]) throw new ApiError(409, "INVALID_STATUS", `A ${m.status} message cannot be ${to}`);
  await audit(db, actor, `message.${to}`, "message", id);
  return serializeMessage(r.rows[0]);
}

async function send(db: Pool, tenantId: string, id: string, actor: Actor) {
  await load(db, id);
  const settings = await getSettings(db);
  const providers = await providerStatus(db);

  // Phase 1: every check, then claim the message, under one lock so that neither a
  // double send nor the daily limit can be raced.
  const { msg, lead, simulated } = await inTransaction(db, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('outreach-send'))");
    const msg = (await client.query("SELECT * FROM outreach_messages WHERE id=$1 FOR UPDATE", [id])).rows[0];
    if (msg.status !== "approved") {
      throw new ApiError(409, "NOT_APPROVED", `Only an approved message can be sent (status is ${msg.status})`);
    }
    if (msg.content_hash !== contentHash(msg)) {
      throw new ApiError(409, "CONTENT_CHANGED", "Message differs from the approved version");
    }
    const channel = msg.channel as Channel;
    const lead = (await client.query("SELECT * FROM leads WHERE id=$1", [msg.lead_id])).rows[0];
    const destination = channel === "email" ? lead.email : channel === "whatsapp" ? lead.whatsapp_number || lead.phone : lead.phone;
    const blocked = await suppressionReason(client, {
      leadId: lead.id,
      phone: channel === "email" ? null : destination,
      email: channel === "email" ? lead.email : null,
    }, msg.origin !== "manual");
    if (blocked) throw new ApiError(403, "LEAD_SUPPRESSED", `Lead cannot be messaged: ${blocked}`);
    if (!destination) throw new ApiError(422, "NO_DESTINATION", `Lead has no ${channel === "email" ? "email address" : "number"}`);
    if (msg.scheduled_for && new Date(msg.scheduled_for) > new Date()) {
      throw new ApiError(409, "NOT_DUE", `Message is scheduled for ${iso(msg.scheduled_for)}`);
    }

    const simulated: boolean = settings.test_mode || lead.is_test;
    if (!simulated) {
      if (!settings.sending_enabled) throw new ApiError(403, "SENDING_DISABLED", "Outbound sending is switched off in CRM settings");
      if (!providers[channel].connected) throw new ApiError(503, "PROVIDER_NOT_CONNECTED", `No ${channel} provider is connected`);
      const sentToday = await client.query(
        `SELECT COUNT(*)::int AS n FROM outreach_messages
         WHERE NOT simulated AND status IN ('queued','sent','delivered','read','replied')
           AND (coalesce(sent_at, updated_at) AT TIME ZONE $1)::date = (now() AT TIME ZONE $1)::date`,
        [BUSINESS_TZ]
      );
      if (sentToday.rows[0].n >= settings.daily_message_limit) {
        throw new ApiError(429, "DAILY_LIMIT_REACHED", `Daily limit of ${settings.daily_message_limit} messages reached`);
      }
      // Anything a person did not press "send" on waits for sending hours.
      if ((msg.origin !== "manual" || actor.type !== "user") && !withinSendingHours(settings)) {
        throw new ApiError(409, "OUTSIDE_SENDING_HOURS",
          `Outside sending hours (${settings.send_start_hour}:00 to ${settings.send_end_hour}:00 India time)`);
      }
      if (msg.origin !== "manual" && lead.consent_status !== "opted_in") {
        throw new ApiError(403, "NO_CONSENT", "No consent recorded for automatic messages to this lead");
      }
      if (msg.origin === "autopilot") {
        const auto = await client.query(
          `SELECT COUNT(*)::int AS n FROM outreach_messages
           WHERE origin='autopilot' AND NOT simulated AND sent_at IS NOT NULL
             AND (sent_at AT TIME ZONE $1)::date = (now() AT TIME ZONE $1)::date`,
          [BUSINESS_TZ]
        );
        if (auto.rows[0].n >= settings.auto_daily_limit) {
          throw new ApiError(429, "AUTO_LIMIT_REACHED", `Autopilot limit of ${settings.auto_daily_limit} a day reached`);
        }
      }
      const inWindow = lead.last_reply_at && Date.now() - new Date(lead.last_reply_at).getTime() < 24 * 3600_000;
      if (channel === "whatsapp" && !msg.template_name && !inWindow) {
        throw new ApiError(409, "TEMPLATE_REQUIRED", "Outside the 24-hour reply window WhatsApp only allows an approved template");
      }
    }

    await client.query(
      "UPDATE outreach_messages SET status='queued', simulated=$2, sent_by=$3, updated_at=now() WHERE id=$1",
      [id, simulated, actorLabel(actor)]
    );
    return { msg, lead, simulated };
  });

  // Phase 2: provider call. No automatic retry — a timeout may still have been delivered.
  let providerId: string;
  try {
    providerId = simulated ? `sim_${crypto.randomUUID()}` : await deliver(db, msg, lead);
  } catch (err: any) {
    const reason = String(
      err?.response?.data?.error?.message ?? err?.response?.data?.errors?.[0]?.message ?? err?.message ?? "Send failed"
    ).slice(0, 500);
    await db.query("UPDATE outreach_messages SET status='failed', error_message=$2, updated_at=now() WHERE id=$1", [id, reason]);
    await audit(db, actor, "message.failed", "message", id, { error: reason });
    emitEvent(db, tenantId, "message.failed", { lead_id: lead.id, message_id: id });
    throw new ApiError(502, "PROVIDER_ERROR", `Provider rejected the message: ${reason}`);
  }

  const sent = (await db.query(
    `UPDATE outreach_messages SET status='sent', sent_at=now(), provider=$2, provider_message_id=$3, updated_at=now()
     WHERE id=$1 RETURNING *`,
    [id, simulated ? "simulator" : PROVIDER_ID[msg.channel as Channel], providerId]
  )).rows[0];
  await audit(db, actor, "message.sent", "message", id, { simulated, provider_message_id: providerId });
  emitEvent(db, tenantId, "message.sent", { lead_id: lead.id, message_id: id, simulated });

  // A simulation against a real lead must not claim they were contacted.
  if (!simulated || lead.is_test) {
    try {
      await db.query(
        `INSERT INTO communication_logs (lead_id, channel, direction, status, subject, body, sent_at, external_message_id)
         VALUES ($1,$2,'outbound','sent',$3,$4,now(),$5)`,
        [lead.id, msg.channel, msg.subject, simulated ? `[TEST - not delivered] ${msg.body}` : msg.body, providerId]
      );
      await db.query("UPDATE leads SET last_contacted_at=now(), updated_at=now() WHERE id=$1", [lead.id]);
      // Only a new lead advances: a later stage is never pushed back.
      const moved = await db.query("UPDATE leads SET stage='contacted' WHERE id=$1 AND stage='new' RETURNING id", [lead.id]);
      if (moved.rows[0]) {
        await db.query(
          "INSERT INTO lead_stage_history (lead_id, from_stage, to_stage, note) VALUES ($1,'new','contacted','Outreach message sent')",
          [lead.id]
        );
        emitEvent(db, tenantId, "lead.stage_changed", { lead_id: lead.id, from_stage: "new_lead", to_stage: "contacted" });
      }
      emitToTenant(tenantId, "message:delivered", { leadId: lead.id, messageId: providerId });
    } catch (err) {
      logger.error({ err, tenantId, messageId: id }, "Message sent but lead bookkeeping failed");
    }
  }
  return serializeMessage(sent);
}

/** Provider delivery receipts. Statuses only move forward. */
async function applyDeliveryStatus(db: Pool, tenantId: string, providerMessageId: string, status: string, errorMessage?: string) {
  const from: Record<string, string[]> = {
    delivered: ["queued", "sent"],
    read: ["queued", "sent", "delivered"],
    failed: ["queued", "sent"],
  };
  if (!from[status]) return;
  const r = await db.query(
    `UPDATE outreach_messages SET status=$2::varchar, updated_at=now(), error_message = coalesce($4, error_message),
       delivered_at = CASE WHEN $2::varchar IN ('delivered','read') THEN coalesce(delivered_at, now()) ELSE delivered_at END,
       read_at = CASE WHEN $2::varchar = 'read' THEN now() ELSE read_at END
     WHERE provider_message_id=$1 AND status = ANY($3) RETURNING id, lead_id`,
    [providerMessageId, status, from[status], errorMessage ?? null]
  );
  const m = r.rows[0];
  if (!m) return;
  if (status === "failed" && errorMessage) await alertDeliveryFailure(db, tenantId, errorMessage);
  if (status === "delivered" || status === "failed") {
    emitEvent(db, tenantId, status === "delivered" ? "message.delivered" : "message.failed", { lead_id: m.lead_id, message_id: m.id });
  }
}

export const messageService = { draft, edit, approve, close, send, applyDeliveryStatus };
