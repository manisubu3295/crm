import { Queue } from "bullmq";
import { getRedisConnection, nullQueue } from "./redisClient.js";

let _redisAvailable = false;
export function setAutomationRedisAvailable(v: boolean) { _redisAvailable = v; }

let _queue: Queue | null = null;

export function getAutomationQueue(): Queue {
  if (!_queue) {
    _queue = new Queue("crm-automation", {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: "exponential", delay: 5000 },
        removeOnComplete: { count: 1000 },
        removeOnFail: { count: 500 },
      },
    });
  }
  return _queue;
}

/** Backwards-compat export used by services — null-safe when Redis unavailable */
export const automationQueue = {
  add: async (...args: Parameters<Queue["add"]>) => {
    if (!_redisAvailable) return nullQueue.add();
    return getAutomationQueue().add(...args);
  },
  /** Bulk-enqueue using Redis pipeline — drastically faster than calling add() N times */
  addBulk: async (jobs: Parameters<Queue["addBulk"]>[0]) => {
    if (!_redisAvailable) return nullQueue.addBulk();
    return getAutomationQueue().addBulk(jobs);
  },
  /** Job counts by status — for monitoring dashboard */
  getJobCounts: async () => {
    if (!_redisAvailable) return { waiting: 0, active: 0, delayed: 0, failed: 0, completed: 0 };
    return getAutomationQueue().getJobCounts("waiting", "active", "delayed", "failed", "completed");
  },
  /** Fetch jobs in a given state for inspection (capped at 100 most recent) */
  getJobs: async (types: ("waiting" | "active" | "delayed" | "failed")[], start = 0, end = 99) => {
    if (!_redisAvailable) return [];
    return getAutomationQueue().getJobs(types, start, end);
  },
};
