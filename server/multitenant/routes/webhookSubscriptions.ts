import { Router } from "express";
import crypto from "crypto";
import { tenantFromHeader, authAndTenantGuard, requireRole } from "../auth/tenantGuard.js";
import { webhookQueue } from "../queues/webhookQueue.js";
import { OUTREACH_EVENTS } from "../services/outreach/events.js";
import type { TenantRequest } from "../types.js";

const router = Router();
const guard = [tenantFromHeader as any, authAndTenantGuard as any];
const adminGuard = [...guard, requireRole("admin") as any];

// Every event a subscription can pick from — matches shared/types.ts TriggerEvent plus
// the synthetic ones this webhook system itself emits.
export const WEBHOOK_EVENT_TYPES: string[] = [
  ...OUTREACH_EVENTS,
  "lead_created", "lead_stage_changed", "lead_assigned", "lead_source_changed",
  "no_response_24h", "no_response_48h", "demo_scheduled", "demo_completed",
  "payment_link_sent", "payment_pending_24h", "payment_received",
  "task_overdue", "sla_breach", "lead_re_entered_pipeline",
  "enrollment_completed", "batch_assigned", "nps_submitted",
  "automation_rule_webhook",
];

function generateSecret(): string {
  return crypto.randomBytes(32).toString("hex");
}

router.get("/", ...guard, async (req: TenantRequest, res) => {
  const result = await req.db.query(
    `SELECT ws.*, u.full_name AS created_by_name,
            (SELECT COUNT(*) FROM webhook_deliveries d WHERE d.subscription_id = ws.id) AS delivery_count,
            (SELECT COUNT(*) FROM webhook_deliveries d WHERE d.subscription_id = ws.id AND d.status='failed') AS failed_count
     FROM webhook_subscriptions ws LEFT JOIN users u ON ws.created_by = u.id
     ORDER BY ws.created_at DESC`
  );
  // The signing secret is shown only when created or regenerated.
  res.json({ ok: true, data: result.rows.map(({ secret: _secret, ...row }) => row) });
});

router.post("/", ...adminGuard, async (req: TenantRequest, res) => {
  const { name, targetUrl, eventTypes, secret: providedSecret } = req.body as { name?: string; targetUrl?: string; eventTypes?: string[]; secret?: string };
  if (!name?.trim() || !targetUrl?.trim() || !eventTypes?.length) {
    res.status(400).json({ ok: false, message: "name, targetUrl, eventTypes required" });
    return;
  }
  try { new URL(targetUrl); } catch {
    res.status(400).json({ ok: false, message: "targetUrl must be a valid URL" });
    return;
  }
  const invalid = eventTypes.filter((e) => !WEBHOOK_EVENT_TYPES.includes(e));
  if (invalid.length) {
    res.status(400).json({ ok: false, message: `Unknown event type(s): ${invalid.join(", ")}` });
    return;
  }
  if (providedSecret !== undefined && (typeof providedSecret !== "string" || providedSecret.trim().length < 16 || providedSecret.trim().length > 64)) {
    res.status(400).json({ ok: false, message: "secret must be 16 to 64 characters" });
    return;
  }

  const secret = providedSecret?.trim() || generateSecret();
  const result = await req.db.query(
    `INSERT INTO webhook_subscriptions (name, target_url, event_types, secret, created_by)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [name.trim(), targetUrl.trim(), eventTypes, secret, req.user!.sub]
  );
  res.status(201).json({ ok: true, data: result.rows[0] });
});

router.patch("/:id", ...adminGuard, async (req: TenantRequest, res) => {
  const { name, targetUrl, eventTypes, isActive } = req.body as {
    name?: string; targetUrl?: string; eventTypes?: string[]; isActive?: boolean;
  };
  const sets: string[] = [];
  const params: unknown[] = [req.params["id"]];
  let p = 2;
  if (name !== undefined)       { sets.push(`name = $${p++}`);        params.push(name); }
  if (targetUrl !== undefined)  { sets.push(`target_url = $${p++}`);  params.push(targetUrl); }
  if (eventTypes !== undefined) { sets.push(`event_types = $${p++}`); params.push(eventTypes); }
  if (isActive !== undefined)   { sets.push(`is_active = $${p++}`);   params.push(isActive); }
  if (!sets.length) { res.json({ ok: true }); return; }
  const result = await req.db.query(
    `UPDATE webhook_subscriptions SET ${sets.join(", ")} WHERE id = $1 RETURNING *`,
    params
  );
  const { secret: _secret, ...row } = result.rows[0] ?? {};
  res.json({ ok: true, data: row });
});

router.post("/:id/regenerate-secret", ...adminGuard, async (req: TenantRequest, res) => {
  const secret = generateSecret();
  const result = await req.db.query(
    "UPDATE webhook_subscriptions SET secret = $2 WHERE id = $1 RETURNING id, secret",
    [req.params["id"], secret]
  );
  if (!result.rows[0]) { res.status(404).json({ ok: false, message: "Not found" }); return; }
  res.json({ ok: true, data: result.rows[0] });
});

router.delete("/:id", ...adminGuard, async (req: TenantRequest, res) => {
  await req.db.query("DELETE FROM webhook_subscriptions WHERE id = $1", [req.params["id"]]);
  res.json({ ok: true, deleted: true });
});

// GET /api/admin/webhooks/:id/deliveries — delivery history, most recent first
router.get("/:id/deliveries", ...guard, async (req: TenantRequest, res) => {
  const limit = Math.min(parseInt(String(req.query["limit"] ?? "50")), 200);
  const result = await req.db.query(
    `SELECT id, event_type, status, response_status, response_body, attempt, created_at, delivered_at
     FROM webhook_deliveries WHERE subscription_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [req.params["id"], limit]
  );
  res.json({ ok: true, data: result.rows });
});

// POST /api/admin/webhooks/:id/test — sends a synthetic event through the real signed-delivery path
router.post("/:id/test", ...adminGuard, async (req: TenantRequest, res) => {
  const sub = await req.db.query("SELECT * FROM webhook_subscriptions WHERE id = $1", [req.params["id"]]);
  if (!sub.rows[0]) { res.status(404).json({ ok: false, message: "Not found" }); return; }

  const eventType = sub.rows[0].event_types.includes("whatsapp.reply.received")
    ? "whatsapp.reply.received"
    : sub.rows[0].event_types[0] ?? "lead_created";
  const occurredAt = new Date().toISOString();
  const eventId = crypto.randomUUID();
  const lead = (await req.db.query(
    "SELECT id, company_name, product_interest, stage, city FROM leads ORDER BY updated_at DESC LIMIT 1"
  )).rows[0];
  const payload = eventType === "whatsapp.reply.received"
    ? {
        event: eventType,
        event_id: eventId,
        occurred_at: occurredAt,
        test: true,
        lead: {
          id: lead?.id ?? "00000000-0000-4000-8000-000000000000",
          company_name: lead?.company_name ?? "Webhook test",
          product_interest: lead?.product_interest ?? null,
          stage: lead?.stage ?? "replied",
          city: lead?.city ?? null,
        },
        message: { id: `test-${eventId}`, channel: "whatsapp", body: "This is a test WhatsApp reply from Aadhirai CRM.", received_at: occurredAt },
      }
    : { test: true, event_id: eventId, event: eventType, message: "This is a test delivery from your CRM", triggeredAt: occurredAt };

  const delivery = await req.db.query(
    `INSERT INTO webhook_deliveries (subscription_id, target_url, event_type, payload, status)
     VALUES ($1,$2,$3,$4,'pending') RETURNING id`,
    [sub.rows[0].id, sub.rows[0].target_url, eventType, JSON.stringify(payload)]
  );
  await webhookQueue.add("deliver", {
    tenantId: req.tenantId,
    deliveryId: delivery.rows[0].id,
    targetUrl: sub.rows[0].target_url,
    secret: sub.rows[0].secret,
    eventType,
    payload,
  }, eventType === "whatsapp.reply.received"
    ? { attempts: 5, backoff: { type: "whatsapp-reply" } }
    : undefined);

  res.json({ ok: true, data: { deliveryId: delivery.rows[0].id } });
});

export default router;
