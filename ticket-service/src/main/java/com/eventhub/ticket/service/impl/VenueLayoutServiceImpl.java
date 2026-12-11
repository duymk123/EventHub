package com.eventhub.ticket.service.impl;

import com.eventhub.ticket.client.EventClient;
import com.eventhub.ticket.client.InternalEventResponse;
import com.eventhub.ticket.common.Actor;
import com.eventhub.ticket.common.BusinessRole;
import com.eventhub.ticket.common.ErrorCode;
import com.eventhub.ticket.common.SeatLabels;
import com.eventhub.ticket.common.SeatStatus;
import com.eventhub.ticket.common.SeatingMode;
import com.eventhub.ticket.dto.request.SaveVenueLayoutRequest;
import com.eventhub.ticket.dto.response.TicketTypeResponse;
import com.eventhub.ticket.dto.response.VenueLayoutResponse;
import com.eventhub.ticket.dto.response.VenueSeatsResponse;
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
import com.eventhub.ticket.service.VenueLayoutService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class VenueLayoutServiceImpl implements VenueLayoutService {
    private static final int MAX_TOTAL_SEATS_PER_EVENT = 10_000;

    private final EventVenueLayoutRepository venueLayouts;
    private final TicketTypeRepository ticketTypes;
    private final SeatRepository seats;
    private final ReservationSeatRepository reservationSeats;
    private final EventClient eventClient;
    private final ObjectMapper mapper;
    private final TransactionTemplate tx;
    private final Clock clock;

    public VenueLayoutServiceImpl(EventVenueLayoutRepository venueLayouts, TicketTypeRepository ticketTypes,
                                  SeatRepository seats, ReservationSeatRepository reservationSeats,
                                  EventClient eventClient, ObjectMapper mapper, TransactionTemplate tx, Clock clock) {
        this.venueLayouts = venueLayouts;
        this.ticketTypes = ticketTypes;
        this.seats = seats;
        this.reservationSeats = reservationSeats;
        this.eventClient = eventClient;
        this.mapper = mapper;
        this.tx = tx;
        this.clock = clock;
    }

    @Override
    public VenueLayoutResponse getLayout(UUID eventId, Actor viewer) {
        InternalEventResponse event = eventClient.getInternal(eventId);
        boolean manager = canManage(viewer, event);
        if (!manager && !event.isPubliclyVisible()) {
            throw new BusinessException(ErrorCode.EVENT_NOT_FOUND, "Event not found");
        }
        EventVenueLayout layout = venueLayouts.findById(eventId)
                .orElseThrow(() -> new BusinessException(ErrorCode.VENUE_LAYOUT_NOT_FOUND, "Venue layout not found"));
        VenueLayoutJson parsed = readJson(layout.getLayoutJson());
        List<TicketTypeResponse> types = buildTicketTypeResponses(ticketTypes.findByEventId(eventId));
        Set<String> locked = manager
                ? new LinkedHashSet<>(reservationSeats.findLockedBlockIdsByEventId(eventId))
                : Set.of();
        return new VenueLayoutResponse(eventId, layout.getPresetType(), layout.getCanvasWidth(),
                layout.getCanvasHeight(), parsed, layout.getVersion(), types, locked);
    }

    @Override
    public VenueLayoutResponse saveLayout(Actor organizer, UUID eventId, SaveVenueLayoutRequest request) {
        InternalEventResponse event = eventClient.getInternal(eventId);
        if (!event.organizerId().equals(organizer.userId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN_NOT_OWNER, "Event belongs to another organizer");
        }
        if (request.layout().schemaVersion() != 1) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Unsupported layout schemaVersion");
        }

        return tx.execute(status -> {
            List<TicketType> eventTypes = ticketTypes.findByEventId(eventId);
            Map<UUID, TicketType> typeMap = eventTypes.stream()
                    .collect(Collectors.toMap(TicketType::getId, Function.identity()));

            Optional<EventVenueLayout> existingOpt = venueLayouts.findById(eventId);
            if (existingOpt.isPresent() && request.expectedVersion() != null
                    && existingOpt.get().getVersion() != request.expectedVersion()) {
                throw new BusinessException(ErrorCode.VENUE_LAYOUT_VERSION_CONFLICT,
                        "Venue layout was modified by another request");
            }

            Set<String> lockedBlocks = new LinkedHashSet<>(reservationSeats.findLockedBlockIdsByEventId(eventId));
            if (existingOpt.isEmpty() && lockedBlocks.contains("LEGACY")) {
                throw new BusinessException(ErrorCode.SEAT_LAYOUT_LOCKED,
                        "Legacy event already has reservations and cannot be replaced by a new venue layout");
            }

            List<VenueElementDto> newElements = request.layout().elements();
            validateElements(newElements, typeMap);

            Map<String, VenueElementDto> oldBlocks = existingOpt.isPresent()
                    ? sellableMap(readJson(existingOpt.get().getLayoutJson()).elements())
                    : Map.of();
            Map<String, VenueElementDto> newBlocks = sellableMap(newElements);

            enforceLockedBlockRules(lockedBlocks, oldBlocks, newBlocks);

            Instant now = clock.instant();
            // Clear LEGACY seats when upgrading an unlocked legacy event
            if (existingOpt.isEmpty()) {
                seats.deleteByEventIdAndBlockId(eventId, "LEGACY");
            }

            // Remove seats of deleted unlocked blocks
            for (Map.Entry<String, VenueElementDto> oldEntry : oldBlocks.entrySet()) {
                String blockId = oldEntry.getKey();
                if (!newBlocks.containsKey(blockId)) {
                    seats.deleteByTicketTypeIdAndBlockId(oldEntry.getValue().ticketTypeId(), blockId);
                }
            }

            // Sync seats for each sellable block
            Map<UUID, Integer> quotaByType = new HashMap<>();
            for (TicketType t : eventTypes) {
                quotaByType.put(t.getId(), 0);
            }

            for (VenueElementDto block : newBlocks.values()) {
                TicketType type = typeMap.get(block.ticketTypeId());
                VenueElementDto previous = oldBlocks.get(block.id());
                boolean isLocked = lockedBlocks.contains(block.id());
                int blockCapacity = syncBlockSeats(type, block, previous, isLocked, now);
                quotaByType.merge(type.getId(), blockCapacity, Integer::sum);
            }

            for (TicketType t : eventTypes) {
                t.setTotalQuota(quotaByType.getOrDefault(t.getId(), 0));
                t.setRowCount(0);
                t.setSeatsPerRow(0);
            }

            EventVenueLayout entity = existingOpt.orElseGet(() -> {
                EventVenueLayout created = new EventVenueLayout();
                created.setEventId(eventId);
                created.setCreatedAt(now);
                return created;
            });
            entity.setPresetType(request.presetType());
            entity.setCanvasWidth(request.canvasWidth());
            entity.setCanvasHeight(request.canvasHeight());
            entity.setLayoutJson(writeJson(request.layout()));
            entity.setUpdatedAt(now);

            EventVenueLayout saved = venueLayouts.saveAndFlush(entity);
            List<TicketTypeResponse> responses = buildTicketTypeResponses(eventTypes);
            return new VenueLayoutResponse(eventId, saved.getPresetType(), saved.getCanvasWidth(),
                    saved.getCanvasHeight(), request.layout(), saved.getVersion(), responses, lockedBlocks);
        });
    }

    @Override
    public VenueSeatsResponse getVenueSeats(UUID eventId, Actor viewer) {
        InternalEventResponse event = eventClient.getInternal(eventId);
        if (!canManage(viewer, event) && !event.isPubliclyVisible()) {
            throw new BusinessException(ErrorCode.EVENT_NOT_FOUND, "Event not found");
        }
        List<TicketType> eventTypes = ticketTypes.findByEventId(eventId);
        List<Seat> allSeats = seats.findByEventId(eventId);

        Map<UUID, List<Seat>> seatsByType = allSeats.stream()
                .collect(Collectors.groupingBy(s -> s.getTicketType().getId()));

        Map<UUID, VenueSeatsResponse.TicketTypeSeatState> result = new LinkedHashMap<>();
        for (TicketType type : eventTypes) {
            List<Seat> typeSeats = seatsByType.getOrDefault(type.getId(), List.of());
            long available = typeSeats.stream().filter(s -> s.getStatus() == SeatStatus.AVAILABLE).count();
            Map<String, Map<String, VenueSeatsResponse.SeatInfo>> blocks = new LinkedHashMap<>();
            if (type.getSeatingMode() == SeatingMode.ASSIGNED) {
                for (Seat s : typeSeats) {
                    blocks.computeIfAbsent(s.getBlockId(), k -> new LinkedHashMap<>())
                            .put(s.getLabel(), new VenueSeatsResponse.SeatInfo(s.getId(), s.getLabel(), s.getStatus()));
                }
            }
            result.put(type.getId(), new VenueSeatsResponse.TicketTypeSeatState(
                    type.getSeatingMode(), type.getTotalQuota(), available, blocks));
        }
        return new VenueSeatsResponse(eventId, result, clock.instant());
    }

    private void validateElements(List<VenueElementDto> elements, Map<UUID, TicketType> typeMap) {
        Set<String> ids = new HashSet<>();
        Set<String> prefixes = new HashSet<>();
        int totalSeats = 0;

        for (VenueElementDto el : elements) {
            if (el.id() == null || el.id().isBlank() || el.id().length() > 36) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid element id");
            }
            if (!ids.add(el.id())) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Duplicate element id: " + el.id());
            }
            if (!el.isSellable() && !el.isNonSellable()) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Unsupported element type: " + el.type());
            }
            if (!el.isSellable()) {
                continue;
            }
            if (el.ticketTypeId() == null || !typeMap.containsKey(el.ticketTypeId())) {
                throw new BusinessException(ErrorCode.TICKET_TYPE_NOT_FOUND,
                        "Ticket type not found for block " + el.id());
            }
            if (el.codePrefix() == null || el.codePrefix().isBlank() || el.codePrefix().length() > 12) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                        "Invalid codePrefix for block " + el.id());
            }
            String normalizedPrefix = el.codePrefix().trim().toUpperCase(Locale.ROOT);
            if (!prefixes.add(normalizedPrefix)) {
                throw new BusinessException(ErrorCode.DUPLICATE_BLOCK_PREFIX,
                        "Duplicate codePrefix: " + normalizedPrefix);
            }

            TicketType type = typeMap.get(el.ticketTypeId());
            if ("standing".equals(el.type()) && type.getSeatingMode() != SeatingMode.GA) {
                throw new BusinessException(ErrorCode.GA_BLOCK_SEATING_MODE_MISMATCH,
                        "Standing block must be linked to a GA ticket type");
            }
            if (!"standing".equals(el.type()) && type.getSeatingMode() == SeatingMode.GA) {
                throw new BusinessException(ErrorCode.GA_BLOCK_SEATING_MODE_MISMATCH,
                        "Seated block must be linked to an ASSIGNED ticket type");
            }

            int cap = blockSeatCount(el);
            if (cap <= 0) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Block " + el.id() + " must have capacity > 0");
            }
            totalSeats += cap;
        }
        if (totalSeats > MAX_TOTAL_SEATS_PER_EVENT) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                    "Total venue seats exceed maximum limit of " + MAX_TOTAL_SEATS_PER_EVENT);
        }
    }

    private void enforceLockedBlockRules(Set<String> lockedBlocks, Map<String, VenueElementDto> oldBlocks,
                                         Map<String, VenueElementDto> newBlocks) {
        for (String lockedId : lockedBlocks) {
            if ("LEGACY".equals(lockedId)) {
                continue;
            }
            VenueElementDto oldEl = oldBlocks.get(lockedId);
            if (oldEl == null) {
                continue;
            }
            VenueElementDto newEl = newBlocks.get(lockedId);
            if (newEl == null) {
                throw new BusinessException(ErrorCode.SEAT_LAYOUT_LOCKED,
                        "Cannot delete block with reservation history: " + lockedId);
            }
            if (!Objects.equals(oldEl.type(), newEl.type())
                    || !Objects.equals(oldEl.ticketTypeId(), newEl.ticketTypeId())
                    || !Objects.equals(normalizePrefix(oldEl.codePrefix()), normalizePrefix(newEl.codePrefix()))) {
                throw new BusinessException(ErrorCode.SEAT_LAYOUT_LOCKED,
                        "Cannot change type, ticketTypeId, or codePrefix of locked block: " + lockedId);
            }
            if ("grid".equals(oldEl.type()) || "curved_grid".equals(oldEl.type())) {
                if (!Objects.equals(oldEl.seatsPerRow(), newEl.seatsPerRow())
                        || safeInt(newEl.rows()) < safeInt(oldEl.rows())) {
                    throw new BusinessException(ErrorCode.SEAT_LAYOUT_LOCKED,
                            "Cannot change seatsPerRow or decrease rows of locked block: " + lockedId);
                }
            } else if ("table".equals(oldEl.type())) {
                if (safeInt(newEl.seats()) < safeInt(oldEl.seats())) {
                    throw new BusinessException(ErrorCode.SEAT_LAYOUT_LOCKED,
                            "Cannot decrease table seats of locked block: " + lockedId);
                }
            } else if ("standing".equals(oldEl.type())) {
                if (safeInt(newEl.capacity()) < safeInt(oldEl.capacity())) {
                    throw new BusinessException(ErrorCode.SEAT_LAYOUT_LOCKED,
                            "Cannot decrease capacity of locked standing block: " + lockedId);
                }
            }
        }
    }

    private int syncBlockSeats(TicketType type, VenueElementDto block, VenueElementDto previous,
                               boolean isLocked, Instant now) {
        String prefix = normalizePrefix(block.codePrefix());
        if (isLocked && previous != null) {
            // Additive-only updates for locked blocks
            List<Seat> additions = new ArrayList<>();
            if ("grid".equals(block.type()) || "curved_grid".equals(block.type())) {
                int oldRows = safeInt(previous.rows());
                int newRows = safeInt(block.rows());
                int perRow = safeInt(block.seatsPerRow());
                for (int r = oldRows + 1; r <= newRows; r++) {
                    String rowLabel = SeatLabels.rowLabel(r);
                    for (int s = 1; s <= perRow; s++) {
                        additions.add(Seat.ofBlock(type, block.id(), r, rowLabel, s,
                                SeatLabels.gridLabel(prefix, rowLabel, s), now));
                    }
                }
            } else if ("table".equals(block.type())) {
                int oldSeats = safeInt(previous.seats());
                int newSeats = safeInt(block.seats());
                for (int s = oldSeats + 1; s <= newSeats; s++) {
                    additions.add(Seat.ofBlock(type, block.id(), 1, prefix, s,
                            SeatLabels.tableLabel(prefix, s), now));
                }
            } else if ("standing".equals(block.type())) {
                int oldCap = safeInt(previous.capacity());
                int newCap = safeInt(block.capacity());
                for (int s = oldCap + 1; s <= newCap; s++) {
                    additions.add(Seat.ofBlock(type, block.id(), 1, prefix, s,
                            SeatLabels.gaLabel(prefix, s), now));
                }
            }
            if (!additions.isEmpty()) {
                seats.saveAll(additions);
            }
            return blockSeatCount(block);
        }

        // Unlocked block: skip recreation if structural seat params are identical
        if (previous != null && sameSeatStructure(previous, block)) {
            return blockSeatCount(block);
        }

        if (previous != null) {
            seats.deleteByTicketTypeIdAndBlockId(previous.ticketTypeId(), previous.id());
        }

        List<Seat> created = new ArrayList<>();
        if ("grid".equals(block.type()) || "curved_grid".equals(block.type())) {
            int rows = safeInt(block.rows());
            int perRow = safeInt(block.seatsPerRow());
            for (int r = 1; r <= rows; r++) {
                String rowLabel = SeatLabels.rowLabel(r);
                for (int s = 1; s <= perRow; s++) {
                    created.add(Seat.ofBlock(type, block.id(), r, rowLabel, s,
                            SeatLabels.gridLabel(prefix, rowLabel, s), now));
                }
            }
        } else if ("table".equals(block.type())) {
            int count = safeInt(block.seats());
            for (int s = 1; s <= count; s++) {
                created.add(Seat.ofBlock(type, block.id(), 1, prefix, s,
                        SeatLabels.tableLabel(prefix, s), now));
            }
        } else if ("standing".equals(block.type())) {
            int cap = safeInt(block.capacity());
            for (int s = 1; s <= cap; s++) {
                created.add(Seat.ofBlock(type, block.id(), 1, prefix, s,
                        SeatLabels.gaLabel(prefix, s), now));
            }
        }
        if (!created.isEmpty()) {
            seats.saveAll(created);
        }
        return created.size();
    }

    private static boolean sameSeatStructure(VenueElementDto a, VenueElementDto b) {
        return Objects.equals(a.type(), b.type())
                && Objects.equals(a.ticketTypeId(), b.ticketTypeId())
                && Objects.equals(normalizePrefix(a.codePrefix()), normalizePrefix(b.codePrefix()))
                && Objects.equals(a.rows(), b.rows())
                && Objects.equals(a.seatsPerRow(), b.seatsPerRow())
                && Objects.equals(a.seats(), b.seats())
                && Objects.equals(a.capacity(), b.capacity());
    }

    private static int blockSeatCount(VenueElementDto el) {
        return switch (el.type()) {
            case "grid", "curved_grid" -> safeInt(el.rows()) * safeInt(el.seatsPerRow());
            case "table" -> safeInt(el.seats());
            case "standing" -> safeInt(el.capacity());
            default -> 0;
        };
    }

    private static int safeInt(Integer v) {
        return v == null ? 0 : v;
    }

    private static String normalizePrefix(String prefix) {
        return prefix == null ? "" : prefix.trim().toUpperCase(Locale.ROOT);
    }

    private static Map<String, VenueElementDto> sellableMap(List<VenueElementDto> elements) {
        Map<String, VenueElementDto> map = new LinkedHashMap<>();
        for (VenueElementDto el : elements) {
            if (el.isSellable()) {
                map.put(el.id(), el);
            }
        }
        return map;
    }

    private List<TicketTypeResponse> buildTicketTypeResponses(List<TicketType> list) {
        if (list.isEmpty()) {
            return List.of();
        }
        Map<UUID, Map<SeatStatus, Long>> counts = new HashMap<>();
        for (SeatRepository.SeatCountRow row : seats.countByTypeAndStatus(list.stream().map(TicketType::getId).toList())) {
            counts.computeIfAbsent(row.getTicketTypeId(), key -> new EnumMap<>(SeatStatus.class))
                    .put(row.getStatus(), row.getTotal());
        }
        return list.stream()
                .sorted(Comparator.comparingInt(TicketType::getSortOrder)
                        .thenComparing(TicketType::getName, String.CASE_INSENSITIVE_ORDER))
                .map(type -> TicketTypeResponse.from(type, counts.getOrDefault(type.getId(), Map.of())))
                .toList();
    }

    private static boolean canManage(Actor viewer, InternalEventResponse event) {
        return viewer != null && (viewer.role() == BusinessRole.ADMIN
                || (viewer.role() == BusinessRole.ORGANIZER && event.organizerId().equals(viewer.userId())));
    }

    private VenueLayoutJson readJson(String raw) {
        try {
            return mapper.readValue(raw, VenueLayoutJson.class);
        } catch (JsonProcessingException e) {
            throw new BusinessException(ErrorCode.INTERNAL_ERROR, "Failed to parse stored venue layout JSON");
        }
    }

    private String writeJson(VenueLayoutJson layout) {
        try {
            return mapper.writeValueAsString(layout);
        } catch (JsonProcessingException e) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Invalid venue layout JSON");
        }
    }
}
