import { Queue } from "bullmq";
import { getRedisConnection } from "./redisClient.js";
import { deliverWebhook, type WebhookJob } from "../services/webhookDelivery.js";

let _redisAvailable = false;
export function setWebhookRedisAvailable(v: boolean) { _redisAvailable = v; }

let _queue: Queue | null = null;

export function getWebhookQueue(): Queue {
  if (!_queue) {
    _queue = new Queue("crm-webhook-delivery", {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: "exponential", delay: 5000 },
        removeOnComplete: { count: 1000 },
        removeOnFail: { count: 500 },
      },
    });
  }
  return _queue;
}

/** Backwards-compat export used by services — null-safe when Redis unavailable */
export const webhookQueue = {
  add: async (...args: Parameters<Queue["add"]>) => {
    // Without Redis: send in the background; WhatsApp reply events still retry in-process.
    if (!_redisAvailable) {
      const job = args[1] as WebhookJob;
      if (job.eventType === "whatsapp.reply.received") {
        void (async () => {
          const delays = [60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000];
          for (let attempt = 1; attempt <= 5; attempt++) {
            try {
              await deliverWebhook(job, attempt, attempt === 5);
              return;
            } catch {
              if (attempt === 5) return;
              await new Promise((resolve) => setTimeout(resolve, delays[attempt - 1]));
            }
          }
        })().catch(() => {});
      } else {
        void deliverWebhook(job, 1, true).catch(() => {});
      }
      return null;
    }
    return getWebhookQueue().add(...args);
  },
};
