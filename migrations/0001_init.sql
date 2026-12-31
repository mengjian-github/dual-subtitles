-- Dual Subtitles: D1 schema for contact, analytics events, accounts/orders.

CREATE TABLE IF NOT EXISTS contact_messages (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  topic TEXT,
  message TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS shipsite_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  created_at_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS shipsite_events_name_idx ON shipsite_events (name, created_at_ms);

-- Auth tables (shipsite_sessions, shipsite_auth_identities, shipsite_auth_attempts)
-- are created and owned by the platform auth kit (lib/shipsite-auth.mjs); never
-- pre-create them here with a different shape.
CREATE TABLE IF NOT EXISTS idempotency_keys (
  key TEXT PRIMARY KEY,
  response TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS shipsite_cloud_usage (
  account_id TEXT NOT NULL,
  period TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (account_id, period)
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  account_id TEXT,
  email TEXT,
  tier TEXT NOT NULL,
  period TEXT,
  amount_cents INTEGER,
  currency TEXT,
  mode TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  provider_session_id TEXT,
  provider_subscription_id TEXT,
  provider_customer_id TEXT,
  provider_payment_intent TEXT,
  return_path TEXT,
  probe INTEGER NOT NULL DEFAULT 0,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS orders_session_idx ON orders (provider_session_id);

CREATE TABLE IF NOT EXISTS subscriptions (
  account_id TEXT NOT NULL,
  tier TEXT NOT NULL,
  period TEXT,
  status TEXT NOT NULL,
  current_period_end_ms INTEGER,
  provider_subscription_id TEXT,
  provider_customer_id TEXT,
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (account_id)
);

CREATE TABLE IF NOT EXISTS processed_events (
  event_id TEXT PRIMARY KEY,
  type TEXT,
  processed_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cloud_jobs (
  id TEXT PRIMARY KEY,
  account_id TEXT,
  count INTEGER NOT NULL DEFAULT 0,
  created_at_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS cloud_jobs_account_idx ON cloud_jobs (account_id, created_at_ms);

-- (idempotency_keys is created once above.)
