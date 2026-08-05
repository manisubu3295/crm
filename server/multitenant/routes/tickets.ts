import { Router } from "express";
import { tenantFromHeader, authAndTenantGuard } from "../auth/tenantGuard.js";
import { ticketService } from "../services/ticketService.js";
import type { TenantRequest } from "../types.js";

const router = Router();
const guard = [tenantFromHeader as any, authAndTenantGuard as any];

const STATUSES = new Set(["open", "pending", "resolved", "closed"]);
const PRIORITIES = new Set(["low", "medium", "high", "urgent"]);

router.get("/", ...guard, async (req: TenantRequest, res) => {
  const { status, priority, assignedTo, search, page, limit } = req.query as Record<string, string>;
  const result = await ticketService.list(req.db, {
    status, priority, assignedTo, search,
    page: page ? parseInt(page) : undefined,
    limit: limit ? parseInt(limit) : undefined,
  });
  res.json({ ok: true, data: result.data, meta: result.meta });
});

router.get("/:id", ...guard, async (req: TenantRequest, res) => {
  const ticket = await ticketService.getById(req.db, req.params["id"]!);
  if (!ticket) { res.status(404).json({ ok: false, message: "Ticket not found" }); return; }
  res.json({ ok: true, data: ticket });
});

router.post("/", ...guard, async (req: TenantRequest, res) => {
  const { subject, description, priority, leadId, requesterName, requesterPhone, requesterEmail } =
    req.body as Record<string, string>;
  if (!subject?.trim()) { res.status(400).json({ ok: false, message: "subject required" }); return; }
  if (priority && !PRIORITIES.has(priority)) { res.status(400).json({ ok: false, message: "Invalid priority" }); return; }

  const ticket = await ticketService.create(req.db, req.tenantId, {
    subject: subject.trim(),
    description,
    priority,
    channel: "manual",
    leadId: leadId || null,
    requesterName, requesterPhone, requesterEmail,
    createdBy: req.user!.sub,
  });
  res.status(201).json({ ok: true, data: ticket });
});

router.patch("/:id", ...guard, async (req: TenantRequest, res) => {
  const { subject, priority, assignedTo, status } = req.body as Record<string, string>;
  if (priority && !PRIORITIES.has(priority)) { res.status(400).json({ ok: false, message: "Invalid priority" }); return; }
  if (status && !STATUSES.has(status)) { res.status(400).json({ ok: false, message: "Invalid status" }); return; }

  let ticket = await ticketService.update(req.db, req.params["id"]!, {
    subject, priority, assignedTo: assignedTo === "" ? null : assignedTo,
  });
  if (status) ticket = await ticketService.updateStatus(req.db, req.params["id"]!, status as any);
  if (!ticket) { res.status(404).json({ ok: false, message: "Ticket not found" }); return; }
  res.json({ ok: true, data: ticket });
});

router.post("/:id/comments", ...guard, async (req: TenantRequest, res) => {
  const { body, isInternal } = req.body as { body?: string; isInternal?: boolean };
  if (!body?.trim()) { res.status(400).json({ ok: false, message: "body required" }); return; }

  const userRow = await req.db.query("SELECT full_name FROM users WHERE id = $1", [req.user!.sub]);
  const comment = await ticketService.addComment(req.db, req.tenantId, req.params["id"]!, {
    authorType: "staff",
    authorId: req.user!.sub,
    authorName: userRow.rows[0]?.full_name ?? "Staff",
    body: body.trim(),
    isInternal: !!isInternal,
  });
  res.status(201).json({ ok: true, data: comment });
});

export default router;
