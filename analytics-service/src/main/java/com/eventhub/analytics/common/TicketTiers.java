package com.eventhub.analytics.common;

import java.util.Locale;
import java.util.Set;

/**
 * Hạng vé (VIP, PREMIUM, STANDARD) trong order.paid/order.refunded, tách khỏi tên khu tự do. Message cũ không có
 * tier thì suy ra từ tên theo cùng quy tắc với TicketTier.fromName của ticket-service và migration V4.
 */
public final class TicketTiers {
    public static final String STANDARD = "STANDARD";
    private static final Set<String> KNOWN = Set.of("VIP", "PREMIUM", STANDARD);

    private TicketTiers() {
    }

    public static String resolve(String tier, String name) {
        if (tier != null && KNOWN.contains(tier.trim().toUpperCase(Locale.ROOT))) {
            return tier.trim().toUpperCase(Locale.ROOT);
        }
        if (name == null) {
            return STANDARD;
        }
        String upper = name.trim().toUpperCase(Locale.ROOT);
        if (KNOWN.contains(upper)) {
            return upper;
        }
        if (upper.contains("VIP")) {
            return "VIP";
        }
        if (upper.contains("PREMIUM")) {
            return "PREMIUM";
        }
        return STANDARD;
    }
}
