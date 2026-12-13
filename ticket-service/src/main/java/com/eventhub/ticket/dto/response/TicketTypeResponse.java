package com.eventhub.ticket.dto.response;

import com.eventhub.ticket.common.SeatStatus;
import com.eventhub.ticket.common.SeatingMode;
import com.eventhub.ticket.common.TicketTier;
import com.eventhub.ticket.common.TicketTypeStatus;
import com.eventhub.ticket.entity.TicketType;

import java.math.BigDecimal;
import java.util.Map;
import java.util.UUID;

/** Một zone (C12 / Venue Layout): metadata hạng vé và số ghế theo trạng thái, đếm từ bảng seats. */
public record TicketTypeResponse(UUID id, UUID eventId, String name, TicketTier tier, BigDecimal price, int rowCount,
                                 int seatsPerRow, int totalQuota, long availableSeats, long heldSeats,
                                 long soldSeats, TicketTypeStatus status, String color,
                                 SeatingMode seatingMode, int sortOrder) {

    public static TicketTypeResponse from(TicketType type, Map<SeatStatus, Long> counts) {
        long held = counts.getOrDefault(SeatStatus.HELD, 0L);
        long sold = counts.getOrDefault(SeatStatus.SOLD, 0L);
        long available = counts.getOrDefault(SeatStatus.AVAILABLE, 0L);
        return new TicketTypeResponse(type.getId(), type.getEventId(), type.getName(), type.getTier(), type.getPrice(),
                type.getRowCount(), type.getSeatsPerRow(), type.getTotalQuota(), available, held, sold,
                type.getStatus(), type.getColor(), type.getSeatingMode(), type.getSortOrder());
    }
}
