# 🏟️ Venue Layout & Zone System — Design Doc

📅 **Ngày:** 2026-12-11  
✍️ **Tác giả:** Đinh Đức Mạnh  
🌿 **Nhánh phát triển:** `feature/zone-template-design-system-1`  
🟢 **Trạng thái:** Ready for Review

---

## 🎯 1. Intent & Why

Hiện tại EventHub hard-code cố định **3 hạng vé** (`VIP`, `PREMIUM`, `STANDARD`) với `CHECK` constraint ở DB, mỗi hạng là một lưới ghế chữ nhật (`row_count × seats_per_row`) và hiển thị trên một sân khấu 3D hình quạt cố định (`front-end/src/components/features/event/venue.tsx`). Mô hình này chỉ phục vụ được concert/fan-meeting sân khấu một đầu.

**Mục tiêu:** Mở rộng EventHub để tổ chức và bán vé cho **mọi loại hình sự kiện** (Concert, Rạp hát/Theater, Tiệc/Hội nghị dạng bàn, Sân vận động/Thể thao, Nhà hát ngoài trời/Amphitheater, Festival/Standing, hoặc sơ đồ tùy chỉnh) trên **một bản đồ địa điểm (Venue Map) thống nhất**, trong khi:
- Giữ nguyên kiến trúc Microservices + MySQL 8 hiện tại.
- Không phá vỡ contract giữa `ticket-service`, `order-service`, `event-service`, `analytics-service`, `notification-service` và Kafka.
- Backward-compatible hoàn toàn với các sự kiện 3-tier cũ.

---

## 🧭 2. Goals / Non-Goals / Anti-Goals

### ✅ Goals
- Organizer chọn **Venue Preset** cho toàn sự kiện (`CONCERT_STAGE`, `THEATER_HALL`, `BANQUET_HALL`, `STADIUM`, `AMPHITHEATER`, `BLANK`) để dựng nhanh sơ đồ ban đầu.
- Organizer tạo **không giới hạn hạng vé (`ticket_types`)** với tên tự do, giá, màu sắc hiển thị và kiểu vé (`ASSIGNED` chọn ghế hoặc `GA` vé đứng/tự do).
- Organizer tùy chỉnh sơ đồ trực tiếp trên **1 Canvas SVG chung** bằng **6 loại block** (`stage`, `decor`, `grid`, `curved_grid`, `table`, `standing`): kéo thả, xoay, snap-to-grid, zoom/pan, undo/redo, gắn mỗi block vào 1 hạng vé, hỗ trợ **Export/Import JSON**, và có nút **Preview góc nhìn Khách hàng**.
- Customer xem **1 bản đồ tổng thể** của sự kiện, zoom/pan mượt; với sự kiện lớn (> 600 ghế) hỗ trợ 2 mức **Overview → Focus vào khu**; chọn ghế xuyên nhiều khu (hoặc chọn số lượng với khu `GA`) trong cùng 1 đơn (tối đa 10 vé/đơn).
- Bảo toàn dữ liệu khi đã mở bán: block có ghế đã giữ/bán vẫn cho di chuyển/xoay vị trí hiển thị nhưng khóa không cho xóa hoặc giảm sức chứa.
- Event cũ chưa có `event_venue_layouts` vẫn chạy bình thường (fallback về `venue.tsx` 3D cũ).

### 🚫 Non-Goals (v1)
- Vẽ polygon tự do / vector path kiểu Figma hay import SVG/CAD từ bên ngoài.
- Tự động phát hiện va chạm (collision detection) thời gian thực khi kéo thả.
- Định giá khác nhau cho từng ghế lẻ trong cùng 1 hạng vé (dynamic seat pricing).
- Chỉnh sửa sơ đồ cộng tác nhiều người real-time (multiplayer CRDT).

### ⛔ Anti-Goals
- ❌ Tạo bảng `event_zones` song song với `ticket_types` rồi dual-write / deprecate `ticket_types` (gây vỡ contract cross-service).
- ❌ Vẽ hàng trăm/nghìn chấm tròn để khách click từng vị trí cho khu `Standing / GA`.
- ❌ Dùng cú pháp PostgreSQL (`JSONB`, `UUID`, `TIMESTAMPTZ`, cross-DB foreign key) trái với hạ tầng MySQL 8 microservices hiện tại.

---

## 🧱 3. Constraints

| Hạng mục | Ràng buộc thực tế của EventHub |
|----------|--------------------------------|
| **Database** | MySQL 8 (`InnoDB`, `utf8mb4`), mỗi service một DB riêng. PK/FK dùng `CHAR(36)`. Không cross-DB FK sang `eventhub_event.events`. Schema quản lý bằng **Flyway** (`V2__...`), Hibernate chỉ chạy `validate`. |
| **Microservices** | `ticket-service` sở hữu `ticket_types`, `seats`, `reservations`, `tickets`. `order-service` chỉ giữ `ticket_type_id`, `seat_id`, `seat_label` trong `order_items` & `order_holders`. |
| **API Gateway** | `api-gateway/src/main/resources/application.yml` khai báo danh sách path tường minh — mọi endpoint mới của `ticket-service` phải đăng ký ở Gateway và `SecurityConfig`. |
| **Frontend** | Next.js + Tailwind + Framer Motion + SVG. Render mượt ≤ 5.000 ghế/sự kiện (< 500ms nhờ chế độ Overview → Focus cho venue lớn). |
| **Giới hạn đơn hàng** | Giữ nguyên rule C12: tối đa **10 vé/đơn**, polling trạng thái ghế mỗi 3–5 giây. |

---

## ⚖️ 4. Approaches Considered

| Approach | Mô tả | Trade-offs | Quyết định |
|----------|-------|------------|------------|
| **A. Bảng mới `event_zones` + Zone-level templates** *(Đề xuất ban đầu)* | Tạo bảng `event_zones` thay `ticket_types`, mỗi zone có 1 template riêng (`seated_rows`, `sports`, `festival`...). | ❌ Sai hạ tầng (Postgres/monolith), vỡ contract `ticket_type_id` trên 4 service, trộn lẫn Venue với Zone, thiếu xử lý `GA` với `seat_id NOT NULL`. | **Loại** |
| **B. Evolve `ticket_types` ở cấp Zone** | Mở rộng trực tiếp `ticket_types` thêm `layout_type`, `layout_config JSON`. Mỗi hạng vé có 1 sơ đồ riêng, khách chọn tab hạng vé rồi chọn ghế. | ✅ Làm nhanh, ít đụng BE/FE. ❌ Mất bản đồ tổng quan toàn sự kiện; không biểu diễn tự nhiên được sân vận động hay rạp hát nhiều hạng vé trên 1 màn hình. | **Loại** |
| **C. Kiến trúc 2 tầng: Venue Preset + `ticket_types` làm Zone** *(Chọn)* | 1 Canvas Venue chung (`event_venue_layouts`) chứa các block gắn vào `ticket_types` đã mở rộng. Preset dựng sẵn layout ban đầu, Organizer chỉnh tự do bằng 6 block. | ✅ Đúng bản chất mọi loại sự kiện, tái sử dụng toàn bộ UI editor + kéo thả + JSON, giữ nguyên 95% contract BE hiện tại. ❌ FE cần làm thêm Zoom/Pan & Overview→Focus. | **Chọn** |

---

## 🏗️ 5. Architecture & Data Model (`ticket-service`, MySQL 8)

### 🗄️ 5.1 Bảng mới: `event_venue_layouts`

Mỗi sự kiện có tối đa 1 bản ghi layout tổng thể (1-1 theo `event_id`):

```sql
CREATE TABLE event_venue_layouts (
  event_id      CHAR(36) PRIMARY KEY,
  preset_type   VARCHAR(30) NOT NULL DEFAULT 'CONCERT_STAGE',
  canvas_width  INT NOT NULL DEFAULT 1000,
  canvas_height INT NOT NULL DEFAULT 640,
  layout_json   JSON NOT NULL,
  version       INT NOT NULL DEFAULT 0,
  created_at    TIMESTAMP NOT NULL,
  updated_at    TIMESTAMP NOT NULL,
  CHECK (preset_type IN ('CONCERT_STAGE','THEATER_HALL','BANQUET_HALL','STADIUM','AMPHITHEATER','BLANK')),
  CHECK (canvas_width BETWEEN 400 AND 4000 AND canvas_height BETWEEN 300 AND 3000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

### 🔄 5.2 Tiến hóa bảng `ticket_types` (Flyway `V2__venue_layout_and_flexible_zones.sql`)

Không tạo bảng `event_zones` song song. Mở rộng trực tiếp `ticket_types`:
- Bỏ `CHECK (name IN ('VIP','PREMIUM','STANDARD'))` → cho phép tên tự do (vẫn giữ `UNIQUE KEY uk_type_name (event_id, name)`).
- Bỏ `CHECK (row_count BETWEEN 0 AND 30 AND seats_per_row BETWEEN 0 AND 60)` và `CHECK (total_quota = row_count * seats_per_row)` (vì một hạng vé có thể gồm nhiều block hoặc là khu `GA`).
- Thêm cột:
  - `color VARCHAR(16) NOT NULL DEFAULT '#6366f1'` (màu hiển thị trên canvas & legend).
  - `seating_mode VARCHAR(16) NOT NULL DEFAULT 'ASSIGNED'` (`CHECK (seating_mode IN ('ASSIGNED','GA'))`).
  - `sort_order INT NOT NULL DEFAULT 0`.
- Dữ liệu cũ tự động tương thích: `VIP` → `#f59e0b` (sort 1), `PREMIUM` → `#a855f7` (sort 2), `STANDARD` → `#3b82f6` (sort 3), `seating_mode = 'ASSIGNED'`.

### 🪑 5.3 Mở rộng nhẹ bảng `seats`

- Thêm `block_id VARCHAR(36) NULL` (định danh block sinh ra ghế trong `layout_json`; `NULL` cho event legacy).
- Nới `row_label VARCHAR(16) NOT NULL` (cũ: `VARCHAR(3)`).
- Nới `seat_label VARCHAR(24)` trên `reservation_seats` và `tickets` (và `order_holders` bên `order-service`) để chứa được mã có prefix block (ví dụ `KHA-A01`, `T05-08`, `GA1-001`).
- Cập nhật unique key trên `seats`: chuyển `uk_seat_position` thành `(ticket_type_id, block_id, row_index, seat_number)` (với event legacy set `block_id = 'LEGACY'` trong migration V2 để đảm bảo không có `NULL` trong unique key MySQL).

### 🧩 5.4 Cấu trúc `layout_json`

```typescript
type VenuePresetType =
  | "CONCERT_STAGE"
  | "THEATER_HALL"
  | "BANQUET_HALL"
  | "STADIUM"
  | "AMPHITHEATER"
  | "BLANK";

interface VenueLayoutJson {
  schemaVersion: 1;
  elements: VenueElement[];
}

interface VenueElementBase {
  id: string;            // Stable ID trong layout, map 1-1 với seats.block_id (vd: "blk_vip_1")
  type: "stage" | "decor" | "grid" | "curved_grid" | "table" | "standing";
  x: number;             // Tọa độ trên canvas (px)
  y: number;
  rotation?: number;     // -180..180 deg
  label?: string;        // Nhãn hiển thị trên bản đồ ("SÂN KHẤU", "KHÁN ĐÀI A", "Bàn VIP 1")
}

// 1. Vật thể không bán vé
interface StageElement extends VenueElementBase {
  type: "stage";
  width: number; height: number;
  shape?: "rect" | "curved";
}

interface DecorElement extends VenueElementBase {
  type: "decor";
  decorKind: "field" | "aisle" | "foh" | "bar" | "label";
  width: number; height: number;
}

// 2. Block bán vé (bắt buộc gắn vào 1 ticket_type)
interface SellableBlockBase extends VenueElementBase {
  ticketTypeId: string;  // UUID của ticket_types
  codePrefix: string;    // Prefix sinh seat_label (vd: "VIP", "KHA", "T1", "GA1"), unique trong event
}

interface GridBlock extends SellableBlockBase {
  type: "grid";
  rows: number;          // 1..50
  seatsPerRow: number;   // 1..60
  aisleAfter?: number[]; // Vị trí chèn lối đi (vd: [8, 16])
  stagger?: boolean;
}

interface CurvedGridBlock extends SellableBlockBase {
  type: "curved_grid";
  rows: number;          // 1..30
  seatsPerRow: number;   // 4..60 (hàng trong cùng; hàng ngoài tăng nhẹ theo bán kính hoặc giữ đều)
  innerRadius: number;   // px
  arcAngle: number;      // 30..240 deg
  rowSpacing?: number;
}

interface TableBlock extends SellableBlockBase {
  type: "table";
  shape: "round" | "rect";
  seats: number;         // 2..16
  radius?: number;       // hoặc width/height với rect
}

interface StandingBlock extends SellableBlockBase {
  type: "standing";
  width: number; height: number;
  capacity: number;      // 1..5000
}

type VenueElement =
  | StageElement | DecorElement
  | GridBlock | CurvedGridBlock | TableBlock | StandingBlock;
```

### 🔐 5.5 Quy tắc đồng bộ `layout_json` ↔ `seats` & Khóa an toàn

1. **Sinh ghế theo `block_id`:**
   - `grid` / `curved_grid`: sinh `rows × seatsPerRow` ghế; `seat_label = "{codePrefix}-{rowLabel}{seatNumber:02d}"`.
   - `table`: sinh `seats` ghế (`row_index = 1`, `seat_number = 1..seats`); `seat_label = "{codePrefix}-{seatNumber:02d}"`.
   - `standing` (chỉ gắn được vào `ticket_type` có `seating_mode = 'GA'`):
     - **Cho phép nhiều `standing` block cùng gắn vào 1 `GA` `ticket_type` (Shared Pool):** Phù hợp với sân khấu chữ T hoặc bố cục đối xứng (ví dụ 2 khu đứng Trái & Phải cùng là 1 hạng vé `"GA Standing"`). Tổng `total_quota` = tổng `capacity` các block gắn vào hạng vé đó; tồn kho tính **chung theo `ticketTypeId`**. (Nếu Organizer muốn đếm tồn kho & soát vé tách biệt từng bên thì chỉ cần tạo 2 `ticket_type` riêng.)
     - Sinh `capacity` virtual slots cho từng block (`row_index = 1`, `seat_number = 1..capacity`); `seat_label = "{codePrefix}-{seatNumber:03d}"`.
   - Tổng `ticket_types.total_quota` tự động tính = tổng số ghế của tất cả các block gắn vào `ticket_type_id` đó.
2. **Bảo vệ dữ liệu khi đã có giao dịch (`SEAT_LAYOUT_LOCKED` — khóa ở cấp block):**
   - Kiểm tra tồn tại lịch sử trong `reservation_seats` theo `(ticket_type_id, block_id)` → trả danh sách `lockedBlockIds: string[]`.
   - Nếu block **chưa từng** có reservation: cho sửa mọi tham số, đổi `ticketTypeId`, hoặc xóa block.
   - Nếu block **đã từng** có reservation (thuộc `lockedBlockIds`):
     - ✅ **Vẫn cho phép** sửa `x`, `y`, `rotation`, `label`, `aisleAfter`, `innerRadius`, `arcAngle` (chỉ đổi hình học hiển thị, không đổi danh sách ghế).
     - ✅ **Vẫn cho phép** tăng thêm hàng (`rows` tăng) hoặc tăng `capacity` (với `standing`), hoặc thêm block mới.
     - ❌ **Chặn (`SEAT_LAYOUT_LOCKED`)** xóa block, đổi `ticketTypeId`, đổi `codePrefix`, giảm `rows`/`seats`/`capacity`, hoặc đổi `seatsPerRow`.
   - Khi event đã có ít nhất 1 block trong `lockedBlockIds`: **khóa nút đổi Venue Preset và Import JSON** trên Editor để tránh ghi đè block đang có vé bán.
3. **Quy tắc tương thích với event legacy & `PUT /api/v1/ticket-types/{id}`:**
   - Khi event **đã có** `event_venue_layouts`: `PUT /api/v1/ticket-types/{id}` chỉ cập nhật metadata (`name`, `price`, `color`, `status`, `sortOrder`), từ chối/bỏ qua `rowCount`/`seatsPerRow`; `seatingMode` là bất biến sau khi đã có ghế.
   - Với event legacy (ghế có `block_id = 'LEGACY'`): nếu **chưa có reservation** nào thì cho phép lưu `venue-layout` mới (BE xóa ghế `LEGACY` và sinh ghế mới trong cùng transaction); nếu **đã có reservation** thì giữ nguyên luồng 3D legacy, không cho ghi đè sang `venue-layout`.

### 🎫 5.6 Xử lý vé đứng `GA` không race-condition

- Ở FE: với khu `GA`, khách chỉ chọn `quantity` (1..10). FE gửi `CreateOrderRequest` với `holders` có `seatId = null` (chỉ có `holderName`, `holderEmail`, `holderPhone`).
- Ở `order-service`:
  - `OrderServiceImpl`: chấp nhận `seatId == null` cho item GA; `request_hash` dùng `GA:<index>` thay cho `seatId`.
  - Gửi sang `ticket-service` `/internal/reservations` với `ReserveItem(ticketTypeId, seatIds, gaQuantity)`.
- Ở `ticket-service`:
  - Khi `seating_mode = 'GA'`, chạy query `SELECT * FROM seats WHERE ticket_type_id = ? AND status = 'AVAILABLE' ORDER BY block_id, row_index, seat_number LIMIT :qty FOR UPDATE SKIP LOCKED`.
  - Lock & gán các `seat_id` vừa lấy vào `reservation_seats`, trả về danh sách `ReservedSeat(seatId, seatLabel)` trong `ReservationResponse`.
- `order-service` ghép 1-1 `ReservedSeat` trả về vào `order_holders` và lưu DB bình thường → **Thanh toán VNPay, xuất vé, mã QR, check-in/out, hoàn tiền, analytics, notification giữ nguyên 100%.**

---

## 🔌 6. API Design

### 🌐 6.1 Endpoints mới & cập nhật (`ticket-service`)

| Method | Path | Auth | Mô tả |
|--------|------|------|-------|
| `GET` | `/api/v1/events/{eventId}/venue-layout` | Public | Trả `VenueLayoutResponse` (`presetType`, `canvasWidth`, `canvasHeight`, `layoutJson`, `version`, kèm danh sách `ticketTypes` + `lockedBlockIds` nếu là Organizer). Trả `404` hoặc `null` nếu event legacy chưa dùng layout mới. |
| `PUT` | `/api/v1/events/{eventId}/venue-layout` | `ORGANIZER` (chủ event) | Lưu toàn bộ `presetType`, `canvasWidth`, `canvasHeight`, `layoutJson`, `expectedVersion` (optimistic lock); đồng bộ `seats` và `total_quota` trong 1 transaction. |
| `GET` | `/api/v1/events/{eventId}/venue-seats` | Public | Trả trạng thái ghế (`HELD`/`SOLD`) cho toàn bộ event (group theo `ticketTypeId` + `blockId`) + `availableCount` của từng khu `GA` để FE poll 3–5s một lần thay vì gọi N API rời rạc. |
| `POST` | `/api/v1/ticket-types` | `ORGANIZER` | Mở rộng: chấp nhận `name` tự do, `color`, `seatingMode`, `sortOrder`; `rowCount`/`seatsPerRow` trở thành optional (0 khi dùng Venue Editor). |
| `PUT` | `/api/v1/ticket-types/{id}` | `ORGANIZER` | Mở rộng: cho sửa `name`, `price`, `color`, `status`, `sortOrder`. |
| `DELETE` | `/api/v1/ticket-types/{id}` | `ORGANIZER` | Xóa hạng vé (chỉ cho xóa khi chưa có block nào gắn vào và chưa có reservation history). |

### 🛡️ 6.2 API Gateway & SecurityConfig

- Bổ sung vào `api-gateway/src/main/resources/application.yml` (route `ticket-service`):
  - `/api/v1/events/{eventId}/venue-layout`
  - `/api/v1/events/{eventId}/venue-seats`
- Bổ sung vào `ticket-service` `SecurityConfig.java`:
  - `GET /api/v1/events/*/venue-layout`, `GET /api/v1/events/*/venue-seats` → `permitAll()`
  - `PUT /api/v1/events/*/venue-layout`, `DELETE /api/v1/ticket-types/*` → `hasRole("ORGANIZER")`

---

## 🎨 7. Frontend Architecture

### 🖼️ 7.1 Tách rõ 2 chế độ dùng chung 1 SVG Engine

```
front-end/src/
├── lib/venue/
│   ├── types.ts                  # VenueLayoutJson, VenueElement, Preset types
│   ├── presets.ts                # 6 Venue Preset generators (Concert, Theater, Banquet, Stadium, Amphitheater, Blank)
│   ├── seat-generator.ts         # Tính tọa độ & seat_label client-side khớp 100% với BE
│   └── schema-validator.ts       # Validate Export/Import JSON
└── components/features/venue/
    ├── venue-canvas.tsx          # Core SVG canvas (Zoom/Pan, Grid, Overview→Focus, render 6 blocks)
    ├── block-renderers/
    │   ├── stage-block.tsx
    │   ├── decor-block.tsx
    │   ├── grid-block.tsx
    │   ├── curved-grid-block.tsx
    │   ├── table-block.tsx
    │   └── standing-block.tsx    # Khối diện tích + progress bar (không vẽ nghìn chấm)
    ├── editor/
    │   ├── venue-editor.tsx      # Layout 2 cột cho Organizer (tích hợp trong organizer dashboard)
    │   ├── preset-picker.tsx     # Chọn Venue Preset
    │   ├── ticket-type-panel.tsx # CRUD hạng vé (tên, giá, màu, ASSIGNED/GA) + highlight block
    │   ├── block-toolbar.tsx     # Toolbar 6 block bên trái canvas
    │   ├── block-inspector.tsx   # Inspector bên phải (ticketTypeId, codePrefix, params, lock badge, duplicate/delete)
    │   └── json-io-modal.tsx     # Export / Import JSON
    └── booking/
        ├── venue-booking.tsx     # Màn chọn vé cho Customer (thay/bọc venue.tsx)
        ├── ga-quantity-popover.tsx # Chọn số lượng vé Standing (- [ N ] +)
        └── booking-cart-bar.tsx  # Tóm tắt ghế đã chọn xuyên nhiều khu (tối đa 10 vé)
```

### 🖱️ 7.2 Hành vi chính của UI

- **Organizer Editor:**
  - Chọn Venue Preset → cảnh báo nếu canvas đang có block → sinh bộ `elements` + gợi ý tạo sẵn các `ticket_types` tương ứng nếu chưa có.
  - Kéo thả element có **snap-to-grid 10px**, **Zoom/Pan**, **Undo/Redo** (stack 30 bước trong memory).
  - Toggle **Editor ↔ Customer Preview** để kiểm tra ngay trước khi bấm Lưu.
  - **Export / Import JSON liên sự kiện:** File JSON export đóng gói kèm danh sách `ticketTypes` (`key`, `name`, `price`, `color`, `seatingMode`) và `elements` tham chiếu bằng `ticketTypeKey` (thay vì UUID nội bộ). Khi Import sang sự kiện khác, Editor tự khớp hạng vé theo `name` hoặc tạo mới các hạng vé còn thiếu rồi ánh xạ lại `ticketTypeId`.
  - Khi block nằm trong `lockedBlockIds`: hiển thị badge ổ khóa, disable nút xóa, disable đổi Preset / Import JSON, và không cho giảm `rows`/`seats`/`capacity` hay đổi `seatsPerRow`.
- **Customer Booking:**
  - Nếu event **có** `venue-layout`: render `VenueBooking`.
    - Tổng ghế ≤ 600: hiển thị chi tiết ghế trực tiếp trên bản đồ.
    - Tổng ghế > 600: chế độ **Overview** (hiển thị khung từng khu kèm tên, màu, giá, số ghế trống); click vào 1 khu → **Focus/Zoom** vào khu đó để chọn từng ghế (kèm nút "Toàn cảnh").
    - Click khu `GA`: mở `GaQuantityPopover` để tăng/giảm số lượng vé đứng. Nếu 1 hạng vé `GA` có nhiều block `standing` (vd: Trái & Phải sân khấu), hover/click 1 block sẽ **highlight đồng bộ tất cả block cùng hạng vé** và hiển thị tồn kho chung của hạng vé đó.
  - Nếu event **chưa có** `venue-layout` (event legacy): fallback render nguyên [venue.tsx](file:///home/manhdinh/Documents/Topics/EventHubProject/EventHub/front-end/src/components/features/event/venue.tsx) 3D hiện tại.

---

## 📊 8. Impact & Change Matrix (Các phần sẽ Update & Thay đổi)

| Service / Module | Mức độ thay đổi | Chi tiết file & hạng mục cần cập nhật |
|------------------|-----------------|---------------------------------------|
| **`ticket-service`** | **Chính (Core)** | • **Migration mới:** `V2__venue_layout_and_flexible_zones.sql` (tạo `event_venue_layouts`, alter `ticket_types`, alter `seats` / `reservation_seats` / `tickets`).<br>• **Entity & Repo:** Thêm `EventVenueLayout` + `EventVenueLayoutRepository`; cập nhật `TicketType` (`name` thành `String` thay enum cứng `TicketTypeName`, thêm `color`, `seatingMode`, `sortOrder`), `Seat` (thêm `blockId`, widen label).<br>• **Service:** Thêm `VenueLayoutService` + `VenueLayoutServiceImpl` (validate JSON, sync `seats` theo `block_id`, tính `total_quota`, enforce `SEAT_LAYOUT_LOCKED`); cập nhật `TicketTypeServiceImpl`; cập nhật `ReservationServiceImpl` (nhánh `GA` với `FOR UPDATE SKIP LOCKED`).<br>• **Controller & Security:** Thêm `VenueLayoutController`; cập nhật `TicketTypeController` (thêm `DELETE`), `SecurityConfig.java`. |
| **`order-service`** | **Nhỏ (~25–40 dòng)** | • **Migration mới:** `V2__widen_seat_label.sql` (`order_holders.seat_label VARCHAR(24)`).<br>• **DTO & Client:** `CreateOrderRequest.HolderInput` cho phép `seatId` nullable (khi là GA); `TicketClient.ReserveItem` thêm `gaQuantity`.<br>• **Service:** `OrderServiceImpl` — hash `GA:<idx>` khi `seatId == null`, map `ReservedSeat` trả về từ `ticket-service` vào `order_holders`. |
| **`api-gateway`** | **Rất nhỏ (1 file)** | • `api-gateway/src/main/resources/application.yml`: thêm `/api/v1/events/{eventId}/venue-layout` và `/api/v1/events/{eventId}/venue-seats` vào route `ticket-service`. |
| **`front-end`** | **Chính (UI)** | • **Types & API:** `src/types/api.ts`, `src/types/index.ts` (`TicketType` bỏ union cứng `TierName`, thêm `color`, `seatingMode`), `src/lib/api/endpoints.ts`, `src/lib/api/adapters.ts`.<br>• **Engine & Components mới:** `src/lib/venue/*`, `src/components/features/venue/*` (Editor + Customer Booking).<br>• **Tích hợp trang có sẵn:** `src/components/features/dashboard/organizer.tsx` (gắn tab/màn Venue Editor), `src/components/features/event/public.tsx` (chuyển sang `VenueBooking` nếu có layout, fallback `venue.tsx`), `src/components/features/order/checkout.tsx` (hỗ trợ holder GA không cần `seatId` trước khi submit). |
| **`event-service`** | **Không đổi** | Không cần sửa (chỉ gọi `/internal/events/{id}/ticket-types/configuration` vốn vẫn đọc `ticket_types.total_quota`). |
| **`analytics-service`** | **Rất nhỏ (3 file)** | • `messaging/event/OrderPaidEvent.java`, `OrderRefundedEvent.java`: bỏ `@Pattern(regexp = "VIP|PREMIUM|STANDARD")` trên `ticketTypeName` → đổi sang `@NotBlank @Size(max = 100)`.<br>• `service/impl/PlatformAnalyticsReadService.java`: `byTicketType(...)` tổng hợp động theo `ticketTypeName` thực tế thay vì pre-seed cứng 3 hạng `STANDARD`/`PREMIUM`/`VIP`. |
| **`notification-service`** | **Rất nhỏ (2 file)** | • `messaging/event/OrderRefundedEvent.java`, `TicketIssuedEvent.java`: bỏ `@Pattern(regexp = "VIP|PREMIUM|STANDARD")` trên `ticketTypeName` → đổi sang `@NotBlank @Size(max = 100)`. |
| **`auth-service`** | **Không đổi** | Không thay đổi role hay luồng xác thực. |

---

## 🔀 9. Migration, Rollback & Git Branch Strategy

- **Git Branch (`feature/zone-template-design-system-1`):**
  - Toàn bộ code, Flyway migration `V2__...`, và design doc nằm cô lập trên nhánh này.
  - Nếu muốn quay về phiên bản hiện tại (nhánh `main` hoặc `dev/manhdinh`): chỉ cần `git checkout <nhánh-cũ>` là toàn bộ code quay lại 100%.
- **Lưu ý quan trọng khi rollback DB local (Docker MySQL):**
  - Git chỉ rollback code, **không** tự rollback schema MySQL đã chạy Flyway `V2`.
  - Khi cần quay lại nhánh cũ trên máy local, chỉ cần chạy lại volume DB sạch (`docker compose down -v` cho DB `ticket-service`/`order-service`, hoặc backup dump trước khi chạy `V2`).
  - Không sửa đổi các file `V1__init.sql` hiện có — chỉ thêm `V2__...` để giữ sạch lịch sử Flyway.

---

## 🛠️ 10. What's Left to the Builder

Các chi tiết cài đặt cụ thể dưới đây được để mở cho bước lập kế hoạch (`writing-plans`) và thực thi:
- Thuật toán tính tọa độ chi tiết của 6 Venue Presets mặc định (tọa độ X/Y từng block trên canvas `1000×640`).
- Thư viện/cách implement Zoom/Pan SVG (native pointer events + SVG `viewBox` transform hoặc helper nhẹ).
- Cấu trúc DTO chi tiết & mã lỗi validation cụ thể trong `ticket-service` (ví dụ `VENUE_LAYOUT_VERSION_CONFLICT`, `DUPLICATE_BLOCK_PREFIX`, `GA_BLOCK_SEATING_MODE_MISMATCH`).
- Thứ tự chia phase implement (gợi ý: Phase 1 DB + BE `ticket-service` & `order-service` + Gateway → Phase 2 Shared SVG Engine + Customer Booking → Phase 3 Organizer Venue Editor + Presets + JSON Import/Export).
