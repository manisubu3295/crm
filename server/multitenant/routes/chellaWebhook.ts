import crypto from "crypto";
import { Router } from "express";
import { getPool } from "../tenant/dbPool.js";
import { TENANT_ID } from "../tenant/registry.js";
import { env } from "../env.js";

const router = Router();

/** Receive a signed WhatsApp reply event from this CRM's outbound webhook. */
router.post("/", async (req, res) => {
  const secret = env.CHELLA_WEBHOOK_SECRET;
  if (!secret) {
    res.status(503).json({ ok: false, code: "WEBHOOK_NOT_CONFIGURED", message: "Webhook receiver is not configured" });
    return;
  }

  const rawBody = (req as typeof req & { rawBody?: Buffer }).rawBody;
  if (!rawBody?.length || !Buffer.isBuffer(rawBody)) {
    res.status(400).json({ ok: false, code: "INVALID_BODY", message: "A JSON request body is required" });
    return;
  }

  const signature = req.get("X-Aadhirai-Signature") ?? "";
  const match = /^sha256=([a-f0-9]{64})$/i.exec(signature);
  if (!match) {
    res.status(401).json({ ok: false, code: "INVALID_SIGNATURE", message: "Webhook signature is missing or invalid" });
    return;
  }
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest();
  const received = Buffer.from(match[1], "hex");
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) {
    res.status(401).json({ ok: false, code: "INVALID_SIGNATURE", message: "Webhook signature is missing or invalid" });
    return;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody.toString("utf8"));
  } catch {
    res.status(400).json({ ok: false, code: "INVALID_JSON", message: "Request body must be valid JSON" });
    return;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    res.status(400).json({ ok: false, code: "INVALID_EVENT", message: "Request body must be a JSON object" });
    return;
  }
  const payload = parsed as Record<string, unknown>;

  const eventType = payload.event ?? payload.event_type;
  const eventId = payload.event_id;
  if (eventType !== "whatsapp.reply.received" || typeof eventId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(eventId)) {
    res.status(400).json({ ok: false, code: "INVALID_EVENT", message: "Expected a WhatsApp reply event with a UUID event_id" });
    return;
  }
  if (req.get("X-Aadhirai-Event") !== eventType || req.get("X-Aadhirai-Event-Id") !== eventId) {
    res.status(400).json({ ok: false, code: "INVALID_EVENT_HEADERS", message: "Webhook event headers do not match the JSON body" });
    return;
  }

  const db = await getPool(TENANT_ID);
  const inserted = await db.query(
    `INSERT INTO chella_webhook_events (event_id, event_type, payload)
     VALUES ($1,$2,$3::jsonb)
     ON CONFLICT (event_id) DO NOTHING
     RETURNING event_id`,
    [eventId, eventType, JSON.stringify(payload)]
  );

  // Return success for duplicates too; the sender uses the stable event_id to
  // retry safely if the original 200 response was lost in transit.
  res.status(200).json({ ok: true, event_id: eventId, duplicate: inserted.rowCount === 0 });
});

export default router;
