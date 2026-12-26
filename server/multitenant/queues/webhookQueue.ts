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
    // Without Redis: one attempt, in the background, so events are not silently lost.
    if (!_redisAvailable) {
      void deliverWebhook(args[1] as WebhookJob, 1, true).catch(() => {});
      return null;
    }
    return getWebhookQueue().add(...args);
  },
};
