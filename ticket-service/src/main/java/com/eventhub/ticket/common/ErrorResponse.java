package com.eventhub.ticket.common;

import com.eventhub.ticket.dto.response.FaceTicketOption;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Định dạng lỗi thống nhất của EventHub: code, message, timestamp, path. takenSeatIds chỉ có khi code = SEAT_TAKEN
 * (C12) để frontend tô xám đúng các ghế bị lấy; matchToken và tickets chỉ có khi code = FACE_MULTIPLE_TICKETS để
 * nhân viên cổng chọn vé.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ErrorResponse(String code, String message, Instant timestamp, String path, List<UUID> takenSeatIds,
                            String matchToken, List<FaceTicketOption> tickets) {
    public ErrorResponse(String code, String message, Instant timestamp, String path) {
        this(code, message, timestamp, path, null, null, null);
    }

    public ErrorResponse(String code, String message, Instant timestamp, String path, List<UUID> takenSeatIds) {
        this(code, message, timestamp, path, takenSeatIds, null, null);
    }
}
