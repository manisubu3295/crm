/** API stage names <-> the CRM's existing pipeline stage keys, and outreach settings. */
import type { Pool } from "pg";

export const API_STAGES = [
  "new_lead", "contacted", "replied", "demo_booked", "demo_done",
  "quotation_sent", "won", "lost", "not_interested", "do_not_contact",
] as const;

const ALIASES: Record<string, string> = { new_lead: "new", demo_booked: "demo", won: "admitted" };
const REVERSE: Record<string, string> = Object.fromEntries(Object.entries(ALIASES).map(([api, key]) => [key, api]));

export const toStageKey = (apiStage: string) => ALIASES[apiStage] ?? apiStage;
export const toApiStage = (key: string) => REVERSE[key] ?? key;

/** Adds the stages the API needs. Only called for tenants that turn outreach on. */
export async function enableOutreach(db: Pool): Promise<void> {
  await db.query("UPDATE outreach_settings SET is_enabled = TRUE WHERE id = 1 AND NOT is_enabled");
  await db.query(
    `INSERT INTO pipeline_stages (key, label, sort_order, is_won, is_lost, color) VALUES
       ('replied',        'Replied',        2,  false, false, '#06b6d4'),
       ('demo_done',      'Demo Done',      4,  false, false, '#d97706'),
       ('quotation_sent', 'Quotation Sent', 5,  false, false, '#ea580c'),
       ('not_interested', 'Not Interested', 9,  false, true,  '#94a3b8'),
       ('do_not_contact', 'Do Not Contact', 10, false, true,  '#7f1d1d')
     ON CONFLICT (key) DO NOTHING`
  );
}

export async function getSettings(db: Pool) {
  const r = await db.query("SELECT * FROM outreach_settings WHERE id = 1");
  return r.rows[0] as {
    is_enabled: boolean; sending_enabled: boolean; test_mode: boolean; daily_message_limit: number;
    send_start_hour: number; send_end_hour: number; send_sundays: boolean;
    auto_approve: boolean; auto_daily_limit: number;
  };
}
