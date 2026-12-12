package com.eventhub.ticket.service;

import com.eventhub.ticket.common.Actor;
import com.eventhub.ticket.dto.request.SaveVenueLayoutRequest;
import com.eventhub.ticket.dto.response.VenueLayoutResponse;
import com.eventhub.ticket.dto.response.VenueSeatsResponse;

import java.util.UUID;

public interface VenueLayoutService {

    VenueLayoutResponse getLayout(UUID eventId, Actor viewer);

    VenueLayoutResponse saveLayout(Actor organizer, UUID eventId, SaveVenueLayoutRequest request);

    VenueSeatsResponse getVenueSeats(UUID eventId, Actor viewer);
}
