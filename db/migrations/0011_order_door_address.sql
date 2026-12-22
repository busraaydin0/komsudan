-- Y10: kapıdan alım için müşterinin kapı adresi (bina / daire / kapı notu).
-- Sipariş anındaki adres siparişe yazılır; hizmet veren yalnız kabulden sonra, sipariş açıkken görür.
ALTER TABLE orders ADD COLUMN door_address TEXT;
