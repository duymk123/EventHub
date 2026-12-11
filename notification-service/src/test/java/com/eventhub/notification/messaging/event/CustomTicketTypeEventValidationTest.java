package com.eventhub.notification.messaging.event;

import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertTrue;

class CustomTicketTypeEventValidationTest {

    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    @Test
    void acceptsCustomTicketTypeNamesAndWidenedSeatLabels() {
        Instant now = Instant.parse("2026-12-11T10:00:00Z");
        OrderRefundedEvent refunded = new OrderRefundedEvent(
                UUID.randomUUID(), "order.refunded", now, UUID.randomUUID(), UUID.randomUUID(),
                UUID.randomUUID(), UUID.randomUUID(), "buyer@test.com", new BigDecimal("800000"), now,
                List.of(new OrderRefundedEvent.Item(UUID.randomUUID(), "Khán đài A (VIP)", 1)));

        TicketIssuedEvent issued = new TicketIssuedEvent(
                UUID.randomUUID(), "ticket.issued", now, UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
                "Concert", now.plusSeconds(3600), "Stadium", "buyer@test.com",
                List.of(new TicketIssuedEvent.Ticket(
                        UUID.randomUUID(), UUID.randomUUID(), "Khán đài A (VIP)", "Alice", "a@test.com",
                        "qr-token-123", UUID.randomUUID(), "KHA1-AA12")));

        assertTrue(validator.validate(refunded).isEmpty());
        assertTrue(validator.validate(issued).isEmpty());
    }
}
