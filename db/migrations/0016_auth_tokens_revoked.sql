-- Çıkışta / numara değişikliğinde bu andan önce imzalanmış access JWT'ler geçersiz sayılır
-- (JWT durumsuzdur; 15 dakikalık ömrünü beklemeden iptal için).
ALTER TABLE users ADD COLUMN tokens_revoked_at TEXT;
