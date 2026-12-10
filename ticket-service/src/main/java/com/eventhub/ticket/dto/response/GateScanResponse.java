package com.eventhub.ticket.dto.response;

import com.eventhub.ticket.common.ScanMethod;
import com.eventhub.ticket.common.ScanType;
import com.eventhub.ticket.common.TicketStatus;

import java.time.Instant;
import java.util.UUID;

/** seatLabel và holderName để nhân viên cổng đối chiếu bằng mắt, nhất là khi quét mặt. */
public record GateScanResponse(UUID ticketId, TicketStatus status, ScanType scanType, Instant scannedAt,
                               ScanMethod scanMethod, String seatLabel, String holderName) {
}
