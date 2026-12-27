import { Worker } from "bullmq";
import { getRedisConnection } from "../queues/index.js";
import { deliverWebhook, type WebhookJob } from "../services/webhookDelivery.js";
import logger from "../logger.js";

export function startWebhookWorker() {
  const worker = new Worker(
    "crm-webhook-delivery",
    async (job) => {
      const attempt = job.attemptsMade + 1; // attemptsMade counts completed prior attempts
      await deliverWebhook(job.data as WebhookJob, attempt, attempt >= (job.opts.attempts ?? 1));
    },
    {
      connection: getRedisConnection(),
      concurrency: 10,
      settings: {
        backoffStrategy: (attempt, type) => {
          if (type === "whatsapp-reply") return [60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000][attempt - 1] ?? -1;
          return 5_000 * 2 ** Math.max(0, attempt - 1);
        },
      },
    }
  );

  worker.on("failed", (job, err) => {
    logger.error({ jobId: job?.id, err }, "Webhook delivery job failed");
  });

  return worker;
}
