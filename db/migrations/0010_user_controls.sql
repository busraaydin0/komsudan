-- Kullanıcı kontrolleri: engelleme, hizmet veren şikâyeti, bildirim tercihleri, veri dışa aktarma limiti.

ALTER TABLE users ADD COLUMN notification_prefs TEXT;

CREATE TABLE user_blocks (
  user_id TEXT NOT NULL REFERENCES users(id),
  blocked_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, blocked_id)
);

CREATE TABLE provider_reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES users(id),
  provider_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('kotu_hizmet', 'kayip_hasar', 'uygunsuz_davranis', 'dolandiricilik', 'diger')),
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed')),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_provider_reports_status ON provider_reports (status, created_at);

-- KVKK md. 11 dışa aktarma: saatte 3 istek sınırı için iz.
CREATE TABLE account_exports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_account_exports_user ON account_exports (user_id, created_at);
