-- KVKK aydınlatma + kullanım koşulları onayı ve destek talepleri.

ALTER TABLE users ADD COLUMN terms_accepted_at TEXT;
ALTER TABLE users ADD COLUMN terms_version TEXT;

CREATE TABLE IF NOT EXISTS support_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  topic TEXT NOT NULL,
  message TEXT NOT NULL,
  order_code TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_support_requests_user_created
  ON support_requests (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_support_requests_created
  ON support_requests (created_at);
