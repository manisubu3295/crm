/** External API used by Chella and other integrations. Base path /api/v1. */
import { Router, type Request, type Response, type NextFunction } from "express";
import { z, ZodError } from "zod";
import {
  authenticate, authFailureLimit, idempotent, keyRateLimit, requireHttps, requireScope, type V1Request,
} from "../../auth/v1Auth.js";
import { ApiError, iso } from "../../services/outreach/util.js";
import { audit } from "../../services/outreach/audit.js";
import { getSettings, toStageKey } from "../../services/outreach/stages.js";
import { emitEvent } from "../../services/outreach/events.js";
import {
  createLeadSchema, dateTime, leadApiService, serializeLead, updateLeadSchema,
} from "../../services/outreach/leadApiService.js";
import {
  draftSchema, MESSAGE_STATUSES, messageService, providerStatus, serializeMessage,
} from "../../services/outreach/messageService.js";
import { openapi } from "./openapi.js";
import logger from "../../logger.js";

export const API_VERSION = "1.0.0";

const router = Router();

router.use(requireHttps);
router.get("/openapi.json", (_req, res) => { res.json(openapi); });
router.use(authFailureLimit, authenticate as any, keyRateLimit);

type Handler = (req: V1Request, res: Response) => Promise<void>;
const h = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  fn(req as unknown as V1Request, res).catch(next);
};

const uuid = (value: string | undefined, what: string) => {
  if (!z.string().uuid().safeParse(value).success) throw new ApiError(404, `${what.toUpperCase()}_NOT_FOUND`, `${what} not found`);
  return value!;
};

const paging = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
};

/** Builds "WHERE ..." from [sql-with-?, value] pairs; skips undefined values. */
function where(filters: Array<[string, unknown]>) {
  const params: unknown[] = [];
  const parts: string[] = [];
  for (const [sql, value] of filters) {
    if (value === undefined) continue;
    params.push(value);
    parts.push(sql.split("?").join(`$${params.length}`));
  }
  return { sql: parts.length ? `WHERE ${parts.join(" AND ")}` : "", params };
}

async function page(req: V1Request, table: string, w: ReturnType<typeof where>, order: string, q: { page: number; limit: number }) {
  const n = w.params.length;
  const [rows, count] = await Promise.all([
    req.db.query(`SELECT * FROM ${table} ${w.sql} ORDER BY ${order} LIMIT $${n + 1} OFFSET $${n + 2}`,
      [...w.params, q.limit, (q.page - 1) * q.limit]),
    req.db.query(`SELECT COUNT(*)::int AS n FROM ${table} ${w.sql}`, w.params),
  ]);
  return { rows: rows.rows, meta: { total: count.rows[0].n as number, page: q.page, limit: q.limit } };
}

const serializeTask = (t: any) => ({
  task_id: t.id, lead_id: t.lead_id, title: t.title, description: t.description,
  due_at: iso(t.due_at), assigned_to: t.assigned_to, priority: t.priority, status: t.status,
  notes: t.outcome, completed_at: iso(t.completed_at), created_at: iso(t.created_at),
});

const serializeActivity = (a: any) => ({
  activity_id: a.id, lead_id: a.lead_id, type: a.type, title: a.title, description: a.description,
  occurred_at: iso(a.occurred_at), created_by: a.created_by, created_at: iso(a.created_at),
});

async function requireLead(req: V1Request) {
  const id = uuid(req.params["id"], "Lead");
  const lead = (await req.db.query("SELECT * FROM leads WHERE id=$1", [id])).rows[0];
  if (!lead) throw new ApiError(404, "LEAD_NOT_FOUND", "Lead not found");
  return lead;
}

// ─── Health ─────────────────────────────────────────────────
router.get("/health", h(async (req, res) => {
  const settings = await getSettings(req.db);
  res.json({
    ok: true,
    status: "ok",
    version: API_VERSION,
    time: iso(new Date()),
    test_mode: settings.test_mode,
    sending_enabled: settings.sending_enabled,
    providers: await providerStatus(req.db),
  });
}));

// ─── Leads ──────────────────────────────────────────────────
const leadListSchema = z.object({
  ...paging,
  stage: z.string().optional(),
  product_interest: z.string().optional(),
  city: z.string().optional(),
  priority: z.enum(["high", "medium", "low"]).optional(),
  tag: z.string().optional(),
  search: z.string().optional(),
  updated_after: dateTime.optional(),
});

router.get("/leads", requireScope("leads:read"), h(async (req, res) => {
  const q = leadListSchema.parse(req.query);
  const w = where([
    ["stage = ?", q.stage ? toStageKey(q.stage) : undefined],
    ["lower(product_interest) = lower(?)", q.product_interest],
    ["lower(city) = lower(?)", q.city],
    ["priority = ?", q.priority],
    ["? = ANY(tags)", q.tag],
    ["concat_ws(' ', full_name, company_name, phone, whatsapp_number, email) ILIKE ?", q.search ? `%${q.search}%` : undefined],
    ["updated_at > ?", q.updated_after],
  ]);
  const out = await page(req, "leads", w, "created_at DESC, id", q);
  res.json({ ok: true, data: out.rows.map(serializeLead), meta: out.meta });
}));

router.post("/leads", requireScope("leads:write"), idempotent(), h(async (req, res) => {
  // Also accept the field names of the earlier version of this endpoint.
  const { fullName, source, customFields: _c, ...body } = (req.body ?? {}) as Record<string, unknown>;
  if (fullName && !body["contact_name"]) body["contact_name"] = fullName;
  if (source && !body["lead_source"]) body["lead_source"] = source;
  const lead = await leadApiService.create(req.db, req.tenantId, createLeadSchema.parse(body), req.actor);
  res.status(201).json({ ok: true, data: { ...lead, leadId: lead.id, leadNo: lead.lead_no } });
}));

router.post("/leads/import", requireScope("leads:write"), idempotent(), h(async (req, res) => {
  const { leads, update_existing } = z.object({
    leads: z.array(z.unknown()).min(1).max(500),
    update_existing: z.boolean().default(false),
  }).parse(Array.isArray(req.body) ? { leads: req.body } : req.body);

  const summary = { created: 0, updated: 0, skipped: 0, failed: 0 };
  const results: unknown[] = [];
  const errors: unknown[] = [];

  for (const [index, row] of leads.entries()) {
    try {
      const input = createLeadSchema.parse(row);
      try {
        const lead = await leadApiService.create(req.db, req.tenantId, input, req.actor);
        summary.created++;
        results.push({ row: index, result: "created", lead_id: lead.id });
      } catch (err) {
        if (!(err instanceof ApiError && err.code === "DUPLICATE_LEAD")) throw err;
        const id = err.extra!["existing_lead_id"] as string;
        if (update_existing) {
          await leadApiService.mergeImport(req.db, req.tenantId, id, input, req.actor);
          summary.updated++;
          results.push({ row: index, result: "updated", lead_id: id });
        } else {
          summary.skipped++;
          results.push({ row: index, result: "skipped_duplicate", lead_id: id });
        }
      }
    } catch (err) {
      summary.failed++;
      if (err instanceof ZodError) {
        errors.push({ row: index, code: "VALIDATION_ERROR", errors: issues(err) });
      } else {
        logger.warn({ err, index }, "Lead import row failed");
        const known = err instanceof ApiError;
        errors.push({ row: index, code: known ? err.code : "ROW_FAILED", message: known ? err.message : "Could not save this row" });
      }
    }
  }

  await audit(req.db, req.actor, "lead.imported", null, null, summary);
  res.json({ ok: true, data: { ...summary, messages_sent: 0, results, errors } });
}));

router.get("/leads/:id", requireScope("leads:read"), h(async (req, res) => {
  const lead = await requireLead(req);
  const [activities, messages, tasks, inbound] = await Promise.all([
    req.db.query("SELECT * FROM lead_activities WHERE lead_id=$1 ORDER BY occurred_at DESC LIMIT 50", [lead.id]),
    req.db.query("SELECT * FROM outreach_messages WHERE lead_id=$1 ORDER BY created_at DESC LIMIT 50", [lead.id]),
    req.db.query("SELECT * FROM tasks WHERE lead_id=$1 AND status IN ('pending','in_progress','overdue') ORDER BY due_at LIMIT 50", [lead.id]),
    req.db.query("SELECT channel, body, sent_at, created_at FROM communication_logs WHERE lead_id=$1 AND direction='inbound' ORDER BY created_at DESC LIMIT 50", [lead.id]),
  ]);
  res.json({
    ok: true,
    data: {
      ...serializeLead(lead),
      activities: activities.rows.map(serializeActivity),
      messages: messages.rows.map(serializeMessage),
      replies: inbound.rows.map((r) => ({ channel: r.channel, body: r.body, received_at: iso(r.sent_at ?? r.created_at) })),
      open_tasks: tasks.rows.map(serializeTask),
    },
  });
}));

router.patch("/leads/:id", requireScope("leads:write"), h(async (req, res) => {
  const id = uuid(req.params["id"], "Lead");
  const data = await leadApiService.update(req.db, req.tenantId, id, updateLeadSchema.parse(req.body), req.actor);
  res.json({ ok: true, data });
}));

// ─── Activities ─────────────────────────────────────────────
const activitySchema = z.object({
  type: z.enum(["note", "call", "whatsapp_reply", "email_reply", "demo", "quotation", "stage_change", "follow_up"]),
  title: z.string().trim().min(1).max(300),
  description: z.string().max(10000).nullish(),
  occurred_at: dateTime.optional(),
  created_by: z.string().trim().max(150).optional(),
}).strict();

router.post("/leads/:id/activities", requireScope("activities:write"), idempotent(), h(async (req, res) => {
  const lead = await requireLead(req);
  const a = activitySchema.parse(req.body);
  const r = await req.db.query(
    `INSERT INTO lead_activities (lead_id, type, title, description, occurred_at, created_by)
     VALUES ($1,$2,$3,$4,coalesce($5::timestamptz, now()),$6) RETURNING *`,
    [lead.id, a.type, a.title, a.description ?? null, a.occurred_at ?? null, a.created_by || req.actor.name]
  );
  await audit(req.db, req.actor, "activity.created", "lead", lead.id, { type: a.type });
  res.status(201).json({ ok: true, data: serializeActivity(r.rows[0]) });
}));

// ─── Tasks ──────────────────────────────────────────────────
const taskStatus = z.enum(["pending", "in_progress", "done", "overdue", "cancelled"]);
const priority = z.enum(["low", "medium", "high", "urgent"]);

/** Accepts a CRM user id or username. */
async function resolveUser(req: V1Request, value: string | undefined): Promise<string> {
  const r = value
    ? await req.db.query("SELECT id FROM users WHERE is_active AND (id::text = $1 OR lower(username) = lower($1))", [value])
    : await req.db.query("SELECT id FROM users WHERE is_active AND role IN ('admin','manager') ORDER BY created_at LIMIT 1");
  if (!r.rows[0]) throw new ApiError(422, "UNKNOWN_ASSIGNEE", "assigned_to must be an active CRM user id or username");
  return r.rows[0].id;
}

router.post("/leads/:id/tasks", requireScope("tasks:write"), idempotent(), h(async (req, res) => {
  const lead = await requireLead(req);
  const t = z.object({
    title: z.string().trim().min(1).max(300),
    description: z.string().max(10000).nullish(),
    due_at: dateTime,
    assigned_to: z.string().optional(),
    priority: priority.default("medium"),
    status: taskStatus.default("pending"),
  }).strict().parse(req.body);
  const r = await req.db.query(
    `INSERT INTO tasks (lead_id, assigned_to, task_type, title, description, status, priority, due_at)
     VALUES ($1,$2,'follow_up',$3,$4,$5,$6,$7) RETURNING *`,
    [lead.id, await resolveUser(req, t.assigned_to), t.title, t.description ?? null, t.status, t.priority, t.due_at]
  );
  await audit(req.db, req.actor, "task.created", "task", r.rows[0].id, { lead_id: lead.id });
  res.status(201).json({ ok: true, data: serializeTask(r.rows[0]) });
}));

router.get("/tasks", requireScope("leads:read"), h(async (req, res) => {
  const q = z.object({
    ...paging,
    status: taskStatus.optional(),
    assigned_to: z.string().optional(),
    due_before: dateTime.optional(),
    due_after: dateTime.optional(),
    lead_id: z.string().uuid().optional(),
  }).parse(req.query);
  const w = where([
    ["status = ?", q.status],
    ["assigned_to = ?", q.assigned_to ? await resolveUser(req, q.assigned_to) : undefined],
    ["due_at < ?", q.due_before],
    ["due_at > ?", q.due_after],
    ["lead_id = ?", q.lead_id],
  ]);
  const out = await page(req, "tasks", w, "due_at, id", q);
  res.json({ ok: true, data: out.rows.map(serializeTask), meta: out.meta });
}));

router.patch("/tasks/:id", requireScope("tasks:write"), h(async (req, res) => {
  const id = uuid(req.params["id"], "Task");
  const t = z.object({
    status: taskStatus.optional(),
    due_at: dateTime.optional(),
    assigned_to: z.string().optional(),
    notes: z.string().max(10000).optional(),
  }).strict().parse(req.body);

  const sets = ["updated_at = now()"];
  const params: unknown[] = [id];
  const set = (col: string, v: unknown) => { params.push(v); sets.push(`${col} = $${params.length}`); };
  if (t.status) set("status", t.status);
  if (t.status === "done") sets.push("completed_at = now()");
  if (t.due_at) { set("due_at", t.due_at); sets.push("due_notified_at = NULL"); }
  if (t.assigned_to) set("assigned_to", await resolveUser(req, t.assigned_to));
  if (t.notes !== undefined) set("outcome", t.notes);

  const r = await req.db.query(`UPDATE tasks SET ${sets.join(", ")} WHERE id = $1 RETURNING *`, params);
  if (!r.rows[0]) throw new ApiError(404, "TASK_NOT_FOUND", "Task not found");
  await audit(req.db, req.actor, "task.updated", "task", id, t);
  if (t.status === "done") emitEvent(req.db, req.tenantId, "task.completed", { task_id: id, lead_id: r.rows[0].lead_id });
  res.json({ ok: true, data: serializeTask(r.rows[0]) });
}));

// ─── Messages ───────────────────────────────────────────────
router.post("/leads/:id/messages/draft", requireScope("messages:draft"), idempotent(), h(async (req, res) => {
  const lead = await requireLead(req);
  const data = await messageService.draft(req.db, lead.id, draftSchema.parse(req.body), req.actor);
  res.status(201).json({ ok: true, data });
}));

router.get("/messages", requireScope("leads:read"), h(async (req, res) => {
  const q = z.object({
    ...paging,
    lead_id: z.string().uuid().optional(),
    channel: z.enum(["whatsapp", "sms", "email"]).optional(),
    status: z.enum(MESSAGE_STATUSES).optional(),
    created_after: dateTime.optional(),
  }).parse(req.query);
  const w = where([
    ["lead_id = ?", q.lead_id],
    ["channel = ?", q.channel],
    ["status = ?", q.status],
    ["created_at > ?", q.created_after],
  ]);
  const out = await page(req, "outreach_messages", w, "created_at DESC, id", q);
  res.json({ ok: true, data: out.rows.map(serializeMessage), meta: out.meta });
}));

router.post("/messages/:id/approve", requireScope("messages:approve"), h(async (req, res) => {
  const id = uuid(req.params["id"], "Message");
  const body = z.object({ send_now: z.boolean().default(false), content_hash: z.string().optional() }).strict().parse(req.body ?? {});
  if (body.send_now) {
    if (!req.scopes.includes("messages:send_approved")) throw new ApiError(403, "MISSING_SCOPE", "API key lacks scope: messages:send_approved");
    if (!req.headers["idempotency-key"]) throw new ApiError(400, "IDEMPOTENCY_KEY_REQUIRED", "Idempotency-Key header is required with send_now");
  }
  let data = await messageService.approve(req.db, req.tenantId, id, req.actor, body.content_hash);
  // send() claims the message atomically, so a repeat of this request cannot send twice.
  if (body.send_now) data = await messageService.send(req.db, req.tenantId, id, req.actor);
  res.json({ ok: true, data });
}));

router.post("/messages/:id/send", requireScope("messages:send_approved"), idempotent(true), h(async (req, res) => {
  const id = uuid(req.params["id"], "Message");
  res.json({ ok: true, data: await messageService.send(req.db, req.tenantId, id, req.actor) });
}));

router.post("/messages/:id/cancel", requireScope("messages:draft"), h(async (req, res) => {
  const id = uuid(req.params["id"], "Message");
  res.json({ ok: true, data: await messageService.close(req.db, id, "cancelled", req.actor) });
}));

// ─── Errors ─────────────────────────────────────────────────
function issues(err: ZodError) {
  return err.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
}

router.use((_req, _res, next) => next(new ApiError(404, "NOT_FOUND", "No such endpoint")));

router.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  if (res.headersSent) return;
  if (err instanceof ZodError) {
    res.status(400).json({ ok: false, code: "VALIDATION_ERROR", message: "Request validation failed", errors: issues(err) });
    return;
  }
  if (err instanceof ApiError) {
    res.status(err.status).json({ ok: false, code: err.code, message: err.message, ...err.extra });
    return;
  }
  logger.error({ err, path: req.path, method: req.method }, "API v1 error");
  res.status(500).json({ ok: false, code: "INTERNAL_ERROR", message: "An unexpected error occurred" });
});

export default router;
