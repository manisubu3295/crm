import { Router } from "express";
import { getPool } from "../tenant/dbPool.js";
import { TENANT_ID } from "../tenant/registry.js";
import logger from "../logger.js";
import { leadService } from "../services/leadService.js";
import { findLeadsByPhone } from "../services/outreach/inbound.js";

const router = Router();

router.post("/", async (req, res) => {
  const { name, phone, email, course, message } = req.body as Record<string, string>;

  if (!name?.trim() || !phone?.trim()) {
    res.status(400).json({ ok: false, error: "Name and phone are required" });
    return;
  }
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) {
    res.status(400).json({ ok: false, error: "Enter a valid phone number (7–15 digits)" });
    return;
  }

  try {
    const db = await getPool(TENANT_ID);

    // Also create a lead so it appears in the CRM leads pipeline
    const notes = [
      course?.trim() ? `Interested in: ${course.trim()}` : null,
      message?.trim() ? `Message: ${message.trim()}` : null,
    ].filter(Boolean).join(" | ") || null;

    // A number we already know gets the enquiry attached, not a second lead.
    let leadId: string | null = (await findLeadsByPhone(db, phone))[0] ?? null;
    try {
      if (!leadId) {
        const created = await leadService.create(db, TENANT_ID, {
          fullName: name.trim(), phone: phone.trim(), email: email?.trim() || undefined, source: "website",
        } as any);
        leadId = created.lead.id;
      }
      await db.query(
        `UPDATE leads SET objection_notes = concat_ws(' | ', objection_notes, $2::text),
           consent_status = CASE WHEN opt_out THEN consent_status ELSE 'opted_in' END,
           consent_source = 'website enquiry form', consent_at = now() WHERE id = $1`,
        [leadId, notes]
      );
    } catch (err) {
      // Non-fatal — enquiry is still saved; lead creation failure just gets logged
      logger.warn({ err }, "Could not create or update the lead for a website enquiry");
    }

    // Save to public_enquiries (source of truth for website submissions)
    await db.query(
      `INSERT INTO public_enquiries (name, phone, email, course, message, lead_id)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [name.trim(), phone.trim(), email?.trim() || null, course?.trim() || null, message?.trim() || null, leadId]
    );

    logger.info({ name: name.trim(), phone: phone.trim(), course }, "Website enquiry saved");
    res.json({ ok: true, message: "Enquiry received! We will contact you within 24 hours." });
  } catch (err) {
    logger.error(err, "Failed to save website enquiry");
    res.status(500).json({ ok: false, error: "Failed to save enquiry. Please try again." });
  }
});

export default router;
