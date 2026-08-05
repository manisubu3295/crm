-- Standalone support ticketing — independent of leads/sales pipeline. A ticket can
-- optionally reference a lead (for context) but exists for post-sale support,
-- complaints, or general issues, with its own status/priority lifecycle.

CREATE SEQUENCE IF NOT EXISTS ticket_no_seq START 1001;

CREATE TABLE tickets (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_no        VARCHAR(30) UNIQUE,
  subject          VARCHAR(300) NOT NULL,
  description      TEXT,
  status           VARCHAR(20) NOT NULL DEFAULT 'open',    -- open | pending | resolved | closed
  priority         VARCHAR(10) NOT NULL DEFAULT 'medium',  -- low | medium | high | urgent
  channel          VARCHAR(20) NOT NULL DEFAULT 'manual',  -- manual | whatsapp | portal | chatbot
  lead_id          UUID REFERENCES leads(id),
  requester_name   VARCHAR(200),
  requester_phone  VARCHAR(20),
  requester_email  VARCHAR(150),
  assigned_to      UUID REFERENCES users(id),
  created_by       UUID REFERENCES users(id),              -- NULL when customer/bot-created
  resolved_at      TIMESTAMPTZ,
  closed_at        TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_tickets_status ON tickets(status);
CREATE INDEX idx_tickets_assigned_to ON tickets(assigned_to);
CREATE INDEX idx_tickets_lead_id ON tickets(lead_id);
CREATE INDEX idx_tickets_created_at ON tickets(created_at);

CREATE OR REPLACE FUNCTION generate_ticket_no()
RETURNS TRIGGER AS $$
BEGIN
  NEW.ticket_no := 'TKT-' || TO_CHAR(now(), 'YYYY') || '-' || LPAD(nextval('ticket_no_seq')::TEXT, 4, '0');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_ticket_no
  BEFORE INSERT ON tickets
  FOR EACH ROW
  WHEN (NEW.ticket_no IS NULL)
  EXECUTE FUNCTION generate_ticket_no();

CREATE TABLE ticket_comments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id    UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  author_type  VARCHAR(10) NOT NULL, -- staff | customer | system | bot
  author_id    UUID REFERENCES users(id),
  author_name  VARCHAR(200),
  body         TEXT NOT NULL,
  is_internal  BOOLEAN NOT NULL DEFAULT FALSE, -- staff-only note vs. customer-visible reply
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ticket_comments_ticket ON ticket_comments(ticket_id, created_at);
