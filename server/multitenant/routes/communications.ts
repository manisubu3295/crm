import { Router } from "express";
import { z } from "zod";
import { tenantFromHeader, authAndTenantGuard, requireRole } from "../auth/tenantGuard.js";
import { waTemplateService, TemplateError } from "../services/waTemplateService.js";
import { communicationService } from "../services/communicationService.js";
import { sendMessageSchema } from "../../../shared/types.js";
import type { TenantRequest } from "../types.js";

const router = Router();
const guard = [tenantFromHeader as any, authAndTenantGuard as any];
const adminGuard = [...guard, requireRole("admin") as any];

const submitSchema = z.object({
  name: z.string().regex(/^[a-z0-9_]{1,512}$/, "Meta name: small letters, numbers and _ only"),
  language: z.string().regex(/^[a-z]{2}(_[A-Z]{2})?$/, "Invalid language code"),
  category: z.enum(["MARKETING", "UTILITY"]),
  samples: z.array(z.string().max(200)).max(20),
});

// GET /api/comms/inbox  — WhatsApp inbox: leads with inbound messages, latest first
router.get("/inbox", ...guard, async (req: TenantRequest, res) => {
  const { page = "1", limit = "30", search } = req.query as { page?: string; limit?: string; search?: string };
  const pg = Math.max(1, parseInt(page));
  const lm = Math.min(100, Math.max(1, parseInt(limit)));
  const offset = (pg - 1) * lm;

  const searchCond = search ? `AND (l.full_name ILIKE $3 OR l.phone ILIKE $3)` : "";
  const params: unknown[] = [lm, offset, ...(search ? [`%${search}%`] : [])];

  const [rows, count] = await Promise.all([
    req.db.query(
      `SELECT
         l.id           AS lead_id,
         l.full_name    AS lead_name,
         l.phone        AS lead_phone,
         l.stage        AS lead_stage,
         latest.body    AS last_message,
         latest.direction,
         latest.sent_at AS last_at,
         COUNT(unread.id)::int AS unread_count
       FROM leads l
       JOIN LATERAL (
         SELECT body, direction, sent_at
         FROM communication_logs
         WHERE lead_id = l.id AND channel = 'whatsapp'
         ORDER BY created_at DESC LIMIT 1
       ) latest ON TRUE
       LEFT JOIN communication_logs unread
         ON unread.lead_id = l.id
        AND unread.channel = 'whatsapp'
        AND unread.direction = 'inbound'
        AND unread.read_at IS NULL
       WHERE EXISTS (
         SELECT 1 FROM communication_logs
         WHERE lead_id = l.id AND channel = 'whatsapp' AND direction = 'inbound'
       )
       ${searchCond}
       GROUP BY l.id, l.full_name, l.phone, l.stage, latest.body, latest.direction, latest.sent_at
       ORDER BY latest.sent_at DESC NULLS LAST
       LIMIT $1 OFFSET $2`,
      params
    ),
    req.db.query(
      `SELECT COUNT(DISTINCT l.id)
       FROM leads l
       WHERE EXISTS (
         SELECT 1 FROM communication_logs
         WHERE lead_id = l.id AND channel = 'whatsapp' AND direction = 'inbound'
       )
       ${search ? "AND (l.full_name ILIKE $1 OR l.phone ILIKE $1)" : ""}`,
      search ? [`%${search}%`] : []
    ),
  ]);

  res.json({ ok: true, data: rows.rows, meta: { total: parseInt(count.rows[0].count), page: pg, limit: lm } });
});

// POST /api/comms/inbox/:leadId/read  — mark all inbound WA messages as read
router.post("/inbox/:leadId/read", ...guard, async (req: TenantRequest, res) => {
  await req.db.query(
    `UPDATE communication_logs SET read_at = now()
     WHERE lead_id = $1 AND channel = 'whatsapp' AND direction = 'inbound' AND read_at IS NULL`,
    [req.params["leadId"]]
  );
  res.json({ ok: true });
});

// GET /api/comms/:leadId  — full communication timeline
router.get("/:leadId", ...guard, async (req: TenantRequest, res, next) => {
  const leadId = req.params["leadId"] ?? "";
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRe.test(leadId)) { next(); return; }
  const result = await req.db.query(
    `SELECT cl.*, mt.name AS template_name, u.full_name AS sent_by_name
     FROM communication_logs cl
     LEFT JOIN message_templates mt ON cl.template_id = mt.id
     LEFT JOIN users u ON cl.sent_by = u.id
     WHERE cl.lead_id = $1
     ORDER BY cl.created_at DESC
     LIMIT 100`,
    [leadId]
  );
  res.json({ ok: true, data: result.rows });
});

// POST /api/comms/send  — manual send (any channel)
router.post("/send", ...guard, async (req: TenantRequest, res) => {
  const parsed = sendMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, code: "VALIDATION_ERROR", message: parsed.error.message });
    return;
  }
  const result = await communicationService.send(req.db, req.tenantId, parsed.data, req.user!.sub);
  res.status(201).json({ ok: true, data: result });
});

// GET /api/comms/templates  — list templates
router.get("/templates", ...guard, async (req: TenantRequest, res) => {
  const { channel, approvalStatus, all } = req.query as { channel?: string; approvalStatus?: string; all?: string };
  const conds: string[] = [];
  const params: unknown[] = [];
  let p = 1;
  if (all !== "true") { conds.push("is_active = TRUE"); }
  if (channel)        { conds.push(`channel = $${p++}`); params.push(channel); }
  if (approvalStatus) { conds.push(`approval_status = $${p++}`); params.push(approvalStatus); }
  const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
  const result = await req.db.query(
    `SELECT * FROM message_templates ${where} ORDER BY name`,
    params
  );
  res.json({ ok: true, data: result.rows });
});

// POST /api/comms/templates
router.post("/templates", ...guard, async (req: TenantRequest, res) => {
  const { name, channel, triggerEvent, subject, body, variables, waTemplateName } = req.body as {
    name: string; channel: string; triggerEvent?: string; subject?: string;
    body: string; variables?: unknown; waTemplateName?: string;
  };
  const { header, footer } = req.body as { header?: string; footer?: string };

  if (!name || !channel || !body) {
    res.status(400).json({ ok: false, code: "VALIDATION_ERROR", message: "name, channel, body required" });
    return;
  }

  const result = await req.db.query(
    `INSERT INTO message_templates (name, channel, trigger_event, subject, body, variables, wa_template_name, meta_header, meta_footer)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [name, channel, triggerEvent ?? null, subject ?? null, body, variables ? JSON.stringify(variables) : null, waTemplateName ?? null, header || null, footer || null]
  );
  res.status(201).json({ ok: true, data: result.rows[0] });
});

// PATCH /api/comms/templates/:id
router.patch("/templates/:id", ...guard, async (req: TenantRequest, res) => {
  const {
    name, subject, body, isActive, waTemplateName,
    approvalStatus, metaTemplateId, metaTemplateName, rejectionReason,
  } = req.body as {
    name?: string; subject?: string; body?: string; isActive?: boolean; waTemplateName?: string;
    approvalStatus?: string; metaTemplateId?: string; metaTemplateName?: string; rejectionReason?: string;
  };
  const { header, footer } = req.body as { header?: string; footer?: string };
  const sets: string[] = [];
  const params: unknown[] = [req.params["id"]];
  let p = 2;
  if (name !== undefined)             { sets.push(`name = $${p++}`); params.push(name); }
  if (subject !== undefined)          { sets.push(`subject = $${p++}`); params.push(subject); }
  if (body !== undefined)             { sets.push(`body = $${p++}`); params.push(body); }
  if (header !== undefined)           { sets.push(`meta_header = $${p++}`); params.push(header || null); }
  if (footer !== undefined)           { sets.push(`meta_footer = $${p++}`); params.push(footer || null); }
  if (isActive !== undefined)         { sets.push(`is_active = $${p++}`); params.push(isActive); }
  if (waTemplateName !== undefined)   { sets.push(`wa_template_name = $${p++}`); params.push(waTemplateName); }
  if (approvalStatus !== undefined)   {
    sets.push(`approval_status = $${p++}`); params.push(approvalStatus);
    if (approvalStatus === "pending")  { sets.push(`submitted_at = now()`); }
    if (approvalStatus === "approved") { sets.push(`approved_at = now()`); }
  }
  if (metaTemplateId !== undefined)   { sets.push(`meta_template_id = $${p++}`); params.push(metaTemplateId); }
  if (metaTemplateName !== undefined) { sets.push(`meta_template_name = $${p++}`); params.push(metaTemplateName); }
  if (rejectionReason !== undefined)  { sets.push(`rejection_reason = $${p++}`); params.push(rejectionReason); }

  if (!sets.length) { res.status(400).json({ ok: false, message: "Nothing to update" }); return; }

  const row = await req.db.query(
    `UPDATE message_templates SET ${sets.join(", ")} WHERE id = $1 RETURNING *`,
    params
  );
  if (!row.rows.length) { res.status(404).json({ ok: false, message: "Not found" }); return; }
  res.json({ ok: true, data: row.rows[0] });
});

// POST /api/comms/templates/:id/submit  — create the template in Meta for review
router.post("/templates/:id/submit", ...adminGuard, async (req: TenantRequest, res) => {
  const input = submitSchema.safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ ok: false, message: input.error.issues[0]!.message });
    return;
  }
  try {
    res.json({ ok: true, data: await waTemplateService.submit(req.db, String(req.params["id"]), input.data) });
  } catch (err) {
    if (!(err instanceof TemplateError)) throw err;
    res.status(400).json({ ok: false, message: err.message });
  }
});

// POST /api/comms/templates/sync-meta  — pull templates and review results from Meta
router.post("/templates/sync-meta", ...adminGuard, async (req: TenantRequest, res) => {
  try {
    res.json({ ok: true, data: await waTemplateService.sync(req.db) });
  } catch (err) {
    if (!(err instanceof TemplateError)) throw err;
    res.status(400).json({ ok: false, message: err.message });
  }
});

// POST /api/comms/templates/sync-approval
// Called by Meta webhook or manually — updates approval_status from Meta
router.post("/templates/sync-approval", ...guard, async (req: TenantRequest, res) => {
  const updates = req.body as Array<{
    metaTemplateId: string;
    metaTemplateName: string;
    status: string;
    rejectionReason?: string;
  }>;

  if (!Array.isArray(updates)) {
    res.status(400).json({ ok: false, message: "Expected array of template updates" }); return;
  }

  const results = [];
  for (const u of updates) {
    const dbStatus = u.status === "APPROVED" ? "approved"
                   : u.status === "REJECTED" ? "rejected"
                   : u.status === "PENDING"  ? "pending"
                   : u.status === "PAUSED"   ? "paused"
                   : "draft";
    const row = await req.db.query(
      `UPDATE message_templates
         SET approval_status = $1,
             meta_template_id = $2,
             rejection_reason = $3,
             approved_at = CASE WHEN $1 = 'approved' THEN now() ELSE approved_at END
       WHERE meta_template_name = $4 OR wa_template_name = $4
       RETURNING id, name, approval_status`,
      [dbStatus, u.metaTemplateId, u.rejectionReason ?? null, u.metaTemplateName]
    );
    if (row.rows[0]) results.push(row.rows[0]);
  }

  res.json({ ok: true, updated: results.length, data: results });
});

export default router;
