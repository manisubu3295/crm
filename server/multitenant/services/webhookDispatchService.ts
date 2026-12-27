import type { Pool } from "pg";
import crypto from "crypto";
import { webhookQueue } from "../queues/webhookQueue.js";
import logger from "../logger.js";

export const webhookDispatchService = {
  /** Enqueues a signed delivery for every active subscription matching this event type. */
  async dispatch(db: Pool, tenantId: string, eventType: string, payload: Record<string, unknown>) {
    const subs = await db.query(
      "SELECT id, target_url, secret FROM webhook_subscriptions WHERE is_active = TRUE AND $1 = ANY(event_types)",
      [eventType]
    );
    if (!subs.rows.length) return;

    for (const sub of subs.rows) {
      const delivery = await db.query(
        `INSERT INTO webhook_deliveries (subscription_id, target_url, event_type, payload, status)
         VALUES ($1,$2,$3,$4,'pending') RETURNING id`,
        [sub.id, sub.target_url, eventType, JSON.stringify(payload)]
      );

      const job: WebhookJob = {
        tenantId,
        deliveryId: delivery.rows[0].id,
        targetUrl: sub.target_url,
        secret: sub.secret,
        eventType,
        payload,
      };
      await webhookQueue.add("deliver", job, eventType === "whatsapp.reply.received"
        ? { attempts: 5, backoff: { type: "whatsapp-reply" } }
        : undefined);
    }

    logger.debug({ tenantId, eventType, count: subs.rows.length }, "Webhook deliveries enqueued");
  },

  /** Ad-hoc one-off delivery for a "webhook" automation-rule action (no persisted subscription). */
  async dispatchAdHoc(db: Pool, tenantId: string, targetUrl: string, eventType: string, payload: Record<string, unknown>) {
    const secret = crypto.randomBytes(32).toString("hex");
    const delivery = await db.query(
      `INSERT INTO webhook_deliveries (subscription_id, target_url, event_type, payload, status)
       VALUES (NULL,$1,$2,$3,'pending') RETURNING id`,
      [targetUrl, eventType, JSON.stringify(payload)]
    );
    await webhookQueue.add("deliver", {
      tenantId,
      deliveryId: delivery.rows[0].id,
      targetUrl,
      secret,
      eventType,
      payload,
    });
  },
};
