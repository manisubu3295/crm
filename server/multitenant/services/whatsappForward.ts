/** Passes Meta's WhatsApp events on to a second system that shares the same number.
 * The body and signature go unchanged, so the receiver can verify them itself. */
import axios from "axios";
import logger from "../logger.js";

export async function forwardWhatsAppEvent(url: string, rawBody: Buffer, signature: string | undefined): Promise<void> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await axios.post(url, rawBody, {
        headers: { "Content-Type": "application/json", ...(signature ? { "X-Hub-Signature-256": signature } : {}) },
        timeout: 8000,
      });
      return;
    } catch (err) {
      if (attempt === 3) logger.error({ err: (err as Error).message }, "Could not forward WhatsApp event");
      else await new Promise((r) => setTimeout(r, attempt * 2000));
    }
  }
}
