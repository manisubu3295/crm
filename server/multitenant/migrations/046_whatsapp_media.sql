-- Store Meta WhatsApp inbound media metadata on communication logs
ALTER TABLE communication_logs
  ADD COLUMN IF NOT EXISTS media_id VARCHAR(200),
  ADD COLUMN IF NOT EXISTS media_type VARCHAR(30),
  ADD COLUMN IF NOT EXISTS media_mime VARCHAR(100),
  ADD COLUMN IF NOT EXISTS media_filename VARCHAR(300);
