/** Every customer-facing send in the CRM goes through this check. */
import type { Pool, PoolClient } from "pg";
import { phoneKey, sqlPhoneKey } from "./util.js";

export type Recipient = { leadId?: string; phone?: string | null; email?: string | null };

/** Why this recipient must not be messaged, or null if they may be.
 * `automated` = no human chose to send this particular message. */
export async function suppressionReason(
  db: Pool | PoolClient,
  to: Recipient,
  automated: boolean
): Promise<"do_not_contact" | "opt_out" | "auto_messaging_blocked" | null> {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (to.leadId) { params.push(to.leadId); conditions.push(`id = $${params.length}`); }
  const key = phoneKey(to.phone);
  if (key) {
    params.push(key);
    conditions.push(`${sqlPhoneKey("phone")} = $${params.length}`, `${sqlPhoneKey("whatsapp_number")} = $${params.length}`);
  }
  if (to.email?.trim()) { params.push(to.email.trim()); conditions.push(`lower(email) = lower($${params.length})`); }
  if (!conditions.length) return null;

  // Any matching record counts: the same person may exist once per product.
  const r = await db.query(
    `SELECT bool_or(do_not_contact) AS dnc, bool_or(opt_out) AS opt_out, bool_or(auto_messaging_blocked) AS auto_blocked
     FROM leads WHERE ${conditions.join(" OR ")}`,
    params
  );
  const row = r.rows[0];
  if (row?.opt_out) return "opt_out";
  if (row?.dnc) return "do_not_contact";
  if (automated && row?.auto_blocked) return "auto_messaging_blocked";
  return null;
}

export async function assertContactable(db: Pool, to: Recipient, automated: boolean): Promise<void> {
  const reason = await suppressionReason(db, to, automated);
  if (reason) {
    throw Object.assign(new Error(`Message blocked: recipient is marked ${reason}`), { status: 403 });
  }
}
