ALTER TABLE outreach_messages
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
