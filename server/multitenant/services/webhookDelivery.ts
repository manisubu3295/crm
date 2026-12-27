import crypto from "crypto";
import axios from "axios";
import { getPool } from "../tenant/dbPool.js";
import logger from "../logger.js";

export type WebhookJob = {
  tenantId: string;
  deliveryId: string;
  targetUrl: string;
  secret: string;
  eventType: string;
  payload: unknown;
};

/** Sends one signed delivery and records the outcome. Throws if it did not succeed. */
export async function deliverWebhook(job: WebhookJob, attempt: number, isFinal: boolean): Promise<void> {
  const { tenantId, deliveryId, targetUrl, secret, eventType, payload } = job;
  const db = await getPool(tenantId);
  // Dotted events (lead.created, …) already carry event_id/event_type/occurred_at.
  const body = JSON.stringify(eventType.includes(".")
    ? payload
    : { event: eventType, data: payload, timestamp: new Date().toISOString() });
  const signature = crypto.createHmac("sha256", secret).update(body).digest("hex");

  let status: number | null = null;
  let responseBody = "";
  try {
    const res = await axios.post(targetUrl, body, {
      headers: {
        "Content-Type": "application/json",
        "X-CRM-Signature": `sha256=${signature}`,
        "X-CRM-Event": eventType,
        "X-Aadhirai-Signature": `sha256=${signature}`,
        "X-Aadhirai-Event": eventType,
        "X-Aadhirai-Event-Id": String((payload as any)?.event_id ?? ""),
      },
      timeout: 10_000,
      validateStatus: () => true,
    });
    status = res.status;
    responseBody = (typeof res.data === "string"
      ? res.data
      : res.data == null ? "" : JSON.stringify(res.data)).slice(0, 2000);
  } catch (err) {
    responseBody = String((err as Error).message ?? "Delivery failed").slice(0, 500);
  }

  const ok = status !== null && status >= 200 && status < 300;
  await db.query(
    `UPDATE webhook_deliveries
     SET status = $1, response_status = $2, response_body = $3, attempt = $4,
         delivered_at = CASE WHEN $6 THEN now() ELSE delivered_at END
     WHERE id = $5`,
    [ok ? "success" : isFinal ? "failed" : "pending", status, responseBody, attempt, deliveryId, ok]
  );
  if (!ok) throw new Error(`Webhook delivery failed: ${status ?? responseBody}`);
  logger.debug({ deliveryId, tenantId, eventType }, "Webhook delivered");
}
