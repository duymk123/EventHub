-- V2: Noi seat_label tren order_holders de ho tro nhan ghe co prefix block (vd KHA-A01, GA1-001).
ALTER TABLE order_holders
  MODIFY COLUMN seat_label VARCHAR(24) NOT NULL;
