package com.eventhub.ticket.common;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class SeatLabelsTest {

    @Test
    void formatsBlockPrefixedSeatLabels() {
        assertEquals("KHA-A01", SeatLabels.gridLabel("KHA", "A", 1));
        assertEquals("KHA-AA12", SeatLabels.gridLabel("KHA", "AA", 12));
        assertEquals("T05-08", SeatLabels.tableLabel("T05", 8));
        assertEquals("T05-12", SeatLabels.tableLabel("T05", 12));
        assertEquals("GA1-001", SeatLabels.gaLabel("GA1", 1));
        assertEquals("GA1-012", SeatLabels.gaLabel("GA1", 12));
        assertEquals("GA1-1000", SeatLabels.gaLabel("GA1", 1000));
    }

    @Test
    void preservesLegacySeatLabelFormat() {
        assertEquals("A-01", SeatLabels.seatLabel("A", 1));
        assertEquals("AA-15", SeatLabels.seatLabel("AA", 15));
    }
}
