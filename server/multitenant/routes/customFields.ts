import { Router } from "express";
import { tenantFromHeader, authAndTenantGuard, requireRole } from "../auth/tenantGuard.js";
import type { TenantRequest } from "../types.js";

const router = Router();
const guard = [tenantFromHeader as any, authAndTenantGuard as any];
const adminGuard = [...guard, requireRole("admin") as any];

const KEY_RE = /^[a-z][a-z0-9_]{1,99}$/;
const FIELD_TYPES = new Set(["text", "number", "select", "date", "boolean"]);

// GET /api/admin/custom-fields — any authenticated user (lead form needs this to render)
router.get("/", ...guard, async (req: TenantRequest, res) => {
  const result = await req.db.query(
    "SELECT * FROM custom_field_defs WHERE is_active = true ORDER BY sort_order, label"
  );
  res.json({ ok: true, data: result.rows });
});

router.post("/", ...adminGuard, async (req: TenantRequest, res) => {
  const { key, label, fieldType, options, sortOrder } = req.body as {
    key: string; label: string; fieldType?: string; options?: unknown; sortOrder?: number;
  };
  if (!key || !label) { res.status(400).json({ ok: false, message: "key, label required" }); return; }
  if (!KEY_RE.test(key)) {
    res.status(400).json({ ok: false, message: "key must be lowercase letters/digits/underscores, starting with a letter" });
    return;
  }
  const type = fieldType ?? "text";
  if (!FIELD_TYPES.has(type)) { res.status(400).json({ ok: false, message: "Invalid fieldType" }); return; }

  try {
    const result = await req.db.query(
      `INSERT INTO custom_field_defs (key, label, field_type, options, sort_order)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [key, label, type, options ? JSON.stringify(options) : null, sortOrder ?? 0]
    );
    res.status(201).json({ ok: true, data: result.rows[0] });
  } catch (err: any) {
    if (err?.code === "23505") { res.status(409).json({ ok: false, message: "Field key already exists" }); return; }
    throw err;
  }
});

router.patch("/:id", ...adminGuard, async (req: TenantRequest, res) => {
  const { label, fieldType, options, sortOrder, isActive } = req.body as {
    label?: string; fieldType?: string; options?: unknown; sortOrder?: number; isActive?: boolean;
  };
  if (fieldType !== undefined && !FIELD_TYPES.has(fieldType)) {
    res.status(400).json({ ok: false, message: "Invalid fieldType" }); return;
  }
  const sets: string[] = [];
  const params: unknown[] = [req.params["id"]];
  let p = 2;
  if (label !== undefined)      { sets.push(`label = $${p++}`);      params.push(label); }
  if (fieldType !== undefined)  { sets.push(`field_type = $${p++}`); params.push(fieldType); }
  if (options !== undefined)    { sets.push(`options = $${p++}`);    params.push(JSON.stringify(options)); }
  if (sortOrder !== undefined)  { sets.push(`sort_order = $${p++}`); params.push(sortOrder); }
  if (isActive !== undefined)   { sets.push(`is_active = $${p++}`);  params.push(isActive); }
  if (!sets.length) { res.json({ ok: true }); return; }
  const result = await req.db.query(
    `UPDATE custom_field_defs SET ${sets.join(", ")} WHERE id = $1 RETURNING *`,
    params
  );
  res.json({ ok: true, data: result.rows[0] });
});

router.delete("/:id", ...adminGuard, async (req: TenantRequest, res) => {
  await req.db.query("UPDATE custom_field_defs SET is_active = false WHERE id = $1", [req.params["id"]]);
  res.json({ ok: true, deleted: true });
});

export default router;
