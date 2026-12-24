-- Separate grants only for a freshly verified service owner. Shop sessions
-- and QR approvals cannot represent a service owner.
CREATE TABLE IF NOT EXISTS owner_sessions (
  token_hash TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  actor TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS owner_expiry ON owner_sessions(expires);
CREATE TABLE IF NOT EXISTS owner_activity (
  id INTEGER PRIMARY KEY,
  occurred INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  account TEXT,
  shop TEXT,
  category TEXT,
  position INTEGER
);
CREATE INDEX IF NOT EXISTS shops_by_account ON shops(owner_id);
CREATE INDEX IF NOT EXISTS sessions_by_account ON sessions(owner_id,expires);
