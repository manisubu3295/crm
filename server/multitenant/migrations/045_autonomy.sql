-- One checked path for automatic messages, consent, sending hours, sequences and reports.

ALTER TABLE outreach_settings
  ADD COLUMN IF NOT EXISTS send_start_hour  INTEGER NOT NULL DEFAULT 10 CHECK (send_start_hour BETWEEN 0 AND 23),
  ADD COLUMN IF NOT EXISTS send_end_hour    INTEGER NOT NULL DEFAULT 18 CHECK (send_end_hour BETWEEN 1 AND 24),
  ADD COLUMN IF NOT EXISTS send_sundays     BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS auto_approve     BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS auto_daily_limit INTEGER NOT NULL DEFAULT 10;

-- origin: who decided to send. 'manual' is a person; anything else obeys sending hours and consent.
ALTER TABLE outreach_messages
  ADD COLUMN IF NOT EXISTS origin      VARCHAR(20) NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS param_names JSONB;

ALTER TABLE message_templates
  ADD COLUMN IF NOT EXISTS meta_named BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE leads
  ADD COLUMN IF NOT EXISTS consent_status VARCHAR(20) NOT NULL DEFAULT 'unknown'
    CHECK (consent_status IN ('unknown','opted_in','refused')),
  ADD COLUMN IF NOT EXISTS consent_source VARCHAR(100),
  ADD COLUMN IF NOT EXISTS consent_at     TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reply_intent   VARCHAR(30);

-- People who already wrote to us, or filled in our own forms, have agreed to be contacted.
UPDATE leads SET consent_status = 'opted_in', consent_source = 'existing reply or enquiry', consent_at = now()
 WHERE consent_status = 'unknown' AND NOT opt_out AND NOT do_not_contact
   AND (last_reply_at IS NOT NULL
        OR id IN (SELECT lead_id FROM communication_logs WHERE direction = 'inbound')
        OR id IN (SELECT lead_id FROM public_enquiries WHERE lead_id IS NOT NULL));
UPDATE leads SET consent_status = 'refused' WHERE opt_out OR do_not_contact;

CREATE TABLE IF NOT EXISTS sequences (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       VARCHAR(200) NOT NULL,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sequence_steps (
  sequence_id UUID NOT NULL REFERENCES sequences(id) ON DELETE CASCADE,
  step_no     INTEGER NOT NULL,
  delay_days  INTEGER NOT NULL DEFAULT 0 CHECK (delay_days BETWEEN 0 AND 90),
  template_id UUID NOT NULL REFERENCES message_templates(id),
  PRIMARY KEY (sequence_id, step_no)
);

CREATE TABLE IF NOT EXISTS sequence_enrollments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sequence_id UUID NOT NULL REFERENCES sequences(id) ON DELETE CASCADE,
  lead_id     UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  next_step   INTEGER NOT NULL DEFAULT 1,
  next_run_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status      VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','stopped')),
  stop_reason VARCHAR(200),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (sequence_id, lead_id)
);
CREATE INDEX IF NOT EXISTS idx_seq_enroll_due ON sequence_enrollments(next_run_at) WHERE status = 'active';

-- Makes timed triggers and alerts fire once.
CREATE TABLE IF NOT EXISTS trigger_log (
  key      VARCHAR(200) PRIMARY KEY,
  fired_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS daily_reports (
  report_date DATE PRIMARY KEY,
  data        JSONB NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- These triggers never fired before. Switch their rules off so nothing starts messaging by surprise.
UPDATE automation_rules SET trigger_event = 'payment_pending_24h', is_active = FALSE
 WHERE trigger_event = 'payment_pending_reminder';
UPDATE automation_rules SET is_active = FALSE
 WHERE trigger_event IN ('no_response_24h','payment_pending_24h','demo_scheduled','demo_reminder');
