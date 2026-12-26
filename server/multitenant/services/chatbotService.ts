import type { Pool } from "pg";
import { whatsappService } from "./whatsappService.js";
import { integrationSettingsService } from "./integrationSettingsService.js";
import { ticketService } from "./ticketService.js";
import { notificationService } from "./notificationService.js";
import { aiChatService } from "./aiChatService.js";
import logger from "../logger.js";
import { suppressionReason } from "./outreach/contactGuard.js";

type MenuItem = { id: string; label: string; reply_type: "faq" | "ticket" | "human" | "ai"; faq_answer: string | null };

async function isEnabled(db: Pool): Promise<boolean> {
  const row = await db.query("SELECT value FROM app_settings WHERE key = 'chatbot_enabled'");
  return row.rows[0]?.value === "true";
}

async function getMenuItems(db: Pool): Promise<MenuItem[]> {
  const result = await db.query(
    "SELECT id, label, reply_type, faq_answer FROM chatbot_menu_items WHERE is_active = TRUE ORDER BY sort_order"
  );
  return result.rows;
}

async function sendText(db: Pool, phone: string, body: string): Promise<void> {
  try {
    const config = await integrationSettingsService.getConfig(db, "meta_whatsapp");
    await whatsappService.sendText(phone, body, config ?? undefined);
  } catch (err) {
    logger.warn({ err, phone }, "Chatbot WhatsApp send failed");
  }
}

function formatMenu(items: MenuItem[], prefix?: string): string {
  const lines = items.map((item, i) => `${i + 1}. ${item.label}`);
  return [
    prefix,
    "How can we help?",
    ...lines,
    "\nReply with a number.",
  ].filter(Boolean).join("\n");
}

async function getSession(db: Pool, phone: string, leadId: string): Promise<{ row: any; isNew: boolean }> {
  const existing = await db.query("SELECT * FROM chatbot_sessions WHERE phone = $1", [phone]);
  if (existing.rows[0]) return { row: existing.rows[0], isNew: false };
  const created = await db.query(
    "INSERT INTO chatbot_sessions (phone, lead_id, state) VALUES ($1,$2,'menu') RETURNING *",
    [phone, leadId]
  );
  return { row: created.rows[0], isNew: true };
}

async function setSessionState(db: Pool, phone: string, state: string, context: Record<string, unknown> = {}) {
  await db.query(
    "UPDATE chatbot_sessions SET state = $2, context = $3, updated_at = now() WHERE phone = $1",
    [phone, state, JSON.stringify(context)]
  );
}

export const chatbotService = {
  /** Called whenever a staff member sends a WhatsApp message to a lead through the
   * normal "Send Message" flow — the bot must never talk over a live human agent. */
  async markHumanHandoff(db: Pool, phone: string, leadId: string): Promise<void> {
    await db.query(
      `INSERT INTO chatbot_sessions (phone, lead_id, state)
       VALUES ($1,$2,'human_handoff')
       ON CONFLICT (phone) DO UPDATE SET state = 'human_handoff', updated_at = now()`,
      [phone, leadId]
    );
  },

  async handleInboundMessage(db: Pool, tenantId: string, phone: string, leadId: string, message: string): Promise<void> {
    if (!(await isEnabled(db))) return;
    // Opted-out and API-managed leads get no bot replies: their messages need approval.
    if (await suppressionReason(db, { leadId, phone }, true)) return;

    const { row: session, isNew } = await getSession(db, phone, leadId);
    if (session.state === "human_handoff") return; // a real agent has this conversation — stay silent

    const trimmed = message.trim();

    // First-ever message from this number — greet with the menu instead of trying
    // to interpret it as a menu choice.
    if (isNew) {
      await this.sendInitialMenu(db, phone);
      return;
    }

    if (session.state === "awaiting_ticket_subject") {
      await setSessionState(db, phone, "awaiting_ticket_description", { subject: trimmed });
      await sendText(db, phone, "Got it. Please describe the issue in a bit more detail.");
      return;
    }

    if (session.state === "awaiting_ticket_description") {
      const subject = (session.context as any)?.subject ?? "WhatsApp support request";
      const leadRow = await db.query("SELECT full_name FROM leads WHERE id = $1", [leadId]);
      const ticket = await ticketService.create(db, tenantId, {
        subject,
        description: trimmed,
        channel: "chatbot",
        leadId,
        requesterName: leadRow.rows[0]?.full_name ?? null,
        requesterPhone: phone,
      });
      await setSessionState(db, phone, "menu");
      await sendText(db, phone, `Thanks — your ticket ${ticket.ticket_no} has been created. Our team will follow up soon.`);
      return;
    }

    // In "menu" state: interpret a numeric reply against the active menu.
    const items = await getMenuItems(db);
    if (!items.length) return; // nothing configured — nothing to do

    const choice = parseInt(trimmed, 10);
    const picked = Number.isInteger(choice) ? items[choice - 1] : undefined;

    if (!picked) {
      // Free text that isn't a menu number — try the AI fallback if any menu item
      // opts into it, else just re-show the menu.
      const aiEnabled = items.some((i) => i.reply_type === "ai");
      if (aiEnabled) {
        const reply = await aiChatService.getReply(db, tenantId, leadId, trimmed);
        if (reply) {
          await sendText(db, phone, reply);
          return;
        }
      }
      await sendText(db, phone, formatMenu(items, "Sorry, I didn't understand that."));
      return;
    }

    switch (picked.reply_type) {
      case "faq":
        await sendText(db, phone, picked.faq_answer || "Thanks for your message!");
        await setSessionState(db, phone, "menu");
        break;

      case "human": {
        await this.markHumanHandoff(db, phone, leadId);
        await sendText(db, phone, "Connecting you with a team member — they'll be with you shortly.");
        const manager = await db.query(
          "SELECT id FROM users WHERE role IN ('manager','admin') AND is_active = TRUE ORDER BY role DESC LIMIT 1"
        );
        if (manager.rows[0]) {
          notificationService.notify(db, tenantId, manager.rows[0].id, "chatbot_handoff",
            "A WhatsApp conversation needs a human reply", { leadId }).catch(() => {});
        }
        break;
      }

      case "ticket":
        await setSessionState(db, phone, "awaiting_ticket_subject");
        await sendText(db, phone, "What's the subject of your issue?");
        break;

      case "ai": {
        const reply = await aiChatService.getReply(db, tenantId, leadId, trimmed);
        await sendText(db, phone, reply || "Let me connect you with a team member for that.");
        if (!reply) await this.markHumanHandoff(db, phone, leadId);
        else await setSessionState(db, phone, "menu");
        break;
      }
    }
  },

  async sendInitialMenu(db: Pool, phone: string): Promise<void> {
    const items = await getMenuItems(db);
    if (!items.length) return;
    await sendText(db, phone, formatMenu(items));
  },
};
