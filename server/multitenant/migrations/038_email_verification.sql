-- Email verification for self-service signup — mirrors the password_reset_tokens
-- pattern (032_password_reset.sql). Verification is non-blocking: new accounts get
-- full access immediately, with a dismissible "verify your email" banner client-side.

ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE email_verification_tokens (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_evt_user ON email_verification_tokens(user_id);
