CREATE TABLE IF NOT EXISTS identities (
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  owner_id TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  PRIMARY KEY(provider,subject),
  UNIQUE(owner_id,provider)
);
CREATE TABLE IF NOT EXISTS challenges (
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  proof TEXT NOT NULL,
  expires INTEGER NOT NULL,
  issuer TEXT,
  details TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(kind,id)
);
CREATE INDEX IF NOT EXISTS challenge_expiry ON challenges(expires);
CREATE TABLE IF NOT EXISTS shop_profiles (
  shop TEXT PRIMARY KEY REFERENCES shops(id) ON DELETE CASCADE,
  profile TEXT NOT NULL
);
