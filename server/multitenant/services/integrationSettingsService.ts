import type { Pool } from "pg";
import axios from "axios";
import { encryptJson, decryptJson, isCredentialEncryptionEnabled } from "../lib/crypto.js";
import { env } from "../env.js";
import logger from "../logger.js";

export type ProviderKey =
  | "meta_whatsapp"
  | "sendgrid_email"
  | "msg91_sms"
  | "exotel_ivr"
  | "twilio_whatsapp"
  | "razorpay"
  | "ai_assistant";

export type ProviderField = { name: string; label: string; secret: boolean; required: boolean };

// Field schema per provider — drives both masking (GET) and validation (PUT).
export const PROVIDER_SCHEMAS: Record<ProviderKey, ProviderField[]> = {
  meta_whatsapp: [
    { name: "phoneNumberId", label: "Phone Number ID", secret: false, required: true },
    { name: "accessToken",   label: "Access Token",     secret: true,  required: true },
    { name: "appSecret",     label: "App Secret",       secret: true,  required: false },
    { name: "apiVersion",    label: "API Version",      secret: false, required: false },
  ],
  sendgrid_email: [
    { name: "apiKey",    label: "API Key",     secret: true,  required: true },
    { name: "fromEmail", label: "From Email",  secret: false, required: true },
    { name: "fromName",  label: "From Name",   secret: false, required: false },
  ],
  msg91_sms: [
    { name: "authKey",       label: "Auth Key",         secret: true,  required: true },
    { name: "senderId",      label: "Sender ID",        secret: false, required: false },
    { name: "route",         label: "Route",            secret: false, required: false },
    { name: "otpTemplateId", label: "OTP Template ID",  secret: false, required: false },
  ],
  exotel_ivr: [
    { name: "apiKey",    label: "API Key",     secret: true,  required: true },
    { name: "apiToken",  label: "API Token",   secret: true,  required: true },
    { name: "sid",       label: "Account SID", secret: false, required: true },
    { name: "callerId",  label: "Caller ID",   secret: false, required: false },
    { name: "subdomain", label: "Subdomain",   secret: false, required: false },
  ],
  twilio_whatsapp: [
    { name: "accountSid",   label: "Account SID",    secret: false, required: true },
    { name: "authToken",    label: "Auth Token",     secret: true,  required: true },
    { name: "whatsappFrom", label: "WhatsApp From",  secret: false, required: false },
  ],
  razorpay: [
    { name: "keyId",         label: "Key ID",          secret: false, required: true },
    { name: "keySecret",     label: "Key Secret",      secret: true,  required: true },
    { name: "webhookSecret", label: "Webhook Secret",  secret: true,  required: false },
  ],
  ai_assistant: [
    { name: "provider",     label: "Provider (anthropic or openai)", secret: false, required: true },
    { name: "apiKey",       label: "API Key",                        secret: true,  required: true },
    { name: "model",        label: "Model",                          secret: false, required: false },
    { name: "systemPrompt", label: "System Prompt",                  secret: false, required: false },
  ],
};

function mask(value: string): string {
  if (!value) return "";
  return value.length <= 4 ? "••••" : `••••${value.slice(-4)}`;
}

export const integrationSettingsService = {
  /** Decrypted config for provider, or null if not configured/inactive/unreadable. */
  async getConfig<T = Record<string, string>>(db: Pool, provider: ProviderKey): Promise<T | null> {
    if (!isCredentialEncryptionEnabled()) return null;
    const row = await db.query(
      "SELECT config_encrypted, is_active FROM integration_settings WHERE provider = $1",
      [provider]
    );
    if (!row.rows[0] || !row.rows[0].is_active) return null;
    try {
      return decryptJson<T>(row.rows[0].config_encrypted);
    } catch (err) {
      logger.error({ err, provider }, "Failed to decrypt integration config");
      return null;
    }
  },

  async upsertConfig(db: Pool, provider: ProviderKey, config: Record<string, unknown>, userId?: string, tenantId?: string) {
    const encrypted = encryptJson(config);
    await db.query(
      `INSERT INTO integration_settings (provider, config_encrypted, is_active, updated_by, updated_at)
       VALUES ($1,$2,true,$3,now())
       ON CONFLICT (provider) DO UPDATE
         SET config_encrypted = $2, is_active = true, updated_by = $3, updated_at = now()`,
      [provider, encrypted, userId ?? null]
    );
    if (provider === "meta_whatsapp" && tenantId) await rebuildPhoneNumberIdIndexForTenant(tenantId, db);
  },

  async setActive(db: Pool, provider: ProviderKey, isActive: boolean, tenantId?: string) {
    await db.query("UPDATE integration_settings SET is_active = $2 WHERE provider = $1", [provider, isActive]);
    if (provider === "meta_whatsapp" && tenantId) await rebuildPhoneNumberIdIndexForTenant(tenantId, db);
  },

  async remove(db: Pool, provider: ProviderKey, tenantId?: string) {
    await db.query("DELETE FROM integration_settings WHERE provider = $1", [provider]);
    if (provider === "meta_whatsapp" && tenantId) await rebuildPhoneNumberIdIndexForTenant(tenantId, db);
  },

  /** Status + masked field previews for every provider — safe to send to the client. */
  async listStatus(db: Pool) {
    const rows = await db.query(
      "SELECT provider, is_active, updated_at FROM integration_settings"
    );
    const byProvider = new Map(rows.rows.map((r) => [r.provider as string, r]));

    return (Object.keys(PROVIDER_SCHEMAS) as ProviderKey[]).map((provider) => {
      const saved = byProvider.get(provider);
      const usesGlobalFallback = !saved && hasGlobalFallback(provider);
      return {
        provider,
        fields: PROVIDER_SCHEMAS[provider],
        configured: !!saved,
        isActive: saved?.is_active ?? false,
        updatedAt: saved?.updated_at ?? null,
        usesGlobalFallback,
        encryptionAvailable: isCredentialEncryptionEnabled(),
      };
    });
  },

  /** Masked field values for one provider (never returns full secrets). */
  async getMasked(db: Pool, provider: ProviderKey) {
    const config = await this.getConfig(db, provider);
    if (!config) return null;
    const fields = PROVIDER_SCHEMAS[provider];
    return Object.fromEntries(
      fields.map((f) => [f.name, f.secret ? mask(String(config[f.name] ?? "")) : (config[f.name] ?? "")])
    );
  },

  async testConnection(provider: ProviderKey, config: Record<string, string>): Promise<{ ok: boolean; message: string }> {
    try {
      switch (provider) {
        case "meta_whatsapp": {
          const version = config["apiVersion"] || "v19.0";
          const res = await axios.get(
            `https://graph.facebook.com/${version}/${config["phoneNumberId"]}`,
            { headers: { Authorization: `Bearer ${config["accessToken"]}` }, timeout: 8000 }
          );
          return { ok: true, message: `Connected — display number: ${res.data?.display_phone_number ?? "unknown"}` };
        }
        case "sendgrid_email": {
          await axios.get("https://api.sendgrid.com/v3/scopes", {
            headers: { Authorization: `Bearer ${config["apiKey"]}` }, timeout: 8000,
          });
          return { ok: true, message: "SendGrid API key is valid" };
        }
        case "msg91_sms": {
          const res = await axios.get("https://api.msg91.com/api/v5/user/get-balance", {
            headers: { authkey: config["authKey"] }, timeout: 8000,
          });
          if (res.data?.type === "error") return { ok: false, message: res.data?.message ?? "Msg91 rejected the key" };
          return { ok: true, message: "Msg91 auth key is valid" };
        }
        case "exotel_ivr": {
          await axios.get(
            `https://${config["apiKey"]}:${config["apiToken"]}@${config["subdomain"] || "api.exotel.com"}/v1/Accounts/${config["sid"]}.json`,
            { timeout: 8000 }
          );
          return { ok: true, message: "Exotel credentials are valid" };
        }
        case "twilio_whatsapp": {
          const twilio = (await import("twilio")).default;
          const client = twilio(config["accountSid"], config["authToken"]);
          await client.api.v2010.accounts(config["accountSid"] ?? "").fetch();
          return { ok: true, message: "Twilio credentials are valid" };
        }
        case "razorpay": {
          const cred = Buffer.from(`${config["keyId"]}:${config["keySecret"]}`).toString("base64");
          await axios.get("https://api.razorpay.com/v1/payments?count=1", {
            headers: { Authorization: `Basic ${cred}` }, timeout: 8000,
          });
          return { ok: true, message: "Razorpay credentials are valid" };
        }
        case "ai_assistant": {
          const provider = config["provider"] || "anthropic";
          if (provider === "anthropic") {
            const res = await axios.post(
              "https://api.anthropic.com/v1/messages",
              { model: config["model"] || "claude-3-5-haiku-20241022", max_tokens: 8, messages: [{ role: "user", content: "hi" }] },
              { headers: { "x-api-key": config["apiKey"], "anthropic-version": "2023-06-01", "Content-Type": "application/json" }, timeout: 8000 }
            );
            return { ok: true, message: `Anthropic key is valid (${res.data?.model ?? "ok"})` };
          }
          if (provider === "openai") {
            const res = await axios.post(
              "https://api.openai.com/v1/chat/completions",
              { model: config["model"] || "gpt-4o-mini", max_tokens: 8, messages: [{ role: "user", content: "hi" }] },
              { headers: { Authorization: `Bearer ${config["apiKey"]}`, "Content-Type": "application/json" }, timeout: 8000 }
            );
            return { ok: true, message: `OpenAI key is valid (${res.data?.model ?? "ok"})` };
          }
          return { ok: false, message: `Unknown AI provider: ${provider}` };
        }
      }
    } catch (err: any) {
      const detail = err?.response?.data?.error?.message ?? err?.response?.data?.message ?? err?.message ?? "Unknown error";
      return { ok: false, message: String(detail) };
    }
    return { ok: false, message: "Unknown provider" };
  },
};

// ─── WhatsApp phone_number_id → tenant index ──────────────────────────────────
//
// Inbound Meta webhooks identify the receiving WhatsApp number by phone_number_id,
// not by tenant — and with one Postgres DB per tenant, there's no single table to
// query "which tenant owns this number" without already knowing which DB to look in.
// This in-memory index is rebuilt at boot (see initPhoneNumberIdIndex, called once
// from start.ts) and kept in sync whenever a tenant saves/removes its meta_whatsapp
// config, so webhooks.ts can resolve the real tenant instead of guessing.

const phoneNumberIdIndex = new Map<string, string>();

export async function rebuildPhoneNumberIdIndexForTenant(tenantId: string, db: Pool): Promise<void> {
  for (const [pnid, tid] of phoneNumberIdIndex) {
    if (tid === tenantId) phoneNumberIdIndex.delete(pnid);
  }
  const config = await integrationSettingsService.getConfig<{ phoneNumberId?: string }>(db, "meta_whatsapp");
  if (config?.phoneNumberId) {
    phoneNumberIdIndex.set(config.phoneNumberId, tenantId);
  }
}

export function lookupTenantByPhoneNumberId(phoneNumberId: string): string | undefined {
  return phoneNumberIdIndex.get(phoneNumberId);
}

export async function initPhoneNumberIdIndex(): Promise<void> {
  const { getRegistry } = await import("../tenant/registry.js");
  const { getPool } = await import("../tenant/dbPool.js");
  const registry = getRegistry();
  for (const tenantId of Object.keys(registry.tenants)) {
    try {
      const db = await getPool(tenantId);
      await rebuildPhoneNumberIdIndexForTenant(tenantId, db);
    } catch (err) {
      logger.warn({ err, tenantId }, "Failed to index WhatsApp phone_number_id for tenant");
    }
  }
  logger.info({ count: phoneNumberIdIndex.size }, "WhatsApp phone_number_id index built");
}

function hasGlobalFallback(provider: ProviderKey): boolean {
  switch (provider) {
    case "meta_whatsapp":     return !!(env.META_ACCESS_TOKEN && env.META_PHONE_NUMBER_ID);
    case "sendgrid_email":    return !!env.SENDGRID_API_KEY;
    case "msg91_sms":         return !!env.MSG91_AUTH_KEY;
    case "exotel_ivr":        return !!(env.EXOTEL_API_KEY && env.EXOTEL_API_TOKEN && env.EXOTEL_SID);
    case "twilio_whatsapp":   return !!(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN);
    case "razorpay":          return !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
    case "ai_assistant":      return false; // no legacy global env var for this — new capability, per-tenant only
  }
}
