-- Configurable pipeline stages — replaces the fixed lead_stage enum so any business
-- can rename stage labels, reorder them, or add entirely new intermediate stages
-- without a schema migration. The original 8 keys are seeded unchanged so every
-- existing hardcoded string comparison in the app (reports, SLA policies, targets,
-- automation) keeps working; is_won/is_lost flags let new code identify the
-- lifecycle endpoints without hardcoding the key name.

CREATE TABLE pipeline_stages (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key         VARCHAR(50) UNIQUE NOT NULL,
  label       VARCHAR(100) NOT NULL,
  sort_order  INTEGER NOT NULL,
  is_won      BOOLEAN NOT NULL DEFAULT FALSE,
  is_lost     BOOLEAN NOT NULL DEFAULT FALSE,
  color       VARCHAR(20),
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO pipeline_stages (key, label, sort_order, is_won, is_lost, color) VALUES
  ('new',        'New',        1, false, false, '#64748b'),
  ('contacted',  'Contacted',  2, false, false, '#3b82f6'),
  ('qualified',  'Qualified',  3, false, false, '#8b5cf6'),
  ('demo',       'Demo',       4, false, false, '#f59e0b'),
  ('interested', 'Interested', 5, false, false, '#eab308'),
  ('payment',    'Payment',    6, false, false, '#f97316'),
  ('admitted',   'Won',        7, true,  false, '#22c55e'),
  ('lost',       'Lost',       8, false, true,  '#ef4444');

-- Free-text instead of a hard enum so tenants can introduce new stage keys without
-- a code-level type migration each time.
--
-- idx_leads_reengagement (007_indexes.sql) is a partial index whose predicate
-- ("stage NOT IN ('admitted','lost')") was compiled against the lead_stage enum —
-- ALTER COLUMN TYPE can't re-type a stored predicate, so it must be dropped and
-- recreated against the new column type.
DROP INDEX IF EXISTS idx_leads_reengagement;

ALTER TABLE leads ALTER COLUMN stage DROP DEFAULT;
ALTER TABLE leads ALTER COLUMN stage TYPE VARCHAR(50) USING stage::text;
ALTER TABLE leads ALTER COLUMN stage SET DEFAULT 'new';
DROP TYPE lead_stage;

CREATE INDEX idx_leads_reengagement
  ON leads(last_contacted_at, stage, re_engagement_eligible)
  WHERE re_engagement_eligible = TRUE AND stage NOT IN ('admitted','lost');

-- Generic per-lead custom attributes (e.g. "property type", "policy type") so
-- non-training businesses aren't stuck with training-only columns like qualification.
ALTER TABLE leads ADD COLUMN custom_fields JSONB NOT NULL DEFAULT '{}';

CREATE TABLE custom_field_defs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key         VARCHAR(100) UNIQUE NOT NULL,
  label       VARCHAR(150) NOT NULL,
  field_type  VARCHAR(20) NOT NULL DEFAULT 'text', -- text | number | select | date | boolean
  options     JSONB,                                -- choices for 'select' type
  sort_order  INTEGER NOT NULL DEFAULT 0,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
