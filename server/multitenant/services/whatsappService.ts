import axios from "axios";
import { env } from "../env.js";
import logger from "../logger.js";

export type WhatsAppConfig = {
  phoneNumberId?: string;
  accessToken?: string;
  appSecret?: string;
  apiVersion?: string;
};

function requireSender(config?: WhatsAppConfig) {
  if (!config?.phoneNumberId || !config.accessToken) throw new Error("WhatsApp is not connected for this account");
  return { phoneNumberId: config.phoneNumberId, accessToken: config.accessToken };
}

export const whatsappService = {
  async sendText(phone: string, body: string, config?: WhatsAppConfig): Promise<string> {
    const base = `https://graph.facebook.com/${config?.apiVersion || env.META_API_VERSION}`;
    const { phoneNumberId, accessToken } = requireSender(config);

    const res = await axios.post(
      `${base}/${phoneNumberId}/messages`,
      {
        messaging_product: "whatsapp",
        to: phone.replace(/\D/g, ""),
        type: "text",
        text: { body },
      },
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        timeout: 15_000,
      }
    );
    const wamid = res.data?.messages?.[0]?.id as string;
    logger.debug({ phone, wamid }, "WhatsApp message sent");
    return wamid;
  },

  async sendTemplate(
    phone: string,
    templateName: string,
    components: unknown[],
    config?: WhatsAppConfig,
    language = "en"
  ): Promise<string> {
    const base = `https://graph.facebook.com/${config?.apiVersion || env.META_API_VERSION}`;
    const { phoneNumberId, accessToken } = requireSender(config);

    const res = await axios.post(
      `${base}/${phoneNumberId}/messages`,
      {
        messaging_product: "whatsapp",
        to: phone.replace(/\D/g, ""),
        type: "template",
        template: {
          name: templateName,
          language: { code: language },
          components,
        },
      },
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        timeout: 15_000,
      }
    );
    return res.data?.messages?.[0]?.id as string;
  },

  async verifyWebhookSignature(body: Buffer, signature: string, config?: WhatsAppConfig): Promise<boolean> {
    const crypto = await import("crypto");
    const expected = `sha256=${crypto
      .createHmac("sha256", config?.appSecret || env.META_APP_SECRET || "")
      .update(body)
      .digest("hex")}`;
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  },
};
