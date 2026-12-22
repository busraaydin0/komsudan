-- Destek talepleri iki yönlü: yönetim yanıtı + kapatma.
ALTER TABLE support_requests ADD COLUMN staff_reply TEXT;
ALTER TABLE support_requests ADD COLUMN replied_at TEXT;
ALTER TABLE support_requests ADD COLUMN replied_by TEXT;
ALTER TABLE support_requests ADD COLUMN closed_at TEXT;
