-- Only explicit selections, new businesses and confirmed imports change this.
-- An open tab polling an older shop must not steal the selection.
CREATE TABLE IF NOT EXISTS business_selection (
  owner_id TEXT PRIMARY KEY REFERENCES owners(id),
  shop TEXT NOT NULL REFERENCES shops(id)
) WITHOUT ROWID;
