import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { ApiError, iso, phoneKey, sqlPhoneKey, toE164 } from "./util.js";
import { actorLabel, audit, type Actor } from "./audit.js";
import { API_STAGES, toApiStage, toStageKey } from "./stages.js";
import { emitEvent } from "./events.js";
import { emitToTenant } from "../../lib/socketEmitter.js";

export const dateTime = z.string().datetime({
  offset: true,
  message: "must be ISO 8601 with timezone, e.g. 2026-12-26T14:30:00+05:30",
});

const phone = z.string().transform((v, ctx) => {
  const out = toE164(v);
  if (!out) {
    ctx.addIssue({ code: "custom", message: "must be an international number, e.g. +918508716957" });
    return z.NEVER;
  }
  return out;
});

const text = (max: number) => z.string().trim().max(max).nullish();

const leadFields = {
  company_name: text(200),
  contact_name: text(200),
  phone: phone.nullish(),
  whatsapp_number: phone.nullish(),
  email: z.string().trim().email().max(150).nullish(),
  city: text(100),
  address: text(2000),
  product_interest: text(150),
  lead_source: text(100),
  priority: z.enum(["high", "medium", "low"]).optional(),
  stage: z.enum(API_STAGES).optional(),
  tags: z.array(z.string().trim().min(1).max(50)).max(30).optional(),
  current_software: text(200),
  counters_or_billing_systems: z.union([z.string().trim().max(200), z.number().transform(String)]).nullish(),
  main_problem: text(5000),
  demo_at: dateTime.nullish(),
  quotation_amount: z.number().nonnegative().max(9_999_999_999).nullish(),
  next_follow_up_at: dateTime.nullish(),
  do_not_contact: z.boolean().optional(),
  opt_out: z.boolean().optional(),
  notes: text(10000),
  source_url: z.string().url().max(2000).nullish(),
  assigned_to: text(150),
};

export const createLeadSchema = z.object({ ...leadFields, is_test: z.boolean().optional() }).strict()
  .refine((l) => l.phone || l.whatsapp_number, { path: ["phone"], message: "phone or whatsapp_number is required" })
  .refine((l) => l.contact_name || l.company_name, { path: ["company_name"], message: "company_name or contact_name is required" });

export const updateLeadSchema = z.object(leadFields).strict()
  .refine((l) => Object.keys(l).length > 0, { message: "no fields to update" })
  .refine((l) => l.phone !== null, { path: ["phone"], message: "phone cannot be removed" });

export type CreateLead = z.infer<typeof createLeadSchema>;
export type UpdateLead = z.infer<typeof updateLeadSchema>;

// Values of the legacy `source` enum; anything else is kept in lead_source and filed as 'manual'.
const SOURCE_ENUM = ["meta_ads", "website", "manual", "excel_import", "walk_in", "phone", "referral", "whatsapp"];

const PLAIN_COLUMNS = [
  "company_name", "contact_name", "phone", "whatsapp_number", "email", "city", "address",
  "product_interest", "lead_source", "priority", "tags", "current_software",
  "counters_or_billing_systems", "main_problem", "demo_at", "quotation_amount",
  "next_follow_up_at", "do_not_contact", "opt_out", "notes", "source_url", "is_test",
] as const;

export function serializeLead(r: any) {
  return {
    id: r.id as string,
    lead_no: r.lead_no,
    company_name: r.company_name,
    contact_name: r.contact_name ?? (r.company_name === r.full_name ? null : r.full_name),
    phone: r.phone,
    whatsapp_number: r.whatsapp_number,
    email: r.email,
    city: r.city,
    address: r.address,
    product_interest: r.product_interest,
    lead_source: r.lead_source ?? r.source,
    priority: r.priority,
    stage: toApiStage(r.stage),
    tags: r.tags,
    current_software: r.current_software,
    counters_or_billing_systems: r.counters_or_billing_systems,
    main_problem: r.main_problem,
    demo_at: iso(r.demo_at),
    quotation_amount: r.quotation_amount === null ? null : Number(r.quotation_amount),
    next_follow_up_at: iso(r.next_follow_up_at),
    do_not_contact: r.do_not_contact,
    opt_out: r.opt_out,
    is_test: r.is_test,
    notes: r.notes,
    source_url: r.source_url,
    assigned_to: r.assigned_to ?? null,
    created_at: iso(r.created_at),
    updated_at: iso(r.updated_at),
    last_contacted_at: iso(r.last_contacted_at),
    last_reply_at: iso(r.last_reply_at),
  };
}

export async function inTransaction<T>(db: Pool, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/** Duplicate = same WhatsApp number + product; without WhatsApp, same phone + company. */
async function findDuplicate(client: PoolClient, lead: CreateLead): Promise<string | null> {
  const useWhatsapp = !!lead.whatsapp_number;
  const key = phoneKey(useWhatsapp ? lead.whatsapp_number : lead.phone)!;
  const second = (useWhatsapp ? lead.product_interest : lead.company_name) ?? "";
  // Serialises concurrent creates of the same lead.
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`lead:${key}:${second.toLowerCase()}`]);
  const r = await client.query(
    useWhatsapp
      ? `SELECT id FROM leads WHERE (${sqlPhoneKey("whatsapp_number")} = $1 OR (whatsapp_number IS NULL AND ${sqlPhoneKey("phone")} = $1))
           AND lower(coalesce(product_interest,'')) = lower($2) ORDER BY created_at LIMIT 1`
      : `SELECT id FROM leads WHERE ${sqlPhoneKey("phone")} = $1
           AND lower(coalesce(company_name,'')) = lower($2) ORDER BY created_at LIMIT 1`,
    [key, second]
  );
  return r.rows[0]?.id ?? null;
}

async function cancelUnsent(client: PoolClient, leadId: string, reason: string) {
  await client.query(
    `UPDATE outreach_messages SET status = 'cancelled', error_message = $2, updated_at = now()
     WHERE lead_id = $1 AND status IN ('pending_approval','approved')`,
    [leadId, reason]
  );
}

async function resolveAssignee(client: PoolClient, value: string): Promise<string> {
  const r = await client.query(
    "SELECT id FROM users WHERE is_active AND (id::text = $1 OR lower(username) = lower($1))",
    [value]
  );
  if (!r.rows[0]) throw new ApiError(422, "UNKNOWN_ASSIGNEE", "assigned_to must be an active CRM user id or username");
  return r.rows[0].id as string;
}

/** Inserts directly rather than through leadService.create: that fires automation rules,
 * and creating or importing a lead must never send a message. */
async function create(db: Pool, tenantId: string, input: CreateLead, actor: Actor) {
  const lead = await inTransaction(db, async (client) => {
    const existing = await findDuplicate(client, input);
    if (existing) {
      throw new ApiError(409, "DUPLICATE_LEAD", "A matching lead already exists", { existing_lead_id: existing });
    }
    const dnc = input.do_not_contact === true || input.stage === "do_not_contact";
    const stage = dnc ? "do_not_contact" : toStageKey(input.stage ?? "new_lead");

    const values: Record<string, unknown> = {};
    for (const col of PLAIN_COLUMNS) {
      if (input[col] !== undefined && input[col] !== null) values[col] = input[col];
    }
    if (input.assigned_to) values["assigned_to"] = await resolveAssignee(client, input.assigned_to);
    Object.assign(values, {
      full_name: input.contact_name || input.company_name,
      phone: input.phone ?? input.whatsapp_number,
      source: SOURCE_ENUM.includes(input.lead_source ?? "") ? input.lead_source : "manual",
      stage,
      do_not_contact: dnc,
      auto_messaging_blocked: true,
    });

    const cols = Object.keys(values);
    const r = await client.query(
      `INSERT INTO leads (${cols.join(",")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(",")}) RETURNING *`,
      Object.values(values)
    );
    await client.query("INSERT INTO lead_stage_history (lead_id, to_stage, note) VALUES ($1,$2,$3)", [
      r.rows[0].id, stage, `Created by ${actorLabel(actor)}`,
    ]);
    await audit(client, actor, "lead.created", "lead", r.rows[0].id);
    return r.rows[0];
  });

  emitEvent(db, tenantId, "lead.created", { lead_id: lead.id });
  emitToTenant(tenantId, "lead:created", { leadId: lead.id, leadNo: lead.lead_no });
  return serializeLead(lead);
}

async function update(db: Pool, tenantId: string, id: string, input: UpdateLead, actor: Actor) {
  const { lead, fromStage, changed } = await inTransaction(db, async (client) => {
    const prev = (await client.query("SELECT * FROM leads WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!prev) throw new ApiError(404, "LEAD_NOT_FOUND", "Lead not found");

    // An API key may switch protection on, never off: only a person in the CRM can.
    const clearing = (prev.opt_out && input.opt_out === false) || (prev.do_not_contact && input.do_not_contact === false);
    if (actor.type === "api_key" && clearing) {
      throw new ApiError(403, "CONSENT_CHANGE_FORBIDDEN", "do_not_contact and opt_out can only be cleared by a person in the CRM");
    }

    const values: Record<string, unknown> = {};
    for (const col of PLAIN_COLUMNS) {
      const v = (input as Record<string, unknown>)[col];
      if (v !== undefined) values[col] = v;
    }
    if (input.assigned_to !== undefined) {
      values["assigned_to"] = input.assigned_to ? await resolveAssignee(client, input.assigned_to) : null;
    }
    if (values["tags"] === null) values["tags"] = [];
    if (input.contact_name || input.company_name) {
      values["full_name"] = input.contact_name ?? prev.contact_name ?? input.company_name;
    }

    let stage: string | undefined = input.stage ? toStageKey(input.stage) : undefined;
    if (stage === "do_not_contact") values["do_not_contact"] = true;
    if (values["do_not_contact"] === true) stage = "do_not_contact";
    if (values["do_not_contact"] === false && prev.stage === "do_not_contact" && !stage) stage = "new";
    if (stage && stage !== prev.stage) values["stage"] = stage;

    const cols = Object.keys(values);
    const sets = [...cols.map((c, i) => `${c} = $${i + 2}`), "updated_at = now()"];
    if (values["stage"] === "admitted") sets.push("admitted_at = now()");
    const next = (await client.query(`UPDATE leads SET ${sets.join(", ")} WHERE id = $1 RETURNING *`, [id, ...Object.values(values)])).rows[0];

    if (values["stage"]) {
      await client.query(
        "INSERT INTO lead_stage_history (lead_id, from_stage, to_stage, changed_by, note) VALUES ($1,$2,$3,$4,$5)",
        [id, prev.stage, values["stage"], actor.type === "user" ? actor.id : null, `Changed by ${actorLabel(actor)}`]
      );
    }
    if (next.do_not_contact || next.opt_out) await cancelUnsent(client, id, "Lead marked do-not-contact / opted out");
    await audit(client, actor, "lead.updated", "lead", id, { fields: cols });
    return { lead: next, fromStage: prev.stage as string, changed: cols };
  });

  if (changed.length) emitEvent(db, tenantId, "lead.updated", { lead_id: id });
  if (changed.includes("stage")) {
    emitEvent(db, tenantId, "lead.stage_changed", { lead_id: id, from_stage: toApiStage(fromStage), to_stage: toApiStage(lead.stage) });
    emitToTenant(tenantId, "lead:stage_changed", { leadId: id, from: fromStage, to: lead.stage });
  }
  return serializeLead(lead);
}

/** Fills an existing lead from an import row. Never moves the stage or clears consent flags. */
async function mergeImport(db: Pool, tenantId: string, id: string, input: CreateLead, actor: Actor) {
  const { stage: _s, is_test: _t, do_not_contact, opt_out, ...rest } = input;
  const patch: Record<string, unknown> = Object.fromEntries(
    Object.entries(rest).filter(([, v]) => v !== null && v !== undefined && v !== "")
  );
  if (do_not_contact) patch["do_not_contact"] = true;
  if (opt_out) patch["opt_out"] = true;
  return update(db, tenantId, id, patch as UpdateLead, actor);
}

export const leadApiService = { create, update, mergeImport };
