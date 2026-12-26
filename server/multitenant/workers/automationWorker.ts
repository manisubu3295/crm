import { Worker } from "bullmq";
import { getRedisConnection } from "../queues/index.js";
import { getPool } from "../tenant/dbPool.js";
import { communicationService } from "../services/communicationService.js";
import { notificationService } from "../services/notificationService.js";
import { webhookDispatchService } from "../services/webhookDispatchService.js";
import logger from "../logger.js";
import { sendAutomated } from "../services/outreach/auto.js";
import type { AutomationAction } from "../../../shared/types.js";

export function startAutomationWorker() {
  const worker = new Worker(
    "crm-automation",
    async (job) => {
      const { tenantId, ruleId, leadId, actions } = job.data as {
        tenantId: string;
        ruleId: string;
        leadId: string;
        actions: AutomationAction[];
      };

      const db = await getPool(tenantId);
      const actionsTaken: unknown[] = [];

      for (const action of actions) {
        try {
          if (action.type === "send_message") {
            const a = action as { type: string; channel: string; templateId?: string; body?: string };

            // Resolve body: prefer explicit body, else fetch from template
            let body = a.body ?? "";
            let subject: string | undefined;

            if (a.templateId) {
              const tmpl = await db.query(
                "SELECT body, subject FROM message_templates WHERE id = $1 AND is_active = TRUE",
                [a.templateId]
              );
              if (tmpl.rows[0]) {
                body = tmpl.rows[0].body;
                subject = tmpl.rows[0].subject ?? undefined;
              }
            }

            const trigger = (await db.query("SELECT trigger_event FROM automation_rules WHERE id=$1", [ruleId])).rows[0]?.trigger_event;
            if (["whatsapp", "email", "sms"].includes(a.channel)) {
              const result = await sendAutomated(db, tenantId, {
                leadId, origin: "automation", channel: a.channel as "whatsapp" | "email" | "sms",
                templateId: a.templateId, trigger, body, subject,
              });
              actionsTaken.push({ type: "send_message", channel: a.channel, ...result });
            } else if (!body) {
              logger.warn({ ruleId, leadId, action }, "send_message action has no body/template — skipping");
            } else {
              await communicationService.send(db, tenantId, {
                leadId,
                channel: a.channel as "whatsapp" | "email" | "sms" | "ivr" | "manual_call",
                templateId: a.templateId,
                subject,
                body,
              });
              actionsTaken.push({ type: "send_message", channel: a.channel });
            }

          } else if (action.type === "assign_task") {
            const a = action as { taskType: string; title: string; dueHours: number; priority?: string };
            const dueAt = new Date(Date.now() + a.dueHours * 3_600_000);
            const lead = await db.query("SELECT assigned_to FROM leads WHERE id = $1", [leadId]);
            const assignedTo = lead.rows[0]?.assigned_to;
            if (assignedTo) {
              const task = await db.query(
                `INSERT INTO tasks (lead_id, assigned_to, task_type, title, status, priority, due_at)
                 VALUES ($1,$2,$3,$4,'pending',$5,$6) RETURNING id`,
                [leadId, assignedTo, a.taskType, a.title, a.priority ?? "medium", dueAt]
              );
              // Notify assigned counsellor
              notificationService.notify(db, tenantId, assignedTo, "task_assigned",
                `New task: ${a.title}`, { leadId, taskId: task.rows[0]?.id }).catch(() => {});
            }
            actionsTaken.push({ type: "assign_task", title: a.title });

          } else if (action.type === "escalate") {
            const a = action as { toUserId?: string; message?: string };
            const target = a.toUserId ?? await getManagerId(db);
            if (target) {
              const task = await db.query(
                `INSERT INTO tasks (lead_id, assigned_to, task_type, title, status, priority, due_at)
                 VALUES ($1,$2,'follow_up',$3,'pending','urgent', now() + interval '2 hours') RETURNING id`,
                [leadId, target, a.message ?? "Escalation: action required"]
              );
              notificationService.notify(db, tenantId, target, "escalation",
                a.message ?? "Escalation: action required", { leadId, taskId: task.rows[0]?.id }).catch(() => {});
            }
            actionsTaken.push({ type: "escalate" });

          } else if (action.type === "change_stage") {
            const a = action as { toStage: string };
            await db.query(
              "UPDATE leads SET stage = $1, updated_at = now() WHERE id = $2",
              [a.toStage, leadId]
            );
            await db.query(
              "INSERT INTO lead_stage_history (lead_id, to_stage, changed_by, note) VALUES ($1,$2,NULL,'Automation rule')",
              [leadId, a.toStage]
            );
            actionsTaken.push({ type: "change_stage", toStage: a.toStage });

          } else if (action.type === "reassign") {
            const a = action as { toUserId: string };
            await db.query(
              "UPDATE leads SET assigned_to = $1, updated_at = now() WHERE id = $2",
              [a.toUserId, leadId]
            );
            actionsTaken.push({ type: "reassign", toUserId: a.toUserId });

          } else if (action.type === "add_note") {
            const a = action as { noteBody: string };
            if (a.noteBody?.trim()) {
              await db.query(
                "INSERT INTO lead_notes (lead_id, body, source) VALUES ($1, $2, 'automation')",
                [leadId, a.noteBody.trim()]
              );
              actionsTaken.push({ type: "add_note" });
            }

          } else if (action.type === "update_field") {
            const a = action as { fieldName: string; fieldValue: string };
            const ALLOWED_FIELDS = ["source", "city", "qualification", "sub_stage", "objection_notes"];
            if (ALLOWED_FIELDS.includes(a.fieldName) && a.fieldValue !== undefined) {
              await db.query(
                `UPDATE leads SET ${a.fieldName} = $1, updated_at = now() WHERE id = $2`,
                [a.fieldValue, leadId]
              );
              actionsTaken.push({ type: "update_field", fieldName: a.fieldName, fieldValue: a.fieldValue });
            } else {
              logger.warn({ ruleId, leadId, fieldName: a.fieldName }, "update_field: disallowed field — skipping");
            }

          } else if (action.type === "send_notification") {
            const a = action as { notifTitle: string; notifBody: string };
            const lead = await db.query("SELECT assigned_to FROM leads WHERE id = $1", [leadId]);
            const assignedTo = lead.rows[0]?.assigned_to;
            if (assignedTo && a.notifTitle && a.notifBody) {
              notificationService.notify(db, tenantId, assignedTo, "automation",
                `${a.notifTitle}: ${a.notifBody}`, { leadId }).catch(() => {});
              actionsTaken.push({ type: "send_notification" });
            }

          } else if (action.type === "add_tag") {
            const a = action as { tag: string };
            if (a.tag?.trim()) {
              await db.query(
                "UPDATE leads SET tags = array_append(tags, $1), updated_at = now() WHERE id = $2 AND NOT (tags @> ARRAY[$1])",
                [a.tag.trim(), leadId]
              );
              actionsTaken.push({ type: "add_tag", tag: a.tag.trim() });
            }

          } else if (action.type === "webhook") {
            const a = action as { url: string };
            if (a.url?.trim()) {
              await webhookDispatchService.dispatchAdHoc(db, tenantId, a.url.trim(), "automation_rule_webhook", { leadId, ruleId });
              actionsTaken.push({ type: "webhook", url: a.url.trim() });
            }
          }

        } catch (err) {
          logger.error({ err, action, leadId }, "Automation action failed");
        }
      }

      // Log execution
      await db.query(
        `INSERT INTO automation_execution_log (rule_id, lead_id, actions_taken, status)
         VALUES ($1, $2, $3, 'success')`,
        [ruleId, leadId, JSON.stringify(actionsTaken)]
      );
      await db.query(
        "UPDATE automation_rules SET execution_count = execution_count + 1 WHERE id = $1",
        [ruleId]
      );

      logger.info({ ruleId, leadId, tenantId, actionsCount: actionsTaken.length }, "Automation rule executed");
    },
    { connection: getRedisConnection(), concurrency: 25 }
  );

  worker.on("failed", (job, err) => {
    logger.error({ jobId: job?.id, err }, "Automation job failed");
  });

  return worker;
}

async function getManagerId(db: import("pg").Pool): Promise<string | null> {
  const res = await db.query(
    "SELECT id FROM users WHERE role IN ('manager','admin') AND is_active = TRUE ORDER BY role DESC LIMIT 1"
  );
  return res.rows[0]?.id ?? null;
}
