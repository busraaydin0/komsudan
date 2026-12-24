-- Y-N7: son erteleme gerekçesi müşterinin sipariş kartında da görünsün (yalnız bildirimde değil).
ALTER TABLE orders ADD COLUMN delay_reason TEXT;
