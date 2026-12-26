var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// server/multitenant/env.ts
import { z } from "zod";
import { config } from "dotenv";
var envSchema, parsed, env;
var init_env = __esm({
  "server/multitenant/env.ts"() {
    "use strict";
    config();
    envSchema = z.object({
      NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
      PORT: z.coerce.number().default(3e3),
      DATABASE_URL: z.string(),
      TENANT_DB_POOL_MAX: z.coerce.number().default(20),
      TENANT_DB_IDLE_MS: z.coerce.number().default(3e4),
      TENANT_DB_CONN_MS: z.coerce.number().default(5e3),
      // Security
      JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
      CORS_ORIGINS: z.string().default("http://localhost:5173"),
      RATE_LIMIT_WINDOW_MS: z.coerce.number().default(9e5),
      RATE_LIMIT_MAX: z.coerce.number().default(2e3),
      // Redis
      REDIS_URL: z.string().default("redis://localhost:6379"),
      // Another system that must also receive incoming WhatsApp events (same Meta app)
      WHATSAPP_FORWARD_URL: z.string().optional(),
      META_APP_SECRET: z.string().optional(),
      META_VERIFY_TOKEN: z.string().optional(),
      META_ACCESS_TOKEN: z.string().optional(),
      META_PHONE_NUMBER_ID: z.string().optional(),
      // WhatsApp Business Account ID, needed to create and list message templates
      META_WABA_ID: z.string().optional(),
      META_API_VERSION: z.string().default("v25.0"),
      // SendGrid
      SENDGRID_API_KEY: z.string().optional(),
      EMAIL_FROM: z.string().default("noreply@crm.local"),
      EMAIL_FROM_NAME: z.string().default("CRM"),
      // Msg91
      MSG91_AUTH_KEY: z.string().optional(),
      MSG91_SENDER_ID: z.string().default("TRACRM"),
      MSG91_ROUTE: z.string().default("4"),
      MSG91_OTP_TEMPLATE_ID: z.string().optional(),
      // Exotel
      EXOTEL_API_KEY: z.string().optional(),
      EXOTEL_API_TOKEN: z.string().optional(),
      EXOTEL_SID: z.string().optional(),
      EXOTEL_CALLER_ID: z.string().optional(),
      EXOTEL_SUBDOMAIN: z.string().default("api.exotel.com"),
      // Public address, used in email links
      APP_PUBLIC_URL: z.string().default("http://localhost:5173"),
      // Reports
      PUPPETEER_EXECUTABLE_PATH: z.string().optional(),
      REPORT_TMP_DIR: z.string().default("/var/tmp/crm-reports"),
      REPORT_PDF_CONCURRENCY: z.coerce.number().default(2),
      TEMPLATE_CACHE_TTL_MS: z.coerce.number().default(6e5),
      // Web Push (VAPID)
      VAPID_PUBLIC_KEY: z.string().optional(),
      VAPID_PRIVATE_KEY: z.string().optional(),
      VAPID_SUBJECT: z.string().default("mailto:admin@crm.local"),
      // Twilio (WhatsApp via Twilio)
      TWILIO_ACCOUNT_SID: z.string().optional(),
      TWILIO_AUTH_TOKEN: z.string().optional(),
      TWILIO_WHATSAPP_FROM: z.string().default("whatsapp:+14155238886"),
      // Razorpay
      RAZORPAY_KEY_ID: z.string().optional(),
      RAZORPAY_KEY_SECRET: z.string().optional(),
      RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
      // Per-tenant credential encryption (integration_settings table). Base64-encoded
      // 32-byte key. Optional — without it, tenants fall back to the global env.* provider
      // credentials above and the Settings > Integrations save/test actions are disabled.
      CREDENTIAL_ENCRYPTION_KEY: z.string().optional(),
      // Migrations
      MIGRATION_TRANSACTION_ENABLED: z.coerce.boolean().default(true),
      // Logging
      LOG_LEVEL: z.enum(["trace", "debug", "info", "warn", "error", "fatal"]).default("info")
    });
    parsed = envSchema.safeParse(process.env);
    if (!parsed.success) {
      console.error("Invalid environment variables:\n", parsed.error.flatten().fieldErrors);
      process.exit(1);
    }
    env = parsed.data;
  }
});

// server/multitenant/tenant/registry.ts
function getRegistry() {
  return registry;
}
var TENANT_ID, registry;
var init_registry = __esm({
  "server/multitenant/tenant/registry.ts"() {
    "use strict";
    init_env();
    TENANT_ID = "main";
    registry = { tenants: { [TENANT_ID]: { dbUrl: env.DATABASE_URL, displayName: "CRM" } } };
  }
});

// server/multitenant/logger.ts
import pino from "pino";
var logger, logger_default;
var init_logger = __esm({
  "server/multitenant/logger.ts"() {
    "use strict";
    init_env();
    logger = pino({
      level: env.LOG_LEVEL,
      transport: env.NODE_ENV === "development" ? { target: "pino-pretty", options: { colorize: true } } : void 0
    });
    logger_default = logger;
  }
});

// server/multitenant/tenant/dbPool.ts
import pg from "pg";
async function getPool(tenantId) {
  if (_pools.has(tenantId)) {
    return _pools.get(tenantId);
  }
  const registry2 = getRegistry();
  const config2 = registry2.tenants[tenantId];
  if (!config2) throw new Error(`Tenant not found: ${tenantId}`);
  const pool = new Pool({
    connectionString: config2.dbUrl,
    max: env.TENANT_DB_POOL_MAX,
    idleTimeoutMillis: env.TENANT_DB_IDLE_MS,
    connectionTimeoutMillis: env.TENANT_DB_CONN_MS
  });
  const client = await pool.connect();
  client.release();
  _pools.set(tenantId, pool);
  logger_default.info({ tenantId }, "DB pool created");
  return pool;
}
async function closeAllPools() {
  for (const [id, pool] of _pools) {
    await pool.end();
    logger_default.info({ tenantId: id }, "DB pool closed");
  }
  _pools.clear();
}
var Pool, _pools;
var init_dbPool = __esm({
  "server/multitenant/tenant/dbPool.ts"() {
    "use strict";
    init_registry();
    init_env();
    init_logger();
    ({ Pool } = pg);
    _pools = /* @__PURE__ */ new Map();
  }
});

// server/multitenant/lib/ioRegistry.ts
function setIo(io) {
  _io = io;
}
function getIo() {
  return _io;
}
var _io;
var init_ioRegistry = __esm({
  "server/multitenant/lib/ioRegistry.ts"() {
    "use strict";
    _io = null;
  }
});

// server/multitenant/services/emailService.ts
import axios from "axios";
var emailService;
var init_emailService = __esm({
  "server/multitenant/services/emailService.ts"() {
    "use strict";
    init_env();
    init_logger();
    emailService = {
      async send(to, subject, htmlBody, toName, config2) {
        if (!to) throw new Error("Email recipient is empty");
        const fromEmail = config2?.fromEmail || env.EMAIL_FROM;
        const fromName = config2?.fromName || env.EMAIL_FROM_NAME;
        const apiKey = config2?.apiKey || env.SENDGRID_API_KEY;
        const payload = {
          personalizations: [{ to: [{ email: to, name: toName ?? to }] }],
          from: { email: fromEmail, name: fromName },
          subject,
          content: [{ type: "text/html", value: htmlBody }]
        };
        const res = await axios.post(
          "https://api.sendgrid.com/v3/mail/send",
          payload,
          {
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json"
            }
          }
        );
        const msgId = res.headers["x-message-id"] ?? `sg-${Date.now()}`;
        logger_default.debug({ to, subject, msgId }, "Email sent via SendGrid");
        return msgId;
      }
    };
  }
});

// server/multitenant/services/smsService.ts
var smsService_exports = {};
__export(smsService_exports, {
  smsService: () => smsService
});
import axios2 from "axios";
var smsService;
var init_smsService = __esm({
  "server/multitenant/services/smsService.ts"() {
    "use strict";
    init_env();
    init_logger();
    smsService = {
      async send(phone2, message, config2) {
        const mobileNo = phone2.replace(/\D/g, "");
        const mobile = mobileNo.startsWith("91") ? mobileNo : `91${mobileNo}`;
        const authKey = config2?.authKey || env.MSG91_AUTH_KEY;
        const templateId = config2?.otpTemplateId || env.MSG91_OTP_TEMPLATE_ID;
        const res = await axios2.post(
          "https://api.msg91.com/api/v5/flow/",
          {
            template_id: templateId,
            short_url: "0",
            realTimeResponse: "1",
            recipients: [{ mobiles: mobile, message }]
          },
          {
            headers: {
              authkey: authKey ?? "",
              "Content-Type": "application/json"
            }
          }
        );
        const msgId = res.data?.request_id ?? `msg91-${Date.now()}`;
        logger_default.debug({ mobile, msgId }, "SMS sent via Msg91");
        return msgId;
      },
      async sendOtp(phone2, otp, config2) {
        const mobile = phone2.replace(/\D/g, "");
        const authKey = config2?.authKey || env.MSG91_AUTH_KEY;
        const templateId = config2?.otpTemplateId || env.MSG91_OTP_TEMPLATE_ID;
        const res = await axios2.post(
          `https://api.msg91.com/api/v5/otp?template_id=${templateId}&mobile=91${mobile}&otp=${otp}`,
          {},
          { headers: { authkey: authKey ?? "" } }
        );
        return res.data?.request_id ?? "";
      }
    };
  }
});

// server/multitenant/lib/crypto.ts
import crypto from "crypto";
function isCredentialEncryptionEnabled() {
  return !!env.CREDENTIAL_ENCRYPTION_KEY;
}
function getKey() {
  if (!env.CREDENTIAL_ENCRYPTION_KEY) {
    throw new Error("CREDENTIAL_ENCRYPTION_KEY not configured on the server");
  }
  const key = Buffer.from(env.CREDENTIAL_ENCRYPTION_KEY, "base64");
  if (key.length !== 32) {
    throw new Error("CREDENTIAL_ENCRYPTION_KEY must decode to exactly 32 bytes (base64) \u2014 generate with: openssl rand -base64 32");
  }
  return key;
}
function encryptJson(value) {
  const key = getKey();
  const iv = crypto.randomBytes(IV_LEN);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const plaintext = Buffer.from(JSON.stringify(value), "utf-8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, ciphertext]).toString("base64");
}
function decryptJson(encoded) {
  const key = getKey();
  const raw = Buffer.from(encoded, "base64");
  const iv = raw.subarray(0, IV_LEN);
  const authTag = raw.subarray(IV_LEN, IV_LEN + AUTH_TAG_LEN);
  const ciphertext = raw.subarray(IV_LEN + AUTH_TAG_LEN);
  const decipher = crypto.createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(plaintext.toString("utf-8"));
}
var ALGO, IV_LEN, AUTH_TAG_LEN;
var init_crypto = __esm({
  "server/multitenant/lib/crypto.ts"() {
    "use strict";
    init_env();
    ALGO = "aes-256-gcm";
    IV_LEN = 12;
    AUTH_TAG_LEN = 16;
  }
});

// server/multitenant/services/integrationSettingsService.ts
import axios3 from "axios";
function mask(value) {
  if (!value) return "";
  return value.length <= 4 ? "\u2022\u2022\u2022\u2022" : `\u2022\u2022\u2022\u2022${value.slice(-4)}`;
}
function envWhatsAppConfig(provider) {
  if (provider === "meta_whatsapp" && env.META_ACCESS_TOKEN && env.META_PHONE_NUMBER_ID) {
    return { accessToken: env.META_ACCESS_TOKEN, phoneNumberId: env.META_PHONE_NUMBER_ID };
  }
  if (provider === "twilio_whatsapp" && env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN) {
    return { accountSid: env.TWILIO_ACCOUNT_SID, authToken: env.TWILIO_AUTH_TOKEN };
  }
  return null;
}
function hasGlobalFallback(provider) {
  switch (provider) {
    case "meta_whatsapp":
      return !!(env.META_ACCESS_TOKEN && env.META_PHONE_NUMBER_ID);
    case "sendgrid_email":
      return !!env.SENDGRID_API_KEY;
    case "msg91_sms":
      return !!env.MSG91_AUTH_KEY;
    case "exotel_ivr":
      return !!(env.EXOTEL_API_KEY && env.EXOTEL_API_TOKEN && env.EXOTEL_SID);
    case "twilio_whatsapp":
      return !!(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN);
    case "razorpay":
      return !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
    case "ai_assistant":
      return false;
  }
}
var PROVIDER_SCHEMAS, integrationSettingsService;
var init_integrationSettingsService = __esm({
  "server/multitenant/services/integrationSettingsService.ts"() {
    "use strict";
    init_crypto();
    init_env();
    init_logger();
    PROVIDER_SCHEMAS = {
      meta_whatsapp: [
        { name: "phoneNumberId", label: "Phone Number ID", secret: false, required: true },
        { name: "accessToken", label: "Access Token", secret: true, required: true },
        { name: "appSecret", label: "App Secret", secret: true, required: false },
        { name: "apiVersion", label: "API Version", secret: false, required: false }
      ],
      sendgrid_email: [
        { name: "apiKey", label: "API Key", secret: true, required: true },
        { name: "fromEmail", label: "From Email", secret: false, required: true },
        { name: "fromName", label: "From Name", secret: false, required: false }
      ],
      msg91_sms: [
        { name: "authKey", label: "Auth Key", secret: true, required: true },
        { name: "senderId", label: "Sender ID", secret: false, required: false },
        { name: "route", label: "Route", secret: false, required: false },
        { name: "otpTemplateId", label: "OTP Template ID", secret: false, required: false }
      ],
      exotel_ivr: [
        { name: "apiKey", label: "API Key", secret: true, required: true },
        { name: "apiToken", label: "API Token", secret: true, required: true },
        { name: "sid", label: "Account SID", secret: false, required: true },
        { name: "callerId", label: "Caller ID", secret: false, required: false },
        { name: "subdomain", label: "Subdomain", secret: false, required: false }
      ],
      twilio_whatsapp: [
        { name: "accountSid", label: "Account SID", secret: false, required: true },
        { name: "authToken", label: "Auth Token", secret: true, required: true },
        { name: "whatsappFrom", label: "WhatsApp From", secret: false, required: false }
      ],
      razorpay: [
        { name: "keyId", label: "Key ID", secret: false, required: true },
        { name: "keySecret", label: "Key Secret", secret: true, required: true },
        { name: "webhookSecret", label: "Webhook Secret", secret: true, required: false }
      ],
      ai_assistant: [
        { name: "provider", label: "Provider (anthropic or openai)", secret: false, required: true },
        { name: "apiKey", label: "API Key", secret: true, required: true },
        { name: "model", label: "Model", secret: false, required: false },
        { name: "systemPrompt", label: "System Prompt", secret: false, required: false }
      ]
    };
    integrationSettingsService = {
      /** Decrypted config for provider, or null if not configured/inactive/unreadable. */
      async getConfig(db, provider) {
        const saved = await this.getSavedConfig(db, provider);
        if (saved !== void 0) return saved;
        return envWhatsAppConfig(provider);
      },
      /** undefined = nothing saved and active; null = saved but unreadable. */
      async getSavedConfig(db, provider) {
        if (!isCredentialEncryptionEnabled()) return void 0;
        const row = await db.query(
          "SELECT config_encrypted, is_active FROM integration_settings WHERE provider = $1",
          [provider]
        );
        if (!row.rows[0] || !row.rows[0].is_active) return void 0;
        try {
          return decryptJson(row.rows[0].config_encrypted);
        } catch (err) {
          logger_default.error({ err, provider }, "Failed to decrypt integration config");
          return null;
        }
      },
      async upsertConfig(db, provider, config2, userId) {
        const encrypted = encryptJson(config2);
        await db.query(
          `INSERT INTO integration_settings (provider, config_encrypted, is_active, updated_by, updated_at)
       VALUES ($1,$2,true,$3,now())
       ON CONFLICT (provider) DO UPDATE
         SET config_encrypted = $2, is_active = true, updated_by = $3, updated_at = now()`,
          [provider, encrypted, userId ?? null]
        );
      },
      async setActive(db, provider, isActive) {
        await db.query("UPDATE integration_settings SET is_active = $2 WHERE provider = $1", [provider, isActive]);
      },
      async remove(db, provider) {
        await db.query("DELETE FROM integration_settings WHERE provider = $1", [provider]);
      },
      /** Status + masked field previews for every provider — safe to send to the client. */
      async listStatus(db) {
        const rows = await db.query(
          "SELECT provider, is_active, updated_at FROM integration_settings"
        );
        const byProvider = new Map(rows.rows.map((r) => [r.provider, r]));
        return Object.keys(PROVIDER_SCHEMAS).map((provider) => {
          const saved = byProvider.get(provider);
          const usesGlobalFallback = !saved && hasGlobalFallback(provider);
          return {
            provider,
            fields: PROVIDER_SCHEMAS[provider],
            configured: !!saved,
            isActive: saved?.is_active ?? false,
            updatedAt: saved?.updated_at ?? null,
            usesGlobalFallback,
            encryptionAvailable: isCredentialEncryptionEnabled()
          };
        });
      },
      /** Masked field values for one provider (never returns full secrets). */
      async getMasked(db, provider) {
        const config2 = await this.getSavedConfig(db, provider);
        if (!config2) return null;
        const fields = PROVIDER_SCHEMAS[provider];
        return Object.fromEntries(
          fields.map((f) => [f.name, f.secret ? mask(String(config2[f.name] ?? "")) : config2[f.name] ?? ""])
        );
      },
      async testConnection(provider, config2) {
        try {
          switch (provider) {
            case "meta_whatsapp": {
              const version = config2["apiVersion"] || "v19.0";
              const res = await axios3.get(
                `https://graph.facebook.com/${version}/${config2["phoneNumberId"]}`,
                { headers: { Authorization: `Bearer ${config2["accessToken"]}` }, timeout: 8e3 }
              );
              return { ok: true, message: `Connected \u2014 display number: ${res.data?.display_phone_number ?? "unknown"}` };
            }
            case "sendgrid_email": {
              await axios3.get("https://api.sendgrid.com/v3/scopes", {
                headers: { Authorization: `Bearer ${config2["apiKey"]}` },
                timeout: 8e3
              });
              return { ok: true, message: "SendGrid API key is valid" };
            }
            case "msg91_sms": {
              const res = await axios3.get("https://api.msg91.com/api/v5/user/get-balance", {
                headers: { authkey: config2["authKey"] },
                timeout: 8e3
              });
              if (res.data?.type === "error") return { ok: false, message: res.data?.message ?? "Msg91 rejected the key" };
              return { ok: true, message: "Msg91 auth key is valid" };
            }
            case "exotel_ivr": {
              await axios3.get(
                `https://${config2["apiKey"]}:${config2["apiToken"]}@${config2["subdomain"] || "api.exotel.com"}/v1/Accounts/${config2["sid"]}.json`,
                { timeout: 8e3 }
              );
              return { ok: true, message: "Exotel credentials are valid" };
            }
            case "twilio_whatsapp": {
              const twilio2 = (await import("twilio")).default;
              const client = twilio2(config2["accountSid"], config2["authToken"]);
              await client.api.v2010.accounts(config2["accountSid"] ?? "").fetch();
              return { ok: true, message: "Twilio credentials are valid" };
            }
            case "razorpay": {
              const cred = Buffer.from(`${config2["keyId"]}:${config2["keySecret"]}`).toString("base64");
              await axios3.get("https://api.razorpay.com/v1/payments?count=1", {
                headers: { Authorization: `Basic ${cred}` },
                timeout: 8e3
              });
              return { ok: true, message: "Razorpay credentials are valid" };
            }
            case "ai_assistant": {
              const provider2 = config2["provider"] || "anthropic";
              if (provider2 === "anthropic") {
                const res = await axios3.post(
                  "https://api.anthropic.com/v1/messages",
                  { model: config2["model"] || "claude-3-5-haiku-20241022", max_tokens: 8, messages: [{ role: "user", content: "hi" }] },
                  { headers: { "x-api-key": config2["apiKey"], "anthropic-version": "2023-06-01", "Content-Type": "application/json" }, timeout: 8e3 }
                );
                return { ok: true, message: `Anthropic key is valid (${res.data?.model ?? "ok"})` };
              }
              if (provider2 === "openai") {
                const res = await axios3.post(
                  "https://api.openai.com/v1/chat/completions",
                  { model: config2["model"] || "gpt-4o-mini", max_tokens: 8, messages: [{ role: "user", content: "hi" }] },
                  { headers: { Authorization: `Bearer ${config2["apiKey"]}`, "Content-Type": "application/json" }, timeout: 8e3 }
                );
                return { ok: true, message: `OpenAI key is valid (${res.data?.model ?? "ok"})` };
              }
              return { ok: false, message: `Unknown AI provider: ${provider2}` };
            }
          }
        } catch (err) {
          const detail = err?.response?.data?.error?.message ?? err?.response?.data?.message ?? err?.message ?? "Unknown error";
          return { ok: false, message: String(detail) };
        }
        return { ok: false, message: "Unknown provider" };
      }
    };
  }
});

// server/multitenant/services/leadScoringService.ts
var leadScoringService_exports = {};
__export(leadScoringService_exports, {
  leadScoringService: () => leadScoringService
});
var leadScoringService;
var init_leadScoringService = __esm({
  "server/multitenant/services/leadScoringService.ts"() {
    "use strict";
    leadScoringService = {
      calculateInitial(data) {
        let score = 0;
        const sourceScores = {
          walk_in: 25,
          referral: 25,
          meta_ads: 20,
          phone: 20,
          website: 15,
          excel_import: 10,
          manual: 5
        };
        score += sourceScores[data.source ?? "manual"] ?? 5;
        if (data.email) score += 4;
        if (data.city) score += 3;
        if (data.qualification) score += 3;
        return Math.min(score, 100);
      },
      async recalculate(db, leadId) {
        const [lead, comms, history] = await Promise.all([
          db.query("SELECT * FROM leads WHERE id = $1", [leadId]),
          db.query(
            "SELECT channel, status, created_at FROM communication_logs WHERE lead_id = $1 ORDER BY created_at ASC",
            [leadId]
          ),
          db.query(
            "SELECT to_stage, changed_at FROM lead_stage_history WHERE lead_id = $1 ORDER BY changed_at ASC",
            [leadId]
          )
        ]);
        if (!lead.rows[0]) return 0;
        const l = lead.rows[0];
        let score = leadScoringService.calculateInitial(l);
        const firstContact = comms.rows.find((c) => c.direction !== "inbound");
        if (firstContact) {
          const diffH = (new Date(firstContact.created_at).getTime() - new Date(l.created_at).getTime()) / 36e5;
          if (diffH <= 1) score += 20;
          else if (diffH <= 4) score += 15;
          else if (diffH <= 24) score += 10;
        }
        const hasReplied = comms.rows.some((c) => c.direction === "inbound");
        if (hasReplied) score += 15;
        const hasEmailOpen = comms.rows.some((c) => c.channel === "email" && c.status === "read");
        if (hasEmailOpen) score += 5;
        const attendedDemo = history.rows.some((h3) => h3.to_stage === "demo");
        if (attendedDemo) score += 25;
        const stageOrder = ["new", "contacted", "qualified", "demo", "interested", "payment", "admitted"];
        const maxStageIdx = history.rows.length > 0 ? Math.max(...history.rows.map((h3) => stageOrder.indexOf(h3.to_stage))) : -1;
        score += Math.min(Math.max(maxStageIdx, 0) * 5, 20);
        if (l.last_contacted_at) {
          const diffDays = (Date.now() - new Date(l.last_contacted_at).getTime()) / 864e5;
          if (diffDays <= 3) score += 10;
          else if (diffDays <= 7) score += 5;
        }
        score = Math.min(score, 100);
        await db.query("UPDATE leads SET lead_score = $1, updated_at = now() WHERE id = $2", [
          score,
          leadId
        ]);
        return score;
      },
      getLabel(score) {
        if (score <= 30) return "cold";
        if (score <= 60) return "warm";
        if (score <= 80) return "hot";
        return "very_hot";
      }
    };
  }
});

// server/multitenant/services/outreach/util.ts
function iso(value) {
  if (!value) return null;
  const d = new Date(value);
  return new Date(d.getTime() + 330 * 6e4).toISOString().replace(/\.\d{3}Z$/, "+05:30");
}
function toE164(raw) {
  const cleaned = raw.trim().replace(/[\s\-().]/g, "");
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) return cleaned;
  if (/^00[1-9]\d{7,14}$/.test(cleaned)) return `+${cleaned.slice(2)}`;
  if (/^[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^0[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned.slice(1)}`;
  if (/^91[6-9]\d{9}$/.test(cleaned)) return `+${cleaned}`;
  return null;
}
function phoneKey(raw) {
  const digits = (raw ?? "").replace(/\D/g, "");
  return digits.length >= 8 ? digits.slice(-10) : null;
}
var ApiError, BUSINESS_TZ, sqlPhoneKey;
var init_util = __esm({
  "server/multitenant/services/outreach/util.ts"() {
    "use strict";
    ApiError = class extends Error {
      constructor(status, code, message, extra) {
        super(message);
        this.status = status;
        this.code = code;
        this.extra = extra;
      }
    };
    BUSINESS_TZ = "Asia/Kolkata";
    sqlPhoneKey = (col) => `right(regexp_replace(coalesce(${col},''), '\\D', '', 'g'), 10)`;
  }
});

// server/multitenant/services/outreach/audit.ts
async function audit(db, actor, action, entityType, entityId, details = {}) {
  await db.query(
    `INSERT INTO audit_logs (actor_type, actor_id, actor_name, action, entity_type, entity_id, details)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [actor.type, actor.id, actor.name, action, entityType, entityId, JSON.stringify(details)]
  );
}
async function userActor(db, userId) {
  const r = await db.query("SELECT username FROM users WHERE id = $1", [userId]);
  return { type: "user", id: userId, name: r.rows[0]?.username ?? userId };
}
var SYSTEM_ACTOR, actorLabel;
var init_audit = __esm({
  "server/multitenant/services/outreach/audit.ts"() {
    "use strict";
    SYSTEM_ACTOR = { type: "system", id: null, name: "system" };
    actorLabel = (a) => `${a.type}:${a.name}`;
  }
});

// server/multitenant/services/outreach/contactGuard.ts
async function suppressionReason(db, to, automated) {
  const conditions = [];
  const params = [];
  if (to.leadId) {
    params.push(to.leadId);
    conditions.push(`id = $${params.length}`);
  }
  const key = phoneKey(to.phone);
  if (key) {
    params.push(key);
    conditions.push(`${sqlPhoneKey("phone")} = $${params.length}`, `${sqlPhoneKey("whatsapp_number")} = $${params.length}`);
  }
  if (to.email?.trim()) {
    params.push(to.email.trim());
    conditions.push(`lower(email) = lower($${params.length})`);
  }
  if (!conditions.length) return null;
  const r = await db.query(
    `SELECT bool_or(do_not_contact) AS dnc, bool_or(opt_out) AS opt_out, bool_or(auto_messaging_blocked) AS auto_blocked
     FROM leads WHERE ${conditions.join(" OR ")}`,
    params
  );
  const row = r.rows[0];
  if (row?.opt_out) return "opt_out";
  if (row?.dnc) return "do_not_contact";
  if (automated && row?.auto_blocked) return "auto_messaging_blocked";
  return null;
}
async function assertContactable(db, to, automated) {
  const reason = await suppressionReason(db, to, automated);
  if (reason) {
    throw Object.assign(new Error(`Message blocked: recipient is marked ${reason}`), { status: 403 });
  }
}
var init_contactGuard = __esm({
  "server/multitenant/services/outreach/contactGuard.ts"() {
    "use strict";
    init_util();
  }
});

// server/multitenant/services/outreach/stages.ts
async function enableOutreach(db) {
  await db.query("UPDATE outreach_settings SET is_enabled = TRUE WHERE id = 1 AND NOT is_enabled");
  await db.query(
    `INSERT INTO pipeline_stages (key, label, sort_order, is_won, is_lost, color) VALUES
       ('replied',        'Replied',        2,  false, false, '#06b6d4'),
       ('demo_done',      'Demo Done',      4,  false, false, '#d97706'),
       ('quotation_sent', 'Quotation Sent', 5,  false, false, '#ea580c'),
       ('not_interested', 'Not Interested', 9,  false, true,  '#94a3b8'),
       ('do_not_contact', 'Do Not Contact', 10, false, true,  '#7f1d1d')
     ON CONFLICT (key) DO NOTHING`
  );
}
async function getSettings(db) {
  const r = await db.query("SELECT * FROM outreach_settings WHERE id = 1");
  return r.rows[0];
}
var API_STAGES, ALIASES, REVERSE, toStageKey, toApiStage;
var init_stages = __esm({
  "server/multitenant/services/outreach/stages.ts"() {
    "use strict";
    API_STAGES = [
      "new_lead",
      "contacted",
      "replied",
      "demo_booked",
      "demo_done",
      "quotation_sent",
      "won",
      "lost",
      "not_interested",
      "do_not_contact"
    ];
    ALIASES = { new_lead: "new", demo_booked: "demo", won: "admitted" };
    REVERSE = Object.fromEntries(Object.entries(ALIASES).map(([api, key]) => [key, api]));
    toStageKey = (apiStage) => ALIASES[apiStage] ?? apiStage;
    toApiStage = (key) => REVERSE[key] ?? key;
  }
});

// server/multitenant/services/notificationService.ts
var notificationService_exports = {};
__export(notificationService_exports, {
  notificationService: () => notificationService
});
async function getWebPush() {
  if (webpush) return webpush;
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return null;
  try {
    webpush = await import("web-push");
    webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
    return webpush;
  } catch {
    return null;
  }
}
async function sendPushToUser(db, userId, title, body, leadId) {
  const wp = await getWebPush();
  if (!wp) return;
  const subs = await db.query(
    "SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1",
    [userId]
  );
  const payload = JSON.stringify({
    title,
    body: body ?? "",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    data: { url: leadId ? `/leads/${leadId}` : "/" }
  });
  for (const sub of subs.rows) {
    try {
      await wp.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload
      );
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) {
        await db.query("DELETE FROM push_subscriptions WHERE id = $1", [sub.id]);
      } else {
        logger_default.warn({ err, endpoint: sub.endpoint }, "Push send failed");
      }
    }
  }
}
var webpush, notificationService;
var init_notificationService = __esm({
  "server/multitenant/services/notificationService.ts"() {
    "use strict";
    init_env();
    init_ioRegistry();
    init_logger();
    webpush = null;
    notificationService = {
      async create(db, ioOverride, tenantId, payload) {
        const result = await db.query(
          `INSERT INTO notifications (user_id, type, title, body, lead_id, task_id)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
          [
            payload.userId,
            payload.type,
            payload.title,
            payload.body ?? null,
            payload.leadId ?? null,
            payload.taskId ?? null
          ]
        );
        const io = ioOverride ?? getIo();
        if (io) {
          io.to(`user:${payload.userId}`).emit("notification", {
            id: result.rows[0].id,
            type: payload.type,
            title: payload.title,
            body: payload.body,
            leadId: payload.leadId,
            taskId: payload.taskId
          });
        }
        sendPushToUser(db, payload.userId, payload.title, payload.body, payload.leadId).catch(() => {
        });
        return result.rows[0].id;
      },
      async notify(db, tenantId, userId, type, title, opts) {
        return notificationService.create(db, null, tenantId, {
          userId,
          type,
          title,
          ...opts
        });
      },
      async notifyUser(db, io, tenantId, userId, type, title, opts) {
        return notificationService.create(db, io, tenantId, {
          userId,
          type,
          title,
          ...opts
        });
      },
      async notifyRole(db, io, tenantId, role, type, title, opts) {
        const users2 = await db.query(
          "SELECT id FROM users WHERE role = $1 AND is_active = TRUE",
          [role]
        );
        for (const u of users2.rows) {
          await notificationService.create(db, io, tenantId, {
            userId: u.id,
            type,
            title,
            ...opts
          });
        }
      }
    };
  }
});

// server/multitenant/services/outreach/report.ts
async function once(db, key) {
  const r = await db.query("INSERT INTO trigger_log (key) VALUES ($1) ON CONFLICT DO NOTHING", [key]);
  return !!r.rowCount;
}
async function notifyAdmins(db, tenantId, type, title, body) {
  const admins = await db.query("SELECT id FROM users WHERE role IN ('admin','manager') AND is_active");
  for (const u of admins.rows) await notificationService.notify(db, tenantId, u.id, type, title.slice(0, 300), { body });
}
async function todaySummary(db) {
  const today = `(now() AT TIME ZONE '${BUSINESS_TZ}')::date`;
  const day = (col) => `(${col} AT TIME ZONE '${BUSINESS_TZ}')::date = ${today}`;
  const [m, l, hot, waiting] = await Promise.all([
    db.query(
      `SELECT count(*) FILTER (WHERE sent_at IS NOT NULL AND ${day("sent_at")} AND NOT simulated)::int AS sent,
              count(*) FILTER (WHERE delivered_at IS NOT NULL AND ${day("delivered_at")})::int AS delivered,
              count(*) FILTER (WHERE status='failed' AND ${day("updated_at")})::int AS failed
       FROM outreach_messages`
    ),
    db.query(
      `SELECT count(*) FILTER (WHERE ${day("created_at")})::int AS new_leads,
              count(*) FILTER (WHERE last_reply_at IS NOT NULL AND ${day("last_reply_at")})::int AS replied,
              count(*) FILTER (WHERE admitted_at IS NOT NULL AND ${day("admitted_at")})::int AS won
       FROM leads`
    ),
    db.query(
      `SELECT id, full_name, company_name, phone, reply_intent, last_reply_at FROM leads
       WHERE reply_intent IN ('demo','price','interested') AND stage NOT IN ('admitted','lost','do_not_contact','not_interested')
         AND last_reply_at > now() - interval '7 days'
       ORDER BY last_reply_at DESC LIMIT 20`
    ),
    db.query(
      `SELECT count(*) FILTER (WHERE status='pending_approval')::int AS to_approve,
              count(*) FILTER (WHERE status='approved')::int AS waiting
       FROM outreach_messages`
    )
  ]);
  return { ...m.rows[0], ...l.rows[0], ...waiting.rows[0], call_now: hot.rows };
}
async function dailyReport(db, tenantId, now = /* @__PURE__ */ new Date()) {
  const local = new Date(now.getTime() + 330 * 6e4);
  if (local.getUTCHours() < 18) return false;
  const date2 = local.toISOString().slice(0, 10);
  if (!await once(db, `daily-report:${date2}`)) return false;
  const s = await todaySummary(db);
  await db.query("INSERT INTO daily_reports (report_date, data) VALUES ($1,$2) ON CONFLICT DO NOTHING", [date2, JSON.stringify(s)]);
  await notifyAdmins(
    db,
    tenantId,
    "daily_report",
    `Today: ${s.sent} sent, ${s.replied} replied, ${s.won} won, ${s.failed} failed, ${s.call_now.length} to call`
  );
  return true;
}
async function alertDeliveryFailure(db, tenantId, reason) {
  if (!/\b131042\b|payment/i.test(reason)) return;
  if (!await once(db, `alert-payment:${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}`)) return;
  await notifyAdmins(db, tenantId, "alert", "WhatsApp messages are failing: check the payment method in Meta", reason);
}
var init_report = __esm({
  "server/multitenant/services/outreach/report.ts"() {
    "use strict";
    init_notificationService();
    init_util();
  }
});

// server/multitenant/queues/redisClient.ts
import { Redis } from "ioredis";
import { createConnection } from "net";
async function probeRedis() {
  const url = new URL(env.REDIS_URL.replace("redis://", "http://"));
  const host = url.hostname;
  const port = parseInt(url.port || "6379", 10);
  return new Promise((resolve) => {
    const socket = createConnection({ host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      resolve(false);
    }, 2e3);
    socket.once("connect", () => {
      clearTimeout(timer);
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => {
      clearTimeout(timer);
      resolve(false);
    });
  });
}
function getRedisConnection() {
  if (!_connection) {
    _connection = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null
    });
  }
  return _connection;
}
var _connection, nullQueue;
var init_redisClient = __esm({
  "server/multitenant/queues/redisClient.ts"() {
    "use strict";
    init_env();
    _connection = null;
    nullQueue = {
      add: async () => null,
      addBulk: async () => [],
      upsertJobScheduler: async () => null
    };
  }
});

// server/multitenant/services/webhookDelivery.ts
import crypto3 from "crypto";
import axios4 from "axios";
async function deliverWebhook(job, attempt, isFinal) {
  const { tenantId, deliveryId, targetUrl, secret, eventType, payload } = job;
  const db = await getPool(tenantId);
  const body = JSON.stringify(eventType.includes(".") ? payload : { event: eventType, data: payload, timestamp: (/* @__PURE__ */ new Date()).toISOString() });
  const signature = crypto3.createHmac("sha256", secret).update(body).digest("hex");
  let status = null;
  let responseBody = "";
  try {
    const res = await axios4.post(targetUrl, body, {
      headers: {
        "Content-Type": "application/json",
        "X-CRM-Signature": `sha256=${signature}`,
        "X-CRM-Event": eventType
      },
      timeout: 1e4,
      validateStatus: () => true
    });
    status = res.status;
    responseBody = String(res.data ?? "").slice(0, 2e3);
  } catch (err) {
    responseBody = String(err.message ?? "Delivery failed").slice(0, 500);
  }
  const ok2 = status !== null && status >= 200 && status < 300;
  await db.query(
    `UPDATE webhook_deliveries
     SET status = $1, response_status = $2, response_body = $3, attempt = $4,
         delivered_at = CASE WHEN $1 = 'success' THEN now() ELSE delivered_at END
     WHERE id = $5`,
    [ok2 ? "success" : isFinal ? "failed" : "pending", status, responseBody, attempt, deliveryId]
  );
  if (!ok2) throw new Error(`Webhook delivery failed: ${status ?? responseBody}`);
  logger_default.debug({ deliveryId, tenantId, eventType }, "Webhook delivered");
}
var init_webhookDelivery = __esm({
  "server/multitenant/services/webhookDelivery.ts"() {
    "use strict";
    init_dbPool();
    init_logger();
  }
});

// server/multitenant/queues/webhookQueue.ts
import { Queue } from "bullmq";
function setWebhookRedisAvailable(v) {
  _redisAvailable = v;
}
function getWebhookQueue() {
  if (!_queue) {
    _queue = new Queue("crm-webhook-delivery", {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: "exponential", delay: 5e3 },
        removeOnComplete: { count: 1e3 },
        removeOnFail: { count: 500 }
      }
    });
  }
  return _queue;
}
var _redisAvailable, _queue, webhookQueue;
var init_webhookQueue = __esm({
  "server/multitenant/queues/webhookQueue.ts"() {
    "use strict";
    init_redisClient();
    init_webhookDelivery();
    _redisAvailable = false;
    _queue = null;
    webhookQueue = {
      add: async (...args) => {
        if (!_redisAvailable) {
          void deliverWebhook(args[1], 1, true).catch(() => {
          });
          return null;
        }
        return getWebhookQueue().add(...args);
      }
    };
  }
});

// server/multitenant/services/webhookDispatchService.ts
import crypto4 from "crypto";
var webhookDispatchService;
var init_webhookDispatchService = __esm({
  "server/multitenant/services/webhookDispatchService.ts"() {
    "use strict";
    init_webhookQueue();
    init_logger();
    webhookDispatchService = {
      /** Enqueues a signed delivery for every active subscription matching this event type. */
      async dispatch(db, tenantId, eventType, payload) {
        const subs = await db.query(
          "SELECT id, target_url, secret FROM webhook_subscriptions WHERE is_active = TRUE AND $1 = ANY(event_types)",
          [eventType]
        );
        if (!subs.rows.length) return;
        for (const sub of subs.rows) {
          const delivery = await db.query(
            `INSERT INTO webhook_deliveries (subscription_id, target_url, event_type, payload, status)
         VALUES ($1,$2,$3,$4,'pending') RETURNING id`,
            [sub.id, sub.target_url, eventType, JSON.stringify(payload)]
          );
          await webhookQueue.add("deliver", {
            tenantId,
            deliveryId: delivery.rows[0].id,
            targetUrl: sub.target_url,
            secret: sub.secret,
            eventType,
            payload
          });
        }
        logger_default.debug({ tenantId, eventType, count: subs.rows.length }, "Webhook deliveries enqueued");
      },
      /** Ad-hoc one-off delivery for a "webhook" automation-rule action (no persisted subscription). */
      async dispatchAdHoc(db, tenantId, targetUrl, eventType, payload) {
        const secret = crypto4.randomBytes(32).toString("hex");
        const delivery = await db.query(
          `INSERT INTO webhook_deliveries (subscription_id, target_url, event_type, payload, status)
       VALUES (NULL,$1,$2,$3,'pending') RETURNING id`,
          [targetUrl, eventType, JSON.stringify(payload)]
        );
        await webhookQueue.add("deliver", {
          tenantId,
          deliveryId: delivery.rows[0].id,
          targetUrl,
          secret,
          eventType,
          payload
        });
      }
    };
  }
});

// server/multitenant/services/outreach/events.ts
import crypto5 from "crypto";
function emitEvent(db, tenantId, eventType, ids) {
  webhookDispatchService.dispatch(db, tenantId, eventType, {
    event_id: crypto5.randomUUID(),
    event_type: eventType,
    occurred_at: iso(/* @__PURE__ */ new Date()),
    ...ids
  }).catch((err) => logger_default.warn({ err, tenantId, eventType }, "Outreach webhook dispatch failed"));
}
var OUTREACH_EVENTS;
var init_events = __esm({
  "server/multitenant/services/outreach/events.ts"() {
    "use strict";
    init_webhookDispatchService();
    init_util();
    init_logger();
    OUTREACH_EVENTS = [
      "lead.created",
      "lead.updated",
      "lead.stage_changed",
      "message.approved",
      "message.sent",
      "message.delivered",
      "message.failed",
      "message.reply_received",
      "task.due",
      "task.completed"
    ];
  }
});

// server/multitenant/services/outreach/templates.ts
async function approvedTemplate(db, by) {
  const [where2, params] = by.id ? ["id = $1", [by.id]] : by.name ? ["meta_template_name = $1 AND meta_language = $2", [by.name, by.language ?? "en"]] : ["trigger_event = $1", [by.trigger ?? ""]];
  const r = await db.query(`SELECT * FROM message_templates WHERE ${APPROVED} AND ${where2} ORDER BY approved_at DESC LIMIT 1`, params);
  return r.rows[0] ?? null;
}
function variableNames(body) {
  const names = [...new Set([...body.matchAll(PLACEHOLDER)].map((m) => m[1]))];
  return names.every((n) => /^\d+$/.test(n)) ? names.sort((a, b) => Number(a) - Number(b)) : names;
}
function render(text3, values) {
  return text3.replace(PLACEHOLDER, (m, name) => values[name] ?? m);
}
function preview(t, variables) {
  const values = Object.fromEntries(variableNames(t.body).map((n, i) => [n, variables[i] ?? `{{${n}}}`]));
  return [t.meta_header, render(t.body, values), t.meta_footer].filter(Boolean).join("\n\n");
}
function leadValues(lead, extra = {}) {
  const name = lead.company_name || lead.full_name;
  const product = lead.product_interest || "our software";
  return {
    "1": name,
    name,
    fullName: lead.full_name,
    full_name: lead.full_name,
    customer_name: name,
    companyName: name,
    company: name,
    product,
    productName: product,
    courseName: product,
    ...extra
  };
}
var PLACEHOLDER, APPROVED;
var init_templates = __esm({
  "server/multitenant/services/outreach/templates.ts"() {
    "use strict";
    PLACEHOLDER = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;
    APPROVED = `channel = 'whatsapp' AND is_active AND approval_status = 'approved' AND meta_template_id IS NOT NULL`;
  }
});

// server/multitenant/services/outreach/schedule.ts
function withinSendingHours(h3, at = /* @__PURE__ */ new Date()) {
  const local = new Date(at.getTime() + OFFSET);
  if (!h3.send_sundays && local.getUTCDay() === 0) return false;
  return local.getUTCHours() >= h3.send_start_hour && local.getUTCHours() < h3.send_end_hour;
}
function nextSendingTime(h3, from = /* @__PURE__ */ new Date()) {
  if (withinSendingHours(h3, from)) return from;
  const local = new Date(from.getTime() + OFFSET);
  for (let day = 0; day <= 8; day++) {
    const open = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + day, h3.send_start_hour));
    const at = new Date(open.getTime() - OFFSET);
    if (at > from && withinSendingHours(h3, at)) return at;
  }
  return new Date(from.getTime() + 24 * 36e5);
}
var OFFSET;
var init_schedule = __esm({
  "server/multitenant/services/outreach/schedule.ts"() {
    "use strict";
    OFFSET = 330 * 6e4;
  }
});

// server/multitenant/lib/socketEmitter.ts
function emitToTenant(tenantId, event, payload) {
  const io = getIo();
  if (!io) return;
  io.to(`tenant:${tenantId}`).emit(event, payload);
}
var init_socketEmitter = __esm({
  "server/multitenant/lib/socketEmitter.ts"() {
    "use strict";
    init_ioRegistry();
  }
});

// server/multitenant/services/outreach/leadApiService.ts
import { z as z3 } from "zod";
function serializeLead(r) {
  return {
    id: r.id,
    lead_no: r.lead_no,
    company_name: r.company_name,
    contact_name: r.contact_name ?? (r.company_name === r.full_name ? null : r.full_name),
    phone: r.phone,
    whatsapp_number: r.whatsapp_number,
    email: r.email,
    city: r.city,
    address: r.address,
    product_interest: r.product_interest,
    lead_source: r.lead_source ?? r.source,
    priority: r.priority,
    stage: toApiStage(r.stage),
    tags: r.tags,
    current_software: r.current_software,
    counters_or_billing_systems: r.counters_or_billing_systems,
    main_problem: r.main_problem,
    demo_at: iso(r.demo_at),
    quotation_amount: r.quotation_amount === null ? null : Number(r.quotation_amount),
    next_follow_up_at: iso(r.next_follow_up_at),
    do_not_contact: r.do_not_contact,
    opt_out: r.opt_out,
    is_test: r.is_test,
    notes: r.notes,
    source_url: r.source_url,
    assigned_to: r.assigned_to ?? null,
    created_at: iso(r.created_at),
    updated_at: iso(r.updated_at),
    last_contacted_at: iso(r.last_contacted_at),
    last_reply_at: iso(r.last_reply_at)
  };
}
async function inTransaction(db, fn) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
async function findDuplicate(client, lead) {
  const useWhatsapp = !!lead.whatsapp_number;
  const key = phoneKey(useWhatsapp ? lead.whatsapp_number : lead.phone);
  const second = (useWhatsapp ? lead.product_interest : lead.company_name) ?? "";
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`lead:${key}:${second.toLowerCase()}`]);
  const r = await client.query(
    useWhatsapp ? `SELECT id FROM leads WHERE (${sqlPhoneKey("whatsapp_number")} = $1 OR (whatsapp_number IS NULL AND ${sqlPhoneKey("phone")} = $1))
           AND lower(coalesce(product_interest,'')) = lower($2) ORDER BY created_at LIMIT 1` : `SELECT id FROM leads WHERE ${sqlPhoneKey("phone")} = $1
           AND lower(coalesce(company_name,'')) = lower($2) ORDER BY created_at LIMIT 1`,
    [key, second]
  );
  return r.rows[0]?.id ?? null;
}
async function cancelUnsent(client, leadId, reason) {
  await client.query(
    `UPDATE outreach_messages SET status = 'cancelled', error_message = $2, updated_at = now()
     WHERE lead_id = $1 AND status IN ('pending_approval','approved')`,
    [leadId, reason]
  );
}
async function resolveAssignee(client, value) {
  const r = await client.query(
    "SELECT id FROM users WHERE is_active AND (id::text = $1 OR lower(username) = lower($1))",
    [value]
  );
  if (!r.rows[0]) throw new ApiError(422, "UNKNOWN_ASSIGNEE", "assigned_to must be an active CRM user id or username");
  return r.rows[0].id;
}
async function create(db, tenantId, input, actor) {
  const lead = await inTransaction(db, async (client) => {
    const existing = await findDuplicate(client, input);
    if (existing) {
      throw new ApiError(409, "DUPLICATE_LEAD", "A matching lead already exists", { existing_lead_id: existing });
    }
    const dnc = input.do_not_contact === true || input.stage === "do_not_contact";
    const stage = dnc ? "do_not_contact" : toStageKey(input.stage ?? "new_lead");
    const values = {};
    for (const col of PLAIN_COLUMNS) {
      if (input[col] !== void 0 && input[col] !== null) values[col] = input[col];
    }
    if (input.assigned_to) values["assigned_to"] = await resolveAssignee(client, input.assigned_to);
    Object.assign(values, {
      full_name: input.contact_name || input.company_name,
      phone: input.phone ?? input.whatsapp_number,
      source: SOURCE_ENUM.includes(input.lead_source ?? "") ? input.lead_source : "manual",
      stage,
      do_not_contact: dnc,
      auto_messaging_blocked: true
    });
    const cols = Object.keys(values);
    const r = await client.query(
      `INSERT INTO leads (${cols.join(",")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(",")}) RETURNING *`,
      Object.values(values)
    );
    await client.query("INSERT INTO lead_stage_history (lead_id, to_stage, note) VALUES ($1,$2,$3)", [
      r.rows[0].id,
      stage,
      `Created by ${actorLabel(actor)}`
    ]);
    await audit(client, actor, "lead.created", "lead", r.rows[0].id);
    return r.rows[0];
  });
  emitEvent(db, tenantId, "lead.created", { lead_id: lead.id });
  emitToTenant(tenantId, "lead:created", { leadId: lead.id, leadNo: lead.lead_no });
  return serializeLead(lead);
}
async function update(db, tenantId, id, input, actor) {
  const { lead, fromStage, changed } = await inTransaction(db, async (client) => {
    const prev = (await client.query("SELECT * FROM leads WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!prev) throw new ApiError(404, "LEAD_NOT_FOUND", "Lead not found");
    const clearing = prev.opt_out && input.opt_out === false || prev.do_not_contact && input.do_not_contact === false;
    if (actor.type === "api_key" && clearing) {
      throw new ApiError(403, "CONSENT_CHANGE_FORBIDDEN", "do_not_contact and opt_out can only be cleared by a person in the CRM");
    }
    const values = {};
    for (const col of PLAIN_COLUMNS) {
      const v = input[col];
      if (v !== void 0) values[col] = v;
    }
    if (input.assigned_to !== void 0) {
      values["assigned_to"] = input.assigned_to ? await resolveAssignee(client, input.assigned_to) : null;
    }
    if (values["tags"] === null) values["tags"] = [];
    if (input.contact_name || input.company_name) {
      values["full_name"] = input.contact_name ?? prev.contact_name ?? input.company_name;
    }
    let stage = input.stage ? toStageKey(input.stage) : void 0;
    if (stage === "do_not_contact") values["do_not_contact"] = true;
    if (values["do_not_contact"] === true) stage = "do_not_contact";
    if (values["do_not_contact"] === false && prev.stage === "do_not_contact" && !stage) stage = "new";
    if (stage && stage !== prev.stage) values["stage"] = stage;
    const cols = Object.keys(values);
    const sets = [...cols.map((c, i) => `${c} = $${i + 2}`), "updated_at = now()"];
    if (values["stage"] === "admitted") sets.push("admitted_at = now()");
    const next = (await client.query(`UPDATE leads SET ${sets.join(", ")} WHERE id = $1 RETURNING *`, [id, ...Object.values(values)])).rows[0];
    if (values["stage"]) {
      await client.query(
        "INSERT INTO lead_stage_history (lead_id, from_stage, to_stage, changed_by, note) VALUES ($1,$2,$3,$4,$5)",
        [id, prev.stage, values["stage"], actor.type === "user" ? actor.id : null, `Changed by ${actorLabel(actor)}`]
      );
    }
    if (next.do_not_contact || next.opt_out) await cancelUnsent(client, id, "Lead marked do-not-contact / opted out");
    await audit(client, actor, "lead.updated", "lead", id, { fields: cols });
    return { lead: next, fromStage: prev.stage, changed: cols };
  });
  if (changed.length) emitEvent(db, tenantId, "lead.updated", { lead_id: id });
  if (changed.includes("stage")) {
    emitEvent(db, tenantId, "lead.stage_changed", { lead_id: id, from_stage: toApiStage(fromStage), to_stage: toApiStage(lead.stage) });
    emitToTenant(tenantId, "lead:stage_changed", { leadId: id, from: fromStage, to: lead.stage });
  }
  return serializeLead(lead);
}
async function mergeImport(db, tenantId, id, input, actor) {
  const { stage: _s, is_test: _t, do_not_contact, opt_out, ...rest } = input;
  const patch = Object.fromEntries(
    Object.entries(rest).filter(([, v]) => v !== null && v !== void 0 && v !== "")
  );
  if (do_not_contact) patch["do_not_contact"] = true;
  if (opt_out) patch["opt_out"] = true;
  return update(db, tenantId, id, patch, actor);
}
var dateTime, phone, text, leadFields, createLeadSchema, updateLeadSchema, SOURCE_ENUM, PLAIN_COLUMNS, leadApiService;
var init_leadApiService = __esm({
  "server/multitenant/services/outreach/leadApiService.ts"() {
    "use strict";
    init_util();
    init_audit();
    init_stages();
    init_events();
    init_socketEmitter();
    dateTime = z3.string().datetime({
      offset: true,
      message: "must be ISO 8601 with timezone, e.g. 2026-12-26T14:30:00+05:30"
    });
    phone = z3.string().transform((v, ctx) => {
      const out = toE164(v);
      if (!out) {
        ctx.addIssue({ code: "custom", message: "must be an international number, e.g. +918508716957" });
        return z3.NEVER;
      }
      return out;
    });
    text = (max) => z3.string().trim().max(max).nullish();
    leadFields = {
      company_name: text(200),
      contact_name: text(200),
      phone: phone.nullish(),
      whatsapp_number: phone.nullish(),
      email: z3.string().trim().email().max(150).nullish(),
      city: text(100),
      address: text(2e3),
      product_interest: text(150),
      lead_source: text(100),
      priority: z3.enum(["high", "medium", "low"]).optional(),
      stage: z3.enum(API_STAGES).optional(),
      tags: z3.array(z3.string().trim().min(1).max(50)).max(30).optional(),
      current_software: text(200),
      counters_or_billing_systems: z3.union([z3.string().trim().max(200), z3.number().transform(String)]).nullish(),
      main_problem: text(5e3),
      demo_at: dateTime.nullish(),
      quotation_amount: z3.number().nonnegative().max(9999999999).nullish(),
      next_follow_up_at: dateTime.nullish(),
      do_not_contact: z3.boolean().optional(),
      opt_out: z3.boolean().optional(),
      notes: text(1e4),
      source_url: z3.string().url().max(2e3).nullish(),
      assigned_to: text(150)
    };
    createLeadSchema = z3.object({ ...leadFields, is_test: z3.boolean().optional() }).strict().refine((l) => l.phone || l.whatsapp_number, { path: ["phone"], message: "phone or whatsapp_number is required" }).refine((l) => l.contact_name || l.company_name, { path: ["company_name"], message: "company_name or contact_name is required" });
    updateLeadSchema = z3.object(leadFields).strict().refine((l) => Object.keys(l).length > 0, { message: "no fields to update" }).refine((l) => l.phone !== null, { path: ["phone"], message: "phone cannot be removed" });
    SOURCE_ENUM = ["meta_ads", "website", "manual", "excel_import", "walk_in", "phone", "referral", "whatsapp"];
    PLAIN_COLUMNS = [
      "company_name",
      "contact_name",
      "phone",
      "whatsapp_number",
      "email",
      "city",
      "address",
      "product_interest",
      "lead_source",
      "priority",
      "tags",
      "current_software",
      "counters_or_billing_systems",
      "main_problem",
      "demo_at",
      "quotation_amount",
      "next_follow_up_at",
      "do_not_contact",
      "opt_out",
      "notes",
      "source_url",
      "is_test"
    ];
    leadApiService = { create, update, mergeImport };
  }
});

// server/multitenant/services/whatsappService.ts
import axios5 from "axios";
function requireSender(config2) {
  if (!config2?.phoneNumberId || !config2.accessToken) throw new Error("WhatsApp is not connected for this account");
  return { phoneNumberId: config2.phoneNumberId, accessToken: config2.accessToken };
}
var whatsappService;
var init_whatsappService = __esm({
  "server/multitenant/services/whatsappService.ts"() {
    "use strict";
    init_env();
    init_logger();
    whatsappService = {
      async sendText(phone2, body, config2) {
        const base = `https://graph.facebook.com/${config2?.apiVersion || env.META_API_VERSION}`;
        const { phoneNumberId, accessToken } = requireSender(config2);
        const res = await axios5.post(
          `${base}/${phoneNumberId}/messages`,
          {
            messaging_product: "whatsapp",
            to: phone2.replace(/\D/g, ""),
            type: "text",
            text: { body }
          },
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json"
            },
            timeout: 15e3
          }
        );
        const wamid = res.data?.messages?.[0]?.id;
        logger_default.debug({ phone: phone2, wamid }, "WhatsApp message sent");
        return wamid;
      },
      async sendTemplate(phone2, templateName, components, config2, language = "en") {
        const base = `https://graph.facebook.com/${config2?.apiVersion || env.META_API_VERSION}`;
        const { phoneNumberId, accessToken } = requireSender(config2);
        const res = await axios5.post(
          `${base}/${phoneNumberId}/messages`,
          {
            messaging_product: "whatsapp",
            to: phone2.replace(/\D/g, ""),
            type: "template",
            template: {
              name: templateName,
              language: { code: language },
              components
            }
          },
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json"
            },
            timeout: 15e3
          }
        );
        return res.data?.messages?.[0]?.id;
      },
      async verifyWebhookSignature(body, signature, config2) {
        const crypto13 = await import("crypto");
        const expected = `sha256=${crypto13.createHmac("sha256", config2?.appSecret || env.META_APP_SECRET || "").update(body).digest("hex")}`;
        return crypto13.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
      },
      async uploadMedia(buffer, mimeType, filename, config2) {
        const base = `https://graph.facebook.com/${config2?.apiVersion || env.META_API_VERSION}`;
        const { phoneNumberId, accessToken } = requireSender(config2);
        const form = new FormData();
        form.append("messaging_product", "whatsapp");
        form.append("type", mimeType);
        form.append("file", new Blob([new Uint8Array(buffer)], { type: mimeType }), filename || "file");
        const res = await fetch(`${base}/${phoneNumberId}/media`, {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}` },
          body: form
        });
        const data = await res.json();
        if (!res.ok || !data.id) {
          throw new Error(data.error?.message || "Failed to upload media to Meta");
        }
        return data.id;
      },
      async sendMedia(phone2, mediaType, mediaId, opts, config2) {
        const base = `https://graph.facebook.com/${config2?.apiVersion || env.META_API_VERSION}`;
        const { phoneNumberId, accessToken } = requireSender(config2);
        const mediaPayload = { id: mediaId };
        if (opts?.caption && mediaType !== "audio") mediaPayload.caption = opts.caption;
        if (mediaType === "document" && opts?.filename) mediaPayload.filename = opts.filename;
        const res = await axios5.post(
          `${base}/${phoneNumberId}/messages`,
          {
            messaging_product: "whatsapp",
            to: phone2.replace(/\D/g, ""),
            type: mediaType,
            [mediaType]: mediaPayload
          },
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json"
            },
            timeout: 15e3
          }
        );
        const wamid = res.data?.messages?.[0]?.id;
        logger_default.debug({ phone: phone2, mediaType, wamid }, "WhatsApp media sent");
        return wamid;
      }
    };
  }
});

// server/multitenant/services/outreach/messageService.ts
import crypto6 from "crypto";
import { z as z4 } from "zod";
function contentHash(m) {
  return crypto6.createHash("sha256").update(JSON.stringify([m.channel, m.template_name ?? null, m.template_variables ?? [], m.language, m.subject ?? null, m.body])).digest("hex");
}
function serializeMessage(r) {
  return {
    message_id: r.id,
    lead_id: r.lead_id,
    channel: r.channel,
    template_name: r.template_name,
    template_variables: r.template_variables,
    language: r.language,
    subject: r.subject,
    body: r.body,
    scheduled_for: iso(r.scheduled_for),
    status: r.status,
    simulated: r.simulated,
    created_by: r.created_by,
    created_at: iso(r.created_at),
    approved_by: r.approved_by,
    approved_at: iso(r.approved_at),
    sent_by: r.sent_by,
    sent_at: iso(r.sent_at),
    delivered_at: iso(r.delivered_at),
    read_at: iso(r.read_at),
    provider: r.provider,
    provider_message_id: r.provider_message_id,
    error_message: r.error_message,
    content_hash: contentHash(r)
  };
}
async function providerStatus(db) {
  const [wa, mail, sms] = await Promise.all([
    integrationSettingsService.getConfig(db, "meta_whatsapp"),
    integrationSettingsService.getConfig(db, "sendgrid_email"),
    integrationSettingsService.getConfig(db, "msg91_sms")
  ]);
  return {
    whatsapp: {
      provider: "Meta WhatsApp Business Cloud API",
      connected: !!(wa?.["accessToken"] && wa?.["phoneNumberId"])
    },
    email: { provider: "SendGrid", connected: !!(mail?.["apiKey"] || env.SENDGRID_API_KEY) },
    sms: { provider: "MSG91", connected: !!(sms?.["authKey"] || env.MSG91_AUTH_KEY) }
  };
}
async function deliver(db, msg, lead) {
  if (msg.channel === "whatsapp") {
    const config3 = await integrationSettingsService.getConfig(db, "meta_whatsapp") ?? void 0;
    const to = lead.whatsapp_number || lead.phone;
    if (msg.template_name) {
      const vars = msg.template_variables;
      const names = msg.param_names;
      const parameters = vars.map((v, i) => ({ type: "text", text: v, ...names ? { parameter_name: names[i] } : {} }));
      const components = vars.length ? [{ type: "body", parameters }] : [];
      return whatsappService.sendTemplate(to, msg.template_name, components, config3, msg.language);
    }
    return whatsappService.sendText(to, msg.body, config3);
  }
  if (msg.channel === "email") {
    const config3 = await integrationSettingsService.getConfig(db, "sendgrid_email") ?? void 0;
    const html = msg.body.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
    return emailService.send(lead.email, msg.subject, html, lead.full_name, config3);
  }
  const config2 = await integrationSettingsService.getConfig(db, "msg91_sms") ?? void 0;
  return smsService.send(lead.phone, msg.body, config2);
}
async function load(db, id) {
  if (!z4.string().uuid().safeParse(id).success) throw new ApiError(404, "MESSAGE_NOT_FOUND", "Message not found");
  const r = await db.query("SELECT *, updated_at::text AS version FROM outreach_messages WHERE id = $1", [id]);
  if (!r.rows[0]) throw new ApiError(404, "MESSAGE_NOT_FOUND", "Message not found");
  return r.rows[0];
}
async function draft(db, leadId, input, actor) {
  const lead = (await db.query("SELECT * FROM leads WHERE id = $1", [leadId])).rows[0];
  if (!lead) throw new ApiError(404, "LEAD_NOT_FOUND", "Lead not found");
  const blocked = await suppressionReason(db, { leadId, phone: lead.whatsapp_number || lead.phone, email: lead.email }, false);
  if (blocked) throw new ApiError(403, "LEAD_SUPPRESSED", `Lead cannot be messaged: ${blocked}`);
  let body = input.body;
  let paramNames = null;
  const template = input.channel === "whatsapp" && input.template_name ? await approvedTemplate(db, { name: input.template_name, language: input.language ?? "en" }) : null;
  if (input.channel === "whatsapp" && input.template_name && !template) {
    throw new ApiError(
      400,
      "TEMPLATE_NOT_APPROVED",
      `WhatsApp template "${input.template_name}" (${input.language ?? "en"}) is not approved by Meta`
    );
  }
  if (template) {
    const names = variableNames(template.body);
    const given = input.template_variables ?? [];
    if (given.length !== names.length) {
      throw new ApiError(400, "TEMPLATE_VARIABLES", `Template ${template.meta_template_name} needs ${names.length} value(s), got ${given.length}`);
    }
    body = preview(template, given);
    if (template.meta_named) paramNames = names;
  }
  const r = await db.query(
    `INSERT INTO outreach_messages (lead_id, channel, template_name, template_variables, language, subject, body, scheduled_for, created_by, param_names)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [
      leadId,
      input.channel,
      input.template_name || null,
      JSON.stringify(input.template_variables ?? []),
      input.language ?? "en",
      input.subject ?? null,
      body,
      input.scheduled_for ?? null,
      actorLabel(actor),
      paramNames ? JSON.stringify(paramNames) : null
    ]
  );
  await audit(db, actor, "message.drafted", "message", r.rows[0].id, { lead_id: leadId, channel: input.channel });
  return serializeMessage(r.rows[0]);
}
async function edit(db, id, input, actor) {
  const m = await load(db, id);
  const next = { ...m, ...Object.fromEntries(Object.entries(input).filter(([, v]) => v !== void 0)) };
  const r = await db.query(
    `UPDATE outreach_messages SET template_name=$2, template_variables=$3, language=$4, subject=$5, body=$6, scheduled_for=$7,
       status='pending_approval', approved_by=NULL, approved_at=NULL, content_hash=NULL, updated_at=now()
     WHERE id=$1 AND status IN ('pending_approval','approved') RETURNING *`,
    [id, next.template_name || null, JSON.stringify(next.template_variables), next.language, next.subject, next.body, next.scheduled_for]
  );
  if (!r.rows[0]) throw new ApiError(409, "INVALID_STATUS", `A ${m.status} message cannot be edited`);
  await audit(db, actor, "message.edited", "message", id);
  return serializeMessage(r.rows[0]);
}
async function approve(db, tenantId, id, actor, expectedHash) {
  const m = await load(db, id);
  if (expectedHash && expectedHash !== contentHash(m)) {
    throw new ApiError(409, "CONTENT_CHANGED", "The message changed since you reviewed it");
  }
  const r = await db.query(
    `UPDATE outreach_messages SET status='approved', approved_by=$2, approved_at=now(), content_hash=$3, updated_at=now()
     WHERE id=$1 AND status='pending_approval' AND updated_at::text = $4 RETURNING *`,
    [id, actorLabel(actor), contentHash(m), m.version]
  );
  if (!r.rows[0]) throw new ApiError(409, "INVALID_STATUS", `Only a pending_approval message can be approved (status is ${m.status})`);
  await audit(db, actor, "message.approved", "message", id, { content_hash: r.rows[0].content_hash });
  emitEvent(db, tenantId, "message.approved", { lead_id: m.lead_id, message_id: id });
  return serializeMessage(r.rows[0]);
}
async function close(db, id, to, actor) {
  const m = await load(db, id);
  const r = await db.query(
    `UPDATE outreach_messages SET status=$2, updated_at=now()
     WHERE id=$1 AND status IN ('pending_approval','approved') RETURNING *`,
    [id, to]
  );
  if (!r.rows[0]) throw new ApiError(409, "INVALID_STATUS", `A ${m.status} message cannot be ${to}`);
  await audit(db, actor, `message.${to}`, "message", id);
  return serializeMessage(r.rows[0]);
}
async function send(db, tenantId, id, actor) {
  await load(db, id);
  const settings = await getSettings(db);
  const providers = await providerStatus(db);
  const { msg, lead, simulated } = await inTransaction(db, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('outreach-send'))");
    const msg2 = (await client.query("SELECT * FROM outreach_messages WHERE id=$1 FOR UPDATE", [id])).rows[0];
    if (msg2.status !== "approved") {
      throw new ApiError(409, "NOT_APPROVED", `Only an approved message can be sent (status is ${msg2.status})`);
    }
    if (msg2.content_hash !== contentHash(msg2)) {
      throw new ApiError(409, "CONTENT_CHANGED", "Message differs from the approved version");
    }
    const channel = msg2.channel;
    const lead2 = (await client.query("SELECT * FROM leads WHERE id=$1", [msg2.lead_id])).rows[0];
    const destination = channel === "email" ? lead2.email : channel === "whatsapp" ? lead2.whatsapp_number || lead2.phone : lead2.phone;
    const blocked = await suppressionReason(client, {
      leadId: lead2.id,
      phone: channel === "email" ? null : destination,
      email: channel === "email" ? lead2.email : null
    }, msg2.origin !== "manual");
    if (blocked) throw new ApiError(403, "LEAD_SUPPRESSED", `Lead cannot be messaged: ${blocked}`);
    if (!destination) throw new ApiError(422, "NO_DESTINATION", `Lead has no ${channel === "email" ? "email address" : "number"}`);
    if (msg2.scheduled_for && new Date(msg2.scheduled_for) > /* @__PURE__ */ new Date()) {
      throw new ApiError(409, "NOT_DUE", `Message is scheduled for ${iso(msg2.scheduled_for)}`);
    }
    const simulated2 = settings.test_mode || lead2.is_test;
    if (!simulated2) {
      if (!settings.sending_enabled) throw new ApiError(403, "SENDING_DISABLED", "Outbound sending is switched off in CRM settings");
      if (!providers[channel].connected) throw new ApiError(503, "PROVIDER_NOT_CONNECTED", `No ${channel} provider is connected`);
      const sentToday = await client.query(
        `SELECT COUNT(*)::int AS n FROM outreach_messages
         WHERE NOT simulated AND status IN ('queued','sent','delivered','read','replied')
           AND (coalesce(sent_at, updated_at) AT TIME ZONE $1)::date = (now() AT TIME ZONE $1)::date`,
        [BUSINESS_TZ]
      );
      if (sentToday.rows[0].n >= settings.daily_message_limit) {
        throw new ApiError(429, "DAILY_LIMIT_REACHED", `Daily limit of ${settings.daily_message_limit} messages reached`);
      }
      if ((msg2.origin !== "manual" || actor.type !== "user") && !withinSendingHours(settings)) {
        throw new ApiError(
          409,
          "OUTSIDE_SENDING_HOURS",
          `Outside sending hours (${settings.send_start_hour}:00 to ${settings.send_end_hour}:00 India time)`
        );
      }
      if (msg2.origin !== "manual" && lead2.consent_status !== "opted_in") {
        throw new ApiError(403, "NO_CONSENT", "No consent recorded for automatic messages to this lead");
      }
      if (msg2.origin === "autopilot") {
        const auto = await client.query(
          `SELECT COUNT(*)::int AS n FROM outreach_messages
           WHERE origin='autopilot' AND NOT simulated AND sent_at IS NOT NULL
             AND (sent_at AT TIME ZONE $1)::date = (now() AT TIME ZONE $1)::date`,
          [BUSINESS_TZ]
        );
        if (auto.rows[0].n >= settings.auto_daily_limit) {
          throw new ApiError(429, "AUTO_LIMIT_REACHED", `Autopilot limit of ${settings.auto_daily_limit} a day reached`);
        }
      }
      const inWindow = lead2.last_reply_at && Date.now() - new Date(lead2.last_reply_at).getTime() < 24 * 36e5;
      if (channel === "whatsapp" && !msg2.template_name && !inWindow) {
        throw new ApiError(409, "TEMPLATE_REQUIRED", "Outside the 24-hour reply window WhatsApp only allows an approved template");
      }
    }
    await client.query(
      "UPDATE outreach_messages SET status='queued', simulated=$2, sent_by=$3, updated_at=now() WHERE id=$1",
      [id, simulated2, actorLabel(actor)]
    );
    return { msg: msg2, lead: lead2, simulated: simulated2 };
  });
  let providerId;
  try {
    providerId = simulated ? `sim_${crypto6.randomUUID()}` : await deliver(db, msg, lead);
  } catch (err) {
    const reason = String(
      err?.response?.data?.error?.message ?? err?.response?.data?.errors?.[0]?.message ?? err?.message ?? "Send failed"
    ).slice(0, 500);
    await db.query("UPDATE outreach_messages SET status='failed', error_message=$2, updated_at=now() WHERE id=$1", [id, reason]);
    await audit(db, actor, "message.failed", "message", id, { error: reason });
    emitEvent(db, tenantId, "message.failed", { lead_id: lead.id, message_id: id });
    throw new ApiError(502, "PROVIDER_ERROR", `Provider rejected the message: ${reason}`);
  }
  const sent = (await db.query(
    `UPDATE outreach_messages SET status='sent', sent_at=now(), provider=$2, provider_message_id=$3, updated_at=now()
     WHERE id=$1 RETURNING *`,
    [id, simulated ? "simulator" : PROVIDER_ID[msg.channel], providerId]
  )).rows[0];
  await audit(db, actor, "message.sent", "message", id, { simulated, provider_message_id: providerId });
  emitEvent(db, tenantId, "message.sent", { lead_id: lead.id, message_id: id, simulated });
  if (!simulated || lead.is_test) {
    try {
      await db.query(
        `INSERT INTO communication_logs (lead_id, channel, direction, status, subject, body, sent_at, external_message_id)
         VALUES ($1,$2,'outbound','sent',$3,$4,now(),$5)`,
        [lead.id, msg.channel, msg.subject, simulated ? `[TEST - not delivered] ${msg.body}` : msg.body, providerId]
      );
      await db.query("UPDATE leads SET last_contacted_at=now(), updated_at=now() WHERE id=$1", [lead.id]);
      const moved = await db.query("UPDATE leads SET stage='contacted' WHERE id=$1 AND stage='new' RETURNING id", [lead.id]);
      if (moved.rows[0]) {
        await db.query(
          "INSERT INTO lead_stage_history (lead_id, from_stage, to_stage, note) VALUES ($1,'new','contacted','Outreach message sent')",
          [lead.id]
        );
        emitEvent(db, tenantId, "lead.stage_changed", { lead_id: lead.id, from_stage: "new_lead", to_stage: "contacted" });
      }
      emitToTenant(tenantId, "message:delivered", { leadId: lead.id, messageId: providerId });
    } catch (err) {
      logger_default.error({ err, tenantId, messageId: id }, "Message sent but lead bookkeeping failed");
    }
  }
  return serializeMessage(sent);
}
async function applyDeliveryStatus(db, tenantId, providerMessageId, status, errorMessage) {
  const from = {
    delivered: ["queued", "sent"],
    read: ["queued", "sent", "delivered"],
    failed: ["queued", "sent"]
  };
  if (!from[status]) return;
  const r = await db.query(
    `UPDATE outreach_messages SET status=$2::varchar, updated_at=now(), error_message = coalesce($4, error_message),
       delivered_at = CASE WHEN $2::varchar IN ('delivered','read') THEN coalesce(delivered_at, now()) ELSE delivered_at END,
       read_at = CASE WHEN $2::varchar = 'read' THEN now() ELSE read_at END
     WHERE provider_message_id=$1 AND status = ANY($3) RETURNING id, lead_id`,
    [providerMessageId, status, from[status], errorMessage ?? null]
  );
  const m = r.rows[0];
  if (!m) return;
  if (status === "failed" && errorMessage) await alertDeliveryFailure(db, tenantId, errorMessage);
  if (status === "delivered" || status === "failed") {
    emitEvent(db, tenantId, status === "delivered" ? "message.delivered" : "message.failed", { lead_id: m.lead_id, message_id: m.id });
  }
}
var MESSAGE_STATUSES, content, draftSchema, editSchema, PROVIDER_ID, messageService;
var init_messageService = __esm({
  "server/multitenant/services/outreach/messageService.ts"() {
    "use strict";
    init_util();
    init_audit();
    init_contactGuard();
    init_stages();
    init_report();
    init_events();
    init_templates();
    init_schedule();
    init_leadApiService();
    init_whatsappService();
    init_emailService();
    init_smsService();
    init_integrationSettingsService();
    init_socketEmitter();
    init_env();
    init_logger();
    MESSAGE_STATUSES = [
      "pending_approval",
      "approved",
      "queued",
      "sent",
      "delivered",
      "read",
      "replied",
      "failed",
      "cancelled",
      "rejected"
    ];
    content = {
      channel: z4.enum(["whatsapp", "sms", "email"]),
      template_name: z4.string().trim().max(200).nullish(),
      template_variables: z4.array(z4.string().max(1e3)).max(20).optional(),
      language: z4.string().trim().min(2).max(20).optional(),
      subject: z4.string().trim().max(500).nullish(),
      body: z4.string().trim().min(1).max(4096),
      scheduled_for: dateTime.nullish()
    };
    draftSchema = z4.object(content).strict().refine((m) => m.channel !== "email" || !!m.subject, { path: ["subject"], message: "subject is required for email" });
    editSchema = z4.object(content).omit({ channel: true }).partial().strict();
    PROVIDER_ID = { whatsapp: "meta_whatsapp", email: "sendgrid_email", sms: "msg91_sms" };
    messageService = { draft, edit, approve, close, send, applyDeliveryStatus };
  }
});

// server/multitenant/services/outreach/auto.ts
async function sendAutomated(db, tenantId, msg) {
  const lead = (await db.query("SELECT * FROM leads WHERE id = $1", [msg.leadId])).rows[0];
  if (!lead) return { status: "skipped", reason: "Lead not found" };
  if (lead.opt_out || lead.do_not_contact || lead.auto_messaging_blocked) return { status: "skipped", reason: "Lead must not be messaged" };
  const channel = msg.channel ?? "whatsapp";
  const values = leadValues(lead, msg.values);
  let templateName = null;
  let language = "en";
  let variables = [];
  let paramNames = null;
  let body = render(msg.body ?? "", values);
  let problem = null;
  if (channel === "whatsapp") {
    const t = (msg.templateId ? await approvedTemplate(db, { id: msg.templateId }) : null) ?? (msg.trigger ? await approvedTemplate(db, { trigger: msg.trigger }) : null);
    if (t) {
      const names = variableNames(t.body);
      const missing = names.filter((n) => !values[n]);
      if (missing.length) problem = `No value for {{${missing[0]}}} in template ${t.meta_template_name}`;
      templateName = t.meta_template_name;
      language = t.meta_language;
      variables = names.map((n) => values[n] ?? "");
      paramNames = t.meta_named ? names : null;
      body = preview(t, variables);
    } else if (!inReplyWindow(lead)) {
      problem = "Needs an approved WhatsApp template (the customer has not written in the last 24 hours)";
    }
  }
  if (!problem && !body.trim()) problem = "Nothing to send";
  if (lead.consent_status !== "opted_in") problem = "No consent recorded for automatic messages to this lead";
  const repeat = await db.query(
    `SELECT 1 FROM outreach_messages WHERE lead_id=$1 AND origin <> 'manual' AND body=$2 AND created_at > now() - interval '20 hours'`,
    [msg.leadId, body || "(empty)"]
  );
  if (repeat.rows[0]) return { status: "skipped", reason: "Same message already handled today" };
  const row = await db.query(
    `INSERT INTO outreach_messages
       (lead_id, channel, template_name, template_variables, param_names, language, subject, body, status, origin, created_by, error_message)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'system:auto',$11) RETURNING id`,
    [
      msg.leadId,
      channel,
      templateName,
      JSON.stringify(variables),
      paramNames ? JSON.stringify(paramNames) : null,
      language,
      msg.subject ?? (channel === "email" ? "Message from us" : null),
      body || "(empty)",
      problem ? "failed" : "pending_approval",
      msg.origin,
      problem
    ]
  );
  const id = row.rows[0].id;
  if (problem) return { status: "failed", reason: problem, messageId: id };
  await messageService.approve(db, tenantId, id, SYSTEM_ACTOR);
  return deliverQueued(db, tenantId, id);
}
async function deliverQueued(db, tenantId, id) {
  try {
    await messageService.send(db, tenantId, id, SYSTEM_ACTOR);
    return { status: "sent", messageId: id };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    if (LATER.has(err.code)) {
      const when = err.code === "OUTSIDE_SENDING_HOURS" ? nextSendingTime(await getSettings(db)) : new Date(Date.now() + 36e5);
      await db.query(
        "UPDATE outreach_messages SET scheduled_for=$2, error_message=$3, updated_at=now() WHERE id=$1 AND status='approved'",
        [id, when, err.message]
      );
      return { status: "waiting", reason: err.message, messageId: id };
    }
    await db.query(
      "UPDATE outreach_messages SET status='failed', error_message=$2, updated_at=now() WHERE id=$1 AND status='approved'",
      [id, err.message]
    );
    logger_default.warn({ tenantId, messageId: id, reason: err.message }, "Automatic message not sent");
    return { status: "failed", reason: err.message, messageId: id };
  }
}
async function sendWaiting(db, tenantId) {
  await db.query(
    `UPDATE outreach_messages SET status='cancelled', error_message='Waited too long to send', updated_at=now()
     WHERE status='approved'
       AND (origin <> 'manual' OR scheduled_for IS NOT NULL)
       AND coalesce(scheduled_for, created_at) < now() - interval '3 days'`
  );
  const due = await db.query(
    `SELECT id FROM outreach_messages
     WHERE status='approved'
       AND (
         (origin <> 'manual' AND (scheduled_for IS NULL OR scheduled_for <= now()))
         OR (origin = 'manual' AND scheduled_for IS NOT NULL AND scheduled_for <= now())
       )
     ORDER BY coalesce(scheduled_for, created_at) LIMIT 20`
  );
  for (const m of due.rows) await deliverQueued(db, tenantId, m.id);
}
async function autoApprove(db, tenantId, messageId) {
  const settings = await getSettings(db);
  if (!settings.auto_approve) return false;
  const m = (await db.query(
    `SELECT m.*, l.consent_status FROM outreach_messages m JOIN leads l ON l.id = m.lead_id WHERE m.id=$1`,
    [messageId]
  )).rows[0];
  if (!m || m.status !== "pending_approval" || m.channel !== "whatsapp" || m.consent_status !== "opted_in") return false;
  if (!m.template_name || !await approvedTemplate(db, { name: m.template_name, language: m.language })) return false;
  await db.query("UPDATE outreach_messages SET origin='autopilot' WHERE id=$1", [messageId]);
  await messageService.approve(db, tenantId, messageId, SYSTEM_ACTOR);
  return true;
}
var inReplyWindow, LATER;
var init_auto = __esm({
  "server/multitenant/services/outreach/auto.ts"() {
    "use strict";
    init_messageService();
    init_templates();
    init_stages();
    init_schedule();
    init_audit();
    init_util();
    init_logger();
    inReplyWindow = (lead) => !!lead.last_reply_at && Date.now() - new Date(lead.last_reply_at).getTime() < 24 * 36e5;
    LATER = /* @__PURE__ */ new Set(["OUTSIDE_SENDING_HOURS", "DAILY_LIMIT_REACHED", "AUTO_LIMIT_REACHED", "SENDING_DISABLED", "PROVIDER_NOT_CONNECTED"]);
  }
});

// server/multitenant/queues/automationQueue.ts
import { Queue as Queue2 } from "bullmq";
function setAutomationRedisAvailable(v) {
  _redisAvailable2 = v;
}
function getAutomationQueue() {
  if (!_queue2) {
    _queue2 = new Queue2("crm-automation", {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: "exponential", delay: 5e3 },
        removeOnComplete: { count: 1e3 },
        removeOnFail: { count: 500 }
      }
    });
  }
  return _queue2;
}
var _redisAvailable2, _queue2, automationQueue;
var init_automationQueue = __esm({
  "server/multitenant/queues/automationQueue.ts"() {
    "use strict";
    init_redisClient();
    _redisAvailable2 = false;
    _queue2 = null;
    automationQueue = {
      add: async (...args) => {
        if (!_redisAvailable2) return nullQueue.add();
        return getAutomationQueue().add(...args);
      },
      /** Bulk-enqueue using Redis pipeline — drastically faster than calling add() N times */
      addBulk: async (jobs) => {
        if (!_redisAvailable2) return nullQueue.addBulk();
        return getAutomationQueue().addBulk(jobs);
      },
      /** Job counts by status — for monitoring dashboard */
      getJobCounts: async () => {
        if (!_redisAvailable2) return { waiting: 0, active: 0, delayed: 0, failed: 0, completed: 0 };
        return getAutomationQueue().getJobCounts("waiting", "active", "delayed", "failed", "completed");
      },
      /** Fetch jobs in a given state for inspection (capped at 100 most recent) */
      getJobs: async (types, start = 0, end = 99) => {
        if (!_redisAvailable2) return [];
        return getAutomationQueue().getJobs(types, start, end);
      }
    };
  }
});

// server/multitenant/services/reportService.ts
var reportService_exports = {};
__export(reportService_exports, {
  reportService: () => reportService
});
import ExcelJS from "exceljs";
import Handlebars from "handlebars";
import puppeteer from "puppeteer";
import fs2 from "fs";
import path2 from "path";
async function withPdfSlot(fn) {
  while (activePdfs >= env.REPORT_PDF_CONCURRENCY) {
    await new Promise((r) => setTimeout(r, 200));
  }
  activePdfs++;
  try {
    return await fn();
  } finally {
    activePdfs--;
  }
}
async function fetchReportData(db, type, opts) {
  const inst = await db.query("SELECT value FROM app_settings WHERE key='institution_name'");
  const institutionName = inst.rows[0]?.value ?? "Institution";
  const generatedAt = (/* @__PURE__ */ new Date()).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  if (type === "funnel") {
    const stages = await db.query(
      `SELECT stage, COUNT(*) AS count FROM leads GROUP BY stage ORDER BY CASE stage WHEN 'new' THEN 1 WHEN 'contacted' THEN 2 WHEN 'qualified' THEN 3 WHEN 'demo' THEN 4 WHEN 'interested' THEN 5 WHEN 'payment' THEN 6 WHEN 'admitted' THEN 7 ELSE 8 END`
    );
    return { institutionName, generatedAt, stages: stages.rows, period: opts };
  }
  if (type === "pipeline_value") {
    const stages = await db.query(
      `SELECT stage, COUNT(*) AS count, COALESCE(SUM(total_value),0) AS total_value,
              COALESCE(SUM(total_value * probability / 100.0),0) AS weighted_value
       FROM deals
       GROUP BY stage
       ORDER BY CASE stage WHEN 'prospect' THEN 1 WHEN 'proposal' THEN 2 WHEN 'negotiation' THEN 3 WHEN 'won' THEN 4 WHEN 'lost' THEN 5 ELSE 6 END`
    );
    return { institutionName, generatedAt, dealStages: stages.rows, period: opts };
  }
  return { institutionName, generatedAt, period: opts };
}
function getDefaultTemplate(type) {
  if (type === "pipeline_value") {
    return `
      <h1>{{institutionName}}</h1>
      <h2>Deal Pipeline Report</h2>
      <p>Generated: {{generatedAt}}</p>
      {{#if dealStages}}
      <table><thead><tr><th>Stage</th><th>Count</th><th>Total Value</th><th>Weighted Value</th></tr></thead><tbody>
      {{#each dealStages}}<tr><td>{{stage}}</td><td>{{count}}</td><td>{{total_value}}</td><td>{{weighted_value}}</td></tr>{{/each}}
      </tbody></table>
      {{/if}}
    `;
  }
  return `
    <h1>{{institutionName}}</h1>
    <h2>${type.charAt(0).toUpperCase() + type.slice(1)} Report</h2>
    <p>Generated: {{generatedAt}}</p>
    {{#if stages}}
    <table><thead><tr><th>Stage</th><th>Count</th></tr></thead><tbody>
    {{#each stages}}<tr><td>{{stage}}</td><td>{{count}}</td></tr>{{/each}}
    </tbody></table>
    {{/if}}
  `;
}
function styleHeader(sheet) {
  const row = sheet.getRow(1);
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E40AF" } };
  row.alignment = { horizontal: "center" };
}
var activePdfs, reportService, defaultCss;
var init_reportService = __esm({
  "server/multitenant/services/reportService.ts"() {
    "use strict";
    init_env();
    activePdfs = 0;
    reportService = {
      async exportExcel(db, type, opts) {
        const workbook = new ExcelJS.Workbook();
        workbook.creator = "Aadhirai CRM";
        workbook.created = /* @__PURE__ */ new Date();
        if (type === "all_leads" || type === "funnel") {
          const sheet = workbook.addWorksheet("Leads");
          sheet.columns = [
            { header: "Lead No", key: "lead_no", width: 16 },
            { header: "Name", key: "full_name", width: 22 },
            { header: "Phone", key: "phone", width: 16 },
            { header: "Email", key: "email", width: 28 },
            { header: "City", key: "city", width: 16 },
            { header: "Course", key: "course_name", width: 20 },
            { header: "Source", key: "source", width: 14 },
            { header: "Stage", key: "stage", width: 14 },
            { header: "Score", key: "lead_score", width: 8 },
            { header: "Assigned To", key: "counsellor", width: 20 },
            { header: "Created", key: "created_at", width: 20 }
          ];
          const params = [];
          const clauses = [];
          if (opts.fromDate) {
            params.push(opts.fromDate);
            clauses.push(`l.created_at >= $${params.length}`);
          }
          if (opts.toDate) {
            params.push(opts.toDate);
            clauses.push(`l.created_at <= $${params.length}`);
          }
          if (opts.stage) {
            params.push(opts.stage);
            clauses.push(`l.stage = $${params.length}`);
          }
          if (opts.assignedTo) {
            params.push(opts.assignedTo);
            clauses.push(`l.assigned_to = $${params.length}`);
          }
          const rows = await db.query(
            `SELECT l.lead_no, l.full_name, l.phone, l.email, l.city, c.name AS course_name,
                l.source, l.stage, l.lead_score, u.full_name AS counsellor, l.created_at
         FROM leads l
         LEFT JOIN courses c ON l.course_id = c.id
         LEFT JOIN users u ON l.assigned_to = u.id
         ${clauses.length ? "WHERE " + clauses.join(" AND ") : ""}
         ORDER BY l.created_at DESC`,
            params
          );
          sheet.addRows(rows.rows);
          styleHeader(sheet);
        }
        if (type === "counsellor") {
          const sheet = workbook.addWorksheet("Counsellor Performance");
          sheet.columns = [
            { header: "Counsellor", key: "full_name", width: 24 },
            { header: "Total Leads", key: "total_leads", width: 14 },
            { header: "Admissions", key: "admissions", width: 14 },
            { header: "Conversion %", key: "conversion_rate", width: 14 },
            { header: "Calls Made", key: "calls_made", width: 14 },
            { header: "Overdue Tasks", key: "overdue_tasks", width: 16 },
            { header: "Avg Score", key: "avg_lead_score", width: 12 }
          ];
          const rows = await db.query(
            `SELECT u.full_name,
           COUNT(DISTINCT l.id) AS total_leads,
           COUNT(DISTINCT l.id) FILTER (WHERE l.stage='admitted') AS admissions,
           ROUND(100.0*COUNT(DISTINCT l.id) FILTER(WHERE l.stage='admitted')/NULLIF(COUNT(DISTINCT l.id),0),1) AS conversion_rate,
           COUNT(DISTINCT t.id) FILTER(WHERE t.task_type='call' AND t.status='done') AS calls_made,
           COUNT(DISTINCT t.id) FILTER(WHERE t.status='overdue') AS overdue_tasks,
           ROUND(AVG(l.lead_score),1) AS avg_lead_score
         FROM users u
         LEFT JOIN leads l ON l.assigned_to=u.id
         LEFT JOIN tasks t ON t.lead_id=l.id
         WHERE u.role='counsellor' AND u.is_active=TRUE
         GROUP BY u.id,u.full_name ORDER BY admissions DESC`
          );
          sheet.addRows(rows.rows);
          styleHeader(sheet);
        }
        if (type === "pipeline_value") {
          const sheet = workbook.addWorksheet("Deal Pipeline");
          sheet.columns = [
            { header: "Stage", key: "stage", width: 16 },
            { header: "Count", key: "count", width: 10 },
            { header: "Total Value", key: "total_value", width: 16 },
            { header: "Weighted Value", key: "weighted_value", width: 16 }
          ];
          const params = [];
          const clauses = [];
          if (opts.fromDate) {
            params.push(opts.fromDate);
            clauses.push(`created_at >= $${params.length}`);
          }
          if (opts.toDate) {
            params.push(opts.toDate);
            clauses.push(`created_at <= $${params.length}`);
          }
          const rows = await db.query(
            `SELECT stage, COUNT(*) AS count, COALESCE(SUM(total_value),0) AS total_value,
                COALESCE(SUM(total_value * probability / 100.0),0) AS weighted_value
         FROM deals
         ${clauses.length ? "WHERE " + clauses.join(" AND ") : ""}
         GROUP BY stage
         ORDER BY CASE stage WHEN 'prospect' THEN 1 WHEN 'proposal' THEN 2 WHEN 'negotiation' THEN 3 WHEN 'won' THEN 4 WHEN 'lost' THEN 5 ELSE 6 END`,
            params
          );
          sheet.addRows(rows.rows);
          styleHeader(sheet);
        }
        const buf = await workbook.xlsx.writeBuffer();
        return Buffer.from(buf);
      },
      async exportPdf(db, tenantId, type, opts) {
        return withPdfSlot(async () => {
          const tmplResult = await db.query(
            "SELECT html_template, css FROM report_templates WHERE report_key = $1 AND is_active = TRUE LIMIT 1",
            [type]
          );
          let htmlTemplate = tmplResult.rows[0]?.html_template ?? getDefaultTemplate(type);
          const css = tmplResult.rows[0]?.css ?? defaultCss;
          const data = await fetchReportData(db, type, opts);
          const compiled = Handlebars.compile(htmlTemplate);
          const html = `<html><head><style>${css}</style></head><body>${compiled(data)}</body></html>`;
          const tmpFile = path2.join(env.REPORT_TMP_DIR, `report-${tenantId}-${Date.now()}.html`);
          fs2.mkdirSync(env.REPORT_TMP_DIR, { recursive: true });
          fs2.writeFileSync(tmpFile, html);
          let browser;
          try {
            browser = await puppeteer.launch({
              executablePath: env.PUPPETEER_EXECUTABLE_PATH,
              args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-gpu"],
              headless: true
            });
            const page2 = await browser.newPage();
            await page2.goto(`file://${tmpFile}`, { waitUntil: "networkidle0" });
            const pdf = await page2.pdf({ format: "A4", printBackground: true, margin: { top: "20mm", bottom: "20mm", left: "15mm", right: "15mm" } });
            return Buffer.from(pdf);
          } finally {
            await browser?.close();
            fs2.unlinkSync(tmpFile);
          }
        });
      }
    };
    defaultCss = `
  body { font-family: Arial, sans-serif; color: #333; }
  h1 { color: #1e40af; } h2 { color: #374151; }
  table { border-collapse: collapse; width: 100%; margin-top: 16px; }
  th { background: #1e40af; color: white; padding: 8px 12px; text-align: left; }
  td { padding: 8px 12px; border-bottom: 1px solid #e5e7eb; }
  tr:nth-child(even) td { background: #f9fafb; }
`;
  }
});

// server/multitenant/queues/followUpQueue.ts
import { Queue as Queue3 } from "bullmq";
function setFollowUpRedisAvailable(v) {
  _redisAvailable3 = v;
}
function getFollowUpQueue() {
  if (!_queue3) {
    _queue3 = new Queue3("crm-followup", {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 2,
        backoff: { type: "fixed", delay: 1e4 },
        removeOnComplete: { count: 500 }
      }
    });
  }
  return _queue3;
}
var _redisAvailable3, _queue3, followUpQueue;
var init_followUpQueue = __esm({
  "server/multitenant/queues/followUpQueue.ts"() {
    "use strict";
    init_redisClient();
    _redisAvailable3 = false;
    _queue3 = null;
    followUpQueue = {
      add: async (...args) => {
        if (!_redisAvailable3) return nullQueue.add();
        return getFollowUpQueue().add(...args);
      }
    };
  }
});

// server/multitenant/services/ticketService.ts
import crypto7 from "crypto";
function hashToken(token) {
  return crypto7.createHash("sha256").update(token).digest("hex");
}
var ticketService;
var init_ticketService = __esm({
  "server/multitenant/services/ticketService.ts"() {
    "use strict";
    init_socketEmitter();
    init_logger();
    ticketService = {
      async create(db, tenantId, data) {
        const result = await db.query(
          `INSERT INTO tickets
         (subject, description, channel, priority, lead_id, requester_name, requester_phone, requester_email, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING *`,
          [
            data.subject,
            data.description ?? null,
            data.channel ?? "manual",
            data.priority ?? "medium",
            data.leadId ?? null,
            data.requesterName ?? null,
            data.requesterPhone ?? null,
            data.requesterEmail ?? null,
            data.createdBy ?? null
          ]
        );
        const ticket = result.rows[0];
        emitToTenant(tenantId, "notification", {
          type: "ticket_created",
          message: `New ticket ${ticket.ticket_no}: ${ticket.subject}`,
          severity: "info"
        });
        logger_default.info({ tenantId, ticketId: ticket.id, ticketNo: ticket.ticket_no, channel: data.channel }, "Ticket created");
        return ticket;
      },
      async list(db, query) {
        const conditions = ["1=1"];
        const params = [];
        let p = 1;
        if (query.status) {
          conditions.push(`t.status = $${p++}`);
          params.push(query.status);
        }
        if (query.priority) {
          conditions.push(`t.priority = $${p++}`);
          params.push(query.priority);
        }
        if (query.assignedTo) {
          conditions.push(`t.assigned_to = $${p++}`);
          params.push(query.assignedTo);
        }
        if (query.search) {
          conditions.push(`(t.subject ILIKE $${p} OR t.ticket_no ILIKE $${p} OR t.requester_name ILIKE $${p})`);
          params.push(`%${query.search}%`);
          p++;
        }
        const where2 = conditions.join(" AND ");
        const page2 = query.page ?? 1;
        const limit = query.limit ?? 50;
        const offset = (page2 - 1) * limit;
        const [rows, count] = await Promise.all([
          db.query(
            `SELECT t.*, u.full_name AS assigned_to_name,
                (SELECT COUNT(*) FROM ticket_comments c WHERE c.ticket_id = t.id) AS comment_count
         FROM tickets t
         LEFT JOIN users u ON t.assigned_to = u.id
         WHERE ${where2}
         ORDER BY t.created_at DESC
         LIMIT $${p} OFFSET $${p + 1}`,
            [...params, limit, offset]
          ),
          db.query(`SELECT COUNT(*) FROM tickets t WHERE ${where2}`, params)
        ]);
        return {
          data: rows.rows,
          meta: { total: parseInt(count.rows[0].count), page: page2, limit }
        };
      },
      async getById(db, id) {
        const [ticket, comments] = await Promise.all([
          db.query(
            `SELECT t.*, u.full_name AS assigned_to_name, l.full_name AS lead_name
         FROM tickets t
         LEFT JOIN users u ON t.assigned_to = u.id
         LEFT JOIN leads l ON t.lead_id = l.id
         WHERE t.id = $1`,
            [id]
          ),
          db.query("SELECT * FROM ticket_comments WHERE ticket_id = $1 ORDER BY created_at ASC", [id])
        ]);
        if (!ticket.rows[0]) return null;
        return { ...ticket.rows[0], comments: comments.rows };
      },
      async getByTicketNo(db, ticketNo) {
        const result = await db.query("SELECT * FROM tickets WHERE ticket_no = $1", [ticketNo]);
        return result.rows[0] ?? null;
      },
      /** Customer-safe view — omits internal-only comments. */
      async getPublicView(db, ticketNo) {
        const ticket = await db.query(
          "SELECT id, ticket_no, subject, description, status, priority, created_at FROM tickets WHERE ticket_no = $1",
          [ticketNo]
        );
        if (!ticket.rows[0]) return null;
        const comments = await db.query(
          "SELECT author_type, author_name, body, created_at FROM ticket_comments WHERE ticket_id = $1 AND is_internal = FALSE ORDER BY created_at ASC",
          [ticket.rows[0].id]
        );
        return { ...ticket.rows[0], comments: comments.rows };
      },
      async addComment(db, tenantId, ticketId, data) {
        const result = await db.query(
          `INSERT INTO ticket_comments (ticket_id, author_type, author_id, author_name, body, is_internal)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
          [ticketId, data.authorType, data.authorId ?? null, data.authorName ?? null, data.body, data.isInternal ?? false]
        );
        await db.query("UPDATE tickets SET updated_at = now() WHERE id = $1", [ticketId]);
        emitToTenant(tenantId, "notification", {
          type: "ticket_comment",
          message: `New reply on ticket`,
          severity: "info"
        });
        return result.rows[0];
      },
      async updateStatus(db, id, status) {
        const extra = status === "resolved" ? ", resolved_at = now()" : status === "closed" ? ", closed_at = now()" : "";
        const result = await db.query(
          `UPDATE tickets SET status = $1, updated_at = now()${extra} WHERE id = $2 RETURNING *`,
          [status, id]
        );
        return result.rows[0];
      },
      /** Generates a new customer access token for a ticket (portal link). Returns the raw
       * token — only the sha256 hash is stored. */
      async createAccessToken(db, ticketId) {
        const token = crypto7.randomBytes(24).toString("hex");
        await db.query(
          "INSERT INTO ticket_access_tokens (ticket_id, token_hash) VALUES ($1,$2)",
          [ticketId, hashToken(token)]
        );
        return token;
      },
      async verifyAccessToken(db, ticketId, token) {
        const result = await db.query(
          "SELECT 1 FROM ticket_access_tokens WHERE ticket_id = $1 AND token_hash = $2",
          [ticketId, hashToken(token)]
        );
        return (result.rowCount ?? 0) > 0;
      },
      async update(db, id, data) {
        const sets = [];
        const params = [id];
        let p = 2;
        if (data.subject !== void 0) {
          sets.push(`subject = $${p++}`);
          params.push(data.subject);
        }
        if (data.priority !== void 0) {
          sets.push(`priority = $${p++}`);
          params.push(data.priority);
        }
        if (data.assignedTo !== void 0) {
          sets.push(`assigned_to = $${p++}`);
          params.push(data.assignedTo);
        }
        if (!sets.length) return null;
        sets.push("updated_at = now()");
        const result = await db.query(
          `UPDATE tickets SET ${sets.join(", ")} WHERE id = $1 RETURNING *`,
          params
        );
        return result.rows[0];
      }
    };
  }
});

// server/multitenant/services/aiChatService.ts
import axios6 from "axios";
var DEFAULT_SYSTEM_PROMPT, aiChatService;
var init_aiChatService = __esm({
  "server/multitenant/services/aiChatService.ts"() {
    "use strict";
    init_integrationSettingsService();
    init_logger();
    DEFAULT_SYSTEM_PROMPT = "You are a helpful customer support assistant for this business, replying over WhatsApp. Answer questions concisely using only what's evident from the conversation. Never invent prices, policies, or facts you don't actually know \u2014 if you're unsure or the customer needs something you can't help with, say so and offer to connect them with a human team member. Keep replies short (a few sentences).";
    aiChatService = {
      async getReply(db, tenantId, leadId, message) {
        const config2 = await integrationSettingsService.getConfig(db, "ai_assistant");
        if (!config2?.apiKey) return null;
        try {
          const history = await db.query(
            `SELECT direction, body FROM communication_logs
         WHERE lead_id = $1 AND channel = 'whatsapp' AND body IS NOT NULL AND body <> ''
         ORDER BY created_at DESC LIMIT 10`,
            [leadId]
          );
          const messages = history.rows.reverse().map((r) => ({ role: r.direction === "inbound" ? "user" : "assistant", content: r.body }));
          messages.push({ role: "user", content: message });
          const systemPrompt = config2.systemPrompt?.trim() || DEFAULT_SYSTEM_PROMPT;
          const provider = config2.provider || "anthropic";
          if (provider === "anthropic") {
            const res = await axios6.post(
              "https://api.anthropic.com/v1/messages",
              { model: config2.model || "claude-haiku-5-5", max_tokens: 300, system: systemPrompt, messages },
              {
                headers: { "x-api-key": config2.apiKey, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
                timeout: 15e3
              }
            );
            const text3 = res.data?.content?.[0]?.text?.trim();
            return text3 || null;
          }
          if (provider === "openai") {
            const res = await axios6.post(
              "https://api.openai.com/v1/chat/completions",
              { model: config2.model || "gpt-4o-mini", max_tokens: 300, messages: [{ role: "system", content: systemPrompt }, ...messages] },
              { headers: { Authorization: `Bearer ${config2.apiKey}`, "Content-Type": "application/json" }, timeout: 15e3 }
            );
            const text3 = res.data?.choices?.[0]?.message?.content?.trim();
            return text3 || null;
          }
          logger_default.warn({ tenantId, provider }, "Unknown AI provider configured for ai_assistant");
          return null;
        } catch (err) {
          logger_default.warn({ err, tenantId, leadId }, "AI chat fallback failed \u2014 falling back to human handoff");
          return null;
        }
      }
    };
  }
});

// server/multitenant/services/chatbotService.ts
async function isEnabled(db) {
  const row = await db.query("SELECT value FROM app_settings WHERE key = 'chatbot_enabled'");
  return row.rows[0]?.value === "true";
}
async function getMenuItems(db) {
  const result = await db.query(
    "SELECT id, label, reply_type, faq_answer FROM chatbot_menu_items WHERE is_active = TRUE ORDER BY sort_order"
  );
  return result.rows;
}
async function sendText(db, phone2, body) {
  try {
    const config2 = await integrationSettingsService.getConfig(db, "meta_whatsapp");
    await whatsappService.sendText(phone2, body, config2 ?? void 0);
  } catch (err) {
    logger_default.warn({ err, phone: phone2 }, "Chatbot WhatsApp send failed");
  }
}
function formatMenu(items, prefix) {
  const lines = items.map((item, i) => `${i + 1}. ${item.label}`);
  return [
    prefix,
    "How can we help?",
    ...lines,
    "\nReply with a number."
  ].filter(Boolean).join("\n");
}
async function getSession(db, phone2, leadId) {
  const existing = await db.query("SELECT * FROM chatbot_sessions WHERE phone = $1", [phone2]);
  if (existing.rows[0]) return { row: existing.rows[0], isNew: false };
  const created = await db.query(
    "INSERT INTO chatbot_sessions (phone, lead_id, state) VALUES ($1,$2,'menu') RETURNING *",
    [phone2, leadId]
  );
  return { row: created.rows[0], isNew: true };
}
async function setSessionState(db, phone2, state, context = {}) {
  await db.query(
    "UPDATE chatbot_sessions SET state = $2, context = $3, updated_at = now() WHERE phone = $1",
    [phone2, state, JSON.stringify(context)]
  );
}
var chatbotService;
var init_chatbotService = __esm({
  "server/multitenant/services/chatbotService.ts"() {
    "use strict";
    init_whatsappService();
    init_integrationSettingsService();
    init_ticketService();
    init_notificationService();
    init_aiChatService();
    init_logger();
    init_contactGuard();
    chatbotService = {
      /** Called whenever a staff member sends a WhatsApp message to a lead through the
       * normal "Send Message" flow — the bot must never talk over a live human agent. */
      async markHumanHandoff(db, phone2, leadId) {
        await db.query(
          `INSERT INTO chatbot_sessions (phone, lead_id, state)
       VALUES ($1,$2,'human_handoff')
       ON CONFLICT (phone) DO UPDATE SET state = 'human_handoff', updated_at = now()`,
          [phone2, leadId]
        );
      },
      async handleInboundMessage(db, tenantId, phone2, leadId, message) {
        if (!await isEnabled(db)) return;
        if (await suppressionReason(db, { leadId, phone: phone2 }, true)) return;
        const { row: session, isNew } = await getSession(db, phone2, leadId);
        if (session.state === "human_handoff") return;
        const trimmed = message.trim();
        if (isNew) {
          await this.sendInitialMenu(db, phone2);
          return;
        }
        if (session.state === "awaiting_ticket_subject") {
          await setSessionState(db, phone2, "awaiting_ticket_description", { subject: trimmed });
          await sendText(db, phone2, "Got it. Please describe the issue in a bit more detail.");
          return;
        }
        if (session.state === "awaiting_ticket_description") {
          const subject = session.context?.subject ?? "WhatsApp support request";
          const leadRow = await db.query("SELECT full_name FROM leads WHERE id = $1", [leadId]);
          const ticket = await ticketService.create(db, tenantId, {
            subject,
            description: trimmed,
            channel: "chatbot",
            leadId,
            requesterName: leadRow.rows[0]?.full_name ?? null,
            requesterPhone: phone2
          });
          await setSessionState(db, phone2, "menu");
          await sendText(db, phone2, `Thanks \u2014 your ticket ${ticket.ticket_no} has been created. Our team will follow up soon.`);
          return;
        }
        const items = await getMenuItems(db);
        if (!items.length) return;
        const choice = parseInt(trimmed, 10);
        const picked = Number.isInteger(choice) ? items[choice - 1] : void 0;
        if (!picked) {
          const aiEnabled = items.some((i) => i.reply_type === "ai");
          if (aiEnabled) {
            const reply = await aiChatService.getReply(db, tenantId, leadId, trimmed);
            if (reply) {
              await sendText(db, phone2, reply);
              return;
            }
          }
          await sendText(db, phone2, formatMenu(items, "Sorry, I didn't understand that."));
          return;
        }
        switch (picked.reply_type) {
          case "faq":
            await sendText(db, phone2, picked.faq_answer || "Thanks for your message!");
            await setSessionState(db, phone2, "menu");
            break;
          case "human": {
            await this.markHumanHandoff(db, phone2, leadId);
            await sendText(db, phone2, "Connecting you with a team member \u2014 they'll be with you shortly.");
            const manager = await db.query(
              "SELECT id FROM users WHERE role IN ('manager','admin') AND is_active = TRUE ORDER BY role DESC LIMIT 1"
            );
            if (manager.rows[0]) {
              notificationService.notify(
                db,
                tenantId,
                manager.rows[0].id,
                "chatbot_handoff",
                "A WhatsApp conversation needs a human reply",
                { leadId }
              ).catch(() => {
              });
            }
            break;
          }
          case "ticket":
            await setSessionState(db, phone2, "awaiting_ticket_subject");
            await sendText(db, phone2, "What's the subject of your issue?");
            break;
          case "ai": {
            const reply = await aiChatService.getReply(db, tenantId, leadId, trimmed);
            await sendText(db, phone2, reply || "Let me connect you with a team member for that.");
            if (!reply) await this.markHumanHandoff(db, phone2, leadId);
            else await setSessionState(db, phone2, "menu");
            break;
          }
        }
      },
      async sendInitialMenu(db, phone2) {
        const items = await getMenuItems(db);
        if (!items.length) return;
        await sendText(db, phone2, formatMenu(items));
      }
    };
  }
});

// server/multitenant/services/ivrService.ts
import axios8 from "axios";
var ivrService;
var init_ivrService = __esm({
  "server/multitenant/services/ivrService.ts"() {
    "use strict";
    init_env();
    init_logger();
    ivrService = {
      async initiateCall(phone2, appId, config2) {
        const mobile = phone2.replace(/\D/g, "");
        const toNumber = mobile.startsWith("0") ? mobile : `0${mobile}`;
        const apiKey = config2?.apiKey || env.EXOTEL_API_KEY;
        const apiToken = config2?.apiToken || env.EXOTEL_API_TOKEN;
        const subdomain = config2?.subdomain || env.EXOTEL_SUBDOMAIN;
        const sid = config2?.sid || env.EXOTEL_SID;
        const callerId = config2?.callerId || env.EXOTEL_CALLER_ID;
        const url = `https://${apiKey}:${apiToken}@${subdomain}/v1/Accounts/${sid}/Calls/connect.json`;
        const params = new URLSearchParams({
          From: toNumber,
          To: callerId ?? "",
          CallerId: callerId ?? "",
          Url: `http://my.exotel.com/${sid}/exoml/start_voice/${appId}`,
          StatusCallback: `${process.env.APP_PUBLIC_URL ?? ""}/api/webhooks/exotel/status`,
          StatusCallbackContentType: "application/json"
        });
        const res = await axios8.post(url, params, {
          headers: { "Content-Type": "application/x-www-form-urlencoded" }
        });
        const callSid = res.data?.Call?.Sid;
        logger_default.debug({ phone: phone2, callSid }, "IVR call initiated via Exotel");
        return callSid;
      }
    };
  }
});

// server/multitenant/services/twilioService.ts
import twilio from "twilio";
function getClient(config2) {
  const accountSid = config2?.accountSid;
  const authToken = config2?.authToken;
  if (!accountSid || !authToken) {
    throw new Error("Twilio credentials not configured (TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN)");
  }
  return twilio(accountSid, authToken);
}
var twilioService;
var init_twilioService = __esm({
  "server/multitenant/services/twilioService.ts"() {
    "use strict";
    init_env();
    init_logger();
    twilioService = {
      /**
       * Send a plain-text WhatsApp message via Twilio.
       */
      async sendText(phone2, body, config2) {
        const client = getClient(config2);
        const digits = phone2.replace(/\D/g, "");
        const hasCountryCode = phone2.trimStart().startsWith("+");
        const e164 = !hasCountryCode && digits.length === 10 ? `91${digits}` : digits;
        const to = phone2.startsWith("whatsapp:") ? phone2 : `whatsapp:+${e164}`;
        const message = await client.messages.create({
          from: config2?.whatsappFrom || env.TWILIO_WHATSAPP_FROM,
          body,
          to
        });
        logger_default.debug({ to, sid: message.sid }, "Twilio WhatsApp text sent");
        return message.sid;
      },
      /**
       * Send a Twilio Content Template WhatsApp message.
       * @param phone   Recipient phone number (digits only or E.164)
       * @param contentSid  Twilio Content Template SID (HXxxx...)
       * @param contentVariables  Variable map, e.g. { "1": "12/1", "2": "3pm" }
       */
      async sendTemplate(phone2, contentSid, contentVariables = {}, config2) {
        const client = getClient(config2);
        const digits = phone2.replace(/\D/g, "");
        const hasCountryCode = phone2.trimStart().startsWith("+");
        const e164 = !hasCountryCode && digits.length === 10 ? `91${digits}` : digits;
        const to = phone2.startsWith("whatsapp:") ? phone2 : `whatsapp:+${e164}`;
        const message = await client.messages.create({
          from: config2?.whatsappFrom || env.TWILIO_WHATSAPP_FROM,
          contentSid,
          contentVariables: JSON.stringify(contentVariables),
          to
        });
        logger_default.debug({ to, contentSid, sid: message.sid }, "Twilio WhatsApp template sent");
        return message.sid;
      }
    };
  }
});

// server/multitenant/queues/communicationQueue.ts
import { Queue as Queue4 } from "bullmq";
function setCommunicationRedisAvailable(v) {
  _redisAvailable4 = v;
}
function getCommunicationQueue() {
  if (!_queue4) {
    _queue4 = new Queue4("crm-communication", {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: "exponential", delay: 3e3 },
        removeOnComplete: { count: 2e3 },
        removeOnFail: { count: 500 }
      }
    });
  }
  return _queue4;
}
var _redisAvailable4, _queue4, communicationQueue;
var init_communicationQueue = __esm({
  "server/multitenant/queues/communicationQueue.ts"() {
    "use strict";
    init_redisClient();
    _redisAvailable4 = false;
    _queue4 = null;
    communicationQueue = {
      add: async (...args) => {
        if (!_redisAvailable4) return nullQueue.add();
        return getCommunicationQueue().add(...args);
      }
    };
  }
});

// server/multitenant/services/communicationService.ts
var communicationService;
var init_communicationService = __esm({
  "server/multitenant/services/communicationService.ts"() {
    "use strict";
    init_whatsappService();
    init_emailService();
    init_smsService();
    init_ivrService();
    init_twilioService();
    init_integrationSettingsService();
    init_chatbotService();
    init_communicationQueue();
    init_socketEmitter();
    init_logger();
    init_contactGuard();
    init_messageService();
    communicationService = {
      // Enqueue a message for async dispatch
      async send(db, tenantId, payload, sentBy) {
        const lead = await db.query(
          "SELECT phone, email, full_name FROM leads WHERE id = $1",
          [payload.leadId]
        );
        if (!lead.rows[0]) throw Object.assign(new Error("Lead not found"), { status: 404 });
        await assertContactable(db, { leadId: payload.leadId, phone: lead.rows[0].phone }, !sentBy);
        let body = payload.body;
        let subject = payload.subject;
        if (payload.templateId) {
          const tmpl = await db.query(
            "SELECT * FROM message_templates WHERE id = $1",
            [payload.templateId]
          );
          if (tmpl.rows[0]) {
            body = tmpl.rows[0].body;
            subject = tmpl.rows[0].subject;
          }
        }
        const log = await db.query(
          `INSERT INTO communication_logs
         (lead_id, task_id, channel, direction, status, template_id, subject, body, sent_by)
       VALUES ($1,$2,$3,'outbound','queued',$4,$5,$6,$7) RETURNING id`,
          [payload.leadId, payload.taskId ?? null, payload.channel, payload.templateId ?? null, subject ?? null, body, sentBy ?? null]
        );
        const logId = log.rows[0].id;
        if (payload.channel === "whatsapp" && sentBy && lead.rows[0].phone) {
          chatbotService.markHumanHandoff(db, lead.rows[0].phone, payload.leadId).catch((err) => logger_default.warn({ err, tenantId, leadId: payload.leadId }, "Failed to mark chatbot human handoff"));
        }
        await communicationQueue.add("dispatch", {
          tenantId,
          logId,
          leadId: payload.leadId,
          channel: payload.channel,
          phone: lead.rows[0].phone,
          email: lead.rows[0].email,
          fullName: lead.rows[0].full_name,
          subject,
          body,
          templateId: payload.templateId
        }, {
          attempts: 3,
          backoff: { type: "exponential", delay: 3e3 },
          removeOnComplete: { count: 2e3 }
        });
        return { logId };
      },
      // Called by communicationWorker — actual dispatch
      async dispatch(params) {
        let externalId;
        try {
          await assertContactable(params.db, { phone: params.phone }, false);
          if (params.channel === "whatsapp") {
            const config2 = await integrationSettingsService.getConfig(params.db, "meta_whatsapp");
            externalId = await whatsappService.sendText(params.phone, params.body, config2 ?? void 0);
          } else if (params.channel === "twilio_whatsapp") {
            const config2 = await integrationSettingsService.getConfig(params.db, "twilio_whatsapp");
            externalId = await twilioService.sendText(params.phone, params.body, config2 ?? void 0);
          } else if (params.channel === "email") {
            const config2 = await integrationSettingsService.getConfig(params.db, "sendgrid_email");
            externalId = await emailService.send(
              params.email ?? "",
              params.subject ?? "Message from CRM",
              params.body,
              params.fullName,
              config2 ?? void 0
            );
          } else if (params.channel === "sms") {
            const config2 = await integrationSettingsService.getConfig(params.db, "msg91_sms");
            externalId = await smsService.send(params.phone, params.body, config2 ?? void 0);
          } else if (params.channel === "ivr") {
            const appId = params.body?.trim() || process.env.EXOTEL_DEFAULT_APP_ID || "default";
            const config2 = await integrationSettingsService.getConfig(params.db, "exotel_ivr");
            externalId = await ivrService.initiateCall(params.phone, appId, config2 ?? void 0);
          }
          await params.db.query(
            `UPDATE communication_logs
         SET status = 'sent', sent_at = now(), external_message_id = $1
         WHERE id = $2`,
            [externalId ?? null, params.logId]
          );
          await params.db.query(
            `UPDATE leads SET last_contacted_at = now(), updated_at = now()
         WHERE id = (SELECT lead_id FROM communication_logs WHERE id = $1)`,
            [params.logId]
          );
        } catch (err) {
          await params.db.query(
            "UPDATE communication_logs SET status = 'failed', error_message = $1 WHERE id = $2",
            [err.message, params.logId]
          );
          throw err;
        }
      },
      async updateDeliveryStatus(db, tenantId, externalMessageId, status, timestamp2, errorMessage) {
        const col = status === "delivered" ? "delivered_at" : status === "read" ? "read_at" : null;
        const ts = timestamp2 ?? /* @__PURE__ */ new Date();
        await db.query(
          `UPDATE communication_logs
       SET status = $1 ${col ? `, ${col} = $3` : ""}
       WHERE external_message_id = $2`,
          col ? [status, externalMessageId, ts] : [status, externalMessageId]
        );
        if (errorMessage) {
          await db.query("UPDATE communication_logs SET error_message = $2 WHERE external_message_id = $1", [externalMessageId, errorMessage]);
        }
        await messageService.applyDeliveryStatus(db, tenantId, externalMessageId, status, errorMessage);
        const log = await db.query(
          "SELECT lead_id FROM communication_logs WHERE external_message_id = $1",
          [externalMessageId]
        );
        if (log.rows[0]) {
          const event = status === "replied" ? "message:replied" : "message:delivered";
          emitToTenant(tenantId, event, { leadId: log.rows[0].lead_id, messageId: externalMessageId });
        }
      }
    };
  }
});

// server/multitenant/queues/slaQueue.ts
var slaQueue_exports = {};
__export(slaQueue_exports, {
  startSlaCron: () => startSlaCron
});
import { Queue as Queue5 } from "bullmq";
function getSlaQueue() {
  if (!_queue5) {
    _queue5 = new Queue5("crm-sla", { connection: getRedisConnection() });
  }
  return _queue5;
}
async function startSlaCron(tenantIds) {
  const q = getSlaQueue();
  for (const tenantId of tenantIds) {
    await q.upsertJobScheduler(
      `sla-scan-${tenantId}`,
      { every: 15 * 60 * 1e3 },
      // every 15 min
      {
        name: "sla-scan",
        data: { tenantId },
        opts: { removeOnComplete: { count: 10 }, removeOnFail: { count: 10 } }
      }
    );
  }
}
var _queue5;
var init_slaQueue = __esm({
  "server/multitenant/queues/slaQueue.ts"() {
    "use strict";
    init_redisClient();
    _queue5 = null;
  }
});

// server/multitenant/queues/reEngagementQueue.ts
var reEngagementQueue_exports = {};
__export(reEngagementQueue_exports, {
  startReEngagementCron: () => startReEngagementCron
});
import { Queue as Queue6 } from "bullmq";
function getReEngagementQueue() {
  if (!_queue6) {
    _queue6 = new Queue6("crm-reengagement", { connection: getRedisConnection() });
  }
  return _queue6;
}
async function startReEngagementCron(tenantIds) {
  const q = getReEngagementQueue();
  for (const tenantId of tenantIds) {
    await q.upsertJobScheduler(
      `reengagement-daily-${tenantId}`,
      { pattern: "0 9 * * *", tz: "Asia/Kolkata" },
      {
        name: "reengagement-scan",
        data: { tenantId },
        opts: { removeOnComplete: { count: 5 }, removeOnFail: { count: 5 } }
      }
    );
  }
}
var _queue6;
var init_reEngagementQueue = __esm({
  "server/multitenant/queues/reEngagementQueue.ts"() {
    "use strict";
    init_redisClient();
    _queue6 = null;
  }
});

// server/multitenant/queues/installmentQueue.ts
var installmentQueue_exports = {};
__export(installmentQueue_exports, {
  startInstallmentCron: () => startInstallmentCron
});
import { Queue as Queue7 } from "bullmq";
function getInstallmentQueue() {
  if (!_queue7) {
    _queue7 = new Queue7("crm-installments", { connection: getRedisConnection() });
  }
  return _queue7;
}
async function startInstallmentCron(tenantIds) {
  const q = getInstallmentQueue();
  for (const tenantId of tenantIds) {
    await q.upsertJobScheduler(
      `installment-scan-${tenantId}`,
      { pattern: "30 3 * * *", tz: "Asia/Kolkata" },
      {
        name: "installment-scan",
        data: { tenantId },
        opts: { removeOnComplete: { count: 5 }, removeOnFail: { count: 5 } }
      }
    );
  }
}
var _queue7;
var init_installmentQueue = __esm({
  "server/multitenant/queues/installmentQueue.ts"() {
    "use strict";
    init_redisClient();
    _queue7 = null;
  }
});

// server/multitenant/queues/index.ts
var init_queues = __esm({
  "server/multitenant/queues/index.ts"() {
    "use strict";
    init_redisClient();
    init_automationQueue();
    init_communicationQueue();
    init_followUpQueue();
    init_slaQueue();
    init_reEngagementQueue();
    init_installmentQueue();
  }
});

// server/multitenant/workers/automationWorker.ts
var automationWorker_exports = {};
__export(automationWorker_exports, {
  startAutomationWorker: () => startAutomationWorker
});
import { Worker } from "bullmq";
function startAutomationWorker() {
  const worker = new Worker(
    "crm-automation",
    async (job) => {
      const { tenantId, ruleId, leadId, actions } = job.data;
      const db = await getPool(tenantId);
      const actionsTaken = [];
      for (const action of actions) {
        try {
          if (action.type === "send_message") {
            const a = action;
            let body = a.body ?? "";
            let subject;
            if (a.templateId) {
              const tmpl = await db.query(
                "SELECT body, subject FROM message_templates WHERE id = $1 AND is_active = TRUE",
                [a.templateId]
              );
              if (tmpl.rows[0]) {
                body = tmpl.rows[0].body;
                subject = tmpl.rows[0].subject ?? void 0;
              }
            }
            const trigger = (await db.query("SELECT trigger_event FROM automation_rules WHERE id=$1", [ruleId])).rows[0]?.trigger_event;
            if (["whatsapp", "email", "sms"].includes(a.channel)) {
              const result = await sendAutomated(db, tenantId, {
                leadId,
                origin: "automation",
                channel: a.channel,
                templateId: a.templateId,
                trigger,
                body,
                subject
              });
              actionsTaken.push({ type: "send_message", channel: a.channel, ...result });
            } else if (!body) {
              logger_default.warn({ ruleId, leadId, action }, "send_message action has no body/template \u2014 skipping");
            } else {
              await communicationService.send(db, tenantId, {
                leadId,
                channel: a.channel,
                templateId: a.templateId,
                subject,
                body
              });
              actionsTaken.push({ type: "send_message", channel: a.channel });
            }
          } else if (action.type === "assign_task") {
            const a = action;
            const dueAt = new Date(Date.now() + a.dueHours * 36e5);
            const lead = await db.query("SELECT assigned_to FROM leads WHERE id = $1", [leadId]);
            const assignedTo = lead.rows[0]?.assigned_to;
            if (assignedTo) {
              const task = await db.query(
                `INSERT INTO tasks (lead_id, assigned_to, task_type, title, status, priority, due_at)
                 VALUES ($1,$2,$3,$4,'pending',$5,$6) RETURNING id`,
                [leadId, assignedTo, a.taskType, a.title, a.priority ?? "medium", dueAt]
              );
              notificationService.notify(
                db,
                tenantId,
                assignedTo,
                "task_assigned",
                `New task: ${a.title}`,
                { leadId, taskId: task.rows[0]?.id }
              ).catch(() => {
              });
            }
            actionsTaken.push({ type: "assign_task", title: a.title });
          } else if (action.type === "escalate") {
            const a = action;
            const target = a.toUserId ?? await getManagerId(db);
            if (target) {
              const task = await db.query(
                `INSERT INTO tasks (lead_id, assigned_to, task_type, title, status, priority, due_at)
                 VALUES ($1,$2,'follow_up',$3,'pending','urgent', now() + interval '2 hours') RETURNING id`,
                [leadId, target, a.message ?? "Escalation: action required"]
              );
              notificationService.notify(
                db,
                tenantId,
                target,
                "escalation",
                a.message ?? "Escalation: action required",
                { leadId, taskId: task.rows[0]?.id }
              ).catch(() => {
              });
            }
            actionsTaken.push({ type: "escalate" });
          } else if (action.type === "change_stage") {
            const a = action;
            await db.query(
              "UPDATE leads SET stage = $1, updated_at = now() WHERE id = $2",
              [a.toStage, leadId]
            );
            await db.query(
              "INSERT INTO lead_stage_history (lead_id, to_stage, changed_by, note) VALUES ($1,$2,NULL,'Automation rule')",
              [leadId, a.toStage]
            );
            actionsTaken.push({ type: "change_stage", toStage: a.toStage });
          } else if (action.type === "reassign") {
            const a = action;
            await db.query(
              "UPDATE leads SET assigned_to = $1, updated_at = now() WHERE id = $2",
              [a.toUserId, leadId]
            );
            actionsTaken.push({ type: "reassign", toUserId: a.toUserId });
          } else if (action.type === "add_note") {
            const a = action;
            if (a.noteBody?.trim()) {
              await db.query(
                "INSERT INTO lead_notes (lead_id, body, source) VALUES ($1, $2, 'automation')",
                [leadId, a.noteBody.trim()]
              );
              actionsTaken.push({ type: "add_note" });
            }
          } else if (action.type === "update_field") {
            const a = action;
            const ALLOWED_FIELDS = ["source", "city", "qualification", "sub_stage", "objection_notes"];
            if (ALLOWED_FIELDS.includes(a.fieldName) && a.fieldValue !== void 0) {
              await db.query(
                `UPDATE leads SET ${a.fieldName} = $1, updated_at = now() WHERE id = $2`,
                [a.fieldValue, leadId]
              );
              actionsTaken.push({ type: "update_field", fieldName: a.fieldName, fieldValue: a.fieldValue });
            } else {
              logger_default.warn({ ruleId, leadId, fieldName: a.fieldName }, "update_field: disallowed field \u2014 skipping");
            }
          } else if (action.type === "send_notification") {
            const a = action;
            const lead = await db.query("SELECT assigned_to FROM leads WHERE id = $1", [leadId]);
            const assignedTo = lead.rows[0]?.assigned_to;
            if (assignedTo && a.notifTitle && a.notifBody) {
              notificationService.notify(
                db,
                tenantId,
                assignedTo,
                "automation",
                `${a.notifTitle}: ${a.notifBody}`,
                { leadId }
              ).catch(() => {
              });
              actionsTaken.push({ type: "send_notification" });
            }
          } else if (action.type === "add_tag") {
            const a = action;
            if (a.tag?.trim()) {
              await db.query(
                "UPDATE leads SET tags = array_append(tags, $1), updated_at = now() WHERE id = $2 AND NOT (tags @> ARRAY[$1])",
                [a.tag.trim(), leadId]
              );
              actionsTaken.push({ type: "add_tag", tag: a.tag.trim() });
            }
          } else if (action.type === "webhook") {
            const a = action;
            if (a.url?.trim()) {
              await webhookDispatchService.dispatchAdHoc(db, tenantId, a.url.trim(), "automation_rule_webhook", { leadId, ruleId });
              actionsTaken.push({ type: "webhook", url: a.url.trim() });
            }
          }
        } catch (err) {
          logger_default.error({ err, action, leadId }, "Automation action failed");
        }
      }
      await db.query(
        `INSERT INTO automation_execution_log (rule_id, lead_id, actions_taken, status)
         VALUES ($1, $2, $3, 'success')`,
        [ruleId, leadId, JSON.stringify(actionsTaken)]
      );
      await db.query(
        "UPDATE automation_rules SET execution_count = execution_count + 1 WHERE id = $1",
        [ruleId]
      );
      logger_default.info({ ruleId, leadId, tenantId, actionsCount: actionsTaken.length }, "Automation rule executed");
    },
    { connection: getRedisConnection(), concurrency: 25 }
  );
  worker.on("failed", (job, err) => {
    logger_default.error({ jobId: job?.id, err }, "Automation job failed");
  });
  return worker;
}
async function getManagerId(db) {
  const res = await db.query(
    "SELECT id FROM users WHERE role IN ('manager','admin') AND is_active = TRUE ORDER BY role DESC LIMIT 1"
  );
  return res.rows[0]?.id ?? null;
}
var init_automationWorker = __esm({
  "server/multitenant/workers/automationWorker.ts"() {
    "use strict";
    init_queues();
    init_dbPool();
    init_communicationService();
    init_notificationService();
    init_webhookDispatchService();
    init_logger();
    init_auto();
  }
});

// server/multitenant/workers/communicationWorker.ts
var communicationWorker_exports = {};
__export(communicationWorker_exports, {
  startCommunicationWorker: () => startCommunicationWorker
});
import { Worker as Worker2 } from "bullmq";
function startCommunicationWorker() {
  const worker = new Worker2(
    "crm-communication",
    async (job) => {
      const { tenantId, logId, channel, phone: phone2, email, fullName, subject, body } = job.data;
      const db = await getPool(tenantId);
      await communicationService.dispatch({
        logId,
        channel,
        phone: phone2,
        email,
        fullName,
        subject,
        body,
        db
      });
      await db.query(
        "UPDATE leads SET last_contacted_at = now(), updated_at = now() WHERE id = $1",
        [job.data.leadId]
      );
      const { leadScoringService: leadScoringService2 } = await Promise.resolve().then(() => (init_leadScoringService(), leadScoringService_exports));
      await leadScoringService2.recalculate(db, job.data.leadId);
      logger_default.info({ logId, channel, tenantId }, "Message dispatched");
    },
    { connection: getRedisConnection(), concurrency: 20 }
  );
  worker.on("failed", (job, err) => {
    logger_default.error({ jobId: job?.id, err }, "Communication job failed");
  });
  return worker;
}
var init_communicationWorker = __esm({
  "server/multitenant/workers/communicationWorker.ts"() {
    "use strict";
    init_queues();
    init_dbPool();
    init_communicationService();
    init_logger();
  }
});

// server/multitenant/workers/slaWorker.ts
var slaWorker_exports = {};
__export(slaWorker_exports, {
  startSlaWorker: () => startSlaWorker
});
import { Worker as Worker3 } from "bullmq";
function startSlaWorker() {
  const worker = new Worker3(
    "crm-sla",
    async (job) => {
      const { tenantId } = job.data;
      const db = await getPool(tenantId);
      const overdueTasks = await db.query(`
        UPDATE tasks
        SET status = 'overdue', updated_at = now()
        WHERE status = 'pending'
          AND due_at < now()
        RETURNING id, lead_id, assigned_to
      `);
      for (const t of overdueTasks.rows) {
        emitToTenant(tenantId, "task:overdue", { taskId: t.id, leadId: t.lead_id });
        if (t.assigned_to) {
          notificationService.notify(
            db,
            tenantId,
            t.assigned_to,
            "task_overdue",
            "Task overdue",
            { leadId: t.lead_id, taskId: t.id }
          ).catch(() => {
          });
        }
      }
      const breaches = await db.query(`
        SELECT l.id AS lead_id, sp.id AS policy_id, sp.escalate_to,
               sp.max_response_hours
        FROM leads l
        JOIN sla_policies sp ON sp.stage = l.stage::TEXT AND sp.is_active = TRUE
        WHERE l.stage NOT IN ('admitted','lost')
          AND l.last_contacted_at IS NOT NULL
          AND l.last_contacted_at < now() - (sp.max_response_hours || ' hours')::INTERVAL
          AND NOT EXISTS (
            SELECT 1 FROM sla_tracking st
            WHERE st.lead_id = l.id
              AND st.policy_id = sp.id
              AND st.breached = TRUE
              AND st.breached_at > now() - interval '24 hours'
          )
      `);
      for (const row of breaches.rows) {
        await db.query(
          `INSERT INTO sla_tracking (lead_id, policy_id, breached, breached_at)
           VALUES ($1, $2, TRUE, now())
           ON CONFLICT (lead_id, policy_id) DO NOTHING`,
          [row.lead_id, row.policy_id]
        );
        if (row.escalate_to) {
          await db.query(
            `INSERT INTO tasks (lead_id, assigned_to, task_type, title, status, priority, due_at)
             VALUES ($1,$2,'follow_up','SLA Breach - Immediate action required','pending','urgent', now() + interval '1 hour')`,
            [row.lead_id, row.escalate_to]
          );
        }
        if (row.escalate_to) {
          try {
            const ctx = await db.query(
              `SELECT l.full_name AS lead_name, l.phone AS lead_phone, l.stage,
                      u_manager.phone AS manager_phone, u_manager.full_name AS manager_name,
                      u_counsellor.full_name AS counsellor_name
               FROM leads l
               LEFT JOIN users u_manager ON u_manager.id = $2
               LEFT JOIN users u_counsellor ON u_counsellor.id = l.assigned_to
               WHERE l.id = $1`,
              [row.lead_id, row.escalate_to]
            );
            const c = ctx.rows[0];
            if (c?.manager_phone) {
              const msg = `SLA Alert \u2014 Lead "${c.lead_name}" (${c.stage}) has not been contacted in over ${row.max_response_hours}h. Assigned to: ${c.counsellor_name ?? "unassigned"}. Please follow up immediately.`;
              await whatsappService.sendText(c.manager_phone, msg, await integrationSettingsService.getConfig(db, "meta_whatsapp") ?? void 0);
              logger_default.info({ tenantId, leadId: row.lead_id, managerId: row.escalate_to }, "SLA WhatsApp escalation sent");
            }
          } catch (err) {
            logger_default.warn({ tenantId, leadId: row.lead_id, err }, "SLA WhatsApp escalation failed");
          }
        }
        emitToTenant(tenantId, "sla:breached", { leadId: row.lead_id, taskId: null });
        if (row.escalate_to) {
          notificationService.notify(
            db,
            tenantId,
            row.escalate_to,
            "sla_breach",
            "SLA Breach detected",
            { leadId: row.lead_id }
          ).catch(() => {
          });
        }
        logger_default.warn({ tenantId, leadId: row.lead_id }, "SLA breach detected");
      }
      logger_default.info({ tenantId, breachCount: breaches.rowCount }, "SLA scan complete");
    },
    { connection: getRedisConnection(), concurrency: 5 }
  );
  return worker;
}
var init_slaWorker = __esm({
  "server/multitenant/workers/slaWorker.ts"() {
    "use strict";
    init_queues();
    init_dbPool();
    init_socketEmitter();
    init_notificationService();
    init_whatsappService();
    init_logger();
    init_integrationSettingsService();
  }
});

// server/multitenant/workers/followUpWorker.ts
var followUpWorker_exports = {};
__export(followUpWorker_exports, {
  startFollowUpWorker: () => startFollowUpWorker
});
import { Worker as Worker4 } from "bullmq";
function startFollowUpWorker() {
  const worker = new Worker4(
    "crm-followup",
    async (job) => {
      if (job.name === "demo-reminder") {
        const { leadName, leadPhone, scheduledAt, mode, location, tenantId: tenantId2, demoId } = job.data;
        if (!leadPhone) return;
        const demoDate = new Date(scheduledAt);
        const timeStr = demoDate.toLocaleString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Asia/Kolkata"
        });
        const locText = location ? ` at ${location}` : "";
        const modeText = mode === "online" ? "online" : "in person";
        const msg = `Hi ${leadName}, this is a reminder for your demo session ${modeText}${locText} scheduled at ${timeStr}. Please be on time. Looking forward to meeting you! Reply STOP to cancel.`;
        try {
          const db2 = await getPool(tenantId2);
          const demo = await db2.query("SELECT lead_id FROM demo_sessions WHERE id=$1", [demoId]);
          if (!demo.rows[0]) return;
          const result2 = await sendAutomated(db2, tenantId2, {
            leadId: demo.rows[0].lead_id,
            origin: "reminder",
            trigger: "demo_reminder",
            body: msg,
            values: { time: timeStr }
          });
          logger_default.info({ demoId, tenantId: tenantId2, ...result2 }, "Demo reminder handled");
        } catch (err) {
          logger_default.warn({ demoId, leadPhone, err }, "Demo reminder WhatsApp failed");
        }
        return;
      }
      const { taskId, tenantId } = job.data;
      const db = await getPool(tenantId);
      const result = await db.query(
        `SELECT t.id, t.title, t.lead_id, t.assigned_to, t.due_at,
                l.full_name AS lead_name, u.full_name AS counsellor_name
         FROM tasks t
         JOIN leads l ON t.lead_id = l.id
         JOIN users u ON t.assigned_to = u.id
         WHERE t.id = $1`,
        [taskId]
      );
      if (!result.rows[0]) return;
      const t = result.rows[0];
      const current = await db.query("SELECT status FROM tasks WHERE id = $1", [taskId]);
      if (!["pending", "in_progress"].includes(current.rows[0]?.status)) return;
      await notificationService.notify(
        db,
        tenantId,
        t.assigned_to,
        "task_reminder",
        `Reminder: "${t.title}" for ${t.lead_name} is due soon`,
        { taskId: t.id, leadId: t.lead_id }
      );
      emitToTenant(tenantId, "notification", {
        type: "task_reminder",
        message: `Task "${t.title}" is due soon`,
        severity: "warning"
      });
      logger_default.info({ taskId, tenantId }, "Follow-up reminder sent");
    },
    { connection: getRedisConnection(), concurrency: 20 }
  );
  worker.on("failed", (job, err) => {
    logger_default.error({ jobId: job?.id, err }, "Follow-up job failed");
  });
  return worker;
}
var init_followUpWorker = __esm({
  "server/multitenant/workers/followUpWorker.ts"() {
    "use strict";
    init_queues();
    init_dbPool();
    init_notificationService();
    init_auto();
    init_socketEmitter();
    init_logger();
  }
});

// server/multitenant/workers/reEngagementWorker.ts
var reEngagementWorker_exports = {};
__export(reEngagementWorker_exports, {
  startReEngagementWorker: () => startReEngagementWorker
});
import { Worker as Worker5 } from "bullmq";
function startReEngagementWorker() {
  const worker = new Worker5(
    "crm-reengagement",
    async (job) => {
      const { tenantId } = job.data;
      const db = await getPool(tenantId);
      const campaigns2 = await db.query(
        "SELECT * FROM reengagement_campaigns WHERE is_active = TRUE"
      );
      for (const campaign of campaigns2.rows) {
        const dormantLeads = await db.query(
          `SELECT l.id, l.phone, l.email, l.full_name
           FROM leads l
           WHERE l.re_engagement_eligible = TRUE
             AND l.stage NOT IN ('admitted', 'lost')
             ${campaign.target_stage ? "AND l.stage = $2" : ""}
             AND (l.last_contacted_at IS NULL OR l.last_contacted_at < now() - ($1 || ' days')::INTERVAL)
             AND NOT EXISTS (
               SELECT 1 FROM reengagement_log rl
               WHERE rl.lead_id = l.id
                 AND rl.campaign_id = $${campaign.target_stage ? 3 : 2}
                 AND rl.attempt_number >= $${campaign.target_stage ? 4 : 3}
             )
           LIMIT 100`,
          campaign.target_stage ? [campaign.dormant_days, campaign.target_stage, campaign.id, campaign.max_attempts] : [campaign.dormant_days, campaign.id, campaign.max_attempts]
        );
        let sentCount = 0;
        for (const lead of dormantLeads.rows) {
          try {
            const attempt = await db.query(
              "SELECT COALESCE(MAX(attempt_number), 0) AS last_attempt FROM reengagement_log WHERE lead_id = $1 AND campaign_id = $2",
              [lead.id, campaign.id]
            );
            const attemptNum = parseInt(attempt.rows[0].last_attempt) + 1;
            if (attemptNum > campaign.max_attempts) continue;
            if (campaign.template_id) {
              await communicationService.send(db, tenantId, {
                leadId: lead.id,
                channel: campaign.channel,
                templateId: campaign.template_id,
                body: ""
              });
            }
            await db.query(
              `INSERT INTO reengagement_log (campaign_id, lead_id, attempt_number)
               VALUES ($1,$2,$3)`,
              [campaign.id, lead.id, attemptNum]
            );
            sentCount++;
          } catch (err) {
            logger_default.warn({ err, leadId: lead.id }, "Re-engagement send failed");
          }
        }
        if (sentCount > 0) {
          logger_default.info({ tenantId, campaignId: campaign.id, sentCount }, "Re-engagement batch sent");
        }
      }
    },
    { connection: getRedisConnection(), concurrency: 3 }
  );
  worker.on("failed", (job, err) => {
    logger_default.error({ jobId: job?.id, err }, "Re-engagement job failed");
  });
  return worker;
}
var init_reEngagementWorker = __esm({
  "server/multitenant/workers/reEngagementWorker.ts"() {
    "use strict";
    init_queues();
    init_dbPool();
    init_communicationService();
    init_logger();
  }
});

// server/multitenant/workers/installmentWorker.ts
var installmentWorker_exports = {};
__export(installmentWorker_exports, {
  startInstallmentWorker: () => startInstallmentWorker
});
import { Worker as Worker6 } from "bullmq";
function startInstallmentWorker() {
  const worker = new Worker6(
    "crm-installments",
    async (job) => {
      const { tenantId } = job.data;
      const db = await getPool(tenantId);
      const flipped = await db.query(`
        UPDATE payment_installments
        SET status = 'overdue', updated_at = now()
        WHERE status = 'pending' AND due_date < CURRENT_DATE
        RETURNING id, lead_id, amount, due_date, installment_no
      `);
      if (flipped.rowCount) {
        logger_default.info({ tenantId, count: flipped.rowCount }, "Installments marked overdue");
      }
      const overdueRows = await db.query(`
        SELECT pi.id, pi.lead_id, pi.amount, pi.due_date, pi.installment_no,
               l.full_name AS lead_name, l.phone AS lead_phone
        FROM payment_installments pi
        JOIN leads l ON l.id = pi.lead_id
        WHERE pi.status = 'overdue'
          AND l.phone IS NOT NULL
          AND (pi.reminder_sent_at IS NULL OR pi.reminder_sent_at::date < CURRENT_DATE)
        LIMIT 200
      `);
      for (const row of overdueRows.rows) {
        try {
          const msg = `Hi ${row.lead_name}, your installment #${row.installment_no} of \u20B9${parseFloat(row.amount).toLocaleString("en-IN")} was due on ${new Date(row.due_date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}. Please clear this at the earliest. Contact us for any queries.`;
          await sendAutomated(db, tenantId, {
            leadId: row.lead_id,
            origin: "reminder",
            trigger: "installment_due",
            body: msg,
            values: { amount: parseFloat(row.amount).toLocaleString("en-IN") }
          });
          await db.query(
            "UPDATE payment_installments SET reminder_sent_at = now() WHERE id = $1",
            [row.id]
          );
        } catch (err) {
          logger_default.warn({ tenantId, installmentId: row.id, err }, "Overdue WA reminder failed");
        }
      }
      const upcomingRows = await db.query(`
        SELECT pi.id, pi.lead_id, pi.amount, pi.due_date, pi.installment_no,
               l.full_name AS lead_name, l.phone AS lead_phone
        FROM payment_installments pi
        JOIN leads l ON l.id = pi.lead_id
        WHERE pi.status = 'pending'
          AND pi.due_date BETWEEN CURRENT_DATE AND CURRENT_DATE + interval '3 days'
          AND l.phone IS NOT NULL
          AND pi.reminder_sent_at IS NULL
        LIMIT 200
      `);
      for (const row of upcomingRows.rows) {
        try {
          const msg = `Hi ${row.lead_name}, a friendly reminder that installment #${row.installment_no} of \u20B9${parseFloat(row.amount).toLocaleString("en-IN")} is due on ${new Date(row.due_date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}. Please arrange payment on time. Thank you!`;
          await sendAutomated(db, tenantId, {
            leadId: row.lead_id,
            origin: "reminder",
            trigger: "installment_due",
            body: msg,
            values: { amount: parseFloat(row.amount).toLocaleString("en-IN") }
          });
          await db.query(
            "UPDATE payment_installments SET reminder_sent_at = now() WHERE id = $1",
            [row.id]
          );
        } catch (err) {
          logger_default.warn({ tenantId, installmentId: row.id, err }, "Upcoming WA reminder failed");
        }
      }
      logger_default.info(
        { tenantId, overdue: overdueRows.rowCount, upcoming: upcomingRows.rowCount },
        "Installment scan complete"
      );
    },
    { connection: getRedisConnection(), concurrency: 3 }
  );
  worker.on("failed", (job, err) => {
    logger_default.error({ jobId: job?.id, err }, "Installment job failed");
  });
  return worker;
}
var init_installmentWorker = __esm({
  "server/multitenant/workers/installmentWorker.ts"() {
    "use strict";
    init_queues();
    init_dbPool();
    init_auto();
    init_logger();
  }
});

// server/multitenant/workers/npsWorker.ts
var npsWorker_exports = {};
__export(npsWorker_exports, {
  startNpsWorker: () => startNpsWorker
});
import { Worker as Worker7 } from "bullmq";
function startNpsWorker() {
  const worker = new Worker7(
    "crm-nps",
    async (job) => {
      if (job.name !== "nps-scan") return;
      const { tenantId } = job.data;
      const db = await getPool(tenantId);
      const autoCompleted = await db.query(
        `UPDATE enrollments e
         SET completion_date = b.end_date
         FROM batches b
         WHERE e.batch_id = b.id
           AND b.end_date IS NOT NULL
           AND b.end_date::date < CURRENT_DATE
           AND e.completion_date IS NULL
         RETURNING e.lead_id, e.batch_id, b.course_id`
      );
      if (autoCompleted.rowCount && autoCompleted.rowCount > 0) {
        logger_default.info({ tenantId, count: autoCompleted.rowCount }, "Auto-completed enrollments for expired batches");
      }
      const completions = await db.query(
        `SELECT e.lead_id, e.batch_id, e.id AS enrollment_id, b.course_id,
                l.full_name, l.phone
         FROM enrollments e
         JOIN leads l ON l.id = e.lead_id
         JOIN batches b ON b.id = e.batch_id
         WHERE e.completion_date::date = (now() - interval '1 day')::date
           AND NOT EXISTS (
             SELECT 1 FROM nps_responses n
             WHERE n.lead_id = e.lead_id AND n.batch_id = e.batch_id
           )`
      );
      let sent = 0;
      for (const row of completions.rows) {
        try {
          await db.query(
            `INSERT INTO nps_responses (lead_id, batch_id, course_id, sent_at)
             VALUES ($1, $2, $3, now())
             ON CONFLICT DO NOTHING`,
            [row.lead_id, row.batch_id, row.course_id]
          );
          const msg = `Hi ${row.full_name}, congratulations on completing your course! \u{1F393}
On a scale of 0\u201310, how likely are you to recommend us to a friend or colleague?
Reply with just a number (0-10) and any feedback you'd like to share.`;
          await assertContactable(db, { phone: row.phone }, true);
          await whatsappService.sendText(row.phone, msg, await integrationSettingsService.getConfig(db, "meta_whatsapp") ?? void 0);
          sent++;
        } catch (err) {
          logger_default.warn({ tenantId, leadId: row.lead_id, err }, "NPS survey send failed");
        }
      }
      logger_default.info({ tenantId, sent }, "NPS scan complete");
    },
    { connection: getRedisConnection(), concurrency: 2 }
  );
  worker.on("failed", (job, err) => {
    logger_default.error({ jobId: job?.id, err }, "NPS worker job failed");
  });
  return worker;
}
var init_npsWorker = __esm({
  "server/multitenant/workers/npsWorker.ts"() {
    "use strict";
    init_redisClient();
    init_dbPool();
    init_whatsappService();
    init_logger();
    init_contactGuard();
    init_integrationSettingsService();
  }
});

// server/multitenant/workers/digestWorker.ts
var digestWorker_exports = {};
__export(digestWorker_exports, {
  startDigestWorker: () => startDigestWorker
});
import { Worker as Worker8 } from "bullmq";
function startDigestWorker() {
  const worker = new Worker8(
    "crm-digest",
    async (job) => {
      if (job.name !== "daily-digest") return;
      const { tenantId } = job.data;
      const db = await getPool(tenantId);
      const yesterday = /* @__PURE__ */ new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yDate = yesterday.toISOString().slice(0, 10);
      const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      const [newLeads, demosToday, overdueTasks, callStats, feesYesterday, managers] = await Promise.all([
        // New leads yesterday
        db.query(
          `SELECT COUNT(*) AS cnt FROM leads WHERE created_at::date = $1`,
          [yDate]
        ),
        // Demos today
        db.query(
          `SELECT COUNT(*) AS cnt FROM demo_sessions WHERE scheduled_at::date = $1 AND status='scheduled'`,
          [today]
        ),
        // Overdue open tasks
        db.query(
          `SELECT COUNT(*) AS cnt FROM tasks WHERE due_at < now() AND status NOT IN ('done','cancelled')`
        ),
        // Counsellor call stats yesterday
        db.query(
          `SELECT u.full_name, COUNT(a.id) AS calls,
                    ct.calls_target AS target
             FROM users u
             LEFT JOIN activity_logs a ON a.user_id = u.id
               AND a.activity_type = 'call'
               AND a.activity_date::date = $1
             LEFT JOIN counsellor_targets ct ON ct.user_id = u.id
             WHERE u.role = 'counsellor' AND u.is_active = TRUE
             GROUP BY u.full_name, ct.calls_target
             ORDER BY calls DESC`,
          [yDate]
        ),
        // Fees collected yesterday
        db.query(
          `SELECT COALESCE(SUM(amount),0) AS total, COUNT(*) AS count
             FROM payments WHERE status='completed' AND paid_at::date = $1`,
          [yDate]
        ),
        // Managers & admins with phones
        db.query(
          `SELECT full_name, phone FROM users
             WHERE role IN ('admin','manager') AND is_active = TRUE AND phone IS NOT NULL`
        )
      ]);
      if (!managers.rows.length) {
        logger_default.info({ tenantId }, "Digest: no managers with phone, skipping");
        return;
      }
      const newLeadCnt = parseInt(newLeads.rows[0].cnt);
      const demosCnt = parseInt(demosToday.rows[0].cnt);
      const overdueTask = parseInt(overdueTasks.rows[0].cnt);
      const feesTotal = parseFloat(feesYesterday.rows[0].total);
      const feesCnt = parseInt(feesYesterday.rows[0].count);
      const callLines = callStats.rows.map((r) => `  \u2022 ${r.full_name}: ${r.calls}${r.target ? `/${r.target}` : ""} calls`).join("\n");
      const dateStr = yesterday.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
      const msg = [
        `\u{1F4CA} *Daily CRM Digest \u2014 ${dateStr}*`,
        ``,
        `\u{1F195} New Leads: *${newLeadCnt}*`,
        `\u{1F4C5} Demos Today: *${demosCnt}*`,
        `\u26A0\uFE0F Overdue Tasks: *${overdueTask}*`,
        `\u{1F4B0} Fees Collected: *\u20B9${feesTotal.toLocaleString("en-IN")}* (${feesCnt} payment${feesCnt !== 1 ? "s" : ""})`,
        ``,
        callLines ? `\u{1F4DE} Counsellor Calls (Yesterday):
${callLines}` : null
      ].filter(Boolean).join("\n");
      let sent = 0;
      for (const mgr of managers.rows) {
        try {
          await whatsappService.sendText(mgr.phone, msg, await integrationSettingsService.getConfig(db, "meta_whatsapp") ?? void 0);
          sent++;
        } catch (err) {
          logger_default.warn({ tenantId, manager: mgr.full_name, err }, "Digest send failed");
        }
      }
      logger_default.info({ tenantId, sent, managers: managers.rowCount }, "Daily digest sent");
    },
    { connection: getRedisConnection(), concurrency: 2 }
  );
  worker.on("failed", (job, err) => {
    logger_default.error({ jobId: job?.id, err }, "Digest worker job failed");
  });
  return worker;
}
var init_digestWorker = __esm({
  "server/multitenant/workers/digestWorker.ts"() {
    "use strict";
    init_redisClient();
    init_dbPool();
    init_whatsappService();
    init_logger();
    init_integrationSettingsService();
  }
});

// server/multitenant/workers/webhookWorker.ts
var webhookWorker_exports = {};
__export(webhookWorker_exports, {
  startWebhookWorker: () => startWebhookWorker
});
import { Worker as Worker9 } from "bullmq";
function startWebhookWorker() {
  const worker = new Worker9(
    "crm-webhook-delivery",
    async (job) => {
      const attempt = job.attemptsMade + 1;
      await deliverWebhook(job.data, attempt, attempt >= (job.opts.attempts ?? 1));
    },
    { connection: getRedisConnection(), concurrency: 10 }
  );
  worker.on("failed", (job, err) => {
    logger_default.error({ jobId: job?.id, err }, "Webhook delivery job failed");
  });
  return worker;
}
var init_webhookWorker = __esm({
  "server/multitenant/workers/webhookWorker.ts"() {
    "use strict";
    init_queues();
    init_webhookDelivery();
    init_logger();
  }
});

// server/multitenant/queues/npsQueue.ts
var npsQueue_exports = {};
__export(npsQueue_exports, {
  getNpsQueue: () => getNpsQueue,
  startNpsCron: () => startNpsCron
});
import { Queue as Queue8 } from "bullmq";
function getNpsQueue() {
  if (!_queue8) {
    _queue8 = new Queue8("crm-nps", { connection: getRedisConnection() });
  }
  return _queue8;
}
async function startNpsCron(tenantIds) {
  const q = getNpsQueue();
  for (const tenantId of tenantIds) {
    await q.upsertJobScheduler(
      `nps-scan-${tenantId}`,
      { pattern: "30 4 * * *", tz: "Asia/Kolkata" },
      {
        name: "nps-scan",
        data: { tenantId },
        opts: { removeOnComplete: { count: 5 }, removeOnFail: { count: 5 } }
      }
    );
  }
}
var _queue8;
var init_npsQueue = __esm({
  "server/multitenant/queues/npsQueue.ts"() {
    "use strict";
    init_redisClient();
    _queue8 = null;
  }
});

// server/multitenant/queues/digestQueue.ts
var digestQueue_exports = {};
__export(digestQueue_exports, {
  startDigestCron: () => startDigestCron
});
import { Queue as Queue9 } from "bullmq";
function getDigestQueue() {
  if (!_queue9) {
    _queue9 = new Queue9("crm-digest", { connection: getRedisConnection() });
  }
  return _queue9;
}
async function startDigestCron(tenantIds) {
  const q = getDigestQueue();
  for (const tenantId of tenantIds) {
    await q.upsertJobScheduler(
      `digest-${tenantId}`,
      { pattern: "30 2 * * *", tz: "Asia/Kolkata" },
      {
        name: "daily-digest",
        data: { tenantId },
        opts: { removeOnComplete: { count: 5 }, removeOnFail: { count: 5 } }
      }
    );
  }
}
var _queue9;
var init_digestQueue = __esm({
  "server/multitenant/queues/digestQueue.ts"() {
    "use strict";
    init_redisClient();
    _queue9 = null;
  }
});

// server/multitenant/start.ts
init_env();

// server/multitenant/tenant/ensureReady.ts
init_dbPool();
init_registry();
init_logger();
init_env();
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
var MIGRATIONS_DIR = env.NODE_ENV === "production" ? path.resolve(process.cwd(), "dist/multitenant/migrations") : path.resolve(fileURLToPath(new URL(".", import.meta.url)), "../migrations");
async function runMigrations(pool, tenantId) {
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock(hashtext($1))", [tenantId]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name VARCHAR(255) PRIMARY KEY,
        run_on TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files) {
      const exists = await client.query(
        "SELECT 1 FROM schema_migrations WHERE name = $1",
        [file]
      );
      if ((exists.rowCount ?? 0) > 0) continue;
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf-8");
      if (env.MIGRATION_TRANSACTION_ENABLED) {
        await client.query("BEGIN");
        try {
          await client.query(sql);
          await client.query(
            "INSERT INTO schema_migrations(name) VALUES($1)",
            [file]
          );
          await client.query("COMMIT");
        } catch (err) {
          await client.query("ROLLBACK");
          throw err;
        }
      } else {
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations(name) VALUES($1)",
          [file]
        );
      }
      logger_default.info({ tenantId, migration: file }, "Migration applied");
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock(hashtext($1))", [tenantId]);
    client.release();
  }
}
async function ensureAllTenantsReady() {
  const registry2 = getRegistry();
  for (const tenantId of Object.keys(registry2.tenants)) {
    await ensureTenantReady(tenantId);
  }
}
async function ensureTenantReady(tenantId) {
  const pool = await getPool(tenantId);
  await runMigrations(pool, tenantId);
  logger_default.info({ tenantId }, "Tenant schema ready");
}

// server/multitenant/server.ts
import express from "express";
import { createServer, request as httpRequest } from "http";
import { Server as SocketIOServer } from "socket.io";
import path3 from "path";

// server/multitenant/middleware/security.ts
init_env();
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
var helmetMiddleware = helmet({
  contentSecurityPolicy: env.NODE_ENV === "production",
  crossOriginEmbedderPolicy: false
});
var corsMiddleware = cors({
  origin: env.CORS_ORIGINS.split(",").map((o) => o.trim()),
  credentials: true
});
var authRateLimit = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: 20,
  // Stricter for auth endpoints
  message: { ok: false, code: "RATE_LIMITED", message: "Too many requests" },
  standardHeaders: true,
  legacyHeaders: false
});
var apiRateLimit = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX,
  message: { ok: false, code: "RATE_LIMITED", message: "Too many requests" },
  standardHeaders: true,
  legacyHeaders: false
});

// server/multitenant/middleware/errorHandler.ts
init_logger();
function errorHandler(err, req, res, _next) {
  const status = err.status ?? 500;
  const message = err instanceof Error ? err.message : "Internal server error";
  logger_default.error({ err, path: req.path, method: req.method }, "Unhandled error");
  if (res.headersSent) return;
  res.status(status).json({
    ok: false,
    code: status < 500 ? "REQUEST_REFUSED" : "INTERNAL_ERROR",
    message: status >= 500 && process.env.NODE_ENV === "production" ? "An unexpected error occurred" : message
  });
}

// server/multitenant/middleware/patchAsyncErrors.ts
import { createRequire } from "module";
var require2 = createRequire(import.meta.url);
function patchAsyncErrors() {
  const Layer = require2("express/lib/router/layer");
  Layer.prototype.handle_request = function(req, res, next) {
    const handle = this.handle;
    if (handle.length > 3) return next();
    try {
      const ret = handle(req, res, next);
      if (ret && typeof ret.catch === "function") {
        ret.catch(next);
      }
    } catch (err) {
      next(err);
    }
  };
}

// server/multitenant/server.ts
init_env();
init_ioRegistry();

// server/multitenant/routes/auth.ts
import { Router } from "express";
import bcrypt from "bcryptjs";
import crypto2 from "crypto";

// server/multitenant/auth/jwt.ts
init_env();
import jwt from "jsonwebtoken";
var EXPIRY = "7d";
function signToken(payload) {
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: EXPIRY });
}
function verifyToken(token) {
  return jwt.verify(token, env.JWT_SECRET);
}

// server/multitenant/auth/tenantGuard.ts
init_dbPool();
init_registry();
init_logger();
async function tenantFromHeader(req, res, next) {
  try {
    req.tenantId = TENANT_ID;
    req.db = await getPool(TENANT_ID);
    next();
  } catch (err) {
    logger_default.error({ err }, "Failed to get DB pool");
    res.status(503).json({ ok: false, code: "DB_UNAVAILABLE", message: "Database unavailable" });
  }
}
function authAndTenantGuard(req, res, next) {
  const authHeader2 = req.headers["authorization"];
  if (!authHeader2?.startsWith("Bearer ")) {
    res.status(401).json({ ok: false, code: "MISSING_TOKEN", message: "Bearer token required" });
    return;
  }
  const token = authHeader2.slice(7);
  try {
    const payload = verifyToken(token);
    if (payload.tenantId !== req.tenantId) {
      res.status(403).json({ ok: false, code: "TENANT_MISMATCH", message: "Token tenant mismatch" });
      return;
    }
    req.user = payload;
    next();
  } catch {
    res.status(401).json({ ok: false, code: "INVALID_TOKEN", message: "Invalid or expired token" });
  }
}
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ ok: false, code: "FORBIDDEN", message: "Insufficient permissions" });
      return;
    }
    next();
  };
}

// shared/types.ts
import { z as z2 } from "zod";
var loginSchema = z2.object({
  username: z2.string().min(1),
  password: z2.string().min(1)
});
var leadQuerySchema = z2.object({
  // Free-text stage key — validated against the tenant's pipeline_stages table, not a
  // fixed list, so any business can filter by its own custom stages.
  stage: z2.string().min(1).optional(),
  source: z2.enum(["meta_ads", "website", "manual", "excel_import", "walk_in", "phone", "referral", "whatsapp"]).optional(),
  assignedTo: z2.string().uuid().optional(),
  campaignId: z2.string().uuid().optional(),
  search: z2.string().optional(),
  // name / phone / email
  fromDate: z2.string().optional(),
  toDate: z2.string().optional(),
  page: z2.coerce.number().int().min(1).default(1),
  limit: z2.coerce.number().int().min(1).max(200).default(50)
});
var taskQuerySchema = z2.object({
  assignedTo: z2.string().uuid().optional(),
  status: z2.enum(["pending", "in_progress", "done", "overdue", "cancelled"]).optional(),
  dueToday: z2.coerce.boolean().optional(),
  overdue: z2.coerce.boolean().optional(),
  page: z2.coerce.number().int().min(1).default(1),
  limit: z2.coerce.number().int().min(1).max(200).default(50)
});
var sendMessageSchema = z2.object({
  leadId: z2.string().uuid(),
  channel: z2.enum(["whatsapp", "email", "sms", "ivr", "manual_call"]),
  templateId: z2.string().uuid().optional(),
  subject: z2.string().optional(),
  body: z2.string().min(1),
  taskId: z2.string().uuid().optional()
});
var reportExportSchema = z2.object({
  type: z2.enum(["funnel", "counsellor", "campaign_roi", "conversion", "all_leads", "pipeline_value"]),
  format: z2.enum(["pdf", "excel"]),
  fromDate: z2.string().optional(),
  toDate: z2.string().optional(),
  counsellorId: z2.string().uuid().optional(),
  campaignId: z2.string().uuid().optional()
});

// server/multitenant/routes/auth.ts
init_emailService();
init_smsService();
init_integrationSettingsService();
init_env();
init_logger();
var router = Router();
router.post("/login", authRateLimit, tenantFromHeader, async (req, res) => {
  const parsed2 = loginSchema.safeParse(req.body);
  if (!parsed2.success) {
    res.status(400).json({ ok: false, code: "VALIDATION_ERROR", message: "Invalid input" });
    return;
  }
  const { username, password } = parsed2.data;
  const result = await req.db.query(
    "SELECT * FROM users WHERE username = $1 AND is_active = TRUE",
    [username]
  );
  const user = result.rows[0];
  if (!user || !await bcrypt.compare(password, user.password_hash)) {
    res.status(401).json({ ok: false, code: "INVALID_CREDENTIALS", message: "Invalid username or password" });
    return;
  }
  const token = signToken({ sub: user.id, tenantId: req.tenantId, role: user.role });
  res.json({
    ok: true,
    token,
    tenantId: req.tenantId,
    user: {
      id: user.id,
      username: user.username,
      fullName: user.full_name,
      role: user.role,
      email: user.email,
      emailVerified: user.email_verified ?? true
    }
  });
});
router.post("/forgot-password", authRateLimit, tenantFromHeader, async (req, res) => {
  const { username } = req.body;
  if (!username?.trim()) {
    res.status(400).json({ ok: false, message: "username required" });
    return;
  }
  const result = await req.db.query(
    "SELECT id, email, full_name FROM users WHERE username = $1 AND is_active = TRUE",
    [username.trim()]
  );
  res.json({ ok: true, message: "If that account exists, a reset token has been sent." });
  const user = result.rows[0];
  if (!user) return;
  const token = crypto2.randomBytes(32).toString("hex");
  const tokenHash = crypto2.createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + 60 * 60 * 1e3);
  await req.db.query(
    "INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)",
    [user.id, tokenHash, expiresAt]
  );
  const emailConfig = await integrationSettingsService.getConfig(req.db, "sendgrid_email");
  const smsConfig = await integrationSettingsService.getConfig(req.db, "msg91_sms");
  if ((emailConfig?.apiKey || env.SENDGRID_API_KEY) && user.email) {
    try {
      await emailService.send(
        user.email,
        "Password Reset \u2014 Aadhirai CRM",
        `<p>Hi ${user.full_name ?? username},</p>
         <p>You requested a password reset. Use the token below on the login page within <strong>1 hour</strong>:</p>
         <p style="font-family:monospace;font-size:1.3em;letter-spacing:0.08em;background:#f3f4f6;padding:12px 16px;border-radius:6px">${token}</p>
         <p style="color:#6b7280;font-size:0.85em">If you did not request this, you can safely ignore this email.</p>`,
        user.full_name,
        emailConfig ?? void 0
      );
    } catch (err) {
      logger_default.warn({ err }, "Failed to send password reset email");
    }
  } else if ((smsConfig?.authKey || env.MSG91_AUTH_KEY) && user.phone) {
    try {
      await smsService.send(
        user.phone,
        `Aadhirai CRM password reset token (valid 1 hr): ${token}  Do not share this with anyone.`,
        smsConfig ?? void 0
      );
    } catch (err) {
      logger_default.warn({ err }, "Failed to send password reset SMS");
    }
  } else {
    logger_default.info({ token, userId: user.id, username }, "\u2500\u2500 PASSWORD RESET TOKEN (dev/no-email/no-phone) \u2500\u2500");
  }
});
router.post("/reset-password", authRateLimit, tenantFromHeader, async (req, res) => {
  const { token, newPassword } = req.body;
  if (!token || !newPassword || newPassword.length < 8) {
    res.status(400).json({ ok: false, message: "token and newPassword (min 8 chars) required" });
    return;
  }
  const tokenHash = crypto2.createHash("sha256").update(token.trim()).digest("hex");
  const result = await req.db.query(
    "SELECT * FROM password_reset_tokens WHERE token_hash = $1 AND used = FALSE AND expires_at > now()",
    [tokenHash]
  );
  const row = result.rows[0];
  if (!row) {
    res.status(400).json({ ok: false, code: "INVALID_TOKEN", message: "Invalid or expired reset token" });
    return;
  }
  const hash = await bcrypt.hash(newPassword, 12);
  await Promise.all([
    req.db.query("UPDATE users SET password_hash = $1 WHERE id = $2", [hash, row.user_id]),
    req.db.query("UPDATE password_reset_tokens SET used = TRUE WHERE id = $1", [row.id])
  ]);
  res.json({ ok: true, message: "Password updated. You can now sign in." });
});
router.patch(
  "/profile",
  tenantFromHeader,
  authAndTenantGuard,
  async (req, res) => {
    const { fullName, email, phone: phone2, currentPassword, newPassword } = req.body;
    const userId = req.user.sub;
    if (newPassword) {
      if (!currentPassword) {
        res.status(400).json({ ok: false, message: "currentPassword required" });
        return;
      }
      if (newPassword.length < 8) {
        res.status(400).json({ ok: false, message: "newPassword must be at least 8 characters" });
        return;
      }
      const userRow = await req.db.query("SELECT password_hash FROM users WHERE id = $1", [userId]);
      if (!userRow.rows[0]) {
        res.status(404).json({ ok: false, message: "User not found" });
        return;
      }
      const valid = await bcrypt.compare(currentPassword, userRow.rows[0].password_hash);
      if (!valid) {
        res.status(401).json({ ok: false, message: "Current password is incorrect" });
        return;
      }
    }
    const sets = [];
    const params = [userId];
    let p = 2;
    if (fullName !== void 0) {
      sets.push(`full_name = $${p++}`);
      params.push(fullName);
    }
    if (email !== void 0) {
      sets.push(`email = $${p++}`);
      params.push(email);
    }
    if (phone2 !== void 0) {
      sets.push(`phone = $${p++}`);
      params.push(phone2);
    }
    if (newPassword) {
      sets.push(`password_hash = $${p++}`);
      params.push(await bcrypt.hash(newPassword, 12));
    }
    if (!sets.length) {
      res.json({ ok: true });
      return;
    }
    const result = await req.db.query(
      `UPDATE users SET ${sets.join(", ")} WHERE id = $1
       RETURNING id, username, full_name, email, phone, role`,
      params
    );
    res.json({ ok: true, data: result.rows[0] });
  }
);
router.get(
  "/me",
  tenantFromHeader,
  authAndTenantGuard,
  async (req, res) => {
    const result = await req.db.query(
      "SELECT id, username, full_name, email, phone, role, email_verified FROM users WHERE id = $1",
      [req.user.sub]
    );
    if (!result.rows[0]) {
      res.status(404).json({ ok: false, code: "NOT_FOUND", message: "User not found" });
      return;
    }
    res.json({ ok: true, data: result.rows[0] });
  }
);
var auth_default = router;

// server/multitenant/routes/leads.ts
import { Router as Router2 } from "express";

// server/multitenant/services/duplicateDetectionService.ts
var duplicateDetectionService = {
  async check(db, data) {
    const byPhone = await db.query(
      "SELECT id, lead_no FROM leads WHERE phone = $1 AND is_duplicate = FALSE LIMIT 1",
      [data.phone]
    );
    if (byPhone.rows[0]) {
      return {
        isDuplicate: true,
        matchedLeadId: byPhone.rows[0].id,
        matchedLeadNo: byPhone.rows[0].lead_no,
        confidence: "exact_phone"
      };
    }
    if (data.email) {
      const byEmail = await db.query(
        "SELECT id, lead_no FROM leads WHERE email = $1 AND is_duplicate = FALSE LIMIT 1",
        [data.email]
      );
      if (byEmail.rows[0]) {
        return {
          isDuplicate: true,
          matchedLeadId: byEmail.rows[0].id,
          matchedLeadNo: byEmail.rows[0].lead_no,
          confidence: "exact_email"
        };
      }
    }
    try {
      const byName = await db.query(
        `SELECT id, lead_no FROM leads
         WHERE similarity(full_name, $1) > 0.8
           AND is_duplicate = FALSE
         ORDER BY similarity(full_name, $1) DESC
         LIMIT 1`,
        [data.fullName]
      );
      if (byName.rows[0]) {
        return {
          isDuplicate: true,
          matchedLeadId: byName.rows[0].id,
          matchedLeadNo: byName.rows[0].lead_no,
          confidence: "fuzzy_name"
        };
      }
    } catch {
    }
    return { isDuplicate: false, confidence: "none" };
  },
  async merge(db, duplicateId, masterId, mergedBy) {
    await db.query("UPDATE tasks SET lead_id = $1 WHERE lead_id = $2", [masterId, duplicateId]);
    await db.query("UPDATE communication_logs SET lead_id = $1 WHERE lead_id = $2", [masterId, duplicateId]);
    await db.query("UPDATE lead_stage_history SET lead_id = $1 WHERE lead_id = $2", [masterId, duplicateId]);
    await db.query("UPDATE opportunities SET lead_id = $1 WHERE lead_id = $2", [masterId, duplicateId]);
    await db.query(
      "UPDATE leads SET is_duplicate = TRUE, duplicate_of = $1, updated_at = now() WHERE id = $2",
      [masterId, duplicateId]
    );
    return { merged: duplicateId, into: masterId };
  }
};

// server/multitenant/services/leadService.ts
init_leadScoringService();
init_auto();

// server/multitenant/services/automationService.ts
init_automationQueue();
init_webhookQueue();
init_webhookDispatchService();
init_logger();
var automationService = {
  async processEvent(db, tenantId, event, leadId, context = {}) {
    const rules = await db.query(
      `SELECT * FROM automation_rules
       WHERE trigger_event = $1 AND is_active = TRUE
       ORDER BY created_at ASC`,
      [event]
    );
    const leadDataRes = await db.query(
      `SELECT course_id, assigned_to, stage, source FROM leads WHERE id = $1`,
      [leadId]
    );
    const leadContext = { ...leadDataRes.rows[0] ?? {}, ...context };
    for (const rule of rules.rows) {
      if (rule.trigger_conditions) {
        const conditions = rule.trigger_conditions;
        const match = Object.entries(conditions).every(
          ([k, v]) => leadContext[k] === v
        );
        if (!match) continue;
      }
      await automationQueue.add(
        "execute-rule",
        {
          tenantId,
          ruleId: rule.id,
          leadId,
          actions: rule.actions,
          context
        },
        {
          delay: rule.delay_minutes * 60 * 1e3,
          attempts: 3,
          backoff: { type: "exponential", delay: 5e3 },
          removeOnComplete: { count: 1e3 },
          removeOnFail: { count: 500 }
        }
      );
      logger_default.debug({ ruleId: rule.id, leadId, event }, "Automation rule enqueued");
    }
    webhookDispatchService.dispatch(db, tenantId, event, { leadId, ...leadContext }).catch((err) => logger_default.warn({ err, tenantId, event, leadId }, "Webhook dispatch failed"));
  },
  /**
   * Bulk variant — fetches matching rules ONCE then enqueues all jobs via Redis pipeline.
   * Use this instead of calling processEvent() in a loop for large lead sets (100+).
   */
  async processEventBulk(db, tenantId, event, leadIds, context = {}) {
    if (!leadIds.length) return;
    const [rules, subs] = await Promise.all([
      db.query(
        `SELECT * FROM automation_rules
         WHERE trigger_event = $1 AND is_active = TRUE
         ORDER BY created_at ASC`,
        [event]
      ),
      db.query(
        "SELECT id, target_url, secret FROM webhook_subscriptions WHERE is_active = TRUE AND $1 = ANY(event_types)",
        [event]
      )
    ]);
    if (!rules.rows.length && !subs.rows.length) return;
    const leadRows = await db.query(
      `SELECT id, course_id, assigned_to, stage, source FROM leads WHERE id = ANY($1::uuid[])`,
      [leadIds]
    );
    const leadDataMap = new Map(
      leadRows.rows.map((r) => [r.id, { course_id: r.course_id, assigned_to: r.assigned_to, stage: r.stage, source: r.source }])
    );
    const CHUNK = 1e3;
    if (rules.rows.length) {
      for (let offset = 0; offset < leadIds.length; offset += CHUNK) {
        const chunk = leadIds.slice(offset, offset + CHUNK);
        const jobs = chunk.flatMap((leadId) => {
          const leadContext = { ...leadDataMap.get(leadId) ?? {}, ...context };
          return rules.rows.filter((rule) => {
            if (!rule.trigger_conditions) return true;
            const conds = rule.trigger_conditions;
            return Object.entries(conds).every(([k, v]) => leadContext[k] === v);
          }).map((rule) => ({
            name: "execute-rule",
            data: {
              tenantId,
              ruleId: rule.id,
              leadId,
              actions: rule.actions,
              context
            },
            opts: {
              delay: rule.delay_minutes * 60 * 1e3,
              attempts: 3,
              backoff: { type: "exponential", delay: 5e3 },
              removeOnComplete: { count: 1e3 },
              removeOnFail: { count: 500 }
            }
          }));
        });
        if (jobs.length) {
          await automationQueue.addBulk(jobs);
          logger_default.debug({ event, tenantId, count: jobs.length }, "Automation bulk chunk enqueued");
        }
      }
    }
    if (subs.rows.length) {
      for (const leadId of leadIds) {
        const leadContext = { ...leadDataMap.get(leadId) ?? {}, ...context };
        for (const sub of subs.rows) {
          const delivery = await db.query(
            `INSERT INTO webhook_deliveries (subscription_id, target_url, event_type, payload, status)
             VALUES ($1,$2,$3,$4,'pending') RETURNING id`,
            [sub.id, sub.target_url, event, JSON.stringify({ leadId, ...leadContext })]
          );
          await webhookQueue.add("deliver", {
            tenantId,
            deliveryId: delivery.rows[0].id,
            targetUrl: sub.target_url,
            secret: sub.secret,
            eventType: event,
            payload: { leadId, ...leadContext }
          }).catch((err) => logger_default.warn({ err, tenantId, event, leadId }, "Webhook enqueue failed"));
        }
      }
    }
    logger_default.info({ event, tenantId, leadCount: leadIds.length, ruleCount: rules.rows.length, subCount: subs.rows.length }, "Automation bulk enqueue complete");
  }
};

// server/multitenant/services/leadService.ts
init_socketEmitter();
init_notificationService();
init_logger();
init_events();
init_stages();
var SELF_CONTACTED = ["whatsapp", "website", "meta_ads", "facebook", "instagram"];
var leadService = {
  async list(db, tenantId, query) {
    const conditions = ["1=1"];
    const params = [];
    let p = 1;
    if (query.stage) {
      conditions.push(`stage = $${p++}`);
      params.push(query.stage);
    }
    if (query.source) {
      conditions.push(`source = $${p++}`);
      params.push(query.source);
    }
    if (query.assignedTo) {
      conditions.push(`assigned_to = $${p++}`);
      params.push(query.assignedTo);
    }
    if (query.campaignId) {
      conditions.push(`campaign_id = $${p++}`);
      params.push(query.campaignId);
    }
    if (query.search) {
      conditions.push(`(l.full_name ILIKE $${p} OR l.phone ILIKE $${p} OR l.email ILIKE $${p})`);
      params.push(`%${query.search}%`);
      p++;
    }
    if (query.fromDate) {
      conditions.push(`l.created_at >= $${p++}`);
      params.push(query.fromDate);
    }
    if (query.toDate) {
      conditions.push(`l.created_at <= $${p++}`);
      params.push(query.toDate);
    }
    const agingFilter = query.aging;
    if (agingFilter === "fresh") conditions.push(`EXTRACT(EPOCH FROM (now() - COALESCE((SELECT MAX(changed_at) FROM lead_stage_history WHERE lead_id=l.id), l.created_at)))/86400 < 3`);
    if (agingFilter === "aging") conditions.push(`EXTRACT(EPOCH FROM (now() - COALESCE((SELECT MAX(changed_at) FROM lead_stage_history WHERE lead_id=l.id), l.created_at)))/86400 BETWEEN 3 AND 7`);
    if (agingFilter === "stale") conditions.push(`EXTRACT(EPOCH FROM (now() - COALESCE((SELECT MAX(changed_at) FROM lead_stage_history WHERE lead_id=l.id), l.created_at)))/86400 > 7`);
    const where2 = conditions.join(" AND ");
    const offset = (query.page - 1) * query.limit;
    const [rows, count] = await Promise.all([
      db.query(
        `SELECT l.*, u.full_name AS assigned_to_name, c.name AS course_name,
                ROUND(EXTRACT(EPOCH FROM (now() - COALESCE(
                  (SELECT MAX(changed_at) FROM lead_stage_history WHERE lead_id = l.id),
                  l.created_at
                )))/86400)::int AS days_in_stage
         FROM leads l
         LEFT JOIN users u ON l.assigned_to = u.id
         LEFT JOIN courses c ON l.course_id = c.id
         WHERE ${where2}
         ORDER BY l.created_at DESC
         LIMIT $${p} OFFSET $${p + 1}`,
        [...params, query.limit, offset]
      ),
      db.query(`SELECT COUNT(*) FROM leads l WHERE ${where2}`, params)
    ]);
    return {
      data: rows.rows,
      meta: {
        total: parseInt(count.rows[0].count),
        page: query.page,
        limit: query.limit
      }
    };
  },
  async getById(db, id) {
    const [lead, stageHistory, tasks2, comms, referrer, referrals, interests] = await Promise.all([
      db.query(
        `SELECT l.*, u.full_name AS assigned_to_name, c.name AS course_name, camp.name AS campaign_name
         FROM leads l
         LEFT JOIN users u ON l.assigned_to = u.id
         LEFT JOIN courses c ON l.course_id = c.id
         LEFT JOIN campaigns camp ON l.campaign_id = camp.id
         WHERE l.id = $1`,
        [id]
      ),
      db.query(
        "SELECT * FROM lead_stage_history WHERE lead_id = $1 ORDER BY changed_at DESC",
        [id]
      ),
      db.query(
        "SELECT t.*, u.full_name AS assigned_to_name FROM tasks t LEFT JOIN users u ON t.assigned_to = u.id WHERE t.lead_id = $1 ORDER BY t.due_at DESC LIMIT 20",
        [id]
      ),
      db.query(
        "SELECT * FROM communication_logs WHERE lead_id = $1 ORDER BY created_at DESC LIMIT 50",
        [id]
      ),
      // Who referred this lead?
      db.query(
        "SELECT id, full_name, phone, stage FROM leads WHERE id = (SELECT referred_by FROM leads WHERE id = $1)",
        [id]
      ),
      // Leads this person has referred
      db.query(
        "SELECT id, full_name, phone, stage, admitted_at FROM leads WHERE referred_by = $1 ORDER BY created_at DESC LIMIT 10",
        [id]
      ),
      // Multi-course interests
      db.query(
        `SELECT o.*, c.name AS course_name, c.fee AS course_fee
         FROM opportunities o LEFT JOIN courses c ON c.id = o.course_id
         WHERE o.lead_id = $1 ORDER BY o.created_at ASC`,
        [id]
      )
    ]);
    if (!lead.rows[0]) return null;
    return {
      ...lead.rows[0],
      stageHistory: stageHistory.rows,
      tasks: tasks2.rows,
      communications: comms.rows,
      referrer: referrer.rows[0] ?? null,
      referrals: referrals.rows,
      courseInterests: interests.rows
    };
  },
  async create(db, tenantId, data, createdBy) {
    let dupResult = { isDuplicate: false, confidence: "none" };
    try {
      dupResult = await duplicateDetectionService.check(db, {
        phone: data.phone,
        email: data.email ?? void 0,
        fullName: data.fullName
      });
    } catch (err) {
      logger_default.warn({ err, tenantId }, "Duplicate detection failed; proceeding without duplicate flag");
    }
    const score = leadScoringService.calculateInitial(data);
    const insertValues = [
      data.fullName,
      data.email,
      data.phone,
      data.alternatePhone,
      data.city,
      data.qualification,
      data.courseId,
      data.source,
      data.campaignId,
      data.adId,
      data.formId,
      score,
      data.assignedTo,
      dupResult.isDuplicate,
      dupResult.matchedLeadId ?? null,
      data.referredBy ?? null,
      JSON.stringify(data.customFields ?? {})
    ];
    let result;
    try {
      result = await db.query(
        `INSERT INTO leads
           (full_name, email, phone, alternate_phone, city, qualification,
            course_id, source, campaign_id, ad_id, form_id, stage,
            lead_score, assigned_to, is_duplicate, duplicate_of, referred_by, custom_fields)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'new',$12,$13,$14,$15,$16,$17)
         RETURNING *`,
        insertValues
      );
    } catch (err) {
      if (err?.code === "42703" && String(err?.message ?? "").includes("referred_by")) {
        result = await db.query(
          `INSERT INTO leads
             (full_name, email, phone, alternate_phone, city, qualification,
              course_id, source, campaign_id, ad_id, form_id, stage,
              lead_score, assigned_to, is_duplicate, duplicate_of)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'new',$12,$13,$14,$15)
           RETURNING *`,
          insertValues.slice(0, 15)
        );
      } else {
        throw err;
      }
    }
    const lead = result.rows[0];
    await db.query(
      "INSERT INTO lead_stage_history (lead_id, to_stage, changed_by) VALUES ($1, 'new', $2)",
      [lead.id, createdBy ?? null]
    );
    if (SELF_CONTACTED.includes(String(data.source))) {
      await db.query(
        `UPDATE leads SET consent_status='opted_in', consent_source=$2, consent_at=now(),
           last_reply_at = CASE WHEN $2 = 'whatsapp' THEN now() ELSE last_reply_at END WHERE id=$1`,
        [lead.id, data.source]
      );
    }
    try {
      await automationService.processEvent(db, tenantId, "lead_created", lead.id, {
        stage: "new",
        source: data.source
      });
    } catch (err) {
      logger_default.warn({ err, tenantId, leadId: lead.id }, "Automation hook failed after lead creation");
    }
    emitToTenant(tenantId, "lead:created", { leadId: lead.id, leadNo: lead.lead_no });
    emitEvent(db, tenantId, "lead.created", { lead_id: lead.id });
    logger_default.info({ leadId: lead.id, leadNo: lead.lead_no, tenantId }, "Lead created");
    return { lead, duplicate: dupResult };
  },
  async updateStage(db, tenantId, id, toStage, changedBy, note) {
    const prev = await db.query("SELECT stage FROM leads WHERE id = $1", [id]);
    if (!prev.rows[0]) throw Object.assign(new Error("Lead not found"), { status: 404 });
    const fromStage = prev.rows[0].stage;
    if (fromStage === toStage) return prev.rows[0];
    const stageRow = await db.query(
      "SELECT is_won, is_lost FROM pipeline_stages WHERE key = $1",
      [toStage]
    );
    const isWon = stageRow.rows[0]?.is_won ?? false;
    const admittedClause = isWon ? ", admitted_at = now()" : "";
    await db.query(
      `UPDATE leads SET stage = $1, updated_at = now()${admittedClause} WHERE id = $2`,
      [toStage, id]
    );
    await db.query(
      "INSERT INTO lead_stage_history (lead_id, from_stage, to_stage, changed_by, note) VALUES ($1,$2,$3,$4,$5)",
      [id, fromStage, toStage, changedBy, note ?? null]
    );
    automationService.processEvent(db, tenantId, "lead_stage_changed", id, {
      fromStage,
      toStage
    }).catch((err) => logger_default.warn({ err, tenantId, leadId: id }, "Automation hook failed on stage change"));
    if (isWon) {
      try {
        const refRow = await db.query(
          `SELECT l2.full_name AS referrer_name, l2.phone AS referrer_phone,
                  l.full_name AS referred_name, l.referred_by
           FROM leads l
           JOIN leads l2 ON l2.id = l.referred_by
           WHERE l.id = $1 AND l.referred_by IS NOT NULL`,
          [id]
        );
        if (refRow.rows[0]) {
          const { referrer_name, referred_name } = refRow.rows[0];
          const msg = `Hi ${referrer_name}, great news! ${referred_name}, whom you referred, has successfully enrolled. Thank you for spreading the word \u2014 we truly appreciate it!`;
          await sendAutomated(db, tenantId, { leadId: refRow.rows[0].referred_by, origin: "reminder", trigger: "referral_thanks", body: msg });
          await db.query(
            `INSERT INTO referral_rewards (referrer_id, referred_id, reward_type, status, sent_at)
             SELECT l.referred_by, l.id, 'whatsapp_thankyou', 'sent', now()
             FROM leads l WHERE l.id = $1
             ON CONFLICT (referrer_id, referred_id) DO UPDATE SET status='sent', sent_at=now()`,
            [id]
          );
          logger_default.info({ tenantId, leadId: id }, "Referral thank-you WhatsApp sent");
        }
      } catch (err) {
        logger_default.warn({ tenantId, leadId: id, err }, "Referral thank-you failed");
      }
    }
    emitEvent(db, tenantId, "lead.stage_changed", { lead_id: id, from_stage: toApiStage(fromStage), to_stage: toApiStage(toStage) });
    emitToTenant(tenantId, "lead:stage_changed", { leadId: id, from: fromStage, to: toStage });
    return { id, fromStage, toStage };
  },
  async assign(db, tenantId, id, toUserId) {
    await db.query(
      "UPDATE leads SET assigned_to = $1, updated_at = now() WHERE id = $2",
      [toUserId, id]
    );
    automationService.processEvent(db, tenantId, "lead_assigned", id, { toUserId }).catch((err) => logger_default.warn({ err, tenantId, leadId: id }, "Automation hook failed on assign"));
    notificationService.notify(
      db,
      tenantId,
      toUserId,
      "lead_assigned",
      "New lead assigned to you",
      { leadId: id }
    ).catch(() => {
    });
    return { id, assignedTo: toUserId };
  },
  async update(db, id, input, tenantId) {
    const data = Object.fromEntries(Object.entries(input).filter(([k]) => /^[a-zA-Z_]+$/.test(k)));
    if (!Object.values(data).some((v) => v !== void 0)) return { id };
    const fields = Object.entries(data).filter(([, v]) => v !== void 0).map(([k, _], i) => `${toSnake(k)} = $${i + 2}`).join(", ");
    const values = Object.values(data).filter((v) => v !== void 0);
    await db.query(
      `UPDATE leads SET ${fields}, updated_at = now() WHERE id = $1`,
      [id, ...values]
    );
    if (tenantId) emitEvent(db, tenantId, "lead.updated", { lead_id: id });
    return { id };
  }
};
function toSnake(s) {
  return s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

// shared/schema.ts
import {
  pgTable,
  uuid,
  varchar,
  text as text2,
  boolean,
  integer,
  numeric,
  timestamp,
  date,
  jsonb,
  serial,
  pgEnum,
  index
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z as z5 } from "zod";
var userRoleEnum = pgEnum("user_role", [
  "admin",
  "manager",
  "counsellor",
  "viewer"
]);
var leadSourceEnum = pgEnum("lead_source", [
  "meta_ads",
  "website",
  "manual",
  "excel_import",
  "walk_in",
  "phone",
  "referral",
  "whatsapp"
]);
var taskTypeEnum = pgEnum("task_type", [
  "call",
  "whatsapp",
  "email",
  "sms",
  "meeting",
  "demo",
  "follow_up",
  "other"
]);
var taskStatusEnum = pgEnum("task_status", [
  "pending",
  "in_progress",
  "done",
  "overdue",
  "cancelled"
]);
var taskPriorityEnum = pgEnum("task_priority", [
  "low",
  "medium",
  "high",
  "urgent"
]);
var channelEnum = pgEnum("channel", [
  "whatsapp",
  "email",
  "sms",
  "ivr",
  "manual_call"
]);
var commDirectionEnum = pgEnum("comm_direction", [
  "outbound",
  "inbound"
]);
var commStatusEnum = pgEnum("comm_status", [
  "queued",
  "sent",
  "delivered",
  "read",
  "failed",
  "replied"
]);
var campaignSourceEnum = pgEnum("campaign_source", [
  "meta_ads",
  "google_ads",
  "email",
  "sms",
  "referral",
  "organic",
  "other"
]);
var automationStatusEnum = pgEnum("automation_exec_status", [
  "success",
  "failed",
  "skipped"
]);
var users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  username: varchar("username", { length: 50 }).unique().notNull(),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  fullName: varchar("full_name", { length: 100 }).notNull(),
  email: varchar("email", { length: 150 }),
  phone: varchar("phone", { length: 20 }),
  role: userRoleEnum("role").notNull().default("counsellor"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow()
});
var appSettings = pgTable("app_settings", {
  id: serial("id").primaryKey(),
  key: varchar("key", { length: 100 }).unique().notNull(),
  value: text2("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow()
});
var courses = pgTable("courses", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 200 }).notNull(),
  description: text2("description"),
  duration: varchar("duration", { length: 50 }),
  fee: numeric("fee", { precision: 10, scale: 2 }),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow()
});
var campaigns = pgTable("campaigns", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 300 }).notNull(),
  source: campaignSourceEnum("source").notNull(),
  metaCampaignId: varchar("meta_campaign_id", { length: 200 }),
  metaAdsetId: varchar("meta_adset_id", { length: 200 }),
  startDate: date("start_date"),
  endDate: date("end_date"),
  budget: numeric("budget", { precision: 12, scale: 2 }),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow()
});
var campaignStats = pgTable(
  "campaign_stats",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id").notNull().references(() => campaigns.id),
    date: date("date").notNull(),
    leadsCount: integer("leads_count").notNull().default(0),
    contactedCount: integer("contacted_count").notNull().default(0),
    admittedCount: integer("admitted_count").notNull().default(0),
    spend: numeric("spend", { precision: 12, scale: 2 }),
    costPerLead: numeric("cost_per_lead", { precision: 10, scale: 2 }),
    costPerAdmission: numeric("cost_per_admission", {
      precision: 10,
      scale: 2
    }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow()
  },
  (t) => [index("idx_campaign_stats_campaign_date").on(t.campaignId, t.date)]
);
var leads = pgTable(
  "leads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leadNo: varchar("lead_no", { length: 30 }).unique(),
    fullName: varchar("full_name", { length: 200 }).notNull(),
    email: varchar("email", { length: 150 }),
    phone: varchar("phone", { length: 20 }).notNull(),
    alternatePhone: varchar("alternate_phone", { length: 20 }),
    city: varchar("city", { length: 100 }),
    qualification: varchar("qualification", { length: 100 }),
    courseId: uuid("course_id").references(() => courses.id),
    source: leadSourceEnum("source").notNull(),
    campaignId: uuid("campaign_id").references(() => campaigns.id),
    adId: varchar("ad_id", { length: 200 }),
    formId: varchar("form_id", { length: 200 }),
    // Free-text stage key (see pipeline_stages table) — not an enum, so tenants can
    // add custom stages without a schema migration.
    stage: varchar("stage", { length: 50 }).notNull().default("new"),
    subStage: varchar("sub_stage", { length: 100 }),
    leadScore: integer("lead_score").notNull().default(0),
    assignedTo: uuid("assigned_to").references(() => users.id),
    isDuplicate: boolean("is_duplicate").notNull().default(false),
    duplicateOf: uuid("duplicate_of"),
    lostReason: varchar("lost_reason", { length: 300 }),
    objectionNotes: text2("objection_notes"),
    reEngagementEligible: boolean("re_engagement_eligible").notNull().default(true),
    lastContactedAt: timestamp("last_contacted_at", { withTimezone: true }),
    admittedAt: timestamp("admitted_at", { withTimezone: true }),
    // Tenant-defined attributes (see custom_field_defs) — lets any business track
    // domain-specific fields (e.g. "property type", "policy type") without a migration.
    customFields: jsonb("custom_fields").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow()
  },
  (t) => [
    index("idx_leads_phone").on(t.phone),
    index("idx_leads_email").on(t.email),
    index("idx_leads_stage").on(t.stage),
    index("idx_leads_assigned_to").on(t.assignedTo),
    index("idx_leads_campaign_id").on(t.campaignId),
    index("idx_leads_source").on(t.source),
    index("idx_leads_created_at").on(t.createdAt)
  ]
);
var leadStageHistory = pgTable("lead_stage_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id").notNull().references(() => leads.id),
  fromStage: varchar("from_stage", { length: 50 }),
  toStage: varchar("to_stage", { length: 50 }).notNull(),
  changedBy: uuid("changed_by").references(() => users.id),
  note: text2("note"),
  changedAt: timestamp("changed_at", { withTimezone: true }).defaultNow()
});
var pipelineStages = pgTable("pipeline_stages", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: varchar("key", { length: 50 }).unique().notNull(),
  label: varchar("label", { length: 100 }).notNull(),
  sortOrder: integer("sort_order").notNull(),
  isWon: boolean("is_won").notNull().default(false),
  isLost: boolean("is_lost").notNull().default(false),
  color: varchar("color", { length: 20 }),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow()
});
var customFieldDefs = pgTable("custom_field_defs", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: varchar("key", { length: 100 }).unique().notNull(),
  label: varchar("label", { length: 150 }).notNull(),
  fieldType: varchar("field_type", { length: 20 }).notNull().default("text"),
  options: jsonb("options"),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow()
});
var leadCustomFields = pgTable("lead_custom_fields", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id").notNull().references(() => leads.id),
  fieldKey: varchar("field_key", { length: 100 }).notNull(),
  fieldValue: text2("field_value")
});
var opportunities = pgTable("opportunities", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id").notNull().references(() => leads.id),
  courseId: uuid("course_id").references(() => courses.id),
  stage: varchar("stage", { length: 50 }).notNull().default("new"),
  expectedFee: numeric("expected_fee", { precision: 10, scale: 2 }),
  probability: integer("probability").default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow()
});
var tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leadId: uuid("lead_id").notNull().references(() => leads.id),
    opportunityId: uuid("opportunity_id").references(() => opportunities.id),
    assignedTo: uuid("assigned_to").notNull().references(() => users.id),
    taskType: taskTypeEnum("task_type").notNull(),
    title: varchar("title", { length: 300 }).notNull(),
    description: text2("description"),
    status: taskStatusEnum("status").notNull().default("pending"),
    priority: taskPriorityEnum("priority").notNull().default("medium"),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    reminderAt: timestamp("reminder_at", { withTimezone: true }),
    outcome: text2("outcome"),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow()
  },
  (t) => [
    index("idx_tasks_lead_id").on(t.leadId),
    index("idx_tasks_assigned_to").on(t.assignedTo),
    index("idx_tasks_due_at").on(t.dueAt),
    index("idx_tasks_status").on(t.status)
  ]
);
var slaPolicies = pgTable("sla_policies", {
  id: uuid("id").primaryKey().defaultRandom(),
  stage: varchar("stage", { length: 50 }).notNull(),
  maxResponseHours: integer("max_response_hours").notNull(),
  escalateTo: uuid("escalate_to").references(() => users.id),
  isActive: boolean("is_active").notNull().default(true)
});
var slaTracking = pgTable("sla_tracking", {
  id: uuid("id").primaryKey().defaultRandom(),
  leadId: uuid("lead_id").notNull().references(() => leads.id),
  taskId: uuid("task_id").references(() => tasks.id),
  policyId: uuid("policy_id").references(() => slaPolicies.id),
  breached: boolean("breached").notNull().default(false),
  breachedAt: timestamp("breached_at", { withTimezone: true }),
  escalationSent: boolean("escalation_sent").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow()
});
var messageTemplates = pgTable("message_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 200 }).notNull(),
  channel: channelEnum("channel").notNull(),
  triggerEvent: varchar("trigger_event", { length: 100 }),
  subject: varchar("subject", { length: 500 }),
  body: text2("body").notNull(),
  variables: jsonb("variables"),
  waTemplateName: varchar("wa_template_name", { length: 200 }),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow()
});
var communicationLogs = pgTable(
  "communication_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leadId: uuid("lead_id").notNull().references(() => leads.id),
    taskId: uuid("task_id").references(() => tasks.id),
    channel: channelEnum("channel").notNull(),
    direction: commDirectionEnum("direction").notNull(),
    status: commStatusEnum("status").notNull().default("queued"),
    templateId: uuid("template_id").references(() => messageTemplates.id),
    subject: varchar("subject", { length: 500 }),
    body: text2("body").notNull(),
    sentBy: uuid("sent_by").references(() => users.id),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    readAt: timestamp("read_at", { withTimezone: true }),
    externalMessageId: varchar("external_message_id", { length: 300 }),
    errorMessage: text2("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow()
  },
  (t) => [
    index("idx_comm_logs_lead_id").on(t.leadId),
    index("idx_comm_logs_channel").on(t.channel),
    index("idx_comm_logs_created_at").on(t.createdAt)
  ]
);
var automationRules = pgTable("automation_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 300 }).notNull(),
  description: text2("description"),
  triggerEvent: varchar("trigger_event", { length: 100 }).notNull(),
  triggerConditions: jsonb("trigger_conditions"),
  actions: jsonb("actions").notNull(),
  delayMinutes: integer("delay_minutes").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  executionCount: integer("execution_count").notNull().default(0),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow()
});
var automationExecutionLog = pgTable("automation_execution_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  ruleId: uuid("rule_id").notNull().references(() => automationRules.id),
  leadId: uuid("lead_id").notNull().references(() => leads.id),
  triggeredAt: timestamp("triggered_at", { withTimezone: true }).defaultNow(),
  actionsTaken: jsonb("actions_taken"),
  status: automationStatusEnum("status").notNull(),
  errorMessage: text2("error_message")
});
var reEngagementCampaigns = pgTable("reengagement_campaigns", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 300 }).notNull(),
  description: text2("description"),
  targetStage: varchar("target_stage", { length: 50 }),
  dormantDays: integer("dormant_days").notNull(),
  channel: channelEnum("channel").notNull(),
  templateId: uuid("template_id").references(() => messageTemplates.id),
  maxAttempts: integer("max_attempts").notNull().default(3),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow()
});
var reEngagementLog = pgTable("reengagement_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  campaignId: uuid("campaign_id").notNull().references(() => reEngagementCampaigns.id),
  leadId: uuid("lead_id").notNull().references(() => leads.id),
  attemptNumber: integer("attempt_number").notNull(),
  sentAt: timestamp("sent_at", { withTimezone: true }).defaultNow(),
  responseReceived: boolean("response_received").notNull().default(false)
});
var reportTemplates = pgTable("report_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  reportKey: varchar("report_key", { length: 100 }).unique().notNull(),
  htmlTemplate: text2("html_template").notNull(),
  css: text2("css"),
  isActive: boolean("is_active").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow()
});
var notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id),
    type: varchar("type", { length: 80 }).notNull(),
    title: varchar("title", { length: 300 }).notNull(),
    body: text2("body"),
    leadId: uuid("lead_id").references(() => leads.id),
    taskId: uuid("task_id").references(() => tasks.id),
    isRead: boolean("is_read").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow()
  },
  (t) => [
    index("idx_notifications_user").on(t.userId, t.isRead, t.createdAt)
  ]
);
var pushSubscriptions = pgTable("push_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  endpoint: text2("endpoint").notNull(),
  p256dh: text2("p256dh").notNull(),
  auth: text2("auth").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow()
});
var leadsRelations = relations(leads, ({ one, many }) => ({
  course: one(courses, { fields: [leads.courseId], references: [courses.id] }),
  campaign: one(campaigns, {
    fields: [leads.campaignId],
    references: [campaigns.id]
  }),
  assignedUser: one(users, {
    fields: [leads.assignedTo],
    references: [users.id]
  }),
  stageHistory: many(leadStageHistory),
  customFields: many(leadCustomFields),
  opportunities: many(opportunities),
  tasks: many(tasks),
  communicationLogs: many(communicationLogs),
  reEngagementLog: many(reEngagementLog)
}));
var tasksRelations = relations(tasks, ({ one }) => ({
  lead: one(leads, { fields: [tasks.leadId], references: [leads.id] }),
  assignedUser: one(users, {
    fields: [tasks.assignedTo],
    references: [users.id]
  })
}));
var insertLeadSchema = createInsertSchema(leads, {
  phone: z5.string().min(10).max(15),
  // Accept empty string OR a valid email OR undefined — order matters
  email: z5.union([
    z5.literal(""),
    z5.string().email(),
    z5.undefined()
  ]).optional().transform((v) => v === "" ? void 0 : v),
  leadScore: z5.number().min(0).max(100).optional()
}).omit({ id: true, leadNo: true, createdAt: true, updatedAt: true });
var insertTaskSchema = createInsertSchema(tasks, {
  dueAt: z5.coerce.date(),
  reminderAt: z5.coerce.date().optional().nullable()
}).omit({
  id: true,
  createdAt: true,
  updatedAt: true
});
var insertUserSchema = createInsertSchema(users).omit({
  id: true,
  createdAt: true,
  passwordHash: true
});

// server/multitenant/routes/leads.ts
var router2 = Router2();
var guard = [tenantFromHeader, authAndTenantGuard];
router2.get("/export", ...guard, async (req, res) => {
  const { reportService: reportService2 } = await Promise.resolve().then(() => (init_reportService(), reportService_exports));
  const { fromDate, toDate, stage, assignedTo } = req.query;
  const buffer = await reportService2.exportExcel(req.db, "all_leads", { fromDate, toDate, stage, assignedTo });
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="leads-export-${Date.now()}.xlsx"`);
  res.send(buffer);
});
router2.get("/import-template", ...guard, (_req, res) => {
  import("exceljs").then(({ default: ExcelJS2 }) => {
    const wb = new ExcelJS2.Workbook();
    const ws = wb.addWorksheet("Leads Import");
    ws.columns = [
      { header: "Full Name *", key: "full_name", width: 22 },
      { header: "Phone *", key: "phone", width: 16 },
      { header: "Email", key: "email", width: 28 },
      { header: "City", key: "city", width: 16 },
      { header: "Qualification", key: "qualification", width: 18 },
      { header: "Course", key: "course", width: 20 },
      { header: "Source", key: "source", width: 16 },
      { header: "Campaign", key: "campaign", width: 20 }
    ];
    const row = ws.getRow(1);
    row.font = { bold: true, color: { argb: "FFFFFFFF" } };
    row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E40AF" } };
    ws.addRow(["John Doe", "9876543210", "john@email.com", "Chennai", "B.Tech", "Full Stack Dev", "walk_in", ""]);
    ws.addRow(["Jane Smith", "8765432109", "", "Bangalore", "B.Sc", "Data Science", "website", ""]);
    wb.xlsx.writeBuffer().then((buf) => {
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", 'attachment; filename="leads-import-template.xlsx"');
      res.send(Buffer.from(buf));
    });
  });
});
router2.post("/bulk/assign", ...guard, async (req, res) => {
  const { ids, userId } = req.body;
  if (!Array.isArray(ids) || !ids.length || !userId) {
    res.status(400).json({ ok: false, message: "ids (array) and userId required" });
    return;
  }
  const placeholders = ids.map((_, i) => `$${i + 2}`).join(",");
  await req.db.query(
    `UPDATE leads SET assigned_to = $1, updated_at = now() WHERE id IN (${placeholders})`,
    [userId, ...ids]
  );
  res.json({ ok: true, data: { updated: ids.length } });
});
router2.post("/bulk/stage", ...guard, async (req, res) => {
  const { ids, stage, note } = req.body;
  if (!Array.isArray(ids) || !ids.length || !stage) {
    res.status(400).json({ ok: false, message: "ids (array) and stage required" });
    return;
  }
  const placeholders = ids.map((_, i) => `$${i + 2}`).join(",");
  await req.db.query(
    `UPDATE leads SET stage = $1, updated_at = now() WHERE id IN (${placeholders})`,
    [stage, ...ids]
  );
  await req.db.query(
    `INSERT INTO lead_stage_history (lead_id, to_stage, changed_by, note)
     SELECT unnest($1::uuid[]), $2, $3, $4`,
    [ids, stage, req.user.sub, note ?? null]
  );
  res.json({ ok: true, data: { updated: ids.length } });
});
router2.get("/", ...guard, async (req, res) => {
  const query = leadQuerySchema.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ ok: false, code: "VALIDATION_ERROR", message: query.error.message });
    return;
  }
  const result = await leadService.list(req.db, req.tenantId, query.data);
  res.json({ ok: true, ...result });
});
router2.get("/referral-stats", ...guard, async (req, res) => {
  const rows = await req.db.query(`
    SELECT
      l.id, l.full_name, l.phone,
      COUNT(r.id)::int                                             AS total_referrals,
      COUNT(r.id) FILTER (WHERE r.stage = 'admitted')::int        AS admitted_referrals,
      COUNT(rr.id) FILTER (WHERE rr.status = 'sent')::int         AS rewards_sent
    FROM leads l
    JOIN leads r ON r.referred_by = l.id
    LEFT JOIN referral_rewards rr ON rr.referrer_id = l.id
    GROUP BY l.id, l.full_name, l.phone
    ORDER BY total_referrals DESC
    LIMIT 20
  `);
  res.json({ ok: true, data: rows.rows });
});
router2.get("/:id", ...guard, async (req, res) => {
  const lead = await leadService.getById(req.db, req.params["id"]);
  if (!lead) {
    res.status(404).json({ ok: false, code: "NOT_FOUND", message: "Lead not found" });
    return;
  }
  res.json({ ok: true, data: lead });
});
router2.post("/", ...guard, async (req, res) => {
  const parsed2 = insertLeadSchema.safeParse(req.body);
  if (!parsed2.success) {
    res.status(400).json({
      ok: false,
      code: "VALIDATION_ERROR",
      message: parsed2.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
      issues: parsed2.error.issues
    });
    return;
  }
  const result = await leadService.create(req.db, req.tenantId, parsed2.data, req.user.sub);
  res.status(201).json({ ok: true, data: result });
});
router2.patch("/:id", ...guard, async (req, res) => {
  await leadService.update(req.db, req.params["id"], req.body, req.tenantId);
  if (req.body.source !== void 0) {
    automationService.processEvent(req.db, req.tenantId, "lead_source_changed", req.params["id"], {
      newSource: req.body.source
    }).catch(() => {
    });
  }
  res.json({ ok: true, data: { id: req.params["id"] } });
});
router2.patch("/:id/stage", ...guard, async (req, res) => {
  const { stage, note } = req.body;
  if (!stage) {
    res.status(400).json({ ok: false, code: "MISSING_STAGE", message: "stage required" });
    return;
  }
  const result = await leadService.updateStage(req.db, req.tenantId, req.params["id"], stage, req.user.sub, note);
  res.json({ ok: true, data: result });
});
router2.patch("/:id/assign", ...guard, async (req, res) => {
  const { userId } = req.body;
  if (!userId) {
    res.status(400).json({ ok: false, code: "MISSING_USER", message: "userId required" });
    return;
  }
  const result = await leadService.assign(req.db, req.tenantId, req.params["id"], userId);
  res.json({ ok: true, data: result });
});
router2.post("/:id/merge", ...guard, async (req, res) => {
  const { masterId } = req.body;
  if (!masterId) {
    res.status(400).json({ ok: false, code: "MISSING_MASTER", message: "masterId required" });
    return;
  }
  const result = await duplicateDetectionService.merge(req.db, req.params["id"], masterId, req.user.sub);
  res.json({ ok: true, data: result });
});
router2.get("/:id/interests", ...guard, async (req, res) => {
  const rows = await req.db.query(
    `SELECT o.*, c.name AS course_name, c.fee AS course_fee
     FROM opportunities o
     LEFT JOIN courses c ON c.id = o.course_id
     WHERE o.lead_id = $1
     ORDER BY o.created_at ASC`,
    [req.params.id]
  );
  res.json({ ok: true, data: rows.rows });
});
router2.post("/:id/interests", ...guard, async (req, res) => {
  const { course_id, stage = "new", expected_fee, probability = 0 } = req.body;
  if (!course_id) {
    res.status(400).json({ ok: false, message: "course_id required" });
    return;
  }
  const row = await req.db.query(
    `INSERT INTO opportunities (lead_id, course_id, stage, expected_fee, probability)
     VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT DO NOTHING
     RETURNING *`,
    [req.params.id, course_id, stage, expected_fee ?? null, probability]
  );
  if (!row.rows.length) {
    res.status(409).json({ ok: false, message: "Already tracking this course" });
    return;
  }
  res.status(201).json({ ok: true, data: row.rows[0] });
});
router2.delete("/:id/interests/:oId", ...guard, async (req, res) => {
  await req.db.query(
    "DELETE FROM opportunities WHERE id=$1 AND lead_id=$2",
    [req.params.oId, req.params.id]
  );
  res.json({ ok: true });
});
router2.get("/:id/referrals", ...guard, async (req, res) => {
  const rows = await req.db.query(
    `SELECT l.id, l.lead_no, l.full_name, l.phone, l.stage, l.admitted_at, l.created_at,
            rr.status AS reward_status, rr.sent_at AS reward_sent_at
     FROM leads l
     LEFT JOIN referral_rewards rr ON rr.referred_id = l.id AND rr.referrer_id = $1
     WHERE l.referred_by = $1
     ORDER BY l.created_at DESC`,
    [req.params.id]
  );
  res.json({ ok: true, data: rows.rows });
});
router2.patch("/:id/referred-by", ...guard, async (req, res) => {
  const { referredBy } = req.body;
  await req.db.query(
    "UPDATE leads SET referred_by = $2, updated_at = now() WHERE id = $1",
    [req.params.id, referredBy ?? null]
  );
  res.json({ ok: true });
});
var leads_default = router2;

// server/multitenant/routes/tasks.ts
import { Router as Router3 } from "express";
init_followUpQueue();
init_events();
var router3 = Router3();
var guard2 = [tenantFromHeader, authAndTenantGuard];
router3.get("/", ...guard2, async (req, res) => {
  const q = taskQuerySchema.safeParse(req.query);
  if (!q.success) {
    res.status(400).json({ ok: false, code: "VALIDATION_ERROR", message: q.error.message });
    return;
  }
  const conditions = ["1=1"];
  const params = [];
  let p = 1;
  if (q.data.assignedTo) {
    conditions.push(`t.assigned_to = $${p++}`);
    params.push(q.data.assignedTo);
  }
  if (q.data.status) {
    conditions.push(`t.status = $${p++}`);
    params.push(q.data.status);
  }
  if (q.data.dueToday) {
    conditions.push(`t.due_at::date = CURRENT_DATE`);
  }
  if (q.data.overdue) {
    conditions.push(`t.due_at < now() AND t.status NOT IN ('done','cancelled')`);
  }
  if (req.user.role === "counsellor") {
    conditions.push(`t.assigned_to = $${p++}`);
    params.push(req.user.sub);
  }
  const where2 = conditions.join(" AND ");
  const offset = (q.data.page - 1) * q.data.limit;
  const [rows, count] = await Promise.all([
    req.db.query(
      `SELECT t.*,
              l.full_name AS lead_name, l.phone AS lead_phone,
              u.full_name AS assigned_to_name
       FROM tasks t
       JOIN leads l ON t.lead_id = l.id
       JOIN users u ON t.assigned_to = u.id
       WHERE ${where2}
       ORDER BY
         CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END,
         t.due_at ASC
       LIMIT $${p} OFFSET $${p + 1}`,
      [...params, q.data.limit, offset]
    ),
    req.db.query(`SELECT COUNT(*) FROM tasks t WHERE ${where2}`, params)
  ]);
  res.json({ ok: true, data: rows.rows, meta: { total: parseInt(count.rows[0].count), page: q.data.page, limit: q.data.limit } });
});
router3.get("/today-summary", ...guard2, async (req, res) => {
  const userId = req.user.role === "counsellor" ? req.user.sub : null;
  const filter = userId ? "AND t.assigned_to = $1" : "";
  const params = userId ? [userId] : [];
  const result = await req.db.query(
    `SELECT
       COUNT(*) FILTER (WHERE t.status IN ('pending','in_progress') AND t.due_at::date = CURRENT_DATE) AS due_today,
       COUNT(*) FILTER (WHERE t.status = 'overdue') AS overdue,
       COUNT(*) FILTER (WHERE t.status = 'done' AND t.completed_at::date = CURRENT_DATE) AS completed_today,
       COUNT(*) FILTER (WHERE t.status = 'pending' AND t.reminder_at <= now()) AS reminders_due
     FROM tasks t
     WHERE 1=1 ${filter}`,
    params
  );
  res.json({ ok: true, data: result.rows[0] });
});
router3.post("/", ...guard2, async (req, res) => {
  const parsed2 = insertTaskSchema.safeParse(req.body);
  if (!parsed2.success) {
    res.status(400).json({ ok: false, code: "VALIDATION_ERROR", message: parsed2.error.message });
    return;
  }
  const d = parsed2.data;
  const result = await req.db.query(
    `INSERT INTO tasks (lead_id, opportunity_id, assigned_to, task_type, title, description, status, priority, due_at, reminder_at, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,'pending',$7,$8,$9,$10) RETURNING *`,
    [d.leadId, d.opportunityId ?? null, d.assignedTo, d.taskType, d.title, d.description ?? null, d.priority, d.dueAt, d.reminderAt ?? null, req.user.sub]
  );
  const task = result.rows[0];
  if (d.reminderAt) {
    const delay = new Date(d.reminderAt).getTime() - Date.now();
    if (delay > 0) {
      await followUpQueue.add("send-reminder", { taskId: task.id, tenantId: req.tenantId }, { delay });
    }
  }
  res.status(201).json({ ok: true, data: task });
});
router3.patch("/:id", ...guard2, async (req, res) => {
  const { status, outcome, priority: priority2, dueAt, reminderAt, title, description } = req.body;
  const sets = ["updated_at = now()"];
  const params = [req.params["id"]];
  let p = 2;
  if (status) {
    sets.push(`status = $${p++}`);
    params.push(status);
  }
  if (outcome) {
    sets.push(`outcome = $${p++}`);
    params.push(outcome);
  }
  if (priority2) {
    sets.push(`priority = $${p++}`);
    params.push(priority2);
  }
  if (dueAt) {
    sets.push(`due_at = $${p++}`);
    params.push(dueAt);
  }
  if (reminderAt) {
    sets.push(`reminder_at = $${p++}`);
    params.push(reminderAt);
  }
  if (title) {
    sets.push(`title = $${p++}`);
    params.push(title);
  }
  if (description) {
    sets.push(`description = $${p++}`);
    params.push(description);
  }
  if (status === "done") {
    sets.push("completed_at = now()");
  }
  const result = await req.db.query(
    `UPDATE tasks SET ${sets.join(", ")} WHERE id = $1 RETURNING lead_id`,
    params
  );
  if (status === "done" && result.rows[0]) {
    emitEvent(req.db, req.tenantId, "task.completed", { task_id: req.params["id"], lead_id: result.rows[0].lead_id });
  }
  if (status === "overdue" && result.rows[0]) {
    await automationService.processEvent(req.db, req.tenantId, "task_overdue", result.rows[0].lead_id, {});
  }
  res.json({ ok: true, data: { id: req.params["id"] } });
});
router3.delete("/:id", ...guard2, async (req, res) => {
  await req.db.query("UPDATE tasks SET status='cancelled', updated_at=now() WHERE id=$1", [req.params["id"]]);
  res.json({ ok: true });
});
var tasks_default = router3;

// server/multitenant/routes/communications.ts
import { Router as Router4 } from "express";
import axios9 from "axios";
import multer from "multer";
import { z as z6 } from "zod";
init_env();
init_integrationSettingsService();
init_whatsappService();
init_contactGuard();
init_chatbotService();

// server/multitenant/services/waTemplateService.ts
init_env();
init_integrationSettingsService();
init_report();
import axios7 from "axios";
var TemplateError = class extends Error {
};
var PLACEHOLDER2 = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;
async function connection(db) {
  const config2 = await integrationSettingsService.getConfig(db, "meta_whatsapp");
  if (!config2?.accessToken) throw new TemplateError("WhatsApp is not connected");
  if (!env.META_WABA_ID) throw new TemplateError("Set META_WABA_ID (your WhatsApp Business Account ID) on the server");
  return {
    url: `https://graph.facebook.com/${config2.apiVersion || env.META_API_VERSION}/${env.META_WABA_ID}/message_templates`,
    headers: { Authorization: `Bearer ${config2.accessToken}` }
  };
}
function explain(err) {
  if (axios7.isAxiosError(err)) {
    const e = err.response?.data?.error;
    throw new TemplateError(`Meta: ${e?.error_user_msg || e?.message || "could not be reached"}`);
  }
  throw err;
}
function toPositional(body) {
  const names = [];
  const text3 = body.replace(PLACEHOLDER2, (_m, name) => {
    if (!names.includes(name)) names.push(name);
    return `{{${names.indexOf(name) + 1}}}`;
  });
  return { text: text3, names };
}
function localStatus(status) {
  if (status === "APPROVED") return "approved";
  if (status === "REJECTED") return "rejected";
  if (status === "PAUSED" || status === "DISABLED") return "paused";
  return "pending";
}
var waTemplateService = {
  async submit(db, id, input) {
    const found = await db.query("SELECT * FROM message_templates WHERE id = $1 AND channel = 'whatsapp'", [id]);
    const template = found.rows[0];
    if (!template) throw new TemplateError("WhatsApp template not found");
    const { text: text3, names } = toPositional(template.body);
    const samples = input.samples.map((s) => s.trim()).filter(Boolean);
    if (samples.length !== names.length) {
      throw new TemplateError(`Give one sample value for each of the ${names.length} variable(s)`);
    }
    const components = [];
    if (template.meta_header) components.push({ type: "HEADER", format: "TEXT", text: template.meta_header });
    components.push({ type: "BODY", text: text3, ...names.length ? { example: { body_text: [samples] } } : {} });
    if (template.meta_footer) components.push({ type: "FOOTER", text: template.meta_footer });
    const { url, headers } = await connection(db);
    const res = await axios7.post(url, { name: input.name, language: input.language, category: input.category, components }, { headers, timeout: 2e4 }).catch(explain);
    const row = await db.query(
      `UPDATE message_templates
          SET approval_status = $2, meta_template_id = $3, meta_template_name = $4, wa_template_name = $4,
              meta_language = $5, meta_category = $6, meta_named = FALSE, rejection_reason = NULL, submitted_at = now()
        WHERE id = $1 RETURNING *`,
      [id, localStatus(res.data.status), res.data.id, input.name, input.language, res.data.category ?? input.category]
    );
    return row.rows[0];
  },
  /** Makes the CRM match Meta, which decides what can actually be sent. */
  async sync(db, tenantId) {
    const { url, headers } = await connection(db);
    const remote = [];
    let next = `${url}?fields=id,name,language,status,category,rejected_reason,parameter_format,components&limit=100`;
    while (next) {
      const res = await axios7.get(next, { headers, timeout: 2e4 }).catch(explain);
      remote.push(...res.data.data);
      next = res.data.paging?.next;
    }
    let updated = 0;
    let added = 0;
    const matched = [];
    for (const t of remote) {
      const status = localStatus(t.status);
      const reason = status === "rejected" && t.rejected_reason !== "NONE" ? t.rejected_reason ?? null : null;
      const part = (type) => t.components?.find((c) => c.type === type)?.text ?? null;
      const rows = await db.query(
        `WITH prev AS (
           SELECT id, approval_status
           FROM message_templates
           WHERE channel = 'whatsapp' AND (meta_template_id = $4 OR
                 (meta_template_id IS NULL AND COALESCE(meta_template_name, wa_template_name) = $1
                  AND (meta_language IS NULL OR meta_language = $2)))
         )
         UPDATE message_templates mt
            SET approval_status = $3::varchar, meta_template_id = $4, meta_template_name = $1, wa_template_name = $1,
                meta_language = $2, meta_category = $5, rejection_reason = $6, meta_named = $7,
                approved_at = CASE WHEN $3::varchar = 'approved' THEN COALESCE(mt.approved_at, now()) ELSE mt.approved_at END
           FROM prev
          WHERE mt.id = prev.id
         RETURNING mt.id, mt.name, mt.meta_template_name, prev.approval_status AS prev_status, mt.approval_status AS new_status, mt.rejection_reason`,
        [t.name, t.language, status, t.id, t.category, reason, t.parameter_format === "NAMED"]
      );
      if (rows.rows.length) {
        updated += rows.rows.length;
        matched.push(...rows.rows.map((r) => r.id));
        if (tenantId) {
          for (const r of rows.rows) {
            if (r.prev_status === r.new_status) continue;
            if (r.new_status === "approved") {
              await notifyAdmins(
                db,
                tenantId,
                "template_approved",
                `WhatsApp template "${r.name}" approved`,
                `Template "${r.meta_template_name}" is now approved by Meta and ready to use.`
              );
            } else if (r.new_status === "rejected") {
              await notifyAdmins(
                db,
                tenantId,
                "template_rejected",
                `WhatsApp template "${r.name}" rejected`,
                r.rejection_reason || "Meta did not provide a rejection reason."
              );
            }
          }
        }
        continue;
      }
      const inserted = await db.query(
        `INSERT INTO message_templates
           (name, channel, body, wa_template_name, approval_status, meta_template_id, meta_template_name,
            meta_language, meta_category, meta_header, meta_footer, rejection_reason, meta_named, approved_at)
         VALUES ($1::varchar,'whatsapp',$2,$1,$3::varchar,$4,$1,$5,$6,$7,$8,$9,$10,
                 CASE WHEN $3::varchar = 'approved' THEN now() END)
         RETURNING id`,
        [t.name, part("BODY") ?? "", status, t.id, t.language, t.category, part("HEADER"), part("FOOTER"), reason, t.parameter_format === "NAMED"]
      );
      matched.push(inserted.rows[0].id);
      added++;
    }
    const missing = await db.query(
      `UPDATE message_templates SET approval_status = 'draft', meta_template_id = NULL, approved_at = NULL
        WHERE channel = 'whatsapp' AND approval_status <> 'draft' AND NOT (id = ANY($1::uuid[]))`,
      [matched]
    );
    return { updated, added, reset: missing.rowCount ?? 0 };
  }
};

// server/multitenant/routes/communications.ts
init_communicationService();
init_audit();
var router4 = Router4();
var guard3 = [tenantFromHeader, authAndTenantGuard];
var staffGuard = [...guard3, requireRole("admin", "manager", "counsellor")];
var adminGuard = [...guard3, requireRole("admin")];
var mediaUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 16 * 1024 * 1024 } });
var submitSchema = z6.object({
  name: z6.string().regex(/^[a-z0-9_]{1,512}$/, "Meta name: small letters, numbers and _ only"),
  language: z6.string().regex(/^[a-z]{2}(_[A-Z]{2})?$/, "Invalid language code"),
  category: z6.enum(["MARKETING", "UTILITY"]),
  samples: z6.array(z6.string().max(200)).max(20)
});
router4.get("/inbox", ...guard3, async (req, res) => {
  const { page: page2 = "1", limit = "30", search } = req.query;
  const pg2 = Math.max(1, parseInt(page2));
  const lm = Math.min(100, Math.max(1, parseInt(limit)));
  const offset = (pg2 - 1) * lm;
  const searchCond = search ? `AND (l.full_name ILIKE $3 OR l.phone ILIKE $3)` : "";
  const params = [lm, offset, ...search ? [`%${search}%`] : []];
  const [rows, count] = await Promise.all([
    req.db.query(
      `SELECT
         l.id           AS lead_id,
         l.full_name    AS lead_name,
         l.phone        AS lead_phone,
         l.stage        AS lead_stage,
         latest.body    AS last_message,
         latest.direction,
         latest.sent_at AS last_at,
         COUNT(unread.id)::int AS unread_count
       FROM leads l
       JOIN LATERAL (
         SELECT body, direction, sent_at
         FROM communication_logs
         WHERE lead_id = l.id AND channel = 'whatsapp'
         ORDER BY created_at DESC LIMIT 1
       ) latest ON TRUE
       LEFT JOIN communication_logs unread
         ON unread.lead_id = l.id
        AND unread.channel = 'whatsapp'
        AND unread.direction = 'inbound'
        AND unread.read_at IS NULL
       WHERE EXISTS (
         SELECT 1 FROM communication_logs
         WHERE lead_id = l.id AND channel = 'whatsapp' AND direction = 'inbound'
       )
       ${searchCond}
       GROUP BY l.id, l.full_name, l.phone, l.stage, latest.body, latest.direction, latest.sent_at
       ORDER BY latest.sent_at DESC NULLS LAST
       LIMIT $1 OFFSET $2`,
      params
    ),
    req.db.query(
      `SELECT COUNT(DISTINCT l.id)
       FROM leads l
       WHERE EXISTS (
         SELECT 1 FROM communication_logs
         WHERE lead_id = l.id AND channel = 'whatsapp' AND direction = 'inbound'
       )
       ${search ? "AND (l.full_name ILIKE $1 OR l.phone ILIKE $1)" : ""}`,
      search ? [`%${search}%`] : []
    )
  ]);
  res.json({ ok: true, data: rows.rows, meta: { total: parseInt(count.rows[0].count), page: pg2, limit: lm } });
});
router4.post("/inbox/:leadId/read", ...guard3, async (req, res) => {
  await req.db.query(
    `UPDATE communication_logs SET read_at = now()
     WHERE lead_id = $1 AND channel = 'whatsapp' AND direction = 'inbound' AND read_at IS NULL`,
    [req.params["leadId"]]
  );
  res.json({ ok: true });
});
router4.get("/media/:mediaId", ...guard3, async (req, res) => {
  const mediaId = req.params["mediaId"] ?? "";
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(mediaId)) {
    res.status(400).json({ ok: false, message: "Invalid media ID" });
    return;
  }
  const config2 = await integrationSettingsService.getConfig(req.db, "meta_whatsapp");
  if (!config2?.accessToken) {
    res.status(503).json({ ok: false, message: "WhatsApp is not connected" });
    return;
  }
  const apiVersion = config2.apiVersion || env.META_API_VERSION;
  const headers = { Authorization: `Bearer ${config2.accessToken}` };
  try {
    const meta = await axios9.get(
      `https://graph.facebook.com/${apiVersion}/${mediaId}`,
      { headers, timeout: 1e4 }
    );
    if (!meta.data.url) {
      res.status(404).json({ ok: false, message: "Media URL not found" });
      return;
    }
    const fileRes = await axios9.get(meta.data.url, {
      headers,
      responseType: "stream",
      timeout: 2e4
    });
    res.setHeader("Content-Type", meta.data.mime_type || fileRes.headers["content-type"] || "application/octet-stream");
    res.setHeader("Cache-Control", "private, max-age=3600");
    fileRes.data.pipe(res);
  } catch {
    res.status(502).json({ ok: false, message: "Could not fetch media from Meta" });
  }
});
router4.get("/:leadId", ...guard3, async (req, res, next) => {
  const leadId = req.params["leadId"] ?? "";
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRe.test(leadId)) {
    next();
    return;
  }
  const result = await req.db.query(
    `SELECT cl.*, mt.name AS template_name, u.full_name AS sent_by_name
     FROM communication_logs cl
     LEFT JOIN message_templates mt ON cl.template_id = mt.id
     LEFT JOIN users u ON cl.sent_by = u.id
     WHERE cl.lead_id = $1
     ORDER BY cl.created_at DESC
     LIMIT 100`,
    [leadId]
  );
  res.json({ ok: true, data: result.rows });
});
router4.post("/send", ...staffGuard, async (req, res) => {
  const parsed2 = sendMessageSchema.safeParse(req.body);
  if (!parsed2.success) {
    res.status(400).json({ ok: false, code: "VALIDATION_ERROR", message: parsed2.error.message });
    return;
  }
  const result = await communicationService.send(req.db, req.tenantId, parsed2.data, req.user.sub);
  await audit(req.db, await userActor(req.db, req.user.sub), "message.sent_manual", "lead", parsed2.data.leadId, {
    channel: parsed2.data.channel,
    log_id: result.logId,
    template_id: parsed2.data.templateId ?? null
  });
  res.status(201).json({ ok: true, data: result });
});
router4.post("/send-media", ...staffGuard, mediaUpload.single("file"), async (req, res) => {
  const file = req.file;
  const leadId = String(req.body?.leadId ?? "").trim();
  const caption = typeof req.body?.caption === "string" ? req.body.caption.trim() : "";
  if (!file || !leadId) {
    res.status(400).json({ ok: false, message: "file and leadId are required" });
    return;
  }
  const leadRow = (await req.db.query("SELECT id, phone, whatsapp_number FROM leads WHERE id = $1", [leadId])).rows[0];
  if (!leadRow) {
    res.status(404).json({ ok: false, message: "Lead not found" });
    return;
  }
  const to = leadRow.whatsapp_number || leadRow.phone || "";
  if (!to) {
    res.status(400).json({ ok: false, message: "Lead has no WhatsApp or phone number" });
    return;
  }
  await assertContactable(req.db, { leadId, phone: to }, false);
  const config2 = await integrationSettingsService.getConfig(req.db, "meta_whatsapp") ?? void 0;
  const mediaType = file.mimetype.startsWith("image/") ? "image" : file.mimetype.startsWith("video/") ? "video" : file.mimetype.startsWith("audio/") ? "audio" : "document";
  const mediaId = await whatsappService.uploadMedia(file.buffer, file.mimetype, file.originalname, config2);
  const wamid = await whatsappService.sendMedia(to, mediaType, mediaId, { caption: caption || void 0, filename: file.originalname }, config2);
  const log = await req.db.query(
    `INSERT INTO communication_logs
       (lead_id, channel, direction, status, body, sent_by, sent_at, external_message_id, media_id, media_type, media_mime, media_filename)
     VALUES ($1,'whatsapp','outbound','sent',$2,$3,now(),$4,$5,$6,$7,$8) RETURNING id`,
    [leadId, caption || file.originalname || `[${mediaType}]`, req.user.sub, wamid, mediaId, mediaType, file.mimetype, file.originalname]
  );
  await req.db.query("UPDATE leads SET last_contacted_at = now(), updated_at = now() WHERE id = $1", [leadId]);
  chatbotService.markHumanHandoff(req.db, to, leadId).catch(() => {
  });
  await audit(req.db, await userActor(req.db, req.user.sub), "message.sent_manual", "lead", leadId, {
    channel: "whatsapp",
    log_id: log.rows[0].id,
    media_type: mediaType,
    filename: file.originalname
  });
  res.status(201).json({ ok: true, data: { logId: log.rows[0].id, mediaId, mediaType } });
});
router4.get("/templates", ...guard3, async (req, res) => {
  const { channel, approvalStatus, all } = req.query;
  const conds = [];
  const params = [];
  let p = 1;
  if (all !== "true") {
    conds.push("is_active = TRUE");
  }
  if (channel) {
    conds.push(`channel = $${p++}`);
    params.push(channel);
  }
  if (approvalStatus) {
    conds.push(`approval_status = $${p++}`);
    params.push(approvalStatus);
  }
  const where2 = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
  const result = await req.db.query(
    `SELECT * FROM message_templates ${where2} ORDER BY name`,
    params
  );
  res.json({ ok: true, data: result.rows });
});
router4.post("/templates", ...staffGuard, async (req, res) => {
  const { name, channel, triggerEvent, subject, body, variables, waTemplateName } = req.body;
  const { header, footer } = req.body;
  if (!name || !channel || !body) {
    res.status(400).json({ ok: false, code: "VALIDATION_ERROR", message: "name, channel, body required" });
    return;
  }
  const result = await req.db.query(
    `INSERT INTO message_templates (name, channel, trigger_event, subject, body, variables, wa_template_name, meta_header, meta_footer)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [name, channel, triggerEvent ?? null, subject ?? null, body, variables ? JSON.stringify(variables) : null, waTemplateName ?? null, header || null, footer || null]
  );
  await audit(req.db, await userActor(req.db, req.user.sub), "template.created", "template", result.rows[0].id, { name, channel });
  res.status(201).json({ ok: true, data: result.rows[0] });
});
router4.patch("/templates/:id", ...staffGuard, async (req, res) => {
  const {
    name,
    subject,
    body,
    isActive,
    waTemplateName,
    approvalStatus,
    metaTemplateId,
    metaTemplateName,
    rejectionReason
  } = req.body;
  const { header, footer } = req.body;
  const sets = [];
  const params = [req.params["id"]];
  let p = 2;
  if (name !== void 0) {
    sets.push(`name = $${p++}`);
    params.push(name);
  }
  if (subject !== void 0) {
    sets.push(`subject = $${p++}`);
    params.push(subject);
  }
  if (body !== void 0) {
    sets.push(`body = $${p++}`);
    params.push(body);
  }
  if (header !== void 0) {
    sets.push(`meta_header = $${p++}`);
    params.push(header || null);
  }
  if (footer !== void 0) {
    sets.push(`meta_footer = $${p++}`);
    params.push(footer || null);
  }
  if (isActive !== void 0) {
    sets.push(`is_active = $${p++}`);
    params.push(isActive);
  }
  if (waTemplateName !== void 0) {
    sets.push(`wa_template_name = $${p++}`);
    params.push(waTemplateName);
  }
  if (approvalStatus !== void 0) {
    sets.push(`approval_status = $${p++}`);
    params.push(approvalStatus);
    if (approvalStatus === "pending") {
      sets.push(`submitted_at = now()`);
    }
    if (approvalStatus === "approved") {
      sets.push(`approved_at = now()`);
    }
  }
  if (metaTemplateId !== void 0) {
    sets.push(`meta_template_id = $${p++}`);
    params.push(metaTemplateId);
  }
  if (metaTemplateName !== void 0) {
    sets.push(`meta_template_name = $${p++}`);
    params.push(metaTemplateName);
  }
  if (rejectionReason !== void 0) {
    sets.push(`rejection_reason = $${p++}`);
    params.push(rejectionReason);
  }
  if (!sets.length) {
    res.status(400).json({ ok: false, message: "Nothing to update" });
    return;
  }
  const row = await req.db.query(
    `UPDATE message_templates SET ${sets.join(", ")} WHERE id = $1 RETURNING *`,
    params
  );
  if (!row.rows.length) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  await audit(req.db, await userActor(req.db, req.user.sub), "template.updated", "template", String(req.params["id"]));
  res.json({ ok: true, data: row.rows[0] });
});
router4.post("/templates/:id/submit", ...adminGuard, async (req, res) => {
  const input = submitSchema.safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ ok: false, message: input.error.issues[0].message });
    return;
  }
  try {
    const data = await waTemplateService.submit(req.db, String(req.params["id"]), input.data);
    await audit(req.db, await userActor(req.db, req.user.sub), "template.submitted", "template", String(req.params["id"]), {
      meta_name: input.data.name,
      language: input.data.language,
      category: input.data.category
    });
    res.json({ ok: true, data });
  } catch (err) {
    if (!(err instanceof TemplateError)) throw err;
    res.status(400).json({ ok: false, message: err.message });
  }
});
router4.post("/templates/sync-meta", ...adminGuard, async (req, res) => {
  try {
    const data = await waTemplateService.sync(req.db, req.tenantId);
    await audit(req.db, await userActor(req.db, req.user.sub), "template.synced_meta", "template", null, data);
    res.json({ ok: true, data });
  } catch (err) {
    if (!(err instanceof TemplateError)) throw err;
    res.status(400).json({ ok: false, message: err.message });
  }
});
router4.post("/templates/sync-approval", ...guard3, async (req, res) => {
  const updates = req.body;
  if (!Array.isArray(updates)) {
    res.status(400).json({ ok: false, message: "Expected array of template updates" });
    return;
  }
  const results = [];
  for (const u of updates) {
    const dbStatus = u.status === "APPROVED" ? "approved" : u.status === "REJECTED" ? "rejected" : u.status === "PENDING" ? "pending" : u.status === "PAUSED" ? "paused" : "draft";
    const row = await req.db.query(
      `UPDATE message_templates
         SET approval_status = $1,
             meta_template_id = $2,
             rejection_reason = $3,
             approved_at = CASE WHEN $1 = 'approved' THEN now() ELSE approved_at END
       WHERE meta_template_name = $4 OR wa_template_name = $4
       RETURNING id, name, approval_status`,
      [dbStatus, u.metaTemplateId, u.rejectionReason ?? null, u.metaTemplateName]
    );
    if (row.rows[0]) results.push(row.rows[0]);
  }
  res.json({ ok: true, updated: results.length, data: results });
});
var communications_default = router4;

// server/multitenant/routes/campaigns.ts
import { Router as Router5 } from "express";
var router5 = Router5();
var guard4 = [tenantFromHeader, authAndTenantGuard];
var managerGuard = [...guard4, requireRole("admin", "manager")];
router5.get("/", ...guard4, async (req, res) => {
  const result = await req.db.query(
    `SELECT c.*,
       COALESCE(s.leads_count, 0) AS total_leads,
       COALESCE(s.admitted_count, 0) AS total_admitted,
       COALESCE(s.spend, 0) AS total_spend
     FROM campaigns c
     LEFT JOIN LATERAL (
       SELECT SUM(leads_count) AS leads_count,
              SUM(admitted_count) AS admitted_count,
              SUM(spend) AS spend
       FROM campaign_stats WHERE campaign_id = c.id
     ) s ON TRUE
     ORDER BY c.created_at DESC`
  );
  res.json({ ok: true, data: result.rows });
});
router5.get("/:id/stats", ...guard4, async (req, res) => {
  const [campaign, dailyStats, stageFunnel] = await Promise.all([
    req.db.query("SELECT * FROM campaigns WHERE id = $1", [req.params["id"]]),
    req.db.query(
      `SELECT date, leads_count, contacted_count, admitted_count, spend, cost_per_lead, cost_per_admission
       FROM campaign_stats WHERE campaign_id = $1 ORDER BY date DESC LIMIT 30`,
      [req.params["id"]]
    ),
    req.db.query(
      `SELECT stage, COUNT(*) AS count
       FROM leads WHERE campaign_id = $1
       GROUP BY stage ORDER BY stage`,
      [req.params["id"]]
    )
  ]);
  if (!campaign.rows[0]) {
    res.status(404).json({ ok: false, code: "NOT_FOUND", message: "Campaign not found" });
    return;
  }
  res.json({ ok: true, data: { campaign: campaign.rows[0], dailyStats: dailyStats.rows, stageFunnel: stageFunnel.rows } });
});
router5.post("/", ...managerGuard, async (req, res) => {
  const { name, source, metaCampaignId, metaAdsetId, startDate, endDate, budget } = req.body;
  if (!name || !source) {
    res.status(400).json({ ok: false, message: "name and source required" });
    return;
  }
  const result = await req.db.query(
    `INSERT INTO campaigns (name, source, meta_campaign_id, meta_adset_id, start_date, end_date, budget)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [name, source, metaCampaignId ?? null, metaAdsetId ?? null, startDate ?? null, endDate ?? null, budget ?? null]
  );
  res.status(201).json({ ok: true, data: result.rows[0] });
});
router5.patch("/:id", ...managerGuard, async (req, res) => {
  const { name, budget, isActive, endDate } = req.body;
  const sets = [];
  const params = [req.params["id"]];
  let p = 2;
  if (name !== void 0) {
    sets.push(`name = $${p++}`);
    params.push(name);
  }
  if (budget !== void 0) {
    sets.push(`budget = $${p++}`);
    params.push(budget);
  }
  if (isActive !== void 0) {
    sets.push(`is_active = $${p++}`);
    params.push(isActive);
  }
  if (endDate !== void 0) {
    sets.push(`end_date = $${p++}`);
    params.push(endDate);
  }
  if (!sets.length) {
    res.json({ ok: true });
    return;
  }
  await req.db.query(`UPDATE campaigns SET ${sets.join(", ")} WHERE id = $1`, params);
  res.json({ ok: true });
});
var campaigns_default = router5;

// server/multitenant/routes/automation.ts
import { Router as Router6 } from "express";
init_automationQueue();
var router6 = Router6();
var guard5 = [tenantFromHeader, authAndTenantGuard];
var managerGuard2 = [...guard5, requireRole("admin", "manager")];
router6.get("/rules", ...guard5, async (req, res) => {
  const result = await req.db.query(
    `SELECT ar.*, u.full_name AS created_by_name
     FROM automation_rules ar
     LEFT JOIN users u ON ar.created_by = u.id
     ORDER BY ar.created_at DESC`
  );
  res.json({ ok: true, data: result.rows });
});
router6.post("/rules", ...managerGuard2, async (req, res) => {
  const { name, description, triggerEvent, triggerConditions, actions, delayMinutes } = req.body;
  if (!name || !triggerEvent || !actions?.length) {
    res.status(400).json({ ok: false, message: "name, triggerEvent, actions required" });
    return;
  }
  const result = await req.db.query(
    `INSERT INTO automation_rules (name, description, trigger_event, trigger_conditions, actions, delay_minutes, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [
      name,
      description ?? null,
      triggerEvent,
      triggerConditions ? JSON.stringify(triggerConditions) : null,
      JSON.stringify(actions),
      delayMinutes ?? 0,
      req.user.sub
    ]
  );
  res.status(201).json({ ok: true, data: result.rows[0] });
});
router6.patch("/rules/:id", ...managerGuard2, async (req, res) => {
  const { name, description, triggerEvent, isActive, actions, triggerConditions, delayMinutes } = req.body;
  const sets = [];
  const params = [req.params["id"]];
  let p = 2;
  if (name !== void 0) {
    sets.push(`name = $${p++}`);
    params.push(name);
  }
  if (description !== void 0) {
    sets.push(`description = $${p++}`);
    params.push(description);
  }
  if (triggerEvent !== void 0) {
    sets.push(`trigger_event = $${p++}`);
    params.push(triggerEvent);
  }
  if (isActive !== void 0) {
    sets.push(`is_active = $${p++}`);
    params.push(isActive);
  }
  if (actions !== void 0) {
    sets.push(`actions = $${p++}`);
    params.push(JSON.stringify(actions));
  }
  if (triggerConditions !== void 0) {
    sets.push(`trigger_conditions = $${p++}`);
    params.push(JSON.stringify(triggerConditions));
  }
  if (delayMinutes !== void 0) {
    sets.push(`delay_minutes = $${p++}`);
    params.push(delayMinutes);
  }
  if (!sets.length) {
    res.json({ ok: true });
    return;
  }
  await req.db.query(`UPDATE automation_rules SET ${sets.join(", ")} WHERE id = $1`, params);
  res.json({ ok: true });
});
router6.delete("/rules/:id", ...managerGuard2, async (req, res) => {
  await req.db.query("UPDATE automation_rules SET is_active = FALSE WHERE id = $1", [req.params["id"]]);
  res.json({ ok: true });
});
router6.post("/trigger", ...managerGuard2, async (req, res) => {
  const { leadId, event, context } = req.body;
  if (!leadId || !event) {
    res.status(400).json({ ok: false, message: "leadId and event are required" });
    return;
  }
  const exists = await req.db.query("SELECT id FROM leads WHERE id = $1", [leadId]);
  if (!exists.rows[0]) {
    res.status(404).json({ ok: false, message: "Lead not found" });
    return;
  }
  await automationService.processEvent(req.db, req.tenantId, event, leadId, context ?? {});
  res.json({ ok: true, message: `Event '${event}' triggered for lead ${leadId}` });
});
router6.post("/trigger-bulk", ...managerGuard2, async (req, res) => {
  const { leadIds, event, context } = req.body;
  if (!Array.isArray(leadIds) || !leadIds.length || !event) {
    res.status(400).json({ ok: false, message: "leadIds (array) and event are required" });
    return;
  }
  if (leadIds.length > 5e3) {
    res.status(400).json({ ok: false, message: "Maximum 5000 leads per bulk trigger" });
    return;
  }
  await automationService.processEventBulk(req.db, req.tenantId, event, leadIds, context ?? {});
  res.json({ ok: true, triggered: leadIds.length });
});
router6.get("/logs", ...guard5, async (req, res) => {
  const { ruleId, leadId, status, since, limit } = req.query;
  const conditions = ["1=1"];
  const params = [];
  let p = 1;
  if (ruleId) {
    conditions.push(`ael.rule_id = $${p++}`);
    params.push(ruleId);
  }
  if (leadId) {
    conditions.push(`ael.lead_id = $${p++}`);
    params.push(leadId);
  }
  if (status) {
    conditions.push(`ael.status = $${p++}`);
    params.push(status);
  }
  if (since) {
    conditions.push(`ael.triggered_at >= $${p++}`);
    params.push(since);
  }
  const rowLimit = Math.min(parseInt(limit ?? "100", 10) || 100, 1e3);
  const result = await req.db.query(
    `SELECT ael.*, ar.name AS rule_name, ar.trigger_event, l.full_name AS lead_name
     FROM automation_execution_log ael
     JOIN automation_rules ar ON ael.rule_id = ar.id
     JOIN leads l ON ael.lead_id = l.id
     WHERE ${conditions.join(" AND ")}
     ORDER BY ael.triggered_at DESC LIMIT ${rowLimit}`,
    params
  );
  res.json({ ok: true, count: result.rowCount, data: result.rows });
});
router6.get("/queue/stats", ...guard5, async (_req, res) => {
  const counts = await automationQueue.getJobCounts();
  res.json({ ok: true, data: counts });
});
router6.get("/queue/jobs", ...managerGuard2, async (req, res) => {
  const type = req.query["type"] ?? "delayed";
  const allowed = ["waiting", "active", "delayed", "failed"];
  if (!allowed.includes(type)) {
    res.status(400).json({ ok: false, message: `type must be one of: ${allowed.join(", ")}` });
    return;
  }
  const jobs = await automationQueue.getJobs([type], 0, 99);
  const data = jobs.map((j) => ({
    id: j.id,
    leadId: j.data?.leadId,
    ruleId: j.data?.ruleId,
    tenantId: j.data?.tenantId,
    addedAt: j.timestamp ? new Date(j.timestamp).toISOString() : null,
    processAfter: j.delay && j.timestamp ? new Date(j.timestamp + j.delay).toISOString() : null,
    attempts: j.attemptsMade,
    failedReason: j.failedReason ?? null
  }));
  res.json({ ok: true, count: data.length, type, data });
});
router6.post("/trigger-bulk-filter", ...managerGuard2, async (req, res) => {
  const {
    event,
    since,
    until,
    stage,
    courseId,
    batchId,
    assignedTo,
    skipAlreadyTriggered = true,
    dryRun = false
  } = req.body;
  if (!event) {
    res.status(400).json({ ok: false, message: "event is required" });
    return;
  }
  const conditions = ["1=1"];
  const params = [];
  let p = 1;
  if (since) {
    conditions.push(`l.created_at >= $${p++}`);
    params.push(since);
  }
  if (until) {
    conditions.push(`l.created_at <= $${p++}`);
    params.push(until);
  }
  if (stage) {
    conditions.push(`l.stage = $${p++}`);
    params.push(stage);
  }
  if (courseId) {
    conditions.push(`l.course_id = $${p++}`);
    params.push(courseId);
  }
  if (assignedTo) {
    conditions.push(`l.assigned_to = $${p++}`);
    params.push(assignedTo);
  }
  if (batchId) {
    conditions.push(`EXISTS (SELECT 1 FROM enrollments e WHERE e.lead_id = l.id AND e.batch_id = $${p++})`);
    params.push(batchId);
  }
  const skipClause = skipAlreadyTriggered ? `AND NOT EXISTS (
         SELECT 1 FROM automation_execution_log ael
         JOIN automation_rules ar ON ael.rule_id = ar.id
         WHERE ael.lead_id = l.id AND ar.trigger_event = $${p++} AND ael.status = 'success'
       )` : "";
  if (skipAlreadyTriggered) params.push(event);
  const leadResult = await req.db.query(
    `SELECT l.id FROM leads l
     WHERE ${conditions.join(" AND ")} ${skipClause}
     ORDER BY l.created_at ASC
     LIMIT 5000`,
    params
  );
  const leadIds = leadResult.rows.map((r) => r.id);
  if (dryRun) {
    res.json({ ok: true, wouldTrigger: leadIds.length });
    return;
  }
  if (!leadIds.length) {
    res.json({ ok: true, triggered: 0, message: "No matching leads found" });
    return;
  }
  await automationService.processEventBulk(req.db, req.tenantId, event, leadIds, {});
  res.json({ ok: true, triggered: leadIds.length });
});
router6.get("/triggers", ...guard5, (_req, res) => {
  res.json({
    ok: true,
    data: [
      { event: "lead_created", label: "New Lead Created" },
      { event: "lead_stage_changed", label: "Lead Stage Changed" },
      { event: "lead_assigned", label: "Lead Assigned to Counsellor" },
      { event: "no_response_24h", label: "No Response after 24 Hours" },
      { event: "no_response_48h", label: "No Response after 48 Hours" },
      { event: "demo_scheduled", label: "Demo Scheduled" },
      { event: "demo_completed", label: "Demo Completed" },
      { event: "payment_link_sent", label: "Payment Link Sent" },
      { event: "payment_pending_24h", label: "Payment Pending for 24 Hours" },
      { event: "task_overdue", label: "Task Overdue" },
      { event: "sla_breach", label: "SLA Breach" }
    ]
  });
});
var automation_default = router6;

// server/multitenant/routes/reports.ts
import { Router as Router7 } from "express";
init_reportService();
var router7 = Router7();
var guard6 = [tenantFromHeader, authAndTenantGuard];
router7.get("/funnel", ...guard6, async (req, res) => {
  const { fromDate, toDate } = req.query;
  const dateFilter = buildDateFilter(fromDate, toDate);
  const result = await req.db.query(
    `SELECT
       stage,
       COUNT(*) AS count,
       ROUND(100.0 * COUNT(*) / NULLIF(SUM(COUNT(*)) OVER (), 0), 1) AS pct
     FROM leads
     WHERE 1=1 ${dateFilter.sql}
     GROUP BY stage
     ORDER BY
       CASE stage
         WHEN 'new' THEN 1 WHEN 'contacted' THEN 2 WHEN 'qualified' THEN 3
         WHEN 'demo' THEN 4 WHEN 'interested' THEN 5 WHEN 'payment' THEN 6
         WHEN 'admitted' THEN 7 WHEN 'lost' THEN 8 ELSE 9
       END`,
    dateFilter.params
  );
  const totals = await req.db.query(
    `SELECT
       COUNT(*) FILTER (WHERE stage != 'lost') AS active,
       COUNT(*) FILTER (WHERE stage = 'admitted') AS admitted,
       COUNT(*) FILTER (WHERE stage = 'lost') AS lost,
       COUNT(*) AS total
     FROM leads WHERE 1=1 ${dateFilter.sql}`,
    dateFilter.params
  );
  res.json({ ok: true, data: { stages: result.rows, totals: totals.rows[0] } });
});
router7.get("/counsellor", ...guard6, async (req, res) => {
  const { fromDate, toDate, counsellorId } = req.query;
  const dateFilter = buildDateFilter(fromDate, toDate);
  let userFilter = "";
  const params = [...dateFilter.params];
  if (counsellorId) {
    userFilter = `AND l.assigned_to = $${params.length + 1}`;
    params.push(counsellorId);
  }
  const result = await req.db.query(
    `SELECT
       u.id, u.full_name,
       COUNT(DISTINCT l.id) AS total_leads,
       COUNT(DISTINCT l.id) FILTER (WHERE l.stage = 'admitted') AS admissions,
       COUNT(DISTINCT t.id) FILTER (WHERE t.task_type = 'call' AND t.status = 'done') AS calls_made,
       COUNT(DISTINCT t.id) FILTER (WHERE t.status = 'overdue') AS overdue_tasks,
       ROUND(AVG(l.lead_score), 1) AS avg_lead_score,
       ROUND(100.0 * COUNT(DISTINCT l.id) FILTER (WHERE l.stage = 'admitted') /
             NULLIF(COUNT(DISTINCT l.id), 0), 1) AS conversion_rate
     FROM users u
     LEFT JOIN leads l ON l.assigned_to = u.id ${dateFilter.sql.replace("WHERE 1=1", "AND 1=1")}
     LEFT JOIN tasks t ON t.lead_id = l.id
     WHERE u.role = 'counsellor' AND u.is_active = TRUE ${userFilter}
     GROUP BY u.id, u.full_name
     ORDER BY admissions DESC`,
    params
  );
  res.json({ ok: true, data: result.rows });
});
router7.get("/campaign-roi", ...guard6, async (req, res) => {
  const { fromDate, toDate } = req.query;
  const dateFilter = buildDateFilter(fromDate, toDate, "c.start_date");
  const result = await req.db.query(
    `SELECT
       c.id, c.name, c.source, c.budget,
       COALESCE(SUM(cs.leads_count), 0) AS total_leads,
       COALESCE(SUM(cs.admitted_count), 0) AS total_admissions,
       COALESCE(SUM(cs.spend), 0) AS total_spend,
       CASE WHEN SUM(cs.leads_count) > 0
         THEN ROUND(SUM(cs.spend) / SUM(cs.leads_count), 2) ELSE 0 END AS cost_per_lead,
       CASE WHEN SUM(cs.admitted_count) > 0
         THEN ROUND(SUM(cs.spend) / SUM(cs.admitted_count), 2) ELSE 0 END AS cost_per_admission,
       ROUND(100.0 * SUM(cs.admitted_count) / NULLIF(SUM(cs.leads_count), 0), 1) AS conversion_rate
     FROM campaigns c
     LEFT JOIN campaign_stats cs ON cs.campaign_id = c.id
     WHERE 1=1 ${dateFilter.sql.replace("WHERE 1=1", "AND 1=1")}
     GROUP BY c.id, c.name, c.source, c.budget
     ORDER BY total_admissions DESC`,
    dateFilter.params
  );
  res.json({ ok: true, data: result.rows });
});
router7.get("/conversion", ...guard6, async (req, res) => {
  const { period = "7d" } = req.query;
  const days = period === "90d" ? 90 : period === "30d" ? 30 : 7;
  const result = await req.db.query(
    `SELECT
       DATE_TRUNC('day', created_at)::date AS date,
       COUNT(*) AS leads_created,
       COUNT(*) FILTER (WHERE stage = 'admitted') AS admitted
     FROM leads
     WHERE created_at >= now() - ($1 || ' days')::INTERVAL
     GROUP BY 1
     ORDER BY 1`,
    [days]
  );
  const sources = await req.db.query(
    `SELECT source, COUNT(*) AS count
     FROM leads WHERE created_at >= now() - ($1 || ' days')::INTERVAL
     GROUP BY source ORDER BY count DESC`,
    [days]
  );
  res.json({ ok: true, data: { trend: result.rows, sources: sources.rows } });
});
router7.get("/response-time", ...guard6, async (req, res) => {
  const result = await req.db.query(
    `SELECT
       u.full_name AS counsellor,
       COUNT(st.id) AS total_sla_cases,
       COUNT(st.id) FILTER (WHERE st.breached = FALSE) AS within_sla,
       COUNT(st.id) FILTER (WHERE st.breached = TRUE) AS breached,
       ROUND(100.0 * COUNT(st.id) FILTER (WHERE st.breached = FALSE) /
             NULLIF(COUNT(st.id), 0), 1) AS sla_compliance_pct
     FROM users u
     JOIN leads l ON l.assigned_to = u.id
     JOIN sla_tracking st ON st.lead_id = l.id
     WHERE u.role = 'counsellor'
     GROUP BY u.id, u.full_name
     ORDER BY sla_compliance_pct ASC`
  );
  res.json({ ok: true, data: result.rows });
});
router7.get("/revenue", ...guard6, async (req, res) => {
  const { fromDate, toDate } = req.query;
  const df = buildDateFilter(fromDate, toDate, "p.paid_at");
  const [monthly, byCourse] = await Promise.all([
    req.db.query(
      `SELECT
         DATE_TRUNC('month', p.paid_at)::date AS month,
         SUM(p.amount) AS revenue,
         COUNT(*) AS payments
       FROM payments p
       WHERE p.status = 'completed' ${df.sql}
       GROUP BY 1 ORDER BY 1`,
      df.params
    ),
    req.db.query(
      `SELECT
         c.name AS course_name,
         SUM(p.amount) AS revenue,
         COUNT(DISTINCT p.lead_id) AS students,
         COUNT(*) AS payments
       FROM payments p
       JOIN leads l ON l.id = p.lead_id
       LEFT JOIN courses c ON c.id = l.course_id
       WHERE p.status = 'completed' ${df.sql}
       GROUP BY c.name ORDER BY revenue DESC`,
      df.params
    )
  ]);
  const total = monthly.rows.reduce((s, r) => s + parseFloat(r.revenue), 0);
  res.json({ ok: true, data: { monthly: monthly.rows, byCourse: byCourse.rows, total } });
});
router7.get("/pipeline-value", ...guard6, async (req, res) => {
  const { fromDate, toDate } = req.query;
  const df = buildDateFilter(fromDate, toDate, "created_at");
  const [stages, totals] = await Promise.all([
    req.db.query(
      `SELECT
         stage,
         COUNT(*) AS count,
         COALESCE(SUM(total_value), 0) AS total_value,
         COALESCE(SUM(total_value * probability / 100.0), 0) AS weighted_value
       FROM deals
       WHERE 1=1 ${df.sql}
       GROUP BY stage
       ORDER BY CASE stage
         WHEN 'prospect' THEN 1 WHEN 'proposal' THEN 2 WHEN 'negotiation' THEN 3
         WHEN 'won' THEN 4 WHEN 'lost' THEN 5 ELSE 6 END`,
      df.params
    ),
    req.db.query(
      `SELECT
         COALESCE(SUM(total_value) FILTER (WHERE stage NOT IN ('won','lost')), 0) AS open_pipeline_value,
         COALESCE(SUM(total_value * probability / 100.0) FILTER (WHERE stage NOT IN ('won','lost')), 0) AS open_weighted_value,
         COALESCE(SUM(total_value) FILTER (WHERE stage = 'won'), 0) AS won_value
       FROM deals WHERE 1=1 ${df.sql}`,
      df.params
    )
  ]);
  res.json({ ok: true, data: { stages: stages.rows, totals: totals.rows[0] } });
});
router7.get("/source", ...guard6, async (req, res) => {
  const { fromDate, toDate } = req.query;
  const df = buildDateFilter(fromDate, toDate);
  const result = await req.db.query(
    `SELECT
       COALESCE(source::text, 'unknown') AS source,
       COUNT(*) AS total_leads,
       COUNT(*) FILTER (WHERE stage = 'admitted') AS admissions,
       ROUND(100.0 * COUNT(*) FILTER (WHERE stage = 'admitted') / NULLIF(COUNT(*), 0), 1) AS conversion_rate,
       ROUND(AVG(lead_score), 1) AS avg_score
     FROM leads
     WHERE 1=1 ${df.sql}
     GROUP BY source ORDER BY admissions DESC`,
    df.params
  );
  res.json({ ok: true, data: result.rows });
});
router7.get("/nps-trend", ...guard6, async (req, res) => {
  const { fromDate, toDate } = req.query;
  const df = buildDateFilter(fromDate, toDate, "n.responded_at");
  const [trend, byCourse] = await Promise.all([
    req.db.query(
      `SELECT
         DATE_TRUNC('month', n.responded_at)::date AS month,
         ROUND(AVG(n.score), 2) AS avg_score,
         COUNT(*) FILTER (WHERE n.category='promoter')  AS promoters,
         COUNT(*) FILTER (WHERE n.category='passive')   AS passives,
         COUNT(*) FILTER (WHERE n.category='detractor') AS detractors,
         COUNT(*) AS responses,
         ROUND(
           (COUNT(*) FILTER (WHERE n.category='promoter') - COUNT(*) FILTER (WHERE n.category='detractor'))::numeric
           / NULLIF(COUNT(*), 0) * 100, 1
         ) AS nps_score
       FROM nps_responses n
       WHERE n.responded_at IS NOT NULL ${df.sql}
       GROUP BY 1 ORDER BY 1`,
      df.params
    ),
    req.db.query(
      `SELECT
         c.name AS course_name,
         ROUND(AVG(n.score), 2) AS avg_score,
         COUNT(*) AS responses,
         ROUND(
           (COUNT(*) FILTER (WHERE n.category='promoter') - COUNT(*) FILTER (WHERE n.category='detractor'))::numeric
           / NULLIF(COUNT(*), 0) * 100, 1
         ) AS nps_score
       FROM nps_responses n
       LEFT JOIN courses c ON c.id = n.course_id
       WHERE n.responded_at IS NOT NULL ${df.sql}
       GROUP BY c.name ORDER BY nps_score DESC NULLS LAST`,
      df.params
    )
  ]);
  res.json({ ok: true, data: { trend: trend.rows, byCourse: byCourse.rows } });
});
router7.get("/batch-fill", ...guard6, async (req, res) => {
  const { courseId } = req.query;
  const params = [];
  const cond = courseId ? `AND b.course_id = $${params.push(courseId)}` : "";
  const result = await req.db.query(
    `SELECT
       b.id, b.name AS batch_name, b.capacity, b.start_date, b.end_date,
       b.is_active, b.mode, b.batch_type,
       c.name AS course_name,
       COUNT(e.id) AS enrolled,
       ROUND(100.0 * COUNT(e.id) / NULLIF(b.capacity, 0), 1) AS fill_pct,
       b.capacity - COUNT(e.id) AS seats_left
     FROM batches b
     LEFT JOIN courses c ON c.id = b.course_id
     LEFT JOIN enrollments e ON e.batch_id = b.id
     WHERE 1=1 ${cond}
     GROUP BY b.id, b.name, b.capacity, b.start_date, b.end_date, b.is_active, b.mode, b.batch_type, c.name
     ORDER BY b.start_date DESC NULLS LAST, fill_pct DESC`,
    params
  );
  const summary = {
    total: result.rows.length,
    full: result.rows.filter((r) => parseFloat(r.fill_pct) >= 100).length,
    healthy: result.rows.filter((r) => parseFloat(r.fill_pct) >= 70 && parseFloat(r.fill_pct) < 100).length,
    low: result.rows.filter((r) => parseFloat(r.fill_pct) < 70).length,
    avgFill: result.rows.length ? Math.round(result.rows.reduce((s, r) => s + parseFloat(r.fill_pct ?? 0), 0) / result.rows.length) : 0
  };
  res.json({ ok: true, data: result.rows, meta: summary });
});
router7.get("/placement", ...guard6, async (req, res) => {
  const { fromDate, toDate } = req.query;
  const df = buildDateFilter(fromDate, toDate, "p.placed_at");
  const [byCourse, topCompanies, trend] = await Promise.all([
    req.db.query(
      `SELECT
         c.name AS course_name, c.id AS course_id,
         COUNT(DISTINCT e.lead_id) AS total_students,
         COUNT(DISTINCT p.lead_id) AS placed,
         ROUND(100.0 * COUNT(DISTINCT p.lead_id) / NULLIF(COUNT(DISTINCT e.lead_id), 0), 1) AS placement_rate,
         ROUND(AVG(p.package_lpa) FILTER (WHERE p.package_lpa IS NOT NULL), 2) AS avg_package_lpa
       FROM courses c
       LEFT JOIN leads l ON l.course_id = c.id
       LEFT JOIN enrollments e ON e.lead_id = l.id
       LEFT JOIN placements p ON p.lead_id = l.id AND p.verified = TRUE ${df.sql.replace("AND", "AND p.")}
       GROUP BY c.id, c.name ORDER BY placed DESC`,
      df.params
    ),
    req.db.query(
      `SELECT company, COUNT(*) AS placements, ROUND(AVG(package_lpa), 2) AS avg_package_lpa
       FROM placements WHERE verified = TRUE ${df.sql}
       GROUP BY company ORDER BY placements DESC LIMIT 10`,
      df.params
    ),
    req.db.query(
      `SELECT DATE_TRUNC('month', placed_at)::date AS month, COUNT(*) AS placements,
              ROUND(AVG(package_lpa), 2) AS avg_lpa
       FROM placements WHERE verified = TRUE ${df.sql}
       GROUP BY 1 ORDER BY 1`,
      df.params
    )
  ]);
  res.json({ ok: true, data: { byCourse: byCourse.rows, topCompanies: topCompanies.rows, trend: trend.rows } });
});
router7.post("/export", ...guard6, async (req, res) => {
  const parsed2 = reportExportSchema.safeParse(req.body);
  if (!parsed2.success) {
    res.status(400).json({ ok: false, code: "VALIDATION_ERROR", message: parsed2.error.message });
    return;
  }
  const { type, format, fromDate, toDate, counsellorId, campaignId } = parsed2.data;
  if (format === "excel") {
    const buffer = await reportService.exportExcel(req.db, type, { fromDate, toDate, counsellorId, campaignId });
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${type}-report-${Date.now()}.xlsx"`);
    res.send(buffer);
  } else {
    const pdf = await reportService.exportPdf(req.db, req.tenantId, type, { fromDate, toDate });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${type}-report-${Date.now()}.pdf"`);
    res.send(pdf);
  }
});
function buildDateFilter(fromDate, toDate, col = "created_at") {
  const params = [];
  const clauses = [];
  if (fromDate) {
    params.push(fromDate);
    clauses.push(`${col} >= $${params.length}`);
  }
  if (toDate) {
    params.push(toDate);
    clauses.push(`${col} <= $${params.length}`);
  }
  return { sql: clauses.length ? `AND ${clauses.join(" AND ")}` : "", params };
}
var reports_default = router7;

// server/multitenant/routes/admin.ts
import { Router as Router8 } from "express";
import bcrypt2 from "bcryptjs";
import multer2 from "multer";

// server/multitenant/services/importService.ts
import * as XLSX from "xlsx";
init_logger();
var COL_MAP = {
  "name": "fullName",
  "full name": "fullName",
  "phone": "phone",
  "mobile": "phone",
  "email": "email",
  "city": "city",
  "qualification": "qualification",
  "course": "courseName",
  "source": "source",
  "campaign": "campaignName"
};
var importService = {
  async importLeadsFromExcel(db, tenantId, buffer, importedBy) {
    const workbook = XLSX.read(buffer, { type: "buffer" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet) throw new Error("No worksheet found in file");
    const rows = XLSX.utils.sheet_to_json(sheet, {
      defval: "",
      raw: false
    });
    const result = { total: rows.length, imported: 0, duplicates: 0, errors: 0, errorRows: [] };
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rowNum = i + 2;
      try {
        const normalized = {};
        for (const [key, val] of Object.entries(row)) {
          const mappedKey = COL_MAP[key.toLowerCase().trim()];
          if (mappedKey) normalized[mappedKey] = String(val).trim();
        }
        if (!normalized["fullName"] || !normalized["phone"]) {
          result.errors++;
          result.errorRows.push({ row: rowNum, reason: "Missing name or phone" });
          continue;
        }
        let courseId;
        if (normalized["courseName"]) {
          const c = await db.query("SELECT id FROM courses WHERE name ILIKE $1 LIMIT 1", [normalized["courseName"]]);
          courseId = c.rows[0]?.id;
        }
        let campaignId;
        if (normalized["campaignName"]) {
          const c = await db.query("SELECT id FROM campaigns WHERE name ILIKE $1 LIMIT 1", [normalized["campaignName"]]);
          campaignId = c.rows[0]?.id;
        }
        const source = normalizeSource(normalized["source"]);
        const { lead, duplicate } = await leadService.create(
          db,
          tenantId,
          {
            fullName: normalized["fullName"],
            phone: normalized["phone"],
            email: normalized["email"] || void 0,
            city: normalized["city"] || void 0,
            qualification: normalized["qualification"] || void 0,
            courseId,
            campaignId,
            source
          },
          importedBy
        );
        if (duplicate.isDuplicate) {
          result.duplicates++;
        } else {
          result.imported++;
        }
      } catch (err) {
        result.errors++;
        result.errorRows.push({ row: rowNum, reason: err.message });
        logger_default.warn({ row: rowNum, err }, "Import row failed");
      }
    }
    logger_default.info({ tenantId, ...result }, "Lead import complete");
    return result;
  }
};
function normalizeSource(raw) {
  const s = (raw ?? "").toLowerCase();
  if (s.includes("meta") || s.includes("facebook")) return "meta_ads";
  if (s.includes("website") || s.includes("web")) return "website";
  if (s.includes("walk") || s.includes("walkin")) return "walk_in";
  if (s.includes("phone") || s.includes("call")) return "phone";
  if (s.includes("referral") || s.includes("refer")) return "referral";
  return "excel_import";
}

// server/multitenant/routes/admin.ts
init_audit();
var router8 = Router8();
var guard7 = [tenantFromHeader, authAndTenantGuard];
var adminGuard2 = [...guard7, requireRole("admin")];
var upload = multer2({ storage: multer2.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
router8.get("/users", ...adminGuard2, async (req, res) => {
  const result = await req.db.query(
    "SELECT id, username, full_name, email, phone, role, is_active, created_at FROM users ORDER BY full_name"
  );
  res.json({ ok: true, data: result.rows });
});
var VALID_ROLES = /* @__PURE__ */ new Set(["admin", "manager", "counsellor", "viewer"]);
var normalizeRole = (role) => role === "sales" || role === "agent" ? "counsellor" : role;
router8.post("/users", ...adminGuard2, async (req, res) => {
  const { username, password, fullName, email, phone: phone2, role } = req.body;
  if (!username || !password || !fullName) {
    res.status(400).json({ ok: false, message: "username, password, fullName required" });
    return;
  }
  const normalizedRole = normalizeRole(role) ?? "counsellor";
  if (!VALID_ROLES.has(normalizedRole)) {
    res.status(400).json({ ok: false, message: "Invalid role" });
    return;
  }
  const hash = await bcrypt2.hash(password, 12);
  const result = await req.db.query(
    `INSERT INTO users (username, password_hash, full_name, email, phone, role)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, username, full_name, email, role`,
    [username, hash, fullName, email ?? null, phone2 ?? null, normalizedRole]
  );
  await audit(req.db, await userActor(req.db, req.user.sub), "user.created", "user", result.rows[0].id, {
    username,
    role: normalizedRole
  });
  res.status(201).json({ ok: true, data: result.rows[0] });
});
router8.patch("/users/:id", ...adminGuard2, async (req, res) => {
  const { fullName, email, phone: phone2, role, isActive, password } = req.body;
  const normalizedRole = normalizeRole(role);
  if (normalizedRole !== void 0 && !VALID_ROLES.has(normalizedRole)) {
    res.status(400).json({ ok: false, message: "Invalid role" });
    return;
  }
  const sets = [];
  const params = [req.params["id"]];
  let p = 2;
  if (fullName !== void 0) {
    sets.push(`full_name = $${p++}`);
    params.push(fullName);
  }
  if (email !== void 0) {
    sets.push(`email = $${p++}`);
    params.push(email);
  }
  if (phone2 !== void 0) {
    sets.push(`phone = $${p++}`);
    params.push(phone2);
  }
  if (normalizedRole !== void 0) {
    sets.push(`role = $${p++}`);
    params.push(normalizedRole);
  }
  if (isActive !== void 0) {
    sets.push(`is_active = $${p++}`);
    params.push(isActive);
  }
  if (password) {
    sets.push(`password_hash = $${p++}`);
    params.push(await bcrypt2.hash(password, 12));
  }
  if (!sets.length) {
    res.json({ ok: true });
    return;
  }
  await req.db.query(`UPDATE users SET ${sets.join(", ")} WHERE id = $1`, params);
  await audit(req.db, await userActor(req.db, req.user.sub), "user.updated", "user", req.params["id"], {
    ...normalizedRole !== void 0 ? { role: normalizedRole } : {},
    ...isActive !== void 0 ? { isActive } : {},
    ...password ? { passwordChanged: true } : {}
  });
  res.json({ ok: true });
});
router8.get("/courses/stats", ...guard7, async (req, res) => {
  const r = await req.db.query(`
    SELECT
      COUNT(*)::int                                   AS total_courses,
      COUNT(*) FILTER (WHERE is_active)::int          AS active_courses,
      COALESCE((SELECT COUNT(*) FROM batches), 0)::int AS total_batches,
      COALESCE((SELECT COUNT(*) FROM enrollments), 0)::int AS total_enrollments,
      COALESCE((SELECT SUM(amount) FROM payments WHERE status = 'completed'), 0)::numeric AS total_revenue
    FROM courses
  `);
  res.json({ ok: true, data: r.rows[0] });
});
router8.get("/courses", ...guard7, async (req, res) => {
  const result = await req.db.query(`
    SELECT
      c.*,
      COUNT(DISTINCT b.id)::int  AS batch_count,
      COUNT(DISTINCT e.id)::int  AS enrollment_count,
      COUNT(DISTINCT l.id)::int  AS lead_count
    FROM courses c
    LEFT JOIN batches      b ON b.course_id = c.id
    LEFT JOIN enrollments  e ON e.batch_id  = b.id
    LEFT JOIN leads        l ON l.course_id = c.id
    GROUP BY c.id
    ORDER BY c.sort_order, c.name
  `);
  res.json({ ok: true, data: result.rows });
});
router8.post("/courses", ...adminGuard2, async (req, res) => {
  const { name, description, duration, fee, category, syllabus, certificate_offered, sort_order } = req.body;
  if (!name) {
    res.status(400).json({ ok: false, message: "name required" });
    return;
  }
  const result = await req.db.query(
    `INSERT INTO courses (name, description, duration, fee, category, syllabus, certificate_offered, sort_order)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [
      name,
      description ?? null,
      duration ?? null,
      fee ?? null,
      category ?? null,
      syllabus ?? null,
      certificate_offered ?? true,
      sort_order ?? 0
    ]
  );
  res.status(201).json({ ok: true, data: result.rows[0] });
});
router8.patch("/courses/:id", ...adminGuard2, async (req, res) => {
  const { name, description, duration, fee, isActive, category, syllabus, certificate_offered, sort_order } = req.body;
  const sets = [];
  const params = [req.params["id"]];
  let p = 2;
  if (name !== void 0) {
    sets.push(`name = $${p++}`);
    params.push(name);
  }
  if (description !== void 0) {
    sets.push(`description = $${p++}`);
    params.push(description);
  }
  if (duration !== void 0) {
    sets.push(`duration = $${p++}`);
    params.push(duration);
  }
  if (fee !== void 0) {
    sets.push(`fee = $${p++}`);
    params.push(fee);
  }
  if (isActive !== void 0) {
    sets.push(`is_active = $${p++}`);
    params.push(isActive);
  }
  if (category !== void 0) {
    sets.push(`category = $${p++}`);
    params.push(category);
  }
  if (syllabus !== void 0) {
    sets.push(`syllabus = $${p++}`);
    params.push(syllabus);
  }
  if (certificate_offered !== void 0) {
    sets.push(`certificate_offered = $${p++}`);
    params.push(certificate_offered);
  }
  if (sort_order !== void 0) {
    sets.push(`sort_order = $${p++}`);
    params.push(sort_order);
  }
  if (!sets.length) {
    res.json({ ok: true });
    return;
  }
  const result = await req.db.query(
    `UPDATE courses SET ${sets.join(", ")} WHERE id = $1 RETURNING *`,
    params
  );
  res.json({ ok: true, data: result.rows[0] });
});
router8.delete("/courses/:id", ...adminGuard2, async (req, res) => {
  const check = await req.db.query(
    `SELECT (SELECT COUNT(*) FROM leads WHERE course_id = $1)::int   AS lead_count,
            (SELECT COUNT(*) FROM batches WHERE course_id = $1)::int AS batch_count`,
    [req.params["id"]]
  );
  const { lead_count, batch_count } = check.rows[0];
  if (lead_count > 0 || batch_count > 0) {
    await req.db.query("UPDATE courses SET is_active = false WHERE id = $1", [req.params["id"]]);
    res.json({ ok: true, archived: true, message: "Course archived (has linked data)" });
    return;
  }
  await req.db.query("DELETE FROM courses WHERE id = $1", [req.params["id"]]);
  res.json({ ok: true, deleted: true });
});
router8.get("/sla-policies", ...adminGuard2, async (req, res) => {
  const result = await req.db.query(
    `SELECT sp.*, u.full_name AS escalate_to_name
     FROM sla_policies sp LEFT JOIN users u ON sp.escalate_to = u.id
     ORDER BY sp.stage`
  );
  res.json({ ok: true, data: result.rows });
});
router8.patch("/sla-policies/:id", ...adminGuard2, async (req, res) => {
  const { maxResponseHours, escalateTo } = req.body;
  const sets = [];
  const params = [req.params["id"]];
  let p = 2;
  if (maxResponseHours !== void 0) {
    sets.push(`max_response_hours = $${p++}`);
    params.push(maxResponseHours);
  }
  if (escalateTo !== void 0) {
    sets.push(`escalate_to = $${p++}`);
    params.push(escalateTo);
  }
  if (!sets.length) {
    res.json({ ok: true });
    return;
  }
  await req.db.query(`UPDATE sla_policies SET ${sets.join(", ")} WHERE id = $1`, params);
  res.json({ ok: true });
});
router8.get("/settings", ...adminGuard2, async (req, res) => {
  const result = await req.db.query("SELECT key, value FROM app_settings ORDER BY key");
  const settings = Object.fromEntries(result.rows.map((r) => [r.key, r.value]));
  res.json({ ok: true, data: settings });
});
router8.patch("/settings", ...adminGuard2, async (req, res) => {
  const entries = Object.entries(req.body);
  for (const [key, value] of entries) {
    await req.db.query(
      "INSERT INTO app_settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2, updated_at=now()",
      [key, value]
    );
  }
  res.json({ ok: true });
});
router8.post("/import/leads", ...adminGuard2, upload.single("file"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ ok: false, message: "No file uploaded" });
    return;
  }
  const result = await importService.importLeadsFromExcel(req.db, req.tenantId, req.file.buffer, req.user.sub);
  res.json({ ok: true, data: result });
});
var admin_default = router8;

// server/multitenant/routes/webhooks.ts
init_notificationService();
init_report();
init_env();
import { Router as Router9 } from "express";
import axios12 from "axios";
import crypto10 from "crypto";
init_communicationService();

// server/multitenant/services/razorpayService.ts
init_env();
init_logger();
import axios10 from "axios";
import crypto8 from "crypto";
var BASE = "https://api.razorpay.com/v1";
function authHeader(config2) {
  const keyId = config2?.keyId || env.RAZORPAY_KEY_ID;
  const keySecret = config2?.keySecret || env.RAZORPAY_KEY_SECRET;
  const cred = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
  return { Authorization: `Basic ${cred}`, "Content-Type": "application/json" };
}
var razorpayService = {
  isConfigured(config2) {
    return !!((config2?.keyId || env.RAZORPAY_KEY_ID) && (config2?.keySecret || env.RAZORPAY_KEY_SECRET));
  },
  /** Create a Razorpay payment link and return the short URL */
  async createPaymentLink(opts, config2) {
    if (!this.isConfigured(config2)) {
      throw new Error("Razorpay credentials not configured");
    }
    const body = {
      amount: Math.round(opts.amount * 100),
      // paise
      currency: "INR",
      accept_partial: false,
      description: opts.description,
      receipt: opts.receiptId,
      customer: {
        name: opts.leadName,
        contact: opts.leadPhone.replace(/\D/g, ""),
        ...opts.leadEmail ? { email: opts.leadEmail } : {}
      },
      notify: { sms: true, email: !!opts.leadEmail, whatsapp: false },
      reminder_enable: true
    };
    if (opts.expireBy) {
      body["expire_by"] = Math.floor(opts.expireBy.getTime() / 1e3);
    }
    const res = await axios10.post(`${BASE}/payment_links`, body, { headers: authHeader(config2) });
    logger_default.info({ receiptId: opts.receiptId, linkId: res.data.id }, "Razorpay payment link created");
    return { id: res.data.id, short_url: res.data.short_url };
  },
  /** Verify webhook signature from Razorpay */
  verifyWebhookSignature(rawBody, signature, config2) {
    const secret = config2?.webhookSecret || env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) return false;
    const expected = crypto8.createHmac("sha256", secret).update(rawBody).digest("hex");
    return signature === expected;
  }
};

// server/multitenant/routes/webhooks.ts
init_integrationSettingsService();
init_chatbotService();

// server/multitenant/auth/apiKeyGuard.ts
init_dbPool();
init_registry();

// server/multitenant/services/apiKeyService.ts
import crypto9 from "crypto";
var PREFIX = "crm_live_";
var API_SCOPES = [
  "leads:read",
  "leads:write",
  "activities:write",
  "tasks:write",
  "messages:draft",
  "messages:approve",
  "messages:send_approved"
];
var DEFAULT_SCOPES = API_SCOPES.filter((s) => s !== "messages:approve");
function generateApiKey(tenantId) {
  const key = `${PREFIX}${tenantId}_${crypto9.randomBytes(24).toString("hex")}`;
  return { key, hash: hashApiKey(key), preview: key.slice(-4) };
}
function hashApiKey(key) {
  return crypto9.createHash("sha256").update(key).digest("hex");
}
var apiKeyService = {
  async verify(db, presentedKey) {
    const hash = hashApiKey(presentedKey);
    const row = await db.query(
      "SELECT id, label, scopes FROM api_keys WHERE key_hash = $1 AND is_active = TRUE",
      [hash]
    );
    if (!row.rows[0]) return null;
    db.query("UPDATE api_keys SET last_used_at = now() WHERE id = $1", [row.rows[0].id]).catch(() => {
    });
    return { id: row.rows[0].id, label: row.rows[0].label, scopes: row.rows[0].scopes ?? [] };
  }
};

// server/multitenant/auth/apiKeyGuard.ts
init_logger();
async function apiKeyFromParam(req, res, next) {
  await verifyAndAttach(req, res, next, TENANT_ID);
}
async function verifyAndAttach(req, res, next, tenantId) {
  const apiKey = req.headers["x-api-key"];
  if (!apiKey) {
    res.status(401).json({ ok: false, code: "MISSING_API_KEY", message: "X-Api-Key header required" });
    return;
  }
  try {
    const db = await getPool(tenantId);
    const verified = await apiKeyService.verify(db, apiKey);
    if (!verified) {
      res.status(401).json({ ok: false, code: "INVALID_API_KEY", message: "Invalid or inactive API key" });
      return;
    }
    req.tenantId = tenantId;
    req.db = db;
    next();
  } catch (err) {
    logger_default.error({ err, tenantId }, "API key auth failed");
    res.status(503).json({ ok: false, code: "DB_UNAVAILABLE", message: "Database unavailable" });
  }
}

// server/multitenant/routes/webhooks.ts
init_dbPool();
init_registry();
init_socketEmitter();
init_logger();

// server/multitenant/lib/metaConsoleStore.ts
import { randomUUID } from "crypto";
var MAX_ENTRIES = 200;
var MetaConsoleStore = class {
  webhookLogs = [];
  sentHistory = [];
  addWebhookLog(entry) {
    const full = {
      id: randomUUID(),
      receivedAt: (/* @__PURE__ */ new Date()).toISOString(),
      ...entry
    };
    this.webhookLogs.unshift(full);
    if (this.webhookLogs.length > MAX_ENTRIES) this.webhookLogs.pop();
    return full;
  }
  getWebhookLogs() {
    return [...this.webhookLogs];
  }
  clearWebhookLogs() {
    this.webhookLogs = [];
  }
  addSentMessage(entry) {
    const full = {
      id: randomUUID(),
      sentAt: (/* @__PURE__ */ new Date()).toISOString(),
      ...entry
    };
    this.sentHistory.unshift(full);
    if (this.sentHistory.length > MAX_ENTRIES) this.sentHistory.pop();
    return full;
  }
  getSentHistory() {
    return [...this.sentHistory];
  }
  clearSentHistory() {
    this.sentHistory = [];
  }
};
var metaConsoleStore = new MetaConsoleStore();

// server/multitenant/lib/metaWebhookParser.ts
function parseMetaWebhookPayload(body) {
  if (!body || typeof body !== "object") {
    return [fail("root", ["Body is not an object"])];
  }
  const root = body;
  const warnings = [];
  if (root.object !== "whatsapp_business_account") {
    warnings.push(`Unexpected object type: ${String(root.object)}`);
  }
  const entries = Array.isArray(root.entry) ? root.entry : [];
  if (entries.length === 0) {
    return [fail("root", [...warnings, "No entry array found"])];
  }
  const results = [];
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const entryObj = entry;
    const entryId = typeof entryObj.id === "string" ? entryObj.id : void 0;
    const changes = Array.isArray(entryObj.changes) ? entryObj.changes : [];
    for (const change of changes) {
      if (!change || typeof change !== "object") continue;
      const changeObj = change;
      const field = typeof changeObj.field === "string" ? changeObj.field : "unknown";
      const value = changeObj.value;
      if (!value) {
        results.push(fail(field, ["Missing value in change"], entryId));
        continue;
      }
      const meta = value.metadata;
      const parsedMeta = meta ? {
        displayPhone: meta.display_phone_number,
        phoneNumberId: meta.phone_number_id
      } : void 0;
      let foundAny = false;
      const messages = Array.isArray(value.messages) ? value.messages : [];
      for (const msg of messages) {
        foundAny = true;
        const m = msg;
        const msgType = typeof m.type === "string" ? m.type : void 0;
        let bodyText;
        if (msgType === "text") {
          const t = m.text;
          bodyText = typeof t?.body === "string" ? t.body : void 0;
        } else if (msgType === "interactive") {
          const ia = m.interactive;
          const br = ia?.button_reply;
          const lr = ia?.list_reply;
          bodyText = br?.title ?? lr?.title ?? "[interactive]";
        } else if (msgType === "image") {
          bodyText = "[image]";
        } else if (msgType === "audio") {
          bodyText = "[audio]";
        } else if (msgType === "document") {
          bodyText = "[document]";
        } else if (msgType === "location") {
          bodyText = "[location]";
        } else if (msgType) {
          bodyText = `[${msgType}]`;
        }
        results.push({
          entryId,
          changeField: field,
          eventType: "message_in",
          from: typeof m.from === "string" ? m.from : void 0,
          wamid: typeof m.id === "string" ? m.id : void 0,
          messageType: msgType,
          messageBody: bodyText,
          timestamp: typeof m.timestamp === "string" ? m.timestamp : void 0,
          to: parsedMeta?.phoneNumberId,
          metadata: parsedMeta,
          parseSuccess: true,
          warnings: []
        });
      }
      const statuses = Array.isArray(value.statuses) ? value.statuses : [];
      for (const stat of statuses) {
        foundAny = true;
        const s = stat;
        results.push({
          entryId,
          changeField: field,
          eventType: "status_update",
          wamid: typeof s.id === "string" ? s.id : void 0,
          statusType: typeof s.status === "string" ? s.status : void 0,
          statusRecipient: typeof s.recipient_id === "string" ? s.recipient_id : void 0,
          timestamp: typeof s.timestamp === "string" ? s.timestamp : void 0,
          from: parsedMeta?.phoneNumberId,
          metadata: parsedMeta,
          parseSuccess: true,
          warnings: []
        });
      }
      if (!foundAny) {
        results.push({
          entryId,
          changeField: field,
          eventType: "unknown",
          metadata: parsedMeta,
          parseSuccess: true,
          warnings: [`Change field "${field}" contained no messages or statuses`]
        });
      }
    }
  }
  if (results.length === 0) {
    return [fail("root", ["No parseable content found"])];
  }
  return results;
}
function fail(field, warnings, entryId) {
  return { entryId, changeField: field, eventType: "unknown", parseSuccess: false, warnings };
}

// server/multitenant/services/outreach/inbound.ts
init_util();
init_audit();
init_stages();
init_events();

// server/multitenant/services/outreach/replyIntent.ts
var RULES = [
  // Refusals first: "not interested" contains "interested".
  ["not_interested", /\bnot\s+(interested|required|needed|now)\b|\bno\s+(thanks|need)\b|\b(don'?t|do not)\s+(need|want)\b|\balready\s+(have|using)\b|\bvendam\b|வேண்டாம்|விருப்பம்\s*இல்லை/i],
  ["demo", /\b(demo|trial)\b|\bshow\s+me\b|டெமோ/i],
  ["price", /\b(price|pricing|cost|charges?|rate|quote|quotation|how\s+much|evlo|evalo)\b|விலை|எவ்வளவு/i],
  ["interested", /^\s*(yes|yeah|ok|okay|sure|aama|ஆம்|சரி)\b|\b(interested|call\s+me|send\s+(details|brochure)|more\s+details|tell\s+me\s+more)\b|விவரம்/i],
  ["question", /\?|\b(how|what|when|where|can|does|is\s+it)\b|எப்படி|என்ன/i]
];
function classifyReply(text3) {
  return RULES.find(([, pattern]) => pattern.test(text3))?.[0] ?? "other";
}
var HOT_INTENTS = ["demo", "price", "interested"];
var INTENT_LABEL = {
  not_interested: "not interested",
  demo: "wants a demo",
  price: "asked the price",
  interested: "interested",
  question: "has a question",
  other: "replied"
};

// server/multitenant/services/outreach/sequences.ts
init_auto();
var CLOSED = ["admitted", "lost", "not_interested", "do_not_contact"];
async function enroll(db, sequenceId, filter) {
  const conds = ["consent_status = 'opted_in'", "NOT opt_out", "NOT do_not_contact", "NOT auto_messaging_blocked", `stage <> ALL($2)`];
  const params = [sequenceId, CLOSED];
  if (filter.stage) {
    params.push(filter.stage);
    conds.push(`stage = $${params.length}`);
  }
  if (filter.product) {
    params.push(filter.product);
    conds.push(`product_interest = $${params.length}`);
  }
  if (filter.leadIds) {
    params.push(filter.leadIds);
    conds.push(`id = ANY($${params.length}::uuid[])`);
  }
  const r = await db.query(
    `INSERT INTO sequence_enrollments (sequence_id, lead_id, next_run_at)
     SELECT $1, id, now() + make_interval(days => coalesce((SELECT delay_days FROM sequence_steps WHERE sequence_id=$1 AND step_no=1), 0))
     FROM leads WHERE ${conds.join(" AND ")} LIMIT 500
     ON CONFLICT (sequence_id, lead_id) DO NOTHING`,
    params
  );
  return r.rowCount ?? 0;
}
async function stop(db, leadIds, reason) {
  await db.query(
    "UPDATE sequence_enrollments SET status='stopped', stop_reason=$2 WHERE lead_id = ANY($1) AND status='active'",
    [leadIds, reason]
  );
}
async function runSequences(db, tenantId) {
  const due = await db.query(
    `SELECT e.*, l.stage, l.opt_out, l.do_not_contact, l.consent_status, l.last_reply_at, s.is_active
     FROM sequence_enrollments e
     JOIN leads l ON l.id = e.lead_id
     JOIN sequences s ON s.id = e.sequence_id
     WHERE e.status = 'active' AND e.next_run_at <= now() AND s.is_active
     ORDER BY e.next_run_at LIMIT 20`
  );
  for (const e of due.rows) {
    const why = e.opt_out || e.do_not_contact ? "Opted out" : e.consent_status !== "opted_in" ? "No consent" : CLOSED.includes(e.stage) ? "Lead closed" : e.last_reply_at && new Date(e.last_reply_at) > new Date(e.created_at) ? "Customer replied" : null;
    if (why) {
      await stop(db, [e.lead_id], why);
      continue;
    }
    const steps = await db.query(
      "SELECT * FROM sequence_steps WHERE sequence_id=$1 AND step_no >= $2 ORDER BY step_no LIMIT 2",
      [e.sequence_id, e.next_step]
    );
    const [step, following] = steps.rows;
    if (!step) {
      await db.query("UPDATE sequence_enrollments SET status='completed' WHERE id=$1", [e.id]);
      continue;
    }
    const result = await sendAutomated(db, tenantId, { leadId: e.lead_id, origin: "sequence", templateId: step.template_id });
    if (result.status === "failed") {
      await db.query(
        "UPDATE sequence_enrollments SET status='stopped', stop_reason=$2 WHERE id=$1",
        [e.id, String(result.reason).slice(0, 200)]
      );
      continue;
    }
    await db.query(
      `UPDATE sequence_enrollments SET next_step=$2, status=$3, next_run_at = now() + make_interval(days => $4) WHERE id=$1`,
      [e.id, step.step_no + 1, following ? "active" : "completed", following?.delay_days ?? 0]
    );
  }
}

// server/multitenant/services/outreach/inbound.ts
init_socketEmitter();
var OPT_OUT_EXACT = /^\s*(stop|stop all|unsubscribe|opt[ -]?out)\s*[.!]*\s*$/i;
var OPT_OUT_PHRASE = /\b(unsubscribe|remove me|(don'?t|do not) (contact|message|msg|text|call) me|stop (messaging|sending|contacting|texting))\b|அனுப்ப\s*வேண்டாம்|அனுப்பாதீ/i;
var isOptOut = (text3) => OPT_OUT_EXACT.test(text3) || OPT_OUT_PHRASE.test(text3);
async function findLeadsByPhone(db, from) {
  const key = phoneKey(from);
  if (!key) return [];
  const r = await db.query(
    `SELECT id FROM leads WHERE ${sqlPhoneKey("whatsapp_number")} = $1 OR ${sqlPhoneKey("phone")} = $1
     ORDER BY last_contacted_at DESC NULLS LAST, created_at DESC`,
    [key]
  );
  return r.rows.map((x) => x.id);
}
async function applyInboundReply(db, tenantId, args) {
  const [leadId] = args.leadIds;
  if (!leadId) return { optedOut: false };
  const settings = await getSettings(db);
  const optedOut = isOptOut(args.text);
  await db.query("UPDATE leads SET last_reply_at = $2, updated_at = now() WHERE id = ANY($1)", [args.leadIds, args.at]);
  await db.query(
    "UPDATE outreach_messages SET status='replied', updated_at=now() WHERE lead_id = ANY($1) AND status IN ('sent','delivered','read')",
    [args.leadIds]
  );
  await stop(db, args.leadIds, optedOut ? "Opted out" : "Customer replied");
  await db.query(
    optedOut ? "UPDATE leads SET consent_status='refused', consent_source='replied STOP', consent_at=now() WHERE id = ANY($1)" : "UPDATE leads SET consent_status='opted_in', consent_source='wrote to us on WhatsApp', consent_at=now() WHERE id = ANY($1) AND consent_status='unknown'",
    [args.leadIds]
  );
  const intent = optedOut ? "not_interested" : classifyReply(args.text);
  await db.query("UPDATE leads SET reply_intent=$2 WHERE id = ANY($1)", [args.leadIds, intent]);
  if (optedOut) {
    const before = await db.query("SELECT id, stage FROM leads WHERE id = ANY($1)", [args.leadIds]);
    await db.query("UPDATE leads SET opt_out = TRUE, do_not_contact = TRUE, updated_at = now() WHERE id = ANY($1)", [args.leadIds]);
    await db.query(
      `UPDATE outreach_messages SET status='cancelled', error_message='Customer opted out', updated_at=now()
       WHERE lead_id = ANY($1) AND status IN ('pending_approval','approved')`,
      [args.leadIds]
    );
    const hasStage = await db.query("SELECT 1 FROM pipeline_stages WHERE key='do_not_contact'");
    const target = hasStage.rows[0] ? "do_not_contact" : "lost";
    for (const l of before.rows) {
      if (l.stage !== target && l.stage !== "admitted") {
        await db.query("UPDATE leads SET stage=$2 WHERE id=$1", [l.id, target]);
        await db.query(
          "INSERT INTO lead_stage_history (lead_id, from_stage, to_stage, note) VALUES ($1,$2,$3,'Customer opted out')",
          [l.id, l.stage, target]
        );
        emitEvent(db, tenantId, "lead.stage_changed", { lead_id: l.id, from_stage: toApiStage(l.stage), to_stage: toApiStage(target) });
      }
      await audit(db, SYSTEM_ACTOR, "lead.opted_out", "lead", l.id);
      emitEvent(db, tenantId, "lead.updated", { lead_id: l.id });
    }
  }
  emitEvent(db, tenantId, "message.reply_received", { lead_id: leadId });
  if (optedOut || !settings.is_enabled) return { optedOut };
  const lead = (await db.query("SELECT stage, full_name, assigned_to FROM leads WHERE id=$1", [leadId])).rows[0];
  if (!["admitted", "lost", "do_not_contact", "not_interested", "replied"].includes(lead.stage)) {
    await db.query("UPDATE leads SET stage='replied' WHERE id=$1", [leadId]);
    await db.query(
      "INSERT INTO lead_stage_history (lead_id, from_stage, to_stage, note) VALUES ($1,$2,'replied','Customer replied')",
      [leadId, lead.stage]
    );
    emitEvent(db, tenantId, "lead.stage_changed", { lead_id: leadId, from_stage: toApiStage(lead.stage), to_stage: "replied" });
    emitToTenant(tenantId, "lead:stage_changed", { leadId, from: lead.stage, to: "replied" });
  }
  if (intent === "not_interested") {
    const stage = await db.query("SELECT 1 FROM pipeline_stages WHERE key='not_interested'");
    if (stage.rows[0] && !["admitted", "lost", "do_not_contact", "not_interested"].includes(lead.stage)) {
      await db.query("UPDATE leads SET stage='not_interested' WHERE id=$1", [leadId]);
      await db.query(
        "INSERT INTO lead_stage_history (lead_id, from_stage, to_stage, note) VALUES ($1,'replied','not_interested','Said not interested')",
        [leadId]
      );
    }
    return { optedOut };
  }
  if (args.createReviewTask) {
    const assignee = lead.assigned_to ?? (await db.query(
      "SELECT id FROM users WHERE role IN ('admin','manager') AND is_active ORDER BY created_at LIMIT 1"
    )).rows[0]?.id;
    const open = await db.query(
      "SELECT 1 FROM tasks WHERE lead_id=$1 AND status IN ('pending','in_progress') AND title LIKE 'Review reply%'",
      [leadId]
    );
    if (assignee && !open.rows[0]) {
      await db.query(
        `INSERT INTO tasks (lead_id, assigned_to, task_type, title, description, status, priority, due_at)
         VALUES ($1,$2,'follow_up',$3,$4,'pending',$5, now() + interval '1 hour')`,
        [
          leadId,
          assignee,
          `Review reply from ${lead.full_name}: ${INTENT_LABEL[intent]}`.slice(0, 300),
          args.text.slice(0, 2e3),
          HOT_INTENTS.includes(intent) ? "urgent" : "high"
        ]
      );
    }
  }
  return { optedOut };
}

// server/multitenant/services/whatsappForward.ts
init_logger();
import axios11 from "axios";
async function forwardWhatsAppEvent(url, rawBody, signature) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await axios11.post(url, rawBody, {
        headers: { "Content-Type": "application/json", ...signature ? { "X-Hub-Signature-256": signature } : {} },
        timeout: 8e3
      });
      return;
    } catch (err) {
      if (attempt === 3) logger_default.error({ err: err.message }, "Could not forward WhatsApp event");
      else await new Promise((r) => setTimeout(r, attempt * 2e3));
    }
  }
}

// server/multitenant/routes/webhooks.ts
var router9 = Router9();
router9.get("/meta", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];
  if (mode === "subscribe" && token === env.META_VERIFY_TOKEN) {
    logger_default.info("Meta webhook verified");
    res.status(200).send(challenge);
  } else {
    res.status(403).json({ ok: false, message: "Verification failed" });
  }
});
router9.post("/meta", async (req, res) => {
  const signature = req.headers["x-hub-signature-256"];
  if (!hasValidMetaSignature(req, signature)) {
    res.status(403).json({ ok: false, message: "Invalid signature" });
    return;
  }
  const body = req.body;
  if (body.object !== "page") {
    res.sendStatus(200);
    return;
  }
  for (const entry of body.entry) {
    for (const change of entry.changes) {
      if (change.field !== "leadgen") continue;
      const { leadgen_id, form_id, ad_id } = change.value;
      const tenantId = await findTenantByFormId(form_id);
      if (!tenantId) {
        logger_default.warn({ form_id }, "No tenant found for Meta form_id");
        continue;
      }
      try {
        const db = await getPool(tenantId);
        const leadData = await fetchMetaLeadData(leadgen_id);
        const campaign = await db.query(
          "SELECT id FROM campaigns WHERE meta_campaign_id = $1 LIMIT 1",
          [change.value.campaign_id ?? ""]
        );
        await leadService.create(db, tenantId, {
          fullName: leadData.full_name ?? "Unknown",
          phone: leadData.phone_number ?? "",
          email: leadData.email,
          source: "meta_ads",
          adId: ad_id,
          formId: form_id,
          campaignId: campaign.rows[0]?.id ?? void 0
        });
        logger_default.info({ tenantId, leadgen_id }, "Meta lead created");
      } catch (err) {
        logger_default.error({ err, leadgen_id, tenantId }, "Failed to process Meta lead");
      }
    }
  }
  res.sendStatus(200);
});
router9.get("/whatsapp", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];
  if (mode === "subscribe" && token === env.META_VERIFY_TOKEN) {
    logger_default.info("WhatsApp webhook verified");
    res.status(200).send(challenge);
  } else {
    res.status(403).json({ ok: false, message: "Verification failed" });
  }
});
router9.post("/whatsapp", async (req, res) => {
  const signature = req.headers["x-hub-signature-256"];
  if (!hasValidMetaSignature(req, signature)) {
    res.status(403).json({ ok: false, message: "Invalid signature" });
    return;
  }
  const rawBody = req.rawBody;
  if (env.WHATSAPP_FORWARD_URL && rawBody) void forwardWhatsAppEvent(env.WHATSAPP_FORWARD_URL, rawBody, signature);
  const body = req.body;
  if (body.object !== "whatsapp_business_account") {
    res.sendStatus(200);
    return;
  }
  try {
    const parsed2 = parseMetaWebhookPayload(body);
    const first = parsed2.find((e) => e.eventType === "message_in") ?? parsed2.find((e) => e.eventType === "status_update") ?? parsed2[0];
    metaConsoleStore.addWebhookLog({
      source: "real",
      eventType: first?.eventType ?? "unknown",
      from: first?.from ?? first?.statusRecipient,
      messageType: first?.messageType,
      preview: first?.messageBody?.slice(0, 100),
      status: "parsed",
      rawPayload: body,
      parsedEntries: parsed2
    });
  } catch {
  }
  for (const entry of body.entry) {
    for (const change of entry.changes) {
      const val = change.value;
      if (val.statuses) {
        for (const status of val.statuses) {
          const tenantId = await findTenantByPhoneNumberId(val.metadata?.phone_number_id ?? entry.id);
          if (!tenantId) continue;
          const db = await getPool(tenantId);
          const e = status.errors?.[0];
          const reason = e ? `Meta ${e.code ?? ""}: ${e.error_data?.details ?? e.message ?? e.title ?? "not delivered"}` : void 0;
          if (reason) logger_default.warn({ reason }, "WhatsApp message not delivered");
          await communicationService.updateDeliveryStatus(db, tenantId, status.id, status.status, void 0, reason);
        }
      }
      if (val.messages) {
        for (const msg of val.messages) {
          const tenantId = await findTenantByPhoneNumberId(val.metadata?.phone_number_id ?? entry.id);
          if (!tenantId) continue;
          const db = await getPool(tenantId);
          const seen = await db.query(
            "SELECT 1 FROM communication_logs WHERE external_message_id = $1 AND direction = 'inbound'",
            [msg.id]
          );
          if (seen.rows[0]) continue;
          const media = msg.image ?? msg.video ?? msg.audio ?? msg.document ?? msg.sticker;
          const mediaCaption = msg.image?.caption ?? msg.video?.caption ?? msg.document?.caption;
          const mediaFilename = msg.document?.filename ?? null;
          const text3 = msg.text?.body ?? msg.button?.text ?? msg.interactive?.button_reply?.title ?? msg.interactive?.list_reply?.title ?? mediaCaption ?? "";
          let leadIds = await findLeadsByPhone(db, msg.from);
          let lead = { rows: leadIds.slice(0, 1).map((id) => ({ id })) };
          if (!lead.rows[0]) {
            const contactName = val.contacts?.find((c) => c.wa_id === msg.from)?.profile?.name;
            try {
              const created = await leadService.create(db, tenantId, {
                fullName: contactName || "WhatsApp Contact",
                phone: msg.from,
                source: "whatsapp"
              });
              lead = { rows: [{ id: created.lead.id }] };
              leadIds = [created.lead.id];
            } catch (err) {
              logger_default.warn({ err, tenantId, from: msg.from }, "Failed to auto-create lead for inbound WhatsApp message");
              continue;
            }
          }
          await db.query(
            `INSERT INTO communication_logs
               (lead_id, channel, direction, status, body, sent_at, external_message_id, media_id, media_type, media_mime, media_filename)
             VALUES ($1,'whatsapp','inbound','replied',$2,to_timestamp($3),$4,$5,$6,$7,$8)`,
            [
              lead.rows[0].id,
              text3 || mediaFilename || `[${msg.type}]`,
              parseInt(msg.timestamp),
              msg.id,
              media?.id ?? null,
              media ? msg.type : null,
              media?.mime_type ?? null,
              mediaFilename
            ]
          );
          await db.query(
            "UPDATE leads SET last_contacted_at = now(), updated_at = now() WHERE id = $1",
            [lead.rows[0].id]
          );
          await db.query(
            `UPDATE reengagement_log SET response_received = TRUE
             WHERE lead_id = $1 AND response_received = FALSE
               AND id = (SELECT id FROM reengagement_log WHERE lead_id = $1 AND response_received = FALSE ORDER BY sent_at DESC LIMIT 1)`,
            [lead.rows[0].id]
          );
          const replyText = text3.trim().toUpperCase();
          const saidYes = replyText === "YES" || replyText === "INTERESTED" || replyText === "YES INTERESTED";
          if (saidYes) await handleYesReply(db, tenantId, lead.rows[0].id);
          await applyInboundReply(db, tenantId, {
            leadIds,
            text: text3 || `[${msg.type}]`,
            at: new Date(parseInt(msg.timestamp) * 1e3),
            createReviewTask: !saidYes
          });
          if (!saidYes && text3 && !isOptOut(text3)) {
            chatbotService.handleInboundMessage(db, tenantId, msg.from, lead.rows[0].id, text3).catch((err) => logger_default.warn({ err, tenantId, leadId: lead.rows[0].id }, "Chatbot handling failed"));
          }
          const displayBody = text3 || mediaFilename || `[${msg.type}]`;
          emitToTenant(tenantId, "message:replied", {
            leadId: lead.rows[0].id,
            messageId: msg.id,
            body: displayBody
          });
          const leadInfo = (await db.query(
            "SELECT full_name, company_name, assigned_to FROM leads WHERE id = $1",
            [lead.rows[0].id]
          )).rows[0];
          const staff = await db.query(
            "SELECT id FROM users WHERE is_active AND (role IN ('admin','manager') OR id = $1)",
            [leadInfo?.assigned_to ?? null]
          );
          const senderLabel = leadInfo?.company_name || leadInfo?.full_name || msg.from;
          for (const u of staff.rows) {
            await notificationService.notify(
              db,
              tenantId,
              u.id,
              "whatsapp_inbound",
              `WhatsApp from ${senderLabel}`.slice(0, 300),
              { body: displayBody.slice(0, 200), leadId: lead.rows[0].id }
            );
          }
        }
      }
    }
  }
  res.sendStatus(200);
});
router9.post("/website/:tenantId", apiKeyFromParam, async (req, res) => {
  const tenantId = TENANT_ID;
  const db = req.db;
  const body = req.body;
  if (!body.phone) {
    res.status(400).json({ ok: false, message: "phone required" });
    return;
  }
  let courseId;
  if (body.course) {
    const c = await db.query("SELECT id FROM courses WHERE name ILIKE $1 LIMIT 1", [body.course]);
    courseId = c.rows[0]?.id;
  }
  await leadService.create(db, tenantId, {
    fullName: body.fullName ?? "Website Lead",
    phone: body.phone,
    email: body.email,
    city: body.city,
    courseId,
    source: "website"
  });
  res.status(201).json({ ok: true });
});
router9.post("/inbound/:tenantId", apiKeyFromParam, async (req, res) => {
  const body = req.body;
  if (!body.phone) {
    res.status(400).json({ ok: false, message: "phone required" });
    return;
  }
  const result = await leadService.create(req.db, req.tenantId, {
    fullName: body.fullName ?? "Inbound Lead",
    phone: body.phone,
    email: body.email,
    city: body.city,
    source: body.source ?? "manual",
    customFields: body.customFields ?? {}
  });
  res.status(201).json({ ok: true, data: { leadId: result.lead.id, leadNo: result.lead.lead_no } });
});
router9.post("/exotel/status", async (req, res) => {
  const { CallSid, Status, To } = req.body;
  logger_default.info({ CallSid, Status, To }, "Exotel call status");
  const commStatus = Status === "completed" ? "delivered" : "failed";
  const registry2 = getRegistry();
  for (const tenantId of Object.keys(registry2.tenants)) {
    const db = await getPool(tenantId);
    await communicationService.updateDeliveryStatus(db, tenantId, CallSid, commStatus);
  }
  res.sendStatus(200);
});
async function handleYesReply(db, tenantId, leadId) {
  const leadRow = await db.query(
    "SELECT stage, full_name, phone, assigned_to FROM leads WHERE id = $1",
    [leadId]
  );
  const lead = leadRow.rows[0];
  if (!lead) return;
  if (lead.stage === "new") {
    await db.query(
      "UPDATE leads SET stage = 'contacted', updated_at = now() WHERE id = $1",
      [leadId]
    );
    await db.query(
      "INSERT INTO lead_stage_history (lead_id, from_stage, to_stage, changed_by, note) VALUES ($1,'new','contacted',NULL,'Replied YES on WhatsApp')",
      [leadId]
    );
    emitToTenant(tenantId, "lead:stage_changed", { leadId, from: "new", to: "contacted" });
  }
  let assignTo = lead.assigned_to ?? null;
  if (!assignTo) {
    const fallback = await db.query(
      "SELECT id FROM users WHERE role IN ('admin','manager') AND is_active = TRUE ORDER BY created_at ASC LIMIT 1"
    );
    assignTo = fallback.rows[0]?.id ?? null;
  }
  if (assignTo) {
    const dueAt = new Date(Date.now() + 30 * 60 * 1e3);
    const task = await db.query(
      `INSERT INTO tasks (lead_id, assigned_to, task_type, title, status, priority, due_at)
       VALUES ($1,$2,'call',$3,'pending','urgent',$4) RETURNING id`,
      [leadId, assignTo, `${lead.full_name} replied YES \u2014 call now`, dueAt]
    );
    const { notificationService: notificationService2 } = await Promise.resolve().then(() => (init_notificationService(), notificationService_exports));
    await notificationService2.notify(
      db,
      tenantId,
      assignTo,
      "lead_replied",
      `${lead.full_name} replied YES on WhatsApp \u2014 call now`,
      { leadId, taskId: task.rows[0]?.id }
    );
    emitToTenant(tenantId, "notification", {
      type: "lead_replied",
      message: `${lead.full_name} replied YES on WhatsApp`,
      severity: "success",
      leadId
    });
    const counsellorRow = await db.query(
      "SELECT phone, full_name FROM users WHERE id = $1",
      [assignTo]
    );
    const counsellor = counsellorRow.rows[0];
    if (counsellor?.phone) {
      try {
        const { smsService: smsService2 } = await Promise.resolve().then(() => (init_smsService(), smsService_exports));
        await smsService2.send(
          counsellor.phone,
          `Hi ${counsellor.full_name?.split(" ")[0]}, ${lead.full_name} replied YES on WhatsApp. Call now: ${lead.phone}`
        );
      } catch (err) {
        logger_default.warn({ err, leadId }, "Counsellor SMS alert failed \u2014 continuing");
      }
    }
    logger_default.info({ leadId, assignTo, tenantId }, "YES reply handled \u2014 task + notification sent");
  }
}
function hasValidMetaSignature(req, signature) {
  if (!env.META_APP_SECRET) return env.NODE_ENV !== "production";
  if (!signature) return env.NODE_ENV === "development";
  const rawBody = req.rawBody;
  if (!rawBody) return false;
  const expected = Buffer.from(`sha256=${crypto10.createHmac("sha256", env.META_APP_SECRET).update(rawBody).digest("hex")}`);
  const given = Buffer.from(signature);
  return given.length === expected.length && crypto10.timingSafeEqual(given, expected);
}
async function fetchMetaLeadData(leadgenId) {
  const res = await axios12.get(
    `https://graph.facebook.com/${env.META_API_VERSION}/${leadgenId}`,
    { params: { access_token: env.META_ACCESS_TOKEN, fields: "field_data" } }
  );
  const fields = res.data?.field_data;
  const get = (name) => fields?.find((f) => f.name === name)?.values?.[0] ?? "";
  return {
    full_name: get("full_name"),
    phone_number: get("phone_number"),
    email: get("email")
  };
}
async function findTenantByFormId(_formId) {
  return TENANT_ID;
}
async function findTenantByPhoneNumberId(_phoneNumberId) {
  return TENANT_ID;
}
router9.post("/razorpay", async (req, res) => {
  const tenantId = TENANT_ID;
  const signature = req.headers["x-razorpay-signature"] ?? "";
  const rawBuffer = req.rawBody;
  const raw = rawBuffer ? rawBuffer.toString("utf8") : JSON.stringify(req.body);
  const db = await getPool(tenantId);
  const razorpayConfig = await integrationSettingsService.getConfig(db, "razorpay");
  const webhookSecret = razorpayConfig?.webhookSecret || env.RAZORPAY_WEBHOOK_SECRET;
  if (!webhookSecret) {
    logger_default.warn("Razorpay webhook ignored: no webhook secret is configured");
    res.status(503).json({ ok: false, message: "Set the Razorpay webhook secret first" });
    return;
  }
  if (!razorpayService.verifyWebhookSignature(raw, signature, razorpayConfig ?? void 0)) {
    logger_default.warn({ tenantId }, "Razorpay webhook signature mismatch");
    res.status(400).json({ ok: false, message: "Invalid signature" });
    return;
  }
  const event = req.body?.event;
  const payload = req.body?.payload;
  logger_default.info({ tenantId, event }, "Razorpay webhook received");
  if (event === "payment_link.paid") {
    const linkId = payload?.payment_link?.entity?.id;
    const amount = (payload?.payment?.entity?.amount ?? 0) / 100;
    const paymentId = payload?.payment?.entity?.id;
    if (linkId) {
      try {
        const row = await db.query(
          "SELECT * FROM payments WHERE receipt_no = $1 AND status = 'pending' LIMIT 1",
          [linkId]
        );
        if (row.rows[0]) {
          await db.query(
            `UPDATE payments SET status='completed', notes='Razorpay payment ID: ' || $2, updated_at=now()
             WHERE id=$1`,
            [row.rows[0].id, paymentId]
          );
          emitToTenant(tenantId, "payment:completed", { paymentId: row.rows[0].id, leadId: row.rows[0].lead_id, amount });
          logger_default.info({ tenantId, linkId, paymentId, amount }, "Razorpay payment marked completed");
          const leadId = row.rows[0].lead_id;
          const won = await db.query("SELECT key FROM pipeline_stages WHERE is_won ORDER BY sort_order LIMIT 1");
          if (won.rows[0]) await leadService.updateStage(db, tenantId, leadId, won.rows[0].key, null, "Paid through Razorpay");
          await automationService.processEvent(db, tenantId, "payment_received", leadId, { amount });
          await notifyAdmins(db, tenantId, "payment", `Payment of \u20B9${amount.toLocaleString("en-IN")} received`);
        }
      } catch (err) {
        logger_default.error({ tenantId, linkId, err }, "Razorpay webhook DB update failed");
      }
    }
  }
  res.json({ ok: true });
});
var webhooks_default = router9;

// server/multitenant/routes/reengagement.ts
import { Router as Router10 } from "express";
var router10 = Router10();
var guard8 = [tenantFromHeader, authAndTenantGuard];
var managerGuard3 = [...guard8, requireRole("admin", "manager")];
router10.get("/", ...guard8, async (req, res) => {
  const result = await req.db.query(
    `SELECT rc.*,
       mt.name AS template_name,
       (SELECT COUNT(*) FROM reengagement_log rl WHERE rl.campaign_id = rc.id) AS total_sent,
       (SELECT COUNT(*) FROM reengagement_log rl WHERE rl.campaign_id = rc.id AND rl.response_received = TRUE) AS total_responses
     FROM reengagement_campaigns rc
     LEFT JOIN message_templates mt ON rc.template_id = mt.id
     ORDER BY rc.created_at DESC`
  );
  res.json({ ok: true, data: result.rows });
});
router10.get("/:id/leads", ...guard8, async (req, res) => {
  const campaign = await req.db.query(
    "SELECT * FROM reengagement_campaigns WHERE id = $1",
    [req.params["id"]]
  );
  if (!campaign.rows[0]) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  const c = campaign.rows[0];
  const leads2 = await req.db.query(
    c.target_stage ? `SELECT l.id, l.lead_no, l.full_name, l.phone, l.stage, l.last_contacted_at,
           EXTRACT(DAY FROM now() - l.last_contacted_at)::int AS dormant_days,
           (SELECT COUNT(*) FROM reengagement_log rl WHERE rl.lead_id = l.id AND rl.campaign_id = $3) AS attempts
         FROM leads l
         WHERE l.re_engagement_eligible = TRUE
           AND l.stage NOT IN ('admitted','lost')
           AND l.stage = $2
           AND (l.last_contacted_at IS NULL OR l.last_contacted_at < now() - ($1 || ' days')::INTERVAL)
         ORDER BY l.last_contacted_at ASC NULLS FIRST
         LIMIT 50` : `SELECT l.id, l.lead_no, l.full_name, l.phone, l.stage, l.last_contacted_at,
           EXTRACT(DAY FROM now() - l.last_contacted_at)::int AS dormant_days,
           (SELECT COUNT(*) FROM reengagement_log rl WHERE rl.lead_id = l.id AND rl.campaign_id = $2) AS attempts
         FROM leads l
         WHERE l.re_engagement_eligible = TRUE
           AND l.stage NOT IN ('admitted','lost')
           AND (l.last_contacted_at IS NULL OR l.last_contacted_at < now() - ($1 || ' days')::INTERVAL)
         ORDER BY l.last_contacted_at ASC NULLS FIRST
         LIMIT 50`,
    c.target_stage ? [c.dormant_days, c.target_stage, c.id] : [c.dormant_days, c.id]
  );
  res.json({ ok: true, data: leads2.rows });
});
router10.get("/:id/log", ...guard8, async (req, res) => {
  const result = await req.db.query(
    `SELECT rl.*, l.full_name AS lead_name, l.phone AS lead_phone
     FROM reengagement_log rl
     JOIN leads l ON rl.lead_id = l.id
     WHERE rl.campaign_id = $1
     ORDER BY rl.sent_at DESC LIMIT 100`,
    [req.params["id"]]
  );
  res.json({ ok: true, data: result.rows });
});
router10.post("/", ...managerGuard3, async (req, res) => {
  const { name, description, targetStage, dormantDays, channel, templateId, maxAttempts } = req.body;
  if (!name || !dormantDays || !channel) {
    res.status(400).json({ ok: false, message: "name, dormantDays, channel required" });
    return;
  }
  const result = await req.db.query(
    `INSERT INTO reengagement_campaigns (name, description, target_stage, dormant_days, channel, template_id, max_attempts)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [name, description ?? null, targetStage ?? null, dormantDays, channel, templateId ?? null, maxAttempts ?? 3]
  );
  res.status(201).json({ ok: true, data: result.rows[0] });
});
router10.patch("/:id", ...managerGuard3, async (req, res) => {
  const { name, dormantDays, channel, templateId, maxAttempts, isActive } = req.body;
  const sets = [];
  const params = [req.params["id"]];
  let p = 2;
  if (name !== void 0) {
    sets.push(`name = $${p++}`);
    params.push(name);
  }
  if (dormantDays !== void 0) {
    sets.push(`dormant_days = $${p++}`);
    params.push(dormantDays);
  }
  if (channel !== void 0) {
    sets.push(`channel = $${p++}`);
    params.push(channel);
  }
  if (templateId !== void 0) {
    sets.push(`template_id = $${p++}`);
    params.push(templateId);
  }
  if (maxAttempts !== void 0) {
    sets.push(`max_attempts = $${p++}`);
    params.push(maxAttempts);
  }
  if (isActive !== void 0) {
    sets.push(`is_active = $${p++}`);
    params.push(isActive);
  }
  if (!sets.length) {
    res.json({ ok: true });
    return;
  }
  await req.db.query(`UPDATE reengagement_campaigns SET ${sets.join(", ")} WHERE id = $1`, params);
  res.json({ ok: true });
});
router10.delete("/:id", ...managerGuard3, async (req, res) => {
  await req.db.query("UPDATE reengagement_campaigns SET is_active = FALSE WHERE id = $1", [req.params["id"]]);
  res.json({ ok: true });
});
var reengagement_default = router10;

// server/multitenant/routes/notifications.ts
import { Router as Router11 } from "express";
init_env();
var router11 = Router11();
var guard9 = [tenantFromHeader, authAndTenantGuard];
router11.get("/vapid-key", ...guard9, (_req, res) => {
  if (!env.VAPID_PUBLIC_KEY) {
    res.status(501).json({ ok: false, message: "Push notifications not configured" });
    return;
  }
  res.json({ ok: true, data: { publicKey: env.VAPID_PUBLIC_KEY } });
});
router11.post("/push-subscribe", ...guard9, async (req, res) => {
  const { endpoint, keys } = req.body;
  if (!endpoint || !keys?.p256dh || !keys?.auth) {
    res.status(400).json({ ok: false, message: "Invalid push subscription" });
    return;
  }
  await req.db.query(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth)
     VALUES ($1,$2,$3,$4)
     ON CONFLICT (user_id, endpoint) DO UPDATE SET p256dh = $3, auth = $4`,
    [req.user.sub, endpoint, keys.p256dh, keys.auth]
  );
  res.json({ ok: true });
});
router11.delete("/push-subscribe", ...guard9, async (req, res) => {
  const { endpoint } = req.body;
  if (!endpoint) {
    res.status(400).json({ ok: false, message: "endpoint required" });
    return;
  }
  await req.db.query(
    "DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2",
    [req.user.sub, endpoint]
  );
  res.json({ ok: true });
});
router11.get("/", ...guard9, async (req, res) => {
  const limit = Math.min(parseInt(req.query["limit"] ?? "30"), 100);
  const result = await req.db.query(
    `SELECT n.*, l.full_name AS lead_name, l.lead_no
     FROM notifications n
     LEFT JOIN leads l ON n.lead_id = l.id
     WHERE n.user_id = $1
     ORDER BY n.created_at DESC
     LIMIT $2`,
    [req.user.sub, limit]
  );
  const unread = await req.db.query(
    "SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND is_read = FALSE",
    [req.user.sub]
  );
  res.json({ ok: true, data: result.rows, unreadCount: parseInt(unread.rows[0].count) });
});
router11.patch("/read-all", ...guard9, async (req, res) => {
  await req.db.query(
    "UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND is_read = FALSE",
    [req.user.sub]
  );
  res.json({ ok: true });
});
router11.patch("/:id/read", ...guard9, async (req, res) => {
  await req.db.query(
    "UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2",
    [req.params["id"], req.user.sub]
  );
  res.json({ ok: true });
});
router11.delete("/", ...guard9, async (req, res) => {
  await req.db.query(
    "DELETE FROM notifications WHERE user_id = $1 AND is_read = TRUE",
    [req.user.sub]
  );
  res.json({ ok: true });
});
var notifications_default = router11;

// server/multitenant/routes/students.ts
import { Router as Router12 } from "express";
var router12 = Router12();
var guard10 = [tenantFromHeader, authAndTenantGuard];
router12.get("/", ...guard10, async (req, res) => {
  const { search, courseId, assignedTo, page: page2 = "1", limit = "50" } = req.query;
  const pg2 = Math.max(1, parseInt(page2));
  const lm = Math.min(200, Math.max(1, parseInt(limit)));
  const offset = (pg2 - 1) * lm;
  const conditions = ["l.stage = 'admitted'"];
  const params = [];
  let p = 1;
  if (search) {
    conditions.push(`(l.full_name ILIKE $${p} OR l.phone ILIKE $${p} OR l.email ILIKE $${p})`);
    params.push(`%${search}%`);
    p++;
  }
  if (courseId) {
    conditions.push(`l.course_id = $${p++}`);
    params.push(courseId);
  }
  if (assignedTo) {
    conditions.push(`l.assigned_to = $${p++}`);
    params.push(assignedTo);
  }
  const where2 = conditions.join(" AND ");
  const [rows, countRow] = await Promise.all([
    req.db.query(
      `SELECT
         l.id, l.lead_no, l.full_name, l.phone, l.email, l.city,
         l.qualification, l.stage, l.lead_score, l.admitted_at,
         l.last_contacted_at, l.created_at,
         c.name  AS course_name,
         u.full_name AS counsellor_name,
         u.id AS counsellor_id,
         (SELECT COUNT(*) FROM communication_logs cl WHERE cl.lead_id = l.id) AS total_messages,
         (SELECT COUNT(*) FROM tasks t WHERE t.lead_id = l.id AND t.status = 'done') AS tasks_done,
         (SELECT MAX(cl.created_at) FROM communication_logs cl WHERE cl.lead_id = l.id) AS last_message_at
       FROM leads l
       LEFT JOIN courses c ON l.course_id = c.id
       LEFT JOIN users u ON l.assigned_to = u.id
       WHERE ${where2}
       ORDER BY l.admitted_at DESC NULLS LAST, l.updated_at DESC
       LIMIT $${p} OFFSET $${p + 1}`,
      [...params, lm, offset]
    ),
    req.db.query(
      `SELECT COUNT(*) FROM leads l WHERE ${where2}`,
      params
    )
  ]);
  const total = parseInt(countRow.rows[0].count);
  res.json({ ok: true, data: rows.rows, meta: { total, page: pg2, limit: lm } });
});
router12.get("/stats", ...guard10, async (req, res) => {
  const now = /* @__PURE__ */ new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const [total, thisMonth, byCourse, byCounsellor] = await Promise.all([
    req.db.query("SELECT COUNT(*) FROM leads WHERE stage = 'admitted'"),
    req.db.query("SELECT COUNT(*) FROM leads WHERE stage = 'admitted' AND admitted_at >= $1", [monthStart]),
    req.db.query(
      `SELECT c.name AS course, COUNT(l.id) AS count
       FROM leads l JOIN courses c ON l.course_id = c.id
       WHERE l.stage = 'admitted'
       GROUP BY c.name ORDER BY count DESC LIMIT 8`
    ),
    req.db.query(
      `SELECT u.full_name AS counsellor, COUNT(l.id) AS count
       FROM leads l JOIN users u ON l.assigned_to = u.id
       WHERE l.stage = 'admitted'
       GROUP BY u.full_name ORDER BY count DESC LIMIT 8`
    )
  ]);
  res.json({
    ok: true,
    data: {
      total: parseInt(total.rows[0].count),
      thisMonth: parseInt(thisMonth.rows[0].count),
      byCourse: byCourse.rows,
      byCounsellor: byCounsellor.rows
    }
  });
});
var students_default = router12;

// server/multitenant/routes/pipeline.ts
import { Router as Router13 } from "express";
var router13 = Router13();
var guard11 = [tenantFromHeader, authAndTenantGuard];
router13.get("/insights", ...guard11, async (req, res) => {
  const [paymentPending, interestedCold, stalePipeline, overdueFollowups] = await Promise.all([
    req.db.query(`
      SELECT COUNT(*) FROM leads
      WHERE stage = 'payment'
    `),
    req.db.query(`
      SELECT COUNT(*) FROM leads
      WHERE stage = 'interested'
        AND (last_contacted_at IS NULL OR last_contacted_at < now() - interval '24 hours')
    `),
    req.db.query(`
      SELECT COUNT(*) FROM leads
      WHERE stage IN ('contacted','qualified','demo')
        AND updated_at < now() - interval '7 days'
        AND stage NOT IN ('admitted','lost')
    `),
    req.db.query(`
      SELECT COUNT(*) FROM tasks
      WHERE status NOT IN ('done','cancelled')
        AND due_at < now()
    `)
  ]);
  res.json({
    ok: true,
    data: {
      paymentPending: parseInt(paymentPending.rows[0].count),
      interestedCold: parseInt(interestedCold.rows[0].count),
      stalePipeline: parseInt(stalePipeline.rows[0].count),
      overdueFollowups: parseInt(overdueFollowups.rows[0].count)
    }
  });
});
router13.get("/payment-pending", ...guard11, async (req, res) => {
  const rows = await req.db.query(`
    SELECT
      l.id, l.lead_no, l.full_name, l.phone, l.email, l.city, l.lead_score,
      l.last_contacted_at, l.updated_at,
      EXTRACT(EPOCH FROM (now() - l.updated_at))/3600 AS hours_in_stage,
      c.name AS course_name,
      u.full_name AS counsellor_name, u.id AS counsellor_id,
      (SELECT MAX(cl.created_at) FROM communication_logs cl WHERE cl.lead_id = l.id) AS last_message_at,
      (SELECT cl.channel FROM communication_logs cl WHERE cl.lead_id = l.id ORDER BY cl.created_at DESC LIMIT 1) AS last_channel
    FROM leads l
    LEFT JOIN courses c ON l.course_id = c.id
    LEFT JOIN users u ON l.assigned_to = u.id
    WHERE l.stage = 'payment'
    ORDER BY l.updated_at ASC
    LIMIT 100
  `);
  res.json({ ok: true, data: rows.rows });
});
router13.get("/interested-cold", ...guard11, async (req, res) => {
  const { threshold = "24" } = req.query;
  const hours = Math.max(1, parseInt(threshold));
  const rows = await req.db.query(`
    SELECT
      l.id, l.lead_no, l.full_name, l.phone, l.email, l.city, l.lead_score,
      l.last_contacted_at, l.updated_at, l.created_at,
      EXTRACT(EPOCH FROM (now() - COALESCE(l.last_contacted_at, l.created_at)))/3600 AS hours_no_response,
      c.name AS course_name,
      u.full_name AS counsellor_name, u.id AS counsellor_id,
      (SELECT COUNT(*) FROM communication_logs cl WHERE cl.lead_id = l.id AND cl.direction = 'inbound') AS reply_count,
      (SELECT MAX(cl.created_at) FROM communication_logs cl WHERE cl.lead_id = l.id ORDER BY cl.created_at DESC) AS last_message_at
    FROM leads l
    LEFT JOIN courses c ON l.course_id = c.id
    LEFT JOIN users u ON l.assigned_to = u.id
    WHERE l.stage = 'interested'
      AND (l.last_contacted_at IS NULL OR l.last_contacted_at < now() - ($1 || ' hours')::interval)
    ORDER BY COALESCE(l.last_contacted_at, l.created_at) ASC
    LIMIT 100
  `, [hours]);
  res.json({ ok: true, data: rows.rows });
});
router13.get("/stale", ...guard11, async (req, res) => {
  const { days = "7" } = req.query;
  const d = Math.max(1, parseInt(days));
  const rows = await req.db.query(`
    SELECT
      l.id, l.lead_no, l.full_name, l.phone, l.email, l.stage, l.lead_score,
      l.last_contacted_at, l.updated_at,
      EXTRACT(EPOCH FROM (now() - l.updated_at))/86400 AS days_stale,
      c.name AS course_name,
      u.full_name AS counsellor_name, u.id AS counsellor_id
    FROM leads l
    LEFT JOIN courses c ON l.course_id = c.id
    LEFT JOIN users u ON l.assigned_to = u.id
    WHERE l.stage IN ('contacted','qualified','demo','interested')
      AND l.updated_at < now() - ($1 || ' days')::interval
    ORDER BY l.updated_at ASC
    LIMIT 100
  `, [d]);
  res.json({ ok: true, data: rows.rows });
});
router13.get("/overdue-tasks", ...guard11, async (req, res) => {
  const rows = await req.db.query(`
    SELECT
      t.id, t.title, t.task_type, t.priority, t.due_at, t.status,
      t.lead_id,
      l.full_name AS lead_name, l.phone AS lead_phone, l.stage AS lead_stage, l.lead_no,
      u.full_name AS assigned_to_name,
      EXTRACT(EPOCH FROM (now() - t.due_at))/3600 AS hours_overdue
    FROM tasks t
    JOIN leads l ON t.lead_id = l.id
    LEFT JOIN users u ON t.assigned_to = u.id
    WHERE t.status NOT IN ('done','cancelled')
      AND t.due_at < now()
    ORDER BY t.due_at ASC
    LIMIT 100
  `);
  res.json({ ok: true, data: rows.rows });
});
var pipeline_default = router13;

// server/multitenant/routes/devTools.ts
init_env();
init_dbPool();
init_registry();
import { Router as Router14 } from "express";
import axios13 from "axios";
init_communicationService();
init_logger();
var router14 = Router14();
async function getDb(req) {
  const tenantId = TENANT_ID;
  return { db: await getPool(tenantId), tenantId };
}
router14.get("/status", async (req, res) => {
  const { db, tenantId } = await getDb(req);
  const [settings, templates, rules, campaigns2] = await Promise.all([
    db.query("SELECT key, value FROM app_settings LIMIT 20"),
    db.query("SELECT id, name, channel FROM message_templates WHERE is_active = TRUE ORDER BY channel, name"),
    db.query("SELECT id, name, trigger_event, is_active, actions FROM automation_rules ORDER BY created_at DESC LIMIT 20"),
    db.query("SELECT id, name, source, is_active FROM campaigns ORDER BY created_at DESC LIMIT 10")
  ]);
  res.json({
    ok: true,
    tenantId,
    channels: {
      whatsapp: !!(env.META_ACCESS_TOKEN && env.META_PHONE_NUMBER_ID),
      email: !!env.SENDGRID_API_KEY,
      sms: !!env.MSG91_AUTH_KEY,
      ivr: !!(env.EXOTEL_API_KEY && env.EXOTEL_SID)
    },
    templates: templates.rows,
    rules: rules.rows,
    campaigns: campaigns2.rows,
    appSettings: Object.fromEntries(settings.rows.map((r) => [r.key, r.value]))
  });
});
router14.post("/seed-test-data", async (req, res) => {
  let _step = "getDb";
  try {
    const { db, tenantId } = await getDb(req);
    _step = "templates";
    const tplSeeds = [
      { name: "Test WhatsApp Welcome", channel: "whatsapp", trigger_event: "lead_created", body: "Hi {{name}}, thanks for your interest in our courses! Our team will contact you shortly. Reply YES to confirm interest." },
      { name: "Test WhatsApp Follow-up", channel: "whatsapp", trigger_event: "no_response_24h", body: "Hi {{name}}, just following up on your enquiry. Are you still interested? Reply INTERESTED to proceed." },
      { name: "Test Email Welcome", channel: "email", trigger_event: "lead_created", subject: "Welcome to Aadhirai Training", body: "Dear {{name}},\n\nThank you for your interest. We will reach out soon.\n\nBest regards,\nAadhirai Team" },
      { name: "Test SMS Alert", channel: "sms", trigger_event: "no_response_48h", body: "Hi {{name}}, this is Aadhirai Training. Reply STOP to opt out." },
      { name: "Test IVR Follow-up", channel: "ivr", trigger_event: "payment_pending_24h", body: "default" }
    ];
    const insertedTemplates = [];
    for (const t of tplSeeds) {
      const exists = await db.query("SELECT id FROM message_templates WHERE name = $1", [t.name]);
      if (!exists.rows[0]) {
        const r = await db.query(
          `INSERT INTO message_templates (name, channel, trigger_event, subject, body, is_active)
           VALUES ($1,$2,$3,$4,$5,TRUE) RETURNING id, name, channel`,
          [t.name, t.channel, t.trigger_event, t.subject ?? null, t.body]
        );
        insertedTemplates.push(r.rows[0]);
      } else {
        insertedTemplates.push({ ...exists.rows[0], name: t.name, channel: t.channel, existing: true });
      }
    }
    _step = "automation_rules";
    const [waWelcomeTpl, waFollowTpl, emailTpl, smsTpl] = await Promise.all([
      db.query("SELECT id FROM message_templates WHERE name = 'Test WhatsApp Welcome' LIMIT 1"),
      db.query("SELECT id FROM message_templates WHERE name = 'Test WhatsApp Follow-up' LIMIT 1"),
      db.query("SELECT id FROM message_templates WHERE name = 'Test Email Welcome' LIMIT 1"),
      db.query("SELECT id FROM message_templates WHERE name = 'Test SMS Alert' LIMIT 1")
    ]);
    const ruleSeeds = [
      {
        name: "E2E: New Lead \u2014 WhatsApp + Email + Task",
        trigger_event: "lead_created",
        delay_minutes: 0,
        actions: [
          { type: "send_message", channel: "whatsapp", templateId: waWelcomeTpl.rows[0]?.id },
          { type: "send_message", channel: "email", templateId: emailTpl.rows[0]?.id },
          { type: "assign_task", taskType: "call", title: "Initial call to new lead", dueHours: 2, priority: "high" }
        ].filter((a) => a.type !== "send_message" || a.templateId)
      },
      {
        name: "E2E: No Response 24h \u2014 WhatsApp Follow-up",
        trigger_event: "no_response_24h",
        delay_minutes: 0,
        actions: [
          { type: "send_message", channel: "whatsapp", templateId: waFollowTpl.rows[0]?.id }
        ].filter((a) => a.templateId)
      },
      {
        name: "E2E: No Response 48h \u2014 SMS",
        trigger_event: "no_response_48h",
        delay_minutes: 0,
        actions: [
          { type: "send_message", channel: "sms", templateId: smsTpl.rows[0]?.id },
          { type: "assign_task", taskType: "follow_up", title: "Urgent: Lead unresponsive 48h", dueHours: 1, priority: "urgent" }
        ].filter((a) => a.type !== "send_message" || a.templateId)
      },
      {
        name: "E2E: Stage \u2192 Interested \u2014 Schedule Demo",
        trigger_event: "lead_stage_changed",
        trigger_conditions: { toStage: "interested" },
        delay_minutes: 0,
        actions: [
          { type: "assign_task", taskType: "demo", title: "Schedule demo for interested lead", dueHours: 4, priority: "high" }
        ]
      }
    ];
    const insertedRules = [];
    for (const r of ruleSeeds) {
      if (!r.actions.length) {
        insertedRules.push({ name: r.name, skipped: "no valid actions (templates missing?)" });
        continue;
      }
      const exists = await db.query("SELECT id FROM automation_rules WHERE name = $1", [r.name]);
      if (!exists.rows[0]) {
        const inserted = await db.query(
          `INSERT INTO automation_rules (name, trigger_event, trigger_conditions, actions, delay_minutes, is_active, execution_count, created_by)
           VALUES ($1,$2,$3,$4,$5,TRUE,0,(SELECT id FROM users WHERE role='admin' LIMIT 1)) RETURNING id, name`,
          [r.name, r.trigger_event, r.trigger_conditions ? JSON.stringify(r.trigger_conditions) : null, JSON.stringify(r.actions), r.delay_minutes]
        );
        insertedRules.push(inserted.rows[0]);
      } else {
        insertedRules.push({ ...exists.rows[0], name: r.name, existing: true });
      }
    }
    _step = "campaign";
    let campaign = (await db.query("SELECT id, name FROM campaigns WHERE name = 'E2E Test Campaign' LIMIT 1")).rows[0];
    if (!campaign) {
      const r = await db.query(
        `INSERT INTO campaigns (name, source, start_date, end_date, budget, is_active)
         VALUES ('E2E Test Campaign','other', CURRENT_DATE, CURRENT_DATE + interval '30 days', 10000, TRUE)
         RETURNING id, name`
      );
      campaign = r.rows[0];
    }
    res.json({ ok: true, tenantId, insertedTemplates, insertedRules, campaign });
  } catch (err) {
    logger_default.error({ err, _step }, "DEV seed-test-data failed");
    res.status(500).json({ ok: false, message: `Seed failed at step '${_step}': ${err.message}`, detail: err.detail ?? null });
  }
});
router14.post("/create-lead", async (req, res) => {
  const { db, tenantId } = await getDb(req);
  const {
    fullName = "Test Student E2E",
    phone: phone2 = "9" + Math.floor(1e8 + Math.random() * 9e8),
    email = `test.e2e.${Date.now()}@example.com`,
    source = "website",
    campaignId
  } = req.body;
  const admin = await db.query("SELECT id FROM users WHERE role = 'admin' AND is_active = TRUE LIMIT 1");
  const adminId = admin.rows[0]?.id;
  let campId = campaignId;
  if (!campId) {
    const camp = await db.query("SELECT id FROM campaigns WHERE name = 'E2E Test Campaign' LIMIT 1");
    campId = camp.rows[0]?.id ?? null;
  }
  const result = await leadService.create(db, tenantId, {
    fullName,
    phone: phone2,
    email,
    source,
    campaignId: campId,
    alternatePhone: null,
    city: "Chennai",
    qualification: "B.Tech",
    courseId: null,
    adId: null,
    formId: null,
    assignedTo: adminId ?? null
  }, adminId);
  logger_default.info({ leadId: result.lead.id, tenantId }, "DEV: test lead created");
  res.json({ ok: true, lead: result.lead, duplicate: result.duplicate });
});
router14.post("/trigger-event", async (req, res) => {
  const { db, tenantId } = await getDb(req);
  const { leadId, event, context = {} } = req.body;
  if (!leadId || !event) {
    res.status(400).json({ ok: false, message: "leadId and event required" });
    return;
  }
  const lead = await db.query("SELECT id, full_name FROM leads WHERE id = $1", [leadId]);
  if (!lead.rows[0]) {
    res.status(404).json({ ok: false, message: "Lead not found" });
    return;
  }
  await automationService.processEvent(db, tenantId, event, leadId, context);
  logger_default.info({ leadId, event, tenantId }, "DEV: automation event triggered");
  res.json({ ok: true, message: `Event '${event}' triggered for lead ${lead.rows[0].full_name}` });
});
router14.post("/send-channel", async (req, res) => {
  const { db, tenantId } = await getDb(req);
  const { leadId, channel, templateId, body } = req.body;
  if (!leadId || !channel) {
    res.status(400).json({ ok: false, message: "leadId and channel required" });
    return;
  }
  let msgBody = body;
  if (!msgBody && templateId) {
    const tmpl = await db.query("SELECT body FROM message_templates WHERE id = $1", [templateId]);
    msgBody = tmpl.rows[0]?.body;
  }
  if (!msgBody) {
    res.status(400).json({ ok: false, message: "body or templateId required" });
    return;
  }
  const result = await communicationService.send(db, tenantId, {
    leadId,
    channel,
    templateId,
    body: msgBody
  });
  res.json({ ok: true, logId: result.logId, channel, message: `Queued ${channel} message` });
});
router14.post("/simulate-whatsapp-reply", async (req, res) => {
  const { db, tenantId } = await getDb(req);
  const { leadId, replyText = "YES I am interested" } = req.body;
  if (!leadId) {
    res.status(400).json({ ok: false, message: "leadId required" });
    return;
  }
  const lead = await db.query("SELECT phone, full_name FROM leads WHERE id = $1", [leadId]);
  if (!lead.rows[0]) {
    res.status(404).json({ ok: false, message: "Lead not found" });
    return;
  }
  const log = await db.query(
    `INSERT INTO communication_logs (lead_id, channel, direction, status, body, sent_at, created_at)
     VALUES ($1, 'whatsapp', 'inbound', 'delivered', $2, now(), now()) RETURNING id`,
    [leadId, replyText]
  );
  await automationService.processEvent(db, tenantId, "lead_stage_changed", leadId, {
    toStage: "interested",
    fromStage: "contacted",
    replyText
  });
  await db.query(
    "UPDATE leads SET stage = 'interested', updated_at = now() WHERE id = $1",
    [leadId]
  );
  await db.query(
    "INSERT INTO lead_stage_history (lead_id, from_stage, to_stage, changed_by, note) VALUES ($1,'contacted','interested',NULL,'Auto: WhatsApp reply received')",
    [leadId]
  );
  logger_default.info({ leadId, replyText, tenantId }, "DEV: WhatsApp reply simulated");
  res.json({ ok: true, logId: log.rows[0].id, leadStageUpdated: "interested", replyText });
});
router14.post("/convert-lead", async (req, res) => {
  const { db, tenantId } = await getDb(req);
  const { leadId, finalStage = "admitted", changedBy } = req.body;
  if (!leadId) {
    res.status(400).json({ ok: false, message: "leadId required" });
    return;
  }
  const admin = changedBy ?? (await db.query("SELECT id FROM users WHERE role='admin' LIMIT 1")).rows[0]?.id;
  const stagesPath = ["contacted", "qualified", "demo", "interested", "payment", finalStage];
  const results = [];
  for (const stage of stagesPath) {
    await db.query(
      "UPDATE leads SET stage = $1, updated_at = now() WHERE id = $2",
      [stage, leadId]
    );
    await db.query(
      "INSERT INTO lead_stage_history (lead_id, to_stage, changed_by, note) VALUES ($1,$2,$3,'E2E test conversion')",
      [leadId, stage, admin]
    );
    await automationService.processEvent(db, tenantId, "lead_stage_changed", leadId, {
      toStage: stage,
      fromStage: results[results.length - 1] ?? "new"
    });
    results.push(stage);
  }
  if (finalStage === "admitted") {
    await db.query("UPDATE leads SET admitted_at = now() WHERE id = $1", [leadId]);
  }
  res.json({ ok: true, leadId, stagesTraversed: results, finalStage });
});
router14.get("/lead-timeline/:leadId", async (req, res) => {
  const { db } = await getDb(req);
  const { leadId } = req.params;
  const [lead, stages, comms, tasks2, automationLogs] = await Promise.all([
    db.query(`SELECT l.*, u.full_name AS assigned_to_name FROM leads l LEFT JOIN users u ON l.assigned_to=u.id WHERE l.id=$1`, [leadId]),
    db.query("SELECT * FROM lead_stage_history WHERE lead_id=$1 ORDER BY changed_at ASC", [leadId]),
    db.query("SELECT * FROM communication_logs WHERE lead_id=$1 ORDER BY created_at ASC", [leadId]),
    db.query("SELECT t.*, u.full_name AS assigned_to_name FROM tasks t LEFT JOIN users u ON t.assigned_to=u.id WHERE t.lead_id=$1 ORDER BY t.created_at ASC", [leadId]),
    db.query(
      `SELECT ael.*, ar.name AS rule_name FROM automation_execution_log ael
       JOIN automation_rules ar ON ael.rule_id=ar.id
       WHERE ael.lead_id=$1 ORDER BY ael.triggered_at ASC`,
      [leadId]
    )
  ]);
  if (!lead.rows[0]) {
    res.status(404).json({ ok: false, message: "Lead not found" });
    return;
  }
  res.json({
    ok: true,
    lead: lead.rows[0],
    timeline: {
      stageHistory: stages.rows,
      communications: comms.rows,
      tasks: tasks2.rows,
      automationRuns: automationLogs.rows
    },
    summary: {
      totalStageChanges: stages.rowCount,
      totalMessages: comms.rowCount,
      totalTasks: tasks2.rowCount,
      automationsFired: automationLogs.rowCount,
      channelsUsed: [...new Set(comms.rows.map((c) => c.channel))]
    }
  });
});
router14.post("/whatsapp-send", async (req, res) => {
  const { to, templateName = "hello_world", languageCode = "en_US" } = req.body;
  if (!to) {
    res.status(400).json({ ok: false, message: "to required" });
    return;
  }
  if (!env.META_ACCESS_TOKEN || !env.META_PHONE_NUMBER_ID) {
    res.status(503).json({ ok: false, message: "META_ACCESS_TOKEN or META_PHONE_NUMBER_ID not configured" });
    return;
  }
  const url = `https://graph.facebook.com/${env.META_API_VERSION}/${env.META_PHONE_NUMBER_ID}/messages`;
  const metaRes = await axios13.post(url, {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: { name: templateName, language: { code: languageCode } }
  }, {
    headers: { Authorization: `Bearer ${env.META_ACCESS_TOKEN}`, "Content-Type": "application/json" },
    validateStatus: () => true
  });
  res.status(metaRes.status).json({ ok: metaRes.status >= 200 && metaRes.status < 300, meta: metaRes.data });
});
var devTools_default = router14;

// server/multitenant/routes/metaConsole.ts
init_env();
import { Router as Router15 } from "express";
import axios14 from "axios";
init_logger();
var router15 = Router15();
function mask2(value) {
  if (!value) return void 0;
  if (value.length <= 4) return "****";
  return `${"*".repeat(Math.min(value.length - 4, 8))}${value.slice(-4)}`;
}
function ok(data) {
  return { ok: true, data };
}
router15.get("/status", (_req, res) => {
  const hasAccessToken = !!env.META_ACCESS_TOKEN;
  const hasPhoneNumberId = !!env.META_PHONE_NUMBER_ID;
  const hasAppSecret = !!env.META_APP_SECRET;
  const hasVerifyToken = !!env.META_VERIFY_TOKEN;
  const configured = [hasAccessToken, hasPhoneNumberId, hasAppSecret, hasVerifyToken].filter(Boolean).length;
  const overallStatus = configured === 4 ? "ready" : configured > 0 ? "partial" : "not_configured";
  res.json(ok({
    apiVersion: env.META_API_VERSION,
    environment: env.NODE_ENV,
    webhookEndpoint: "/api/webhooks/meta",
    overallStatus,
    // Binary presence flags (safe to expose)
    hasAccessToken,
    hasPhoneNumberId,
    hasAppSecret,
    hasVerifyToken,
    // Masked values — last 4 chars only
    maskedAccessToken: mask2(env.META_ACCESS_TOKEN),
    maskedAppSecret: mask2(env.META_APP_SECRET),
    maskedPhoneNumberId: mask2(env.META_PHONE_NUMBER_ID),
    maskedVerifyToken: mask2(env.META_VERIFY_TOKEN)
  }));
});
router15.post("/webhook/verify-test", (req, res) => {
  const { mode, verifyToken: verifyToken2, challenge } = req.body;
  const modeMatch = mode === "subscribe";
  const tokenMatch = verifyToken2 === env.META_VERIFY_TOKEN;
  const passed = modeMatch && tokenMatch;
  let explanation;
  if (passed) {
    explanation = "Verification passed. Meta would echo back the challenge value with HTTP 200.";
  } else if (!modeMatch) {
    explanation = `Mode mismatch: expected "subscribe", received "${mode ?? "(empty)"}"`;
  } else {
    explanation = "Verify token does not match META_VERIFY_TOKEN in .env. Update the token in your Meta App webhook settings to match.";
  }
  res.json(ok({
    passed,
    httpStatus: passed ? 200 : 403,
    responseBody: passed ? challenge : null,
    explanation,
    checks: { modeMatch, tokenMatch }
  }));
});
router15.post("/messages/send", async (req, res) => {
  if (!env.META_ACCESS_TOKEN || !env.META_PHONE_NUMBER_ID) {
    res.status(503).json({
      ok: false,
      message: "META_ACCESS_TOKEN or META_PHONE_NUMBER_ID not configured in .env"
    });
    return;
  }
  const {
    to,
    type,
    body: textBody,
    templateName,
    languageCode
  } = req.body;
  if (!to || !type) {
    res.status(400).json({ ok: false, message: '"to" and "type" are required' });
    return;
  }
  let requestPayload;
  if (type === "text") {
    if (!textBody) {
      res.status(400).json({ ok: false, message: '"body" is required for text messages' });
      return;
    }
    requestPayload = {
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { preview_url: false, body: textBody }
    };
  } else {
    if (!templateName || !languageCode) {
      res.status(400).json({
        ok: false,
        message: '"templateName" and "languageCode" are required for template messages'
      });
      return;
    }
    requestPayload = {
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: { name: templateName, language: { code: languageCode } }
    };
  }
  const url = `https://graph.facebook.com/${env.META_API_VERSION}/${env.META_PHONE_NUMBER_ID}/messages`;
  let metaResponse;
  let success = false;
  let messageId;
  let errorMsg;
  try {
    const axiosRes = await axios14.post(url, requestPayload, {
      headers: {
        Authorization: `Bearer ${env.META_ACCESS_TOKEN}`,
        "Content-Type": "application/json"
      },
      validateStatus: () => true
      // always return — don't throw on 4xx/5xx
    });
    metaResponse = axiosRes.data;
    success = axiosRes.status >= 200 && axiosRes.status < 300;
    if (success) {
      const msgs = axiosRes.data?.messages;
      if (Array.isArray(msgs) && typeof msgs[0]?.id === "string") {
        messageId = msgs[0].id;
      }
    } else {
      const errObj = axiosRes.data?.error;
      errorMsg = errObj?.message ?? `HTTP ${axiosRes.status}`;
    }
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : "Network error";
    metaResponse = { error: errorMsg };
  }
  logger_default.info({ to, type, success, messageId }, "MetaConsole: message send attempt");
  metaConsoleStore.addSentMessage({
    to,
    type,
    preview: type === "text" ? textBody?.slice(0, 80) ?? "" : `template: ${templateName}`,
    success,
    requestPayload,
    metaResponse,
    error: errorMsg
  });
  res.json({
    ok: success,
    data: { success, messageId, metaResponse, requestPayload },
    ...errorMsg && { message: errorMsg }
  });
});
router15.get("/webhook/logs", (_req, res) => {
  res.json(ok(metaConsoleStore.getWebhookLogs()));
});
router15.delete("/webhook/logs", (_req, res) => {
  metaConsoleStore.clearWebhookLogs();
  res.json({ ok: true, message: "Webhook logs cleared" });
});
router15.post("/webhook/simulate", (req, res) => {
  const payload = req.body;
  let parsedEntries = [];
  const errors = [];
  try {
    parsedEntries = parseMetaWebhookPayload(payload);
  } catch (err) {
    errors.push(err instanceof Error ? err.message : "Unexpected parse error");
  }
  const firstMsg = parsedEntries.find((e) => e.eventType === "message_in");
  const firstStatus = parsedEntries.find((e) => e.eventType === "status_update");
  const primary = firstMsg ?? firstStatus ?? parsedEntries[0];
  const logEntry = metaConsoleStore.addWebhookLog({
    source: "simulated",
    eventType: primary?.eventType ?? "unknown",
    from: primary?.from ?? primary?.statusRecipient,
    messageType: primary?.messageType,
    preview: primary?.messageBody?.slice(0, 100),
    status: errors.length > 0 ? "error" : "parsed",
    rawPayload: payload,
    parsedEntries
  });
  res.json({
    ok: errors.length === 0,
    data: {
      source: "simulated",
      logId: logEntry.id,
      parsedEntries,
      ...errors.length > 0 && { errors }
    }
  });
});
router15.get("/messages/history", (_req, res) => {
  res.json(ok(metaConsoleStore.getSentHistory()));
});
var metaConsole_default = router15;

// server/multitenant/routes/payments.ts
import { Router as Router16 } from "express";
init_whatsappService();
init_integrationSettingsService();
init_contactGuard();
var router16 = Router16();
var guard12 = [tenantFromHeader, authAndTenantGuard];
router16.get("/stats", ...guard12, async (req, res) => {
  const rows = await req.db.query(`
    SELECT
      COALESCE(SUM(amount) FILTER (WHERE paid_at::date = CURRENT_DATE AND status='completed'), 0)           AS today,
      COALESCE(SUM(amount) FILTER (WHERE DATE_TRUNC('month', paid_at) = DATE_TRUNC('month', now()) AND status='completed'), 0) AS this_month,
      COALESCE(SUM(amount) FILTER (WHERE status='completed'), 0)                                            AS all_time,
      COUNT(*) FILTER (WHERE status='pending')                                                              AS pending_count,
      COALESCE(SUM(amount) FILTER (WHERE status='pending'), 0)                                              AS pending_amount
    FROM payments
  `);
  res.json({ ok: true, data: rows.rows[0] });
});
router16.get("/revenue-trend", ...guard12, async (req, res) => {
  const { days = "30" } = req.query;
  const d = Math.min(90, Math.max(7, parseInt(days)));
  const rows = await req.db.query(
    `SELECT
       paid_at::date AS date,
       SUM(amount) AS revenue,
       COUNT(*) AS count
     FROM payments
     WHERE status = 'completed'
       AND paid_at >= now() - ($1 || ' days')::interval
     GROUP BY paid_at::date
     ORDER BY date`,
    [d]
  );
  res.json({ ok: true, data: rows.rows });
});
router16.get("/", ...guard12, async (req, res) => {
  const { leadId, method, status, fromDate, toDate, page: page2 = "1", limit = "50" } = req.query;
  const pg2 = Math.max(1, parseInt(page2));
  const lm = Math.min(200, Math.max(1, parseInt(limit)));
  const offset = (pg2 - 1) * lm;
  const conds = ["1=1"];
  const params = [];
  let p = 1;
  if (leadId) {
    conds.push(`p.lead_id = $${p++}`);
    params.push(leadId);
  }
  if (method) {
    conds.push(`p.method = $${p++}`);
    params.push(method);
  }
  if (status) {
    conds.push(`p.status = $${p++}`);
    params.push(status);
  }
  if (fromDate) {
    conds.push(`p.paid_at >= $${p++}`);
    params.push(fromDate);
  }
  if (toDate) {
    conds.push(`p.paid_at <= $${p++}`);
    params.push(toDate);
  }
  const where2 = conds.join(" AND ");
  const [rows, count] = await Promise.all([
    req.db.query(
      `SELECT p.*, l.full_name AS lead_name, l.phone AS lead_phone,
              u.full_name AS recorded_by_name
       FROM payments p
       LEFT JOIN leads l ON l.id = p.lead_id
       LEFT JOIN users u ON u.id = p.recorded_by
       WHERE ${where2}
       ORDER BY p.paid_at DESC
       LIMIT $${p} OFFSET $${p + 1}`,
      [...params, lm, offset]
    ),
    req.db.query(`SELECT COUNT(*) FROM payments p WHERE ${where2}`, params)
  ]);
  res.json({ ok: true, data: rows.rows, meta: { total: parseInt(count.rows[0].count), page: pg2, limit: lm } });
});
router16.post("/", ...guard12, async (req, res) => {
  const user = req.user;
  const {
    lead_id,
    plan_id,
    amount,
    method = "cash",
    status = "completed",
    receipt_no,
    installment_no = 1,
    notes,
    paid_at
  } = req.body;
  if (!lead_id || !amount) {
    res.status(400).json({ ok: false, message: "lead_id and amount required" });
    return;
  }
  const row = await req.db.query(
    `INSERT INTO payments (lead_id, plan_id, amount, method, status, receipt_no, installment_no, notes, paid_at, recorded_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,COALESCE($9::timestamptz, now()),$10)
     RETURNING *`,
    [
      lead_id,
      plan_id ?? null,
      amount,
      method,
      status,
      receipt_no ?? null,
      installment_no,
      notes ?? null,
      paid_at ?? null,
      user.id
    ]
  );
  if (status === "completed") {
    automationService.processEvent(req.db, req.tenantId, "payment_received", lead_id, {
      amount,
      method
    }).catch(() => {
    });
  }
  res.status(201).json({ ok: true, data: row.rows[0] });
});
router16.patch("/:id", ...guard12, async (req, res) => {
  const { status, notes, receipt_no } = req.body;
  const autoReceipt = status === "completed" && !receipt_no ? `RCP-${Date.now()}` : receipt_no ?? null;
  const row = await req.db.query(
    `UPDATE payments
     SET status     = COALESCE($2, status),
         notes      = COALESCE($3, notes),
         receipt_no = COALESCE($4, receipt_no),
         paid_at    = CASE WHEN $2 = 'completed' AND paid_at IS NULL THEN now() ELSE paid_at END
     WHERE id = $1 RETURNING *`,
    [req.params.id, status ?? null, notes ?? null, autoReceipt]
  );
  if (!row.rows.length) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  const payment = row.rows[0];
  if (status === "completed") {
    automationService.processEvent(req.db, req.tenantId, "payment_received", payment.lead_id, {
      amount: payment.amount,
      method: payment.method
    }).catch(() => {
    });
  }
  if (status === "completed") {
    try {
      const leadRow = await req.db.query(
        `SELECT l.full_name, l.phone,
                COALESCE(SUM(p2.amount) FILTER (WHERE p2.status='completed'), 0) AS total_paid,
                pp.total_fee - pp.discount AS net_fee
         FROM leads l
         LEFT JOIN payments p2 ON p2.lead_id = l.id
         LEFT JOIN payment_plans pp ON pp.lead_id = l.id
         WHERE l.id = $1
         GROUP BY l.full_name, l.phone, pp.total_fee, pp.discount`,
        [payment.lead_id]
      );
      if (leadRow.rows[0]) {
        const { full_name, phone: phone2, total_paid, net_fee } = leadRow.rows[0];
        const balance = net_fee ? Math.max(0, parseFloat(net_fee) - parseFloat(total_paid)) : null;
        const msg = `\u2705 Payment Received \u2014 Receipt #${payment.receipt_no}
Name: ${full_name}
Amount Paid: \u20B9${parseFloat(payment.amount).toLocaleString("en-IN")}
Date: ${(/* @__PURE__ */ new Date()).toLocaleDateString("en-IN")}
` + (balance !== null ? `Balance Due: \u20B9${balance.toLocaleString("en-IN")}
` : "") + `Method: ${payment.method}
Thank you for your payment!`;
        const waConfig = await integrationSettingsService.getConfig(req.db, "meta_whatsapp");
        await assertContactable(req.db, { phone: phone2 }, false);
        await whatsappService.sendText(phone2, msg, waConfig ?? void 0);
      }
    } catch (_) {
    }
  }
  res.json({ ok: true, data: payment });
});
router16.delete("/:id", ...guard12, async (req, res) => {
  await req.db.query("DELETE FROM payments WHERE id = $1", [req.params.id]);
  res.json({ ok: true });
});
router16.get("/by-lead/:leadId", ...guard12, async (req, res) => {
  const { leadId } = req.params;
  const [plan, payments] = await Promise.all([
    req.db.query("SELECT * FROM payment_plans WHERE lead_id = $1 ORDER BY created_at DESC LIMIT 1", [leadId]),
    req.db.query(
      `SELECT p.*, u.full_name AS recorded_by_name
       FROM payments p LEFT JOIN users u ON u.id = p.recorded_by
       WHERE p.lead_id = $1 ORDER BY p.paid_at DESC`,
      [leadId]
    )
  ]);
  const totalPaid = payments.rows.reduce((s, r) => s + parseFloat(r.amount ?? 0), 0);
  res.json({ ok: true, data: { plan: plan.rows[0] ?? null, payments: payments.rows, totalPaid } });
});
router16.post("/plans", ...guard12, async (req, res) => {
  const {
    lead_id,
    total_fee,
    discount = 0,
    installments = 1,
    notes,
    first_due_date,
    installment_amounts
  } = req.body;
  if (!lead_id || !total_fee) {
    res.status(400).json({ ok: false, message: "lead_id and total_fee required" });
    return;
  }
  let plan;
  const existing = await req.db.query("SELECT id FROM payment_plans WHERE lead_id=$1 LIMIT 1", [lead_id]);
  if (existing.rows.length) {
    const upd = await req.db.query(
      `UPDATE payment_plans SET total_fee=$2, discount=$3, installments=$4, notes=COALESCE($5,notes), updated_at=now()
       WHERE lead_id=$1 RETURNING *`,
      [lead_id, total_fee, discount, installments, notes ?? null]
    );
    plan = upd.rows[0];
  } else {
    const ins = await req.db.query(
      `INSERT INTO payment_plans (lead_id, total_fee, discount, installments, notes)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [lead_id, total_fee, discount, installments, notes ?? null]
    );
    plan = ins.rows[0];
  }
  if (first_due_date && parseInt(String(installments)) > 0) {
    const n = parseInt(String(installments));
    const net = parseFloat(String(total_fee)) - parseFloat(String(discount));
    const customAmts = Array.isArray(installment_amounts) ? installment_amounts : [];
    const perInstallment = net / n;
    await req.db.query("DELETE FROM payment_installments WHERE plan_id = $1", [plan.id]);
    const values = [];
    const params = [];
    let p = 1;
    for (let i = 0; i < n; i++) {
      const dueDate = new Date(String(first_due_date));
      dueDate.setMonth(dueDate.getMonth() + i);
      const amt = customAmts[i] ?? perInstallment;
      values.push(`($${p++},$${p++},$${p++},$${p++},$${p++})`);
      params.push(plan.id, lead_id, i + 1, amt.toFixed(2), dueDate.toISOString().slice(0, 10));
    }
    if (values.length) {
      await req.db.query(
        `INSERT INTO payment_installments (plan_id, lead_id, installment_no, amount, due_date)
         VALUES ${values.join(",")}`,
        params
      );
    }
  }
  res.status(201).json({ ok: true, data: plan });
});
router16.get("/installments", ...guard12, async (req, res) => {
  const { leadId } = req.query;
  if (!leadId) {
    res.status(400).json({ ok: false, message: "leadId required" });
    return;
  }
  const rows = await req.db.query(
    `SELECT pi.*, p.receipt_no
     FROM payment_installments pi
     LEFT JOIN payments p ON p.id = pi.payment_id
     WHERE pi.lead_id = $1
     ORDER BY pi.installment_no`,
    [leadId]
  );
  res.json({ ok: true, data: rows.rows });
});
router16.get("/dues", ...guard12, async (req, res) => {
  const { days = "7" } = req.query;
  const d = Math.min(30, Math.max(1, parseInt(days)));
  const [overdue, upcoming] = await Promise.all([
    req.db.query(
      `SELECT pi.*, l.full_name AS lead_name, l.phone AS lead_phone,
              u.full_name AS counsellor_name
       FROM payment_installments pi
       JOIN leads l ON l.id = pi.lead_id
       LEFT JOIN users u ON u.id = l.assigned_to
       WHERE pi.status = 'pending' AND pi.due_date < CURRENT_DATE
       ORDER BY pi.due_date ASC LIMIT 100`
    ),
    req.db.query(
      `SELECT pi.*, l.full_name AS lead_name, l.phone AS lead_phone,
              u.full_name AS counsellor_name
       FROM payment_installments pi
       JOIN leads l ON l.id = pi.lead_id
       LEFT JOIN users u ON u.id = l.assigned_to
       WHERE pi.status = 'pending'
         AND pi.due_date BETWEEN CURRENT_DATE AND CURRENT_DATE + ($1 || ' days')::INTERVAL
       ORDER BY pi.due_date ASC LIMIT 100`,
      [d]
    )
  ]);
  const overdueAmt = overdue.rows.reduce((s, r) => s + parseFloat(r.amount), 0);
  const upcomingAmt = upcoming.rows.reduce((s, r) => s + parseFloat(r.amount), 0);
  res.json({
    ok: true,
    data: { overdue: overdue.rows, upcoming: upcoming.rows },
    meta: { overdueAmt, upcomingAmt, overdueCount: overdue.rowCount, upcomingCount: upcoming.rowCount }
  });
});
router16.post("/send-link", ...guard12, async (req, res) => {
  const user = req.user;
  const { lead_id, amount, description, expire_days = 3 } = req.body;
  if (!lead_id || !amount) {
    res.status(400).json({ ok: false, message: "lead_id and amount required" });
    return;
  }
  const razorpayConfig = await integrationSettingsService.getConfig(req.db, "razorpay");
  if (!razorpayService.isConfigured(razorpayConfig ?? void 0)) {
    res.status(400).json({ ok: false, message: "Razorpay not configured \u2014 add credentials in Settings > Integrations" });
    return;
  }
  const leadRow = await req.db.query(
    "SELECT full_name, phone, email FROM leads WHERE id=$1",
    [lead_id]
  );
  if (!leadRow.rows[0]) {
    res.status(404).json({ ok: false, message: "Lead not found" });
    return;
  }
  const lead = leadRow.rows[0];
  const receiptId = `RCP-${Date.now()}`;
  const expireBy = /* @__PURE__ */ new Date();
  expireBy.setDate(expireBy.getDate() + parseInt(String(expire_days)));
  const link = await razorpayService.createPaymentLink({
    amount: parseFloat(String(amount)),
    leadName: lead.full_name,
    leadPhone: lead.phone,
    leadEmail: lead.email ?? void 0,
    description: String(description || `Fee payment for ${lead.full_name}`),
    receiptId,
    expireBy
  }, razorpayConfig ?? void 0);
  const payRow = await req.db.query(
    `INSERT INTO payments (lead_id, amount, method, status, receipt_no, notes, recorded_by)
     VALUES ($1,$2,'online','pending',$3,$4,$5) RETURNING *`,
    [lead_id, amount, link.id, `Razorpay link sent: ${link.short_url}`, user.id]
  );
  const msg = `Hi ${lead.full_name}, please complete your fee payment of \u20B9${parseFloat(String(amount)).toLocaleString("en-IN")} using this secure link: ${link.short_url}
Valid until ${expireBy.toLocaleDateString("en-IN")}.`;
  try {
    const waConfig = await integrationSettingsService.getConfig(req.db, "meta_whatsapp");
    await assertContactable(req.db, { phone: lead.phone }, false);
    await whatsappService.sendText(lead.phone, msg, waConfig ?? void 0);
  } catch (err) {
  }
  res.status(201).json({ ok: true, data: { payment: payRow.rows[0], link } });
});
router16.patch("/installments/:id", ...guard12, async (req, res) => {
  const { status, paid_at, payment_id, notes } = req.body;
  const row = await req.db.query(
    `UPDATE payment_installments
     SET status     = COALESCE($2, status),
         paid_at    = COALESCE($3::timestamptz, CASE WHEN $2='paid' THEN now() ELSE paid_at END),
         payment_id = COALESCE($4::uuid, payment_id),
         notes      = COALESCE($5, notes),
         updated_at = now()
     WHERE id = $1 RETURNING *`,
    [req.params.id, status ?? null, paid_at ?? null, payment_id ?? null, notes ?? null]
  );
  if (!row.rows.length) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  const inst = row.rows[0];
  if (status === "paid") {
    try {
      const info = await req.db.query(
        `SELECT l.full_name, l.phone,
                pi2.installment_no AS inst_no,
                (SELECT COUNT(*) FROM payment_installments WHERE plan_id = pi2.plan_id) AS total_insts,
                (SELECT COUNT(*) FROM payment_installments WHERE plan_id = pi2.plan_id AND status='pending') AS remaining,
                pp.total_fee - pp.discount AS net_fee,
                COALESCE(SUM(pi3.amount) FILTER (WHERE pi3.status='paid'), 0) AS total_paid
         FROM payment_installments pi2
         JOIN leads l ON l.id = pi2.lead_id
         LEFT JOIN payment_plans pp ON pp.id = pi2.plan_id
         LEFT JOIN payment_installments pi3 ON pi3.plan_id = pi2.plan_id
         WHERE pi2.id = $1
         GROUP BY l.full_name, l.phone, pi2.installment_no, pi2.plan_id, pp.total_fee, pp.discount`,
        [req.params.id]
      );
      if (info.rows[0]) {
        const { full_name, phone: phone2, inst_no, total_insts, remaining, net_fee, total_paid } = info.rows[0];
        const balance = net_fee ? Math.max(0, parseFloat(net_fee) - parseFloat(total_paid)).toLocaleString("en-IN") : null;
        const autoReceiptNo = `INST-${Date.now()}`;
        const msg = `\u2705 Installment ${inst_no}/${total_insts} Received
Name: ${full_name}
Amount: \u20B9${parseFloat(inst.amount).toLocaleString("en-IN")}
Date: ${(/* @__PURE__ */ new Date()).toLocaleDateString("en-IN")}
Receipt: ${autoReceiptNo}
` + (balance !== null && parseInt(String(remaining)) > 0 ? `Balance: \u20B9${balance} (${remaining} installment${parseInt(String(remaining)) > 1 ? "s" : ""} remaining)
` : `All installments complete! \u{1F389}
`) + `Thank you for your payment!`;
        const waConfig = await integrationSettingsService.getConfig(req.db, "meta_whatsapp");
        await assertContactable(req.db, { phone: phone2 }, false);
        await whatsappService.sendText(phone2, msg, waConfig ?? void 0);
      }
    } catch (_) {
    }
  }
  res.json({ ok: true, data: inst });
});
var payments_default = router16;

// server/multitenant/routes/companies.ts
import { Router as Router17 } from "express";

// server/multitenant/services/dealService.ts
init_socketEmitter();
var DEAL_SELECT = `
  SELECT d.*, c.name AS company_name, l.full_name AS lead_name, l.phone AS lead_phone,
         co.name AS course_name, u.full_name AS assigned_to_name
  FROM deals d
  LEFT JOIN companies c ON c.id = d.company_id
  LEFT JOIN leads l ON l.id = d.lead_id
  LEFT JOIN courses co ON co.id = d.course_id
  LEFT JOIN users u ON u.id = d.assigned_to
`;
var dealService = {
  async list(db, tenantId, query) {
    const conditions = ["1=1"];
    const params = [];
    let p = 1;
    if (query.stage) {
      conditions.push(`d.stage = $${p++}`);
      params.push(query.stage);
    }
    if (query.companyId) {
      conditions.push(`d.company_id = $${p++}`);
      params.push(query.companyId);
    }
    if (query.leadId) {
      conditions.push(`d.lead_id = $${p++}`);
      params.push(query.leadId);
    }
    if (query.assignedTo) {
      conditions.push(`d.assigned_to = $${p++}`);
      params.push(query.assignedTo);
    }
    if (query.search) {
      conditions.push(`(d.name ILIKE $${p} OR c.name ILIKE $${p} OR l.full_name ILIKE $${p})`);
      params.push(`%${query.search}%`);
      p++;
    }
    const where2 = conditions.join(" AND ");
    const page2 = Math.max(1, query.page ?? 1);
    const limit = Math.min(200, Math.max(1, query.limit ?? 50));
    const offset = (page2 - 1) * limit;
    const [rows, count] = await Promise.all([
      db.query(
        `${DEAL_SELECT} WHERE ${where2} ORDER BY d.updated_at DESC LIMIT $${p} OFFSET $${p + 1}`,
        [...params, limit, offset]
      ),
      db.query(
        `SELECT COUNT(*) FROM deals d LEFT JOIN companies c ON c.id = d.company_id LEFT JOIN leads l ON l.id = d.lead_id WHERE ${where2}`,
        params
      )
    ]);
    return { data: rows.rows, meta: { total: parseInt(count.rows[0].count), page: page2, limit } };
  },
  async get(db, tenantId, id) {
    const row = await db.query(`${DEAL_SELECT} WHERE d.id = $1`, [id]);
    return row.rows[0] ?? null;
  },
  async listByLead(db, tenantId, leadId) {
    const row = await db.query(`${DEAL_SELECT} WHERE d.lead_id = $1 ORDER BY d.created_at DESC`, [leadId]);
    return row.rows;
  },
  async listByCompany(db, tenantId, companyId) {
    const row = await db.query(`${DEAL_SELECT} WHERE d.company_id = $1 ORDER BY d.created_at DESC`, [companyId]);
    return row.rows;
  },
  async create(db, tenantId, input, userId) {
    if (!input.company_id && !input.lead_id) {
      throw new Error("A deal must belong to a company or a lead");
    }
    if (!input.name) {
      throw new Error("name required");
    }
    const row = await db.query(
      `INSERT INTO deals (company_id, lead_id, name, course_id, total_value, trainees_count, stage, probability, expected_close_date, notes, assigned_to)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [
        input.company_id ?? null,
        input.lead_id ?? null,
        input.name,
        input.course_id ?? null,
        input.total_value ?? 0,
        input.trainees_count ?? 0,
        input.stage ?? "prospect",
        input.probability ?? 0,
        input.expected_close_date ?? null,
        input.notes ?? null,
        userId
      ]
    );
    const deal = row.rows[0];
    emitToTenant(tenantId, "deal:created", {
      dealId: deal.id,
      companyId: deal.company_id,
      leadId: deal.lead_id,
      stage: deal.stage
    });
    if (deal.lead_id) {
      await automationService.processEvent(db, tenantId, "deal_created", deal.lead_id, {
        dealId: deal.id,
        dealStage: deal.stage,
        dealValue: deal.total_value
      });
    }
    return deal;
  },
  async update(db, tenantId, id, patch) {
    const before = await db.query("SELECT * FROM deals WHERE id = $1", [id]);
    if (!before.rows.length) return null;
    const prevStage = before.rows[0].stage;
    const f = patch;
    const row = await db.query(
      `UPDATE deals SET
         name=COALESCE($2,name), stage=COALESCE($3,stage), total_value=COALESCE($4,total_value),
         trainees_count=COALESCE($5,trainees_count), probability=COALESCE($6,probability),
         notes=COALESCE($7,notes), lost_reason=COALESCE($8,lost_reason),
         expected_close_date=COALESCE($9,expected_close_date), assigned_to=COALESCE($10,assigned_to),
         won_at = CASE WHEN $3='won' THEN now() ELSE won_at END,
         updated_at=now()
       WHERE id=$1 RETURNING *`,
      [
        id,
        f.name ?? null,
        f.stage ?? null,
        f.total_value ?? null,
        f.trainees_count ?? null,
        f.probability ?? null,
        f.notes ?? null,
        f.lost_reason ?? null,
        f.expected_close_date ?? null,
        f.assigned_to ?? null
      ]
    );
    const deal = row.rows[0];
    if (!deal) return null;
    if (deal.stage !== prevStage) {
      emitToTenant(tenantId, "deal:stage_changed", {
        dealId: deal.id,
        from: prevStage,
        to: deal.stage,
        companyId: deal.company_id,
        leadId: deal.lead_id
      });
      if (deal.lead_id) {
        await automationService.processEvent(db, tenantId, "deal_stage_changed", deal.lead_id, {
          dealId: deal.id,
          fromStage: prevStage,
          toStage: deal.stage,
          dealValue: deal.total_value
        });
        if (deal.stage === "won") {
          await automationService.processEvent(db, tenantId, "deal_won", deal.lead_id, {
            dealId: deal.id,
            dealValue: deal.total_value
          });
        } else if (deal.stage === "lost") {
          await automationService.processEvent(db, tenantId, "deal_lost", deal.lead_id, {
            dealId: deal.id,
            lostReason: deal.lost_reason
          });
        }
      }
    } else {
      emitToTenant(tenantId, "deal:updated", { dealId: deal.id, companyId: deal.company_id, leadId: deal.lead_id });
    }
    return deal;
  },
  async remove(db, tenantId, id) {
    const row = await db.query("DELETE FROM deals WHERE id = $1 RETURNING id", [id]);
    if (!row.rows.length) return false;
    emitToTenant(tenantId, "deal:deleted", { dealId: id });
    return true;
  },
  async stats(db, tenantId, filters) {
    const conditions = ["1=1"];
    const params = [];
    let p = 1;
    if (filters?.companyId) {
      conditions.push(`company_id = $${p++}`);
      params.push(filters.companyId);
    }
    if (filters?.leadId) {
      conditions.push(`lead_id = $${p++}`);
      params.push(filters.leadId);
    }
    if (filters?.hasCompany) {
      conditions.push(`company_id IS NOT NULL`);
    }
    const where2 = conditions.join(" AND ");
    const rows = await db.query(
      `SELECT
         COUNT(*) FILTER (WHERE stage NOT IN ('won','lost')) AS active_deals,
         COUNT(*) FILTER (WHERE stage = 'won') AS won_deals,
         COALESCE(SUM(total_value) FILTER (WHERE stage = 'won'), 0) AS won_value,
         COALESCE(SUM(total_value) FILTER (WHERE stage NOT IN ('won','lost')), 0) AS pipeline_value
       FROM deals WHERE ${where2}`,
      params
    );
    return rows.rows[0];
  }
};

// server/multitenant/routes/companies.ts
var router17 = Router17();
var guard13 = [tenantFromHeader, authAndTenantGuard];
router17.get("/stats", ...guard13, async (req, res) => {
  const [companies, deals] = await Promise.all([
    req.db.query(`SELECT COUNT(*) AS total_companies FROM companies`),
    dealService.stats(req.db, req.tenantId, { hasCompany: true })
  ]);
  res.json({ ok: true, data: { ...companies.rows[0], ...deals } });
});
router17.get("/", ...guard13, async (req, res) => {
  const { search, page: page2 = "1", limit = "50" } = req.query;
  const pg2 = Math.max(1, parseInt(page2));
  const lm = Math.min(200, Math.max(1, parseInt(limit)));
  const off = (pg2 - 1) * lm;
  const conds = ["1=1"];
  const params = [];
  let p = 1;
  if (search) {
    conds.push(`(c.name ILIKE $${p} OR c.contact_person ILIKE $${p} OR c.phone ILIKE $${p})`);
    params.push(`%${search}%`);
    p++;
  }
  const where2 = conds.join(" AND ");
  const [rows, count] = await Promise.all([
    req.db.query(
      `SELECT c.*,
              u.full_name AS assigned_to_name,
              (SELECT COUNT(*) FROM deals d WHERE d.company_id = c.id AND d.stage NOT IN ('won','lost')) AS active_deals,
              (SELECT COALESCE(SUM(total_value),0) FROM deals d WHERE d.company_id = c.id AND d.stage = 'won') AS won_value
       FROM companies c
       LEFT JOIN users u ON u.id = c.assigned_to
       WHERE ${where2}
       ORDER BY c.updated_at DESC
       LIMIT $${p} OFFSET $${p + 1}`,
      [...params, lm, off]
    ),
    req.db.query(`SELECT COUNT(*) FROM companies c WHERE ${where2}`, params)
  ]);
  res.json({ ok: true, data: rows.rows, meta: { total: parseInt(count.rows[0].count), page: pg2, limit: lm } });
});
router17.post("/", ...guard13, async (req, res) => {
  const user = req.user;
  const { name, industry, contact_person, phone: phone2, email, city, website, gst_number, notes, assigned_to } = req.body;
  if (!name) {
    res.status(400).json({ ok: false, message: "name required" });
    return;
  }
  const row = await req.db.query(
    `INSERT INTO companies (name,industry,contact_person,phone,email,city,website,gst_number,notes,assigned_to,created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [name, industry ?? null, contact_person ?? null, phone2 ?? null, email ?? null, city ?? null, website ?? null, gst_number ?? null, notes ?? null, assigned_to ?? null, user.id]
  );
  res.status(201).json({ ok: true, data: row.rows[0] });
});
router17.get("/:id", ...guard13, async (req, res) => {
  const [company, contacts, deals] = await Promise.all([
    req.db.query(
      `SELECT c.*, u.full_name AS assigned_to_name FROM companies c LEFT JOIN users u ON u.id=c.assigned_to WHERE c.id=$1`,
      [req.params.id]
    ),
    req.db.query(
      `SELECT cc.*, l.full_name AS lead_name, l.phone AS lead_phone FROM company_contacts cc LEFT JOIN leads l ON l.id=cc.lead_id WHERE cc.company_id=$1 ORDER BY cc.is_primary DESC`,
      [req.params.id]
    ),
    dealService.listByCompany(req.db, req.tenantId, req.params.id)
  ]);
  if (!company.rows.length) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  res.json({ ok: true, data: { ...company.rows[0], contacts: contacts.rows, deals } });
});
router17.patch("/:id", ...guard13, async (req, res) => {
  const f = req.body;
  const row = await req.db.query(
    `UPDATE companies SET
       name=COALESCE($2,name), industry=COALESCE($3,industry), contact_person=COALESCE($4,contact_person),
       phone=COALESCE($5,phone), email=COALESCE($6,email), city=COALESCE($7,city),
       website=COALESCE($8,website), gst_number=COALESCE($9,gst_number),
       notes=COALESCE($10,notes), assigned_to=COALESCE($11,assigned_to), updated_at=now()
     WHERE id=$1 RETURNING *`,
    [req.params.id, f.name ?? null, f.industry ?? null, f.contact_person ?? null, f.phone ?? null, f.email ?? null, f.city ?? null, f.website ?? null, f.gst_number ?? null, f.notes ?? null, f.assigned_to ?? null]
  );
  if (!row.rows.length) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  res.json({ ok: true, data: row.rows[0] });
});
router17.post("/:id/contacts", ...guard13, async (req, res) => {
  const { lead_id, role, is_primary = false } = req.body;
  const row = await req.db.query(
    `INSERT INTO company_contacts (company_id,lead_id,role,is_primary) VALUES ($1,$2,$3,$4) RETURNING *`,
    [req.params.id, lead_id ?? null, role ?? null, is_primary]
  );
  res.status(201).json({ ok: true, data: row.rows[0] });
});
router17.delete("/:id/contacts/:contactId", ...guard13, async (req, res) => {
  await req.db.query("DELETE FROM company_contacts WHERE id=$1 AND company_id=$2", [req.params.contactId, req.params.id]);
  res.json({ ok: true });
});
router17.post("/:id/deals", ...guard13, async (req, res) => {
  const user = req.user;
  const { name, course_id, total_value, trainees_count, stage, probability, expected_close_date, notes } = req.body;
  try {
    const deal = await dealService.create(
      req.db,
      req.tenantId,
      {
        company_id: req.params.id,
        name,
        course_id,
        total_value,
        trainees_count,
        stage,
        probability,
        expected_close_date,
        notes
      },
      user.id
    );
    res.status(201).json({ ok: true, data: deal });
  } catch (err) {
    res.status(400).json({ ok: false, message: err.message ?? "Failed to create deal" });
  }
});
router17.patch("/deals/:dealId", ...guard13, async (req, res) => {
  const deal = await dealService.update(req.db, req.tenantId, req.params.dealId, req.body);
  if (!deal) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  res.json({ ok: true, data: deal });
});
var companies_default = router17;

// server/multitenant/routes/deals.ts
import { Router as Router18 } from "express";
var router18 = Router18();
var guard14 = [tenantFromHeader, authAndTenantGuard];
var deleteGuard = [...guard14, requireRole("admin", "manager")];
router18.get("/stats", ...guard14, async (req, res) => {
  const stats = await dealService.stats(req.db, req.tenantId);
  res.json({ ok: true, data: stats });
});
router18.get("/by-lead/:leadId", ...guard14, async (req, res) => {
  const deals = await dealService.listByLead(req.db, req.tenantId, req.params.leadId);
  res.json({ ok: true, data: deals });
});
router18.get("/", ...guard14, async (req, res) => {
  const { stage, companyId, leadId, assignedTo, search, page: page2, limit } = req.query;
  const result = await dealService.list(req.db, req.tenantId, {
    stage,
    companyId,
    leadId,
    assignedTo,
    search,
    page: page2 ? parseInt(page2) : void 0,
    limit: limit ? parseInt(limit) : void 0
  });
  res.json({ ok: true, data: result.data, meta: result.meta });
});
router18.post("/", ...guard14, async (req, res) => {
  const user = req.user;
  try {
    const deal = await dealService.create(req.db, req.tenantId, req.body, user.id);
    res.status(201).json({ ok: true, data: deal });
  } catch (err) {
    res.status(400).json({ ok: false, message: err.message ?? "Failed to create deal" });
  }
});
router18.get("/:id", ...guard14, async (req, res) => {
  const deal = await dealService.get(req.db, req.tenantId, req.params.id);
  if (!deal) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  res.json({ ok: true, data: deal });
});
router18.patch("/:id", ...guard14, async (req, res) => {
  const deal = await dealService.update(req.db, req.tenantId, req.params.id, req.body);
  if (!deal) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  res.json({ ok: true, data: deal });
});
router18.delete("/:id", ...deleteGuard, async (req, res) => {
  const removed = await dealService.remove(req.db, req.tenantId, req.params.id);
  if (!removed) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  res.json({ ok: true });
});
var deals_default = router18;

// server/multitenant/routes/batches.ts
import { Router as Router19 } from "express";
init_whatsappService();
init_integrationSettingsService();
init_logger();
init_contactGuard();
var router19 = Router19();
var guard15 = [tenantFromHeader, authAndTenantGuard];
router19.get("/", ...guard15, async (req, res) => {
  const { courseId, isActive, page: page2 = "1", limit = "50" } = req.query;
  const pg2 = Math.max(1, parseInt(page2));
  const lm = Math.min(200, parseInt(limit));
  const off = (pg2 - 1) * lm;
  const conds = ["1=1"];
  const params = [];
  let p = 1;
  if (courseId) {
    conds.push(`b.course_id = $${p++}`);
    params.push(courseId);
  }
  if (isActive !== void 0) {
    conds.push(`b.is_active = $${p++}`);
    params.push(isActive === "true");
  }
  const where2 = conds.join(" AND ");
  const [rows, count] = await Promise.all([
    req.db.query(
      `SELECT b.*, c.name AS course_name,
              (SELECT COUNT(*) FROM enrollments e WHERE e.batch_id = b.id) AS enrolled_count,
              b.capacity - (SELECT COUNT(*) FROM enrollments e WHERE e.batch_id = b.id) AS seats_left
       FROM batches b
       LEFT JOIN courses c ON c.id = b.course_id
       WHERE ${where2}
       ORDER BY b.start_date DESC NULLS LAST, b.created_at DESC
       LIMIT $${p} OFFSET $${p + 1}`,
      [...params, lm, off]
    ),
    req.db.query(`SELECT COUNT(*) FROM batches b WHERE ${where2}`, params)
  ]);
  res.json({ ok: true, data: rows.rows, meta: { total: parseInt(count.rows[0].count), page: pg2, limit: lm } });
});
router19.post("/", ...guard15, async (req, res) => {
  const { course_id, name, batch_type = "regular", mode = "offline", timing, start_date, end_date, capacity = 30, notes } = req.body;
  if (!course_id || !name) {
    res.status(400).json({ ok: false, message: "course_id and name required" });
    return;
  }
  const row = await req.db.query(
    `INSERT INTO batches (course_id,name,batch_type,mode,timing,start_date,end_date,capacity,notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [course_id, name, batch_type, mode, timing ?? null, start_date ?? null, end_date ?? null, capacity, notes ?? null]
  );
  res.status(201).json({ ok: true, data: row.rows[0] });
});
router19.patch("/:id", ...guard15, async (req, res) => {
  const f = req.body;
  const row = await req.db.query(
    `UPDATE batches SET
       name=COALESCE($2,name), batch_type=COALESCE($3,batch_type), mode=COALESCE($4,mode),
       timing=COALESCE($5,timing), start_date=COALESCE($6,start_date), end_date=COALESCE($7,end_date),
       capacity=COALESCE($8,capacity), is_active=COALESCE($9,is_active), notes=COALESCE($10,notes),
       updated_at=now()
     WHERE id=$1 RETURNING *`,
    [req.params.id, f.name ?? null, f.batch_type ?? null, f.mode ?? null, f.timing ?? null, f.start_date ?? null, f.end_date ?? null, f.capacity ?? null, f.is_active ?? null, f.notes ?? null]
  );
  if (!row.rows.length) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  res.json({ ok: true, data: row.rows[0] });
});
router19.get("/:id/enrollments", ...guard15, async (req, res) => {
  const rows = await req.db.query(
    `SELECT e.*, l.full_name AS student_name, l.phone AS student_phone, l.email AS student_email,
            l.lead_no, l.lead_score
     FROM enrollments e
     JOIN leads l ON l.id = e.lead_id
     WHERE e.batch_id = $1
     ORDER BY e.enrolled_at DESC`,
    [req.params.id]
  );
  const batch = await req.db.query(
    `SELECT b.*, c.name AS course_name FROM batches b LEFT JOIN courses c ON c.id=b.course_id WHERE b.id=$1`,
    [req.params.id]
  );
  res.json({ ok: true, data: { batch: batch.rows[0], enrollments: rows.rows } });
});
router19.post("/:id/enroll", ...guard15, async (req, res) => {
  const { lead_id, fee_amount = 0, notes, waitlist = false } = req.body;
  if (!lead_id) {
    res.status(400).json({ ok: false, message: "lead_id required" });
    return;
  }
  const capacityCheck = await req.db.query(
    `SELECT b.capacity, (SELECT COUNT(*) FROM enrollments e WHERE e.batch_id=b.id) AS enrolled
     FROM batches b WHERE b.id=$1`,
    [req.params.id]
  );
  const batch = capacityCheck.rows[0];
  if (!batch) {
    res.status(404).json({ ok: false, message: "Batch not found" });
    return;
  }
  if (parseInt(batch.enrolled) >= parseInt(batch.capacity)) {
    if (waitlist) {
      const posRow = await req.db.query(
        "SELECT COALESCE(MAX(position),0)+1 AS next_pos FROM batch_waitlist WHERE batch_id=$1",
        [req.params.id]
      );
      const row2 = await req.db.query(
        `INSERT INTO batch_waitlist (batch_id, lead_id, position, notes)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (batch_id, lead_id) DO UPDATE SET notes=EXCLUDED.notes RETURNING *`,
        [req.params.id, lead_id, posRow.rows[0].next_pos, notes ?? null]
      );
      res.status(201).json({ ok: true, waitlisted: true, data: row2.rows[0] });
      return;
    }
    res.status(400).json({ ok: false, message: "Batch is full", canWaitlist: true });
    return;
  }
  const row = await req.db.query(
    `INSERT INTO enrollments (lead_id, batch_id, fee_amount, notes)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (lead_id, batch_id) DO UPDATE SET notes=EXCLUDED.notes RETURNING *`,
    [lead_id, req.params.id, fee_amount, notes ?? null]
  );
  await req.db.query("DELETE FROM batch_waitlist WHERE batch_id=$1 AND lead_id=$2", [req.params.id, lead_id]);
  automationService.processEvent(req.db, req.tenantId, "batch_assigned", lead_id, {
    batchId: req.params.id
  }).catch(() => {
  });
  automationService.processEvent(req.db, req.tenantId, "enrollment_completed", lead_id, {
    batchId: req.params.id
  }).catch(() => {
  });
  res.status(201).json({ ok: true, data: row.rows[0] });
});
router19.get("/:id/waitlist", ...guard15, async (req, res) => {
  const rows = await req.db.query(
    `SELECT w.*, l.full_name AS lead_name, l.phone AS lead_phone, l.stage
     FROM batch_waitlist w
     JOIN leads l ON l.id = w.lead_id
     WHERE w.batch_id = $1
     ORDER BY w.position ASC`,
    [req.params.id]
  );
  res.json({ ok: true, data: rows.rows });
});
router19.post("/enrollments/:id/transfer", ...guard15, async (req, res) => {
  const { new_batch_id } = req.body;
  if (!new_batch_id) {
    res.status(400).json({ ok: false, message: "new_batch_id required" });
    return;
  }
  const enrRow = await req.db.query("SELECT * FROM enrollments WHERE id=$1", [req.params.id]);
  if (!enrRow.rows[0]) {
    res.status(404).json({ ok: false, message: "Enrollment not found" });
    return;
  }
  const enr = enrRow.rows[0];
  const capRow = await req.db.query(
    `SELECT b.capacity, (SELECT COUNT(*) FROM enrollments e WHERE e.batch_id=b.id AND e.id != $2) AS enrolled
     FROM batches b WHERE b.id=$1`,
    [new_batch_id, req.params.id]
  );
  if (!capRow.rows[0]) {
    res.status(404).json({ ok: false, message: "Target batch not found" });
    return;
  }
  if (parseInt(capRow.rows[0].enrolled) >= parseInt(capRow.rows[0].capacity)) {
    res.status(400).json({ ok: false, message: "Target batch is full" });
    return;
  }
  const exists = await req.db.query(
    "SELECT id FROM enrollments WHERE lead_id=$1 AND batch_id=$2",
    [enr.lead_id, new_batch_id]
  );
  if (exists.rows.length) {
    res.status(400).json({ ok: false, message: "Student already enrolled in target batch" });
    return;
  }
  const row = await req.db.query(
    "UPDATE enrollments SET batch_id=$2, updated_at=now() WHERE id=$1 RETURNING *",
    [req.params.id, new_batch_id]
  );
  try {
    const nextWaiting = await req.db.query(
      `SELECT w.*, l.full_name, l.phone FROM batch_waitlist w
       JOIN leads l ON l.id = w.lead_id
       WHERE w.batch_id = $1 ORDER BY w.position ASC LIMIT 1`,
      [enr.batch_id]
    );
    if (nextWaiting.rows[0]) {
      const { full_name, phone: phone2 } = nextWaiting.rows[0];
      const waConfig = await integrationSettingsService.getConfig(req.db, "meta_whatsapp");
      await assertContactable(req.db, { phone: phone2 }, true);
      await whatsappService.sendText(
        phone2,
        `Good news, ${full_name}! A seat has opened up in your waitlisted batch. Please contact us to confirm your enrollment.`,
        waConfig ?? void 0
      );
      await req.db.query(
        "UPDATE batch_waitlist SET notified=TRUE WHERE id=$1",
        [nextWaiting.rows[0].id]
      );
    }
  } catch (_) {
  }
  res.json({ ok: true, data: row.rows[0] });
});
router19.patch("/enrollments/:enrollmentId", ...guard15, async (req, res) => {
  const f = req.body;
  const row = await req.db.query(
    `UPDATE enrollments SET
       fee_amount=COALESCE($2,fee_amount), fee_paid=COALESCE($3,fee_paid),
       certificate_issued=COALESCE($4,certificate_issued), completion_date=COALESCE($5,completion_date),
       notes=COALESCE($6,notes)
     WHERE id=$1 RETURNING *`,
    [req.params.enrollmentId, f.fee_amount ?? null, f.fee_paid ?? null, f.certificate_issued ?? null, f.completion_date ?? null, f.notes ?? null]
  );
  if (!row.rows.length) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  res.json({ ok: true, data: row.rows[0] });
});
router19.get("/:id/timetable", ...guard15, async (req, res) => {
  const rows = await req.db.query(
    `SELECT bs.*, u.full_name AS trainer_name
     FROM batch_sessions bs
     LEFT JOIN users u ON u.id = bs.trainer_id
     WHERE bs.batch_id = $1
     ORDER BY bs.day_of_week, bs.start_time`,
    [req.params.id]
  );
  res.json({ ok: true, data: rows.rows });
});
router19.post("/:id/timetable", ...guard15, async (req, res) => {
  const { day_of_week, start_time, end_time, topic, trainer_id, location, notes } = req.body;
  if (day_of_week === void 0 || !start_time || !end_time) {
    res.status(400).json({ ok: false, message: "day_of_week, start_time, end_time required" });
    return;
  }
  const row = await req.db.query(
    `INSERT INTO batch_sessions (batch_id, day_of_week, start_time, end_time, topic, trainer_id, location, notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [
      req.params.id,
      day_of_week,
      start_time,
      end_time,
      topic ?? null,
      trainer_id ?? null,
      location ?? null,
      notes ?? null
    ]
  );
  res.status(201).json({ ok: true, data: row.rows[0] });
});
router19.delete("/timetable/:sessionId", ...guard15, async (req, res) => {
  await req.db.query("DELETE FROM batch_sessions WHERE id=$1", [req.params.sessionId]);
  res.json({ ok: true });
});
router19.post("/enrollments/:enrollmentId/issue-cert", ...guard15, async (req, res) => {
  const user = req.user;
  const seqRow = await req.db.query("SELECT nextval('cert_seq') AS val");
  const certNo = `CERT-${(/* @__PURE__ */ new Date()).getFullYear()}-${String(seqRow.rows[0].val).padStart(6, "0")}`;
  const row = await req.db.query(
    `UPDATE enrollments
       SET certificate_issued = TRUE,
           cert_no            = $2,
           cert_issued_by     = $3,
           cert_issued_at     = now(),
           completion_date    = COALESCE(completion_date, now())
     WHERE id = $1
     RETURNING *`,
    [req.params.enrollmentId, certNo, user.id]
  );
  if (!row.rows.length) {
    res.status(404).json({ ok: false, message: "Enrollment not found" });
    return;
  }
  const enr = row.rows[0];
  try {
    const leadRow = await req.db.query(
      `SELECT l.full_name, l.phone, b.name AS batch_name, c.name AS course_name
       FROM leads l
       JOIN enrollments e ON e.lead_id = l.id
       JOIN batches b ON b.id = e.batch_id
       LEFT JOIN courses c ON c.id = b.course_id
       WHERE e.id = $1`,
      [req.params.enrollmentId]
    );
    if (leadRow.rows[0]) {
      const { full_name, phone: phone2, batch_name, course_name } = leadRow.rows[0];
      const msg = `\u{1F393} Congratulations, ${full_name}!
Your certificate for *${course_name ?? batch_name}* has been issued.
Certificate No: *${certNo}*
Date: ${(/* @__PURE__ */ new Date()).toLocaleDateString("en-IN")}

We are proud of your achievement. All the best for your future!`;
      const waConfig = await integrationSettingsService.getConfig(req.db, "meta_whatsapp");
      await assertContactable(req.db, { phone: phone2 }, true);
      await whatsappService.sendText(phone2, msg, waConfig ?? void 0);
    }
  } catch (err) {
    logger_default.warn({ enrollmentId: req.params.enrollmentId, err }, "Certificate WhatsApp failed");
  }
  res.json({ ok: true, data: enr });
});
var batches_default = router19;

// server/multitenant/routes/targets.ts
import { Router as Router20 } from "express";
var router20 = Router20();
var guard16 = [tenantFromHeader, authAndTenantGuard];
router20.get("/leaderboard", ...guard16, async (req, res) => {
  const now = /* @__PURE__ */ new Date();
  const month = parseInt(req.query.month || String(now.getMonth() + 1));
  const year = parseInt(req.query.year || String(now.getFullYear()));
  const rows = await req.db.query(
    `SELECT
       u.id, u.username, u.full_name AS counsellor_name, u.phone,
       COALESCE(ct.revenue_target,   0) AS revenue_target,
       COALESCE(ct.admission_target, 0) AS admission_target,
       COALESCE(ct.calls_target,     0) AS calls_target,
       -- Actual revenue from payments recorded this month and attributed to leads assigned to this counsellor
       COALESCE((
         SELECT SUM(p.amount) FROM payments p
         JOIN leads l2 ON l2.id = p.lead_id
         WHERE l2.assigned_to = u.id
           AND DATE_TRUNC('month', p.paid_at) = make_date($2,$1,1)
           AND p.status = 'completed'
       ), 0) AS collected,
       -- Admissions this month
       COUNT(DISTINCT l.id) FILTER (
         WHERE l.stage = 'admitted'
           AND DATE_TRUNC('month', l.admitted_at) = make_date($2,$1,1)
       ) AS admissions,
       -- Calls made this month (manual_call + ivr)
       COALESCE((
         SELECT COUNT(*) FROM communication_logs cl
         JOIN leads lc ON lc.id = cl.lead_id
         WHERE lc.assigned_to = u.id
           AND cl.channel IN ('manual_call','ivr')
           AND cl.direction = 'outbound'
           AND DATE_TRUNC('month', cl.created_at) = make_date($2,$1,1)
       ), 0) AS actual_calls,
       -- Total assigned leads
       COUNT(DISTINCT l.id) AS total_leads,
       -- Tasks done this month
       COUNT(DISTINCT t.id) FILTER (
         WHERE t.status = 'done'
           AND DATE_TRUNC('month', t.completed_at) = make_date($2,$1,1)
       ) AS tasks_done,
       -- Achievement %
       ROUND(100.0 * COALESCE((
         SELECT SUM(p.amount) FROM payments p
         JOIN leads l2 ON l2.id = p.lead_id
         WHERE l2.assigned_to = u.id
           AND DATE_TRUNC('month', p.paid_at) = make_date($2,$1,1)
           AND p.status = 'completed'
       ), 0) / NULLIF(COALESCE(ct.revenue_target, 0), 0), 1) AS pct
     FROM users u
     LEFT JOIN counsellor_targets ct ON ct.user_id = u.id AND ct.month = $1 AND ct.year = $2
     LEFT JOIN leads l ON l.assigned_to = u.id
     LEFT JOIN tasks t ON t.assigned_to = u.id
     WHERE u.role IN ('counsellor','manager') AND u.is_active = true
     GROUP BY u.id, u.username, u.full_name, u.phone, ct.revenue_target, ct.admission_target, ct.calls_target
     ORDER BY collected DESC`,
    [month, year]
  );
  res.json({ ok: true, data: rows.rows, meta: { month, year } });
});
router20.get("/my", ...guard16, async (req, res) => {
  const user = req.user;
  const now = /* @__PURE__ */ new Date();
  const month = parseInt(req.query.month || String(now.getMonth() + 1));
  const year = parseInt(req.query.year || String(now.getFullYear()));
  const row = await req.db.query(
    "SELECT * FROM counsellor_targets WHERE user_id=$1 AND month=$2 AND year=$3",
    [user.id, month, year]
  );
  res.json({ ok: true, data: row.rows[0] ?? null });
});
router20.get("/", ...guard16, async (req, res) => {
  const { month, year } = req.query;
  const conds = ["1=1"];
  const params = [];
  let p = 1;
  if (month) {
    conds.push(`ct.month = $${p++}`);
    params.push(parseInt(month));
  }
  if (year) {
    conds.push(`ct.year  = $${p++}`);
    params.push(parseInt(year));
  }
  const rows = await req.db.query(
    `SELECT ct.*, u.full_name FROM counsellor_targets ct
     JOIN users u ON u.id = ct.user_id
     WHERE ${conds.join(" AND ")}
     ORDER BY ct.year DESC, ct.month DESC, u.full_name`,
    params
  );
  res.json({ ok: true, data: rows.rows });
});
router20.post("/", ...guard16, async (req, res) => {
  const { user_id, month, year, revenue_target, admission_target, calls_target } = req.body;
  if (!user_id || !month || !year) {
    res.status(400).json({ ok: false, message: "user_id, month and year required" });
    return;
  }
  const row = await req.db.query(
    `INSERT INTO counsellor_targets (user_id,month,year,revenue_target,admission_target,calls_target)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (user_id,month,year) DO UPDATE
       SET revenue_target=$4, admission_target=$5, calls_target=$6, updated_at=now()
     RETURNING *`,
    [user_id, month, year, revenue_target ?? 0, admission_target ?? 0, calls_target ?? 0]
  );
  res.json({ ok: true, data: row.rows[0] });
});
router20.delete("/:id", ...guard16, async (req, res) => {
  await req.db.query("DELETE FROM counsellor_targets WHERE id=$1", [req.params.id]);
  res.json({ ok: true });
});
var targets_default = router20;

// server/multitenant/routes/quotations.ts
import { Router as Router21 } from "express";
import puppeteer2 from "puppeteer";
var router21 = Router21();
var guard17 = [tenantFromHeader, authAndTenantGuard];
router21.get("/", ...guard17, async (req, res) => {
  const { leadId, companyId, status, page: page2 = "1", limit = "50" } = req.query;
  const pg2 = Math.max(1, parseInt(page2));
  const lm = Math.min(200, parseInt(limit));
  const off = (pg2 - 1) * lm;
  const conds = ["1=1"];
  const params = [];
  let p = 1;
  if (leadId) {
    conds.push(`q.lead_id    = $${p++}`);
    params.push(leadId);
  }
  if (companyId) {
    conds.push(`q.company_id = $${p++}`);
    params.push(companyId);
  }
  if (status) {
    conds.push(`q.status     = $${p++}`);
    params.push(status);
  }
  const where2 = conds.join(" AND ");
  const [rows, count] = await Promise.all([
    req.db.query(
      `SELECT q.*,
              l.full_name AS lead_name,
              co.name AS company_name,
              u.full_name AS created_by_name
       FROM quotations q
       LEFT JOIN leads l ON l.id = q.lead_id
       LEFT JOIN companies co ON co.id = q.company_id
       LEFT JOIN users u ON u.id = q.created_by
       WHERE ${where2}
       ORDER BY q.created_at DESC
       LIMIT $${p} OFFSET $${p + 1}`,
      [...params, lm, off]
    ),
    req.db.query(`SELECT COUNT(*) FROM quotations q WHERE ${where2}`, params)
  ]);
  res.json({ ok: true, data: rows.rows, meta: { total: parseInt(count.rows[0].count), page: pg2, limit: lm } });
});
router21.post("/", ...guard17, async (req, res) => {
  const user = req.user;
  const { lead_id, company_id, items = [], subtotal = 0, discount = 0, total, valid_until, notes } = req.body;
  const computedTotal = total ?? parseFloat(String(subtotal)) - parseFloat(String(discount));
  const quoteNoRow = await req.db.query("SELECT nextval('quote_no_seq') AS n");
  const quoteNo = `QT-${(/* @__PURE__ */ new Date()).getFullYear()}-${String(quoteNoRow.rows[0].n).padStart(4, "0")}`;
  const row = await req.db.query(
    `INSERT INTO quotations (lead_id,company_id,quote_no,items,subtotal,discount,total,valid_until,notes,created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [lead_id ?? null, company_id ?? null, quoteNo, JSON.stringify(items), subtotal, discount, computedTotal, valid_until ?? null, notes ?? null, user.id]
  );
  res.status(201).json({ ok: true, data: row.rows[0] });
});
router21.get("/:id", ...guard17, async (req, res) => {
  const row = await req.db.query(
    `SELECT q.*, l.full_name AS lead_name, l.phone AS lead_phone,
            co.name AS company_name, co.phone AS company_phone,
            u.full_name AS created_by_name
     FROM quotations q
     LEFT JOIN leads l ON l.id = q.lead_id
     LEFT JOIN companies co ON co.id = q.company_id
     LEFT JOIN users u ON u.id = q.created_by
     WHERE q.id = $1`,
    [req.params.id]
  );
  if (!row.rows.length) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  res.json({ ok: true, data: row.rows[0] });
});
router21.get("/:id/pdf", ...guard17, async (req, res) => {
  const row = await req.db.query(
    `SELECT q.*, l.full_name AS lead_name, l.phone AS lead_phone,
            co.name AS company_name, u.full_name AS created_by_name
     FROM quotations q
     LEFT JOIN leads l ON l.id = q.lead_id
     LEFT JOIN companies co ON co.id = q.company_id
     LEFT JOIN users u ON u.id = q.created_by
     WHERE q.id = $1`,
    [req.params.id]
  );
  if (!row.rows.length) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  const q = row.rows[0];
  const items = Array.isArray(q.items) ? q.items : [];
  const subtotal = parseFloat(q.subtotal ?? 0);
  const discount = parseFloat(q.discount ?? 0);
  const total = parseFloat(q.total ?? 0);
  const createdAt = new Date(q.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  const validUntil = q.valid_until ? new Date(q.valid_until).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : null;
  const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #1a1a2e; font-size: 13px; padding: 40px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 32px; }
  .brand { font-size: 22px; font-weight: 800; color: #3730a3; letter-spacing: -0.5px; }
  .brand-sub { font-size: 11px; color: #6b7280; margin-top: 2px; }
  .meta-right { text-align: right; }
  .quote-no { font-size: 18px; font-weight: 700; color: #3730a3; }
  .meta-line { font-size: 11px; color: #6b7280; margin-top: 4px; }
  .divider { border: none; border-top: 2px solid #e5e7eb; margin: 20px 0; }
  .bill-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 28px; }
  .section-label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #9ca3af; margin-bottom: 6px; }
  .bill-name { font-size: 15px; font-weight: 600; color: #111827; }
  .bill-sub { font-size: 12px; color: #6b7280; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
  thead { background: #f0f1ff; }
  th { padding: 10px 12px; text-align: left; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #4338ca; }
  th:last-child, td:last-child { text-align: right; }
  th:nth-child(2), td:nth-child(2) { text-align: center; }
  th:nth-child(3), td:nth-child(3) { text-align: right; }
  td { padding: 10px 12px; border-bottom: 1px solid #f3f4f6; }
  tbody tr:last-child td { border-bottom: none; }
  .totals { margin-left: auto; width: 260px; }
  .totals-row { display: flex; justify-content: space-between; padding: 5px 0; font-size: 13px; color: #6b7280; }
  .totals-divider { border: none; border-top: 1px solid #e5e7eb; margin: 6px 0; }
  .totals-total { display: flex; justify-content: space-between; padding: 8px 0; font-size: 16px; font-weight: 800; color: #111827; }
  .notes { margin-top: 24px; padding: 14px; background: #fafafa; border-radius: 6px; border: 1px solid #e5e7eb; font-size: 12px; color: #6b7280; }
  .footer { margin-top: 40px; text-align: center; font-size: 10px; color: #d1d5db; }
  .status-badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 600; text-transform: capitalize;
    background: #dbeafe; color: #1d4ed8; }
</style>
</head><body>
<div class="header">
  <div>
    <div class="brand">Aadhirai CRM</div>
    <div class="brand-sub">Lead Management Platform</div>
  </div>
  <div class="meta-right">
    <div class="quote-no">${q.quote_no}</div>
    <div class="meta-line">Date: ${createdAt}</div>
    ${validUntil ? `<div class="meta-line">Valid until: ${validUntil}</div>` : ""}
    <div style="margin-top:6px"><span class="status-badge">${q.status}</span></div>
  </div>
</div>
<hr class="divider">
<div class="bill-grid">
  <div>
    <div class="section-label">Bill To</div>
    <div class="bill-name">${q.lead_name ?? "\u2014"}</div>
    ${q.lead_phone ? `<div class="bill-sub">${q.lead_phone}</div>` : ""}
    ${q.company_name ? `<div class="bill-sub">${q.company_name}</div>` : ""}
  </div>
  ${q.created_by_name ? `<div>
    <div class="section-label">Prepared By</div>
    <div class="bill-name">${q.created_by_name}</div>
  </div>` : ""}
</div>
<table>
  <thead>
    <tr><th>Description</th><th>Qty</th><th>Rate (\u20B9)</th><th>Amount (\u20B9)</th></tr>
  </thead>
  <tbody>
    ${items.map((it) => `<tr>
      <td>${it.description}</td>
      <td style="text-align:center">${it.qty}</td>
      <td style="text-align:right">${parseFloat(String(it.rate)).toLocaleString("en-IN")}</td>
      <td style="text-align:right">${(it.qty * parseFloat(String(it.rate))).toLocaleString("en-IN")}</td>
    </tr>`).join("")}
  </tbody>
</table>
<div class="totals">
  <div class="totals-row"><span>Subtotal</span><span>\u20B9${subtotal.toLocaleString("en-IN")}</span></div>
  ${discount > 0 ? `<div class="totals-row"><span>Discount</span><span>-\u20B9${discount.toLocaleString("en-IN")}</span></div>` : ""}
  <hr class="totals-divider">
  <div class="totals-total"><span>Total</span><span>\u20B9${total.toLocaleString("en-IN")}</span></div>
</div>
${q.notes ? `<div class="notes"><strong>Notes:</strong> ${q.notes}</div>` : ""}
<div class="footer">Generated by Aadhirai CRM \xB7 ${(/* @__PURE__ */ new Date()).toLocaleDateString("en-IN")}</div>
</body></html>`;
  let browser;
  try {
    browser = await puppeteer2.launch({ headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox"] });
    const page2 = await browser.newPage();
    await page2.setContent(html, { waitUntil: "networkidle0" });
    const pdf = await page2.pdf({ format: "A4", printBackground: true, margin: { top: "10mm", bottom: "10mm", left: "10mm", right: "10mm" } });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${q.quote_no}.pdf"`);
    res.send(Buffer.from(pdf));
  } finally {
    if (browser) await browser.close();
  }
});
router21.patch("/:id", ...guard17, async (req, res) => {
  const f = req.body;
  const row = await req.db.query(
    `UPDATE quotations SET
       items=COALESCE($2::jsonb, items), subtotal=COALESCE($3,subtotal),
       discount=COALESCE($4,discount), total=COALESCE($5,total),
       status=COALESCE($6,status), valid_until=COALESCE($7,valid_until),
       notes=COALESCE($8,notes), updated_at=now()
     WHERE id=$1 RETURNING *`,
    [
      req.params.id,
      f.items ? JSON.stringify(f.items) : null,
      f.subtotal ?? null,
      f.discount ?? null,
      f.total ?? null,
      f.status ?? null,
      f.valid_until ?? null,
      f.notes ?? null
    ]
  );
  if (!row.rows.length) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  res.json({ ok: true, data: row.rows[0] });
});
var quotations_default = router21;

// server/multitenant/routes/attendance.ts
import { Router as Router22 } from "express";
var router22 = Router22();
var guard18 = [tenantFromHeader, authAndTenantGuard];
router22.get("/:enrollmentId", ...guard18, async (req, res) => {
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRe.test(req.params["enrollmentId"] ?? "")) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  const rows = await req.db.query(
    "SELECT * FROM attendance WHERE enrollment_id = $1 ORDER BY date DESC",
    [req.params.enrollmentId]
  );
  const summary = await req.db.query(
    `SELECT
       COUNT(*) FILTER (WHERE status='present') AS present,
       COUNT(*) FILTER (WHERE status='absent')  AS absent,
       COUNT(*) FILTER (WHERE status='late')    AS late,
       COUNT(*) FILTER (WHERE status='excused') AS excused,
       COUNT(*)                                  AS total
     FROM attendance WHERE enrollment_id = $1`,
    [req.params.enrollmentId]
  );
  res.json({ ok: true, data: { records: rows.rows, summary: summary.rows[0] } });
});
router22.post("/", ...guard18, async (req, res) => {
  const { enrollment_id, date: date2, status = "present", notes, batch_id, records } = req.body;
  if (batch_id && Array.isArray(records) && date2) {
    const values = [];
    const params = [];
    let p = 1;
    for (const r of records) {
      values.push(`($${p++},$${p++},$${p++},$${p++})`);
      params.push(r.enrollment_id, date2, r.status ?? "present", r.notes ?? null);
    }
    if (values.length) {
      await req.db.query(
        `INSERT INTO attendance (enrollment_id, date, status, notes) VALUES ${values.join(",")}
         ON CONFLICT (enrollment_id, date) DO UPDATE SET status=EXCLUDED.status, notes=EXCLUDED.notes`,
        params
      );
    }
    res.json({ ok: true, data: { marked: values.length } });
    return;
  }
  if (!enrollment_id || !date2) {
    res.status(400).json({ ok: false, message: "enrollment_id and date required" });
    return;
  }
  const row = await req.db.query(
    `INSERT INTO attendance (enrollment_id, date, status, notes) VALUES ($1,$2,$3,$4)
     ON CONFLICT (enrollment_id, date) DO UPDATE SET status=EXCLUDED.status, notes=EXCLUDED.notes
     RETURNING *`,
    [enrollment_id, date2, status, notes ?? null]
  );
  res.json({ ok: true, data: row.rows[0] });
});
router22.get("/batch/:batchId/summary", ...guard18, async (req, res) => {
  const { date: date2 } = req.query;
  const targetDate = date2 ?? (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const rows = await req.db.query(
    `SELECT e.id AS enrollment_id, l.full_name AS student_name, l.phone AS student_phone,
            a.status, a.notes
     FROM enrollments e
     JOIN leads l ON l.id = e.lead_id
     LEFT JOIN attendance a ON a.enrollment_id = e.id AND a.date = $2
     WHERE e.batch_id = $1
     ORDER BY l.full_name`,
    [req.params.batchId, targetDate]
  );
  const totalPresent = rows.rows.filter((r) => r.status === "present").length;
  const totalAbsent = rows.rows.filter((r) => r.status === "absent").length;
  const totalMarked = rows.rows.filter((r) => r.status !== null).length;
  res.json({
    ok: true,
    data: {
      date: targetDate,
      roll: rows.rows,
      summary: { total: rows.rows.length, present: totalPresent, absent: totalAbsent, marked: totalMarked }
    }
  });
});
router22.get("/certificates/list", ...guard18, async (req, res) => {
  const { batchId, leadId } = req.query;
  const conds = ["1=1"];
  const params = [];
  let p = 1;
  if (batchId) {
    conds.push(`c.enrollment_id IN (SELECT id FROM enrollments WHERE batch_id=$${p++})`);
    params.push(batchId);
  }
  if (leadId) {
    conds.push(`c.lead_id = $${p++}`);
    params.push(leadId);
  }
  const rows = await req.db.query(
    `SELECT c.*, l.full_name AS student_name, l.phone AS student_phone
     FROM certificates c JOIN leads l ON l.id = c.lead_id
     WHERE ${conds.join(" AND ")}
     ORDER BY c.issued_at DESC`,
    params
  );
  res.json({ ok: true, data: rows.rows });
});
router22.post("/certificates", ...guard18, async (req, res) => {
  const { lead_id, enrollment_id, course_name, issued_at, dispatch_mode = "email", notes } = req.body;
  if (!lead_id || !course_name) {
    res.status(400).json({ ok: false, message: "lead_id and course_name required" });
    return;
  }
  const certNoRow = await req.db.query("SELECT nextval('cert_no_seq') AS n");
  const certNo = `CERT-${(/* @__PURE__ */ new Date()).getFullYear()}-${String(certNoRow.rows[0].n).padStart(4, "0")}`;
  const row = await req.db.query(
    `INSERT INTO certificates (lead_id, enrollment_id, cert_no, course_name, issued_at, dispatch_mode, notes)
     VALUES ($1,$2,$3,$4,COALESCE($5::date, CURRENT_DATE),$6,$7) RETURNING *`,
    [lead_id, enrollment_id ?? null, certNo, course_name, issued_at ?? null, dispatch_mode, notes ?? null]
  );
  if (enrollment_id) {
    await req.db.query("UPDATE enrollments SET certificate_issued=true WHERE id=$1", [enrollment_id]);
  }
  res.status(201).json({ ok: true, data: row.rows[0] });
});
router22.patch("/certificates/:id/dispatch", ...guard18, async (req, res) => {
  const { dispatch_mode } = req.body;
  const row = await req.db.query(
    `UPDATE certificates SET dispatched_at=now(), dispatch_mode=COALESCE($2,dispatch_mode) WHERE id=$1 RETURNING *`,
    [req.params.id, dispatch_mode ?? null]
  );
  if (!row.rows.length) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  res.json({ ok: true, data: row.rows[0] });
});
var attendance_default = router22;

// server/multitenant/routes/demos.ts
init_logger();
import { Router as Router23 } from "express";
init_followUpQueue();
var router23 = Router23();
var guard19 = [tenantFromHeader, authAndTenantGuard];
router23.get("/", ...guard19, async (req, res) => {
  const { leadId, status, upcoming } = req.query;
  const conds = ["1=1"];
  const params = [];
  let p = 1;
  if (leadId) {
    conds.push(`ds.lead_id = $${p++}`);
    params.push(leadId);
  }
  if (status) {
    conds.push(`ds.status = $${p++}`);
    params.push(status);
  }
  if (upcoming === "1") {
    conds.push(`ds.scheduled_at >= now()`);
    conds.push(`ds.status = 'scheduled'`);
  }
  const rows = await req.db.query(
    `SELECT ds.*,
            l.full_name   AS lead_name,  l.phone AS lead_phone,
            c.full_name   AS counsellor_name,
            t.full_name   AS trainer_name,
            b.name        AS batch_name
     FROM demo_sessions ds
     JOIN leads l ON l.id = ds.lead_id
     LEFT JOIN users c ON c.id = ds.counsellor_id
     LEFT JOIN users t ON t.id = ds.trainer_id
     LEFT JOIN batches b ON b.id = ds.batch_id
     WHERE ${conds.join(" AND ")}
     ORDER BY ds.scheduled_at DESC
     LIMIT 200`,
    params
  );
  res.json({ ok: true, data: rows.rows });
});
router23.get("/stats", ...guard19, async (req, res) => {
  const rows = await req.db.query(`
    SELECT
      COUNT(*) FILTER (WHERE status = 'scheduled' AND scheduled_at >= now())::int  AS upcoming,
      COUNT(*) FILTER (WHERE status = 'completed')::int                            AS completed,
      COUNT(*) FILTER (WHERE status = 'no_show')::int                             AS no_shows,
      COUNT(*) FILTER (WHERE outcome IN ('interested','enrolled'))::int            AS interested,
      COUNT(*) FILTER (WHERE outcome = 'enrolled')::int                           AS enrolled,
      COUNT(*)::int                                                                AS total,
      ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'completed') /
        NULLIF(COUNT(*) FILTER (WHERE status IN ('completed','no_show')),0), 1)   AS show_rate,
      ROUND(100.0 * COUNT(*) FILTER (WHERE outcome IN ('interested','enrolled')) /
        NULLIF(COUNT(*) FILTER (WHERE status = 'completed'), 0), 1)              AS conversion_rate
    FROM demo_sessions
  `);
  res.json({ ok: true, data: rows.rows[0] });
});
router23.post("/", ...guard19, async (req, res) => {
  const user = req.user;
  const {
    lead_id,
    batch_id,
    scheduled_at,
    duration_min = 60,
    mode = "offline",
    location,
    counsellor_id,
    trainer_id,
    notes
  } = req.body;
  if (!lead_id || !scheduled_at) {
    res.status(400).json({ ok: false, message: "lead_id and scheduled_at required" });
    return;
  }
  const row = await req.db.query(
    `INSERT INTO demo_sessions
       (lead_id, batch_id, scheduled_at, duration_min, mode, location,
        counsellor_id, trainer_id, notes, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     RETURNING *`,
    [
      lead_id,
      batch_id ?? null,
      scheduled_at,
      duration_min,
      mode,
      location ?? null,
      counsellor_id ?? null,
      trainer_id ?? null,
      notes ?? null,
      user.id
    ]
  );
  const demo = row.rows[0];
  automationService.processEvent(req.db, req.tenantId, "demo_scheduled", String(lead_id)).catch((err) => logger_default.warn({ err, demoId: demo.id }, "Automation hook failed for demo"));
  const leadRow = await req.db.query(
    "SELECT full_name, phone FROM leads WHERE id = $1",
    [lead_id]
  );
  const lead = leadRow.rows[0];
  const demoTime = new Date(String(scheduled_at)).getTime();
  const now = Date.now();
  const jobBase = {
    demoId: demo.id,
    leadId: lead_id,
    leadName: lead?.full_name,
    leadPhone: lead?.phone,
    tenantId: req.tenantId,
    scheduledAt: scheduled_at,
    mode,
    location: location ?? null
  };
  let job24Id;
  let job1Id;
  const delay24 = demoTime - now - 24 * 3600 * 1e3;
  if (delay24 > 0) {
    const j = await followUpQueue.add("demo-reminder", jobBase, { delay: delay24 });
    job24Id = j?.id ?? void 0;
  }
  const delay1 = demoTime - now - 1 * 3600 * 1e3;
  if (delay1 > 0) {
    const j = await followUpQueue.add("demo-reminder", jobBase, { delay: delay1 });
    job1Id = j?.id ?? void 0;
  }
  if (job24Id || job1Id) {
    await req.db.query(
      "UPDATE demo_sessions SET reminder_24h_job=$2, reminder_1h_job=$3 WHERE id=$1",
      [demo.id, job24Id ?? null, job1Id ?? null]
    );
  }
  const stageOrder = ["new", "contacted", "qualified", "demo", "interested", "payment", "admitted"];
  const leadStage = (await req.db.query("SELECT stage FROM leads WHERE id=$1", [lead_id])).rows[0]?.stage;
  if (stageOrder.indexOf(leadStage) < stageOrder.indexOf("demo")) {
    await req.db.query(
      "UPDATE leads SET stage='demo', updated_at=now() WHERE id=$1",
      [lead_id]
    );
    await req.db.query(
      "INSERT INTO lead_stage_history (lead_id, to_stage, changed_by, note) VALUES ($1,'demo',$2,'Demo scheduled')",
      [lead_id, user.id]
    );
  }
  res.status(201).json({ ok: true, data: { ...demo, reminder_24h_job: job24Id, reminder_1h_job: job1Id } });
});
router23.patch("/:id", ...guard19, async (req, res) => {
  const { status, outcome, notes, location, scheduled_at } = req.body;
  const row = await req.db.query(
    `UPDATE demo_sessions
     SET status       = COALESCE($2, status),
         outcome      = COALESCE($3, outcome),
         notes        = COALESCE($4, notes),
         location     = COALESCE($5, location),
         scheduled_at = COALESCE($6::timestamptz, scheduled_at),
         updated_at   = now()
     WHERE id = $1 RETURNING *`,
    [
      req.params.id,
      status ?? null,
      outcome ?? null,
      notes ?? null,
      location ?? null,
      scheduled_at ?? null
    ]
  );
  if (!row.rows.length) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  res.json({ ok: true, data: row.rows[0] });
});
router23.delete("/:id", ...guard19, async (req, res) => {
  const existing = await req.db.query("SELECT * FROM demo_sessions WHERE id=$1", [req.params.id]);
  if (!existing.rows.length) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  await req.db.query(
    "UPDATE demo_sessions SET status='cancelled', updated_at=now() WHERE id=$1",
    [req.params.id]
  );
  res.json({ ok: true });
});
var demos_default = router23;

// server/multitenant/routes/placements.ts
import { Router as Router24 } from "express";
var router24 = Router24();
var guard20 = [tenantFromHeader, authAndTenantGuard];
router24.get("/stats", ...guard20, async (req, res) => {
  const rows = await req.db.query(`
    SELECT
      COUNT(*)::int                                                 AS total_placed,
      COUNT(*) FILTER (WHERE verified)::int                        AS verified,
      ROUND(AVG(package_lpa) FILTER (WHERE package_lpa IS NOT NULL), 2) AS avg_package,
      MAX(package_lpa)                                             AS max_package,
      MIN(package_lpa) FILTER (WHERE package_lpa IS NOT NULL)     AS min_package,
      COUNT(DISTINCT company)::int                                 AS companies_count,
      COUNT(*) FILTER (WHERE placement_date >= DATE_TRUNC('year', now()))::int AS this_year,
      -- Placement rate: placed vs total admitted
      ROUND(100.0 * COUNT(DISTINCT p.lead_id) /
        NULLIF((SELECT COUNT(*) FROM leads WHERE stage = 'admitted'), 0), 1) AS placement_rate
    FROM placements p
  `);
  res.json({ ok: true, data: rows.rows[0] });
});
router24.get("/by-course", ...guard20, async (req, res) => {
  const rows = await req.db.query(`
    SELECT
      c.id AS course_id, c.name AS course,
      COUNT(p.id)::int AS placed,
      ROUND(AVG(p.package_lpa), 2) AS avg_package,
      MAX(p.package_lpa) AS max_package
    FROM placements p
    JOIN leads l ON l.id = p.lead_id
    JOIN courses c ON c.id = l.course_id
    GROUP BY c.id, c.name
    ORDER BY placed DESC
  `);
  res.json({ ok: true, data: rows.rows });
});
router24.get("/top-companies", ...guard20, async (req, res) => {
  const rows = await req.db.query(`
    SELECT company, COUNT(*)::int AS count, ROUND(AVG(package_lpa), 2) AS avg_package
    FROM placements
    GROUP BY company
    ORDER BY count DESC
    LIMIT 15
  `);
  res.json({ ok: true, data: rows.rows });
});
router24.get("/", ...guard20, async (req, res) => {
  const { courseId, company, verified, page: page2 = "1", limit = "50", search } = req.query;
  const pg2 = Math.max(1, parseInt(page2));
  const lm = Math.min(200, Math.max(1, parseInt(limit)));
  const offset = (pg2 - 1) * lm;
  const conds = ["1=1"];
  const params = [];
  let p = 1;
  if (courseId) {
    conds.push(`l.course_id = $${p++}`);
    params.push(courseId);
  }
  if (company) {
    conds.push(`p.company ILIKE $${p++}`);
    params.push(`%${company}%`);
  }
  if (verified === "true") conds.push("p.verified = TRUE");
  if (verified === "false") conds.push("p.verified = FALSE");
  if (search) {
    conds.push(`(l.full_name ILIKE $${p} OR p.company ILIKE $${p} OR p.role ILIKE $${p})`);
    params.push(`%${search}%`);
    p++;
  }
  const where2 = conds.join(" AND ");
  const [rows, count] = await Promise.all([
    req.db.query(
      `SELECT p.*,
              l.full_name AS student_name, l.phone AS student_phone,
              c.name AS course_name,
              u.full_name AS created_by_name
       FROM placements p
       JOIN leads l ON l.id = p.lead_id
       LEFT JOIN courses c ON c.id = l.course_id
       LEFT JOIN users u ON u.id = p.created_by
       WHERE ${where2}
       ORDER BY p.placement_date DESC
       LIMIT $${p} OFFSET $${p + 1}`,
      [...params, lm, offset]
    ),
    req.db.query(`SELECT COUNT(*) FROM placements p JOIN leads l ON l.id = p.lead_id WHERE ${where2}`, params)
  ]);
  res.json({ ok: true, data: rows.rows, meta: { total: parseInt(count.rows[0].count), page: pg2, limit: lm } });
});
router24.post("/", ...guard20, async (req, res) => {
  const user = req.user;
  const {
    lead_id,
    enrollment_id,
    company,
    role,
    package_lpa,
    placement_date,
    mode = "campus",
    location,
    notes
  } = req.body;
  if (!lead_id || !company || !role) {
    res.status(400).json({ ok: false, message: "lead_id, company, role required" });
    return;
  }
  const row = await req.db.query(
    `INSERT INTO placements
       (lead_id, enrollment_id, company, role, package_lpa, placement_date, mode, location, notes, created_by)
     VALUES ($1,$2,$3,$4,$5,COALESCE($6::date, CURRENT_DATE),$7,$8,$9,$10)
     RETURNING *`,
    [
      lead_id,
      enrollment_id ?? null,
      company,
      role,
      package_lpa ?? null,
      placement_date ?? null,
      mode,
      location ?? null,
      notes ?? null,
      user.id
    ]
  );
  res.status(201).json({ ok: true, data: row.rows[0] });
});
router24.patch("/:id", ...guard20, async (req, res) => {
  const user = req.user;
  const { company, role, package_lpa, placement_date, mode, location, notes, verified } = req.body;
  const sets = ["updated_at = now()"];
  const params = [req.params.id];
  let p = 2;
  if (company !== void 0) {
    sets.push(`company=$${p++}`);
    params.push(company);
  }
  if (role !== void 0) {
    sets.push(`role=$${p++}`);
    params.push(role);
  }
  if (package_lpa !== void 0) {
    sets.push(`package_lpa=$${p++}`);
    params.push(package_lpa);
  }
  if (placement_date !== void 0) {
    sets.push(`placement_date=$${p++}::date`);
    params.push(placement_date);
  }
  if (mode !== void 0) {
    sets.push(`mode=$${p++}`);
    params.push(mode);
  }
  if (location !== void 0) {
    sets.push(`location=$${p++}`);
    params.push(location);
  }
  if (notes !== void 0) {
    sets.push(`notes=$${p++}`);
    params.push(notes);
  }
  if (verified !== void 0) {
    sets.push(`verified=$${p++}`);
    params.push(verified);
    sets.push(`verified_by=$${p++}`);
    params.push(user.id);
  }
  const row = await req.db.query(
    `UPDATE placements SET ${sets.join(",")} WHERE id=$1 RETURNING *`,
    params
  );
  if (!row.rows.length) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  res.json({ ok: true, data: row.rows[0] });
});
router24.delete("/:id", ...guard20, async (req, res) => {
  await req.db.query("DELETE FROM placements WHERE id=$1", [req.params.id]);
  res.json({ ok: true });
});
var placements_default = router24;

// server/multitenant/routes/activities.ts
import { Router as Router25 } from "express";
var router25 = Router25();
var guard21 = [tenantFromHeader, authAndTenantGuard];
router25.get("/today-summary", ...guard21, async (req, res) => {
  const { userId } = req.query;
  const targetUser = userId ?? req.user?.sub;
  const [summary, byCounsellor] = await Promise.all([
    req.db.query(
      `SELECT
         COUNT(*) FILTER (WHERE activity_type = 'call')::int          AS calls_today,
         COUNT(*) FILTER (WHERE activity_type = 'call'
           AND outcome IN ('reached','interested','not_interested'))::int AS calls_reached,
         COALESCE(SUM(duration_sec) FILTER (WHERE activity_type='call'), 0)::int AS total_call_sec,
         COUNT(*) FILTER (WHERE activity_type = 'whatsapp')::int      AS wa_sent_today,
         COUNT(DISTINCT lead_id)::int                                  AS unique_leads_contacted
       FROM activity_logs
       WHERE user_id = $1
         AND created_at::date = CURRENT_DATE`,
      [targetUser]
    ),
    // All counsellors today (for managers)
    req.db.query(`
      SELECT
        u.id, u.full_name,
        COUNT(al.id) FILTER (WHERE al.activity_type='call')::int                AS calls_today,
        COUNT(al.id) FILTER (WHERE al.activity_type='call'
          AND al.outcome IN ('reached','interested'))::int                       AS calls_reached,
        COUNT(DISTINCT al.lead_id)::int                                         AS leads_contacted,
        COALESCE(ct.calls_target, 0)::int                                       AS calls_target,
        ROUND(100.0 * COUNT(al.id) FILTER (WHERE al.activity_type='call') /
          NULLIF(ct.calls_target, 0), 0)                                        AS pct_calls
      FROM users u
      LEFT JOIN activity_logs al
        ON al.user_id = u.id AND al.created_at::date = CURRENT_DATE
      LEFT JOIN counsellor_targets ct
        ON ct.user_id = u.id
        AND ct.month = EXTRACT(MONTH FROM now())::int
        AND ct.year  = EXTRACT(YEAR  FROM now())::int
      WHERE u.role IN ('counsellor','manager') AND u.is_active = TRUE
      GROUP BY u.id, u.full_name, ct.calls_target
      ORDER BY calls_today DESC
    `)
  ]);
  res.json({ ok: true, data: { summary: summary.rows[0], byCounsellor: byCounsellor.rows } });
});
router25.get("/", ...guard21, async (req, res) => {
  const { userId, leadId, type, page: page2 = "1", limit = "50" } = req.query;
  const pg2 = Math.max(1, parseInt(page2));
  const lm = Math.min(200, Math.max(1, parseInt(limit)));
  const offset = (pg2 - 1) * lm;
  const conds = ["1=1"];
  const params = [];
  let p = 1;
  if (userId) {
    conds.push(`al.user_id = $${p++}`);
    params.push(userId);
  }
  if (leadId) {
    conds.push(`al.lead_id = $${p++}`);
    params.push(leadId);
  }
  if (type) {
    conds.push(`al.activity_type = $${p++}`);
    params.push(type);
  }
  const where2 = conds.join(" AND ");
  const [rows, count] = await Promise.all([
    req.db.query(
      `SELECT al.*, u.full_name AS counsellor_name, l.full_name AS lead_name
       FROM activity_logs al
       JOIN users u ON u.id = al.user_id
       LEFT JOIN leads l ON l.id = al.lead_id
       WHERE ${where2}
       ORDER BY al.created_at DESC
       LIMIT $${p} OFFSET $${p + 1}`,
      [...params, lm, offset]
    ),
    req.db.query(`SELECT COUNT(*) FROM activity_logs al WHERE ${where2}`, params)
  ]);
  res.json({ ok: true, data: rows.rows, meta: { total: parseInt(count.rows[0].count), page: pg2, limit: lm } });
});
router25.post("/", ...guard21, async (req, res) => {
  const userId = req.user.sub;
  const { lead_id, activity_type, duration_sec, outcome, notes } = req.body;
  if (!activity_type) {
    res.status(400).json({ ok: false, message: "activity_type required" });
    return;
  }
  const row = await req.db.query(
    `INSERT INTO activity_logs (lead_id, user_id, activity_type, duration_sec, outcome, notes)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [lead_id ?? null, userId, activity_type, duration_sec ?? null, outcome ?? null, notes ?? null]
  );
  if (lead_id) {
    await req.db.query(
      "UPDATE leads SET last_contacted_at=now(), updated_at=now() WHERE id=$1",
      [lead_id]
    );
  }
  res.status(201).json({ ok: true, data: row.rows[0] });
});
var activities_default = router25;

// server/multitenant/routes/nps.ts
import { Router as Router26 } from "express";
init_whatsappService();
init_integrationSettingsService();
init_logger();
init_contactGuard();
var router26 = Router26();
var guard22 = [tenantFromHeader, authAndTenantGuard];
router26.get("/", ...guard22, async (req, res) => {
  const { courseId, batchId, fromDate, toDate, page: page2 = "1", limit = "50" } = req.query;
  const pg2 = Math.max(1, parseInt(page2));
  const lm = Math.min(200, parseInt(limit));
  const off = (pg2 - 1) * lm;
  let p = 1;
  const conds = ["1=1"];
  const params = [];
  if (courseId) {
    conds.push(`n.course_id = $${p++}`);
    params.push(courseId);
  }
  if (batchId) {
    conds.push(`n.batch_id = $${p++}`);
    params.push(batchId);
  }
  if (fromDate) {
    conds.push(`n.created_at >= $${p++}`);
    params.push(fromDate);
  }
  if (toDate) {
    conds.push(`n.created_at <= $${p++}`);
    params.push(toDate);
  }
  const where2 = conds.join(" AND ");
  const [rows, count] = await Promise.all([
    req.db.query(
      `SELECT n.*, l.full_name AS student_name, l.phone AS student_phone,
              c.name AS course_name, b.name AS batch_name
       FROM nps_responses n
       JOIN leads l ON l.id = n.lead_id
       LEFT JOIN courses c ON c.id = n.course_id
       LEFT JOIN batches b ON b.id = n.batch_id
       WHERE ${where2}
       ORDER BY n.created_at DESC
       LIMIT $${p} OFFSET $${p + 1}`,
      [...params, lm, off]
    ),
    req.db.query(`SELECT COUNT(*) FROM nps_responses n WHERE ${where2}`, params)
  ]);
  res.json({ ok: true, data: rows.rows, meta: { total: parseInt(count.rows[0].count), page: pg2, limit: lm } });
});
router26.get("/stats", ...guard22, async (req, res) => {
  const { courseId, batchId, fromDate, toDate } = req.query;
  let p = 1;
  const conds = ["1=1"];
  const params = [];
  if (courseId) {
    conds.push(`course_id = $${p++}`);
    params.push(courseId);
  }
  if (batchId) {
    conds.push(`batch_id = $${p++}`);
    params.push(batchId);
  }
  if (fromDate) {
    conds.push(`created_at >= $${p++}`);
    params.push(fromDate);
  }
  if (toDate) {
    conds.push(`created_at <= $${p++}`);
    params.push(toDate);
  }
  const where2 = conds.join(" AND ");
  const [overall, byCourse] = await Promise.all([
    req.db.query(
      `SELECT
         COUNT(*) FILTER (WHERE responded_at IS NOT NULL) AS responses,
         COUNT(*) AS sent,
         ROUND(AVG(score) FILTER (WHERE responded_at IS NOT NULL), 2) AS avg_score,
         COUNT(*) FILTER (WHERE category='promoter') AS promoters,
         COUNT(*) FILTER (WHERE category='passive')  AS passives,
         COUNT(*) FILTER (WHERE category='detractor') AS detractors,
         ROUND(
           (COUNT(*) FILTER (WHERE category='promoter') - COUNT(*) FILTER (WHERE category='detractor'))::numeric
           / NULLIF(COUNT(*) FILTER (WHERE responded_at IS NOT NULL), 0) * 100
         , 1) AS nps_score
       FROM nps_responses WHERE ${where2}`,
      params
    ),
    req.db.query(
      `SELECT c.name AS course_name, c.id AS course_id,
              COUNT(*) FILTER (WHERE n.responded_at IS NOT NULL) AS responses,
              ROUND(AVG(n.score) FILTER (WHERE n.responded_at IS NOT NULL), 2) AS avg_score,
              ROUND(
                (COUNT(*) FILTER (WHERE n.category='promoter') - COUNT(*) FILTER (WHERE n.category='detractor'))::numeric
                / NULLIF(COUNT(*) FILTER (WHERE n.responded_at IS NOT NULL), 0) * 100
              , 1) AS nps_score
       FROM nps_responses n
       LEFT JOIN courses c ON c.id = n.course_id
       WHERE ${where2}
       GROUP BY c.id, c.name
       ORDER BY nps_score DESC NULLS LAST`,
      params
    )
  ]);
  res.json({ ok: true, data: { overall: overall.rows[0], byCourse: byCourse.rows } });
});
router26.post("/send", ...guard22, async (req, res) => {
  const { lead_id, batch_id, course_id } = req.body;
  if (!lead_id) {
    res.status(400).json({ ok: false, message: "lead_id required" });
    return;
  }
  const lead = await req.db.query("SELECT full_name, phone FROM leads WHERE id=$1", [lead_id]);
  if (!lead.rows[0]) {
    res.status(404).json({ ok: false, message: "Lead not found" });
    return;
  }
  const row = await req.db.query(
    `INSERT INTO nps_responses (lead_id, batch_id, course_id)
     VALUES ($1, $2, $3) RETURNING *`,
    [lead_id, batch_id ?? null, course_id ?? null]
  );
  const { full_name, phone: phone2 } = lead.rows[0];
  const msg = `Hi ${full_name}, thank you for completing your course with us! \u{1F393}
On a scale of 0\u201310, how likely are you to recommend us to a friend?
Reply with your score (0-10) and any feedback.`;
  try {
    const waConfig = await integrationSettingsService.getConfig(req.db, "meta_whatsapp");
    await assertContactable(req.db, { phone: phone2 }, false);
    await whatsappService.sendText(phone2, msg, waConfig ?? void 0);
    logger_default.info({ leadId: lead_id }, "NPS survey sent");
  } catch (err) {
    logger_default.warn({ leadId: lead_id, err }, "NPS WhatsApp send failed");
  }
  res.status(201).json({ ok: true, data: row.rows[0] });
});
router26.post("/respond", async (req, res) => {
  const { phone: phone2, score, comment } = req.body;
  if (phone2 === void 0 || score === void 0) {
    res.status(400).json({ ok: false, message: "phone and score required" });
    return;
  }
  const sc = parseInt(String(score));
  if (isNaN(sc) || sc < 0 || sc > 10) {
    res.status(400).json({ ok: false, message: "score must be 0-10" });
    return;
  }
  const leadRow = await req.db?.query("SELECT id FROM leads WHERE phone=$1 LIMIT 1", [phone2]);
  if (!leadRow?.rows[0]) {
    res.status(404).json({ ok: false, message: "Lead not found" });
    return;
  }
  const leadId = leadRow.rows[0].id;
  const updated = await req.db.query(
    `UPDATE nps_responses SET score=$2, comment=$3, responded_at=now()
     WHERE lead_id=$1 AND responded_at IS NULL
     ORDER BY created_at DESC
     LIMIT 1
     RETURNING *`,
    [leadId, sc, comment ?? null]
  );
  const tenantId = req.tenantId;
  const db = req.db;
  if (tenantId && db && updated.rows[0]) {
    automationService.processEvent(db, tenantId, "nps_submitted", leadId, {
      score: sc
    }).catch(() => {
    });
  }
  res.json({ ok: true, data: updated.rows[0] ?? null });
});
router26.get("/:id", ...guard22, async (req, res) => {
  const row = await req.db.query(
    `SELECT n.*, l.full_name AS student_name, l.phone AS student_phone,
            c.name AS course_name, b.name AS batch_name
     FROM nps_responses n
     JOIN leads l ON l.id = n.lead_id
     LEFT JOIN courses c ON c.id = n.course_id
     LEFT JOIN batches b ON b.id = n.batch_id
     WHERE n.id = $1`,
    [req.params.id]
  );
  if (!row.rows[0]) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  res.json({ ok: true, data: row.rows[0] });
});
var nps_default = router26;

// server/multitenant/routes/broadcasts.ts
import { Router as Router27 } from "express";
init_auto();
init_audit();
init_logger();
var router27 = Router27();
var guard23 = [tenantFromHeader, authAndTenantGuard];
var staffGuard2 = [...guard23, requireRole("admin", "manager", "counsellor")];
router27.get("/", ...guard23, async (req, res) => {
  const rows = await req.db.query(
    `SELECT b.*, u.full_name AS created_by_name
     FROM broadcasts b
     LEFT JOIN users u ON u.id = b.created_by
     ORDER BY b.created_at DESC LIMIT 100`
  );
  res.json({ ok: true, data: rows.rows });
});
router27.post("/", ...guard23, async (req, res) => {
  const user = req.user;
  const { name, message_body, template_id, filters = {} } = req.body;
  if (!name || !message_body) {
    res.status(400).json({ ok: false, message: "name and message_body required" });
    return;
  }
  const { stage, courseId, batchId, source, assignedTo } = filters;
  const conds = ["l.phone IS NOT NULL AND l.phone != ''"];
  const params = [];
  let p = 1;
  if (stage) {
    conds.push(`l.stage = $${p++}`);
    params.push(stage);
  }
  if (courseId) {
    conds.push(`l.course_id = $${p++}`);
    params.push(courseId);
  }
  if (source) {
    conds.push(`l.source = $${p++}`);
    params.push(source);
  }
  if (assignedTo) {
    conds.push(`l.assigned_to = $${p++}`);
    params.push(assignedTo);
  }
  if (batchId) {
    conds.push(`EXISTS (SELECT 1 FROM enrollments e WHERE e.lead_id = l.id AND e.batch_id = $${p++})`);
    params.push(batchId);
  }
  const count = await req.db.query(
    `SELECT COUNT(*) FROM leads l WHERE ${conds.join(" AND ")}`,
    params
  );
  const row = await req.db.query(
    `INSERT INTO broadcasts (name, channel, message_body, template_id, filters, total_count, created_by)
     VALUES ($1,'whatsapp',$2,$3,$4,$5,$6) RETURNING *`,
    [
      name,
      message_body,
      template_id ?? null,
      JSON.stringify(filters),
      parseInt(count.rows[0].count),
      user.id
    ]
  );
  res.status(201).json({ ok: true, data: row.rows[0], preview: { recipientCount: parseInt(count.rows[0].count) } });
});
router27.post("/:id/send", ...staffGuard2, async (req, res) => {
  const bc = await req.db.query("SELECT * FROM broadcasts WHERE id=$1", [req.params.id]);
  if (!bc.rows[0]) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  const broadcast = bc.rows[0];
  if (!["draft", "failed"].includes(broadcast.status)) {
    res.status(400).json({ ok: false, message: `Cannot send broadcast in status: ${broadcast.status}` });
    return;
  }
  await req.db.query(
    "UPDATE broadcasts SET status='running', started_at=now() WHERE id=$1",
    [req.params.id]
  );
  await audit(req.db, await userActor(req.db, req.user.sub), "broadcast.started", "broadcast", String(req.params.id), {
    name: broadcast.name
  });
  res.json({ ok: true, message: "Broadcast started" });
  const filters = broadcast.filters;
  const { stage, courseId, batchId, source, assignedTo } = filters;
  const conds = ["l.phone IS NOT NULL AND l.phone != ''"];
  const params = [];
  let p = 1;
  if (stage) {
    conds.push(`l.stage = $${p++}`);
    params.push(stage);
  }
  if (courseId) {
    conds.push(`l.course_id = $${p++}`);
    params.push(courseId);
  }
  if (source) {
    conds.push(`l.source = $${p++}`);
    params.push(source);
  }
  if (assignedTo) {
    conds.push(`l.assigned_to = $${p++}`);
    params.push(assignedTo);
  }
  if (batchId) {
    conds.push(`EXISTS (SELECT 1 FROM enrollments e WHERE e.lead_id = l.id AND e.batch_id = $${p++})`);
    params.push(batchId);
  }
  const leads2 = await req.db.query(
    `SELECT l.id, l.phone, l.full_name FROM leads l WHERE ${conds.join(" AND ")}`,
    params
  );
  if (leads2.rows.length) {
    const vals = leads2.rows.map(
      (_, i) => `($1,$${i * 2 + 2},$${i * 2 + 3})`
    ).join(",");
    const rParams = [req.params.id];
    leads2.rows.forEach((l) => {
      rParams.push(l.id, l.phone);
    });
    await req.db.query(
      `INSERT INTO broadcast_recipients (broadcast_id, lead_id, phone)
       VALUES ${vals} ON CONFLICT DO NOTHING`,
      rParams
    );
  }
  let sent = 0, failed = 0;
  for (const lead of leads2.rows) {
    try {
      const result = await sendAutomated(req.db, req.tenantId, {
        leadId: lead.id,
        origin: "broadcast",
        body: broadcast.message_body,
        templateId: broadcast.template_id ?? void 0
      });
      if (result.status === "failed" || result.status === "skipped") throw new Error(result.reason);
      await req.db.query(
        "UPDATE broadcast_recipients SET status='sent', sent_at=now() WHERE broadcast_id=$1 AND lead_id=$2",
        [req.params.id, lead.id]
      );
      sent++;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      await req.db.query(
        "UPDATE broadcast_recipients SET status='failed', error_msg=$3 WHERE broadcast_id=$1 AND lead_id=$2",
        [req.params.id, lead.id, errMsg]
      );
      failed++;
      logger_default.warn({ broadcastId: req.params.id, leadId: lead.id, err }, "Broadcast send failed");
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  await req.db.query(
    `UPDATE broadcasts SET status='completed', completed_at=now(),
     sent_count=$2, failed_count=$3, total_count=$4 WHERE id=$1`,
    [req.params.id, sent, failed, sent + failed]
  );
  logger_default.info({ broadcastId: req.params.id, sent, failed }, "Broadcast completed");
});
router27.get("/:id", ...guard23, async (req, res) => {
  const [bc, recipients] = await Promise.all([
    req.db.query(
      `SELECT b.*, u.full_name AS created_by_name
       FROM broadcasts b LEFT JOIN users u ON u.id = b.created_by
       WHERE b.id=$1`,
      [req.params.id]
    ),
    req.db.query(
      `SELECT br.*, l.full_name AS lead_name
       FROM broadcast_recipients br
       JOIN leads l ON l.id = br.lead_id
       WHERE br.broadcast_id=$1
       ORDER BY br.status, br.sent_at DESC LIMIT 200`,
      [req.params.id]
    )
  ]);
  if (!bc.rows[0]) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  res.json({ ok: true, data: { ...bc.rows[0], recipients: recipients.rows } });
});
router27.delete("/:id", ...guard23, async (req, res) => {
  await req.db.query("DELETE FROM broadcasts WHERE id=$1 AND status='draft'", [req.params.id]);
  res.json({ ok: true });
});
var broadcasts_default = router27;

// server/multitenant/routes/publicEnquiry.ts
init_dbPool();
init_registry();
init_logger();
import { Router as Router28 } from "express";
var router28 = Router28();
router28.post("/", async (req, res) => {
  const { name, phone: phone2, email, course, message } = req.body;
  if (!name?.trim() || !phone2?.trim()) {
    res.status(400).json({ ok: false, error: "Name and phone are required" });
    return;
  }
  const digits = phone2.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) {
    res.status(400).json({ ok: false, error: "Enter a valid phone number (7\u201315 digits)" });
    return;
  }
  try {
    const db = await getPool(TENANT_ID);
    const notes = [
      course?.trim() ? `Interested in: ${course.trim()}` : null,
      message?.trim() ? `Message: ${message.trim()}` : null
    ].filter(Boolean).join(" | ") || null;
    let leadId = (await findLeadsByPhone(db, phone2))[0] ?? null;
    try {
      if (!leadId) {
        const created = await leadService.create(db, TENANT_ID, {
          fullName: name.trim(),
          phone: phone2.trim(),
          email: email?.trim() || void 0,
          source: "website"
        });
        leadId = created.lead.id;
      }
      await db.query(
        `UPDATE leads SET objection_notes = concat_ws(' | ', objection_notes, $2::text),
           consent_status = CASE WHEN opt_out THEN consent_status ELSE 'opted_in' END,
           consent_source = 'website enquiry form', consent_at = now() WHERE id = $1`,
        [leadId, notes]
      );
    } catch (err) {
      logger_default.warn({ err }, "Could not create or update the lead for a website enquiry");
    }
    await db.query(
      `INSERT INTO public_enquiries (name, phone, email, course, message, lead_id)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [name.trim(), phone2.trim(), email?.trim() || null, course?.trim() || null, message?.trim() || null, leadId]
    );
    logger_default.info({ name: name.trim(), phone: phone2.trim(), course }, "Website enquiry saved");
    res.json({ ok: true, message: "Enquiry received! We will contact you within 24 hours." });
  } catch (err) {
    logger_default.error(err, "Failed to save website enquiry");
    res.status(500).json({ ok: false, error: "Failed to save enquiry. Please try again." });
  }
});
var publicEnquiry_default = router28;

// server/multitenant/routes/enquiries.ts
import { Router as Router29 } from "express";
var router29 = Router29();
var guard24 = [tenantFromHeader, authAndTenantGuard];
router29.get("/", ...guard24, async (req, res) => {
  const { status, limit = "100", offset = "0" } = req.query;
  const params = [];
  const conditions = [];
  if (status) {
    params.push(status);
    conditions.push(`status = $${params.length}`);
  }
  const where2 = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  params.push(Number(limit), Number(offset));
  const result = await req.db.query(
    `SELECT e.id, e.name, e.phone, e.email, e.course, e.message, e.status, e.lead_id, e.created_at,
            u.id   AS assigned_to_id,
            u.full_name AS assigned_to_name
     FROM public_enquiries e
     LEFT JOIN leads l ON l.id = e.lead_id
     LEFT JOIN users u ON u.id = l.assigned_to
     ${where2}
     ORDER BY e.created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  res.json({ ok: true, data: result.rows });
});
router29.patch("/:id/status", ...guard24, async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  const valid = ["new", "contacted", "converted", "closed"];
  if (!valid.includes(status)) {
    res.status(400).json({ ok: false, message: "Invalid status" });
    return;
  }
  await req.db.query(
    "UPDATE public_enquiries SET status = $1 WHERE id = $2",
    [status, id]
  );
  res.json({ ok: true });
});
var enquiries_default = router29;

// server/multitenant/routes/pipelineStages.ts
import { Router as Router30 } from "express";
var router30 = Router30();
var guard25 = [tenantFromHeader, authAndTenantGuard];
var adminGuard3 = [...guard25, requireRole("admin")];
var KEY_RE = /^[a-z][a-z0-9_]{1,49}$/;
router30.get("/", ...guard25, async (req, res) => {
  const result = await req.db.query(
    "SELECT * FROM pipeline_stages WHERE is_active = true ORDER BY sort_order, label"
  );
  res.json({ ok: true, data: result.rows });
});
router30.post("/", ...adminGuard3, async (req, res) => {
  const { key, label, sortOrder, isWon, isLost, color } = req.body;
  if (!key || !label) {
    res.status(400).json({ ok: false, message: "key, label required" });
    return;
  }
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
  } catch (err) {
    if (err?.code === "23505") {
      res.status(409).json({ ok: false, message: "Stage key already exists" });
      return;
    }
    throw err;
  }
});
router30.patch("/:id", ...adminGuard3, async (req, res) => {
  const { label, sortOrder, isWon, isLost, color, isActive } = req.body;
  const sets = [];
  const params = [req.params["id"]];
  let p = 2;
  if (label !== void 0) {
    sets.push(`label = $${p++}`);
    params.push(label);
  }
  if (sortOrder !== void 0) {
    sets.push(`sort_order = $${p++}`);
    params.push(sortOrder);
  }
  if (isWon !== void 0) {
    sets.push(`is_won = $${p++}`);
    params.push(isWon);
  }
  if (isLost !== void 0) {
    sets.push(`is_lost = $${p++}`);
    params.push(isLost);
  }
  if (color !== void 0) {
    sets.push(`color = $${p++}`);
    params.push(color);
  }
  if (isActive !== void 0) {
    sets.push(`is_active = $${p++}`);
    params.push(isActive);
  }
  if (!sets.length) {
    res.json({ ok: true });
    return;
  }
  const result = await req.db.query(
    `UPDATE pipeline_stages SET ${sets.join(", ")} WHERE id = $1 RETURNING *`,
    params
  );
  res.json({ ok: true, data: result.rows[0] });
});
router30.delete("/:id", ...adminGuard3, async (req, res) => {
  const stage = await req.db.query("SELECT key FROM pipeline_stages WHERE id = $1", [req.params["id"]]);
  if (!stage.rows[0]) {
    res.status(404).json({ ok: false, message: "Stage not found" });
    return;
  }
  const inUse = await req.db.query("SELECT COUNT(*)::int AS c FROM leads WHERE stage = $1", [stage.rows[0].key]);
  if (inUse.rows[0].c > 0) {
    await req.db.query("UPDATE pipeline_stages SET is_active = false WHERE id = $1", [req.params["id"]]);
    res.json({ ok: true, archived: true, message: "Stage archived (leads reference it)" });
    return;
  }
  await req.db.query("DELETE FROM pipeline_stages WHERE id = $1", [req.params["id"]]);
  res.json({ ok: true, deleted: true });
});
var pipelineStages_default = router30;

// server/multitenant/routes/customFields.ts
import { Router as Router31 } from "express";
var router31 = Router31();
var guard26 = [tenantFromHeader, authAndTenantGuard];
var adminGuard4 = [...guard26, requireRole("admin")];
var KEY_RE2 = /^[a-z][a-z0-9_]{1,99}$/;
var FIELD_TYPES = /* @__PURE__ */ new Set(["text", "number", "select", "date", "boolean"]);
router31.get("/", ...guard26, async (req, res) => {
  const result = await req.db.query(
    "SELECT * FROM custom_field_defs WHERE is_active = true ORDER BY sort_order, label"
  );
  res.json({ ok: true, data: result.rows });
});
router31.post("/", ...adminGuard4, async (req, res) => {
  const { key, label, fieldType, options, sortOrder } = req.body;
  if (!key || !label) {
    res.status(400).json({ ok: false, message: "key, label required" });
    return;
  }
  if (!KEY_RE2.test(key)) {
    res.status(400).json({ ok: false, message: "key must be lowercase letters/digits/underscores, starting with a letter" });
    return;
  }
  const type = fieldType ?? "text";
  if (!FIELD_TYPES.has(type)) {
    res.status(400).json({ ok: false, message: "Invalid fieldType" });
    return;
  }
  try {
    const result = await req.db.query(
      `INSERT INTO custom_field_defs (key, label, field_type, options, sort_order)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [key, label, type, options ? JSON.stringify(options) : null, sortOrder ?? 0]
    );
    res.status(201).json({ ok: true, data: result.rows[0] });
  } catch (err) {
    if (err?.code === "23505") {
      res.status(409).json({ ok: false, message: "Field key already exists" });
      return;
    }
    throw err;
  }
});
router31.patch("/:id", ...adminGuard4, async (req, res) => {
  const { label, fieldType, options, sortOrder, isActive } = req.body;
  if (fieldType !== void 0 && !FIELD_TYPES.has(fieldType)) {
    res.status(400).json({ ok: false, message: "Invalid fieldType" });
    return;
  }
  const sets = [];
  const params = [req.params["id"]];
  let p = 2;
  if (label !== void 0) {
    sets.push(`label = $${p++}`);
    params.push(label);
  }
  if (fieldType !== void 0) {
    sets.push(`field_type = $${p++}`);
    params.push(fieldType);
  }
  if (options !== void 0) {
    sets.push(`options = $${p++}`);
    params.push(JSON.stringify(options));
  }
  if (sortOrder !== void 0) {
    sets.push(`sort_order = $${p++}`);
    params.push(sortOrder);
  }
  if (isActive !== void 0) {
    sets.push(`is_active = $${p++}`);
    params.push(isActive);
  }
  if (!sets.length) {
    res.json({ ok: true });
    return;
  }
  const result = await req.db.query(
    `UPDATE custom_field_defs SET ${sets.join(", ")} WHERE id = $1 RETURNING *`,
    params
  );
  res.json({ ok: true, data: result.rows[0] });
});
router31.delete("/:id", ...adminGuard4, async (req, res) => {
  await req.db.query("UPDATE custom_field_defs SET is_active = false WHERE id = $1", [req.params["id"]]);
  res.json({ ok: true, deleted: true });
});
var customFields_default = router31;

// server/multitenant/routes/integrations.ts
import { Router as Router32 } from "express";
init_integrationSettingsService();
init_crypto();
var router32 = Router32();
var adminGuard5 = [tenantFromHeader, authAndTenantGuard, requireRole("admin")];
function isValidProvider(p) {
  return Object.prototype.hasOwnProperty.call(PROVIDER_SCHEMAS, p);
}
router32.get("/", ...adminGuard5, async (req, res) => {
  const data = await integrationSettingsService.listStatus(req.db);
  res.json({ ok: true, data });
});
router32.get("/:provider", ...adminGuard5, async (req, res) => {
  const provider = req.params["provider"];
  if (!isValidProvider(provider)) {
    res.status(404).json({ ok: false, message: "Unknown provider" });
    return;
  }
  const masked = await integrationSettingsService.getMasked(req.db, provider);
  res.json({ ok: true, data: masked });
});
router32.put("/:provider", ...adminGuard5, async (req, res) => {
  const provider = req.params["provider"];
  if (!isValidProvider(provider)) {
    res.status(404).json({ ok: false, message: "Unknown provider" });
    return;
  }
  if (!isCredentialEncryptionEnabled()) {
    res.status(400).json({ ok: false, message: "Server is missing CREDENTIAL_ENCRYPTION_KEY \u2014 ask your administrator to configure it before saving credentials here" });
    return;
  }
  const schema2 = PROVIDER_SCHEMAS[provider];
  const body = req.body;
  const missing = schema2.filter((f) => f.required && !String(body[f.name] ?? "").trim()).map((f) => f.label);
  if (missing.length) {
    res.status(400).json({ ok: false, message: `Missing required field(s): ${missing.join(", ")}` });
    return;
  }
  const config2 = Object.fromEntries(schema2.map((f) => [f.name, String(body[f.name] ?? "")]));
  await integrationSettingsService.upsertConfig(req.db, provider, config2, req.user.sub);
  res.json({ ok: true });
});
router32.delete("/:provider", ...adminGuard5, async (req, res) => {
  const provider = req.params["provider"];
  if (!isValidProvider(provider)) {
    res.status(404).json({ ok: false, message: "Unknown provider" });
    return;
  }
  await integrationSettingsService.remove(req.db, provider);
  res.json({ ok: true });
});
router32.post("/:provider/test", ...adminGuard5, async (req, res) => {
  const provider = req.params["provider"];
  if (!isValidProvider(provider)) {
    res.status(404).json({ ok: false, message: "Unknown provider" });
    return;
  }
  const body = req.body;
  const hasBodyValues = Object.values(body ?? {}).some((v) => String(v ?? "").trim());
  const config2 = hasBodyValues ? body : await integrationSettingsService.getConfig(req.db, provider);
  if (!config2) {
    res.json({ ok: false, message: "No credentials to test \u2014 save or enter values first" });
    return;
  }
  const result = await integrationSettingsService.testConnection(provider, config2);
  res.json({ ok: result.ok, message: result.message });
});
var integrations_default = router32;

// server/multitenant/routes/webhookSubscriptions.ts
import { Router as Router33 } from "express";
import crypto11 from "crypto";
init_webhookQueue();
init_events();
var router33 = Router33();
var guard27 = [tenantFromHeader, authAndTenantGuard];
var adminGuard6 = [...guard27, requireRole("admin")];
var WEBHOOK_EVENT_TYPES = [
  ...OUTREACH_EVENTS,
  "lead_created",
  "lead_stage_changed",
  "lead_assigned",
  "lead_source_changed",
  "no_response_24h",
  "no_response_48h",
  "demo_scheduled",
  "demo_completed",
  "payment_link_sent",
  "payment_pending_24h",
  "payment_received",
  "task_overdue",
  "sla_breach",
  "lead_re_entered_pipeline",
  "enrollment_completed",
  "batch_assigned",
  "nps_submitted",
  "automation_rule_webhook"
];
function generateSecret() {
  return crypto11.randomBytes(32).toString("hex");
}
router33.get("/", ...guard27, async (req, res) => {
  const result = await req.db.query(
    `SELECT ws.*, u.full_name AS created_by_name,
            (SELECT COUNT(*) FROM webhook_deliveries d WHERE d.subscription_id = ws.id) AS delivery_count,
            (SELECT COUNT(*) FROM webhook_deliveries d WHERE d.subscription_id = ws.id AND d.status='failed') AS failed_count
     FROM webhook_subscriptions ws LEFT JOIN users u ON ws.created_by = u.id
     ORDER BY ws.created_at DESC`
  );
  res.json({ ok: true, data: result.rows.map(({ secret: _secret, ...row }) => row) });
});
router33.post("/", ...adminGuard6, async (req, res) => {
  const { name, targetUrl, eventTypes } = req.body;
  if (!name?.trim() || !targetUrl?.trim() || !eventTypes?.length) {
    res.status(400).json({ ok: false, message: "name, targetUrl, eventTypes required" });
    return;
  }
  try {
    new URL(targetUrl);
  } catch {
    res.status(400).json({ ok: false, message: "targetUrl must be a valid URL" });
    return;
  }
  const invalid = eventTypes.filter((e) => !WEBHOOK_EVENT_TYPES.includes(e));
  if (invalid.length) {
    res.status(400).json({ ok: false, message: `Unknown event type(s): ${invalid.join(", ")}` });
    return;
  }
  const secret = generateSecret();
  const result = await req.db.query(
    `INSERT INTO webhook_subscriptions (name, target_url, event_types, secret, created_by)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [name.trim(), targetUrl.trim(), eventTypes, secret, req.user.sub]
  );
  res.status(201).json({ ok: true, data: result.rows[0] });
});
router33.patch("/:id", ...adminGuard6, async (req, res) => {
  const { name, targetUrl, eventTypes, isActive } = req.body;
  const sets = [];
  const params = [req.params["id"]];
  let p = 2;
  if (name !== void 0) {
    sets.push(`name = $${p++}`);
    params.push(name);
  }
  if (targetUrl !== void 0) {
    sets.push(`target_url = $${p++}`);
    params.push(targetUrl);
  }
  if (eventTypes !== void 0) {
    sets.push(`event_types = $${p++}`);
    params.push(eventTypes);
  }
  if (isActive !== void 0) {
    sets.push(`is_active = $${p++}`);
    params.push(isActive);
  }
  if (!sets.length) {
    res.json({ ok: true });
    return;
  }
  const result = await req.db.query(
    `UPDATE webhook_subscriptions SET ${sets.join(", ")} WHERE id = $1 RETURNING *`,
    params
  );
  const { secret: _secret, ...row } = result.rows[0] ?? {};
  res.json({ ok: true, data: row });
});
router33.post("/:id/regenerate-secret", ...adminGuard6, async (req, res) => {
  const secret = generateSecret();
  const result = await req.db.query(
    "UPDATE webhook_subscriptions SET secret = $2 WHERE id = $1 RETURNING id, secret",
    [req.params["id"], secret]
  );
  if (!result.rows[0]) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  res.json({ ok: true, data: result.rows[0] });
});
router33.delete("/:id", ...adminGuard6, async (req, res) => {
  await req.db.query("DELETE FROM webhook_subscriptions WHERE id = $1", [req.params["id"]]);
  res.json({ ok: true, deleted: true });
});
router33.get("/:id/deliveries", ...guard27, async (req, res) => {
  const limit = Math.min(parseInt(String(req.query["limit"] ?? "50")), 200);
  const result = await req.db.query(
    `SELECT id, event_type, status, response_status, response_body, attempt, created_at, delivered_at
     FROM webhook_deliveries WHERE subscription_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [req.params["id"], limit]
  );
  res.json({ ok: true, data: result.rows });
});
router33.post("/:id/test", ...adminGuard6, async (req, res) => {
  const sub = await req.db.query("SELECT * FROM webhook_subscriptions WHERE id = $1", [req.params["id"]]);
  if (!sub.rows[0]) {
    res.status(404).json({ ok: false, message: "Not found" });
    return;
  }
  const eventType = sub.rows[0].event_types[0] ?? "lead_created";
  const payload = { test: true, message: "This is a test delivery from your CRM", triggeredAt: (/* @__PURE__ */ new Date()).toISOString() };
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
    payload
  });
  res.json({ ok: true, data: { deliveryId: delivery.rows[0].id } });
});
var webhookSubscriptions_default = router33;

// server/multitenant/routes/apiKeys.ts
import { Router as Router34 } from "express";
init_stages();
init_audit();
var router34 = Router34();
var adminGuard7 = [tenantFromHeader, authAndTenantGuard, requireRole("admin")];
router34.get("/", ...adminGuard7, async (req, res) => {
  const result = await req.db.query(
    `SELECT ak.id, ak.label, ak.key_preview, ak.scopes, ak.is_active, ak.created_at, ak.last_used_at,
            u.full_name AS created_by_name
     FROM api_keys ak LEFT JOIN users u ON ak.created_by = u.id
     ORDER BY ak.created_at DESC`
  );
  res.json({ ok: true, data: result.rows });
});
router34.post("/", ...adminGuard7, async (req, res) => {
  const { label, scopes } = req.body;
  if (!label?.trim()) {
    res.status(400).json({ ok: false, message: "label required" });
    return;
  }
  if (scopes && (!Array.isArray(scopes) || !scopes.length || scopes.some((s) => !API_SCOPES.includes(s)))) {
    res.status(400).json({ ok: false, message: `scopes must be a non-empty list from: ${API_SCOPES.join(", ")}` });
    return;
  }
  await enableOutreach(req.db);
  const { key, hash, preview: preview2 } = generateApiKey(req.tenantId);
  const result = await req.db.query(
    `INSERT INTO api_keys (label, key_hash, key_preview, scopes, created_by)
     VALUES ($1,$2,$3,$4,$5) RETURNING id, label, key_preview, scopes, created_at`,
    [label.trim(), hash, preview2, scopes ?? [...DEFAULT_SCOPES], req.user.sub]
  );
  await audit(
    req.db,
    await userActor(req.db, req.user.sub),
    "api_key.created",
    "api_key",
    result.rows[0].id,
    { label: result.rows[0].label, scopes: result.rows[0].scopes }
  );
  res.status(201).json({ ok: true, data: { ...result.rows[0], key } });
});
router34.patch("/:id", ...adminGuard7, async (req, res) => {
  const { isActive } = req.body;
  if (isActive === void 0) {
    res.json({ ok: true });
    return;
  }
  await req.db.query("UPDATE api_keys SET is_active = $2 WHERE id = $1", [req.params["id"], isActive]);
  await audit(req.db, await userActor(req.db, req.user.sub), isActive ? "api_key.restored" : "api_key.revoked", "api_key", req.params["id"]);
  res.json({ ok: true });
});
router34.delete("/:id", ...adminGuard7, async (req, res) => {
  await req.db.query("DELETE FROM api_keys WHERE id = $1", [req.params["id"]]);
  await audit(req.db, await userActor(req.db, req.user.sub), "api_key.deleted", "api_key", req.params["id"]);
  res.json({ ok: true, deleted: true });
});
var apiKeys_default = router34;

// server/multitenant/routes/v1/index.ts
init_auto();
import { Router as Router35 } from "express";
import { z as z7, ZodError } from "zod";

// server/multitenant/auth/v1Auth.ts
init_dbPool();
init_registry();
import crypto12 from "crypto";
import rateLimit2 from "express-rate-limit";
init_util();
init_env();
var requireHttps = (req, _res, next) => {
  const local = ["localhost", "127.0.0.1", "::1"].includes(req.hostname);
  if (env.NODE_ENV === "production" && !req.secure && !local) return next(new ApiError(403, "HTTPS_REQUIRED", "Use HTTPS"));
  next();
};
var authFailureLimit = rateLimit2({
  windowMs: 15 * 6e4,
  max: 30,
  skipSuccessfulRequests: true,
  requestWasSuccessful: (_req, res) => res.statusCode !== 401,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, code: "RATE_LIMITED", message: "Too many failed authentication attempts" }
});
var keyRateLimit = rateLimit2({
  windowMs: 6e4,
  max: 120,
  keyGenerator: (req) => req.actor.id,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, code: "RATE_LIMITED", message: "Rate limit is 120 requests per minute" }
});
async function authenticate(req, _res, next) {
  try {
    const bearer = req.headers["authorization"]?.match(/^Bearer\s+(\S+)$/i)?.[1];
    const key = bearer ?? req.headers["x-api-key"];
    if (!key) throw new ApiError(401, "MISSING_API_KEY", "Send Authorization: Bearer <API_KEY>");
    const invalid = new ApiError(401, "INVALID_API_KEY", "Invalid or revoked API key");
    const db = await getPool(TENANT_ID);
    const verified = await apiKeyService.verify(db, key);
    if (!verified) throw invalid;
    req.tenantId = TENANT_ID;
    req.db = db;
    req.scopes = verified.scopes;
    req.actor = { type: "api_key", id: verified.id, name: verified.label };
    next();
  } catch (err) {
    next(err);
  }
}
function requireScope(scope) {
  return (req, _res, next) => {
    if (!req.scopes.includes(scope)) return next(new ApiError(403, "MISSING_SCOPE", `API key lacks scope: ${scope}`));
    next();
  };
}
function idempotent(required = false) {
  return async (req, res, next) => {
    try {
      const key = req.headers["idempotency-key"]?.trim();
      if (!key) {
        if (required) throw new ApiError(400, "IDEMPOTENCY_KEY_REQUIRED", "Idempotency-Key header is required");
        return next();
      }
      if (key.length > 200) throw new ApiError(400, "INVALID_IDEMPOTENCY_KEY", "Idempotency-Key is too long");
      const actorId = req.actor.id;
      const hash = crypto12.createHash("sha256").update(`${req.method} ${req.originalUrl} ${JSON.stringify(req.body ?? {})}`).digest("hex");
      const claimed = await req.db.query(
        "INSERT INTO idempotency_keys (actor_id, key, request_hash) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING key",
        [actorId, key, hash]
      );
      if (!claimed.rows[0]) {
        const prior = (await req.db.query("SELECT * FROM idempotency_keys WHERE actor_id=$1 AND key=$2", [actorId, key])).rows[0];
        if (prior && prior.request_hash !== hash) {
          throw new ApiError(422, "IDEMPOTENCY_KEY_REUSED", "Idempotency-Key was used for a different request");
        }
        if (!prior?.status_code) throw new ApiError(409, "REQUEST_IN_PROGRESS", "The first request with this key is still running");
        res.setHeader("Idempotent-Replay", "true");
        res.status(prior.status_code).json(prior.response);
        return;
      }
      const json = res.json.bind(res);
      res.json = (body) => {
        res.json = json;
        const save = res.statusCode < 300 ? req.db.query(
          "UPDATE idempotency_keys SET status_code=$3, response=$4 WHERE actor_id=$1 AND key=$2",
          [actorId, key, res.statusCode, JSON.stringify(body)]
        ) : req.db.query("DELETE FROM idempotency_keys WHERE actor_id=$1 AND key=$2", [actorId, key]);
        void save.catch(() => {
        }).then(() => json(body));
        return res;
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

// server/multitenant/routes/v1/index.ts
init_util();
init_audit();
init_stages();
init_events();
init_leadApiService();
init_messageService();
init_templates();

// server/multitenant/routes/v1/openapi.ts
var LEAD_BODY = {
  company_name: "string",
  contact_name: "string",
  phone: "string",
  whatsapp_number: "string",
  email: "string",
  city: "string",
  address: "string",
  product_interest: "string",
  lead_source: "string",
  priority: "high|medium|low",
  stage: "new_lead|contacted|replied|demo_booked|demo_done|quotation_sent|won|lost|not_interested|do_not_contact",
  tags: "array",
  current_software: "string",
  counters_or_billing_systems: "string",
  main_problem: "string",
  demo_at: "date-time",
  quotation_amount: "number",
  next_follow_up_at: "date-time",
  do_not_contact: "boolean",
  opt_out: "boolean",
  notes: "string",
  source_url: "string",
  assigned_to: "string",
  is_test: "boolean"
};
var OPS = [
  ["get", "/health", "Service status, version, test mode and provider status", null],
  ["get", "/leads", "List leads", "leads:read", null, ["stage", "product_interest", "city", "priority", "tag", "search", "updated_after", "page", "limit"]],
  ["post", "/leads", "Create a lead (409 with existing_lead_id on duplicate)", "leads:write", LEAD_BODY],
  ["post", "/leads/import", "Bulk import up to 500 leads; never sends messages", "leads:write", { leads: "array", update_existing: "boolean" }],
  ["get", "/leads/{lead_id}", "Lead with activities, messages, replies and open tasks", "leads:read"],
  ["patch", "/leads/{lead_id}", "Update a lead", "leads:write", LEAD_BODY],
  ["post", "/leads/{lead_id}/activities", "Add an activity", "activities:write", { type: "note|call|whatsapp_reply|email_reply|demo|quotation|stage_change|follow_up", title: "string", description: "string", occurred_at: "date-time", created_by: "string" }],
  ["post", "/leads/{lead_id}/tasks", "Create a follow-up task", "tasks:write", { title: "string", description: "string", due_at: "date-time", assigned_to: "string", priority: "low|medium|high|urgent", status: "pending|in_progress|done|overdue|cancelled" }],
  ["get", "/tasks", "List tasks", "leads:read", null, ["status", "assigned_to", "due_before", "due_after", "lead_id", "page", "limit"]],
  ["patch", "/tasks/{task_id}", "Update a task", "tasks:write", { status: "pending|in_progress|done|overdue|cancelled", due_at: "date-time", assigned_to: "string", notes: "string" }],
  ["post", "/leads/{lead_id}/messages/draft", "Draft a message (status pending_approval, nothing is sent)", "messages:draft", { channel: "whatsapp|sms|email", template_name: "string", template_variables: "array", language: "string", subject: "string", body: "string", scheduled_for: "date-time" }],
  ["get", "/messages", "List messages", "leads:read", null, ["lead_id", "channel", "status", "created_after", "page", "limit"]],
  ["post", "/messages/{message_id}/approve", "Approve a draft; sends only with send_now=true", "messages:approve", { send_now: "boolean", content_hash: "string" }],
  ["post", "/messages/{message_id}/send", "Send an approved message; Idempotency-Key required", "messages:send_approved"],
  ["post", "/messages/{message_id}/cancel", "Cancel a pending or approved message", "messages:draft"],
  ["get", "/templates", "List message templates and their Meta approval status", "leads:read", null, ["approval_status", "channel", "search", "page", "limit"]],
  ["get", "/templates/{template_id}", "Get a single template and its approval status", "leads:read"],
  ["post", "/templates", "Save a template as a draft in the CRM for admin review and Meta submission", "messages:draft", { name: "string", meta_name: "string", channel: "whatsapp|sms|email", language: "string", category: "MARKETING|UTILITY", header: "string", body: "string", footer: "string", subject: "string", trigger_event: "string" }]
];
function schema(type) {
  if (type === "date-time") return { type: "string", format: "date-time" };
  if (type === "array") return { type: "array", items: {} };
  if (["string", "number", "boolean"].includes(type)) return { type };
  return { type: "string", enum: type.split("|") };
}
var paths = {};
for (const [method, path4, summary, scope, body, query] of OPS) {
  const takesKey = method === "post" && !/approve|cancel/.test(path4);
  const params = [
    ...[...path4.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: "path", required: true, schema: { type: "string", format: "uuid" } })),
    ...(query ?? []).map((name) => ({ name, in: "query", required: false, schema: { type: "string" } })),
    ...takesKey ? [{ name: "Idempotency-Key", in: "header", required: path4.endsWith("/send"), schema: { type: "string" } }] : []
  ];
  (paths[path4] ??= {})[method] = {
    summary,
    description: scope ? `Requires scope \`${scope}\`.` : "Any valid API key.",
    parameters: params,
    ...body && {
      requestBody: {
        content: { "application/json": { schema: { type: "object", properties: Object.fromEntries(Object.entries(body).map(([k, t]) => [k, schema(t)])) } } }
      }
    },
    responses: {
      "200": { description: "{ ok: true, data }" },
      default: { description: "{ ok: false, code, message, errors? }" }
    }
  };
}
var openapi = {
  openapi: "3.0.3",
  info: { title: "Aadhirai CRM API", version: "1.0.0", description: "Dates are ISO 8601 with timezone (business timezone Asia/Kolkata). Numbers are E.164." },
  servers: [{ url: "/api/v1" }],
  security: [{ apiKey: [] }],
  components: { securitySchemes: { apiKey: { type: "http", scheme: "bearer" } } },
  paths
};

// server/multitenant/routes/v1/index.ts
init_logger();
var API_VERSION = "1.0.0";
var router35 = Router35();
router35.use(requireHttps);
router35.get("/openapi.json", (_req, res) => {
  res.json(openapi);
});
router35.use(authFailureLimit, authenticate, keyRateLimit);
var h = (fn) => (req, res, next) => {
  fn(req, res).catch(next);
};
var uuid2 = (value, what) => {
  if (!z7.string().uuid().safeParse(value).success) throw new ApiError(404, `${what.toUpperCase()}_NOT_FOUND`, `${what} not found`);
  return value;
};
var paging = {
  page: z7.coerce.number().int().min(1).default(1),
  limit: z7.coerce.number().int().min(1).max(200).default(50)
};
function where(filters) {
  const params = [];
  const parts = [];
  for (const [sql, value] of filters) {
    if (value === void 0) continue;
    params.push(value);
    parts.push(sql.split("?").join(`$${params.length}`));
  }
  return { sql: parts.length ? `WHERE ${parts.join(" AND ")}` : "", params };
}
async function page(req, table, w, order, q) {
  const n = w.params.length;
  const [rows, count] = await Promise.all([
    req.db.query(
      `SELECT * FROM ${table} ${w.sql} ORDER BY ${order} LIMIT $${n + 1} OFFSET $${n + 2}`,
      [...w.params, q.limit, (q.page - 1) * q.limit]
    ),
    req.db.query(`SELECT COUNT(*)::int AS n FROM ${table} ${w.sql}`, w.params)
  ]);
  return { rows: rows.rows, meta: { total: count.rows[0].n, page: q.page, limit: q.limit } };
}
var serializeTask = (t) => ({
  task_id: t.id,
  lead_id: t.lead_id,
  title: t.title,
  description: t.description,
  due_at: iso(t.due_at),
  assigned_to: t.assigned_to,
  priority: t.priority,
  status: t.status,
  notes: t.outcome,
  completed_at: iso(t.completed_at),
  created_at: iso(t.created_at)
});
var serializeActivity = (a) => ({
  activity_id: a.id,
  lead_id: a.lead_id,
  type: a.type,
  title: a.title,
  description: a.description,
  occurred_at: iso(a.occurred_at),
  created_by: a.created_by,
  created_at: iso(a.created_at)
});
var serializeTemplate = (t) => ({
  template_id: t.id,
  name: t.name,
  meta_name: t.meta_template_name ?? t.wa_template_name ?? null,
  channel: t.channel,
  language: t.meta_language ?? "en",
  category: t.meta_category ?? null,
  header: t.meta_header ?? null,
  body: t.body,
  footer: t.meta_footer ?? null,
  subject: t.subject ?? null,
  variables: variableNames(t.body),
  approval_status: t.approval_status,
  rejection_reason: t.rejection_reason ?? null,
  meta_template_id: t.meta_template_id ?? null,
  is_active: Boolean(t.is_active),
  submitted_at: iso(t.submitted_at),
  approved_at: iso(t.approved_at),
  created_at: iso(t.created_at)
});
async function requireLead(req) {
  const id = uuid2(req.params["id"], "Lead");
  const lead = (await req.db.query("SELECT * FROM leads WHERE id=$1", [id])).rows[0];
  if (!lead) throw new ApiError(404, "LEAD_NOT_FOUND", "Lead not found");
  return lead;
}
router35.get("/health", h(async (req, res) => {
  const settings = await getSettings(req.db);
  res.json({
    ok: true,
    status: "ok",
    version: API_VERSION,
    time: iso(/* @__PURE__ */ new Date()),
    test_mode: settings.test_mode,
    sending_enabled: settings.sending_enabled,
    providers: await providerStatus(req.db)
  });
}));
var leadListSchema = z7.object({
  ...paging,
  stage: z7.string().optional(),
  product_interest: z7.string().optional(),
  city: z7.string().optional(),
  priority: z7.enum(["high", "medium", "low"]).optional(),
  tag: z7.string().optional(),
  search: z7.string().optional(),
  updated_after: dateTime.optional()
});
router35.get("/leads", requireScope("leads:read"), h(async (req, res) => {
  const q = leadListSchema.parse(req.query);
  const w = where([
    ["stage = ?", q.stage ? toStageKey(q.stage) : void 0],
    ["lower(product_interest) = lower(?)", q.product_interest],
    ["lower(city) = lower(?)", q.city],
    ["priority = ?", q.priority],
    ["? = ANY(tags)", q.tag],
    ["concat_ws(' ', full_name, company_name, phone, whatsapp_number, email) ILIKE ?", q.search ? `%${q.search}%` : void 0],
    ["updated_at > ?", q.updated_after]
  ]);
  const out = await page(req, "leads", w, "created_at DESC, id", q);
  res.json({ ok: true, data: out.rows.map(serializeLead), meta: out.meta });
}));
router35.post("/leads", requireScope("leads:write"), idempotent(), h(async (req, res) => {
  const { fullName, source, customFields: _c, ...body } = req.body ?? {};
  if (fullName && !body["contact_name"]) body["contact_name"] = fullName;
  if (source && !body["lead_source"]) body["lead_source"] = source;
  const lead = await leadApiService.create(req.db, req.tenantId, createLeadSchema.parse(body), req.actor);
  res.status(201).json({ ok: true, data: { ...lead, leadId: lead.id, leadNo: lead.lead_no } });
}));
router35.post("/leads/import", requireScope("leads:write"), idempotent(), h(async (req, res) => {
  const { leads: leads2, update_existing } = z7.object({
    leads: z7.array(z7.unknown()).min(1).max(500),
    update_existing: z7.boolean().default(false)
  }).parse(Array.isArray(req.body) ? { leads: req.body } : req.body);
  const summary = { created: 0, updated: 0, skipped: 0, failed: 0 };
  const results = [];
  const errors = [];
  for (const [index2, row] of leads2.entries()) {
    try {
      const input = createLeadSchema.parse(row);
      try {
        const lead = await leadApiService.create(req.db, req.tenantId, input, req.actor);
        summary.created++;
        results.push({ row: index2, result: "created", lead_id: lead.id });
      } catch (err) {
        if (!(err instanceof ApiError && err.code === "DUPLICATE_LEAD")) throw err;
        const id = err.extra["existing_lead_id"];
        if (update_existing) {
          await leadApiService.mergeImport(req.db, req.tenantId, id, input, req.actor);
          summary.updated++;
          results.push({ row: index2, result: "updated", lead_id: id });
        } else {
          summary.skipped++;
          results.push({ row: index2, result: "skipped_duplicate", lead_id: id });
        }
      }
    } catch (err) {
      summary.failed++;
      if (err instanceof ZodError) {
        errors.push({ row: index2, code: "VALIDATION_ERROR", errors: issues(err) });
      } else {
        logger_default.warn({ err, index: index2 }, "Lead import row failed");
        const known = err instanceof ApiError;
        errors.push({ row: index2, code: known ? err.code : "ROW_FAILED", message: known ? err.message : "Could not save this row" });
      }
    }
  }
  await audit(req.db, req.actor, "lead.imported", null, null, summary);
  res.json({ ok: true, data: { ...summary, messages_sent: 0, results, errors } });
}));
router35.get("/leads/:id", requireScope("leads:read"), h(async (req, res) => {
  const lead = await requireLead(req);
  const [activities, messages, tasks2, inbound] = await Promise.all([
    req.db.query("SELECT * FROM lead_activities WHERE lead_id=$1 ORDER BY occurred_at DESC LIMIT 50", [lead.id]),
    req.db.query("SELECT * FROM outreach_messages WHERE lead_id=$1 ORDER BY created_at DESC LIMIT 50", [lead.id]),
    req.db.query("SELECT * FROM tasks WHERE lead_id=$1 AND status IN ('pending','in_progress','overdue') ORDER BY due_at LIMIT 50", [lead.id]),
    req.db.query("SELECT channel, body, sent_at, created_at FROM communication_logs WHERE lead_id=$1 AND direction='inbound' ORDER BY created_at DESC LIMIT 50", [lead.id])
  ]);
  res.json({
    ok: true,
    data: {
      ...serializeLead(lead),
      activities: activities.rows.map(serializeActivity),
      messages: messages.rows.map(serializeMessage),
      replies: inbound.rows.map((r) => ({ channel: r.channel, body: r.body, received_at: iso(r.sent_at ?? r.created_at) })),
      open_tasks: tasks2.rows.map(serializeTask)
    }
  });
}));
router35.patch("/leads/:id", requireScope("leads:write"), h(async (req, res) => {
  const id = uuid2(req.params["id"], "Lead");
  const data = await leadApiService.update(req.db, req.tenantId, id, updateLeadSchema.parse(req.body), req.actor);
  res.json({ ok: true, data });
}));
var activitySchema = z7.object({
  type: z7.enum(["note", "call", "whatsapp_reply", "email_reply", "demo", "quotation", "stage_change", "follow_up"]),
  title: z7.string().trim().min(1).max(300),
  description: z7.string().max(1e4).nullish(),
  occurred_at: dateTime.optional(),
  created_by: z7.string().trim().max(150).optional()
}).strict();
router35.post("/leads/:id/activities", requireScope("activities:write"), idempotent(), h(async (req, res) => {
  const lead = await requireLead(req);
  const a = activitySchema.parse(req.body);
  const r = await req.db.query(
    `INSERT INTO lead_activities (lead_id, type, title, description, occurred_at, created_by)
     VALUES ($1,$2,$3,$4,coalesce($5::timestamptz, now()),$6) RETURNING *`,
    [lead.id, a.type, a.title, a.description ?? null, a.occurred_at ?? null, a.created_by || req.actor.name]
  );
  await audit(req.db, req.actor, "activity.created", "lead", lead.id, { type: a.type });
  res.status(201).json({ ok: true, data: serializeActivity(r.rows[0]) });
}));
var taskStatus = z7.enum(["pending", "in_progress", "done", "overdue", "cancelled"]);
var priority = z7.enum(["low", "medium", "high", "urgent"]);
async function resolveUser(req, value) {
  const r = value ? await req.db.query("SELECT id FROM users WHERE is_active AND (id::text = $1 OR lower(username) = lower($1))", [value]) : await req.db.query("SELECT id FROM users WHERE is_active AND role IN ('admin','manager') ORDER BY created_at LIMIT 1");
  if (!r.rows[0]) throw new ApiError(422, "UNKNOWN_ASSIGNEE", "assigned_to must be an active CRM user id or username");
  return r.rows[0].id;
}
router35.post("/leads/:id/tasks", requireScope("tasks:write"), idempotent(), h(async (req, res) => {
  const lead = await requireLead(req);
  const t = z7.object({
    title: z7.string().trim().min(1).max(300),
    description: z7.string().max(1e4).nullish(),
    due_at: dateTime,
    assigned_to: z7.string().optional(),
    priority: priority.default("medium"),
    status: taskStatus.default("pending")
  }).strict().parse(req.body);
  const r = await req.db.query(
    `INSERT INTO tasks (lead_id, assigned_to, task_type, title, description, status, priority, due_at)
     VALUES ($1,$2,'follow_up',$3,$4,$5,$6,$7) RETURNING *`,
    [lead.id, await resolveUser(req, t.assigned_to), t.title, t.description ?? null, t.status, t.priority, t.due_at]
  );
  await audit(req.db, req.actor, "task.created", "task", r.rows[0].id, { lead_id: lead.id });
  res.status(201).json({ ok: true, data: serializeTask(r.rows[0]) });
}));
router35.get("/tasks", requireScope("leads:read"), h(async (req, res) => {
  const q = z7.object({
    ...paging,
    status: taskStatus.optional(),
    assigned_to: z7.string().optional(),
    due_before: dateTime.optional(),
    due_after: dateTime.optional(),
    lead_id: z7.string().uuid().optional()
  }).parse(req.query);
  const w = where([
    ["status = ?", q.status],
    ["assigned_to = ?", q.assigned_to ? await resolveUser(req, q.assigned_to) : void 0],
    ["due_at < ?", q.due_before],
    ["due_at > ?", q.due_after],
    ["lead_id = ?", q.lead_id]
  ]);
  const out = await page(req, "tasks", w, "due_at, id", q);
  res.json({ ok: true, data: out.rows.map(serializeTask), meta: out.meta });
}));
router35.patch("/tasks/:id", requireScope("tasks:write"), h(async (req, res) => {
  const id = uuid2(req.params["id"], "Task");
  const t = z7.object({
    status: taskStatus.optional(),
    due_at: dateTime.optional(),
    assigned_to: z7.string().optional(),
    notes: z7.string().max(1e4).optional()
  }).strict().parse(req.body);
  const sets = ["updated_at = now()"];
  const params = [id];
  const set = (col, v) => {
    params.push(v);
    sets.push(`${col} = $${params.length}`);
  };
  if (t.status) set("status", t.status);
  if (t.status === "done") sets.push("completed_at = now()");
  if (t.due_at) {
    set("due_at", t.due_at);
    sets.push("due_notified_at = NULL");
  }
  if (t.assigned_to) set("assigned_to", await resolveUser(req, t.assigned_to));
  if (t.notes !== void 0) set("outcome", t.notes);
  const r = await req.db.query(`UPDATE tasks SET ${sets.join(", ")} WHERE id = $1 RETURNING *`, params);
  if (!r.rows[0]) throw new ApiError(404, "TASK_NOT_FOUND", "Task not found");
  await audit(req.db, req.actor, "task.updated", "task", id, t);
  if (t.status === "done") emitEvent(req.db, req.tenantId, "task.completed", { task_id: id, lead_id: r.rows[0].lead_id });
  res.json({ ok: true, data: serializeTask(r.rows[0]) });
}));
router35.post("/leads/:id/messages/draft", requireScope("messages:draft"), idempotent(), h(async (req, res) => {
  const lead = await requireLead(req);
  let data = await messageService.draft(req.db, lead.id, draftSchema.parse(req.body), req.actor);
  if (await autoApprove(req.db, req.tenantId, data.message_id)) {
    data = { ...data, status: "approved", approved_by: "system:system" };
  }
  res.status(201).json({ ok: true, data });
}));
router35.get("/messages", requireScope("leads:read"), h(async (req, res) => {
  const q = z7.object({
    ...paging,
    lead_id: z7.string().uuid().optional(),
    channel: z7.enum(["whatsapp", "sms", "email"]).optional(),
    status: z7.enum(MESSAGE_STATUSES).optional(),
    created_after: dateTime.optional()
  }).parse(req.query);
  const w = where([
    ["lead_id = ?", q.lead_id],
    ["channel = ?", q.channel],
    ["status = ?", q.status],
    ["created_at > ?", q.created_after]
  ]);
  const out = await page(req, "outreach_messages", w, "created_at DESC, id", q);
  res.json({ ok: true, data: out.rows.map(serializeMessage), meta: out.meta });
}));
router35.post("/messages/:id/approve", requireScope("messages:approve"), h(async (req, res) => {
  const id = uuid2(req.params["id"], "Message");
  const body = z7.object({ send_now: z7.boolean().default(false), content_hash: z7.string().optional() }).strict().parse(req.body ?? {});
  if (body.send_now) {
    if (!req.scopes.includes("messages:send_approved")) throw new ApiError(403, "MISSING_SCOPE", "API key lacks scope: messages:send_approved");
    if (!req.headers["idempotency-key"]) throw new ApiError(400, "IDEMPOTENCY_KEY_REQUIRED", "Idempotency-Key header is required with send_now");
  }
  let data = await messageService.approve(req.db, req.tenantId, id, req.actor, body.content_hash);
  if (body.send_now) data = await messageService.send(req.db, req.tenantId, id, req.actor);
  res.json({ ok: true, data });
}));
router35.post("/messages/:id/send", requireScope("messages:send_approved"), idempotent(true), h(async (req, res) => {
  const id = uuid2(req.params["id"], "Message");
  res.json({ ok: true, data: await messageService.send(req.db, req.tenantId, id, req.actor) });
}));
router35.post("/messages/:id/cancel", requireScope("messages:draft"), h(async (req, res) => {
  const id = uuid2(req.params["id"], "Message");
  res.json({ ok: true, data: await messageService.close(req.db, id, "cancelled", req.actor) });
}));
var templateStatus = z7.enum(["draft", "pending", "approved", "rejected", "paused"]);
var createTemplateSchema = z7.object({
  name: z7.string().trim().min(1).max(200),
  meta_name: z7.string().regex(/^[a-z0-9_]{1,512}$/, "meta_name: lowercase letters, numbers, and underscores only").optional(),
  channel: z7.enum(["whatsapp", "sms", "email"]).default("whatsapp"),
  language: z7.string().regex(/^[a-z]{2}(_[A-Z]{2})?$/, "Invalid language code (e.g. en, en_US, ta)").default("en"),
  category: z7.enum(["MARKETING", "UTILITY"]).default("MARKETING"),
  header: z7.string().trim().max(60).nullish(),
  body: z7.string().trim().min(1).max(4096),
  footer: z7.string().trim().max(60).nullish(),
  subject: z7.string().trim().max(500).nullish(),
  trigger_event: z7.string().trim().max(100).nullish()
}).strict();
router35.get("/templates", requireScope("leads:read"), h(async (req, res) => {
  const q = z7.object({
    ...paging,
    approval_status: templateStatus.optional(),
    channel: z7.enum(["whatsapp", "sms", "email"]).optional(),
    search: z7.string().optional()
  }).parse(req.query);
  const w = where([
    ["is_active = ?", true],
    ["approval_status = ?", q.approval_status],
    ["channel = ?", q.channel],
    ["concat_ws(' ', name, meta_template_name, wa_template_name) ILIKE ?", q.search ? `%${q.search}%` : void 0]
  ]);
  const out = await page(req, "message_templates", w, "created_at DESC, id", q);
  res.json({ ok: true, data: out.rows.map(serializeTemplate), meta: out.meta });
}));
router35.get("/templates/:id", requireScope("leads:read"), h(async (req, res) => {
  const id = uuid2(req.params["id"], "Template");
  const r = await req.db.query("SELECT * FROM message_templates WHERE id = $1", [id]);
  if (!r.rows[0]) throw new ApiError(404, "TEMPLATE_NOT_FOUND", "Template not found");
  res.json({ ok: true, data: serializeTemplate(r.rows[0]) });
}));
router35.post("/templates", requireScope("messages:draft"), idempotent(), h(async (req, res) => {
  const t = createTemplateSchema.parse(req.body);
  const metaName = t.meta_name ?? (t.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 512) || "template");
  const vars = variableNames(t.body);
  const r = await req.db.query(
    `INSERT INTO message_templates
       (name, channel, trigger_event, subject, body, variables, wa_template_name,
        meta_template_name, meta_language, meta_category, meta_header, meta_footer, approval_status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$8,$9,$10,$11,'draft')
     RETURNING *`,
    [
      t.name,
      t.channel,
      t.trigger_event ?? null,
      t.subject ?? null,
      t.body,
      JSON.stringify(vars),
      metaName,
      t.language,
      t.category,
      t.channel === "whatsapp" ? t.header ?? null : null,
      t.channel === "whatsapp" ? t.footer ?? null : null
    ]
  );
  await audit(req.db, req.actor, "template.created", "template", r.rows[0].id, {
    name: t.name,
    meta_name: metaName,
    channel: t.channel
  });
  res.status(201).json({ ok: true, data: serializeTemplate(r.rows[0]) });
}));
function issues(err) {
  return err.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
}
router35.use((_req, _res, next) => next(new ApiError(404, "NOT_FOUND", "No such endpoint")));
router35.use((err, req, res, _next) => {
  if (res.headersSent) return;
  if (err instanceof ZodError) {
    res.status(400).json({ ok: false, code: "VALIDATION_ERROR", message: "Request validation failed", errors: issues(err) });
    return;
  }
  if (err instanceof ApiError) {
    res.status(err.status).json({ ok: false, code: err.code, message: err.message, ...err.extra });
    return;
  }
  logger_default.error({ err, path: req.path, method: req.method }, "API v1 error");
  res.status(500).json({ ok: false, code: "INTERNAL_ERROR", message: "An unexpected error occurred" });
});
var v1_default = router35;

// server/multitenant/routes/outreach.ts
import { Router as Router36 } from "express";
import { z as z8 } from "zod";
init_audit();
init_stages();
init_messageService();
init_leadApiService();
init_util();
init_report();
var router36 = Router36();
var guard28 = [tenantFromHeader, authAndTenantGuard];
var approverGuard = [...guard28, requireRole("admin", "manager", "counsellor")];
var adminGuard8 = [...guard28, requireRole("admin")];
var actorOf = (req) => userActor(req.db, req.user.sub);
var h2 = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err instanceof ApiError) {
      res.status(err.status).json({ ok: false, code: err.code, message: err.message });
      return;
    }
    if (err instanceof z8.ZodError) {
      res.status(400).json({ ok: false, code: "VALIDATION_ERROR", message: err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
      return;
    }
    next(err);
  }
};
router36.get("/settings", ...approverGuard, h2(async (req, res) => {
  res.json({
    ok: true,
    data: { ...await getSettings(req.db), providers: await providerStatus(req.db), scopes: API_SCOPES, default_scopes: DEFAULT_SCOPES }
  });
}));
router36.put("/settings", ...adminGuard8, h2(async (req, res) => {
  const s = z8.object({
    sending_enabled: z8.boolean().optional(),
    test_mode: z8.boolean().optional(),
    daily_message_limit: z8.number().int().min(0).max(1e5).optional(),
    send_start_hour: z8.number().int().min(0).max(23).optional(),
    send_end_hour: z8.number().int().min(1).max(24).optional(),
    send_sundays: z8.boolean().optional(),
    auto_approve: z8.boolean().optional(),
    auto_daily_limit: z8.number().int().min(0).max(1e3).optional()
  }).strict().parse(req.body);
  await enableOutreach(req.db);
  await req.db.query(
    `UPDATE outreach_settings SET sending_enabled = coalesce($1, sending_enabled), test_mode = coalesce($2, test_mode),
       daily_message_limit = coalesce($3, daily_message_limit), send_start_hour = coalesce($4, send_start_hour),
       send_end_hour = coalesce($5, send_end_hour), send_sundays = coalesce($6, send_sundays),
       auto_approve = coalesce($7, auto_approve), auto_daily_limit = coalesce($8, auto_daily_limit), updated_at = now() WHERE id = 1`,
    [
      s.sending_enabled ?? null,
      s.test_mode ?? null,
      s.daily_message_limit ?? null,
      s.send_start_hour ?? null,
      s.send_end_hour ?? null,
      s.send_sundays ?? null,
      s.auto_approve ?? null,
      s.auto_daily_limit ?? null
    ]
  );
  await audit(req.db, await actorOf(req), "settings.updated", "settings", null, s);
  res.json({ ok: true, data: await getSettings(req.db) });
}));
router36.get("/messages", ...approverGuard, h2(async (req, res) => {
  const status = z8.string().default("pending_approval").parse(req.query["status"]);
  const r = await req.db.query(
    `SELECT m.*, l.full_name AS lead_name, l.company_name, l.phone, l.whatsapp_number, l.email, l.is_test
     FROM outreach_messages m JOIN leads l ON l.id = m.lead_id
     WHERE ($1 = 'all'
            OR ($1 = 'scheduled' AND m.scheduled_for IS NOT NULL AND m.status IN ('pending_approval','approved'))
            OR m.status = $1)
     ORDER BY CASE WHEN $1 = 'scheduled' THEN m.scheduled_for END ASC NULLS LAST, m.created_at DESC
     LIMIT 100`,
    [status]
  );
  res.json({
    ok: true,
    data: r.rows.map((m) => ({
      ...serializeMessage(m),
      lead_name: m.lead_name,
      company_name: m.company_name,
      destination: m.channel === "email" ? m.email : m.whatsapp_number || m.phone,
      is_test: m.is_test
    }))
  });
}));
router36.patch("/messages/:id", ...approverGuard, h2(async (req, res) => {
  res.json({ ok: true, data: await messageService.edit(req.db, req.params["id"], editSchema.parse(req.body), await actorOf(req)) });
}));
router36.post("/messages/:id/approve", ...approverGuard, h2(async (req, res) => {
  const { content_hash, send_now } = z8.object({ content_hash: z8.string(), send_now: z8.boolean().default(false) }).parse(req.body);
  let data = await messageService.approve(req.db, req.tenantId, req.params["id"], await actorOf(req), content_hash);
  if (send_now) data = await messageService.send(req.db, req.tenantId, req.params["id"], await actorOf(req));
  res.json({ ok: true, data });
}));
router36.post("/messages/:id/send", ...approverGuard, h2(async (req, res) => {
  res.json({ ok: true, data: await messageService.send(req.db, req.tenantId, req.params["id"], await actorOf(req)) });
}));
router36.post("/messages/:id/reject", ...approverGuard, h2(async (req, res) => {
  res.json({ ok: true, data: await messageService.close(req.db, req.params["id"], "rejected", await actorOf(req)) });
}));
router36.get("/audit", ...adminGuard8, h2(async (req, res) => {
  const r = await req.db.query("SELECT * FROM audit_logs ORDER BY at DESC LIMIT 200");
  res.json({ ok: true, data: r.rows });
}));
router36.post("/test-lead", ...adminGuard8, h2(async (req, res) => {
  await enableOutreach(req.db);
  try {
    const lead = await leadApiService.create(req.db, req.tenantId, {
      company_name: "Test Pharmacy (sandbox)",
      contact_name: "Test Contact",
      phone: "+919000000000",
      whatsapp_number: "+919000000000",
      product_interest: "Medora+",
      city: "Chennai",
      is_test: true,
      tags: ["test"]
    }, await actorOf(req));
    res.status(201).json({ ok: true, data: { lead_id: lead.id, existing: false } });
  } catch (err) {
    if (err instanceof ApiError && err.code === "DUPLICATE_LEAD") {
      res.json({ ok: true, data: { lead_id: err.extra["existing_lead_id"], existing: true } });
      return;
    }
    throw err;
  }
}));
router36.get("/leads/:id", ...guard28, h2(async (req, res) => {
  const id = z8.string().uuid().parse(req.params["id"]);
  const lead = (await req.db.query("SELECT * FROM leads WHERE id = $1", [id])).rows[0];
  if (!lead) throw new ApiError(404, "LEAD_NOT_FOUND", "Lead not found");
  const [messages, activities] = await Promise.all([
    req.db.query("SELECT * FROM outreach_messages WHERE lead_id=$1 ORDER BY created_at DESC LIMIT 20", [id]),
    req.db.query("SELECT * FROM lead_activities WHERE lead_id=$1 ORDER BY occurred_at DESC LIMIT 20", [id])
  ]);
  res.json({
    ok: true,
    data: { lead: { ...serializeLead(lead), consent_status: lead.consent_status, consent_source: lead.consent_source }, messages: messages.rows.map(serializeMessage), activities: activities.rows }
  });
}));
router36.post("/leads/:id/messages", ...guard28, h2(async (req, res) => {
  const id = z8.string().uuid().parse(req.params["id"]);
  res.status(201).json({ ok: true, data: await messageService.draft(req.db, id, draftSchema.parse(req.body), await actorOf(req)) });
}));
router36.get("/report", ...approverGuard, h2(async (req, res) => {
  const history = await req.db.query("SELECT report_date::text AS date, data FROM daily_reports ORDER BY report_date DESC LIMIT 14");
  res.json({ ok: true, data: { today: await todaySummary(req.db), history: history.rows } });
}));
router36.get("/sequences", ...approverGuard, h2(async (req, res) => {
  const [sequences, templates] = await Promise.all([
    req.db.query(
      `SELECT s.*,
         (SELECT coalesce(json_agg(json_build_object('delay_days', st.delay_days, 'template', t.meta_template_name) ORDER BY st.step_no), '[]')
            FROM sequence_steps st JOIN message_templates t ON t.id = st.template_id WHERE st.sequence_id = s.id) AS steps,
         (SELECT count(*)::int FROM sequence_enrollments e WHERE e.sequence_id = s.id AND e.status='active') AS active,
         (SELECT count(*)::int FROM sequence_enrollments e WHERE e.sequence_id = s.id AND e.status='completed') AS completed,
         (SELECT count(*)::int FROM sequence_enrollments e WHERE e.sequence_id = s.id AND e.stop_reason='Customer replied') AS replied
       FROM sequences s ORDER BY s.created_at DESC`
    ),
    req.db.query(
      `SELECT id, name, meta_template_name FROM message_templates
       WHERE channel='whatsapp' AND is_active AND approval_status='approved' AND meta_template_id IS NOT NULL ORDER BY name`
    )
  ]);
  res.json({ ok: true, data: { sequences: sequences.rows, templates: templates.rows } });
}));
router36.post("/sequences", ...adminGuard8, h2(async (req, res) => {
  const s = z8.object({
    name: z8.string().trim().min(1).max(200),
    steps: z8.array(z8.object({ template_id: z8.string().uuid(), delay_days: z8.number().int().min(0).max(90) })).min(1).max(10)
  }).strict().parse(req.body);
  const id = (await req.db.query("INSERT INTO sequences (name) VALUES ($1) RETURNING id", [s.name])).rows[0].id;
  for (const [i, step] of s.steps.entries()) {
    await req.db.query(
      "INSERT INTO sequence_steps (sequence_id, step_no, delay_days, template_id) VALUES ($1,$2,$3,$4)",
      [id, i + 1, step.delay_days, step.template_id]
    );
  }
  await audit(req.db, await actorOf(req), "sequence.created", "sequence", id, { name: s.name });
  res.status(201).json({ ok: true, data: { id } });
}));
router36.patch("/sequences/:id", ...adminGuard8, h2(async (req, res) => {
  const { is_active } = z8.object({ is_active: z8.boolean() }).strict().parse(req.body);
  await req.db.query("UPDATE sequences SET is_active=$2 WHERE id=$1", [z8.string().uuid().parse(req.params["id"]), is_active]);
  res.json({ ok: true });
}));
router36.post("/sequences/:id/enroll", ...adminGuard8, h2(async (req, res) => {
  const filter = z8.object({
    stage: z8.string().max(100).optional(),
    product: z8.string().max(200).optional(),
    leadIds: z8.array(z8.string().uuid()).max(500).optional()
  }).strict().parse(req.body);
  const id = z8.string().uuid().parse(req.params["id"]);
  const enrolled = await enroll(req.db, id, filter);
  await audit(req.db, await actorOf(req), "sequence.enrolled", "sequence", id, { enrolled, ...filter });
  res.json({ ok: true, data: { enrolled } });
}));
router36.post("/leads/:id/opt-in", ...approverGuard, h2(async (req, res) => {
  const id = z8.string().uuid().parse(req.params["id"]);
  const { source } = z8.object({ source: z8.string().trim().min(3).max(100) }).strict().parse(req.body);
  const r = await req.db.query(
    `UPDATE leads SET consent_status='opted_in', consent_source=$2, consent_at=now()
     WHERE id=$1 AND NOT opt_out AND NOT do_not_contact RETURNING id`,
    [id, source]
  );
  if (!r.rows[0]) throw new ApiError(409, "LEAD_SUPPRESSED", "This lead has opted out or is marked do-not-contact");
  await audit(req.db, await actorOf(req), "lead.opted_in", "lead", id, { source });
  res.json({ ok: true });
}));
router36.patch("/leads/:id/consent", ...approverGuard, h2(async (req, res) => {
  const body = z8.object({ do_not_contact: z8.boolean() }).strict().parse(req.body);
  const data = await leadApiService.update(
    req.db,
    req.tenantId,
    z8.string().uuid().parse(req.params["id"]),
    body.do_not_contact ? { do_not_contact: true } : { do_not_contact: false, opt_out: false },
    await actorOf(req)
  );
  res.json({ ok: true, data });
}));
var outreach_default = router36;

// server/multitenant/routes/tickets.ts
import { Router as Router37 } from "express";
init_ticketService();
var router37 = Router37();
var guard29 = [tenantFromHeader, authAndTenantGuard];
var STATUSES = /* @__PURE__ */ new Set(["open", "pending", "resolved", "closed"]);
var PRIORITIES = /* @__PURE__ */ new Set(["low", "medium", "high", "urgent"]);
router37.get("/", ...guard29, async (req, res) => {
  const { status, priority: priority2, assignedTo, search, page: page2, limit } = req.query;
  const result = await ticketService.list(req.db, {
    status,
    priority: priority2,
    assignedTo,
    search,
    page: page2 ? parseInt(page2) : void 0,
    limit: limit ? parseInt(limit) : void 0
  });
  res.json({ ok: true, data: result.data, meta: result.meta });
});
router37.get("/:id", ...guard29, async (req, res) => {
  const ticket = await ticketService.getById(req.db, req.params["id"]);
  if (!ticket) {
    res.status(404).json({ ok: false, message: "Ticket not found" });
    return;
  }
  res.json({ ok: true, data: ticket });
});
router37.post("/", ...guard29, async (req, res) => {
  const { subject, description, priority: priority2, leadId, requesterName, requesterPhone, requesterEmail } = req.body;
  if (!subject?.trim()) {
    res.status(400).json({ ok: false, message: "subject required" });
    return;
  }
  if (priority2 && !PRIORITIES.has(priority2)) {
    res.status(400).json({ ok: false, message: "Invalid priority" });
    return;
  }
  const ticket = await ticketService.create(req.db, req.tenantId, {
    subject: subject.trim(),
    description,
    priority: priority2,
    channel: "manual",
    leadId: leadId || null,
    requesterName,
    requesterPhone,
    requesterEmail,
    createdBy: req.user.sub
  });
  res.status(201).json({ ok: true, data: ticket });
});
router37.patch("/:id", ...guard29, async (req, res) => {
  const { subject, priority: priority2, assignedTo, status } = req.body;
  if (priority2 && !PRIORITIES.has(priority2)) {
    res.status(400).json({ ok: false, message: "Invalid priority" });
    return;
  }
  if (status && !STATUSES.has(status)) {
    res.status(400).json({ ok: false, message: "Invalid status" });
    return;
  }
  let ticket = await ticketService.update(req.db, req.params["id"], {
    subject,
    priority: priority2,
    assignedTo: assignedTo === "" ? null : assignedTo
  });
  if (status) ticket = await ticketService.updateStatus(req.db, req.params["id"], status);
  if (!ticket) {
    res.status(404).json({ ok: false, message: "Ticket not found" });
    return;
  }
  res.json({ ok: true, data: ticket });
});
router37.post("/:id/comments", ...guard29, async (req, res) => {
  const { body, isInternal } = req.body;
  if (!body?.trim()) {
    res.status(400).json({ ok: false, message: "body required" });
    return;
  }
  const userRow = await req.db.query("SELECT full_name FROM users WHERE id = $1", [req.user.sub]);
  const comment = await ticketService.addComment(req.db, req.tenantId, req.params["id"], {
    authorType: "staff",
    authorId: req.user.sub,
    authorName: userRow.rows[0]?.full_name ?? "Staff",
    body: body.trim(),
    isInternal: !!isInternal
  });
  res.status(201).json({ ok: true, data: comment });
});
var tickets_default = router37;

// server/multitenant/routes/publicTickets.ts
init_dbPool();
init_registry();
init_ticketService();
init_logger();
import { Router as Router38 } from "express";
var router38 = Router38();
router38.post("/:tenantId", async (req, res) => {
  const { subject, description, requesterName, requesterPhone, requesterEmail } = req.body;
  if (!subject?.trim()) {
    res.status(400).json({ ok: false, message: "subject required" });
    return;
  }
  if (!requesterPhone?.trim() && !requesterEmail?.trim()) {
    res.status(400).json({ ok: false, message: "A phone or email is required so we can reach you" });
    return;
  }
  try {
    const db = await getPool(TENANT_ID);
    const ticket = await ticketService.create(db, TENANT_ID, {
      subject: subject.trim(),
      description,
      channel: "portal",
      requesterName,
      requesterPhone,
      requesterEmail
    });
    const token = await ticketService.createAccessToken(db, ticket.id);
    res.status(201).json({ ok: true, data: { ticketNo: ticket.ticket_no, token } });
  } catch (err) {
    logger_default.error({ err }, "Failed to create public ticket");
    res.status(500).json({ ok: false, message: "Failed to submit ticket \u2014 please try again" });
  }
});
router38.get("/:tenantId/:ticketNo", async (req, res) => {
  const { ticketNo } = req.params;
  const token = String(req.query["token"] ?? "");
  if (!token) {
    res.status(401).json({ ok: false, message: "Access token required" });
    return;
  }
  const db = await getPool(TENANT_ID);
  const ticket = await ticketService.getByTicketNo(db, ticketNo);
  if (!ticket) {
    res.status(404).json({ ok: false, message: "Ticket not found" });
    return;
  }
  const valid = await ticketService.verifyAccessToken(db, ticket.id, token);
  if (!valid) {
    res.status(403).json({ ok: false, message: "Invalid access token" });
    return;
  }
  const view = await ticketService.getPublicView(db, ticketNo);
  res.json({ ok: true, data: view });
});
router38.post("/:tenantId/:ticketNo/comments", async (req, res) => {
  const { ticketNo } = req.params;
  const { token, body } = req.body;
  if (!token) {
    res.status(401).json({ ok: false, message: "Access token required" });
    return;
  }
  if (!body?.trim()) {
    res.status(400).json({ ok: false, message: "body required" });
    return;
  }
  const db = await getPool(TENANT_ID);
  const ticket = await ticketService.getByTicketNo(db, ticketNo);
  if (!ticket) {
    res.status(404).json({ ok: false, message: "Ticket not found" });
    return;
  }
  const valid = await ticketService.verifyAccessToken(db, ticket.id, token);
  if (!valid) {
    res.status(403).json({ ok: false, message: "Invalid access token" });
    return;
  }
  if (ticket.status === "resolved" || ticket.status === "closed") {
    await ticketService.updateStatus(db, ticket.id, "open");
  }
  const comment = await ticketService.addComment(db, TENANT_ID, ticket.id, {
    authorType: "customer",
    authorName: ticket.requester_name ?? "Customer",
    body: body.trim(),
    isInternal: false
  });
  res.status(201).json({ ok: true, data: comment });
});
var publicTickets_default = router38;

// server/multitenant/routes/chatbot.ts
import { Router as Router39 } from "express";
var router39 = Router39();
var guard30 = [tenantFromHeader, authAndTenantGuard];
var adminGuard9 = [...guard30, requireRole("admin")];
var REPLY_TYPES = /* @__PURE__ */ new Set(["faq", "ticket", "human", "ai"]);
router39.get("/menu-items", ...guard30, async (req, res) => {
  const result = await req.db.query(
    "SELECT * FROM chatbot_menu_items WHERE is_active = TRUE ORDER BY sort_order"
  );
  res.json({ ok: true, data: result.rows });
});
router39.post("/menu-items", ...adminGuard9, async (req, res) => {
  const { label, replyType, faqAnswer, sortOrder } = req.body;
  if (!label?.trim()) {
    res.status(400).json({ ok: false, message: "label required" });
    return;
  }
  if (!replyType || !REPLY_TYPES.has(replyType)) {
    res.status(400).json({ ok: false, message: "Invalid replyType" });
    return;
  }
  const result = await req.db.query(
    `INSERT INTO chatbot_menu_items (label, reply_type, faq_answer, sort_order)
     VALUES ($1,$2,$3,$4) RETURNING *`,
    [label.trim(), replyType, faqAnswer ?? null, sortOrder ?? 0]
  );
  res.status(201).json({ ok: true, data: result.rows[0] });
});
router39.patch("/menu-items/:id", ...adminGuard9, async (req, res) => {
  const { label, replyType, faqAnswer, sortOrder, isActive } = req.body;
  if (replyType !== void 0 && !REPLY_TYPES.has(replyType)) {
    res.status(400).json({ ok: false, message: "Invalid replyType" });
    return;
  }
  const sets = [];
  const params = [req.params["id"]];
  let p = 2;
  if (label !== void 0) {
    sets.push(`label = $${p++}`);
    params.push(label);
  }
  if (replyType !== void 0) {
    sets.push(`reply_type = $${p++}`);
    params.push(replyType);
  }
  if (faqAnswer !== void 0) {
    sets.push(`faq_answer = $${p++}`);
    params.push(faqAnswer);
  }
  if (sortOrder !== void 0) {
    sets.push(`sort_order = $${p++}`);
    params.push(sortOrder);
  }
  if (isActive !== void 0) {
    sets.push(`is_active = $${p++}`);
    params.push(isActive);
  }
  if (!sets.length) {
    res.json({ ok: true });
    return;
  }
  const result = await req.db.query(
    `UPDATE chatbot_menu_items SET ${sets.join(", ")} WHERE id = $1 RETURNING *`,
    params
  );
  res.json({ ok: true, data: result.rows[0] });
});
router39.delete("/menu-items/:id", ...adminGuard9, async (req, res) => {
  await req.db.query("UPDATE chatbot_menu_items SET is_active = false WHERE id = $1", [req.params["id"]]);
  res.json({ ok: true, deleted: true });
});
var chatbot_default = router39;

// server/multitenant/server.ts
init_registry();
patchAsyncErrors();
function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(helmetMiddleware);
  app.use(corsMiddleware);
  const rawBodyCapture = (req, _res, next) => {
    const buf = req.body;
    req.rawBody = buf;
    try {
      req.body = buf && buf.length ? JSON.parse(buf.toString("utf-8")) : {};
    } catch {
      req.body = {};
    }
    next();
  };
  app.use("/api/webhooks/meta", express.raw({ type: "application/json" }), rawBodyCapture);
  app.use("/api/webhooks/whatsapp", express.raw({ type: "application/json" }), rawBodyCapture);
  app.use("/api/webhooks/razorpay", express.raw({ type: "application/json" }), rawBodyCapture);
  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ extended: true }));
  app.use("/api", (req, res, next) => /^\/(v1\/|webhooks\/(whatsapp|meta)\b)/.test(req.path) ? next() : apiRateLimit(req, res, next));
  app.use("/api/auth", auth_default);
  app.use("/api/leads", leads_default);
  app.use("/api/tasks", tasks_default);
  app.use("/api/comms", communications_default);
  app.use("/api/campaigns", campaigns_default);
  app.use("/api/automation", automation_default);
  app.use("/api/reports", reports_default);
  app.use("/api/tickets", tickets_default);
  app.use("/api/admin", admin_default);
  app.use("/api/admin/pipeline-stages", pipelineStages_default);
  app.use("/api/admin/custom-fields", customFields_default);
  app.use("/api/admin/integrations", integrations_default);
  app.use("/api/admin/webhooks", webhookSubscriptions_default);
  app.use("/api/admin/chatbot", chatbot_default);
  app.use("/api/admin/api-keys", apiKeys_default);
  app.use("/api/admin/outreach", outreach_default);
  app.use("/api/v1", v1_default);
  app.use("/api/reengagement", reengagement_default);
  app.use("/api/notifications", notifications_default);
  app.use("/api/students", students_default);
  app.use("/api/pipeline", pipeline_default);
  app.use("/api/webhooks", webhooks_default);
  app.use("/api/payments", payments_default);
  app.use("/api/companies", companies_default);
  app.use("/api/deals", deals_default);
  app.use("/api/batches", batches_default);
  app.use("/api/targets", targets_default);
  app.use("/api/quotations", quotations_default);
  app.use("/api/attendance", attendance_default);
  app.use("/api/demos", demos_default);
  app.use("/api/placements", placements_default);
  app.use("/api/activities", activities_default);
  app.use("/api/nps", nps_default);
  app.use("/api/broadcasts", broadcasts_default);
  app.use("/api/public/enquiry", publicEnquiry_default);
  app.use("/api/public/tickets", publicTickets_default);
  app.use("/api/enquiries", enquiries_default);
  if (env.NODE_ENV === "development") {
    app.use("/api/dev", devTools_default);
    app.use("/api/internal/meta", metaConsole_default);
  }
  app.get("/health", (_req, res) => {
    res.json({ ok: true, service: "aadhirai-crm", ts: (/* @__PURE__ */ new Date()).toISOString() });
  });
  if (env.NODE_ENV === "production") {
    const websiteDist = path3.resolve(process.cwd(), "website/dist");
    const crmPublic = path3.resolve(process.cwd(), "dist/public");
    app.use(express.static(websiteDist, { index: false }));
    app.use(express.static(crmPublic, { index: false }));
    const isCrmHost = (req) => req.hostname.startsWith("crm.");
    const websiteRoutes = ["/", "/courses", "/certified", "/projects", "/products", "/about", "/contact"];
    for (const route of websiteRoutes) {
      app.get(route, (req, res) => {
        res.sendFile(path3.join(isCrmHost(req) ? crmPublic : websiteDist, "index.html"));
      });
    }
    app.get("/courses/*", (req, res) => {
      res.sendFile(path3.join(isCrmHost(req) ? crmPublic : websiteDist, "index.html"));
    });
    app.get("*", (_req, res) => {
      res.sendFile(path3.join(crmPublic, "index.html"));
    });
  }
  if (env.NODE_ENV !== "production") {
    const WEBSITE_DEV_PORT = 5174;
    const CRM_DEV_PORT = 5173;
    const WEBSITE_PATHS = /* @__PURE__ */ new Set(["/", "/courses", "/certified", "/projects", "/products", "/about", "/contact"]);
    const isWebsitePath = (p) => WEBSITE_PATHS.has(p) || p.startsWith("/courses/");
    app.use((req, res, next) => {
      if (req.path.startsWith("/api/") || req.path === "/health") {
        next();
        return;
      }
      const port = isWebsitePath(req.path) ? WEBSITE_DEV_PORT : CRM_DEV_PORT;
      const label = port === WEBSITE_DEV_PORT ? "Website" : "CRM";
      const cmd = port === WEBSITE_DEV_PORT ? "cd website && npm run dev" : "npm run dev:client";
      const proxyReq = httpRequest(
        {
          hostname: "::1",
          port,
          path: req.url,
          method: req.method,
          headers: { ...req.headers, host: `localhost:${port}` }
        },
        (proxyRes) => {
          res.writeHead(proxyRes.statusCode, proxyRes.headers);
          proxyRes.pipe(res);
        }
      );
      proxyReq.on("error", () => {
        res.status(503).type("html").send(
          `<pre style="padding:2rem;font-family:monospace">${label} dev server not running on port ${port}.
Start it: ${cmd}</pre>`
        );
      });
      proxyReq.end();
    });
  }
  app.use(errorHandler);
  const httpServer = createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.CORS_ORIGINS.split(",").map((o) => o.trim()),
      credentials: true
    },
    path: "/socket.io"
  });
  io.use((socket, next) => {
    try {
      const { sub } = verifyToken(String(socket.handshake.auth["token"] ?? ""));
      socket.join(`tenant:${TENANT_ID}`);
      socket.join(`user:${sub}`);
      next();
    } catch {
      next(new Error("Unauthorized"));
    }
  });
  setIo(io);
  app.io = io;
  return { app, httpServer, io };
}

// server/multitenant/start.ts
init_registry();
init_dbPool();
init_logger();

// server/multitenant/services/outreach/scheduler.ts
init_registry();
init_dbPool();

// server/multitenant/services/outreach/taskDue.ts
init_registry();
init_dbPool();
init_events();
init_logger();
async function sweepDueTasks() {
  for (const tenantId of Object.keys(getRegistry().tenants)) {
    try {
      const db = await getPool(tenantId);
      const due = await db.query(
        `UPDATE tasks SET due_notified_at = now()
         WHERE due_notified_at IS NULL AND due_at <= now() AND status IN ('pending','in_progress')
         RETURNING id, lead_id`
      );
      for (const t of due.rows) emitEvent(db, tenantId, "task.due", { task_id: t.id, lead_id: t.lead_id });
    } catch (err) {
      logger_default.warn({ err, tenantId }, "task.due sweep failed");
    }
  }
}

// server/multitenant/services/outreach/scheduler.ts
init_auto();
init_report();
init_logger();
async function fireTimedTriggers(db, tenantId) {
  const quiet = await db.query(
    `SELECT id, last_contacted_at FROM leads
     WHERE last_contacted_at BETWEEN now() - interval '72 hours' AND now() - interval '24 hours'
       AND (last_reply_at IS NULL OR last_reply_at < last_contacted_at)
       AND stage NOT IN ('admitted','lost','not_interested','do_not_contact') AND NOT is_test
     LIMIT 200`
  );
  for (const l of quiet.rows) {
    if (await once(db, `no_response_24h:${l.id}`)) await automationService.processEvent(db, tenantId, "no_response_24h", l.id);
  }
  const unpaid = await db.query(
    `SELECT id, lead_id, amount FROM payments
     WHERE status = 'pending' AND created_at BETWEEN now() - interval '7 days' AND now() - interval '24 hours'
     LIMIT 200`
  );
  for (const p of unpaid.rows) {
    if (await once(db, `payment_pending_24h:${p.id}`)) {
      await automationService.processEvent(db, tenantId, "payment_pending_24h", p.lead_id, { amount: p.amount });
    }
  }
}
var META_SYNC_INTERVAL_MS = 15 * 6e4;
var lastMetaSync = /* @__PURE__ */ new Map();
async function syncMetaTemplatesIfDue(db, tenantId, now = Date.now()) {
  if (now - (lastMetaSync.get(tenantId) ?? 0) < META_SYNC_INTERVAL_MS) return false;
  lastMetaSync.set(tenantId, now);
  try {
    await waTemplateService.sync(db, tenantId);
    return true;
  } catch (err) {
    if (err instanceof TemplateError) return false;
    throw err;
  }
}
var running = false;
async function tick() {
  if (running) return;
  running = true;
  try {
    await sweepDueTasks();
    for (const tenantId of Object.keys(getRegistry().tenants)) {
      const db = await getPool(tenantId);
      const jobs = [
        ["timed triggers", () => fireTimedTriggers(db, tenantId)],
        ["sequences", () => runSequences(db, tenantId)],
        ["waiting messages", () => sendWaiting(db, tenantId)],
        ["meta templates", () => syncMetaTemplatesIfDue(db, tenantId)],
        ["daily report", () => dailyReport(db, tenantId)]
      ];
      for (const [name, job] of jobs) await job().catch((err) => logger_default.warn({ err, tenantId }, `Scheduled ${name} failed`));
    }
  } finally {
    running = false;
  }
}
function startScheduler() {
  const timer = setInterval(() => void tick(), 6e4);
  return () => clearInterval(timer);
}

// server/multitenant/start.ts
init_redisClient();
init_automationQueue();
init_communicationQueue();
init_followUpQueue();
init_webhookQueue();
async function main() {
  logger_default.info({ nodeEnv: env.NODE_ENV }, "Starting Aadhirai CRM...");
  await ensureAllTenantsReady();
  const workers = [];
  const redisOk = await probeRedis();
  if (redisOk) {
    setAutomationRedisAvailable(true);
    setCommunicationRedisAvailable(true);
    setFollowUpRedisAvailable(true);
    setWebhookRedisAvailable(true);
    const [
      { startAutomationWorker: startAutomationWorker2 },
      { startCommunicationWorker: startCommunicationWorker2 },
      { startSlaWorker: startSlaWorker2 },
      { startFollowUpWorker: startFollowUpWorker2 },
      { startReEngagementWorker: startReEngagementWorker2 },
      { startInstallmentWorker: startInstallmentWorker2 },
      { startNpsWorker: startNpsWorker2 },
      { startDigestWorker: startDigestWorker2 },
      { startWebhookWorker: startWebhookWorker2 },
      { startSlaCron: startSlaCron2 },
      { startReEngagementCron: startReEngagementCron2 },
      { startInstallmentCron: startInstallmentCron2 },
      { startNpsCron: startNpsCron2 },
      { startDigestCron: startDigestCron2 }
    ] = await Promise.all([
      Promise.resolve().then(() => (init_automationWorker(), automationWorker_exports)),
      Promise.resolve().then(() => (init_communicationWorker(), communicationWorker_exports)),
      Promise.resolve().then(() => (init_slaWorker(), slaWorker_exports)),
      Promise.resolve().then(() => (init_followUpWorker(), followUpWorker_exports)),
      Promise.resolve().then(() => (init_reEngagementWorker(), reEngagementWorker_exports)),
      Promise.resolve().then(() => (init_installmentWorker(), installmentWorker_exports)),
      Promise.resolve().then(() => (init_npsWorker(), npsWorker_exports)),
      Promise.resolve().then(() => (init_digestWorker(), digestWorker_exports)),
      Promise.resolve().then(() => (init_webhookWorker(), webhookWorker_exports)),
      Promise.resolve().then(() => (init_slaQueue(), slaQueue_exports)),
      Promise.resolve().then(() => (init_reEngagementQueue(), reEngagementQueue_exports)),
      Promise.resolve().then(() => (init_installmentQueue(), installmentQueue_exports)),
      Promise.resolve().then(() => (init_npsQueue(), npsQueue_exports)),
      Promise.resolve().then(() => (init_digestQueue(), digestQueue_exports))
    ]);
    workers.push(
      startAutomationWorker2(),
      startCommunicationWorker2(),
      startSlaWorker2(),
      startFollowUpWorker2(),
      startReEngagementWorker2(),
      startInstallmentWorker2(),
      startNpsWorker2(),
      startDigestWorker2(),
      startWebhookWorker2()
    );
    logger_default.info({ count: workers.length }, "BullMQ workers started");
    const tenantIds = Object.keys(getRegistry().tenants);
    await Promise.all([
      startSlaCron2(tenantIds),
      startReEngagementCron2(tenantIds),
      startInstallmentCron2(tenantIds),
      startNpsCron2(tenantIds),
      startDigestCron2(tenantIds)
    ]);
    logger_default.info("CRON jobs scheduled");
  } else {
    logger_default.warn(
      "Redis unavailable \u2014 BullMQ workers/crons skipped. Queued tasks (email, SMS, automation) will not run."
    );
  }
  const stopScheduler = startScheduler();
  const { httpServer } = createApp();
  await new Promise((resolve) => {
    httpServer.listen(env.PORT, () => {
      logger_default.info({ port: env.PORT }, "CRM server listening");
      resolve();
    });
  });
  const shutdown = async (signal) => {
    logger_default.info({ signal }, "Shutting down...");
    stopScheduler();
    await Promise.all(workers.map((w) => w.close()));
    await closeAllPools();
    httpServer.close(() => {
      logger_default.info("HTTP server closed");
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 1e4);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}
main().catch((err) => {
  console.error("Fatal startup error:", err);
  process.exit(1);
});
//# sourceMappingURL=server.js.map
