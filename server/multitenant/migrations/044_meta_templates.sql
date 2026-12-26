-- Details Meta needs when a WhatsApp template is submitted from the CRM
ALTER TABLE message_templates
  ADD COLUMN IF NOT EXISTS meta_language VARCHAR(10),
  ADD COLUMN IF NOT EXISTS meta_category VARCHAR(20),
  ADD COLUMN IF NOT EXISTS meta_header VARCHAR(60),
  ADD COLUMN IF NOT EXISTS meta_footer VARCHAR(60);
