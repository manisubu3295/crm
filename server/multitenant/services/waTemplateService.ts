import axios from "axios";
import type { Pool } from "pg";
import { env } from "../env.js";
import { integrationSettingsService } from "./integrationSettingsService.js";
import { notifyAdmins } from "./outreach/report.js";
import type { WhatsAppConfig } from "./whatsappService.js";

export class TemplateError extends Error {}

type MetaComponent = { type: string; format?: string; text?: string };
type MetaTemplate = {
  id: string;
  name: string;
  language: string;
  status: string;
  category: string;
  rejected_reason?: string;
  parameter_format?: string;
  components?: MetaComponent[];
};

const PLACEHOLDER = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

async function connection(db: Pool) {
  const config = await integrationSettingsService.getConfig<WhatsAppConfig>(db, "meta_whatsapp");
  if (!config?.accessToken) throw new TemplateError("WhatsApp is not connected");
  if (!env.META_WABA_ID) throw new TemplateError("Set META_WABA_ID (your WhatsApp Business Account ID) on the server");
  return {
    url: `https://graph.facebook.com/${config.apiVersion || env.META_API_VERSION}/${env.META_WABA_ID}/message_templates`,
    headers: { Authorization: `Bearer ${config.accessToken}` },
  };
}

/** Meta's own explanation of a failed request, never the request itself (it carries the token). */
function explain(err: unknown): never {
  if (axios.isAxiosError(err)) {
    const e = err.response?.data?.error;
    throw new TemplateError(`Meta: ${e?.error_user_msg || e?.message || "could not be reached"}`);
  }
  throw err;
}

/** Meta numbers its variables ({{1}}, {{2}}); CRM templates may name them ({{fullName}}). */
export function toPositional(body: string) {
  const names: string[] = [];
  const text = body.replace(PLACEHOLDER, (_m, name: string) => {
    if (!names.includes(name)) names.push(name);
    return `{{${names.indexOf(name) + 1}}}`;
  });
  return { text, names };
}

function localStatus(status: string) {
  if (status === "APPROVED") return "approved";
  if (status === "REJECTED") return "rejected";
  if (status === "PAUSED" || status === "DISABLED") return "paused";
  return "pending";
}

export const waTemplateService = {
  async submit(
    db: Pool,
    id: string,
    input: { name: string; language: string; category: string; samples: string[] }
  ) {
    const found = await db.query("SELECT * FROM message_templates WHERE id = $1 AND channel = 'whatsapp'", [id]);
    const template = found.rows[0];
    if (!template) throw new TemplateError("WhatsApp template not found");

    const { text, names } = toPositional(template.body as string);
    const samples = input.samples.map((s) => s.trim()).filter(Boolean);
    if (samples.length !== names.length) {
      throw new TemplateError(`Give one sample value for each of the ${names.length} variable(s)`);
    }

    const components: unknown[] = [];
    if (template.meta_header) components.push({ type: "HEADER", format: "TEXT", text: template.meta_header });
    components.push({ type: "BODY", text, ...(names.length ? { example: { body_text: [samples] } } : {}) });
    if (template.meta_footer) components.push({ type: "FOOTER", text: template.meta_footer });

    const { url, headers } = await connection(db);
    const res = await axios
      .post(url, { name: input.name, language: input.language, category: input.category, components }, { headers, timeout: 20_000 })
      .catch(explain);

    const row = await db.query(
      `UPDATE message_templates
          SET approval_status = $2, meta_template_id = $3, meta_template_name = $4, wa_template_name = $4,
              meta_language = $5, meta_category = $6, meta_named = FALSE, rejection_reason = NULL, submitted_at = now()
        WHERE id = $1 RETURNING *`,
      [id, localStatus(res.data.status), res.data.id, input.name, input.language, res.data.category ?? input.category]
    );
    return row.rows[0];
  },

  /** Makes the CRM match Meta, which decides what can actually be sent. */
  async sync(db: Pool, tenantId?: string) {
    const { url, headers } = await connection(db);
    const remote: MetaTemplate[] = [];
    let next: string | undefined = `${url}?fields=id,name,language,status,category,rejected_reason,parameter_format,components&limit=100`;
    while (next) {
      const res: { data: { data: MetaTemplate[]; paging?: { next?: string } } } = await axios
        .get(next, { headers, timeout: 20_000 })
        .catch(explain);
      remote.push(...res.data.data);
      next = res.data.paging?.next;
    }

    let updated = 0;
    let added = 0;
    const matched: string[] = [];
    for (const t of remote) {
      const status = localStatus(t.status);
      const reason = status === "rejected" && t.rejected_reason !== "NONE" ? (t.rejected_reason ?? null) : null;
      const part = (type: string) => t.components?.find((c) => c.type === type)?.text ?? null;

      const rows = await db.query(
        `WITH prev AS (
           SELECT id, approval_status
           FROM message_templates
           WHERE channel = 'whatsapp' AND (meta_template_id = $4 OR
                 (meta_template_id IS NULL AND COALESCE(meta_template_name, wa_template_name) = $1
                  AND (meta_language IS NULL OR meta_language = $2)))
         )
         UPDATE message_templates mt
            SET approval_status = $3::varchar, meta_template_id = $4, meta_template_name = $1, wa_template_name = $1,
                meta_language = $2, meta_category = $5, rejection_reason = $6, meta_named = $7,
                approved_at = CASE WHEN $3::varchar = 'approved' THEN COALESCE(mt.approved_at, now()) ELSE mt.approved_at END
           FROM prev
          WHERE mt.id = prev.id
         RETURNING mt.id, mt.name, mt.meta_template_name, prev.approval_status AS prev_status, mt.approval_status AS new_status, mt.rejection_reason`,
        [t.name, t.language, status, t.id, t.category, reason, t.parameter_format === "NAMED"]
      );
      if (rows.rows.length) {
        updated += rows.rows.length;
        matched.push(...rows.rows.map((r) => r.id as string));
        if (tenantId) {
          for (const r of rows.rows) {
            if (r.prev_status === r.new_status) continue;
            if (r.new_status === "approved") {
              await notifyAdmins(
                db,
                tenantId,
                "template_approved",
                `WhatsApp template "${r.name}" approved`,
                `Template "${r.meta_template_name}" is now approved by Meta and ready to use.`
              );
            } else if (r.new_status === "rejected") {
              await notifyAdmins(
                db,
                tenantId,
                "template_rejected",
                `WhatsApp template "${r.name}" rejected`,
                (r.rejection_reason as string | null) || "Meta did not provide a rejection reason."
              );
            }
          }
        }
        continue;
      }

      const inserted = await db.query(
        `INSERT INTO message_templates
           (name, channel, body, wa_template_name, approval_status, meta_template_id, meta_template_name,
            meta_language, meta_category, meta_header, meta_footer, rejection_reason, meta_named, approved_at)
         VALUES ($1::varchar,'whatsapp',$2,$1,$3::varchar,$4,$1,$5,$6,$7,$8,$9,$10,
                 CASE WHEN $3::varchar = 'approved' THEN now() END)
         RETURNING id`,
        [t.name, part("BODY") ?? "", status, t.id, t.language, t.category, part("HEADER"), part("FOOTER"), reason, t.parameter_format === "NAMED"]
      );
      matched.push(inserted.rows[0].id as string);
      added++;
    }

    // Marked as approved or waiting here, but Meta has no such template.
    const missing = await db.query(
      `UPDATE message_templates SET approval_status = 'draft', meta_template_id = NULL, approved_at = NULL
        WHERE channel = 'whatsapp' AND approval_status <> 'draft' AND NOT (id = ANY($1::uuid[]))`,
      [matched]
    );

    return { updated, added, reset: missing.rowCount ?? 0 };
  },
};
