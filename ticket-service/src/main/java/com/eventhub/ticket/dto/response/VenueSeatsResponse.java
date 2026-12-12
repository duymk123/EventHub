package com.eventhub.ticket.dto.response;

import com.eventhub.ticket.common.SeatStatus;
import com.eventhub.ticket.common.SeatingMode;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

public record VenueSeatsResponse(
        UUID eventId,
        Map<UUID, TicketTypeSeatState> byTicketType,
        Instant generatedAt) {

    public record TicketTypeSeatState(
            SeatingMode seatingMode,
            int totalQuota,
            long availableCount,
            Map<String, Map<String, SeatInfo>> blocks) {
    }

    public record SeatInfo(UUID seatId, String seatLabel, SeatStatus status) {
    }
}
