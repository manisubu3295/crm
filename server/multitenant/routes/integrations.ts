import { Router } from "express";
import { tenantFromHeader, authAndTenantGuard, requireRole } from "../auth/tenantGuard.js";
import { integrationSettingsService, PROVIDER_SCHEMAS, type ProviderKey } from "../services/integrationSettingsService.js";
import { isCredentialEncryptionEnabled } from "../lib/crypto.js";
import type { TenantRequest } from "../types.js";

const router = Router();
const adminGuard = [tenantFromHeader as any, authAndTenantGuard as any, requireRole("admin") as any];

function isValidProvider(p: string): p is ProviderKey {
  return Object.prototype.hasOwnProperty.call(PROVIDER_SCHEMAS, p);
}

// GET /api/admin/integrations — status + masked previews for every provider
router.get("/", ...adminGuard, async (req: TenantRequest, res) => {
  const data = await integrationSettingsService.listStatus(req.db);
  res.json({ ok: true, data });
});

// GET /api/admin/integrations/:provider — masked current values for one provider
router.get("/:provider", ...adminGuard, async (req: TenantRequest, res) => {
  const provider = req.params["provider"]!;
  if (!isValidProvider(provider)) { res.status(404).json({ ok: false, message: "Unknown provider" }); return; }
  const masked = await integrationSettingsService.getMasked(req.db, provider);
  res.json({ ok: true, data: masked });
});

// PUT /api/admin/integrations/:provider — save (encrypts before storing)
router.put("/:provider", ...adminGuard, async (req: TenantRequest, res) => {
  const provider = req.params["provider"]!;
  if (!isValidProvider(provider)) { res.status(404).json({ ok: false, message: "Unknown provider" }); return; }
  if (!isCredentialEncryptionEnabled()) {
    res.status(400).json({ ok: false, message: "Server is missing CREDENTIAL_ENCRYPTION_KEY — ask your administrator to configure it before saving credentials here" });
    return;
  }

  const schema = PROVIDER_SCHEMAS[provider];
  const body = req.body as Record<string, unknown>;
  const missing = schema.filter((f) => f.required && !String(body[f.name] ?? "").trim()).map((f) => f.label);
  if (missing.length) {
    res.status(400).json({ ok: false, message: `Missing required field(s): ${missing.join(", ")}` });
    return;
  }

  const config = Object.fromEntries(schema.map((f) => [f.name, String(body[f.name] ?? "")]));
  await integrationSettingsService.upsertConfig(req.db, provider, config, req.user!.sub, req.tenantId);
  res.json({ ok: true });
});

// DELETE /api/admin/integrations/:provider — remove saved credentials (falls back to server env, if any)
router.delete("/:provider", ...adminGuard, async (req: TenantRequest, res) => {
  const provider = req.params["provider"]!;
  if (!isValidProvider(provider)) { res.status(404).json({ ok: false, message: "Unknown provider" }); return; }
  await integrationSettingsService.remove(req.db, provider, req.tenantId);
  res.json({ ok: true });
});

// POST /api/admin/integrations/:provider/test — validate credentials against the real provider API
router.post("/:provider/test", ...adminGuard, async (req: TenantRequest, res) => {
  const provider = req.params["provider"]!;
  if (!isValidProvider(provider)) { res.status(404).json({ ok: false, message: "Unknown provider" }); return; }

  // Test either the credentials being typed in the form (if provided) or the already-saved ones.
  const body = req.body as Record<string, string>;
  const hasBodyValues = Object.values(body ?? {}).some((v) => String(v ?? "").trim());
  const config = hasBodyValues ? body : await integrationSettingsService.getConfig<Record<string, string>>(req.db, provider);

  if (!config) {
    res.json({ ok: false, message: "No credentials to test — save or enter values first" });
    return;
  }

  const result = await integrationSettingsService.testConnection(provider, config);
  res.json({ ok: result.ok, message: result.message });
});

export default router;
