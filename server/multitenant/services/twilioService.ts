import twilio from "twilio";
import { env } from "../env.js";
import logger from "../logger.js";

export type TwilioConfig = {
  accountSid?: string;
  authToken?: string;
  whatsappFrom?: string;
};

function getClient(config?: TwilioConfig) {
  const accountSid = config?.accountSid || env.TWILIO_ACCOUNT_SID;
  const authToken = config?.authToken || env.TWILIO_AUTH_TOKEN;
  if (!accountSid || !authToken) {
    throw new Error("Twilio credentials not configured (TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN)");
  }
  return twilio(accountSid, authToken);
}

export const twilioService = {
  /**
   * Send a plain-text WhatsApp message via Twilio.
   */
  async sendText(phone: string, body: string, config?: TwilioConfig): Promise<string> {
    const client = getClient(config);
    const digits = phone.replace(/\D/g, "");
    // Only prepend India country code for bare 10-digit numbers (no explicit + prefix)
    const hasCountryCode = phone.trimStart().startsWith("+");
    const e164 = (!hasCountryCode && digits.length === 10) ? `91${digits}` : digits;
    const to = phone.startsWith("whatsapp:") ? phone : `whatsapp:+${e164}`;

    const message = await client.messages.create({
      from: config?.whatsappFrom || env.TWILIO_WHATSAPP_FROM,
      body,
      to,
    });

    logger.debug({ to, sid: message.sid }, "Twilio WhatsApp text sent");
    return message.sid;
  },

  /**
   * Send a Twilio Content Template WhatsApp message.
   * @param phone   Recipient phone number (digits only or E.164)
   * @param contentSid  Twilio Content Template SID (HXxxx...)
   * @param contentVariables  Variable map, e.g. { "1": "12/1", "2": "3pm" }
   */
  async sendTemplate(
    phone: string,
    contentSid: string,
    contentVariables: Record<string, string> = {},
    config?: TwilioConfig
  ): Promise<string> {
    const client = getClient(config);
    const digits = phone.replace(/\D/g, "");
    const hasCountryCode = phone.trimStart().startsWith("+");
    const e164 = (!hasCountryCode && digits.length === 10) ? `91${digits}` : digits;
    const to = phone.startsWith("whatsapp:") ? phone : `whatsapp:+${e164}`;

    const message = await client.messages.create({
      from: config?.whatsappFrom || env.TWILIO_WHATSAPP_FROM,
      contentSid,
      contentVariables: JSON.stringify(contentVariables),
      to,
    } as Parameters<typeof client.messages.create>[0]);

    logger.debug({ to, contentSid, sid: message.sid }, "Twilio WhatsApp template sent");
    return message.sid;
  },
};
