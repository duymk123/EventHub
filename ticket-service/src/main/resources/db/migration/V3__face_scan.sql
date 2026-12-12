-- Quét vé bằng khuôn mặt (docs/plans/face-service.md §6.4): ghi cách quét và điểm khớp, vé cũ mặc định QR.
ALTER TABLE ticket_scans
  ADD COLUMN scan_method VARCHAR(10) NOT NULL DEFAULT 'QR',
  ADD COLUMN match_score DECIMAL(5,4) NULL,
  ADD CONSTRAINT chk_scan_method CHECK (scan_method IN ('QR','FACE'));

-- Danh sách chủ vé hợp lệ của một sự kiện (ứng viên so khớp) và vé của một người trong sự kiện.
CREATE INDEX idx_tickets_type_status_owner ON tickets (ticket_type_id, status, owner_user_id);
