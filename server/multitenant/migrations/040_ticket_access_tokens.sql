-- Passwordless access to a ticket for the public customer portal — no customer
-- account/login system, just a long-lived hashed token handed out at ticket creation
-- (and re-derivable by emailing it again, once email is wired up) that the customer
-- keeps to check status / reply. Reusable (not single-use), unlike password-reset
-- tokens, since a customer should be able to revisit their ticket repeatedly.

CREATE TABLE ticket_access_tokens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id   UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  token_hash  VARCHAR(64) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ticket_access_tokens_ticket ON ticket_access_tokens(ticket_id);
