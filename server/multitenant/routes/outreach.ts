/** CRM-side (logged-in staff) view of outreach: approvals, settings, audit, lead panel. */
import { Router, type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { tenantFromHeader, authAndTenantGuard, requireRole } from "../auth/tenantGuard.js";
import { API_SCOPES, DEFAULT_SCOPES } from "../services/apiKeyService.js";
import { audit, userActor } from "../services/outreach/audit.js";
import { enableOutreach, getSettings } from "../services/outreach/stages.js";
import { draftSchema, editSchema, messageService, providerStatus, serializeMessage } from "../services/outreach/messageService.js";
import { leadApiService, serializeLead } from "../services/outreach/leadApiService.js";
import { ApiError } from "../services/outreach/util.js";
import { todaySummary } from "../services/outreach/report.js";
import { enroll } from "../services/outreach/sequences.js";
import type { TenantRequest } from "../types.js";

const router = Router();
const guard = [tenantFromHeader as any, authAndTenantGuard as any];
const approverGuard = [...guard, requireRole("admin", "manager", "counsellor") as any];
const adminGuard = [...guard, requireRole("admin") as any];

const actorOf = (req: TenantRequest) => userActor(req.db, req.user!.sub);

/** Turns ApiError / ZodError into the CRM's usual { ok, code, message } shape. */
const h = (fn: (req: TenantRequest, res: Response) => Promise<void>) =>
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await fn(req as unknown as TenantRequest, res);
    } catch (err) {
      if (err instanceof ApiError) { res.status(err.status).json({ ok: false, code: err.code, message: err.message }); return; }
      if (err instanceof z.ZodError) {
        res.status(400).json({ ok: false, code: "VALIDATION_ERROR", message: err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
        return;
      }
      next(err);
    }
  };

router.get("/settings", ...approverGuard, h(async (req, res) => {
  res.json({
    ok: true,
    data: { ...(await getSettings(req.db)), providers: await providerStatus(req.db), scopes: API_SCOPES, default_scopes: DEFAULT_SCOPES },
  });
}));

router.put("/settings", ...adminGuard, h(async (req, res) => {
  const s = z.object({
    sending_enabled: z.boolean().optional(),
    test_mode: z.boolean().optional(),
    auto_approve: z.boolean().optional(),
  }).strict().parse(req.body);
  await enableOutreach(req.db);
  await req.db.query(
    `UPDATE outreach_settings SET sending_enabled = coalesce($1, sending_enabled), test_mode = coalesce($2, test_mode),
       auto_approve = coalesce($3, auto_approve), updated_at = now() WHERE id = 1`,
    [s.sending_enabled ?? null, s.test_mode ?? null, s.auto_approve ?? null]
  );
  await audit(req.db, await actorOf(req), "settings.updated", "settings", null, s);
  res.json({ ok: true, data: await getSettings(req.db) });
}));

router.get("/messages/assignees", ...approverGuard, h(async (req, res) => {
  const r = await req.db.query(
    "SELECT id, full_name FROM users WHERE role='counsellor' AND is_active=TRUE ORDER BY full_name"
  );
  res.json({ ok: true, data: r.rows });
}));

router.get("/messages", ...approverGuard, h(async (req, res) => {
  const query = z.object({
    status: z.string().default("pending_approval"),
    channel: z.enum(["whatsapp", "sms", "email"]).optional(),
    assignedTo: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(100),
    offset: z.coerce.number().int().min(0).default(0),
  }).parse(req.query);
  const { status, channel, assignedTo, limit, offset } = query;
  const params = [status, channel ?? null, assignedTo ?? null];
  const r = await req.db.query(
    `SELECT m.*, l.full_name AS lead_name, l.company_name, l.phone, l.whatsapp_number, l.email, l.is_test,
            l.assigned_to, assignee.full_name AS assigned_sales_name
     FROM outreach_messages m JOIN leads l ON l.id = m.lead_id
     LEFT JOIN users assignee ON assignee.id = l.assigned_to
     WHERE ($1 = 'all'
            OR ($1 = 'scheduled' AND m.scheduled_for IS NOT NULL AND m.status IN ('pending_approval','approved'))
            OR ($1 = 'sent' AND m.status IN ('sent','delivered','read','replied'))
            OR m.status = $1)
       AND ($2::text IS NULL OR m.channel = $2)
       AND ($3::text IS NULL OR ($3 = 'unassigned' AND l.assigned_to IS NULL) OR l.assigned_to::text = $3)
     ORDER BY CASE WHEN $1 = 'scheduled' THEN m.scheduled_for END ASC NULLS LAST, m.created_at DESC
     LIMIT $4 OFFSET $5`,
    [...params, limit, offset]
  );
  const total = await req.db.query(
    `SELECT COUNT(*)::int AS total FROM outreach_messages m
     JOIN leads l ON l.id = m.lead_id
     WHERE ($1 = 'all'
            OR ($1 = 'scheduled' AND m.scheduled_for IS NOT NULL AND m.status IN ('pending_approval','approved'))
            OR ($1 = 'sent' AND m.status IN ('sent','delivered','read','replied'))
            OR m.status = $1)
       AND ($2::text IS NULL OR m.channel = $2)
       AND ($3::text IS NULL OR ($3 = 'unassigned' AND l.assigned_to IS NULL) OR l.assigned_to::text = $3)`,
    params
  );
  res.json({
    ok: true,
    data: r.rows.map((m) => ({
      ...serializeMessage(m),
      lead_name: m.lead_name,
      company_name: m.company_name,
      destination: m.channel === "email" ? m.email : m.whatsapp_number || m.phone,
      is_test: m.is_test,
      assigned_to: m.assigned_to,
      assigned_sales_name: m.assigned_sales_name,
    })),
    meta: { total: total.rows[0].total, limit, offset },
  });
}));

router.patch("/messages/:id", ...approverGuard, h(async (req, res) => {
  res.json({ ok: true, data: await messageService.edit(req.db, req.params["id"]!, editSchema.parse(req.body), await actorOf(req)) });
}));

router.post("/messages/:id/approve", ...approverGuard, h(async (req, res) => {
  const { content_hash, send_now } = z.object({ content_hash: z.string(), send_now: z.boolean().default(false) }).parse(req.body);
  let data = await messageService.approve(req.db, req.tenantId, req.params["id"]!, await actorOf(req), content_hash);
  if (send_now) data = await messageService.send(req.db, req.tenantId, req.params["id"]!, await actorOf(req));
  res.json({ ok: true, data });
}));

router.post("/messages/:id/send", ...approverGuard, h(async (req, res) => {
  res.json({ ok: true, data: await messageService.send(req.db, req.tenantId, req.params["id"]!, await actorOf(req)) });
}));

router.post("/messages/:id/reject", ...approverGuard, h(async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(1).max(1000) }).strict().parse(req.body);
  res.json({ ok: true, data: await messageService.close(req.db, req.params["id"]!, "rejected", await actorOf(req), reason) });
}));

router.get("/messages/report", ...approverGuard, h(async (req, res) => {
  const r = await req.db.query(
    `SELECT
       count(*) FILTER (WHERE sent_at IS NOT NULL AND (sent_at AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date AND NOT simulated)::int AS sent_today,
       count(*) FILTER (WHERE delivered_at IS NOT NULL AND (delivered_at AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date)::int AS delivered_today,
       count(*) FILTER (WHERE read_at IS NOT NULL AND (read_at AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date)::int AS read_today,
       count(*) FILTER (WHERE status='failed' AND (updated_at AT TIME ZONE 'Asia/Kolkata')::date = (now() AT TIME ZONE 'Asia/Kolkata')::date)::int AS failed_today
     FROM outreach_messages WHERE channel='whatsapp'`
  );
  res.json({ ok: true, data: r.rows[0] });
}));

router.get("/audit", ...adminGuard, h(async (req, res) => {
  const r = await req.db.query("SELECT * FROM audit_logs ORDER BY at DESC LIMIT 200");
  res.json({ ok: true, data: r.rows });
}));

router.post("/test-lead", ...adminGuard, h(async (req, res) => {
  await enableOutreach(req.db);
  try {
    const lead = await leadApiService.create(req.db, req.tenantId, {
      company_name: "Test Pharmacy (sandbox)", contact_name: "Test Contact",
      phone: "+919000000000", whatsapp_number: "+919000000000", product_interest: "Medora+",
      city: "Chennai", is_test: true, tags: ["test"],
    }, await actorOf(req));
    res.status(201).json({ ok: true, data: { lead_id: lead.id, existing: false } });
  } catch (err) {
    if (err instanceof ApiError && err.code === "DUPLICATE_LEAD") {
      res.json({ ok: true, data: { lead_id: err.extra!["existing_lead_id"], existing: true } });
      return;
    }
    throw err;
  }
}));

router.get("/leads/:id", ...guard, h(async (req, res) => {
  const id = z.string().uuid().parse(req.params["id"]);
  const lead = (await req.db.query("SELECT * FROM leads WHERE id = $1", [id])).rows[0];
  if (!lead) throw new ApiError(404, "LEAD_NOT_FOUND", "Lead not found");
  const [messages, activities] = await Promise.all([
    req.db.query("SELECT * FROM outreach_messages WHERE lead_id=$1 ORDER BY created_at DESC LIMIT 20", [id]),
    req.db.query("SELECT * FROM lead_activities WHERE lead_id=$1 ORDER BY occurred_at DESC LIMIT 20", [id]),
  ]);
  res.json({
    ok: true,
    data: { lead: { ...serializeLead(lead), consent_status: lead.consent_status, consent_source: lead.consent_source }, messages: messages.rows.map(serializeMessage), activities: activities.rows },
  });
}));

router.post("/leads/:id/messages", ...guard, h(async (req, res) => {
  const id = z.string().uuid().parse(req.params["id"]);
  res.status(201).json({ ok: true, data: await messageService.draft(req.db, id, draftSchema.parse(req.body), await actorOf(req)) });
}));

router.get("/report", ...approverGuard, h(async (req, res) => {
  const history = await req.db.query("SELECT report_date::text AS date, data FROM daily_reports ORDER BY report_date DESC LIMIT 14");
  res.json({ ok: true, data: { today: await todaySummary(req.db), history: history.rows } });
}));

router.get("/sequences", ...approverGuard, h(async (req, res) => {
  const [sequences, templates] = await Promise.all([
    req.db.query(
      `SELECT s.*,
         (SELECT coalesce(json_agg(json_build_object('delay_days', st.delay_days, 'template', t.meta_template_name) ORDER BY st.step_no), '[]')
            FROM sequence_steps st JOIN message_templates t ON t.id = st.template_id WHERE st.sequence_id = s.id) AS steps,
         (SELECT count(*)::int FROM sequence_enrollments e WHERE e.sequence_id = s.id AND e.status='active') AS active,
         (SELECT count(*)::int FROM sequence_enrollments e WHERE e.sequence_id = s.id AND e.status='completed') AS completed,
         (SELECT count(*)::int FROM sequence_enrollments e WHERE e.sequence_id = s.id AND e.stop_reason='Customer replied') AS replied
       FROM sequences s ORDER BY s.created_at DESC`
    ),
    req.db.query(
      `SELECT id, name, meta_template_name FROM message_templates
       WHERE channel='whatsapp' AND is_active AND approval_status='approved' AND meta_template_id IS NOT NULL ORDER BY name`
    ),
  ]);
  res.json({ ok: true, data: { sequences: sequences.rows, templates: templates.rows } });
}));

router.post("/sequences", ...adminGuard, h(async (req, res) => {
  const s = z.object({
    name: z.string().trim().min(1).max(200),
    steps: z.array(z.object({ template_id: z.string().uuid(), delay_days: z.number().int().min(0).max(90) })).min(1).max(10),
  }).strict().parse(req.body);
  const id = (await req.db.query("INSERT INTO sequences (name) VALUES ($1) RETURNING id", [s.name])).rows[0].id;
  for (const [i, step] of s.steps.entries()) {
    await req.db.query("INSERT INTO sequence_steps (sequence_id, step_no, delay_days, template_id) VALUES ($1,$2,$3,$4)",
      [id, i + 1, step.delay_days, step.template_id]);
  }
  await audit(req.db, await actorOf(req), "sequence.created", "sequence", id, { name: s.name });
  res.status(201).json({ ok: true, data: { id } });
}));

router.patch("/sequences/:id", ...adminGuard, h(async (req, res) => {
  const { is_active } = z.object({ is_active: z.boolean() }).strict().parse(req.body);
  await req.db.query("UPDATE sequences SET is_active=$2 WHERE id=$1", [z.string().uuid().parse(req.params["id"]), is_active]);
  res.json({ ok: true });
}));

router.post("/sequences/:id/enroll", ...adminGuard, h(async (req, res) => {
  const filter = z.object({
    stage: z.string().max(100).optional(), product: z.string().max(200).optional(),
    leadIds: z.array(z.string().uuid()).max(500).optional(),
  }).strict().parse(req.body);
  const id = z.string().uuid().parse(req.params["id"]);
  const enrolled = await enroll(req.db, id, filter);
  await audit(req.db, await actorOf(req), "sequence.enrolled", "sequence", id, { enrolled, ...filter });
  res.json({ ok: true, data: { enrolled } });
}));

// A person records that a lead agreed to be messaged, and how.
router.post("/leads/:id/opt-in", ...approverGuard, h(async (req, res) => {
  const id = z.string().uuid().parse(req.params["id"]);
  const { source } = z.object({ source: z.string().trim().min(3).max(100) }).strict().parse(req.body);
  const r = await req.db.query(
    `UPDATE leads SET consent_status='opted_in', consent_source=$2, consent_at=now()
     WHERE id=$1 AND NOT opt_out AND NOT do_not_contact RETURNING id`,
    [id, source]
  );
  if (!r.rows[0]) throw new ApiError(409, "LEAD_SUPPRESSED", "This lead has opted out or is marked do-not-contact");
  await audit(req.db, await actorOf(req), "lead.opted_in", "lead", id, { source });
  res.json({ ok: true });
}));

// Only a person can lift do-not-contact / opt-out.
router.patch("/leads/:id/consent", ...approverGuard, h(async (req, res) => {
  const body = z.object({ do_not_contact: z.boolean() }).strict().parse(req.body);
  const data = await leadApiService.update(
    req.db, req.tenantId, z.string().uuid().parse(req.params["id"]),
    body.do_not_contact ? { do_not_contact: true } : { do_not_contact: false, opt_out: false },
    await actorOf(req)
  );
  res.json({ ok: true, data });
}));

export default router;
