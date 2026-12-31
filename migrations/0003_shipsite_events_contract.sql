-- Convert shipsite_events to the Shipsite contract shape, keeping every
-- existing row (id and occurred_at preserved where possible; sid added empty).
CREATE TABLE IF NOT EXISTS shipsite_events_contract (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  occurred_at TEXT NOT NULL,
  sid TEXT
);

INSERT OR IGNORE INTO shipsite_events_contract (id, name, path, props, occurred_at, sid)
  SELECT
    CASE
      WHEN typeof(id) = 'text' AND id LIKE 'evt_%' THEN id
      ELSE 'evt_' || lower(hex(randomblob(8)))
    END,
    name,
    path,
    props,
    CASE
      WHEN typeof(created_at_ms) = 'integer'
        THEN strftime('%Y-%m-%dT%H:%M:%fZ', created_at_ms / 1000.0, 'unixepoch')
      ELSE strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    END,
    COALESCE(sid, '')
  FROM shipsite_events;

DROP TABLE shipsite_events;
ALTER TABLE shipsite_events_contract RENAME TO shipsite_events;
CREATE INDEX IF NOT EXISTS shipsite_events_occurred_at_idx ON shipsite_events (occurred_at);
