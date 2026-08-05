import { Router } from "express";
import { apiKeyFromHeader } from "../auth/apiKeyGuard.js";
import { leadService } from "../services/leadService.js";
import { leadQuerySchema } from "../../../shared/types.js";
import type { TenantRequest } from "../types.js";

const router = Router();

// GET /api/v1/leads  (headers: X-Tenant, X-Api-Key)
router.get("/leads", apiKeyFromHeader as any, async (req: TenantRequest, res) => {
  const query = leadQuerySchema.safeParse(req.query);
  if (!query.success) { res.status(400).json({ ok: false, message: "Invalid query params" }); return; }
  const result = await leadService.list(req.db, req.tenantId, query.data);
  res.json({ ok: true, data: result.data, meta: result.meta });
});

// GET /api/v1/leads/:id
router.get("/leads/:id", apiKeyFromHeader as any, async (req: TenantRequest, res) => {
  const lead = await leadService.getById(req.db, req.params["id"]!);
  if (!lead) { res.status(404).json({ ok: false, message: "Lead not found" }); return; }
  res.json({ ok: true, data: lead });
});

// POST /api/v1/leads — same shape as the inbound webhook, available under the read-API too
router.post("/leads", apiKeyFromHeader as any, async (req: TenantRequest, res) => {
  const body = req.body as {
    fullName?: string; phone?: string; email?: string; city?: string;
    source?: string; customFields?: Record<string, unknown>;
  };
  if (!body.phone) { res.status(400).json({ ok: false, message: "phone required" }); return; }

  const result = await leadService.create(req.db, req.tenantId, {
    fullName: body.fullName ?? "API Lead",
    phone: body.phone,
    email: body.email,
    city: body.city,
    source: (body.source as any) ?? "manual",
    customFields: body.customFields ?? {},
  } as any);

  res.status(201).json({ ok: true, data: { leadId: result.lead.id, leadNo: result.lead.lead_no } });
});

export default router;
