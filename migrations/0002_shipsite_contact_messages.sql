-- Contact submissions in the platform's shape (id 'msg_' + 16 hex, path, payload JSON, created_at epoch ms).

CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT,
  payload TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS shipsite_contact_messages_created_idx ON shipsite_contact_messages (created_at);
