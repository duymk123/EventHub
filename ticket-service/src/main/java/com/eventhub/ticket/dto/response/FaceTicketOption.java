package com.eventhub.ticket.dto.response;

import java.util.UUID;

/**
 * Một vé hợp lệ của người vừa được nhận ra, để nhân viên cổng chọn đúng vé của người đang đứng trước camera.
 * Tên loại vé là chuỗi tự do vì organizer tự đặt tên khu vé trên venue layout.
 */
public record FaceTicketOption(UUID ticketId, String ticketTypeName, String seatLabel, String holderName) {
}
