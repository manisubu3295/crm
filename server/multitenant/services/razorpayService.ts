import axios from "axios";
import crypto from "crypto";
import { env } from "../env.js";
import logger from "../logger.js";

const BASE = "https://api.razorpay.com/v1";

export type RazorpayConfig = {
  keyId?: string;
  keySecret?: string;
  webhookSecret?: string;
};

function authHeader(config?: RazorpayConfig) {
  const keyId = config?.keyId || env.RAZORPAY_KEY_ID;
  const keySecret = config?.keySecret || env.RAZORPAY_KEY_SECRET;
  const cred = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
  return { Authorization: `Basic ${cred}`, "Content-Type": "application/json" };
}

export const razorpayService = {
  isConfigured(config?: RazorpayConfig): boolean {
    return !!((config?.keyId || env.RAZORPAY_KEY_ID) && (config?.keySecret || env.RAZORPAY_KEY_SECRET));
  },

  /** Create a Razorpay payment link and return the short URL */
  async createPaymentLink(opts: {
    amount: number;        // in rupees (will be converted to paise)
    leadName: string;
    leadPhone: string;
    leadEmail?: string;
    description: string;
    receiptId: string;
    expireBy?: Date;       // optional expiry
  }, config?: RazorpayConfig): Promise<{ id: string; short_url: string }> {
    if (!this.isConfigured(config)) {
      throw new Error("Razorpay credentials not configured");
    }

    const body: Record<string, unknown> = {
      amount: Math.round(opts.amount * 100),  // paise
      currency: "INR",
      accept_partial: false,
      description: opts.description,
      receipt: opts.receiptId,
      customer: {
        name: opts.leadName,
        contact: opts.leadPhone.replace(/\D/g, ""),
        ...(opts.leadEmail ? { email: opts.leadEmail } : {}),
      },
      notify: { sms: true, email: !!opts.leadEmail, whatsapp: false },
      reminder_enable: true,
    };

    if (opts.expireBy) {
      body["expire_by"] = Math.floor(opts.expireBy.getTime() / 1000);
    }

    const res = await axios.post(`${BASE}/payment_links`, body, { headers: authHeader(config) });
    logger.info({ receiptId: opts.receiptId, linkId: res.data.id }, "Razorpay payment link created");
    return { id: res.data.id, short_url: res.data.short_url };
  },

  /** Verify webhook signature from Razorpay */
  verifyWebhookSignature(rawBody: string, signature: string, config?: RazorpayConfig): boolean {
    const secret = config?.webhookSecret || env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) return false;
    const expected = crypto
      .createHmac("sha256", secret)
      .update(rawBody)
      .digest("hex");
    return signature === expected;
  },
};
