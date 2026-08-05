-- Outbound webhooks (external apps subscribe to CRM events) and API keys (external
-- apps pull/push data via REST). Lets any business wire this CRM into Zapier, Make,
-- their own backend, etc.

CREATE TABLE webhook_subscriptions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name         VARCHAR(150) NOT NULL,
  target_url   TEXT NOT NULL,
  event_types  TEXT[] NOT NULL,
  secret       VARCHAR(64) NOT NULL,
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  created_by   UUID REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- subscription_id is nullable so ad-hoc "webhook" automation-rule actions (a one-off
-- URL on a rule, not a durable subscription an admin manages) can log deliveries too.
CREATE TABLE webhook_deliveries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id UUID REFERENCES webhook_subscriptions(id) ON DELETE CASCADE,
  target_url      TEXT NOT NULL,
  event_type      VARCHAR(50) NOT NULL,
  payload         JSONB NOT NULL,
  status          VARCHAR(20) NOT NULL DEFAULT 'pending', -- pending | success | failed
  response_status INTEGER,
  response_body   TEXT,
  attempt         INTEGER NOT NULL DEFAULT 1,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  delivered_at    TIMESTAMPTZ
);
CREATE INDEX idx_webhook_deliveries_sub ON webhook_deliveries(subscription_id, created_at DESC);

-- API keys for external systems to call the CRM's REST API (POST leads in, GET data out)
-- instead of/alongside JWT user logins. Hashed at rest (SHA-256 — high-entropy random
-- token, not a low-entropy password, so a fast hash is appropriate here).
CREATE TABLE api_keys (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label        VARCHAR(150) NOT NULL,
  key_hash     VARCHAR(64) UNIQUE NOT NULL,
  key_preview  VARCHAR(12) NOT NULL,
  scopes       TEXT[] NOT NULL DEFAULT '{}',
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  created_by   UUID REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ
);
