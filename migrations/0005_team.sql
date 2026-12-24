-- Payroll titles are descriptive only. A grant always targets a separate account.
CREATE TABLE IF NOT EXISTS shop_members (
  id TEXT PRIMARY KEY,
  shop TEXT NOT NULL REFERENCES shops(id),
  account TEXT NOT NULL REFERENCES owners(id),
  staff INTEGER NOT NULL CHECK(staff >= 0),
  role TEXT NOT NULL CHECK(role IN ('manager','cashier','accountant','rider')),
  status TEXT NOT NULL CHECK(status IN ('pending','active','revoked','declined')),
  assignments TEXT NOT NULL CHECK(json_valid(assignments)),
  expires INTEGER NOT NULL,
  changed INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS one_shop_account ON shop_members(shop,account) WHERE status IN ('pending','active');
CREATE UNIQUE INDEX IF NOT EXISTS one_staff_account ON shop_members(shop,staff) WHERE status IN ('pending','active');
CREATE INDEX IF NOT EXISTS member_shops ON shop_members(account,status,changed);
CREATE TABLE IF NOT EXISTS team_collections (
  id TEXT PRIMARY KEY,
  shop TEXT NOT NULL REFERENCES shops(id),
  member TEXT NOT NULL REFERENCES shop_members(id),
  party INTEGER NOT NULL CHECK(party >= 0),
  amount INTEGER NOT NULL CHECK(amount BETWEEN 1 AND 99999999999),
  note TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')),
  submitted INTEGER NOT NULL,
  reviewed INTEGER,
  reviewer TEXT REFERENCES owners(id),
  entry INTEGER
);
CREATE INDEX IF NOT EXISTS collection_queue ON team_collections(shop,status,submitted);
CREATE INDEX IF NOT EXISTS collection_rider ON team_collections(member,submitted);
-- Append-only through the application. No session credentials, raw IDs or files.
CREATE TABLE IF NOT EXISTS record_history (
  shop TEXT NOT NULL REFERENCES shops(id),
  revision INTEGER NOT NULL,
  kind TEXT NOT NULL,
  position TEXT NOT NULL,
  actor TEXT NOT NULL REFERENCES owners(id),
  role TEXT NOT NULL,
  action TEXT NOT NULL,
  recorded INTEGER NOT NULL,
  request_id TEXT NOT NULL,
  diff TEXT NOT NULL CHECK(json_valid(diff)),
  PRIMARY KEY(shop, revision, kind, position)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS history_record ON record_history(shop,kind,position,revision);
CREATE INDEX IF NOT EXISTS receipt_shop_time ON command_receipts(shop,recorded);
