package com.eventhub.ticket.exception;

import com.eventhub.ticket.common.ErrorCode;
import com.eventhub.ticket.dto.response.FaceTicketOption;

import java.util.List;

/** 409 FACE_MULTIPLE_TICKETS: chủ vé có nhiều vé hợp lệ, trả kèm matchToken và danh sách vé để chọn. */
public class FaceSelectionRequiredException extends BusinessException {
    private final String matchToken;
    private final List<FaceTicketOption> tickets;

    public FaceSelectionRequiredException(String matchToken, List<FaceTicketOption> tickets) {
        super(ErrorCode.FACE_MULTIPLE_TICKETS, "Account has several tickets for this event");
        this.matchToken = matchToken;
        this.tickets = List.copyOf(tickets);
    }

    public String getMatchToken() {
        return matchToken;
    }

    public List<FaceTicketOption> getTickets() {
        return tickets;
    }
}
