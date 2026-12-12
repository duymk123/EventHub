package com.eventhub.ticket.common;

/**
 * Mã lỗi Ticket Service theo docs/api/ticket-service-openapi.yaml và plan Ticket §6. Client xử lý theo code.
 */
public enum ErrorCode {
    VALIDATION_ERROR(400),
    INVALID_QR(400),
    TICKET_WRONG_EVENT(400),
    /** Quét mặt: ảnh không có mặt, nhiều mặt, mặt quá nhỏ/mờ, sai định dạng hoặc quá lớn. */
    FACE_IMAGE_INVALID(400),
    /** Quét mặt: nghi ảnh in hoặc màn hình. */
    FACE_LIVENESS_FAILED(400),
    /** Quét mặt: không khớp chủ vé hợp lệ nào của sự kiện, hoặc không đủ chắc chắn. Cùng nhóm với INVALID_QR. */
    FACE_NOT_MATCHED(400),
    /** matchToken sai chữ ký/hết hạn/khác người quét, sự kiện hoặc loại quét, hoặc vé không thuộc người đã nhận ra. */
    FACE_MATCH_TOKEN_INVALID(400),
    UNAUTHORIZED(401),
    FORBIDDEN(403),
    FORBIDDEN_NOT_OWNER(403),
    EVENT_NOT_FOUND(404),
    TICKET_TYPE_NOT_FOUND(404),
    RESERVATION_NOT_FOUND(404),
    TICKET_NOT_FOUND(404),
    /** C12: ghế không tồn tại hoặc không thuộc hạng vé/sự kiện của request. */
    SEAT_NOT_FOUND(404),
    VENUE_LAYOUT_NOT_FOUND(404),
    TICKET_TYPES_ALREADY_EXIST(409),
    VENUE_LAYOUT_VERSION_CONFLICT(409),
    DUPLICATE_BLOCK_PREFIX(400),
    GA_BLOCK_SEATING_MODE_MISMATCH(400),
    TICKET_TYPE_IN_USE(409),
    /** C12: có ghế vừa bị người khác giữ/mua; ErrorResponse kèm takenSeatIds. */
    SEAT_TAKEN(409),
    /** C12: bớt hàng/đổi số ghế mỗi hàng khi zone đã có ghế từng được giữ hoặc bán. */
    SEAT_LAYOUT_LOCKED(409),
    TICKET_TYPE_NOT_ON_SALE(409),
    /** Cùng orderId nhưng khác sự kiện/hạng vé/số lượng so với reservation đã có. */
    RESERVATION_PAYLOAD_MISMATCH(409),
    RESERVATION_RELEASED_OR_EXPIRED(409),
    RESERVATION_ALREADY_CONFIRMED(409),
    INVALID_TICKET_STATE(409),
    TICKET_ALREADY_CHECKED_IN(409),
    /** Lock/CAS thua do request song song; client thử lại được. */
    CONCURRENT_UPDATE(409),
    /** C07: quét QR ngoài khung giờ [startTime − open-before, endTime] của sự kiện. */
    SCAN_OUTSIDE_EVENT_TIME(409),
    /** Quét mặt: chủ vé có nhiều vé hợp lệ; ErrorResponse kèm matchToken và tickets để nhân viên chọn. */
    FACE_MULTIPLE_TICKETS(409),
    /** Quét mặt quá nhiều lần trong một phút từ cùng người quét. */
    TOO_MANY_REQUESTS(429),
    INTERNAL_ERROR(500),
    EVENT_SERVICE_UNAVAILABLE(503),
    /** face-service timeout/5xx; không bao giờ đổi thành FACE_NOT_MATCHED. */
    FACE_SERVICE_UNAVAILABLE(503);

    private final int httpStatus;

    ErrorCode(int httpStatus) {
        this.httpStatus = httpStatus;
    }

    public int httpStatus() {
        return httpStatus;
    }
}
