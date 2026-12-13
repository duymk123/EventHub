package com.eventhub.ticket.service.impl;

import com.eventhub.ticket.client.EventClient;
import com.eventhub.ticket.client.InternalEventResponse;
import com.eventhub.ticket.common.Actor;
import com.eventhub.ticket.common.BusinessRole;
import com.eventhub.ticket.common.ErrorCode;
import com.eventhub.ticket.common.SeatingMode;
import com.eventhub.ticket.common.TicketTier;
import com.eventhub.ticket.common.TicketTypeStatus;
import com.eventhub.ticket.dto.request.CreateTicketTypesRequest;
import com.eventhub.ticket.dto.request.TicketTypeInput;
import com.eventhub.ticket.dto.request.UpdateTicketTypeRequest;
import com.eventhub.ticket.dto.response.TicketTypeResponse;
import com.eventhub.ticket.entity.EventVenueLayout;
import com.eventhub.ticket.entity.TicketType;
import com.eventhub.ticket.exception.BusinessException;
import com.eventhub.ticket.repository.EventVenueLayoutRepository;
import com.eventhub.ticket.repository.ReservationSeatRepository;
import com.eventhub.ticket.repository.SeatRepository;
import com.eventhub.ticket.repository.TicketTypeRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.Mockito;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;
import java.util.function.Consumer;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class TicketTypeServiceImplTest {

    @Mock private TicketTypeRepository types;
    @Mock private SeatRepository seats;
    @Mock private ReservationSeatRepository reservationSeats;
    @Mock private EventVenueLayoutRepository venueLayouts;
    @Mock private EventClient eventClient;
    @Mock private TransactionTemplate tx;

    private TicketTypeServiceImpl service;
    private UUID eventId;
    private UUID organizerId;
    private Actor organizer;

    @BeforeEach
    void setUp() {
        Clock clock = Clock.fixed(Instant.parse("2026-12-11T10:00:00Z"), ZoneOffset.UTC);
        service = new TicketTypeServiceImpl(types, seats, reservationSeats, venueLayouts, eventClient, tx, clock);
        eventId = UUID.randomUUID();
        organizerId = UUID.randomUUID();
        organizer = new Actor(organizerId, BusinessRole.ORGANIZER);

        Mockito.lenient().when(tx.execute(any())).thenAnswer(inv -> {
            TransactionCallback<?> cb = inv.getArgument(0);
            return cb.doInTransaction((TransactionStatus) null);
        });
        Mockito.lenient().doAnswer(inv -> {
            Consumer<TransactionStatus> cb = inv.getArgument(0);
            cb.accept(null);
            return null;
        }).when(tx).executeWithoutResult(any());
    }

    @Test
    void createsCustomNamedAndGaTicketTypesWithoutLegacySeats() {
        when(eventClient.getInternal(eventId)).thenReturn(new InternalEventResponse(
                eventId, organizerId, "Test Event", "DRAFT", Instant.parse("2026-12-20T10:00:00Z"),
                Instant.parse("2026-12-20T12:00:00Z")));
        when(types.findByEventId(eventId)).thenReturn(List.of());
        when(types.saveAllAndFlush(anyList())).thenAnswer(inv -> {
            List<TicketType> list = inv.getArgument(0);
            for (TicketType t : list) {
                t.setId(UUID.randomUUID());
            }
            return list;
        });
        when(seats.countByTypeAndStatus(anyList())).thenReturn(List.of());

        CreateTicketTypesRequest request = new CreateTicketTypesRequest(eventId, List.of(
                new TicketTypeInput("Khán đài A", new BigDecimal("1500000"), 0, 0, "#f59e0b", SeatingMode.ASSIGNED, 1, TicketTier.VIP),
                new TicketTypeInput("GA Standing", new BigDecimal("800000"), null, null, "#10b981", SeatingMode.GA, 2, null)
        ));

        List<TicketTypeResponse> result = service.createTypes(organizer, request);

        assertEquals(2, result.size());
        assertEquals("Khán đài A", result.get(0).name());
        assertEquals(TicketTier.VIP, result.get(0).tier());
        assertEquals(TicketTier.STANDARD, result.get(1).tier());
        assertEquals("#f59e0b", result.get(0).color());
        assertEquals(SeatingMode.ASSIGNED, result.get(0).seatingMode());
        assertEquals("GA Standing", result.get(1).name());
        assertEquals(SeatingMode.GA, result.get(1).seatingMode());
        verify(seats, never()).saveAll(anyList());
    }

    @Test
    void updateTypeRejectsRowEditsWhenEventHasVenueLayout() {
        UUID typeId = UUID.randomUUID();
        TicketType existing = new TicketType();
        existing.setId(typeId);
        existing.setEventId(eventId);
        existing.setName("VIP");
        existing.setPrice(new BigDecimal("2000000"));
        existing.setColor("#f59e0b");
        existing.setSeatingMode(SeatingMode.ASSIGNED);

        when(types.findById(typeId)).thenReturn(Optional.of(existing));
        when(types.findByIdForUpdate(typeId)).thenReturn(Optional.of(existing));
        when(eventClient.getInternal(eventId)).thenReturn(new InternalEventResponse(
                eventId, organizerId, "Test Event", "DRAFT", Instant.parse("2026-12-20T10:00:00Z"),
                Instant.parse("2026-12-20T12:00:00Z")));
        when(venueLayouts.existsById(eventId)).thenReturn(true);

        UpdateTicketTypeRequest badReq = new UpdateTicketTypeRequest(
                null, null, 5, 10, null, null, null, null);
        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.updateType(organizer, typeId, badReq));
        assertEquals(ErrorCode.VALIDATION_ERROR, ex.getErrorCode());

        when(seats.countByTypeAndStatus(anyList())).thenReturn(List.of());
        UpdateTicketTypeRequest metaReq = new UpdateTicketTypeRequest(
                "VIP Front", new BigDecimal("2500000"), null, null, "#ef4444", 1, TicketTypeStatus.ACTIVE, TicketTier.PREMIUM);
        TicketTypeResponse updated = service.updateType(organizer, typeId, metaReq);
        assertEquals("VIP Front", updated.name());
        assertEquals(TicketTier.PREMIUM, updated.tier());
        assertEquals(new BigDecimal("2500000"), updated.price());
        assertEquals("#ef4444", updated.color());
    }

    @Test
    void deleteTypeBlocksWhenReferencedByLayoutOrHasHistory() {
        UUID typeId = UUID.randomUUID();
        TicketType existing = new TicketType();
        existing.setId(typeId);
        existing.setEventId(eventId);
        existing.setName("Zone A");

        when(types.findById(typeId)).thenReturn(Optional.of(existing));
        when(eventClient.getInternal(eventId)).thenReturn(new InternalEventResponse(
                eventId, organizerId, "Test Event", "DRAFT", Instant.parse("2026-12-20T10:00:00Z"),
                Instant.parse("2026-12-20T12:00:00Z")));

        when(reservationSeats.existsHistoryForTicketType(typeId)).thenReturn(true);
        BusinessException ex1 = assertThrows(BusinessException.class, () -> service.deleteType(organizer, typeId));
        assertEquals(ErrorCode.TICKET_TYPE_IN_USE, ex1.getErrorCode());

        when(reservationSeats.existsHistoryForTicketType(typeId)).thenReturn(false);
        EventVenueLayout layout = new EventVenueLayout();
        layout.setEventId(eventId);
        layout.setLayoutJson("{\"schemaVersion\":1,\"elements\":[{\"id\":\"b1\",\"type\":\"grid\",\"ticketTypeId\":\"" + typeId + "\"}]}");
        when(venueLayouts.findById(eventId)).thenReturn(Optional.of(layout));
        BusinessException ex2 = assertThrows(BusinessException.class, () -> service.deleteType(organizer, typeId));
        assertEquals(ErrorCode.TICKET_TYPE_IN_USE, ex2.getErrorCode());

        when(venueLayouts.findById(eventId)).thenReturn(Optional.empty());
        service.deleteType(organizer, typeId);
        verify(seats).deleteRowsAfter(typeId, 0);
        verify(types).delete(existing);
    }
}
