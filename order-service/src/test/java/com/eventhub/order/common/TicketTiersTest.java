package com.eventhub.order.common;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class TicketTiersTest {

    @Test
    void usesTierFromTicketWhenPresent() {
        assertEquals("VIP", TicketTiers.resolve("vip", "Khán đài C & D"));
    }

    @Test
    void derivesTierFromNameWhenTicketSendsNone() {
        assertEquals("PREMIUM", TicketTiers.resolve(null, "PREMIUM"));
        assertEquals("VIP", TicketTiers.resolve(null, "VIP Front"));
        assertEquals("STANDARD", TicketTiers.resolve("UNKNOWN", "Khán đài C & D"));
    }
}
