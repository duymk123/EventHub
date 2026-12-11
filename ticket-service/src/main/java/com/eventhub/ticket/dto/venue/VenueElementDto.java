package com.eventhub.ticket.dto.venue;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Phần tử trên Canvas Venue (6 loại: stage, decor, grid, curved_grid, table, standing).
 */
@JsonIgnoreProperties(ignoreUnknown = true)
@JsonInclude(JsonInclude.Include.NON_NULL)
public record VenueElementDto(
        String id,
        String type,
        double x,
        double y,
        Double rotation,
        String label,
        Integer width,
        Integer height,
        String shape,
        String decorKind,
        UUID ticketTypeId,
        String codePrefix,
        Integer rows,
        Integer seatsPerRow,
        List<Integer> aisleAfter,
        Boolean stagger,
        Integer innerRadius,
        Integer arcAngle,
        Integer rowSpacing,
        Integer seats,
        Integer radius,
        Integer capacity,
        List<Map<String, Double>> points) {

    public boolean isSellable() {
        return "grid".equals(type) || "curved_grid".equals(type) || "table".equals(type) || "standing".equals(type);
    }

    public boolean isNonSellable() {
        return "stage".equals(type) || "decor".equals(type);
    }
}
