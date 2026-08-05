import { Router } from "express";
import { tenantFromHeader, authAndTenantGuard, requireRole } from "../auth/tenantGuard.js";
import type { TenantRequest } from "../types.js";

const router = Router();
const guard = [tenantFromHeader as any, authAndTenantGuard as any];
const adminGuard = [...guard, requireRole("admin") as any];

const REPLY_TYPES = new Set(["faq", "ticket", "human", "ai"]);

router.get("/menu-items", ...guard, async (req: TenantRequest, res) => {
  const result = await req.db.query(
    "SELECT * FROM chatbot_menu_items WHERE is_active = TRUE ORDER BY sort_order"
  );
  res.json({ ok: true, data: result.rows });
});

router.post("/menu-items", ...adminGuard, async (req: TenantRequest, res) => {
  const { label, replyType, faqAnswer, sortOrder } = req.body as {
    label?: string; replyType?: string; faqAnswer?: string; sortOrder?: number;
  };
  if (!label?.trim()) { res.status(400).json({ ok: false, message: "label required" }); return; }
  if (!replyType || !REPLY_TYPES.has(replyType)) { res.status(400).json({ ok: false, message: "Invalid replyType" }); return; }

  const result = await req.db.query(
    `INSERT INTO chatbot_menu_items (label, reply_type, faq_answer, sort_order)
     VALUES ($1,$2,$3,$4) RETURNING *`,
    [label.trim(), replyType, faqAnswer ?? null, sortOrder ?? 0]
  );
  res.status(201).json({ ok: true, data: result.rows[0] });
});

router.patch("/menu-items/:id", ...adminGuard, async (req: TenantRequest, res) => {
  const { label, replyType, faqAnswer, sortOrder, isActive } = req.body as {
    label?: string; replyType?: string; faqAnswer?: string; sortOrder?: number; isActive?: boolean;
  };
  if (replyType !== undefined && !REPLY_TYPES.has(replyType)) {
    res.status(400).json({ ok: false, message: "Invalid replyType" }); return;
  }
  const sets: string[] = [];
  const params: unknown[] = [req.params["id"]];
  let p = 2;
  if (label !== undefined)      { sets.push(`label = $${p++}`);      params.push(label); }
  if (replyType !== undefined)  { sets.push(`reply_type = $${p++}`); params.push(replyType); }
  if (faqAnswer !== undefined)  { sets.push(`faq_answer = $${p++}`); params.push(faqAnswer); }
  if (sortOrder !== undefined)  { sets.push(`sort_order = $${p++}`); params.push(sortOrder); }
  if (isActive !== undefined)   { sets.push(`is_active = $${p++}`);  params.push(isActive); }
  if (!sets.length) { res.json({ ok: true }); return; }
  const result = await req.db.query(
    `UPDATE chatbot_menu_items SET ${sets.join(", ")} WHERE id = $1 RETURNING *`,
    params
  );
  res.json({ ok: true, data: result.rows[0] });
});

router.delete("/menu-items/:id", ...adminGuard, async (req: TenantRequest, res) => {
  await req.db.query("UPDATE chatbot_menu_items SET is_active = false WHERE id = $1", [req.params["id"]]);
  res.json({ ok: true, deleted: true });
});

export default router;
