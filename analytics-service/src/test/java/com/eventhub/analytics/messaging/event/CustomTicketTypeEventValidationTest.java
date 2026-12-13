package com.eventhub.analytics.messaging.event;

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
    void acceptsCustomTicketTypeNamesInPaidAndRefundedEvents() {
        Instant now = Instant.parse("2026-12-11T10:00:00Z");
        OrderPaidEvent paid = new OrderPaidEvent(
                UUID.randomUUID(), "order.paid", now, UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
                "VND", new BigDecimal("1500000"), now,
                List.of(new OrderPaidEvent.Item(UUID.randomUUID(), "Khán đài A", "VIP", 1,
                        new BigDecimal("1500000"), new BigDecimal("1500000"))));

        OrderRefundedEvent refunded = new OrderRefundedEvent(
                UUID.randomUUID(), "order.refunded", now, UUID.randomUUID(), UUID.randomUUID(),
                UUID.randomUUID(), UUID.randomUUID(), "VND", new BigDecimal("800000"), now,
                List.of(new OrderRefundedEvent.Item(UUID.randomUUID(), "GA Standing", null, 1, new BigDecimal("800000"))));

        assertTrue(validator.validate(paid).isEmpty());
        assertTrue(validator.validate(refunded).isEmpty());
    }
}
