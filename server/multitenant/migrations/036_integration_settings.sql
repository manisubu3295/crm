-- Per-tenant provider credentials (Meta/WhatsApp, SendGrid, Msg91, Exotel, Twilio,
-- Razorpay), encrypted at rest (AES-256-GCM, see server/multitenant/lib/crypto.ts).
-- Absence of a row for a provider means "not configured for this tenant" — the
-- provider services fall back to the server's global env.* credentials in that case,
-- so existing tenants keep working unchanged until they save their own credentials.

CREATE TABLE integration_settings (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider          VARCHAR(50) UNIQUE NOT NULL,
  config_encrypted  TEXT NOT NULL,
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by        UUID REFERENCES users(id),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
