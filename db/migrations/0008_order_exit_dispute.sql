-- Çıkış yolları, erteleme sınırı, itiraz blokesi, kod kilidi (Prompt 10/11/12/17).
-- 0006/0007 numaraları başka dallarda kullanılabildiği için 0008.

-- BR-019: ertelemede üst sınır ilk söz verilen tarihten hesaplanır; KPI gecikmesi de bunu baz alır.
ALTER TABLE orders ADD COLUMN original_promised_date TEXT;
UPDATE orders
SET original_promised_date = promised_delivery_date
WHERE promised_delivery_date IS NOT NULL AND COALESCE(delay_count, 0) = 0;

-- Hizmet veren reddi / iptal gerekçesi (serbest metin; cancel_reason makine kodu olarak kalır).
ALTER TABLE orders ADD COLUMN cancel_note TEXT;

-- Tamamlanmış siparişte açık itiraz: bekleyen kazanç bakiyeye geçmez.
ALTER TABLE wallet_pending_earnings
  ADD COLUMN held INTEGER NOT NULL DEFAULT 0 CHECK (held IN (0, 1));

-- Kod kaba kuvvetine karşı rotasyon sayacı (3. turda kilit).
ALTER TABLE handoff_codes
  ADD COLUMN rotations INTEGER NOT NULL DEFAULT 0 CHECK (rotations >= 0);
