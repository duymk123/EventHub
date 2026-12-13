package com.eventhub.ticket.dto.request;

import com.eventhub.ticket.common.SeatLabels;
import com.eventhub.ticket.common.TicketTier;
import com.eventhub.ticket.common.TicketTypeStatus;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

/**
 * Cập nhật từng phần: trường null giữ nguyên. Khi sự kiện đã có Venue Layout, chỉ cho cập nhật metadata
 * (name, tier, price, color, sortOrder, status), không sửa rowCount/seatsPerRow qua endpoint này.
 */
public record UpdateTicketTypeRequest(
        @Size(max = 100) String name,
        @DecimalMin("0") @Digits(integer = 12, fraction = 2) BigDecimal price,
        @Min(0) @Max(SeatLabels.MAX_ROWS) Integer rowCount,
        @Min(0) @Max(SeatLabels.MAX_SEATS_PER_ROW) Integer seatsPerRow,
        @Size(max = 16) String color,
        Integer sortOrder,
        TicketTypeStatus status,
        TicketTier tier) {
}
