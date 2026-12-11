package com.eventhub.ticket.dto.request;

import com.eventhub.ticket.common.SeatLabels;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

/**
 * C12 / Venue Layout:
 * - ASSIGNED: gửi danh sách seatIds khách chọn.
 * - GA: gửi gaQuantity > 0 (seatIds rỗng hoặc null), ticket-service tự cấp slot trống bằng FOR UPDATE SKIP LOCKED.
 */
public record ReserveItem(
        @NotNull UUID ticketTypeId,
        @Size(max = SeatLabels.MAX_SEATS_PER_ORDER) List<@NotNull UUID> seatIds,
        @Min(0) @Max(SeatLabels.MAX_SEATS_PER_ORDER) Integer gaQuantity) {
}
