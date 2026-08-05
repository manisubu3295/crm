import type { Pool } from "pg";
import crypto from "crypto";
import { emitToTenant } from "../lib/socketEmitter.js";
import logger from "../logger.js";

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export type TicketChannel = "manual" | "whatsapp" | "portal" | "chatbot";
export type TicketStatus = "open" | "pending" | "resolved" | "closed";

export const ticketService = {
  async create(db: Pool, tenantId: string, data: {
    subject: string;
    description?: string;
    channel?: TicketChannel;
    priority?: string;
    leadId?: string | null;
    requesterName?: string | null;
    requesterPhone?: string | null;
    requesterEmail?: string | null;
    createdBy?: string | null;
  }) {
    const result = await db.query(
      `INSERT INTO tickets
         (subject, description, channel, priority, lead_id, requester_name, requester_phone, requester_email, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING *`,
      [
        data.subject,
        data.description ?? null,
        data.channel ?? "manual",
        data.priority ?? "medium",
        data.leadId ?? null,
        data.requesterName ?? null,
        data.requesterPhone ?? null,
        data.requesterEmail ?? null,
        data.createdBy ?? null,
      ]
    );
    const ticket = result.rows[0];
    emitToTenant(tenantId, "notification", {
      type: "ticket_created",
      message: `New ticket ${ticket.ticket_no}: ${ticket.subject}`,
      severity: "info",
    });
    logger.info({ tenantId, ticketId: ticket.id, ticketNo: ticket.ticket_no, channel: data.channel }, "Ticket created");
    return ticket;
  },

  async list(db: Pool, query: {
    status?: string; priority?: string; assignedTo?: string; search?: string; page?: number; limit?: number;
  }) {
    const conditions: string[] = ["1=1"];
    const params: unknown[] = [];
    let p = 1;

    if (query.status)     { conditions.push(`t.status = $${p++}`);      params.push(query.status); }
    if (query.priority)   { conditions.push(`t.priority = $${p++}`);    params.push(query.priority); }
    if (query.assignedTo) { conditions.push(`t.assigned_to = $${p++}`); params.push(query.assignedTo); }
    if (query.search) {
      conditions.push(`(t.subject ILIKE $${p} OR t.ticket_no ILIKE $${p} OR t.requester_name ILIKE $${p})`);
      params.push(`%${query.search}%`);
      p++;
    }

    const where = conditions.join(" AND ");
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const offset = (page - 1) * limit;

    const [rows, count] = await Promise.all([
      db.query(
        `SELECT t.*, u.full_name AS assigned_to_name,
                (SELECT COUNT(*) FROM ticket_comments c WHERE c.ticket_id = t.id) AS comment_count
         FROM tickets t
         LEFT JOIN users u ON t.assigned_to = u.id
         WHERE ${where}
         ORDER BY t.created_at DESC
         LIMIT $${p} OFFSET $${p + 1}`,
        [...params, limit, offset]
      ),
      db.query(`SELECT COUNT(*) FROM tickets t WHERE ${where}`, params),
    ]);

    return {
      data: rows.rows,
      meta: { total: parseInt(count.rows[0].count), page, limit },
    };
  },

  async getById(db: Pool, id: string) {
    const [ticket, comments] = await Promise.all([
      db.query(
        `SELECT t.*, u.full_name AS assigned_to_name, l.full_name AS lead_name
         FROM tickets t
         LEFT JOIN users u ON t.assigned_to = u.id
         LEFT JOIN leads l ON t.lead_id = l.id
         WHERE t.id = $1`,
        [id]
      ),
      db.query("SELECT * FROM ticket_comments WHERE ticket_id = $1 ORDER BY created_at ASC", [id]),
    ]);
    if (!ticket.rows[0]) return null;
    return { ...ticket.rows[0], comments: comments.rows };
  },

  async getByTicketNo(db: Pool, ticketNo: string) {
    const result = await db.query("SELECT * FROM tickets WHERE ticket_no = $1", [ticketNo]);
    return result.rows[0] ?? null;
  },

  /** Customer-safe view — omits internal-only comments. */
  async getPublicView(db: Pool, ticketNo: string) {
    const ticket = await db.query(
      "SELECT id, ticket_no, subject, description, status, priority, created_at FROM tickets WHERE ticket_no = $1",
      [ticketNo]
    );
    if (!ticket.rows[0]) return null;
    const comments = await db.query(
      "SELECT author_type, author_name, body, created_at FROM ticket_comments WHERE ticket_id = $1 AND is_internal = FALSE ORDER BY created_at ASC",
      [ticket.rows[0].id]
    );
    return { ...ticket.rows[0], comments: comments.rows };
  },

  async addComment(db: Pool, tenantId: string, ticketId: string, data: {
    authorType: "staff" | "customer" | "system" | "bot";
    authorId?: string | null;
    authorName?: string | null;
    body: string;
    isInternal?: boolean;
  }) {
    const result = await db.query(
      `INSERT INTO ticket_comments (ticket_id, author_type, author_id, author_name, body, is_internal)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [ticketId, data.authorType, data.authorId ?? null, data.authorName ?? null, data.body, data.isInternal ?? false]
    );
    await db.query("UPDATE tickets SET updated_at = now() WHERE id = $1", [ticketId]);
    emitToTenant(tenantId, "notification", {
      type: "ticket_comment",
      message: `New reply on ticket`,
      severity: "info",
    });
    return result.rows[0];
  },

  async updateStatus(db: Pool, id: string, status: TicketStatus) {
    const extra =
      status === "resolved" ? ", resolved_at = now()"
      : status === "closed" ? ", closed_at = now()"
      : "";
    const result = await db.query(
      `UPDATE tickets SET status = $1, updated_at = now()${extra} WHERE id = $2 RETURNING *`,
      [status, id]
    );
    return result.rows[0];
  },

  /** Generates a new customer access token for a ticket (portal link). Returns the raw
   * token — only the sha256 hash is stored. */
  async createAccessToken(db: Pool, ticketId: string): Promise<string> {
    const token = crypto.randomBytes(24).toString("hex");
    await db.query(
      "INSERT INTO ticket_access_tokens (ticket_id, token_hash) VALUES ($1,$2)",
      [ticketId, hashToken(token)]
    );
    return token;
  },

  async verifyAccessToken(db: Pool, ticketId: string, token: string): Promise<boolean> {
    const result = await db.query(
      "SELECT 1 FROM ticket_access_tokens WHERE ticket_id = $1 AND token_hash = $2",
      [ticketId, hashToken(token)]
    );
    return (result.rowCount ?? 0) > 0;
  },

  async update(db: Pool, id: string, data: { subject?: string; priority?: string; assignedTo?: string | null }) {
    const sets: string[] = [];
    const params: unknown[] = [id];
    let p = 2;
    if (data.subject !== undefined)    { sets.push(`subject = $${p++}`);     params.push(data.subject); }
    if (data.priority !== undefined)   { sets.push(`priority = $${p++}`);    params.push(data.priority); }
    if (data.assignedTo !== undefined) { sets.push(`assigned_to = $${p++}`); params.push(data.assignedTo); }
    if (!sets.length) return null;
    sets.push("updated_at = now()");
    const result = await db.query(
      `UPDATE tickets SET ${sets.join(", ")} WHERE id = $1 RETURNING *`,
      params
    );
    return result.rows[0];
  },
};
