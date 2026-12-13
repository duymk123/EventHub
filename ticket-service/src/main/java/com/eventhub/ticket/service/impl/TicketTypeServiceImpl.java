package com.eventhub.ticket.service.impl;

import com.eventhub.ticket.client.EventClient;
import com.eventhub.ticket.client.InternalEventResponse;
import com.eventhub.ticket.common.Actor;
import com.eventhub.ticket.common.BusinessRole;
import com.eventhub.ticket.common.ErrorCode;
import com.eventhub.ticket.common.SeatStatus;
import com.eventhub.ticket.common.SeatingMode;
import com.eventhub.ticket.common.TicketTier;
import com.eventhub.ticket.common.TicketTypeStatus;
import com.eventhub.ticket.dto.request.CreateTicketTypesRequest;
import com.eventhub.ticket.dto.request.TicketTypeInput;
import com.eventhub.ticket.dto.request.UpdateTicketTypeRequest;
import com.eventhub.ticket.dto.response.EventCapacityResponse;
import com.eventhub.ticket.dto.response.SeatMapResponse;
import com.eventhub.ticket.dto.response.TicketConfigurationResponse;
import com.eventhub.ticket.dto.response.TicketTypeResponse;
import com.eventhub.ticket.entity.EventVenueLayout;
import com.eventhub.ticket.entity.Seat;
import com.eventhub.ticket.entity.TicketType;
import com.eventhub.ticket.exception.BusinessException;
import com.eventhub.ticket.repository.EventVenueLayoutRepository;
import com.eventhub.ticket.repository.ReservationSeatRepository;
import com.eventhub.ticket.repository.SeatRepository;
import com.eventhub.ticket.repository.TicketTypeRepository;
import com.eventhub.ticket.service.TicketTypeService;
import org.springframework.dao.DataIntegrityViolationException;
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
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Hạng vé = zone (C12 / Venue Layout). Hỗ trợ cả tạo hạng vé linh hoạt cho Venue Editor và luồng lưới ghế legacy.
 */
@Service
public class TicketTypeServiceImpl implements TicketTypeService {
    private final TicketTypeRepository types;
    private final SeatRepository seats;
    private final ReservationSeatRepository reservationSeats;
    private final EventVenueLayoutRepository venueLayouts;
    private final EventClient eventClient;
    private final TransactionTemplate tx;
    private final Clock clock;

    public TicketTypeServiceImpl(TicketTypeRepository types, SeatRepository seats,
                                 ReservationSeatRepository reservationSeats, EventVenueLayoutRepository venueLayouts,
                                 EventClient eventClient, TransactionTemplate tx, Clock clock) {
        this.types = types;
        this.seats = seats;
        this.reservationSeats = reservationSeats;
        this.venueLayouts = venueLayouts;
        this.eventClient = eventClient;
        this.tx = tx;
        this.clock = clock;
    }

    @Override
    public List<TicketTypeResponse> createTypes(Actor organizer, CreateTicketTypesRequest request) {
        Set<String> normalizedNames = new HashSet<>();
        for (TicketTypeInput input : request.ticketTypes()) {
            String trimmed = input.name().trim();
            if (trimmed.isEmpty()) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Ticket type name must not be blank");
            }
            if (!normalizedNames.add(trimmed.toLowerCase(Locale.ROOT))) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Duplicate ticket type name " + trimmed);
            }
        }
        requireOwner(organizer, eventClient.getInternal(request.eventId()));
        try {
            return tx.execute(status -> {
                boolean exists = types.findByEventId(request.eventId()).stream()
                        .anyMatch(type -> normalizedNames.contains(type.getName().trim().toLowerCase(Locale.ROOT)));
                if (exists) {
                    throw alreadyExist();
                }
                int idx = 0;
                List<TicketType> created = new ArrayList<>();
                for (TicketTypeInput input : request.ticketTypes()) {
                    idx++;
                    int rows = input.rowCount() == null ? 0 : input.rowCount();
                    int perRow = input.seatsPerRow() == null ? 0 : input.seatsPerRow();
                    SeatingMode mode = input.seatingMode() == null ? SeatingMode.ASSIGNED : input.seatingMode();
                    TicketTier tier = input.tier() == null ? TicketTier.fromName(input.name()) : input.tier();
                    String color = (input.color() == null || input.color().isBlank())
                            ? defaultColor(tier) : input.color().trim();
                    int sortOrder = input.sortOrder() == null ? idx : input.sortOrder();

                    TicketType type = new TicketType();
                    type.setEventId(request.eventId());
                    type.setName(input.name().trim());
                    type.setTier(tier);
                    type.setPrice(input.price());
                    type.setRowCount(rows);
                    type.setSeatsPerRow(perRow);
                    type.setTotalQuota(mode == SeatingMode.ASSIGNED ? rows * perRow : 0);
                    type.setColor(color);
                    type.setSeatingMode(mode);
                    type.setSortOrder(sortOrder);
                    type.setStatus(TicketTypeStatus.ACTIVE);
                    created.add(type);
                }
                List<TicketType> saved = types.saveAllAndFlush(created);
                Instant now = clock.instant();
                for (TicketType type : saved) {
                    if (type.getSeatingMode() == SeatingMode.ASSIGNED
                            && type.getRowCount() > 0 && type.getSeatsPerRow() > 0) {
                        addRows(type, 1, type.getRowCount(), now);
                    }
                }
                return responses(saved);
            });
        } catch (DataIntegrityViolationException error) {
            throw alreadyExist();
        }
    }

    @Override
    public TicketTypeResponse updateType(Actor organizer, UUID typeId, UpdateTicketTypeRequest request) {
        TicketType current = types.findById(typeId).orElseThrow(TicketTypeServiceImpl::typeNotFound);
        requireOwner(organizer, eventClient.getInternal(current.getEventId()));
        try {
            return tx.execute(status -> {
                TicketType type = types.findByIdForUpdate(typeId).orElseThrow(TicketTypeServiceImpl::typeNotFound);
                boolean hasVenueLayout = venueLayouts.existsById(type.getEventId());
                if (hasVenueLayout && (request.rowCount() != null || request.seatsPerRow() != null)) {
                    throw new BusinessException(ErrorCode.VALIDATION_ERROR,
                            "Row/seat layout must be updated via Venue Layout Editor");
                }
                if (request.name() != null) {
                    String trimmed = request.name().trim();
                    if (trimmed.isEmpty()) {
                        throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Ticket type name must not be blank");
                    }
                    type.setName(trimmed);
                }
                if (request.tier() != null) {
                    type.setTier(request.tier());
                }
                if (request.price() != null) {
                    type.setPrice(request.price());
                }
                if (request.color() != null && !request.color().isBlank()) {
                    type.setColor(request.color().trim());
                }
                if (request.sortOrder() != null) {
                    type.setSortOrder(request.sortOrder());
                }
                if (!hasVenueLayout && (request.rowCount() != null || request.seatsPerRow() != null)) {
                    int rows = request.rowCount() == null ? type.getRowCount() : request.rowCount();
                    int perRow = request.seatsPerRow() == null ? type.getSeatsPerRow() : request.seatsPerRow();
                    changeLayout(type, rows, perRow);
                }
                if (request.status() != null) {
                    type.setStatus(request.status());
                }
                return responses(List.of(type)).get(0);
            });
        } catch (DataIntegrityViolationException error) {
            throw alreadyExist();
        }
    }

    @Override
    public void deleteType(Actor organizer, UUID typeId) {
        TicketType current = types.findById(typeId).orElseThrow(TicketTypeServiceImpl::typeNotFound);
        requireOwner(organizer, eventClient.getInternal(current.getEventId()));
        tx.executeWithoutResult(status -> {
            if (reservationSeats.existsHistoryForTicketType(typeId)) {
                throw new BusinessException(ErrorCode.TICKET_TYPE_IN_USE,
                        "Ticket type has reservation history and cannot be deleted");
            }
            Optional<EventVenueLayout> layout = venueLayouts.findById(current.getEventId());
            if (layout.isPresent() && layout.get().getLayoutJson() != null
                    && layout.get().getLayoutJson().contains(typeId.toString())) {
                throw new BusinessException(ErrorCode.TICKET_TYPE_IN_USE,
                        "Ticket type is referenced by one or more blocks in the venue layout");
            }
            seats.deleteRowsAfter(typeId, 0);
            types.delete(current);
        });
    }

    private void changeLayout(TicketType type, int rows, int perRow) {
        Instant now = clock.instant();
        if (perRow != type.getSeatsPerRow()) {
            if (reservationSeats.existsHistoryFromRow(type.getId(), 1)) {
                throw layoutLocked("Seats per row cannot change after seats of this zone were held or sold");
            }
            seats.deleteRowsAfter(type.getId(), 0);
            type.setSeatsPerRow(perRow);
            type.setRowCount(0);
        }
        if (rows < type.getRowCount()) {
            if (reservationSeats.existsHistoryFromRow(type.getId(), rows + 1)) {
                throw layoutLocked("Rows with held or sold seats cannot be removed");
            }
            seats.deleteRowsAfter(type.getId(), rows);
        } else if (rows > type.getRowCount()) {
            addRows(type, type.getRowCount() + 1, rows, now);
        }
        type.setRowCount(rows);
        type.setTotalQuota(rows * type.getSeatsPerRow());
    }

    private void addRows(TicketType type, int fromRow, int toRow, Instant now) {
        List<Seat> created = new ArrayList<>();
        for (int row = fromRow; row <= toRow; row++) {
            for (int number = 1; number <= type.getSeatsPerRow(); number++) {
                created.add(Seat.of(type, row, number, now));
            }
        }
        seats.saveAll(created);
    }

    @Override
    public List<TicketTypeResponse> listTypes(UUID eventId, Actor viewer, TicketTier tier) {
        InternalEventResponse event = eventClient.getInternal(eventId);
        if (!canManage(viewer, event)) {
            requirePublic(event);
        }
        List<TicketType> list = types.findByEventId(eventId);
        if (tier != null) {
            list = list.stream().filter(type -> type.getTier() == tier).toList();
        }
        return responses(list);
    }

    private static boolean canManage(Actor viewer, InternalEventResponse event) {
        return viewer != null && (viewer.role() == BusinessRole.ADMIN
                || (viewer.role() == BusinessRole.ORGANIZER && event.organizerId().equals(viewer.userId())));
    }

    @Override
    public SeatMapResponse getSeatMap(UUID typeId) {
        TicketType type = types.findById(typeId).orElseThrow(TicketTypeServiceImpl::typeNotFound);
        requirePublic(eventClient.getInternal(type.getEventId()));
        Map<Integer, SeatMapResponse.Row> rows = new LinkedHashMap<>();
        for (Seat seat : seats.findByTicketTypeIdOrderByRowIndexAscSeatNumberAsc(typeId)) {
            rows.computeIfAbsent(seat.getRowIndex(),
                            index -> new SeatMapResponse.Row(index, seat.getRowLabel(), new ArrayList<>()))
                    .seats().add(new SeatMapResponse.SeatItem(seat.getId(), seat.getSeatNumber(), seat.getLabel(),
                            seat.getStatus()));
        }
        return new SeatMapResponse(type.getId(), type.getName(), type.getPrice(), List.copyOf(rows.values()),
                clock.instant());
    }

    @Override
    public TicketConfigurationResponse getConfiguration(UUID eventId) {
        List<TicketType> sellable = types.findByEventId(eventId).stream()
                .filter(type -> type.getStatus() == TicketTypeStatus.ACTIVE && type.getTotalQuota() > 0)
                .toList();
        long capacity = sellable.stream().mapToLong(TicketType::getTotalQuota).sum();
        return new TicketConfigurationResponse(eventId, sellable.size(), capacity, !sellable.isEmpty());
    }

    @Override
    public List<EventCapacityResponse> getCapacityByEvents(List<UUID> eventIds) {
        Set<UUID> ids = new LinkedHashSet<>(eventIds);
        if (ids.isEmpty() || ids.size() > 100) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "eventIds must contain 1..100 ids");
        }
        Map<UUID, Long> capacity = new HashMap<>();
        for (TicketTypeRepository.EventCapacityRow row : types.sumCapacityByEventIds(ids)) {
            capacity.put(row.getEventId(), row.getCapacity());
        }
        return ids.stream().map(id -> new EventCapacityResponse(id, capacity.getOrDefault(id, 0L))).toList();
    }

    private List<TicketTypeResponse> responses(List<TicketType> list) {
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

    private static String defaultColor(TicketTier tier) {
        return switch (tier) {
            case VIP -> "#f59e0b";
            case PREMIUM -> "#a855f7";
            case STANDARD -> "#3b82f6";
        };
    }

    private static void requirePublic(InternalEventResponse event) {
        if (!event.isPubliclyVisible()) {
            throw new BusinessException(ErrorCode.EVENT_NOT_FOUND, "Event not found");
        }
    }

    private static void requireOwner(Actor organizer, InternalEventResponse event) {
        if (!event.organizerId().equals(organizer.userId())) {
            throw new BusinessException(ErrorCode.FORBIDDEN_NOT_OWNER, "Event belongs to another organizer");
        }
    }

    private static BusinessException typeNotFound() {
        return new BusinessException(ErrorCode.TICKET_TYPE_NOT_FOUND, "Ticket type not found");
    }

    private static BusinessException layoutLocked(String message) {
        return new BusinessException(ErrorCode.SEAT_LAYOUT_LOCKED, message);
    }

    private static BusinessException alreadyExist() {
        return new BusinessException(ErrorCode.TICKET_TYPES_ALREADY_EXIST,
                "Ticket type already exists for this event");
    }
}
