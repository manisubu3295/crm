import { Router } from "express";
import { tenantFromHeader, authAndTenantGuard, requireRole } from "../auth/tenantGuard.js";
import { generateApiKey, API_SCOPES, DEFAULT_SCOPES } from "../services/apiKeyService.js";
import { enableOutreach } from "../services/outreach/stages.js";
import { audit, userActor } from "../services/outreach/audit.js";
import type { TenantRequest } from "../types.js";

const router = Router();
const adminGuard = [tenantFromHeader as any, authAndTenantGuard as any, requireRole("admin") as any];

router.get("/", ...adminGuard, async (req: TenantRequest, res) => {
  const result = await req.db.query(
    `SELECT ak.id, ak.label, ak.key_preview, ak.scopes, ak.is_active, ak.created_at, ak.last_used_at,
            u.full_name AS created_by_name
     FROM api_keys ak LEFT JOIN users u ON ak.created_by = u.id
     ORDER BY ak.created_at DESC`
  );
  res.json({ ok: true, data: result.rows });
});

// Full key value is only ever returned once, at creation time.
router.post("/", ...adminGuard, async (req: TenantRequest, res) => {
  const { label, scopes } = req.body as { label?: string; scopes?: string[] };
  if (!label?.trim()) { res.status(400).json({ ok: false, message: "label required" }); return; }

  if (scopes && (!Array.isArray(scopes) || !scopes.length || scopes.some((s) => !(API_SCOPES as readonly string[]).includes(s)))) {
    res.status(400).json({ ok: false, message: `scopes must be a non-empty list from: ${API_SCOPES.join(", ")}` });
    return;
  }

  await enableOutreach(req.db);
  const { key, hash, preview } = generateApiKey(req.tenantId);
  const result = await req.db.query(
    `INSERT INTO api_keys (label, key_hash, key_preview, scopes, created_by)
     VALUES ($1,$2,$3,$4,$5) RETURNING id, label, key_preview, scopes, created_at`,
    [label.trim(), hash, preview, scopes ?? [...DEFAULT_SCOPES], req.user!.sub]
  );
  await audit(req.db, await userActor(req.db, req.user!.sub), "api_key.created", "api_key", result.rows[0].id,
    { label: result.rows[0].label, scopes: result.rows[0].scopes });
  res.status(201).json({ ok: true, data: { ...result.rows[0], key } });
});

router.patch("/:id", ...adminGuard, async (req: TenantRequest, res) => {
  const { isActive, scopes } = req.body as { isActive?: boolean; scopes?: string[] };
  if (isActive !== undefined && typeof isActive !== "boolean") {
    res.status(400).json({ ok: false, message: "isActive must be a boolean" });
    return;
  }
  if (scopes !== undefined && (!Array.isArray(scopes) || !scopes.length || scopes.some((s) => !(API_SCOPES as readonly string[]).includes(s)))) {
    res.status(400).json({ ok: false, message: `scopes must be a non-empty list from: ${API_SCOPES.join(", ")}` });
    return;
  }
  const sets: string[] = [];
  const params: unknown[] = [req.params["id"]];
  if (isActive !== undefined) { params.push(isActive); sets.push(`is_active = $${params.length}`); }
  if (scopes !== undefined) { params.push(scopes); sets.push(`scopes = $${params.length}`); }
  if (!sets.length) { res.json({ ok: true }); return; }
  await req.db.query(`UPDATE api_keys SET ${sets.join(", ")} WHERE id = $1`, params);
  const action = scopes !== undefined ? "api_key.scopes_updated" : isActive ? "api_key.restored" : "api_key.revoked";
  await audit(req.db, await userActor(req.db, req.user!.sub), action, "api_key", req.params["id"]!, {
    ...(isActive !== undefined ? { isActive } : {}),
    ...(scopes !== undefined ? { scopes } : {}),
  });
  res.json({ ok: true });
});

router.delete("/:id", ...adminGuard, async (req: TenantRequest, res) => {
  await req.db.query("DELETE FROM api_keys WHERE id = $1", [req.params["id"]]);
  await audit(req.db, await userActor(req.db, req.user!.sub), "api_key.deleted", "api_key", req.params["id"]!);
  res.json({ ok: true, deleted: true });
});

export default router;
