-- External outreach API (Chella): sales fields, approval-gated messages, audit, idempotency.
-- Additive only.

ALTER TABLE leads
  ADD COLUMN company_name                VARCHAR(200),
  ADD COLUMN contact_name                VARCHAR(200),
  ADD COLUMN whatsapp_number             VARCHAR(20),
  ADD COLUMN address                     TEXT,
  ADD COLUMN product_interest            VARCHAR(150),
  ADD COLUMN lead_source                 VARCHAR(100),
  ADD COLUMN priority                    VARCHAR(10) NOT NULL DEFAULT 'medium'
                                         CHECK (priority IN ('high','medium','low')),
  ADD COLUMN current_software            VARCHAR(200),
  ADD COLUMN counters_or_billing_systems VARCHAR(200),
  ADD COLUMN main_problem                TEXT,
  ADD COLUMN demo_at                     TIMESTAMPTZ,
  ADD COLUMN quotation_amount            NUMERIC(12,2),
  ADD COLUMN next_follow_up_at           TIMESTAMPTZ,
  ADD COLUMN do_not_contact              BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN opt_out                     BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN notes                       TEXT,
  ADD COLUMN source_url                  TEXT,
  ADD COLUMN last_reply_at               TIMESTAMPTZ,
  ADD COLUMN is_test                     BOOLEAN NOT NULL DEFAULT FALSE,
  -- TRUE for leads created through the API: no automation, campaign or bot may message them.
  ADD COLUMN auto_messaging_blocked      BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE outreach_messages (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id             UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  channel             VARCHAR(20) NOT NULL CHECK (channel IN ('whatsapp','sms','email')),
  template_name       VARCHAR(200),
  template_variables  JSONB NOT NULL DEFAULT '[]',
  language            VARCHAR(20) NOT NULL DEFAULT 'en',
  subject             VARCHAR(500),
  body                TEXT NOT NULL,
  scheduled_for       TIMESTAMPTZ,
  status              VARCHAR(20) NOT NULL DEFAULT 'pending_approval'
                      CHECK (status IN ('pending_approval','approved','queued','sent','delivered',
                                        'read','replied','failed','cancelled','rejected')),
  simulated           BOOLEAN NOT NULL DEFAULT FALSE,
  content_hash        VARCHAR(64),
  created_by          VARCHAR(200) NOT NULL,
  approved_by         VARCHAR(200),
  approved_at         TIMESTAMPTZ,
  sent_by             VARCHAR(200),
  sent_at             TIMESTAMPTZ,
  delivered_at        TIMESTAMPTZ,
  read_at             TIMESTAMPTZ,
  provider            VARCHAR(30),
  provider_message_id VARCHAR(300),
  error_message       TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_outreach_messages_lead     ON outreach_messages(lead_id);
CREATE INDEX idx_outreach_messages_status   ON outreach_messages(status, created_at DESC);
CREATE INDEX idx_outreach_messages_provider ON outreach_messages(provider_message_id)
  WHERE provider_message_id IS NOT NULL;

CREATE TABLE lead_activities (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id     UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  type        VARCHAR(30) NOT NULL,
  title       VARCHAR(300) NOT NULL,
  description TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by  VARCHAR(200) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_lead_activities_lead ON lead_activities(lead_id, occurred_at DESC);

CREATE TABLE audit_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_type  VARCHAR(10) NOT NULL,  -- api_key | user | system
  actor_id    VARCHAR(100),
  actor_name  VARCHAR(200) NOT NULL,
  action      VARCHAR(60) NOT NULL,
  entity_type VARCHAR(30),
  entity_id   VARCHAR(100),
  details     JSONB NOT NULL DEFAULT '{}'
);
CREATE INDEX idx_audit_logs_at     ON audit_logs(at DESC);
CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id);

CREATE TABLE idempotency_keys (
  actor_id     VARCHAR(100) NOT NULL,
  key          VARCHAR(200) NOT NULL,
  request_hash VARCHAR(64) NOT NULL,
  status_code  INTEGER,              -- NULL while the first request is still running
  response     JSONB,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_id, key)
);

-- Single row. Safe defaults: nothing real is sent until an admin turns these.
CREATE TABLE outreach_settings (
  id                  INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  is_enabled          BOOLEAN NOT NULL DEFAULT FALSE,  -- set on first API key / settings save
  sending_enabled     BOOLEAN NOT NULL DEFAULT FALSE,
  test_mode           BOOLEAN NOT NULL DEFAULT TRUE,
  daily_message_limit INTEGER NOT NULL DEFAULT 50 CHECK (daily_message_limit >= 0),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO outreach_settings (id) VALUES (1);

ALTER TABLE tasks ADD COLUMN due_notified_at TIMESTAMPTZ;
-- Don't announce the whole backlog as "task.due" on first run.
UPDATE tasks SET due_notified_at = now() WHERE due_at <= now();
