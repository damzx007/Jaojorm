CREATE TABLE IF NOT EXISTS members (
  id BIGSERIAL PRIMARY KEY,
  line_subject TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL DEFAULT 'สมาชิก',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS point_ledger (
  id BIGSERIAL PRIMARY KEY,
  member_id BIGINT NOT NULL REFERENCES members(id),
  delta INTEGER NOT NULL CHECK (delta BETWEEN -100000 AND 100000 AND delta <> 0),
  receipt_id TEXT NOT NULL UNIQUE,
  customer_qr_nonce TEXT NOT NULL UNIQUE,
  granted_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS point_ledger_member_created ON point_ledger(member_id,created_at DESC);
