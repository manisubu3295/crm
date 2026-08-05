import type { Pool } from "pg";
import type { TriggerEvent, AutomationAction } from "../../../shared/types.js";
import { automationQueue } from "../queues/automationQueue.js";
import { webhookQueue } from "../queues/webhookQueue.js";
import { webhookDispatchService } from "./webhookDispatchService.js";
import logger from "../logger.js";

export const automationService = {
  async processEvent(
    db: Pool,
    tenantId: string,
    event: TriggerEvent,
    leadId: string,
    context: Record<string, unknown> = {}
  ) {
    const rules = await db.query(
      `SELECT * FROM automation_rules
       WHERE trigger_event = $1 AND is_active = TRUE
       ORDER BY created_at ASC`,
      [event]
    );

    // Fetch lead fields so conditions can match course, counsellor, stage, source
    const leadDataRes = await db.query(
      `SELECT course_id, assigned_to, stage, source FROM leads WHERE id = $1`,
      [leadId]
    );
    const leadContext = { ...(leadDataRes.rows[0] ?? {}), ...context };

    for (const rule of rules.rows) {
      // Evaluate trigger_conditions against merged lead data + event context
      if (rule.trigger_conditions) {
        const conditions = rule.trigger_conditions as Record<string, unknown>;
        const match = Object.entries(conditions).every(
          ([k, v]) => leadContext[k] === v
        );
        if (!match) continue;
      }

      await automationQueue.add(
        "execute-rule",
        {
          tenantId,
          ruleId: rule.id,
          leadId,
          actions: rule.actions as AutomationAction[],
          context,
        },
        {
          delay: rule.delay_minutes * 60 * 1000,
          attempts: 3,
          backoff: { type: "exponential", delay: 5000 },
          removeOnComplete: { count: 1000 },
          removeOnFail: { count: 500 },
        }
      );

      logger.debug({ ruleId: rule.id, leadId, event }, "Automation rule enqueued");
    }

    // Every trigger event automation rules can react to is also available to external
    // webhook subscribers — single choke point so new call sites don't need to remember
    // to dispatch separately.
    webhookDispatchService.dispatch(db, tenantId, event, { leadId, ...leadContext })
      .catch((err) => logger.warn({ err, tenantId, event, leadId }, "Webhook dispatch failed"));
  },

  /**
   * Bulk variant — fetches matching rules ONCE then enqueues all jobs via Redis pipeline.
   * Use this instead of calling processEvent() in a loop for large lead sets (100+).
   */
  async processEventBulk(
    db: Pool,
    tenantId: string,
    event: TriggerEvent,
    leadIds: string[],
    context: Record<string, unknown> = {}
  ) {
    if (!leadIds.length) return;

    const [rules, subs] = await Promise.all([
      db.query(
        `SELECT * FROM automation_rules
         WHERE trigger_event = $1 AND is_active = TRUE
         ORDER BY created_at ASC`,
        [event]
      ),
      db.query(
        "SELECT id, target_url, secret FROM webhook_subscriptions WHERE is_active = TRUE AND $1 = ANY(event_types)",
        [event]
      ),
    ]);

    if (!rules.rows.length && !subs.rows.length) return;

    // Batch-load lead fields for per-lead condition matching (course, counsellor, stage, source)
    const leadRows = await db.query(
      `SELECT id, course_id, assigned_to, stage, source FROM leads WHERE id = ANY($1::uuid[])`,
      [leadIds]
    );
    const leadDataMap = new Map<string, Record<string, unknown>>(
      leadRows.rows.map((r: any) => [r.id, { course_id: r.course_id, assigned_to: r.assigned_to, stage: r.stage, source: r.source }])
    );

    // Build one job per lead × matching-rule, enqueue in Redis pipeline chunks
    const CHUNK = 1000;
    if (rules.rows.length) {
      for (let offset = 0; offset < leadIds.length; offset += CHUNK) {
        const chunk = leadIds.slice(offset, offset + CHUNK);
        const jobs = chunk.flatMap((leadId) => {
          const leadContext = { ...(leadDataMap.get(leadId) ?? {}), ...context };
          return rules.rows
            .filter((rule) => {
              if (!rule.trigger_conditions) return true;
              const conds = rule.trigger_conditions as Record<string, unknown>;
              return Object.entries(conds).every(([k, v]) => leadContext[k] === v);
            })
            .map((rule) => ({
              name: "execute-rule" as const,
              data: {
                tenantId,
                ruleId: rule.id,
                leadId,
                actions: rule.actions as AutomationAction[],
                context,
              },
              opts: {
                delay: rule.delay_minutes * 60 * 1000,
                attempts: 3,
                backoff: { type: "exponential" as const, delay: 5000 },
                removeOnComplete: { count: 1000 },
                removeOnFail: { count: 500 },
              },
            }));
        });
        if (jobs.length) {
          await automationQueue.addBulk(jobs);
          logger.debug({ event, tenantId, count: jobs.length }, "Automation bulk chunk enqueued");
        }
      }
    }

    // Same webhook fan-out as processEvent(), batched via the subscriptions already fetched above.
    if (subs.rows.length) {
      for (const leadId of leadIds) {
        const leadContext = { ...(leadDataMap.get(leadId) ?? {}), ...context };
        for (const sub of subs.rows) {
          const delivery = await db.query(
            `INSERT INTO webhook_deliveries (subscription_id, target_url, event_type, payload, status)
             VALUES ($1,$2,$3,$4,'pending') RETURNING id`,
            [sub.id, sub.target_url, event, JSON.stringify({ leadId, ...leadContext })]
          );
          await webhookQueue.add("deliver", {
            tenantId,
            deliveryId: delivery.rows[0].id,
            targetUrl: sub.target_url,
            secret: sub.secret,
            eventType: event,
            payload: { leadId, ...leadContext },
          }).catch((err) => logger.warn({ err, tenantId, event, leadId }, "Webhook enqueue failed"));
        }
      }
    }

    logger.info({ event, tenantId, leadCount: leadIds.length, ruleCount: rules.rows.length, subCount: subs.rows.length }, "Automation bulk enqueue complete");
  },
};
