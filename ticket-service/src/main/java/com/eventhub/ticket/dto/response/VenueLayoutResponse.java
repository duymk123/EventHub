package com.eventhub.ticket.dto.response;

import com.eventhub.ticket.common.VenuePresetType;
import com.eventhub.ticket.dto.venue.VenueLayoutJson;

import java.util.List;
import java.util.Set;
import java.util.UUID;

public record VenueLayoutResponse(
        UUID eventId,
        VenuePresetType presetType,
        int canvasWidth,
        int canvasHeight,
        VenueLayoutJson layout,
        int version,
        List<TicketTypeResponse> ticketTypes,
        Set<String> lockedBlockIds) {
}
