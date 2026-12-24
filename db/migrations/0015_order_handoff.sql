-- Çamaşırı kim götürür: yıkayan alır (provider_picks) veya müşteri bırakır (customer_drops).
-- Eski siparişler yıkayanın aldığı kapı yönteminde kalır.
ALTER TABLE orders ADD COLUMN handoff TEXT NOT NULL DEFAULT 'provider_picks'
  CHECK (handoff IN ('provider_picks', 'customer_drops'));
