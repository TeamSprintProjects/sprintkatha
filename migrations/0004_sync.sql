-- Append-only business command receipts. No raw command or private snapshot.
CREATE TABLE IF NOT EXISTS command_receipts (
  scope TEXT NOT NULL,
  operation TEXT NOT NULL,
  actor TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  request_id TEXT NOT NULL,
  shop TEXT NOT NULL,
  revision INTEGER NOT NULL,
  action TEXT NOT NULL,
  recorded INTEGER NOT NULL,
  movements TEXT NOT NULL CHECK(json_valid(movements)),
  PRIMARY KEY(scope, operation)
) WITHOUT ROWID;
CREATE UNIQUE INDEX IF NOT EXISTS receipt_revision ON command_receipts(shop, revision);
CREATE INDEX IF NOT EXISTS receipt_owner ON command_receipts(actor, shop, recorded);
-- The key never enters browser storage. A new authenticated session of the
-- same owner can unlock a pending operation for the same business.
CREATE TABLE IF NOT EXISTS draft_keys (
  shop TEXT PRIMARY KEY REFERENCES shops(id),
  owner_id TEXT NOT NULL REFERENCES owners(id),
  material TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS export_events (
  request_id TEXT PRIMARY KEY,
  actor TEXT NOT NULL,
  shop TEXT NOT NULL,
  format TEXT NOT NULL,
  recorded INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS export_shop ON export_events(shop,recorded);
