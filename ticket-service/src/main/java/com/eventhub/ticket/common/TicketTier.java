package com.eventhub.ticket.common;

import java.util.Locale;

/**
 * Hạng vé dùng để lọc và gom báo cáo, tách khỏi tên khu tự do (ticket_types.name, ví dụ "Khán đài C và D").
 */
public enum TicketTier {
    VIP,
    PREMIUM,
    STANDARD;

    /**
     * Suy ra hạng từ tên khu khi client không gửi tier: tên đúng là một hạng thì lấy hạng đó, tên có "VIP" hoặc
     * "PREMIUM" thì theo chữ đó, còn lại STANDARD. Cùng quy tắc với migration V4 điền dữ liệu cũ.
     */
    public static TicketTier fromName(String name) {
        if (name == null) {
            return STANDARD;
        }
        String upper = name.trim().toUpperCase(Locale.ROOT);
        for (TicketTier tier : values()) {
            if (tier.name().equals(upper)) {
                return tier;
            }
        }
        if (upper.contains("VIP")) {
            return VIP;
        }
        if (upper.contains("PREMIUM")) {
            return PREMIUM;
        }
        return STANDARD;
    }
}
