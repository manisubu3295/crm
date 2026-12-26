/** Fills a Meta-approved template for one lead. */
import type { Pool, PoolClient } from "pg";

const PLACEHOLDER = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

export type ApprovedTemplate = {
  id: string;
  body: string;
  meta_template_name: string;
  meta_language: string;
  meta_header: string | null;
  meta_footer: string | null;
  meta_named: boolean;
};

/** A template counts only if Meta itself knows it and approved it. */
const APPROVED = `channel = 'whatsapp' AND is_active AND approval_status = 'approved' AND meta_template_id IS NOT NULL`;

export async function approvedTemplate(
  db: Pool | PoolClient,
  by: { id?: string; trigger?: string; name?: string; language?: string }
): Promise<ApprovedTemplate | null> {
  const [where, params] = by.id
    ? ["id = $1", [by.id]]
    : by.name
      ? ["meta_template_name = $1 AND meta_language = $2", [by.name, by.language ?? "en"]]
      : ["trigger_event = $1", [by.trigger ?? ""]];
  const r = await db.query(`SELECT * FROM message_templates WHERE ${APPROVED} AND ${where} ORDER BY approved_at DESC LIMIT 1`, params);
  return r.rows[0] ?? null;
}

/** Variable names in the order Meta numbers them. */
export function variableNames(body: string): string[] {
  const names = [...new Set([...body.matchAll(PLACEHOLDER)].map((m) => m[1]!))];
  return names.every((n) => /^\d+$/.test(n)) ? names.sort((a, b) => Number(a) - Number(b)) : names;
}

export function render(text: string, values: Record<string, string>): string {
  return text.replace(PLACEHOLDER, (m, name: string) => values[name] ?? m);
}

export function preview(t: ApprovedTemplate, variables: string[]): string {
  const values = Object.fromEntries(variableNames(t.body).map((n, i) => [n, variables[i] ?? `{{${n}}}`]));
  return [t.meta_header, render(t.body, values), t.meta_footer].filter(Boolean).join("\n\n");
}

/** What this CRM knows that can go into a variable. */
export function leadValues(lead: any, extra: Record<string, string> = {}): Record<string, string> {
  const name = lead.company_name || lead.full_name;
  const product = lead.product_interest || "our software";
  return {
    "1": name, name, fullName: lead.full_name, full_name: lead.full_name, customer_name: name,
    companyName: name, company: name, product, productName: product, courseName: product,
    ...extra,
  };
}
