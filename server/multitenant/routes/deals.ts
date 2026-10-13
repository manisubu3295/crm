import { Router } from "express";
import { tenantFromHeader, authAndTenantGuard, requireRole } from "../auth/tenantGuard.js";
import type { TenantRequest } from "../types.js";
import { dealService, type CreateDealInput, type UpdateDealInput } from "../services/dealService.js";

const router = Router();
const guard = [tenantFromHeader as any, authAndTenantGuard as any];
const deleteGuard = [...guard, requireRole("admin", "manager") as any];

// ─── GET /api/deals/stats ──────────────────────────────────────
router.get("/stats", ...guard, async (req: TenantRequest, res) => {
  const stats = await dealService.stats(req.db, req.tenantId);
  res.json({ ok: true, data: stats });
});

// ─── GET /api/deals/by-lead/:leadId ────────────────────────────
router.get("/by-lead/:leadId", ...guard, async (req: TenantRequest, res) => {
  const deals = await dealService.listByLead(req.db, req.tenantId, req.params.leadId!);
  res.json({ ok: true, data: deals });
});

// ─── GET /api/deals ─────────────────────────────────────────────
router.get("/", ...guard, async (req: TenantRequest, res) => {
  const { stage, companyId, leadId, assignedTo, search, page, limit } = req.query as Record<string, string>;
  const result = await dealService.list(req.db, req.tenantId, {
    stage,
    companyId,
    leadId,
    assignedTo,
    search,
    page: page ? parseInt(page) : undefined,
    limit: limit ? parseInt(limit) : undefined,
  });
  res.json({ ok: true, data: result.data, meta: result.meta });
});

// ─── POST /api/deals ────────────────────────────────────────────
router.post("/", ...guard, async (req: TenantRequest, res) => {
  const user = (req as any).user as { id: string };
  try {
    const deal = await dealService.create(req.db, req.tenantId, req.body as CreateDealInput, user.id);
    res.status(201).json({ ok: true, data: deal });
  } catch (err: any) {
    res.status(400).json({ ok: false, message: err.message ?? "Failed to create deal" });
  }
});

// ─── GET /api/deals/:id ──────────────────────────────────────────
router.get("/:id", ...guard, async (req: TenantRequest, res) => {
  const deal = await dealService.get(req.db, req.tenantId, req.params.id!);
  if (!deal) { res.status(404).json({ ok: false, message: "Not found" }); return; }
  res.json({ ok: true, data: deal });
});

// ─── PATCH /api/deals/:id ─────────────────────────────────────────
router.patch("/:id", ...guard, async (req: TenantRequest, res) => {
  const deal = await dealService.update(req.db, req.tenantId, req.params.id!, req.body as UpdateDealInput);
  if (!deal) { res.status(404).json({ ok: false, message: "Not found" }); return; }
  res.json({ ok: true, data: deal });
});

// ─── DELETE /api/deals/:id ─────────────────────────────────────────
router.delete("/:id", ...deleteGuard, async (req: TenantRequest, res) => {
  const removed = await dealService.remove(req.db, req.tenantId, req.params.id!);
  if (!removed) { res.status(404).json({ ok: false, message: "Not found" }); return; }
  res.json({ ok: true });
});

export default router;
