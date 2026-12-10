package com.eventhub.ticket.service;

import com.eventhub.ticket.common.Actor;
import com.eventhub.ticket.common.ScanType;
import com.eventhub.ticket.dto.response.GateScanResponse;

import java.util.UUID;

/**
 * Soát vé bằng khuôn mặt (docs/plans/face-service.md §3.2). face-service chỉ trả lời "ảnh này là user nào trong
 * danh sách chủ vé hợp lệ của sự kiện"; đổi trạng thái vé đi qua cùng đoạn CAS + log + outbox với quét QR.
 */
public interface FaceGateService {

    /**
     * Nhận diện rồi check-in/out. Người được nhận ra có đúng một vé hợp lệ → quét vé đó; nhiều vé → 409
     * FACE_MULTIPLE_TICKETS kèm matchToken và danh sách vé để chọn bằng {@link #selectTicket}.
     */
    GateScanResponse scanByFace(Actor scanner, UUID eventId, UUID gateId, byte[] image, ScanType scanType);

    /** Bước chọn vé sau FACE_MULTIPLE_TICKETS; matchToken phải do chính người quét nhận được, còn hạn. */
    GateScanResponse selectTicket(Actor scanner, String matchToken, UUID ticketId, ScanType scanType);
}
