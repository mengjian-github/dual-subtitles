-- shipsite_events contract shape: id TEXT, name, path, props JSON text, occurred_at ISO, sid.
-- Keep rows already stored in this site's own shipsite_events table (ids derived from
-- their previous rowid as evt_ + 16 lowercase hex, timestamps converted from epoch ms
-- to ISO). Server-only event names are never part of browser history and are dropped.
-- The legacy site_events table, if any ever existed, is not touched.

DROP TABLE IF EXISTS shipsite_events_contract;
CREATE TABLE shipsite_events_contract (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  occurred_at TEXT NOT NULL,
  sid TEXT
);

INSERT OR IGNORE INTO shipsite_events_contract (id, name, path, props, occurred_at, sid)
SELECT 'evt_' || substr(lower(hex(id)) || '0000000000000000', 1, 16),
       name,
       path,
       props,
       strftime('%Y-%m-%dT%H:%M:%fZ', created_at_ms / 1000.0, 'unixepoch'),
       ''
FROM shipsite_events
WHERE name NOT IN (
  'checkout_started', 'checkout_completed', 'checkout_error', 'checkout_expired',
  'payment_failed', 'purchase', 'refund', 'paid_task', 'trial_task'
);

DROP TABLE shipsite_events;
ALTER TABLE shipsite_events_contract RENAME TO shipsite_events;

CREATE INDEX IF NOT EXISTS shipsite_events_occurred_at_idx ON shipsite_events (occurred_at);
CREATE INDEX IF NOT EXISTS shipsite_events_name_idx ON shipsite_events (name, occurred_at);
