import { Router } from "express";
import { getPool } from "../tenant/dbPool.js";
import { getRegistry } from "../tenant/registry.js";
import { ticketService } from "../services/ticketService.js";
import logger from "../logger.js";

const router = Router();

function tenantExists(tenantId: string): boolean {
  return !!getRegistry().tenants[tenantId];
}

// POST /api/public/tickets/:tenantId — customer submits a new ticket, no login
router.post("/:tenantId", async (req, res) => {
  const { tenantId } = req.params;
  if (!tenantExists(tenantId!)) { res.status(404).json({ ok: false, message: "Unknown workspace" }); return; }

  const { subject, description, requesterName, requesterPhone, requesterEmail } =
    req.body as Record<string, string>;
  if (!subject?.trim()) { res.status(400).json({ ok: false, message: "subject required" }); return; }
  if (!requesterPhone?.trim() && !requesterEmail?.trim()) {
    res.status(400).json({ ok: false, message: "A phone or email is required so we can reach you" });
    return;
  }

  try {
    const db = await getPool(tenantId!);
    const ticket = await ticketService.create(db, tenantId!, {
      subject: subject.trim(),
      description,
      channel: "portal",
      requesterName, requesterPhone, requesterEmail,
    });
    const token = await ticketService.createAccessToken(db, ticket.id);

    res.status(201).json({ ok: true, data: { ticketNo: ticket.ticket_no, token } });
  } catch (err) {
    logger.error({ err, tenantId }, "Failed to create public ticket");
    res.status(500).json({ ok: false, message: "Failed to submit ticket — please try again" });
  }
});

// GET /api/public/tickets/:tenantId/:ticketNo?token=... — view status + non-internal comments
router.get("/:tenantId/:ticketNo", async (req, res) => {
  const { tenantId, ticketNo } = req.params;
  const token = String(req.query["token"] ?? "");
  if (!tenantExists(tenantId!)) { res.status(404).json({ ok: false, message: "Unknown workspace" }); return; }
  if (!token) { res.status(401).json({ ok: false, message: "Access token required" }); return; }

  const db = await getPool(tenantId!);
  const ticket = await ticketService.getByTicketNo(db, ticketNo!);
  if (!ticket) { res.status(404).json({ ok: false, message: "Ticket not found" }); return; }

  const valid = await ticketService.verifyAccessToken(db, ticket.id, token);
  if (!valid) { res.status(403).json({ ok: false, message: "Invalid access token" }); return; }

  const view = await ticketService.getPublicView(db, ticketNo!);
  res.json({ ok: true, data: view });
});

// POST /api/public/tickets/:tenantId/:ticketNo/comments — customer adds a reply
router.post("/:tenantId/:ticketNo/comments", async (req, res) => {
  const { tenantId, ticketNo } = req.params;
  const { token, body } = req.body as { token?: string; body?: string };
  if (!tenantExists(tenantId!)) { res.status(404).json({ ok: false, message: "Unknown workspace" }); return; }
  if (!token) { res.status(401).json({ ok: false, message: "Access token required" }); return; }
  if (!body?.trim()) { res.status(400).json({ ok: false, message: "body required" }); return; }

  const db = await getPool(tenantId!);
  const ticket = await ticketService.getByTicketNo(db, ticketNo!);
  if (!ticket) { res.status(404).json({ ok: false, message: "Ticket not found" }); return; }

  const valid = await ticketService.verifyAccessToken(db, ticket.id, token);
  if (!valid) { res.status(403).json({ ok: false, message: "Invalid access token" }); return; }

  // A customer replying to a resolved/closed ticket re-opens it — don't leave the
  // customer's message stuck in a state staff won't be watching.
  if (ticket.status === "resolved" || ticket.status === "closed") {
    await ticketService.updateStatus(db, ticket.id, "open");
  }

  const comment = await ticketService.addComment(db, tenantId!, ticket.id, {
    authorType: "customer",
    authorName: ticket.requester_name ?? "Customer",
    body: body.trim(),
    isInternal: false,
  });
  res.status(201).json({ ok: true, data: comment });
});

export default router;
