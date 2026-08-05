import { Router } from "express";
import { tenantFromHeader, authAndTenantGuard, requireRole } from "../auth/tenantGuard.js";
import { automationService } from "../services/automationService.js";
import { automationQueue } from "../queues/automationQueue.js";
import type { TenantRequest } from "../types.js";
import type { TriggerEvent } from "../../../shared/types.js";

const router = Router();
const guard = [tenantFromHeader as any, authAndTenantGuard as any];
const managerGuard = [...guard, requireRole("admin", "manager") as any];

// GET /api/automation/rules
router.get("/rules", ...guard, async (req: TenantRequest, res) => {
  const result = await req.db.query(
    `SELECT ar.*, u.full_name AS created_by_name
     FROM automation_rules ar
     LEFT JOIN users u ON ar.created_by = u.id
     ORDER BY ar.created_at DESC`
  );
  res.json({ ok: true, data: result.rows });
});

// POST /api/automation/rules
router.post("/rules", ...managerGuard, async (req: TenantRequest, res) => {
  const { name, description, triggerEvent, triggerConditions, actions, delayMinutes } = req.body as {
    name: string; description?: string; triggerEvent: string;
    triggerConditions?: unknown; actions: unknown[]; delayMinutes?: number;
  };
  if (!name || !triggerEvent || !actions?.length) {
    res.status(400).json({ ok: false, message: "name, triggerEvent, actions required" });
    return;
  }
  const result = await req.db.query(
    `INSERT INTO automation_rules (name, description, trigger_event, trigger_conditions, actions, delay_minutes, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [name, description ?? null, triggerEvent, triggerConditions ? JSON.stringify(triggerConditions) : null,
     JSON.stringify(actions), delayMinutes ?? 0, req.user!.sub]
  );
  res.status(201).json({ ok: true, data: result.rows[0] });
});

// PATCH /api/automation/rules/:id
router.patch("/rules/:id", ...managerGuard, async (req: TenantRequest, res) => {
  const { name, description, triggerEvent, isActive, actions, triggerConditions, delayMinutes } = req.body as {
    name?: string; description?: string; triggerEvent?: string;
    isActive?: boolean; actions?: unknown[]; triggerConditions?: unknown; delayMinutes?: number;
  };
  const sets: string[] = [];
  const params: unknown[] = [req.params["id"]];
  let p = 2;
  if (name !== undefined)              { sets.push(`name = $${p++}`); params.push(name); }
  if (description !== undefined)       { sets.push(`description = $${p++}`); params.push(description); }
  if (triggerEvent !== undefined)      { sets.push(`trigger_event = $${p++}`); params.push(triggerEvent); }
  if (isActive !== undefined)          { sets.push(`is_active = $${p++}`); params.push(isActive); }
  if (actions !== undefined)           { sets.push(`actions = $${p++}`); params.push(JSON.stringify(actions)); }
  if (triggerConditions !== undefined) { sets.push(`trigger_conditions = $${p++}`); params.push(JSON.stringify(triggerConditions)); }
  if (delayMinutes !== undefined)      { sets.push(`delay_minutes = $${p++}`); params.push(delayMinutes); }
  if (!sets.length) { res.json({ ok: true }); return; }
  await req.db.query(`UPDATE automation_rules SET ${sets.join(", ")} WHERE id = $1`, params);
  res.json({ ok: true });
});

// DELETE /api/automation/rules/:id
router.delete("/rules/:id", ...managerGuard, async (req: TenantRequest, res) => {
  await req.db.query("UPDATE automation_rules SET is_active = FALSE WHERE id = $1", [req.params["id"]]);
  res.json({ ok: true });
});

// POST /api/automation/trigger  — manually fire an event for a single lead (repair / manual re-trigger)
router.post("/trigger", ...managerGuard, async (req: TenantRequest, res) => {
  const { leadId, event, context } = req.body as {
    leadId: string;
    event: TriggerEvent;
    context?: Record<string, unknown>;
  };
  if (!leadId || !event) {
    res.status(400).json({ ok: false, message: "leadId and event are required" });
    return;
  }
  const exists = await req.db.query("SELECT id FROM leads WHERE id = $1", [leadId]);
  if (!exists.rows[0]) {
    res.status(404).json({ ok: false, message: "Lead not found" });
    return;
  }
  await automationService.processEvent(req.db, req.tenantId, event, leadId, context ?? {});
  res.json({ ok: true, message: `Event '${event}' triggered for lead ${leadId}` });
});

// POST /api/automation/trigger-bulk  — re-trigger an event for multiple leads (bulk repair)
router.post("/trigger-bulk", ...managerGuard, async (req: TenantRequest, res) => {
  const { leadIds, event, context } = req.body as {
    leadIds: string[];
    event: TriggerEvent;
    context?: Record<string, unknown>;
  };
  if (!Array.isArray(leadIds) || !leadIds.length || !event) {
    res.status(400).json({ ok: false, message: "leadIds (array) and event are required" });
    return;
  }
  if (leadIds.length > 5000) {
    res.status(400).json({ ok: false, message: "Maximum 5000 leads per bulk trigger" });
    return;
  }
  await automationService.processEventBulk(req.db, req.tenantId, event, leadIds, context ?? {});
  res.json({ ok: true, triggered: leadIds.length });
});

// GET /api/automation/logs  — execution history
// Query params: ruleId, leadId, status (success|failed), since (ISO date), limit (default 100)
router.get("/logs", ...guard, async (req: TenantRequest, res) => {
  const { ruleId, leadId, status, since, limit } = req.query as {
    ruleId?: string; leadId?: string; status?: string; since?: string; limit?: string;
  };
  const conditions: string[] = ["1=1"];
  const params: unknown[] = [];
  let p = 1;
  if (ruleId)  { conditions.push(`ael.rule_id = $${p++}`);  params.push(ruleId); }
  if (leadId)  { conditions.push(`ael.lead_id = $${p++}`);  params.push(leadId); }
  if (status)  { conditions.push(`ael.status = $${p++}`);   params.push(status); }
  if (since)   { conditions.push(`ael.triggered_at >= $${p++}`); params.push(since); }

  const rowLimit = Math.min(parseInt(limit ?? "100", 10) || 100, 1000);

  const result = await req.db.query(
    `SELECT ael.*, ar.name AS rule_name, ar.trigger_event, l.full_name AS lead_name
     FROM automation_execution_log ael
     JOIN automation_rules ar ON ael.rule_id = ar.id
     JOIN leads l ON ael.lead_id = l.id
     WHERE ${conditions.join(" AND ")}
     ORDER BY ael.triggered_at DESC LIMIT ${rowLimit}`,
    params
  );
  res.json({ ok: true, count: result.rowCount, data: result.rows });
});

// GET /api/automation/queue/stats  — live BullMQ queue counts (waiting / active / delayed / failed)
router.get("/queue/stats", ...guard, async (_req, res) => {
  const counts = await automationQueue.getJobCounts();
  res.json({ ok: true, data: counts });
});

// GET /api/automation/queue/jobs  — peek at pending/active/delayed/failed jobs (max 100)
router.get("/queue/jobs", ...managerGuard, async (req: TenantRequest, res) => {
  const type = (req.query["type"] as string) ?? "delayed";
  const allowed = ["waiting", "active", "delayed", "failed"];
  if (!allowed.includes(type)) {
    res.status(400).json({ ok: false, message: `type must be one of: ${allowed.join(", ")}` });
    return;
  }
  const jobs = await automationQueue.getJobs([type as any], 0, 99);
  const data = jobs.map((j) => ({
    id: j.id,
    leadId: j.data?.leadId,
    ruleId: j.data?.ruleId,
    tenantId: j.data?.tenantId,
    addedAt: j.timestamp ? new Date(j.timestamp).toISOString() : null,
    processAfter: j.delay && j.timestamp ? new Date(j.timestamp + j.delay).toISOString() : null,
    attempts: j.attemptsMade,
    failedReason: (j as any).failedReason ?? null,
  }));
  res.json({ ok: true, count: data.length, type, data });
});

// POST /api/automation/trigger-bulk-filter
// Re-trigger an event for leads matching server-side filters.
// Body: { event, since?, until?, stage?, skipAlreadyTriggered? (default true), dryRun? (default false) }
router.post("/trigger-bulk-filter", ...managerGuard, async (req: TenantRequest, res) => {
  const {
    event,
    since,
    until,
    stage,
    courseId,
    batchId,
    assignedTo,
    skipAlreadyTriggered = true,
    dryRun = false,
  } = req.body as {
    event: TriggerEvent;
    since?: string;
    until?: string;
    stage?: string;
    courseId?: string;
    batchId?: string;
    assignedTo?: string;
    skipAlreadyTriggered?: boolean;
    dryRun?: boolean;
  };

  if (!event) {
    res.status(400).json({ ok: false, message: "event is required" });
    return;
  }

  // Build lead filter query
  const conditions: string[] = ["1=1"];
  const params: unknown[] = [];
  let p = 1;

  if (since)      { conditions.push(`l.created_at >= $${p++}`); params.push(since); }
  if (until)      { conditions.push(`l.created_at <= $${p++}`); params.push(until); }
  if (stage)      { conditions.push(`l.stage = $${p++}`);       params.push(stage); }
  if (courseId)   { conditions.push(`l.course_id = $${p++}`);   params.push(courseId); }
  if (assignedTo) { conditions.push(`l.assigned_to = $${p++}`); params.push(assignedTo); }
  if (batchId)    {
    conditions.push(`EXISTS (SELECT 1 FROM enrollments e WHERE e.lead_id = l.id AND e.batch_id = $${p++})`);
    params.push(batchId);
  }

  // Skip leads already successfully triggered for this event's rules
  const skipClause = skipAlreadyTriggered
    ? `AND NOT EXISTS (
         SELECT 1 FROM automation_execution_log ael
         JOIN automation_rules ar ON ael.rule_id = ar.id
         WHERE ael.lead_id = l.id AND ar.trigger_event = $${p++} AND ael.status = 'success'
       )`
    : "";
  if (skipAlreadyTriggered) params.push(event);

  const leadResult = await req.db.query(
    `SELECT l.id FROM leads l
     WHERE ${conditions.join(" AND ")} ${skipClause}
     ORDER BY l.created_at ASC
     LIMIT 5000`,
    params
  );

  const leadIds: string[] = leadResult.rows.map((r: any) => r.id);

  if (dryRun) {
    res.json({ ok: true, wouldTrigger: leadIds.length });
    return;
  }

  if (!leadIds.length) {
    res.json({ ok: true, triggered: 0, message: "No matching leads found" });
    return;
  }

  await automationService.processEventBulk(req.db, req.tenantId, event, leadIds, {});
  res.json({ ok: true, triggered: leadIds.length });
});

// GET /api/automation/triggers  — list of available trigger event types
router.get("/triggers", ...guard, (_req, res) => {
  res.json({
    ok: true,
    data: [
      { event: "lead_created",          label: "New Lead Created" },
      { event: "lead_stage_changed",    label: "Lead Stage Changed" },
      { event: "lead_assigned",         label: "Lead Assigned to Counsellor" },
      { event: "no_response_24h",       label: "No Response after 24 Hours" },
      { event: "no_response_48h",       label: "No Response after 48 Hours" },
      { event: "demo_scheduled",        label: "Demo Scheduled" },
      { event: "demo_completed",        label: "Demo Completed" },
      { event: "payment_link_sent",     label: "Payment Link Sent" },
      { event: "payment_pending_24h",   label: "Payment Pending for 24 Hours" },
      { event: "task_overdue",          label: "Task Overdue" },
      { event: "sla_breach",            label: "SLA Breach" },
    ],
  });
});

export default router;
