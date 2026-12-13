-- V4: hạng vé (tier) bên cạnh tên khu tự do. Báo cáo toàn hệ thống gom theo tier thay vì theo tên, để khu
-- "Khán đài C & D" hạng VIP cộng vào VIP. Dữ liệu cũ suy ra từ tên cùng quy tắc với ticket-service V4.
ALTER TABLE sales_metrics
  ADD COLUMN ticket_tier VARCHAR(20) NOT NULL DEFAULT 'STANDARD' AFTER ticket_type_name;

UPDATE sales_metrics
SET ticket_tier = CASE
  WHEN UPPER(TRIM(ticket_type_name)) IN ('VIP','PREMIUM','STANDARD') THEN UPPER(TRIM(ticket_type_name))
  WHEN UPPER(ticket_type_name) LIKE '%VIP%' THEN 'VIP'
  WHEN UPPER(ticket_type_name) LIKE '%PREMIUM%' THEN 'PREMIUM'
  ELSE 'STANDARD'
END;
