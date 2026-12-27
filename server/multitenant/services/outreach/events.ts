/** Outbound webhooks to Chella. Payloads carry IDs only — never credentials or message text. */
import crypto from "crypto";
import type { Pool } from "pg";
import { webhookDispatchService } from "../webhookDispatchService.js";
import { iso } from "./util.js";
import logger from "../../logger.js";

export const OUTREACH_EVENTS = [
  "lead.created", "lead.updated", "lead.stage_changed",
  "message.approved", "message.sent", "message.delivered", "message.failed", "message.reply_received",
  "whatsapp.reply.received", "whatsapp.message.delivered", "whatsapp.message.read", "whatsapp.message.failed",
  "lead.opted_out",
  "task.due", "task.completed",
] as const;

export type OutreachEvent = (typeof OUTREACH_EVENTS)[number];

/** Never throws: a broken subscriber must not fail the action that raised the event. */
export function emitEvent(
  db: Pool,
  tenantId: string,
  eventType: OutreachEvent,
  ids: Record<string, unknown>
): void {
  webhookDispatchService
    .dispatch(db, tenantId, eventType, {
      ...(eventType.startsWith("whatsapp.") ? { event: eventType } : {}),
      event_id: crypto.randomUUID(),
      event_type: eventType,
      occurred_at: iso(new Date()),
      ...ids,
    })
    .catch((err) => logger.warn({ err, tenantId, eventType }, "Outreach webhook dispatch failed"));
}
