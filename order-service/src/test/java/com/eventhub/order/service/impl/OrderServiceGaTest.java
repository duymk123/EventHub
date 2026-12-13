package com.eventhub.order.service.impl;

import com.eventhub.order.client.TicketClient;
import com.eventhub.order.common.Actor;
import com.eventhub.order.common.BusinessRole;
import com.eventhub.order.common.ErrorCode;
import com.eventhub.order.dto.request.CreateOrderRequest;
import com.eventhub.order.entity.Order;
import com.eventhub.order.exception.BusinessException;
import com.eventhub.order.repository.OrderItemRepository;
import com.eventhub.order.repository.OrderRepository;
import com.eventhub.order.service.OrderExpiryService;
import com.eventhub.order.service.OrderService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.Mockito;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class OrderServiceGaTest {

    @Mock private OrderRepository orders;
    @Mock private OrderItemRepository items;
    @Mock private TicketClient ticketClient;
    @Mock private OrderExpiryService expiryService;
    @Mock private TransactionTemplate tx;

    private OrderServiceImpl service;
    private Instant now;
    private Actor customer;

    @BeforeEach
    void setUp() {
        now = Instant.parse("2026-12-11T10:00:00Z");
        Clock clock = Clock.fixed(now, ZoneOffset.UTC);
        service = new OrderServiceImpl(orders, items, ticketClient, expiryService, tx, clock, Duration.ofMinutes(10));
        customer = new Actor(UUID.randomUUID(), BusinessRole.CUSTOMER, "buyer@test.com");

        Mockito.lenient().when(tx.execute(any())).thenAnswer(inv -> {
            TransactionCallback<?> cb = inv.getArgument(0);
            return cb.doInTransaction((TransactionStatus) null);
        });
    }

    @Test
    void createsOrderWithGaHoldersHavingNullSeatIdAndMapsAssignedSlots() {
        UUID eventId = UUID.randomUUID();
        UUID gaTypeId = UUID.randomUUID();
        UUID assignedSlot1 = UUID.randomUUID();
        UUID assignedSlot2 = UUID.randomUUID();

        when(orders.findFirstByCustomerIdAndEventIdAndStatus(eq(customer.userId()), eq(eventId), any()))
                .thenReturn(Optional.empty());
        when(ticketClient.reserve(any(), eq(eventId), any(), any())).thenAnswer(inv -> {
            UUID orderId = inv.getArgument(0);
            return new TicketClient.Reservation(UUID.randomUUID(), orderId, "RESERVED", now.plusSeconds(600),
                    now.plusSeconds(3600), List.of(new TicketClient.ReservedItem(
                    gaTypeId, "GA Standing", "PREMIUM", 2, new BigDecimal("800000"), List.of(
                    new TicketClient.ReservedSeat(assignedSlot1, "GAL-001"),
                    new TicketClient.ReservedSeat(assignedSlot2, "GAR-001")))));
        });
        when(orders.saveAndFlush(any())).thenAnswer(inv -> inv.getArgument(0));

        CreateOrderRequest req = new CreateOrderRequest(eventId, List.of(
                new CreateOrderRequest.OrderItemInput(gaTypeId, 2, List.of(
                        new CreateOrderRequest.HolderInput(null, "Alice", "a@test.com", null),
                        new CreateOrderRequest.HolderInput(null, "Bob", "b@test.com", null)
                ))));

        OrderService.CreateResult result = service.create(customer, req, null);

        assertNotNull(result.order());
        assertEquals(new BigDecimal("1600000"), result.order().totalAmount());

        ArgumentCaptor<Order> orderCaptor = ArgumentCaptor.forClass(Order.class);
        verify(orders).saveAndFlush(orderCaptor.capture());
        assertEquals("PREMIUM", orderCaptor.getValue().getItems().get(0).getTicketTier());
        var holders = orderCaptor.getValue().getItems().get(0).getHolders();
        assertEquals(2, holders.size());
        assertEquals(assignedSlot1, holders.get(0).getSeatId());
        assertEquals("GAL-001", holders.get(0).getSeatLabel());
        assertEquals(assignedSlot2, holders.get(1).getSeatId());
        assertEquals("GAR-001", holders.get(1).getSeatLabel());
    }

    @Test
    void rejectsMixedNullAndNonNullSeatIdsInSameOrderItem() {
        UUID eventId = UUID.randomUUID();
        UUID typeId = UUID.randomUUID();
        CreateOrderRequest bad = new CreateOrderRequest(eventId, List.of(
                new CreateOrderRequest.OrderItemInput(typeId, 2, List.of(
                        new CreateOrderRequest.HolderInput(null, "Alice", null, null),
                        new CreateOrderRequest.HolderInput(UUID.randomUUID(), "Bob", null, null)
                ))));

        BusinessException ex = assertThrows(BusinessException.class, () -> service.create(customer, bad, null));
        assertEquals(ErrorCode.VALIDATION_ERROR, ex.getErrorCode());
    }
}
