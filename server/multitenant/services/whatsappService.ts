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

  async uploadMedia(
    buffer: Buffer,
    mimeType: string,
    filename: string,
    config?: WhatsAppConfig
  ): Promise<string> {
    const base = `https://graph.facebook.com/${config?.apiVersion || env.META_API_VERSION}`;
    const { phoneNumberId, accessToken } = requireSender(config);
    const form = new FormData();
    form.append("messaging_product", "whatsapp");
    form.append("type", mimeType);
    form.append("file", new Blob([new Uint8Array(buffer)], { type: mimeType }), filename || "file");

    const res = await fetch(`${base}/${phoneNumberId}/media`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    });
    const data = (await res.json()) as { id?: string; error?: { message?: string } };
    if (!res.ok || !data.id) {
      throw new Error(data.error?.message || "Failed to upload media to Meta");
    }
    return data.id;
  },

  async sendMedia(
    phone: string,
    mediaType: "image" | "video" | "audio" | "document",
    mediaId: string,
    opts?: { caption?: string; filename?: string },
    config?: WhatsAppConfig
  ): Promise<string> {
    const base = `https://graph.facebook.com/${config?.apiVersion || env.META_API_VERSION}`;
    const { phoneNumberId, accessToken } = requireSender(config);
    const mediaPayload: Record<string, string> = { id: mediaId };
    if (opts?.caption && mediaType !== "audio") mediaPayload.caption = opts.caption;
    if (mediaType === "document" && opts?.filename) mediaPayload.filename = opts.filename;

    const res = await axios.post(
      `${base}/${phoneNumberId}/messages`,
      {
        messaging_product: "whatsapp",
        to: phone.replace(/\D/g, ""),
        type: mediaType,
        [mediaType]: mediaPayload,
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
    logger.debug({ phone, mediaType, wamid }, "WhatsApp media sent");
    return wamid;
  },
};
