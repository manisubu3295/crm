-- Menu-driven WhatsApp chatbot. Menu items are tenant-editable (Settings > Chatbot),
-- not hardcoded to one vertical — same configurability pattern as pipeline_stages
-- (035) and custom_field_defs. chatbot_sessions tracks each phone number's place in
-- the conversation flow so multi-step interactions (e.g. "report an issue" -> asks
-- for subject -> asks for description -> creates a ticket) survive across messages.

CREATE TABLE chatbot_menu_items (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  label       VARCHAR(200) NOT NULL,
  reply_type  VARCHAR(20) NOT NULL DEFAULT 'faq', -- faq | ticket | human | ai
  faq_answer  TEXT,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE chatbot_sessions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone       VARCHAR(20) UNIQUE NOT NULL,
  lead_id     UUID REFERENCES leads(id),
  state       VARCHAR(30) NOT NULL DEFAULT 'menu', -- menu | awaiting_ticket_subject | awaiting_ticket_description | human_handoff
  context     JSONB NOT NULL DEFAULT '{}',
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Sensible generic default so the feature works out of the box for any business —
-- tenant can edit/reorder/disable via Settings > Chatbot.
INSERT INTO chatbot_menu_items (sort_order, label, reply_type, faq_answer) VALUES
  (1, 'Talk to sales',                    'human',  NULL),
  (2, 'Report an issue / get support',    'ticket', NULL),
  (3, 'Business hours',                   'faq',    'We are available Monday-Saturday, 9am-6pm.'),
  (4, 'Something else',                   'ai',     NULL);

-- Chatbot on/off (default off — opt-in per tenant)
INSERT INTO app_settings (key, value) VALUES ('chatbot_enabled', 'false')
  ON CONFLICT (key) DO NOTHING;

-- Inbound WhatsApp messages from numbers with no existing lead now auto-create one
-- (needed so the chatbot can actually engage first-time contacts) — needs its own
-- source value for accurate attribution.
ALTER TYPE lead_source ADD VALUE IF NOT EXISTS 'whatsapp';
