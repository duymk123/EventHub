package com.eventhub.ticket.service.impl;

import com.eventhub.ticket.client.EventClient;
import com.eventhub.ticket.client.InternalEventResponse;
import com.eventhub.ticket.common.ErrorCode;
import com.eventhub.ticket.common.SeatingMode;
import com.eventhub.ticket.common.TicketTypeStatus;
import com.eventhub.ticket.dto.request.ReserveItem;
import com.eventhub.ticket.dto.request.ReserveRequest;
import com.eventhub.ticket.dto.response.ReservationResponse;
import com.eventhub.ticket.entity.Seat;
import com.eventhub.ticket.entity.TicketType;
import com.eventhub.ticket.exception.BusinessException;
import com.eventhub.ticket.repository.ReservationRepository;
import com.eventhub.ticket.repository.ReservationSeatRepository;
import com.eventhub.ticket.repository.SeatRepository;
import com.eventhub.ticket.repository.TicketRepository;
import com.eventhub.ticket.repository.TicketTypeRepository;
import com.eventhub.ticket.service.OutboxWriter;
import com.eventhub.ticket.service.QrTokenGenerator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ReservationServiceGaTest {

    @Mock private ReservationRepository reservations;
    @Mock private ReservationSeatRepository reservationSeats;
    @Mock private SeatRepository seats;
    @Mock private TicketTypeRepository types;
    @Mock private TicketRepository tickets;
    @Mock private EventClient eventClient;
    @Mock private OutboxWriter outbox;
    @Mock private QrTokenGenerator qrTokens;
    @Mock private TransactionTemplate tx;

    private ReservationServiceImpl service;
    private Instant now;
    private UUID eventId;
    private UUID orderId;
    private TicketType gaType;

    @BeforeEach
    void setUp() {
        now = Instant.parse("2026-12-11T10:00:00Z");
        Clock clock = Clock.fixed(now, ZoneOffset.UTC);
        service = new ReservationServiceImpl(reservations, reservationSeats, seats, types, tickets,
                eventClient, outbox, qrTokens, tx, clock, Duration.ofMinutes(10));
        eventId = UUID.randomUUID();
        orderId = UUID.randomUUID();

        gaType = new TicketType();
        gaType.setId(UUID.randomUUID());
        gaType.setEventId(eventId);
        gaType.setName("GA Standing");
        gaType.setPrice(new BigDecimal("800000"));
        gaType.setSeatingMode(SeatingMode.GA);
        gaType.setStatus(TicketTypeStatus.ACTIVE);

        Mockito.lenient().when(tx.execute(any())).thenAnswer(inv -> {
            TransactionCallback<?> cb = inv.getArgument(0);
            return cb.doInTransaction((TransactionStatus) null);
        });
        Mockito.lenient().when(reservations.findByOrderId(orderId)).thenReturn(Optional.empty());
        Mockito.lenient().when(eventClient.getInternal(eventId)).thenReturn(new InternalEventResponse(
                eventId, UUID.randomUUID(), "Concert", "PUBLISHED",
                now.plusSeconds(3600), now.plusSeconds(7200)));
    }

    @Test
    void reservesSharedPoolGaSlotsAtomicallyAndFailsWhenInsufficient() {
        Seat s1 = Seat.ofBlock(gaType, "blk_gal", 1, "GAL", 1, "GAL-001", now);
        s1.setId(UUID.randomUUID());
        Seat s2 = Seat.ofBlock(gaType, "blk_gar", 1, "GAR", 1, "GAR-001", now);
        s2.setId(UUID.randomUUID());

        when(types.findAllById(any())).thenReturn(List.of(gaType));
        when(seats.findAvailableForGaUpdate(eq(gaType.getId().toString()), eq(2))).thenReturn(List.of(s1, s2));
        when(seats.holdSeats(anyCollection(), any(), eq(now))).thenReturn(2);
        when(seats.getReferenceById(s1.getId())).thenReturn(s1);
        when(seats.getReferenceById(s2.getId())).thenReturn(s2);
        when(reservations.saveAndFlush(any())).thenAnswer(inv -> {
            var r = inv.getArgument(0, com.eventhub.ticket.entity.Reservation.class);
            if (r.getId() == null) r.setId(UUID.randomUUID());
            return r;
        });

        ReserveRequest req = new ReserveRequest(orderId, eventId, now.plusSeconds(600),
                List.of(new ReserveItem(gaType.getId(), List.of(), 2)));

        ReservationResponse res = service.reserve(req);
        assertEquals(1, res.items().size());
        assertEquals(2, res.items().get(0).quantity());
        assertEquals(2, res.items().get(0).seats().size());

        // Insufficient GA slots available -> SEAT_TAKEN
        when(seats.findAvailableForGaUpdate(eq(gaType.getId().toString()), eq(2))).thenReturn(List.of(s1));
        BusinessException ex = assertThrows(BusinessException.class, () -> service.reserve(req));
        assertEquals(ErrorCode.SEAT_TAKEN, ex.getErrorCode());
    }
}
