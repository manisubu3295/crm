import axios from "axios";
import { env } from "../env.js";
import logger from "../logger.js";

export type EmailConfig = {
  apiKey?: string;
  fromEmail?: string;
  fromName?: string;
};

export const emailService = {
  async send(
    to: string,
    subject: string,
    htmlBody: string,
    toName?: string,
    config?: EmailConfig
  ): Promise<string> {
    if (!to) throw new Error("Email recipient is empty");

    const fromEmail = config?.fromEmail || env.EMAIL_FROM;
    const fromName = config?.fromName || env.EMAIL_FROM_NAME;
    const apiKey = config?.apiKey || env.SENDGRID_API_KEY;

    const payload = {
      personalizations: [{ to: [{ email: to, name: toName ?? to }] }],
      from: { email: fromEmail, name: fromName },
      subject,
      content: [{ type: "text/html", value: htmlBody }],
    };

    const res = await axios.post(
      "https://api.sendgrid.com/v3/mail/send",
      payload,
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
      }
    );

    // SendGrid returns message id in X-Message-Id header
    const msgId = (res.headers["x-message-id"] as string) ?? `sg-${Date.now()}`;
    logger.debug({ to, subject, msgId }, "Email sent via SendGrid");
    return msgId;
  },
};
