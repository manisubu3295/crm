import type { Pool } from "pg";
import axios from "axios";
import { integrationSettingsService } from "./integrationSettingsService.js";
import logger from "../logger.js";

type AiConfig = { provider?: string; apiKey?: string; model?: string; systemPrompt?: string };

const DEFAULT_SYSTEM_PROMPT =
  "You are a helpful customer support assistant for this business, replying over WhatsApp. " +
  "Answer questions concisely using only what's evident from the conversation. " +
  "Never invent prices, policies, or facts you don't actually know — if you're unsure or the " +
  "customer needs something you can't help with, say so and offer to connect them with a human " +
  "team member. Keep replies short (a few sentences).";

/**
 * AI fallback for the chatbot's "something else" / unrecognized-input path. Reuses
 * the same per-tenant credential system as WhatsApp/Email/SMS/IVR/Razorpay (Settings
 * > Integrations) — configured once, no separate AI-specific setup screen needed.
 * Returns null (not a thrown error) on any failure — missing config, invalid key,
 * network error, unknown provider — so the chatbot can fall back to a human handoff
 * instead of leaving the customer stuck or crashing the webhook handler.
 */
export const aiChatService = {
  async getReply(db: Pool, tenantId: string, leadId: string, message: string): Promise<string | null> {
    const config = await integrationSettingsService.getConfig<AiConfig>(db, "ai_assistant");
    if (!config?.apiKey) return null;

    try {
      const history = await db.query(
        `SELECT direction, body FROM communication_logs
         WHERE lead_id = $1 AND channel = 'whatsapp' AND body IS NOT NULL AND body <> ''
         ORDER BY created_at DESC LIMIT 10`,
        [leadId]
      );
      const messages = history.rows
        .reverse()
        .map((r: any) => ({ role: r.direction === "inbound" ? "user" : "assistant", content: r.body }));
      messages.push({ role: "user", content: message });

      const systemPrompt = config.systemPrompt?.trim() || DEFAULT_SYSTEM_PROMPT;
      const provider = config.provider || "anthropic";

      if (provider === "anthropic") {
        const res = await axios.post(
          "https://api.anthropic.com/v1/messages",
          { model: config.model || "claude-3-5-haiku-20241022", max_tokens: 300, system: systemPrompt, messages },
          {
            headers: { "x-api-key": config.apiKey, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
            timeout: 15000,
          }
        );
        const text = res.data?.content?.[0]?.text?.trim();
        return text || null;
      }

      if (provider === "openai") {
        const res = await axios.post(
          "https://api.openai.com/v1/chat/completions",
          { model: config.model || "gpt-4o-mini", max_tokens: 300, messages: [{ role: "system", content: systemPrompt }, ...messages] },
          { headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" }, timeout: 15000 }
        );
        const text = res.data?.choices?.[0]?.message?.content?.trim();
        return text || null;
      }

      logger.warn({ tenantId, provider }, "Unknown AI provider configured for ai_assistant");
      return null;
    } catch (err) {
      logger.warn({ err, tenantId, leadId }, "AI chat fallback failed — falling back to human handoff");
      return null;
    }
  },
};
