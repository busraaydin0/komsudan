-- Hesap silme = anonimleştirme. Satır kalır (cüzdan defteri, mesaj, itiraz FK'leri), giriş kapanır.

ALTER TABLE users ADD COLUMN deleted_at TEXT;
