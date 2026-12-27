CREATE TABLE chella_webhook_events (
  event_id UUID PRIMARY KEY,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed')),
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ,
  processed_by_api_key UUID REFERENCES api_keys(id) ON DELETE SET NULL
);

CREATE INDEX idx_chella_webhook_events_pending
  ON chella_webhook_events (received_at, event_id)
  WHERE status = 'pending';
