package com.eventhub.ticket.controller;

import com.eventhub.ticket.common.Actor;
import com.eventhub.ticket.dto.request.SaveVenueLayoutRequest;
import com.eventhub.ticket.dto.response.VenueLayoutResponse;
import com.eventhub.ticket.dto.response.VenueSeatsResponse;
import com.eventhub.ticket.service.VenueLayoutService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/events/{eventId}")
public class VenueLayoutController {
    private final VenueLayoutService venueLayoutService;

    public VenueLayoutController(VenueLayoutService venueLayoutService) {
        this.venueLayoutService = venueLayoutService;
    }

    @GetMapping("/venue-layout")
    public VenueLayoutResponse getLayout(@AuthenticationPrincipal Actor actor, @PathVariable UUID eventId) {
        return venueLayoutService.getLayout(eventId, actor);
    }

    @PutMapping("/venue-layout")
    public VenueLayoutResponse saveLayout(@AuthenticationPrincipal Actor actor, @PathVariable UUID eventId,
                                          @Valid @RequestBody SaveVenueLayoutRequest request) {
        return venueLayoutService.saveLayout(actor, eventId, request);
    }

    @GetMapping("/venue-seats")
    public VenueSeatsResponse getVenueSeats(@AuthenticationPrincipal Actor actor, @PathVariable UUID eventId) {
        return venueLayoutService.getVenueSeats(eventId, actor);
    }
}
