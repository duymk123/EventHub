# Venue Layout & Zone System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable EventHub organizers to configure any event venue (Concert, Theater, Banquet, Stadium, Amphitheater, or Custom) on one unified interactive SVG canvas with unlimited flexible ticket zones (seated and shared-pool GA), while keeping backward compatibility with legacy 3-tier events.

**Architecture:** Two-layer design anchored in `ticket-service`: `event_venue_layouts` stores the event-level SVG layout (`layout_json`) while the existing `ticket_types` and `seats` tables evolve in-place to support unlimited zone names, colors, `seating_mode` (`ASSIGNED` | `GA`), and `block_id`-scoped seat synchronization. `order-service` adds minimal support for nullable `seatId` on GA holders so `ticket-service` atomically allocates virtual GA slots via `FOR UPDATE SKIP LOCKED`, preserving VNPay, tickets, QR check-in, analytics, and notifications.

**Tech Stack:** Java 21 / Spring Boot 3 / Flyway / MySQL 8 / Spring Cloud Gateway / Next.js 16 / React 19 / TypeScript / Tailwind CSS / Framer Motion / SVG.

**Spec:** [2026-12-11-zone-template-system-design.md](file:///home/manhdinh/Documents/Topics/EventHubProject/EventHub/docs/superpowers/specs/2026-12-11-zone-template-system-design.md)

## Global Constraints

- Work strictly on Git branch `feature/zone-template-design-system-1` (never commit to `main`); commit after completing each task.
- Database is MySQL 8 (`InnoDB`, `utf8mb4`), UUIDs stored as `CHAR(36)`, no cross-DB foreign keys to `eventhub_event.events`.
- Never modify existing `V1__init.sql` files; all schema changes go into new Flyway `V2__...` migrations. Hibernate runs in `validate` mode.
- Maximum **10 seats/tickets per order** (rule C12); customer seat-map polling every 3–5 seconds.
- Do not create a parallel `event_zones` table; evolve `ticket_types` in-place.
- Do not render individual dots for `Standing / GA` zones; render area block + remaining capacity bar + quantity picker.
- Legacy events without `event_venue_layouts` must continue rendering `front-end/src/components/features/event/venue.tsx`.

## Review Focus

1. **Concurrent Shared-Pool GA checkout race:** Two concurrent `reserve` calls for the last available GA slots must atomically allocate disjoint virtual seats via `FOR UPDATE SKIP LOCKED` and return `SEAT_TAKEN` / insufficient capacity for the loser (pinned in Task 4).
2. **Legacy event with reservation history attempting Venue Layout save:** `PUT /api/v1/events/{eventId}/venue-layout` must reject with `SEAT_LAYOUT_LOCKED` without touching `LEGACY` seats (pinned in Task 3).
3. **Arbitrary/Vietnamese custom zone names flowing through Kafka:** A ticket type named `"Khán đài A (VIP)"` must pass validation in `analytics-service` (`OrderPaidEvent`, `OrderRefundedEvent`) and `notification-service` (`OrderRefundedEvent`, `TicketIssuedEvent`) and appear in `PlatformAnalyticsReadService.byTicketType` (pinned in Task 5).
4. **Concurrent Organizer layout saves (optimistic lock):** Saving `PUT /venue-layout` with a stale `expectedVersion` must fail with `VENUE_LAYOUT_VERSION_CONFLICT` instead of overwriting newer edits (pinned in Task 3).
5. **Cross-event JSON Import remapping & lock guard:** Importing JSON into an event with any `lockedBlockIds` must be blocked; importing into a clean event must match existing ticket types by name or create missing ones and remap all `ticketTypeKey` references to valid UUIDs (pinned in Task 10).

---

## Phase 1: Backend & Cross-Service Contracts

### Task 1: `ticket-service` V2 Migration, Entities & Repositories

**Files:**
- Create: `ticket-service/src/main/resources/db/migration/V2__venue_layout_and_flexible_zones.sql`
- Create: `ticket-service/src/main/java/com/eventhub/ticket/common/SeatingMode.java`
- Create: `ticket-service/src/main/java/com/eventhub/ticket/common/VenuePresetType.java`
- Create: `ticket-service/src/main/java/com/eventhub/ticket/entity/EventVenueLayout.java`
- Create: `ticket-service/src/main/java/com/eventhub/ticket/repository/EventVenueLayoutRepository.java`
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/entity/TicketType.java`
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/entity/Seat.java`
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/entity/ReservationSeat.java`
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/entity/Ticket.java`
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/common/SeatLabels.java`
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/repository/SeatRepository.java`
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/repository/ReservationSeatRepository.java`
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/common/ErrorCode.java`
- Test: `ticket-service/src/test/java/com/eventhub/ticket/common/SeatLabelsTest.java`

**Interfaces:**
- Produces:
  - `enum SeatingMode { ASSIGNED, GA }`
  - `enum VenuePresetType { CONCERT_STAGE, THEATER_HALL, BANQUET_HALL, STADIUM, AMPHITHEATER, BLANK }`
  - `TicketType` with `String name`, `String color`, `SeatingMode seatingMode`, `int sortOrder`
  - `Seat` with `String blockId` (default `"LEGACY"`), `String rowLabel` (len 16), `String seatLabel` (len 24) or `Seat.ofBlock(TicketType, String blockId, int rowIndex, String rowLabel, int seatNumber, String seatLabel, Instant now)`
  - `EventVenueLayout` (`UUID eventId`, `VenuePresetType presetType`, `int canvasWidth`, `int canvasHeight`, `String layoutJson`, `@Version int version`, `Instant createdAt`, `Instant updatedAt`)
  - `SeatRepository`: `findAvailableForGaUpdate(UUID ticketTypeId, int limit)` (native `FOR UPDATE SKIP LOCKED`), `deleteByTicketTypeIdAndBlockId(...)`, `findByTicketTypeEventId(UUID eventId)`
  - `ReservationSeatRepository`: `findLockedBlockIdsByEventId(UUID eventId)`, `existsHistoryForBlock(UUID ticketTypeId, String blockId)`, `existsHistoryForTicketType(UUID ticketTypeId)`
  - `ErrorCode`: add `VENUE_LAYOUT_NOT_FOUND`, `VENUE_LAYOUT_VERSION_CONFLICT`, `DUPLICATE_BLOCK_PREFIX`, `GA_BLOCK_SEATING_MODE_MISMATCH`, `TICKET_TYPE_IN_USE`

- [ ] **Step 1: Write failing unit tests for `SeatLabels` block-prefixed formatting**

In `ticket-service/src/test/java/com/eventhub/ticket/common/SeatLabelsTest.java`, assert:
- `SeatLabels.gridLabel("KHA", "A", 1)` returns `"KHA-A01"`
- `SeatLabels.tableLabel("T05", 8)` returns `"T05-08"`
- `SeatLabels.gaLabel("GA1", 12)` returns `"GA1-012"`
- Legacy `SeatLabels.seatLabel("A", 1)` still returns `"A-01"`

- [ ] **Step 2: Run test to verify it fails**

Run: `./mvnw -pl ticket-service test -Dtest=SeatLabelsTest`
Expected: FAIL (methods not defined)

- [ ] **Step 3: Create Flyway migration `V2__venue_layout_and_flexible_zones.sql`**

Create `ticket-service/src/main/resources/db/migration/V2__venue_layout_and_flexible_zones.sql`:
1. Create `event_venue_layouts` per Spec §5.1.
2. Drop MySQL check constraints on `ticket_types` (use `DROP CHECK` via dynamic `information_schema.table_constraints` procedure or explicit constraint names if known — inspect MySQL check names safely via stored procedure in migration so it never fails on auto-generated `ticket_types_chk_N` names), keep `price >= 0`, add `color VARCHAR(16) NOT NULL DEFAULT '#6366f1'`, `seating_mode VARCHAR(16) NOT NULL DEFAULT 'ASSIGNED'`, `sort_order INT NOT NULL DEFAULT 0`, and backfill `VIP`/`PREMIUM`/`STANDARD` colors & sort orders.
3. Alter `seats`: add `block_id VARCHAR(36) NOT NULL DEFAULT 'LEGACY'`, modify `row_label VARCHAR(16) NOT NULL`, add `seat_label VARCHAR(24) NULL`, backfill `seat_label = CONCAT(row_label, '-', LPAD(seat_number, 2, '0'))`, set `seat_label NOT NULL`, drop `uk_seat_position` and recreate `UNIQUE KEY uk_seat_position (ticket_type_id, block_id, row_index, seat_number)`, add `INDEX idx_seat_block (ticket_type_id, block_id)`.
4. Alter `reservation_seats` and `tickets`: widen `seat_label VARCHAR(24) NOT NULL`.

- [ ] **Step 4: Implement enums, entities, `SeatLabels`, `ErrorCode`, and repository methods**

- Create `SeatingMode.java`, `VenuePresetType.java`, `EventVenueLayout.java`, `EventVenueLayoutRepository.java`.
- Update `TicketType.java`: change `name` from `TicketTypeName` to `String` (length 100); add `color`, `seatingMode`, `sortOrder`.
- Update `Seat.java`: add `blockId`, widen `rowLabel` (16), add `seatLabel` (24) returned by `getLabel()`, update `@UniqueConstraint` to `(ticket_type_id, block_id, row_index, seat_number)`.
- Update `ReservationSeat.java` and `Ticket.java`: widen `seatLabel` to length 24.
- Add `gridLabel`, `tableLabel`, `gaLabel` to `SeatLabels.java`.
- Add new error codes to `ErrorCode.java` and repository queries to `SeatRepository.java` & `ReservationSeatRepository.java`.

- [ ] **Step 5: Run `SeatLabelsTest` to verify it passes**

Run: `./mvnw -pl ticket-service test -Dtest=SeatLabelsTest`
Expected: PASS

- [ ] **Step 6: Commit Task 1**

```bash
git add docs/superpowers/specs/2026-12-11-zone-template-system-design.md docs/superpowers/plans/2026-12-11-venue-layout-and-zone-system.md ticket-service/
git commit -m "feat(ticket): add V2 venue layout migration, entities, and repository queries"
```

---

### Task 2: `ticket-service` Flexible TicketType CRUD & DTOs

**Files:**
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/dto/request/TicketTypeInput.java`
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/dto/request/UpdateTicketTypeRequest.java`
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/dto/response/TicketTypeResponse.java`
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/dto/response/SeatMapResponse.java`
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/dto/response/TicketResponse.java`
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/dto/response/ReservedItem.java`
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/service/TicketTypeService.java`
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/service/impl/TicketTypeServiceImpl.java`
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/controller/TicketTypeController.java`
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/config/SecurityConfig.java`
- Test: `ticket-service/src/test/java/com/eventhub/ticket/service/impl/TicketTypeServiceImplTest.java`

**Interfaces:**
- Consumes: Task 1 entities & repositories (`TicketType`, `SeatingMode`, `EventVenueLayoutRepository`, `ReservationSeatRepository`).
- Produces:
  - `TicketTypeInput(String name, BigDecimal price, Integer rowCount, Integer seatsPerRow, String color, SeatingMode seatingMode, Integer sortOrder)` (`rowCount`/`seatsPerRow` default 0 when null; `color` defaults `"#6366f1"`; `seatingMode` defaults `ASSIGNED`).
  - `UpdateTicketTypeRequest(String name, BigDecimal price, Integer rowCount, Integer seatsPerRow, String color, Integer sortOrder, TicketTypeStatus status)`
  - `TicketTypeResponse` includes `String name`, `String color`, `SeatingMode seatingMode`, `int sortOrder`
  - `DELETE /api/v1/ticket-types/{id}` (`TicketTypeService.deleteType(Actor organizer, UUID typeId)`)

- [ ] **Step 1: Write failing unit tests in `TicketTypeServiceImplTest`**

Cover:
1. Creating custom-named ticket types (`"Khán đài A"`, `"GA Standing"` with `seatingMode = GA`, `rowCount = 0`) succeeds without generating legacy grid seats.
2. Updating `rowCount`/`seatsPerRow` via `PUT /api/v1/ticket-types/{id}` on an event that already has an `EventVenueLayout` throws `BusinessException(ErrorCode.VALIDATION_ERROR)` while updating `name`/`price`/`color`/`status`/`sortOrder` succeeds.
3. Deleting a ticket type with no reservation history and no blocks referencing it in `layout_json` succeeds; deleting one with reservation history or referenced by a block throws `TICKET_TYPE_IN_USE`.

- [ ] **Step 2: Run test to verify it fails**

Run: `./mvnw -pl ticket-service test -Dtest=TicketTypeServiceImplTest`
Expected: FAIL

- [ ] **Step 3: Update DTOs, `TicketTypeServiceImpl`, `TicketTypeController`, and `SecurityConfig`**

- Replace `TicketTypeName` enum references across DTOs/services with `String` (`@NotBlank @Size(max = 100)`).
- Sort `listTypes` by `sortOrder ASC, createdAt ASC`.
- In `updateType`: if `eventVenueLayoutRepository.existsById(type.getEventId())`, reject non-null `rowCount`/`seatsPerRow` changes.
- Implement `deleteType(Actor, UUID)` checking owner, `reservationSeats.existsHistoryForTicketType(id)`, and verifying no `layout_json` block references `id`.
- Add `@DeleteMapping("/ticket-types/{id}")` to `TicketTypeController` and `.requestMatchers(HttpMethod.DELETE, "/api/v1/ticket-types/*").hasRole("ORGANIZER")` to `SecurityConfig`.

- [ ] **Step 4: Run tests to verify `ticket-service` compiles and passes**

Run: `./mvnw -pl ticket-service test`
Expected: PASS

- [ ] **Step 5: Commit Task 2**

```bash
git add ticket-service/
git commit -m "feat(ticket): support unlimited flexible ticket types and delete endpoint"
```

---

### Task 3: `ticket-service` Venue Layout Sync Engine & API

**Files:**
- Create: `ticket-service/src/main/java/com/eventhub/ticket/dto/venue/VenueLayoutJson.java`
- Create: `ticket-service/src/main/java/com/eventhub/ticket/dto/venue/VenueElementDto.java`
- Create: `ticket-service/src/main/java/com/eventhub/ticket/dto/request/SaveVenueLayoutRequest.java`
- Create: `ticket-service/src/main/java/com/eventhub/ticket/dto/response/VenueLayoutResponse.java`
- Create: `ticket-service/src/main/java/com/eventhub/ticket/dto/response/VenueSeatsResponse.java`
- Create: `ticket-service/src/main/java/com/eventhub/ticket/service/VenueLayoutService.java`
- Create: `ticket-service/src/main/java/com/eventhub/ticket/service/impl/VenueLayoutServiceImpl.java`
- Create: `ticket-service/src/main/java/com/eventhub/ticket/controller/VenueLayoutController.java`
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/config/SecurityConfig.java`
- Test: `ticket-service/src/test/java/com/eventhub/ticket/service/impl/VenueLayoutServiceImplTest.java`

**Interfaces:**
- Consumes: Task 1 & 2 (`EventVenueLayout`, `TicketType`, `Seat`, `SeatLabels`, `EventClient`).
- Produces:
  - `GET /api/v1/events/{eventId}/venue-layout` → `VenueLayoutResponse(UUID eventId, VenuePresetType presetType, int canvasWidth, int canvasHeight, VenueLayoutJson layout, int version, List<TicketTypeResponse> ticketTypes, Set<String> lockedBlockIds)` (returns 404 `VENUE_LAYOUT_NOT_FOUND` if legacy event has no layout)
  - `PUT /api/v1/events/{eventId}/venue-layout` → accepts `SaveVenueLayoutRequest(VenuePresetType presetType, int canvasWidth, int canvasHeight, VenueLayoutJson layout, Integer expectedVersion)` and returns updated `VenueLayoutResponse`
  - `GET /api/v1/events/{eventId}/venue-seats` → `VenueSeatsResponse(UUID eventId, Map<UUID, TicketTypeSeatState> byTicketType)` where `TicketTypeSeatState(SeatingMode seatingMode, int totalQuota, int availableCount, Map<String, Map<String, SeatInfo>> blocks)` (`SeatInfo(UUID seatId, String seatLabel, SeatStatus status)` only for `ASSIGNED`, empty `blocks` for `GA`)

- [ ] **Step 1: Write failing unit tests in `VenueLayoutServiceImplTest`**

Cover:
1. Saving a layout with `grid`, `curved_grid`, `table`, and 2 `standing` blocks attached to the same `GA` ticket type (Shared Pool) generates exact seat counts, labels (`KHA-A01`, `T01-01`, `GA1-001`, `GA2-001`), and sums `ticket_types.total_quota`.
2. Rejecting `standing` block attached to an `ASSIGNED` ticket type (and `grid`/`table` attached to a `GA` ticket type) with `GA_BLOCK_SEATING_MODE_MISMATCH`.
3. Rejecting duplicate `codePrefix` across sellable blocks with `DUPLICATE_BLOCK_PREFIX`.
4. **Review Focus #4:** Saving with stale `expectedVersion` throws `VENUE_LAYOUT_VERSION_CONFLICT`.
5. **Review Focus #2:** Saving a layout on a legacy event whose `LEGACY` seats have reservation history throws `SEAT_LAYOUT_LOCKED` without deleting `LEGACY` seats; when no reservations exist, replaces `LEGACY` seats cleanly.
6. Locked block rules: when block `blk_1` is in `lockedBlockIds`, moving `x`/`y`/`rotation` or increasing `rows`/`capacity` succeeds, while deleting `blk_1`, changing `ticketTypeId`/`codePrefix`/`seatsPerRow`, or decreasing `rows`/`seats`/`capacity` throws `SEAT_LAYOUT_LOCKED`.

- [ ] **Step 2: Run test to verify it fails**

Run: `./mvnw -pl ticket-service test -Dtest=VenueLayoutServiceImplTest`
Expected: FAIL

- [ ] **Step 3: Implement DTOs, `VenueLayoutServiceImpl`, `VenueLayoutController`, and `SecurityConfig`**

- Validate schema (`schemaVersion == 1`, non-empty unique `id` per element, unique `codePrefix` among sellable blocks, `ticketTypeId` belongs to `eventId`, seating mode compatibility: `standing` ↔ `GA`, `grid`/`curved_grid`/`table` ↔ `ASSIGNED`).
- Synchronize `seats` per `block_id` inside `TransactionTemplate`:
  - For unlocked/new blocks: diff or recreate seats cleanly.
  - For locked blocks: allow only additive rows (`grid`/`curved_grid`) or additive capacity (`standing`).
  - Recompute and persist `ticket_types.total_quota` for every ticket type of the event.
- Register `GET /api/v1/events/*/venue-layout` and `GET /api/v1/events/*/venue-seats` as `permitAll()`, and `PUT /api/v1/events/*/venue-layout` as `hasRole("ORGANIZER")` in `SecurityConfig`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `./mvnw -pl ticket-service test`
Expected: PASS

- [ ] **Step 5: Commit Task 3**

```bash
git add ticket-service/
git commit -m "feat(ticket): implement venue layout API, seat sync engine, and lock guards"
```

---

### Task 4: Shared-Pool `GA` Atomic Reservation (`ticket-service` + `order-service`)

**Files:**
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/dto/request/ReserveItem.java`
- Modify: `ticket-service/src/main/java/com/eventhub/ticket/service/impl/ReservationServiceImpl.java`
- Create: `order-service/src/main/resources/db/migration/V2__widen_seat_label.sql`
- Modify: `order-service/src/main/java/com/eventhub/order/entity/OrderHolder.java`
- Modify: `order-service/src/main/java/com/eventhub/order/dto/request/CreateOrderRequest.java`
- Modify: `order-service/src/main/java/com/eventhub/order/client/TicketClient.java`
- Modify: `order-service/src/main/java/com/eventhub/order/service/impl/OrderServiceImpl.java`
- Test: `ticket-service/src/test/java/com/eventhub/ticket/service/impl/ReservationServiceGaTest.java`
- Test: `order-service/src/test/java/com/eventhub/order/service/impl/OrderServiceGaTest.java`

**Interfaces:**
- Consumes: Task 1 (`SeatingMode`, `SeatRepository.findAvailableForGaUpdate`).
- Produces:
  - `ReserveItem(UUID ticketTypeId, List<UUID> seatIds, Integer gaQuantity)` (either `seatIds` non-empty for `ASSIGNED`, or `gaQuantity > 0` for `GA`)
  - `CreateOrderRequest`: `@Size(max = 10)` on `items`; `HolderInput.seatId` nullable when reserving a `GA` item.
  - `OrderServiceImpl`: sends `gaQuantity = item.quantity()` with empty `seatIds` when all holders in an item have `seatId == null`; hashes `GA:<index>` in `requestHash`; pairs returned `ReservedSeat`s 1-to-1 with `holders`.

- [ ] **Step 1: Write failing unit tests in `ReservationServiceGaTest` and `OrderServiceGaTest`**

Cover:
1. **Review Focus #1:** `ReservationServiceImpl.reserve` with `gaQuantity = 2` on a Shared-Pool `GA` ticket type calls `findAvailableForGaUpdate(ticketTypeId, 2)`, holds those 2 virtual slots, and returns their `seatId` + `seatLabel`s; when fewer than `gaQuantity` slots are returned, throws `SEAT_TAKEN` and rolls back.
2. Mixed order containing 1 `ASSIGNED` item (`seatIds = [s1]`) + 1 `GA` item (`gaQuantity = 2`) reserves both atomically in 1 reservation.
3. `OrderServiceImpl.createOrder` accepts an order with 4 distinct ticket types (validating `@Size(max = 10)`), accepts `seatId == null` for GA holders, computes deterministic `requestHash`, and persists `order_holders` with the `seatId`/`seatLabel` returned by `TicketClient`.
4. Rejects mixed `seatId == null` and `seatId != null` inside the same `OrderItemInput`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `./mvnw -pl ticket-service,order-service test -Dtest=ReservationServiceGaTest,OrderServiceGaTest`
Expected: FAIL

- [ ] **Step 3: Implement `GA` reservation in `ticket-service` and `order-service`**

- Add `order-service/src/main/resources/db/migration/V2__widen_seat_label.sql`: `ALTER TABLE order_holders MODIFY COLUMN seat_label VARCHAR(24) NOT NULL;` and widen `OrderHolder.seatLabel` to length 24.
- Update `ReserveItem` (both services) to include `Integer gaQuantity` (nullable, backward-compatible).
- Update `ReservationServiceImpl.reserve`: split items into `ASSIGNED` (`seatIds`) and `GA` (`gaQuantity`), validate `ticketType.seatingMode`, fetch GA slots via `seats.findAvailableForGaUpdate(typeId, qty)` inside transaction, and reuse the exact same `ReservationItem`/`ReservationSeat` persistence path.
- Update `CreateOrderRequest` (`@Size(max = 10)` on `items`, remove `@NotNull` from `HolderInput.seatId`) and `OrderServiceImpl` (`requestHash`, validation, holder-to-reserved-seat pairing).

- [ ] **Step 4: Run tests to verify both services pass**

Run: `./mvnw -pl ticket-service,order-service test`
Expected: PASS

- [ ] **Step 5: Commit Task 4**

```bash
git add ticket-service/ order-service/
git commit -m "feat(ticket,order): support atomic shared-pool GA reservation and multi-zone orders"
```

---

### Task 5: `api-gateway`, `analytics-service` & `notification-service` Compatibility

**Files:**
- Modify: `api-gateway/src/main/resources/application.yml`
- Modify: `analytics-service/src/main/java/com/eventhub/analytics/messaging/event/OrderPaidEvent.java`
- Modify: `analytics-service/src/main/java/com/eventhub/analytics/messaging/event/OrderRefundedEvent.java`
- Modify: `analytics-service/src/main/java/com/eventhub/analytics/service/impl/PlatformAnalyticsReadService.java`
- Modify: `notification-service/src/main/java/com/eventhub/notification/messaging/event/OrderRefundedEvent.java`
- Modify: `notification-service/src/main/java/com/eventhub/notification/messaging/event/TicketIssuedEvent.java`
- Test: `analytics-service/src/test/java/com/eventhub/analytics/messaging/event/CustomTicketTypeEventValidationTest.java`
- Test: `notification-service/src/test/java/com/eventhub/notification/messaging/event/CustomTicketTypeEventValidationTest.java`

**Interfaces:**
- Produces:
  - Gateway routes `/api/v1/events/{eventId}/venue-layout` and `/api/v1/events/{eventId}/venue-seats` routed to `ticket-service`.
  - Kafka event DTOs accept any `@NotBlank @Size(max = 100)` `ticketTypeName`.
  - `PlatformAnalyticsReadService.byTicketType` returns actual aggregated custom ticket type names dynamically (retaining legacy order for `STANDARD`/`PREMIUM`/`VIP` if present, followed by custom names sorted by revenue desc / name asc).

- [ ] **Step 1: Write failing validation & aggregation tests (Review Focus #3)**

In `analytics-service` and `notification-service`, validate with Jakarta `Validator` that `OrderPaidEvent`, `OrderRefundedEvent`, and `TicketIssuedEvent` accept `ticketTypeName = "Khán đài A (VIP)"` and reject blank names; also assert `PlatformAnalyticsReadService.byTicketType` includes `"Khán đài A (VIP)"` in its output.

- [ ] **Step 2: Run tests to verify they fail**

Run: `./mvnw -pl analytics-service,notification-service test -Dtest=CustomTicketTypeEventValidationTest`
Expected: FAIL (pattern constraint violation on `"Khán đài A (VIP)"`)

- [ ] **Step 3: Update Gateway routes, Kafka DTOs, and `PlatformAnalyticsReadService`**

- Add `/api/v1/events/{eventId}/venue-layout,/api/v1/events/{eventId}/venue-seats` to the `ticket-service` route predicate in `api-gateway/src/main/resources/application.yml`.
- Replace `@Pattern(regexp = "VIP|PREMIUM|STANDARD")` with `@NotBlank @Size(max = 100)` in the 4 Kafka event files.
- Update `PlatformAnalyticsReadService.byTicketType` to aggregate dynamic `TicketTypeRow` names without dropping or requiring the 3 legacy names.

- [ ] **Step 4: Run tests across all modified backend services**

Run: `./mvnw -pl api-gateway,analytics-service,notification-service test`
Expected: PASS

- [ ] **Step 5: Commit Task 5**

```bash
git add api-gateway/ analytics-service/ notification-service/
git commit -m "feat(gateway,analytics,notification): route venue APIs and allow custom zone names"
```

---

## Phase 2: Frontend Shared SVG Engine & Customer Booking

### Task 6: Frontend Types, API Endpoints & Venue Core Library

**Files:**
- Modify: `front-end/src/types/index.ts`
- Modify: `front-end/src/types/api.ts`
- Modify: `front-end/src/lib/api/endpoints.ts`
- Modify: `front-end/src/lib/api/adapters.ts`
- Create: `front-end/src/lib/venue/types.ts`
- Create: `front-end/src/lib/venue/seat-generator.ts`
- Create: `front-end/src/lib/venue/presets.ts`
- Create: `front-end/src/lib/venue/schema-validator.ts`

**Interfaces:**
- Consumes: Task 2 & 3 REST API contracts.
- Produces:
  - `TierName` widened to `string` (keep `LEGACY_TIERS = ["VIP", "PREMIUM", "STANDARD"]` helper for `venue.tsx`).
  - `TicketType` adds `color: string`, `seatingMode: "ASSIGNED" | "GA"`, `sortOrder: number`.
  - `ticketApi`: `getVenueLayout(eventId)`, `saveVenueLayout(eventId, payload)`, `getVenueSeats(eventId)`, `deleteType(id)`, updated `createTypes` / `updateType`.
  - `src/lib/venue/seat-generator.ts`: `generateBlockSeats(el, ticketType)` producing seat coordinates + exact `seatLabel` matching BE `SeatLabels` (`gridLabel`, `tableLabel`, `gaLabel`).
  - `src/lib/venue/presets.ts`: `buildPreset(preset: VenuePresetType)` returning `{ presetType, canvasWidth, canvasHeight, suggestedTicketTypes, elements }` for all 6 presets (`CONCERT_STAGE`, `THEATER_HALL`, `BANQUET_HALL`, `STADIUM`, `AMPHITHEATER`, `BLANK`).
  - `src/lib/venue/schema-validator.ts`: `buildExportPayload(layout, ticketTypes)` and `validateImportPayload(rawJson)` using `ticketTypeKey` (never raw event UUIDs).

- [ ] **Step 1: Update `src/types/index.ts`, `src/types/api.ts`, `src/lib/api/endpoints.ts`, `src/lib/api/adapters.ts`**

Widen `TicketType.name` to `string`, add `color`, `seatingMode`, `sortOrder`, add `VenueLayoutDto`, `VenueSeatsDto`, nullable `seatId` in `CreateOrderDto.HolderInput`, and wire the new `ticketApi` methods.

- [ ] **Step 2: Create `src/lib/venue/types.ts`, `seat-generator.ts`, `presets.ts`, `schema-validator.ts`**

Implement the 6 element types (`stage`, `decor`, `grid`, `curved_grid`, `table`, `standing`), deterministic seat coordinate/label generation matching backend `SeatLabels`, 6 presets with realistic coordinates on `1000×640`, and strict JSON import/export validation with `ticketTypeKey`.

- [ ] **Step 3: Verify TypeScript compilation**

Run: `cd front-end && npx tsc --noEmit`
Expected: Exit code 0 with zero TypeScript errors

- [ ] **Step 4: Commit Task 6**

```bash
git add front-end/src/types/ front-end/src/lib/
git commit -m "feat(frontend): add venue layout types, API client, presets, and seat generator"
```

---

### Task 7: Shared SVG Venue Canvas & 6 Block Renderers

**Files:**
- Create: `front-end/src/components/features/venue/block-renderers/stage-block.tsx`
- Create: `front-end/src/components/features/venue/block-renderers/decor-block.tsx`
- Create: `front-end/src/components/features/venue/block-renderers/grid-block.tsx`
- Create: `front-end/src/components/features/venue/block-renderers/curved-grid-block.tsx`
- Create: `front-end/src/components/features/venue/block-renderers/table-block.tsx`
- Create: `front-end/src/components/features/venue/block-renderers/standing-block.tsx`
- Create: `front-end/src/components/features/venue/venue-canvas.tsx`

**Interfaces:**
- Consumes: Task 6 (`VenueLayoutJson`, `VenueElement`, `TicketType`, `generateBlockSeats`).
- Produces:
  - `VenueCanvas` component supporting `mode: "editor" | "customer"`, Zoom/Pan controls (`+`, `-`, `Reset`), optional snap-to-grid (10px) drag in editor mode, `highlightedTicketTypeId` (sync-highlights all blocks sharing a ticket type, including symmetric Shared-Pool GA blocks), `lockedBlockIds` badge, and automatic **Overview → Focus** mode when total seats > 600 in `customer` mode.

- [ ] **Step 1: Implement the 6 block renderers**

- `stage-block.tsx`: rect or curved stage with label & spotlight gradient.
- `decor-block.tsx`: renders `field` (sports pitch), `aisle`, `foh`, `bar`, `label`.
- `grid-block.tsx` & `curved-grid-block.tsx`: renders seats colored by `ticketType.color`, muted when `HELD`/`SOLD`, highlighted when selected; in Overview mode (> 600 seats) renders a clean zone silhouette card with name, price, and available count.
- `table-block.tsx`: renders round or rectangular table with seats positioned around perimeter.
- `standing-block.tsx`: renders area polygon/rect with label, Shared-Pool remaining capacity progress bar (`available / totalQuota`), and synchronized highlight when any standing block of the same `ticketTypeId` is hovered/selected (no individual dots).

- [ ] **Step 2: Implement `venue-canvas.tsx`**

Implement SVG `viewBox` Zoom/Pan (wheel + drag background + toolbar buttons), editor drag-and-drop with 10px grid snapping, Overview → Focus zoom animation + "Toàn cảnh" reset button, and seat hover tooltip.

- [ ] **Step 3: Verify TypeScript & ESLint**

Run: `cd front-end && npx tsc --noEmit && npm run lint`
Expected: Exit code 0

- [ ] **Step 4: Commit Task 7**

```bash
git add front-end/src/components/features/venue/
git commit -m "feat(frontend): add shared SVG venue canvas and 6 block renderers"
```

---

### Task 8: Customer Venue Booking & Checkout Integration

**Files:**
- Create: `front-end/src/components/features/venue/booking/ga-quantity-popover.tsx`
- Create: `front-end/src/components/features/venue/booking/booking-cart-bar.tsx`
- Create: `front-end/src/components/features/venue/booking/venue-booking.tsx`
- Modify: `front-end/src/components/features/event/public.tsx`
- Modify: `front-end/src/components/features/order/checkout.tsx`

**Interfaces:**
- Consumes: Task 6 (`ticketApi.getVenueLayout`, `ticketApi.getVenueSeats`) and Task 7 (`VenueCanvas`).
- Produces:
  - `VenueBooking({ event, layout, selectedSeats, gaQuantities, onChangeSeats, onChangeGa, salesClosed })`
  - Unified selection model supporting cross-zone assigned seats + GA quantities up to `MAX_SEATS_PER_ORDER = 10`.
  - Checkout flow submits `seatId: null` for GA holders while preserving exact seat UUIDs for assigned seats.

- [ ] **Step 1: Implement `ga-quantity-popover.tsx`, `booking-cart-bar.tsx`, and `venue-booking.tsx`**

- `ga-quantity-popover.tsx`: displays shared-pool availability for the clicked GA `ticketTypeId`, notes if it covers multiple standing blocks (e.g., Left + Right), and provides `- [ qty ] +` bounded by `min(available, 10 - otherSelectedCount)`.
- `booking-cart-bar.tsx`: sticky summary bar showing selected seats + GA counts grouped by ticket type, total price, and "Tiếp tục thanh toán".
- `venue-booking.tsx`: polls `ticketApi.getVenueSeats(event.id)` every 4 seconds, renders `VenueCanvas` in `"customer"` mode + legend + `GaQuantityPopover`.

- [ ] **Step 2: Wire `public.tsx` (with legacy fallback) and `checkout.tsx` (with GA holder support)**

- In `public.tsx`: fetch `ticketApi.getVenueLayout(event.id)`; when present, render `VenueBooking`; when 404 (legacy event), render existing `SeatSelector` (`venue.tsx`) unchanged.
- In `checkout.tsx`: support rendering holder input rows for both assigned seats (showing `seatLabel`) and GA tickets (showing `"Khu đứng · Vé #1"` and sending `seatId: null` in `CreateOrderDto`).

- [ ] **Step 3: Verify build and lint**

Run: `cd front-end && npm run build && npm run lint`
Expected: Build succeeds with 0 errors

- [ ] **Step 4: Commit Task 8**

```bash
git add front-end/src/components/features/venue/booking/ front-end/src/components/features/event/public.tsx front-end/src/components/features/order/checkout.tsx
git commit -m "feat(frontend): integrate customer venue booking and GA checkout flow"
```

---

## Phase 3: Frontend Organizer Venue Editor

### Task 9: Organizer Venue Editor Core (Presets, Ticket Types, Toolbar, Inspector, Preview)

**Files:**
- Create: `front-end/src/components/features/venue/editor/preset-picker.tsx`
- Create: `front-end/src/components/features/venue/editor/ticket-type-panel.tsx`
- Create: `front-end/src/components/features/venue/editor/block-toolbar.tsx`
- Create: `front-end/src/components/features/venue/editor/block-inspector.tsx`
- Create: `front-end/src/components/features/venue/editor/venue-editor.tsx`

**Interfaces:**
- Consumes: Task 6 (`buildPreset`, `ticketApi`) and Task 7 (`VenueCanvas`).
- Produces:
  - `VenueEditor({ eventId, eventStatus })`: full 2-column organizer workspace with Preset Picker, unlimited Ticket Type CRUD panel (with color swatch, `ASSIGNED`/`GA` toggle, click-to-highlight blocks), 6-block Add Toolbar, floating Block Inspector (`ticketTypeId`, `codePrefix`, coordinates, rotation, block params, lock badge, duplicate/delete), 30-step Undo/Redo stack, `Editor ↔ Customer Preview` toggle, and Save button calling `PUT /api/v1/events/{eventId}/venue-layout` with `expectedVersion`.

- [ ] **Step 1: Implement `preset-picker.tsx`, `ticket-type-panel.tsx`, `block-toolbar.tsx`, `block-inspector.tsx`**

- Disable Preset Picker when `lockedBlockIds.length > 0` with tooltip explaining why.
- In `block-inspector.tsx`: filter `ticketTypeId` dropdown by compatible `seatingMode` (`standing` → `GA`, others → `ASSIGNED`); when `isLocked`, show lock badge, disable delete, disable `ticketTypeId`/`codePrefix`/`seatsPerRow`, and set slider `min` to current saved value for `rows`/`seats`/`capacity`.

- [ ] **Step 2: Implement `venue-editor.tsx`**

Wire state management (undo/redo stack max 30, dirty-state indicator, `Editor ↔ Customer Preview` toggle, save handler handling `VENUE_LAYOUT_VERSION_CONFLICT` with reload prompt).

- [ ] **Step 3: Verify TypeScript & ESLint**

Run: `cd front-end && npx tsc --noEmit && npm run lint`
Expected: Exit code 0

- [ ] **Step 4: Commit Task 9**

```bash
git add front-end/src/components/features/venue/editor/
git commit -m "feat(frontend): build organizer venue editor with presets, inspector, and preview"
```

---

### Task 10: Cross-Event JSON Export/Import, Organizer Dashboard Integration & Final Verification

**Files:**
- Create: `front-end/src/components/features/venue/editor/json-io-modal.tsx`
- Modify: `front-end/src/components/features/venue/editor/venue-editor.tsx`
- Modify: `front-end/src/components/features/dashboard/organizer.tsx`

**Interfaces:**
- Consumes: Task 6 (`buildExportPayload`, `validateImportPayload`) and Task 9 (`VenueEditor`).
- Produces:
  - Export/Import JSON modal wired into `VenueEditor` (Review Focus #5: blocked when `lockedBlockIds.length > 0`; on import, matches existing ticket types by name or creates missing ones via `ticketApi.createTypes` and remaps `ticketTypeKey` → real UUIDs).
  - Organizer dashboard tab/section for configuring an event's Venue Layout & Ticket Zones (replacing/upgrading the legacy 3-tier form while keeping read-only notice if legacy event already has reservations).

- [ ] **Step 1: Implement `json-io-modal.tsx` and wire into `venue-editor.tsx`**

Implement Export (copy to clipboard + downloadable/readable modal) and Import (paste JSON, live schema validation, error list, auto-create/match ticket types + UUID remapping). Disable Import button when `lockedBlockIds.length > 0`.

- [ ] **Step 2: Integrate `VenueEditor` into `front-end/src/components/features/dashboard/organizer.tsx`**

Add a "Sơ đồ & Hạng vé" editor view for each organizer event:
- New events or unlocked legacy events open `VenueEditor`.
- Legacy events that already have reservations show the legacy 3-tier editor with an informational banner explaining why it remains in legacy mode.

- [ ] **Step 3: Run full-stack verification (Backend tests + Frontend build & lint)**

Run:
```bash
./mvnw -pl ticket-service,order-service,api-gateway,analytics-service,notification-service test
cd front-end && npm run lint && npm run build
```
Expected: All Maven test suites PASS; Next.js lint and production build succeed with 0 errors.

- [ ] **Step 4: Commit Task 10**

```bash
git add front-end/src/components/features/venue/editor/ front-end/src/components/features/dashboard/organizer.tsx
git commit -m "feat(frontend): add cross-event JSON import/export and integrate venue editor in organizer dashboard"
```
