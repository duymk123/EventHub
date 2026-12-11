package com.eventhub.ticket.dto.request;

import com.eventhub.ticket.common.VenuePresetType;
import com.eventhub.ticket.dto.venue.VenueLayoutJson;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

public record SaveVenueLayoutRequest(
        @NotNull VenuePresetType presetType,
        @Min(400) @Max(4000) int canvasWidth,
        @Min(300) @Max(3000) int canvasHeight,
        @NotNull @Valid VenueLayoutJson layout,
        Integer expectedVersion) {
}
