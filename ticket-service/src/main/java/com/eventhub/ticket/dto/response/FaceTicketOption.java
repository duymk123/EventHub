package com.eventhub.ticket.dto.response;

import com.eventhub.ticket.common.TicketTypeName;

import java.util.UUID;

/** Một vé hợp lệ của người vừa được nhận ra, để nhân viên cổng chọn đúng vé của người đang đứng trước camera. */
public record FaceTicketOption(UUID ticketId, TicketTypeName ticketTypeName, String seatLabel, String holderName) {
}
