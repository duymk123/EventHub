package com.eventhub.ticket.dto.request;

import com.eventhub.ticket.common.SeatLabels;
import com.eventhub.ticket.common.SeatingMode;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

/**
 * Một hạng vé = một zone (C12 / Venue Layout). Organizer đặt tên tự do; rowCount/seatsPerRow có thể null/0 khi cấu
 * hình qua Venue Editor.
 */
public record TicketTypeInput(
        @NotBlank @Size(max = 100) String name,
        @NotNull @DecimalMin("0") @Digits(integer = 12, fraction = 2) BigDecimal price,
        @Min(0) @Max(SeatLabels.MAX_ROWS) Integer rowCount,
        @Min(0) @Max(SeatLabels.MAX_SEATS_PER_ROW) Integer seatsPerRow,
        @Size(max = 16) String color,
        SeatingMode seatingMode,
        Integer sortOrder) {
}
