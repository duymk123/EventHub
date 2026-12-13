package com.eventhub.analytics.dto.response;

import java.math.BigDecimal;

/**
 * Phân bổ theo hạng vé trên mọi sự kiện; ticket_type_id khác nhau giữa các sự kiện và tên khu đặt tự do nên gom
 * theo ticket_tier.
 *
 * @param ticketTier VIP, PREMIUM hoặc STANDARD.
 * @param ticketsSold Vé hợp lệ trong kỳ = bán - hoàn.
 * @param netRevenue Doanh thu gộp - tiền hoàn trong kỳ.
 */
public record TicketTypeTotals(String ticketTier, long ticketsSold, BigDecimal netRevenue) {}
