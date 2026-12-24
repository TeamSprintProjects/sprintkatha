CREATE TABLE IF NOT EXISTS owners (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  recovery TEXT NOT NULL,
  generation INTEGER NOT NULL DEFAULT 1 CHECK(generation > 0)
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  generation INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS expires_at ON sessions(expires);
CREATE TABLE IF NOT EXISTS attempts (
  bucket TEXT PRIMARY KEY,
  hits INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS shops (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  owner TEXT NOT NULL,
  opening INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0 CONSTRAINT fresh_revision CHECK(revision >= 0),
  UNIQUE(owner_id, name_key)
);
-- IDs are stable within each collection. Newest entries have the largest IDs.
CREATE TABLE IF NOT EXISTS records (
  shop TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('parties','staff','stock','entries')),
  position INTEGER NOT NULL,
  payload TEXT NOT NULL CHECK(json_valid(payload)),
  PRIMARY KEY(shop, kind, position)
) WITHOUT ROWID;
