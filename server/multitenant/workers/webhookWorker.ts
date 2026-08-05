import { Worker } from "bullmq";
import crypto from "crypto";
import axios from "axios";
import { getRedisConnection } from "../queues/index.js";
import { getPool } from "../tenant/dbPool.js";
import logger from "../logger.js";

export function startWebhookWorker() {
  const worker = new Worker(
    "crm-webhook-delivery",
    async (job) => {
      const { tenantId, deliveryId, targetUrl, secret, eventType, payload } = job.data as {
        tenantId: string;
        deliveryId: string;
        targetUrl: string;
        secret: string;
        eventType: string;
        payload: unknown;
      };

      const db = await getPool(tenantId);
      const body = JSON.stringify({ event: eventType, data: payload, timestamp: new Date().toISOString() });
      const signature = crypto.createHmac("sha256", secret).update(body).digest("hex");
      const attempt = job.attemptsMade + 1; // attemptsMade counts completed prior attempts

      try {
        const res = await axios.post(targetUrl, body, {
          headers: {
            "Content-Type": "application/json",
            "X-CRM-Signature": `sha256=${signature}`,
            "X-CRM-Event": eventType,
          },
          timeout: 10_000,
          validateStatus: () => true, // classify ourselves so 4xx/5xx don't throw before we can log
        });

        const ok = res.status >= 200 && res.status < 300;
        await db.query(
          `UPDATE webhook_deliveries
           SET status = $1, response_status = $2, response_body = $3, attempt = $4,
               delivered_at = CASE WHEN $1 = 'success' THEN now() ELSE delivered_at END
           WHERE id = $5`,
          [ok ? "success" : "failed", res.status, String(res.data ?? "").slice(0, 2000), attempt, deliveryId]
        );

        if (!ok) throw new Error(`Webhook target responded ${res.status}`);
        logger.debug({ deliveryId, tenantId, eventType }, "Webhook delivered");
      } catch (err: any) {
        const maxAttempts = job.opts.attempts ?? 1;
        const isFinal = attempt >= maxAttempts;
        await db.query(
          `UPDATE webhook_deliveries SET status = $1, attempt = $2, response_body = COALESCE(response_body, $3) WHERE id = $4`,
          [isFinal ? "failed" : "pending", attempt, String(err?.message ?? "Delivery failed").slice(0, 500), deliveryId]
        );
        throw err; // let BullMQ retry with backoff
      }
    },
    { connection: getRedisConnection(), concurrency: 10 }
  );

  worker.on("failed", (job, err) => {
    logger.error({ jobId: job?.id, err }, "Webhook delivery job failed");
  });

  return worker;
}
