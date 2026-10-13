-- ─── Generalize corporate_deals into a tenant-wide "deals" entity ─────────
-- Widens the existing B2B-only corporate deal tracking so any lead can have
-- a deal, not just company contacts. Renamed for clarity now that it covers
-- both. Runs inside the standard per-tenant transactional migration runner
-- (ensureAllTenantsReady() completes before the HTTP server starts accepting
-- requests), so there is no partial-schema window.
--
-- NOTE: this is unrelated to the pre-existing `opportunities` table (per-lead
-- "course interest" tracking, wired to /api/leads/:id/interests) — do not confuse
-- the two.

-- 1. A deal may now belong to a lead instead of / in addition to a company
ALTER TABLE corporate_deals ALTER COLUMN company_id DROP NOT NULL;
ALTER TABLE corporate_deals ADD COLUMN lead_id UUID REFERENCES leads(id) ON DELETE CASCADE;

-- 2. Forecast weighting (SUM(total_value * probability / 100) for pipeline-value reporting)
ALTER TABLE corporate_deals ADD COLUMN probability INTEGER NOT NULL DEFAULT 0
  CHECK (probability >= 0 AND probability <= 100);

-- 3. Require at least one owner
ALTER TABLE corporate_deals ADD CONSTRAINT deals_owner_check
  CHECK (company_id IS NOT NULL OR lead_id IS NOT NULL);

-- 4. Rename table last, after all ALTERs reference the old, unambiguous name
ALTER TABLE corporate_deals RENAME TO deals;

-- 5. Rename indexes to match (exact names confirmed against 012_companies.sql)
ALTER INDEX idx_corporate_deals_company_id RENAME TO idx_deals_company_id;
ALTER INDEX idx_corporate_deals_stage RENAME TO idx_deals_stage;
CREATE INDEX idx_deals_lead_id ON deals(lead_id);
