import type { Pool } from "pg";
import { automationService } from "./automationService.js";
import { emitToTenant } from "../lib/socketEmitter.js";

export interface DealQuery {
  stage?: string;
  companyId?: string;
  leadId?: string;
  assignedTo?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface CreateDealInput {
  company_id?: string | null;
  lead_id?: string | null;
  name: string;
  course_id?: string | null;
  total_value?: number;
  trainees_count?: number;
  stage?: string;
  probability?: number;
  expected_close_date?: string | null;
  notes?: string | null;
}

export interface UpdateDealInput {
  name?: string;
  stage?: string;
  total_value?: number;
  trainees_count?: number;
  probability?: number;
  notes?: string;
  lost_reason?: string;
  expected_close_date?: string;
  assigned_to?: string;
}

const DEAL_SELECT = `
  SELECT d.*, c.name AS company_name, l.full_name AS lead_name, l.phone AS lead_phone,
         co.name AS course_name, u.full_name AS assigned_to_name
  FROM deals d
  LEFT JOIN companies c ON c.id = d.company_id
  LEFT JOIN leads l ON l.id = d.lead_id
  LEFT JOIN courses co ON co.id = d.course_id
  LEFT JOIN users u ON u.id = d.assigned_to
`;

export const dealService = {
  async list(db: Pool, tenantId: string, query: DealQuery) {
    const conditions: string[] = ["1=1"];
    const params: unknown[] = [];
    let p = 1;

    if (query.stage) { conditions.push(`d.stage = $${p++}`); params.push(query.stage); }
    if (query.companyId) { conditions.push(`d.company_id = $${p++}`); params.push(query.companyId); }
    if (query.leadId) { conditions.push(`d.lead_id = $${p++}`); params.push(query.leadId); }
    if (query.assignedTo) { conditions.push(`d.assigned_to = $${p++}`); params.push(query.assignedTo); }
    if (query.search) {
      conditions.push(`(d.name ILIKE $${p} OR c.name ILIKE $${p} OR l.full_name ILIKE $${p})`);
      params.push(`%${query.search}%`);
      p++;
    }
    const where = conditions.join(" AND ");

    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(200, Math.max(1, query.limit ?? 50));
    const offset = (page - 1) * limit;

    const [rows, count] = await Promise.all([
      db.query(
        `${DEAL_SELECT} WHERE ${where} ORDER BY d.updated_at DESC LIMIT $${p} OFFSET $${p + 1}`,
        [...params, limit, offset]
      ),
      db.query(
        `SELECT COUNT(*) FROM deals d LEFT JOIN companies c ON c.id = d.company_id LEFT JOIN leads l ON l.id = d.lead_id WHERE ${where}`,
        params
      ),
    ]);

    return { data: rows.rows, meta: { total: parseInt(count.rows[0].count), page, limit } };
  },

  async get(db: Pool, tenantId: string, id: string) {
    const row = await db.query(`${DEAL_SELECT} WHERE d.id = $1`, [id]);
    return row.rows[0] ?? null;
  },

  async listByLead(db: Pool, tenantId: string, leadId: string) {
    const row = await db.query(`${DEAL_SELECT} WHERE d.lead_id = $1 ORDER BY d.created_at DESC`, [leadId]);
    return row.rows;
  },

  async listByCompany(db: Pool, tenantId: string, companyId: string) {
    const row = await db.query(`${DEAL_SELECT} WHERE d.company_id = $1 ORDER BY d.created_at DESC`, [companyId]);
    return row.rows;
  },

  async create(db: Pool, tenantId: string, input: CreateDealInput, userId: string) {
    if (!input.company_id && !input.lead_id) {
      throw new Error("A deal must belong to a company or a lead");
    }
    if (!input.name) {
      throw new Error("name required");
    }

    const row = await db.query(
      `INSERT INTO deals (company_id, lead_id, name, course_id, total_value, trainees_count, stage, probability, expected_close_date, notes, assigned_to)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [
        input.company_id ?? null,
        input.lead_id ?? null,
        input.name,
        input.course_id ?? null,
        input.total_value ?? 0,
        input.trainees_count ?? 0,
        input.stage ?? "prospect",
        input.probability ?? 0,
        input.expected_close_date ?? null,
        input.notes ?? null,
        userId,
      ]
    );
    const deal = row.rows[0];

    emitToTenant(tenantId, "deal:created", {
      dealId: deal.id, companyId: deal.company_id, leadId: deal.lead_id, stage: deal.stage,
    });

    if (deal.lead_id) {
      await automationService.processEvent(db, tenantId, "deal_created", deal.lead_id, {
        dealId: deal.id, dealStage: deal.stage, dealValue: deal.total_value,
      });
    }

    return deal;
  },

  async update(db: Pool, tenantId: string, id: string, patch: UpdateDealInput) {
    const before = await db.query("SELECT * FROM deals WHERE id = $1", [id]);
    if (!before.rows.length) return null;
    const prevStage = before.rows[0].stage;

    const f = patch as Record<string, unknown>;
    const row = await db.query(
      `UPDATE deals SET
         name=COALESCE($2,name), stage=COALESCE($3,stage), total_value=COALESCE($4,total_value),
         trainees_count=COALESCE($5,trainees_count), probability=COALESCE($6,probability),
         notes=COALESCE($7,notes), lost_reason=COALESCE($8,lost_reason),
         expected_close_date=COALESCE($9,expected_close_date), assigned_to=COALESCE($10,assigned_to),
         won_at = CASE WHEN $3='won' THEN now() ELSE won_at END,
         updated_at=now()
       WHERE id=$1 RETURNING *`,
      [
        id, f.name ?? null, f.stage ?? null, f.total_value ?? null, f.trainees_count ?? null,
        f.probability ?? null, f.notes ?? null, f.lost_reason ?? null,
        f.expected_close_date ?? null, f.assigned_to ?? null,
      ]
    );
    const deal = row.rows[0];
    if (!deal) return null;

    if (deal.stage !== prevStage) {
      emitToTenant(tenantId, "deal:stage_changed", {
        dealId: deal.id, from: prevStage, to: deal.stage, companyId: deal.company_id, leadId: deal.lead_id,
      });

      if (deal.lead_id) {
        await automationService.processEvent(db, tenantId, "deal_stage_changed", deal.lead_id, {
          dealId: deal.id, fromStage: prevStage, toStage: deal.stage, dealValue: deal.total_value,
        });

        if (deal.stage === "won") {
          await automationService.processEvent(db, tenantId, "deal_won", deal.lead_id, {
            dealId: deal.id, dealValue: deal.total_value,
          });
        } else if (deal.stage === "lost") {
          await automationService.processEvent(db, tenantId, "deal_lost", deal.lead_id, {
            dealId: deal.id, lostReason: deal.lost_reason,
          });
        }
      }
    } else {
      emitToTenant(tenantId, "deal:updated", { dealId: deal.id, companyId: deal.company_id, leadId: deal.lead_id });
    }

    return deal;
  },

  async remove(db: Pool, tenantId: string, id: string) {
    const row = await db.query("DELETE FROM deals WHERE id = $1 RETURNING id", [id]);
    if (!row.rows.length) return false;
    emitToTenant(tenantId, "deal:deleted", { dealId: id });
    return true;
  },

  async stats(db: Pool, tenantId: string, filters?: { companyId?: string; leadId?: string; hasCompany?: boolean }) {
    const conditions: string[] = ["1=1"];
    const params: unknown[] = [];
    let p = 1;
    if (filters?.companyId) { conditions.push(`company_id = $${p++}`); params.push(filters.companyId); }
    if (filters?.leadId) { conditions.push(`lead_id = $${p++}`); params.push(filters.leadId); }
    if (filters?.hasCompany) { conditions.push(`company_id IS NOT NULL`); }
    const where = conditions.join(" AND ");

    const rows = await db.query(
      `SELECT
         COUNT(*) FILTER (WHERE stage NOT IN ('won','lost')) AS active_deals,
         COUNT(*) FILTER (WHERE stage = 'won') AS won_deals,
         COALESCE(SUM(total_value) FILTER (WHERE stage = 'won'), 0) AS won_value,
         COALESCE(SUM(total_value) FILTER (WHERE stage NOT IN ('won','lost')), 0) AS pipeline_value
       FROM deals WHERE ${where}`,
      params
    );
    return rows.rows[0];
  },
};
