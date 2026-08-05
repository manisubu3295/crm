-- Add twilio_whatsapp as a supported communication channel
ALTER TYPE channel ADD VALUE IF NOT EXISTS 'twilio_whatsapp';
