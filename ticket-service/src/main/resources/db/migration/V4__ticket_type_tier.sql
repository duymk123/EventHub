-- V4: tách hạng vé (tier) khỏi tên khu (name). name tự do từ V2 ("Khán đài C & D") nên không lọc được theo hạng.
-- Điền dữ liệu cũ cùng quy tắc với TicketTier.fromName: tên đúng là hạng, có chữ VIP/PREMIUM, còn lại STANDARD.
-- Sau khi chạy, rà các khu bị xếp STANDARD vì tên không chứa hạng:
--   SELECT id, event_id, name, price, tier FROM ticket_types
--   WHERE tier = 'STANDARD' AND UPPER(TRIM(name)) <> 'STANDARD' ORDER BY event_id, price DESC;

ALTER TABLE ticket_types
  ADD COLUMN tier VARCHAR(20) NOT NULL DEFAULT 'STANDARD' AFTER name,
  ADD CONSTRAINT chk_ticket_types_tier CHECK (tier IN ('VIP','PREMIUM','STANDARD'));

UPDATE ticket_types
SET tier = CASE
  WHEN UPPER(TRIM(name)) IN ('VIP','PREMIUM','STANDARD') THEN UPPER(TRIM(name))
  WHEN UPPER(name) LIKE '%VIP%' THEN 'VIP'
  WHEN UPPER(name) LIKE '%PREMIUM%' THEN 'PREMIUM'
  ELSE 'STANDARD'
END;

CREATE INDEX idx_ticket_types_event_tier ON ticket_types (event_id, tier);
