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
import type { TenantRequest } from "../types.js";

const router = Router();
const guard = [tenantFromHeader as any, authAndTenantGuard as any];
const approverGuard = [...guard, requireRole("admin", "manager") as any];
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
    daily_message_limit: z.number().int().min(0).max(100000).optional(),
  }).strict().parse(req.body);
  await enableOutreach(req.db);
  await req.db.query(
    `UPDATE outreach_settings SET sending_enabled = coalesce($1, sending_enabled), test_mode = coalesce($2, test_mode),
       daily_message_limit = coalesce($3, daily_message_limit), updated_at = now() WHERE id = 1`,
    [s.sending_enabled ?? null, s.test_mode ?? null, s.daily_message_limit ?? null]
  );
  await audit(req.db, await actorOf(req), "settings.updated", "settings", null, s);
  res.json({ ok: true, data: await getSettings(req.db) });
}));

router.get("/messages", ...approverGuard, h(async (req, res) => {
  const status = z.string().default("pending_approval").parse(req.query["status"]);
  const r = await req.db.query(
    `SELECT m.*, l.full_name AS lead_name, l.company_name, l.phone, l.whatsapp_number, l.email, l.is_test
     FROM outreach_messages m JOIN leads l ON l.id = m.lead_id
     WHERE $1 = 'all' OR m.status = $1 ORDER BY m.created_at DESC LIMIT 100`,
    [status]
  );
  res.json({
    ok: true,
    data: r.rows.map((m) => ({
      ...serializeMessage(m),
      lead_name: m.lead_name,
      company_name: m.company_name,
      destination: m.channel === "email" ? m.email : m.whatsapp_number || m.phone,
      is_test: m.is_test,
    })),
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
  res.json({ ok: true, data: await messageService.close(req.db, req.params["id"]!, "rejected", await actorOf(req)) });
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
    data: { lead: serializeLead(lead), messages: messages.rows.map(serializeMessage), activities: activities.rows },
  });
}));

router.post("/leads/:id/messages", ...guard, h(async (req, res) => {
  const id = z.string().uuid().parse(req.params["id"]);
  res.status(201).json({ ok: true, data: await messageService.draft(req.db, id, draftSchema.parse(req.body), await actorOf(req)) });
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
