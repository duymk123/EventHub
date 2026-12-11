-- V2: Venue Layout & Flexible Zones (MySQL 8)
-- Mo rong ticket_types & seats tai cho, them bang event_venue_layouts.

CREATE TABLE event_venue_layouts (
  event_id      CHAR(36) PRIMARY KEY,
  preset_type   VARCHAR(30) NOT NULL DEFAULT 'CONCERT_STAGE',
  canvas_width  INT NOT NULL DEFAULT 1000,
  canvas_height INT NOT NULL DEFAULT 640,
  layout_json   JSON NOT NULL,
  version       INT NOT NULL DEFAULT 0,
  created_at    TIMESTAMP NOT NULL,
  updated_at    TIMESTAMP NOT NULL,
  CHECK (preset_type IN ('CONCERT_STAGE','THEATER_HALL','BANQUET_HALL','STADIUM','AMPHITHEATER','BLANK')),
  CHECK (canvas_width BETWEEN 400 AND 4000 AND canvas_height BETWEEN 300 AND 3000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Go bo cac CHECK constraint cu tren ticket_types (ten auto-generated ticket_types_chk_*) de cho phep ten tu do & quota tu layout.
DELIMITER $$
CREATE PROCEDURE drop_ticket_types_checks()
BEGIN
  DECLARE done INT DEFAULT FALSE;
  DECLARE chk_name VARCHAR(255);
  DECLARE cur CURSOR FOR
    SELECT CONSTRAINT_NAME
    FROM information_schema.TABLE_CONSTRAINTS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'ticket_types'
      AND CONSTRAINT_TYPE = 'CHECK';
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = TRUE;

  OPEN cur;
  read_loop: LOOP
    FETCH cur INTO chk_name;
    IF done THEN
      LEAVE read_loop;
    END IF;
    SET @sql = CONCAT('ALTER TABLE ticket_types DROP CHECK `', chk_name, '`');
    PREPARE stmt FROM @sql;
    EXECUTE stmt;
    DEALLOCATE PREPARE stmt;
  END LOOP;
  CLOSE cur;
END$$
DELIMITER ;

CALL drop_ticket_types_checks();
DROP PROCEDURE drop_ticket_types_checks;

ALTER TABLE ticket_types
  ADD COLUMN color VARCHAR(16) NOT NULL DEFAULT '#6366f1',
  ADD COLUMN seating_mode VARCHAR(16) NOT NULL DEFAULT 'ASSIGNED',
  ADD COLUMN sort_order INT NOT NULL DEFAULT 0,
  ADD CONSTRAINT chk_ticket_type_price CHECK (price >= 0),
  ADD CONSTRAINT chk_ticket_type_seating_mode CHECK (seating_mode IN ('ASSIGNED','GA'));

UPDATE ticket_types
SET color = CASE name
              WHEN 'VIP' THEN '#f59e0b'
              WHEN 'PREMIUM' THEN '#a855f7'
              WHEN 'STANDARD' THEN '#3b82f6'
              ELSE '#6366f1'
            END,
    sort_order = CASE name
                   WHEN 'VIP' THEN 1
                   WHEN 'PREMIUM' THEN 2
                   WHEN 'STANDARD' THEN 3
                   ELSE 0
                 END;

-- Mo rong bang seats: them block_id va seat_label, noi row_label.
ALTER TABLE seats
  ADD COLUMN block_id VARCHAR(36) NOT NULL DEFAULT 'LEGACY' AFTER ticket_type_id,
  MODIFY COLUMN row_label VARCHAR(16) NOT NULL,
  ADD COLUMN seat_label VARCHAR(24) NULL AFTER seat_number;

UPDATE seats
SET seat_label = CONCAT(row_label, '-', LPAD(seat_number, 2, '0'))
WHERE seat_label IS NULL;

ALTER TABLE seats
  MODIFY COLUMN seat_label VARCHAR(24) NOT NULL,
  DROP INDEX uk_seat_position,
  ADD UNIQUE KEY uk_seat_position (ticket_type_id, block_id, row_index, seat_number),
  ADD INDEX idx_seat_block (ticket_type_id, block_id);

-- Noi seat_label tren reservation_seats va tickets de ho tro prefix block (vd KHA-A01, GA1-001).
ALTER TABLE reservation_seats
  MODIFY COLUMN seat_label VARCHAR(24) NOT NULL;

ALTER TABLE tickets
  MODIFY COLUMN seat_label VARCHAR(24) NOT NULL;
