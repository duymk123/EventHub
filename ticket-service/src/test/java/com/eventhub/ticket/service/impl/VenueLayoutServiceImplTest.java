package com.eventhub.ticket.service.impl;

import com.eventhub.ticket.client.EventClient;
import com.eventhub.ticket.client.InternalEventResponse;
import com.eventhub.ticket.common.Actor;
import com.eventhub.ticket.common.BusinessRole;
import com.eventhub.ticket.common.ErrorCode;
import com.eventhub.ticket.common.SeatingMode;
import com.eventhub.ticket.common.VenuePresetType;
import com.eventhub.ticket.dto.request.SaveVenueLayoutRequest;
import com.eventhub.ticket.dto.response.VenueLayoutResponse;
import com.eventhub.ticket.dto.venue.VenueElementDto;
import com.eventhub.ticket.dto.venue.VenueLayoutJson;
import com.eventhub.ticket.entity.EventVenueLayout;
import com.eventhub.ticket.entity.Seat;
import com.eventhub.ticket.entity.TicketType;
import com.eventhub.ticket.exception.BusinessException;
import com.eventhub.ticket.repository.EventVenueLayoutRepository;
import com.eventhub.ticket.repository.ReservationSeatRepository;
import com.eventhub.ticket.repository.SeatRepository;
import com.eventhub.ticket.repository.TicketTypeRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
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
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class VenueLayoutServiceImplTest {

    @Mock private EventVenueLayoutRepository venueLayouts;
    @Mock private TicketTypeRepository ticketTypes;
    @Mock private SeatRepository seats;
    @Mock private ReservationSeatRepository reservationSeats;
    @Mock private EventClient eventClient;
    @Mock private TransactionTemplate tx;

    private VenueLayoutServiceImpl service;
    private ObjectMapper mapper;
    private UUID eventId;
    private UUID organizerId;
    private Actor organizer;
    private TicketType vipType;
    private TicketType gaType;

    @BeforeEach
    void setUp() {
        mapper = new ObjectMapper();
        Clock clock = Clock.fixed(Instant.parse("2026-12-11T10:00:00Z"), ZoneOffset.UTC);
        service = new VenueLayoutServiceImpl(venueLayouts, ticketTypes, seats, reservationSeats, eventClient, mapper, tx, clock);
        eventId = UUID.randomUUID();
        organizerId = UUID.randomUUID();
        organizer = new Actor(organizerId, BusinessRole.ORGANIZER);

        vipType = new TicketType();
        vipType.setId(UUID.randomUUID());
        vipType.setEventId(eventId);
        vipType.setName("VIP");
        vipType.setPrice(new BigDecimal("2000000"));
        vipType.setSeatingMode(SeatingMode.ASSIGNED);

        gaType = new TicketType();
        gaType.setId(UUID.randomUUID());
        gaType.setEventId(eventId);
        gaType.setName("GA Standing");
        gaType.setPrice(new BigDecimal("800000"));
        gaType.setSeatingMode(SeatingMode.GA);

        Mockito.lenient().when(tx.execute(any())).thenAnswer(inv -> {
            TransactionCallback<?> cb = inv.getArgument(0);
            return cb.doInTransaction((TransactionStatus) null);
        });
        Mockito.lenient().when(eventClient.getInternal(eventId)).thenReturn(new InternalEventResponse(
                eventId, organizerId, "Concert", "DRAFT", Instant.parse("2026-12-20T10:00:00Z"),
                Instant.parse("2026-12-20T12:00:00Z")));
    }

    @Test
    void savesLayoutWithGridTableAndSharedPoolStandingBlocks() {
        when(ticketTypes.findByEventId(eventId)).thenReturn(List.of(vipType, gaType));
        when(venueLayouts.findById(eventId)).thenReturn(Optional.empty());
        when(reservationSeats.findLockedBlockIdsByEventId(eventId)).thenReturn(List.of());
        when(venueLayouts.saveAndFlush(any())).thenAnswer(inv -> inv.getArgument(0));
        when(seats.countByTypeAndStatus(anyList())).thenReturn(List.of());

        VenueElementDto grid = new VenueElementDto("blk_vip", "grid", 100, 100, 0.0, "VIP",
                null, null, null, null, vipType.getId(), "VIP", 2, 3, null, null, null, null, null, null, null, null, null);
        VenueElementDto table = new VenueElementDto("blk_t1", "table", 300, 200, 0.0, "Bàn 1",
                null, null, "round", null, vipType.getId(), "T01", null, null, null, null, null, null, null, 4, 30, null, null);
        VenueElementDto gaLeft = new VenueElementDto("blk_gal", "standing", 50, 350, 0.0, "GA Trái",
                200, 120, null, null, gaType.getId(), "GAL", null, null, null, null, null, null, null, null, null, 5, null);
        VenueElementDto gaRight = new VenueElementDto("blk_gar", "standing", 550, 350, 0.0, "GA Phải",
                200, 120, null, null, gaType.getId(), "GAR", null, null, null, null, null, null, null, null, null, 5, null);

        SaveVenueLayoutRequest req = new SaveVenueLayoutRequest(
                VenuePresetType.CONCERT_STAGE, 1000, 640,
                new VenueLayoutJson(1, List.of(grid, table, gaLeft, gaRight)), null);

        VenueLayoutResponse res = service.saveLayout(organizer, eventId, req);

        assertEquals(VenuePresetType.CONCERT_STAGE, res.presetType());
        assertEquals(10, vipType.getTotalQuota()); // 2*3 + 4
        assertEquals(10, gaType.getTotalQuota());  // 5 + 5 shared pool

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<Seat>> seatCaptor = ArgumentCaptor.forClass(List.class);
        verify(seats, Mockito.atLeastOnce()).saveAll(seatCaptor.capture());
        List<Seat> savedSeats = seatCaptor.getAllValues().stream().flatMap(List::stream).toList();
        assertEquals(20, savedSeats.size());
        assertTrue(savedSeats.stream().anyMatch(s -> "VIP-A01".equals(s.getLabel())));
        assertTrue(savedSeats.stream().anyMatch(s -> "T01-04".equals(s.getLabel())));
        assertTrue(savedSeats.stream().anyMatch(s -> "GAL-001".equals(s.getLabel())));
        assertTrue(savedSeats.stream().anyMatch(s -> "GAR-005".equals(s.getLabel())));
    }

    @Test
    void rejectsSeatingModeMismatchAndDuplicatePrefix() {
        when(ticketTypes.findByEventId(eventId)).thenReturn(List.of(vipType, gaType));
        when(venueLayouts.findById(eventId)).thenReturn(Optional.empty());
        when(reservationSeats.findLockedBlockIdsByEventId(eventId)).thenReturn(List.of());

        // Standing attached to ASSIGNED vipType
        VenueElementDto badStanding = new VenueElementDto("blk_1", "standing", 0, 0, 0.0, "Bad",
                100, 100, null, null, vipType.getId(), "GA1", null, null, null, null, null, null, null, null, null, 10, null);
        BusinessException ex1 = assertThrows(BusinessException.class, () -> service.saveLayout(organizer, eventId,
                new SaveVenueLayoutRequest(VenuePresetType.BLANK, 1000, 640, new VenueLayoutJson(1, List.of(badStanding)), null)));
        assertEquals(ErrorCode.GA_BLOCK_SEATING_MODE_MISMATCH, ex1.getErrorCode());

        // Duplicate codePrefix
        VenueElementDto g1 = new VenueElementDto("blk_1", "grid", 0, 0, 0.0, "G1",
                null, null, null, null, vipType.getId(), "VIP", 2, 2, null, null, null, null, null, null, null, null, null);
        VenueElementDto g2 = new VenueElementDto("blk_2", "grid", 100, 0, 0.0, "G2",
                null, null, null, null, vipType.getId(), "VIP", 2, 2, null, null, null, null, null, null, null, null, null);
        BusinessException ex2 = assertThrows(BusinessException.class, () -> service.saveLayout(organizer, eventId,
                new SaveVenueLayoutRequest(VenuePresetType.BLANK, 1000, 640, new VenueLayoutJson(1, List.of(g1, g2)), null)));
        assertEquals(ErrorCode.DUPLICATE_BLOCK_PREFIX, ex2.getErrorCode());
    }

    @Test
    void rejectsStaleExpectedVersionAndLockedLegacyEvent() {
        when(ticketTypes.findByEventId(eventId)).thenReturn(List.of(vipType));

        // Review Focus #4: Stale optimistic lock version
        EventVenueLayout existing = new EventVenueLayout();
        existing.setEventId(eventId);
        existing.setVersion(3);
        existing.setLayoutJson("{\"schemaVersion\":1,\"elements\":[]}");
        when(venueLayouts.findById(eventId)).thenReturn(Optional.of(existing));

        SaveVenueLayoutRequest staleReq = new SaveVenueLayoutRequest(
                VenuePresetType.BLANK, 1000, 640, new VenueLayoutJson(1, List.of()), 2);
        BusinessException ex1 = assertThrows(BusinessException.class, () -> service.saveLayout(organizer, eventId, staleReq));
        assertEquals(ErrorCode.VENUE_LAYOUT_VERSION_CONFLICT, ex1.getErrorCode());

        // Review Focus #2: Legacy event with reservation history on LEGACY seats
        when(venueLayouts.findById(eventId)).thenReturn(Optional.empty());
        when(reservationSeats.findLockedBlockIdsByEventId(eventId)).thenReturn(List.of("LEGACY"));
        SaveVenueLayoutRequest freshReq = new SaveVenueLayoutRequest(
                VenuePresetType.CONCERT_STAGE, 1000, 640, new VenueLayoutJson(1, List.of()), null);
        BusinessException ex2 = assertThrows(BusinessException.class, () -> service.saveLayout(organizer, eventId, freshReq));
        assertEquals(ErrorCode.SEAT_LAYOUT_LOCKED, ex2.getErrorCode());
    }

    @Test
    void enforcesLockedBlockRules() throws Exception {
        when(ticketTypes.findByEventId(eventId)).thenReturn(List.of(vipType));
        VenueElementDto oldGrid = new VenueElementDto("blk_1", "grid", 100, 100, 0.0, "VIP",
                null, null, null, null, vipType.getId(), "VIP", 3, 4, null, null, null, null, null, null, null, null, null);
        EventVenueLayout existing = new EventVenueLayout();
        existing.setEventId(eventId);
        existing.setVersion(1);
        existing.setLayoutJson(mapper.writeValueAsString(new VenueLayoutJson(1, List.of(oldGrid))));
        when(venueLayouts.findById(eventId)).thenReturn(Optional.of(existing));
        when(reservationSeats.findLockedBlockIdsByEventId(eventId)).thenReturn(List.of("blk_1"));

        // Decreasing rows on locked block -> SEAT_LAYOUT_LOCKED
        VenueElementDto shrunkGrid = new VenueElementDto("blk_1", "grid", 120, 140, 15.0, "VIP",
                null, null, null, null, vipType.getId(), "VIP", 2, 4, null, null, null, null, null, null, null, null, null);
        BusinessException ex = assertThrows(BusinessException.class, () -> service.saveLayout(organizer, eventId,
                new SaveVenueLayoutRequest(VenuePresetType.CONCERT_STAGE, 1000, 640,
                        new VenueLayoutJson(1, List.of(shrunkGrid)), 1)));
        assertEquals(ErrorCode.SEAT_LAYOUT_LOCKED, ex.getErrorCode());

        // Deleting locked block -> SEAT_LAYOUT_LOCKED
        BusinessException exDel = assertThrows(BusinessException.class, () -> service.saveLayout(organizer, eventId,
                new SaveVenueLayoutRequest(VenuePresetType.CONCERT_STAGE, 1000, 640,
                        new VenueLayoutJson(1, List.of()), 1)));
        assertEquals(ErrorCode.SEAT_LAYOUT_LOCKED, exDel.getErrorCode());
    }
}
