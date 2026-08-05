import { Router } from "express";
import { tenantFromHeader, authAndTenantGuard, requireRole } from "../auth/tenantGuard.js";
import type { TenantRequest } from "../types.js";

const router = Router();
const guard = [tenantFromHeader as any, authAndTenantGuard as any];
const adminGuard = [...guard, requireRole("admin") as any];

const KEY_RE = /^[a-z][a-z0-9_]{1,49}$/;

// GET /api/admin/pipeline-stages — any authenticated user (Kanban, filters, dropdowns need this)
router.get("/", ...guard, async (req: TenantRequest, res) => {
  const result = await req.db.query(
    "SELECT * FROM pipeline_stages WHERE is_active = true ORDER BY sort_order, label"
  );
  res.json({ ok: true, data: result.rows });
});

router.post("/", ...adminGuard, async (req: TenantRequest, res) => {
  const { key, label, sortOrder, isWon, isLost, color } = req.body as {
    key: string; label: string; sortOrder?: number; isWon?: boolean; isLost?: boolean; color?: string;
  };
  if (!key || !label) { res.status(400).json({ ok: false, message: "key, label required" }); return; }
  if (!KEY_RE.test(key)) {
    res.status(400).json({ ok: false, message: "key must be 2-50 lowercase letters/digits/underscores, starting with a letter" });
    return;
  }
  try {
    const result = await req.db.query(
      `INSERT INTO pipeline_stages (key, label, sort_order, is_won, is_lost, color)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [key, label, sortOrder ?? 0, isWon ?? false, isLost ?? false, color ?? null]
    );
    res.status(201).json({ ok: true, data: result.rows[0] });
  } catch (err: any) {
    if (err?.code === "23505") { res.status(409).json({ ok: false, message: "Stage key already exists" }); return; }
    throw err;
  }
});

router.patch("/:id", ...adminGuard, async (req: TenantRequest, res) => {
  // key is intentionally immutable after creation — leads.stage already stores it as free text
  const { label, sortOrder, isWon, isLost, color, isActive } = req.body as {
    label?: string; sortOrder?: number; isWon?: boolean; isLost?: boolean; color?: string; isActive?: boolean;
  };
  const sets: string[] = [];
  const params: unknown[] = [req.params["id"]];
  let p = 2;
  if (label !== undefined)     { sets.push(`label = $${p++}`);      params.push(label); }
  if (sortOrder !== undefined) { sets.push(`sort_order = $${p++}`); params.push(sortOrder); }
  if (isWon !== undefined)     { sets.push(`is_won = $${p++}`);     params.push(isWon); }
  if (isLost !== undefined)    { sets.push(`is_lost = $${p++}`);    params.push(isLost); }
  if (color !== undefined)     { sets.push(`color = $${p++}`);      params.push(color); }
  if (isActive !== undefined)  { sets.push(`is_active = $${p++}`);  params.push(isActive); }
  if (!sets.length) { res.json({ ok: true }); return; }
  const result = await req.db.query(
    `UPDATE pipeline_stages SET ${sets.join(", ")} WHERE id = $1 RETURNING *`,
    params
  );
  res.json({ ok: true, data: result.rows[0] });
});

router.delete("/:id", ...adminGuard, async (req: TenantRequest, res) => {
  const stage = await req.db.query("SELECT key FROM pipeline_stages WHERE id = $1", [req.params["id"]]);
  if (!stage.rows[0]) { res.status(404).json({ ok: false, message: "Stage not found" }); return; }

  const inUse = await req.db.query("SELECT COUNT(*)::int AS c FROM leads WHERE stage = $1", [stage.rows[0].key]);
  if (inUse.rows[0].c > 0) {
    // Soft-delete: deactivate instead of removing so existing leads keep a valid label
    await req.db.query("UPDATE pipeline_stages SET is_active = false WHERE id = $1", [req.params["id"]]);
    res.json({ ok: true, archived: true, message: "Stage archived (leads reference it)" });
    return;
  }
  await req.db.query("DELETE FROM pipeline_stages WHERE id = $1", [req.params["id"]]);
  res.json({ ok: true, deleted: true });
});

export default router;
