package com.eventhub.ticket.common;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class TicketTierTest {

    @Test
    void fromNameMatchesExactTierCaseInsensitive() {
        assertEquals(TicketTier.VIP, TicketTier.fromName(" vip "));
        assertEquals(TicketTier.PREMIUM, TicketTier.fromName("Premium"));
        assertEquals(TicketTier.STANDARD, TicketTier.fromName("STANDARD"));
    }

    @Test
    void fromNameFallsBackToKeywordThenStandard() {
        assertEquals(TicketTier.VIP, TicketTier.fromName("VIP Front"));
        assertEquals(TicketTier.PREMIUM, TicketTier.fromName("Khu Premium B"));
        assertEquals(TicketTier.STANDARD, TicketTier.fromName("Khán đài C & D"));
        assertEquals(TicketTier.STANDARD, TicketTier.fromName(null));
    }
}
