-- V3: snapshot hạng vé (tier) bên cạnh tên khu tự do, để báo cáo và lọc theo hạng. Đơn cũ suy ra từ tên
-- cùng quy tắc với ticket-service V4: tên đúng là hạng, có chữ VIP/PREMIUM, còn lại STANDARD.
ALTER TABLE order_items
  ADD COLUMN ticket_tier VARCHAR(20) NOT NULL DEFAULT 'STANDARD' AFTER ticket_type_name,
  ADD CONSTRAINT chk_order_items_tier CHECK (ticket_tier IN ('VIP','PREMIUM','STANDARD'));

UPDATE order_items
SET ticket_tier = CASE
  WHEN UPPER(TRIM(ticket_type_name)) IN ('VIP','PREMIUM','STANDARD') THEN UPPER(TRIM(ticket_type_name))
  WHEN UPPER(ticket_type_name) LIKE '%VIP%' THEN 'VIP'
  WHEN UPPER(ticket_type_name) LIKE '%PREMIUM%' THEN 'PREMIUM'
  ELSE 'STANDARD'
END;
