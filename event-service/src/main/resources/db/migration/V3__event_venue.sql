-- V3: Them dia diem to chuc su kien (venue) cho tung event.
ALTER TABLE events
  ADD COLUMN venue VARCHAR(255) NULL AFTER description;

UPDATE events
SET venue = '141 Đường Chiến Thắng, Hà Nội'
WHERE venue IS NULL;

ALTER TABLE events
  MODIFY COLUMN venue VARCHAR(255) NOT NULL;

