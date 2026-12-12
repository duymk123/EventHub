package com.eventhub.ticket.dto.venue;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import java.util.List;

@JsonIgnoreProperties(ignoreUnknown = true)
public record VenueLayoutJson(
        int schemaVersion,
        @NotNull List<@Valid VenueElementDto> elements) {
}
