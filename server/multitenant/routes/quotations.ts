import { Router } from "express";
import puppeteer from "puppeteer";
import { tenantFromHeader, authAndTenantGuard } from "../auth/tenantGuard.js";
import type { TenantRequest } from "../types.js";

const router = Router();
const guard = [tenantFromHeader as any, authAndTenantGuard as any];

// ─── GET /api/quotations ──────────────────────────────────────
router.get("/", ...guard, async (req: TenantRequest, res) => {
  const { leadId, companyId, status, page = "1", limit = "50" } = req.query as Record<string, string>;
  const pg  = Math.max(1, parseInt(page));
  const lm  = Math.min(200, parseInt(limit));
  const off = (pg - 1) * lm;

  const conds: string[] = ["1=1"];
  const params: unknown[] = [];
  let p = 1;
  if (leadId)    { conds.push(`q.lead_id    = $${p++}`); params.push(leadId); }
  if (companyId) { conds.push(`q.company_id = $${p++}`); params.push(companyId); }
  if (status)    { conds.push(`q.status     = $${p++}`); params.push(status); }
  const where = conds.join(" AND ");

  const [rows, count] = await Promise.all([
    req.db.query(
      `SELECT q.*,
              l.full_name AS lead_name,
              co.name AS company_name,
              u.full_name AS created_by_name
       FROM quotations q
       LEFT JOIN leads l ON l.id = q.lead_id
       LEFT JOIN companies co ON co.id = q.company_id
       LEFT JOIN users u ON u.id = q.created_by
       WHERE ${where}
       ORDER BY q.created_at DESC
       LIMIT $${p} OFFSET $${p + 1}`,
      [...params, lm, off]
    ),
    req.db.query(`SELECT COUNT(*) FROM quotations q WHERE ${where}`, params),
  ]);
  res.json({ ok: true, data: rows.rows, meta: { total: parseInt(count.rows[0].count), page: pg, limit: lm } });
});

// ─── POST /api/quotations ─────────────────────────────────────
router.post("/", ...guard, async (req: TenantRequest, res) => {
  const user = (req as any).user as { id: string };
  const { lead_id, company_id, items = [], subtotal = 0, discount = 0, total, valid_until, notes } = req.body as Record<string, unknown>;

  const computedTotal = total ?? (parseFloat(String(subtotal)) - parseFloat(String(discount)));

  const quoteNoRow = await req.db.query("SELECT nextval('quote_no_seq') AS n");
  const quoteNo = `QT-${new Date().getFullYear()}-${String(quoteNoRow.rows[0].n).padStart(4, "0")}`;

  const row = await req.db.query(
    `INSERT INTO quotations (lead_id,company_id,quote_no,items,subtotal,discount,total,valid_until,notes,created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [lead_id??null, company_id??null, quoteNo, JSON.stringify(items), subtotal, discount, computedTotal, valid_until??null, notes??null, user.id]
  );
  res.status(201).json({ ok: true, data: row.rows[0] });
});

// ─── GET /api/quotations/:id ──────────────────────────────────
router.get("/:id", ...guard, async (req: TenantRequest, res) => {
  const row = await req.db.query(
    `SELECT q.*, l.full_name AS lead_name, l.phone AS lead_phone,
            co.name AS company_name, co.phone AS company_phone,
            u.full_name AS created_by_name
     FROM quotations q
     LEFT JOIN leads l ON l.id = q.lead_id
     LEFT JOIN companies co ON co.id = q.company_id
     LEFT JOIN users u ON u.id = q.created_by
     WHERE q.id = $1`,
    [req.params.id]
  );
  if (!row.rows.length) { res.status(404).json({ ok: false, message: "Not found" }); return; }
  res.json({ ok: true, data: row.rows[0] });
});

// ─── GET /api/quotations/:id/pdf ──────────────────────────────
router.get("/:id/pdf", ...guard, async (req: TenantRequest, res) => {
  const row = await req.db.query(
    `SELECT q.*, l.full_name AS lead_name, l.phone AS lead_phone,
            co.name AS company_name, u.full_name AS created_by_name
     FROM quotations q
     LEFT JOIN leads l ON l.id = q.lead_id
     LEFT JOIN companies co ON co.id = q.company_id
     LEFT JOIN users u ON u.id = q.created_by
     WHERE q.id = $1`,
    [req.params.id]
  );
  if (!row.rows.length) { res.status(404).json({ ok: false, message: "Not found" }); return; }

  const q = row.rows[0];
  const items: Array<{ description: string; qty: number; rate: number }> =
    Array.isArray(q.items) ? q.items : [];
  const subtotal  = parseFloat(q.subtotal ?? 0);
  const discount  = parseFloat(q.discount ?? 0);
  const total     = parseFloat(q.total ?? 0);
  const createdAt = new Date(q.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  const validUntil = q.valid_until
    ? new Date(q.valid_until).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })
    : null;

  const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #1a1a2e; font-size: 13px; padding: 40px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 32px; }
  .brand { font-size: 22px; font-weight: 800; color: #3730a3; letter-spacing: -0.5px; }
  .brand-sub { font-size: 11px; color: #6b7280; margin-top: 2px; }
  .meta-right { text-align: right; }
  .quote-no { font-size: 18px; font-weight: 700; color: #3730a3; }
  .meta-line { font-size: 11px; color: #6b7280; margin-top: 4px; }
  .divider { border: none; border-top: 2px solid #e5e7eb; margin: 20px 0; }
  .bill-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 28px; }
  .section-label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #9ca3af; margin-bottom: 6px; }
  .bill-name { font-size: 15px; font-weight: 600; color: #111827; }
  .bill-sub { font-size: 12px; color: #6b7280; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
  thead { background: #f0f1ff; }
  th { padding: 10px 12px; text-align: left; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #4338ca; }
  th:last-child, td:last-child { text-align: right; }
  th:nth-child(2), td:nth-child(2) { text-align: center; }
  th:nth-child(3), td:nth-child(3) { text-align: right; }
  td { padding: 10px 12px; border-bottom: 1px solid #f3f4f6; }
  tbody tr:last-child td { border-bottom: none; }
  .totals { margin-left: auto; width: 260px; }
  .totals-row { display: flex; justify-content: space-between; padding: 5px 0; font-size: 13px; color: #6b7280; }
  .totals-divider { border: none; border-top: 1px solid #e5e7eb; margin: 6px 0; }
  .totals-total { display: flex; justify-content: space-between; padding: 8px 0; font-size: 16px; font-weight: 800; color: #111827; }
  .notes { margin-top: 24px; padding: 14px; background: #fafafa; border-radius: 6px; border: 1px solid #e5e7eb; font-size: 12px; color: #6b7280; }
  .footer { margin-top: 40px; text-align: center; font-size: 10px; color: #d1d5db; }
  .status-badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 600; text-transform: capitalize;
    background: #dbeafe; color: #1d4ed8; }
</style>
</head><body>
<div class="header">
  <div>
    <div class="brand">Marcellotech CRM</div>
    <div class="brand-sub">Lead Management Platform</div>
  </div>
  <div class="meta-right">
    <div class="quote-no">${q.quote_no}</div>
    <div class="meta-line">Date: ${createdAt}</div>
    ${validUntil ? `<div class="meta-line">Valid until: ${validUntil}</div>` : ""}
    <div style="margin-top:6px"><span class="status-badge">${q.status}</span></div>
  </div>
</div>
<hr class="divider">
<div class="bill-grid">
  <div>
    <div class="section-label">Bill To</div>
    <div class="bill-name">${q.lead_name ?? "—"}</div>
    ${q.lead_phone ? `<div class="bill-sub">${q.lead_phone}</div>` : ""}
    ${q.company_name ? `<div class="bill-sub">${q.company_name}</div>` : ""}
  </div>
  ${q.created_by_name ? `<div>
    <div class="section-label">Prepared By</div>
    <div class="bill-name">${q.created_by_name}</div>
  </div>` : ""}
</div>
<table>
  <thead>
    <tr><th>Description</th><th>Qty</th><th>Rate (₹)</th><th>Amount (₹)</th></tr>
  </thead>
  <tbody>
    ${items.map((it) => `<tr>
      <td>${it.description}</td>
      <td style="text-align:center">${it.qty}</td>
      <td style="text-align:right">${parseFloat(String(it.rate)).toLocaleString("en-IN")}</td>
      <td style="text-align:right">${(it.qty * parseFloat(String(it.rate))).toLocaleString("en-IN")}</td>
    </tr>`).join("")}
  </tbody>
</table>
<div class="totals">
  <div class="totals-row"><span>Subtotal</span><span>₹${subtotal.toLocaleString("en-IN")}</span></div>
  ${discount > 0 ? `<div class="totals-row"><span>Discount</span><span>-₹${discount.toLocaleString("en-IN")}</span></div>` : ""}
  <hr class="totals-divider">
  <div class="totals-total"><span>Total</span><span>₹${total.toLocaleString("en-IN")}</span></div>
</div>
${q.notes ? `<div class="notes"><strong>Notes:</strong> ${q.notes}</div>` : ""}
<div class="footer">Generated by Marcellotech CRM · ${new Date().toLocaleDateString("en-IN")}</div>
</body></html>`;

  let browser;
  try {
    browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox"] });
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "networkidle0" });
    const pdf = await page.pdf({ format: "A4", printBackground: true, margin: { top: "10mm", bottom: "10mm", left: "10mm", right: "10mm" } });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${q.quote_no}.pdf"`);
    res.send(Buffer.from(pdf));
  } finally {
    if (browser) await browser.close();
  }
});

// ─── PATCH /api/quotations/:id ────────────────────────────────
router.patch("/:id", ...guard, async (req: TenantRequest, res) => {
  const f = req.body as Record<string, unknown>;
  const row = await req.db.query(
    `UPDATE quotations SET
       items=COALESCE($2::jsonb, items), subtotal=COALESCE($3,subtotal),
       discount=COALESCE($4,discount), total=COALESCE($5,total),
       status=COALESCE($6,status), valid_until=COALESCE($7,valid_until),
       notes=COALESCE($8,notes), updated_at=now()
     WHERE id=$1 RETURNING *`,
    [req.params.id,
     f.items ? JSON.stringify(f.items) : null,
     f.subtotal??null, f.discount??null, f.total??null,
     f.status??null, f.valid_until??null, f.notes??null]
  );
  if (!row.rows.length) { res.status(404).json({ ok: false, message: "Not found" }); return; }
  res.json({ ok: true, data: row.rows[0] });
});

export default router;
