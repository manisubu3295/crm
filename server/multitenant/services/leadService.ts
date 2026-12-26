import type { Pool } from "pg";
import type { InsertLead } from "../../../shared/schema.js";
import type { DuplicateCheckResult, LeadQuery } from "../../../shared/types.js";
import { duplicateDetectionService } from "./duplicateDetectionService.js";
import { leadScoringService } from "./leadScoringService.js";
import { sendAutomated } from "./outreach/auto.js";
import { automationService } from "./automationService.js";
import { emitToTenant } from "../lib/socketEmitter.js";
import { notificationService } from "./notificationService.js";
import logger from "../logger.js";
import { emitEvent } from "./outreach/events.js";
import { toApiStage } from "./outreach/stages.js";

/** Lead sources where the person made the first move. */
const SELF_CONTACTED = ["whatsapp", "website", "meta_ads", "facebook", "instagram"];

export const leadService = {
  async list(db: Pool, tenantId: string, query: LeadQuery) {
    const conditions: string[] = ["1=1"];
    const params: unknown[] = [];
    let p = 1;

    if (query.stage) { conditions.push(`stage = $${p++}`); params.push(query.stage); }
    if (query.source) { conditions.push(`source = $${p++}`); params.push(query.source); }
    if (query.assignedTo) { conditions.push(`assigned_to = $${p++}`); params.push(query.assignedTo); }
    if (query.campaignId) { conditions.push(`campaign_id = $${p++}`); params.push(query.campaignId); }
    if (query.search) {
      conditions.push(`(l.full_name ILIKE $${p} OR l.phone ILIKE $${p} OR l.email ILIKE $${p})`);
      params.push(`%${query.search}%`);
      p++;
    }
    if (query.fromDate) { conditions.push(`l.created_at >= $${p++}`); params.push(query.fromDate); }
    if (query.toDate)   { conditions.push(`l.created_at <= $${p++}`); params.push(query.toDate); }

    // Aging filter: days_in_stage bucket
    const agingFilter = (query as any).aging as string | undefined;
    if (agingFilter === "fresh")  conditions.push(`EXTRACT(EPOCH FROM (now() - COALESCE((SELECT MAX(changed_at) FROM lead_stage_history WHERE lead_id=l.id), l.created_at)))/86400 < 3`);
    if (agingFilter === "aging")  conditions.push(`EXTRACT(EPOCH FROM (now() - COALESCE((SELECT MAX(changed_at) FROM lead_stage_history WHERE lead_id=l.id), l.created_at)))/86400 BETWEEN 3 AND 7`);
    if (agingFilter === "stale")  conditions.push(`EXTRACT(EPOCH FROM (now() - COALESCE((SELECT MAX(changed_at) FROM lead_stage_history WHERE lead_id=l.id), l.created_at)))/86400 > 7`);

    const where = conditions.join(" AND ");
    const offset = (query.page - 1) * query.limit;

    const [rows, count] = await Promise.all([
      db.query(
        `SELECT l.*, u.full_name AS assigned_to_name, c.name AS course_name,
                ROUND(EXTRACT(EPOCH FROM (now() - COALESCE(
                  (SELECT MAX(changed_at) FROM lead_stage_history WHERE lead_id = l.id),
                  l.created_at
                )))/86400)::int AS days_in_stage
         FROM leads l
         LEFT JOIN users u ON l.assigned_to = u.id
         LEFT JOIN courses c ON l.course_id = c.id
         WHERE ${where}
         ORDER BY l.created_at DESC
         LIMIT $${p} OFFSET $${p + 1}`,
        [...params, query.limit, offset]
      ),
      db.query(`SELECT COUNT(*) FROM leads l WHERE ${where}`, params),
    ]);

    return {
      data: rows.rows,
      meta: {
        total: parseInt(count.rows[0].count),
        page: query.page,
        limit: query.limit,
      },
    };
  },

  async getById(db: Pool, id: string) {
    const [lead, stageHistory, tasks, comms, referrer, referrals, interests] = await Promise.all([
      db.query(
        `SELECT l.*, u.full_name AS assigned_to_name, c.name AS course_name, camp.name AS campaign_name
         FROM leads l
         LEFT JOIN users u ON l.assigned_to = u.id
         LEFT JOIN courses c ON l.course_id = c.id
         LEFT JOIN campaigns camp ON l.campaign_id = camp.id
         WHERE l.id = $1`,
        [id]
      ),
      db.query(
        "SELECT * FROM lead_stage_history WHERE lead_id = $1 ORDER BY changed_at DESC",
        [id]
      ),
      db.query(
        "SELECT t.*, u.full_name AS assigned_to_name FROM tasks t LEFT JOIN users u ON t.assigned_to = u.id WHERE t.lead_id = $1 ORDER BY t.due_at DESC LIMIT 20",
        [id]
      ),
      db.query(
        "SELECT * FROM communication_logs WHERE lead_id = $1 ORDER BY created_at DESC LIMIT 50",
        [id]
      ),
      // Who referred this lead?
      db.query(
        "SELECT id, full_name, phone, stage FROM leads WHERE id = (SELECT referred_by FROM leads WHERE id = $1)",
        [id]
      ),
      // Leads this person has referred
      db.query(
        "SELECT id, full_name, phone, stage, admitted_at FROM leads WHERE referred_by = $1 ORDER BY created_at DESC LIMIT 10",
        [id]
      ),
      // Multi-course interests
      db.query(
        `SELECT o.*, c.name AS course_name, c.fee AS course_fee
         FROM opportunities o LEFT JOIN courses c ON c.id = o.course_id
         WHERE o.lead_id = $1 ORDER BY o.created_at ASC`,
        [id]
      ),
    ]);

    if (!lead.rows[0]) return null;

    return {
      ...lead.rows[0],
      stageHistory: stageHistory.rows,
      tasks: tasks.rows,
      communications: comms.rows,
      referrer: referrer.rows[0] ?? null,
      referrals: referrals.rows,
      courseInterests: interests.rows,
    };
  },

  async create(db: Pool, tenantId: string, data: InsertLead, createdBy?: string) {
    // Duplicate checks should not block lead creation.
    let dupResult: DuplicateCheckResult = { isDuplicate: false, confidence: "none" };
    try {
      dupResult = await duplicateDetectionService.check(db, {
        phone: data.phone,
        email: data.email ?? undefined,
        fullName: data.fullName,
      });
    } catch (err) {
      logger.warn({ err, tenantId }, "Duplicate detection failed; proceeding without duplicate flag");
    }

    const score = leadScoringService.calculateInitial(data);

    const insertValues = [
      data.fullName, data.email, data.phone, data.alternatePhone,
      data.city, data.qualification, data.courseId, data.source,
      data.campaignId, data.adId, data.formId, score,
      data.assignedTo,
      dupResult.isDuplicate,
      dupResult.matchedLeadId ?? null,
      (data as any).referredBy ?? null,
      JSON.stringify((data as any).customFields ?? {}),
    ];

    let result;
    try {
      result = await db.query(
        `INSERT INTO leads
           (full_name, email, phone, alternate_phone, city, qualification,
            course_id, source, campaign_id, ad_id, form_id, stage,
            lead_score, assigned_to, is_duplicate, duplicate_of, referred_by, custom_fields)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'new',$12,$13,$14,$15,$16,$17)
         RETURNING *`,
        insertValues
      );
    } catch (err: any) {
      // Backward-compat for tenant DBs that have not applied referral migration yet.
      if (err?.code === "42703" && String(err?.message ?? "").includes("referred_by")) {
        result = await db.query(
          `INSERT INTO leads
             (full_name, email, phone, alternate_phone, city, qualification,
              course_id, source, campaign_id, ad_id, form_id, stage,
              lead_score, assigned_to, is_duplicate, duplicate_of)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'new',$12,$13,$14,$15)
           RETURNING *`,
          insertValues.slice(0, 15)
        );
      } else {
        throw err;
      }
    }

    const lead = result.rows[0];

    await db.query(
      "INSERT INTO lead_stage_history (lead_id, to_stage, changed_by) VALUES ($1, 'new', $2)",
      [lead.id, createdBy ?? null]
    );

    // Someone who wrote to us or filled in our own form has asked to be contacted.
    if (SELF_CONTACTED.includes(String(data.source))) {
      await db.query(
        `UPDATE leads SET consent_status='opted_in', consent_source=$2, consent_at=now(),
           last_reply_at = CASE WHEN $2 = 'whatsapp' THEN now() ELSE last_reply_at END WHERE id=$1`,
        [lead.id, data.source]
      );
    }

    // Side effects should not fail core lead creation.
    try {
      await automationService.processEvent(db, tenantId, "lead_created", lead.id, {
        stage: "new",
        source: data.source,
      });
    } catch (err) {
      logger.warn({ err, tenantId, leadId: lead.id }, "Automation hook failed after lead creation");
    }

    emitToTenant(tenantId, "lead:created", { leadId: lead.id, leadNo: lead.lead_no });
    emitEvent(db, tenantId, "lead.created", { lead_id: lead.id });

    logger.info({ leadId: lead.id, leadNo: lead.lead_no, tenantId }, "Lead created");
    return { lead, duplicate: dupResult };
  },

  async updateStage(db: Pool, tenantId: string, id: string, toStage: string, changedBy: string | null, note?: string) {
    const prev = await db.query("SELECT stage FROM leads WHERE id = $1", [id]);
    if (!prev.rows[0]) throw Object.assign(new Error("Lead not found"), { status: 404 });

    const fromStage = prev.rows[0].stage;
    if (fromStage === toStage) return prev.rows[0];

    // Look up the target stage's flags instead of hardcoding a stage key — lets any
    // tenant-defined "won" stage (not just the default "admitted" key) trigger the
    // same lifecycle behavior (admitted_at timestamp, referral thank-you).
    const stageRow = await db.query(
      "SELECT is_won, is_lost FROM pipeline_stages WHERE key = $1",
      [toStage]
    );
    const isWon = stageRow.rows[0]?.is_won ?? false;

    const admittedClause = isWon ? ", admitted_at = now()" : "";
    await db.query(
      `UPDATE leads SET stage = $1, updated_at = now()${admittedClause} WHERE id = $2`,
      [toStage, id]
    );

    await db.query(
      "INSERT INTO lead_stage_history (lead_id, from_stage, to_stage, changed_by, note) VALUES ($1,$2,$3,$4,$5)",
      [id, fromStage, toStage, changedBy, note ?? null]
    );

    automationService.processEvent(db, tenantId, "lead_stage_changed", id, {
      fromStage,
      toStage,
    }).catch((err) => logger.warn({ err, tenantId, leadId: id }, "Automation hook failed on stage change"));

    // ── Referral thank-you: fire when referred lead reaches a "won" stage ──
    if (isWon) {
      try {
        const refRow = await db.query(
          `SELECT l2.full_name AS referrer_name, l2.phone AS referrer_phone,
                  l.full_name AS referred_name, l.referred_by
           FROM leads l
           JOIN leads l2 ON l2.id = l.referred_by
           WHERE l.id = $1 AND l.referred_by IS NOT NULL`,
          [id]
        );
        if (refRow.rows[0]) {
          const { referrer_name, referred_name } = refRow.rows[0];
          const msg =
            `Hi ${referrer_name}, great news! ${referred_name}, whom you referred, has successfully enrolled. ` +
            `Thank you for spreading the word — we truly appreciate it!`;
          await sendAutomated(db, tenantId, { leadId: refRow.rows[0].referred_by, origin: "reminder", trigger: "referral_thanks", body: msg });

          // Log the reward
          await db.query(
            `INSERT INTO referral_rewards (referrer_id, referred_id, reward_type, status, sent_at)
             SELECT l.referred_by, l.id, 'whatsapp_thankyou', 'sent', now()
             FROM leads l WHERE l.id = $1
             ON CONFLICT (referrer_id, referred_id) DO UPDATE SET status='sent', sent_at=now()`,
            [id]
          );
          logger.info({ tenantId, leadId: id }, "Referral thank-you WhatsApp sent");
        }
      } catch (err) {
        logger.warn({ tenantId, leadId: id, err }, "Referral thank-you failed");
      }
    }

    emitEvent(db, tenantId, "lead.stage_changed", { lead_id: id, from_stage: toApiStage(fromStage), to_stage: toApiStage(toStage) });

    // Real-time event
    emitToTenant(tenantId, "lead:stage_changed", { leadId: id, from: fromStage, to: toStage });

    return { id, fromStage, toStage };
  },

  async assign(db: Pool, tenantId: string, id: string, toUserId: string) {
    await db.query(
      "UPDATE leads SET assigned_to = $1, updated_at = now() WHERE id = $2",
      [toUserId, id]
    );
    automationService.processEvent(db, tenantId, "lead_assigned", id, { toUserId })
      .catch((err) => logger.warn({ err, tenantId, leadId: id }, "Automation hook failed on assign"));

    // Notify the assigned counsellor
    notificationService.notify(db, tenantId, toUserId, "lead_assigned",
      "New lead assigned to you", { leadId: id }).catch(() => {});

    return { id, assignedTo: toUserId };
  },

  async update(db: Pool, id: string, input: Partial<InsertLead>, tenantId?: string) {
    const data = Object.fromEntries(Object.entries(input).filter(([k]) => /^[a-zA-Z_]+$/.test(k))) as Partial<InsertLead>;
    if (!Object.values(data).some((v) => v !== undefined)) return { id };
    const fields = Object.entries(data)
      .filter(([, v]) => v !== undefined)
      .map(([k, _], i) => `${toSnake(k)} = $${i + 2}`)
      .join(", ");
    const values = Object.values(data).filter((v) => v !== undefined);

    await db.query(
      `UPDATE leads SET ${fields}, updated_at = now() WHERE id = $1`,
      [id, ...values]
    );
    if (tenantId) emitEvent(db, tenantId, "lead.updated", { lead_id: id });
    return { id };
  },
};

function toSnake(s: string) {
  return s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}
