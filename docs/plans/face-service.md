# Plan face-service — check-in bằng khuôn mặt

Ngày 2026-12-10. **Trạng thái: chủ dự án đồng ý toàn bộ đề xuất §13 ngày 2026-12-10 (C24); đã code F1–F2 và chặn trùng mặt (D5), xem [§15](#15-trạng-thái-triển-khai-2026-12-10).**

Nguồn đối chiếu: [plan Ticket](ticket-service.md) (`GateService`, C07 khung giờ quét), [OpenAPI Ticket](../api/ticket-service-openapi.yaml), [Kafka](../kafka/events.md) (`ticket.checked-in/out`), [API Gateway](api-gateway.md), code `GateServiceImpl`, `Ticket`, `front-end/src/components/features/ticket/qr-scanner.tsx`.

## 1. Mục tiêu và phạm vi

Ở cổng, ngoài quét QR, ORGANIZER chủ sự kiện hoặc ADMIN có thể chuyển sang **quét khuôn mặt**. Hệ thống nhận ra người đứng trước camera là chủ tài khoản nào, kiểm tra tài khoản đó có vé hợp lệ của **đúng sự kiện này**, rồi check-in/check-out như QR.

| Có làm | Không làm |
|---|---|
| Khách tự đăng ký khuôn mặt (opt-in) trong trang tài khoản, xem trạng thái, xóa bất cứ lúc nào | Bắt buộc dùng mặt; QR luôn dùng được và là đường dự phòng |
| Check-in và check-out bằng mặt trên trang soát vé hiện có (C07: web + camera, JWT của người quét) | Bảng thiết bị/camera cố định, quét tự động không có người trực |
| Chống giả mạo bằng ảnh/màn hình (liveness thụ động) | Nhận diện người chưa đăng ký mặt, nhận diện trong đám đông |
| Ghi phương thức quét và điểm khớp vào lịch sử quét | Lưu ảnh khuôn mặt (cả lúc đăng ký lẫn ở cổng) |

## 2. Kiến trúc và ranh giới

```
                 ┌────────────── API Gateway :8080 ──────────────┐
Trang tài khoản ─┤ /api/v1/faces/me ──────────────▶ face-service  │ :8087 (Python/FastAPI)
Trang soát vé  ──┤ /api/v1/gate/{check-in|check-out}/face* ─▶ ticket-service :8083
                 └───────────────────────────────────────────────┘
ticket-service ──POST /internal/faces/identify (token client_credentials)──▶ face-service
```

Nguyên tắc:

1. **ticket-service vẫn là nơi duy nhất đổi trạng thái vé.** CAS `ISSUED → CHECKED_IN`, ghi `ticket_scans`, outbox `ticket.checked-in` dùng lại đúng code của luồng QR. Hai cổng (một QR, một mặt) cùng quét một vé thì vẫn chỉ một bên thắng.
2. **face-service chỉ trả lời "ảnh này là user nào trong danh sách ứng viên".** Nó không biết vé, sự kiện, khung giờ.
3. **Danh sách ứng viên do ticket-service đưa**: chủ các vé đang hợp lệ của sự kiện đó (§4). Đây là cách đảm bảo "khuôn mặt thuộc tài khoản có đăng ký sự kiện", đồng thời giảm mạnh xác suất nhận nhầm so với tìm trên toàn bộ user.
4. face-service không gọi service nào khác, nên **không cần Keycloak client mới**. Nó chỉ xác minh JWT: token người dùng cho `/api/v1/faces/me`, token `client_credentials` có `azp = eventhub-ticket-service` cho `/internal/**`. ticket-service dùng lại `ServiceTokenProvider` đang có.
5. Viết bằng **Python** vì model nhận diện/liveness và runtime ONNX ở Python thuận nhất. face-service nằm ở thư mục `face-service/` riêng, có Dockerfile riêng, **không phải module Maven** (root `pom.xml` không đổi).

## 3. Luồng nghiệp vụ

### 3.1 Đăng ký khuôn mặt (enroll)

1. Khách mở **Tài khoản → Khuôn mặt**, đọc nội dung xin đồng ý (§9), tick đồng ý.
2. Frontend mở camera, hướng dẫn nhìn thẳng, chụp **3 khung hình** cách nhau khoảng 300 ms, mỗi khung JPEG cạnh dài 640 px.
3. `POST /api/v1/faces/me` (multipart). face-service xử lý từng khung:
   - phát hiện **đúng một** khuôn mặt, khung mặt ≥ 120 px, không quá mờ, góc nghiêng trong giới hạn;
   - liveness ≥ ngưỡng (§7);
   - trích embedding 512 chiều, chuẩn hóa L2.
4. Ba embedding phải giống nhau (cosine từng cặp ≥ 0.6, chứng tỏ cùng một người). Lấy trung bình, chuẩn hóa lại, mã hóa rồi lưu. Đăng ký lại thì ghi đè.
5. *(Tùy chọn, D5)* So embedding mới với mọi hồ sơ khác; khớp ≥ ngưỡng thì từ chối `FACE_ALREADY_ENROLLED`. Mục đích là một người không đăng ký mặt cho hai tài khoản, tránh mơ hồ ở cổng.
6. Ảnh bị bỏ ngay sau khi trích embedding, không ghi đĩa, không ghi log.

### 3.2 Check-in bằng khuôn mặt

```
FE cổng          ticket-service                                face-service
  │ POST /gate/check-in/face {image, eventId, gateId}
  ├────────────────▶│ 1. authorize(scanner, eventId) + ensureScanWindow  (dùng lại code QR)
  │                 │ 2. candidates = ownerUserId có vé ISSUED của eventId
  │                 │    rỗng → 400 FACE_NOT_MATCHED (không gọi face-service)
  │                 │ 3. POST /internal/faces/identify {image, candidates}
  │                 ├──────────────────────────────────────────────▶│ quality, liveness, embedding,
  │                 │                                               │ so với hồ sơ của candidates
  │                 │◀──────────────── {matched, userId, score, …} ─┤
  │                 │ 4. tickets = vé ISSUED của userId trong eventId
  │                 │    1 vé   → CAS + ticket_scans(method=FACE) + outbox → 200
  │                 │    >1 vé  → 409 FACE_MULTIPLE_TICKETS {matchToken, tickets[]}
  │◀────────────────┤
  │ (nếu >1 vé) nhân viên chọn vé → POST /gate/check-in/face/select {matchToken, ticketId}
```

Bước 4 với nhiều vé: `matchToken` là chuỗi do ticket-service ký HMAC-SHA256, chứa `userId, eventId, gateId, scanType, scannerUserId, exp = now + 60s`. Nhờ vậy bước chọn vé không phải gửi lại ảnh hay nhận diện lại, và ticket-service không phải lưu trạng thái tạm. Gửi lại token trong 60 giây không gây hại vì CAS chặn quét trùng.

### 3.3 Check-out bằng khuôn mặt

Giống 3.2, thay `ISSUED` bằng `CHECKED_IN` ở bước 2 và 4. Endpoint `/gate/check-out/face` và `/gate/check-out/face/select`.

### 3.4 Xóa khuôn mặt

`DELETE /api/v1/faces/me` xóa hồ sơ và ghi một dòng nhật ký đồng ý (không chứa dữ liệu sinh trắc). Từ lúc đó khách chỉ check-in được bằng QR.

## 4. Quy tắc chọn ứng viên và chọn vé

- Ứng viên là `DISTINCT owner_user_id` của vé có `ticket_type.event_id = :eventId` và trạng thái phù hợp (`ISSUED` cho check-in, `CHECKED_IN` cho check-out). Vé `CANCELLED` không bao giờ là ứng viên.
- face-service tự lọc bỏ ứng viên chưa đăng ký mặt. Nếu không còn ai: `matched=false, reason=NO_ENROLLED_CANDIDATE`.
- Khuôn mặt xác định **chủ tài khoản (owner = người mua, C02)**, không phải holder. Một người mua 3 vé thì mặt họ đủ điều kiện cho cả 3 vé. Đề xuất mặc định (D2):
  - **Mỗi lần quét mặt check-in đúng một vé.**
  - Có nhiều vé thì hiện danh sách vé kèm `seatLabel`, hạng vé, `holderName` để nhân viên chọn đúng vé của người đang đứng trước cổng. Cả nhóm đi cùng chủ vé thì quét lần lượt.
  - Người đi cùng không có tài khoản dùng QR như hiện tại.

## 5. API

### 5.1 face-service (public, qua Gateway)

| Method | Path | Quyền | Mô tả |
|---|---|---|---|
| GET | `/api/v1/faces/me` | Người dùng đăng nhập | `{enrolled, enrolledAt, consentVersion, modelVersion}` |
| POST | `/api/v1/faces/me` | Người dùng đăng nhập | Multipart: `images` (1–3 JPEG, mỗi ảnh ≤ 1 MB), `consent=true`, `consentVersion`. Trả 201 `{enrolledAt, modelVersion}` |
| DELETE | `/api/v1/faces/me` | Người dùng đăng nhập | 204; gọi lại khi chưa đăng ký vẫn trả 204 |

`userId` luôn lấy từ `sub` của JWT, không nhận từ body.

### 5.2 face-service (internal)

`POST /internal/faces/identify`, chỉ token `client_credentials` có `azp = eventhub-ticket-service`. Gateway đã chặn `/internal/**`.

Request multipart: `image` (JPEG ≤ 1 MB) và `request` (JSON):

```json
{ "candidateUserIds": ["40000000-0000-4000-8000-000000000001", "…"] }
```

Response 200 (kể cả khi không khớp, vì đây là kết quả nghiệp vụ, không phải lỗi):

```json
{
  "matched": true,
  "userId": "40000000-0000-4000-8000-000000000001",
  "score": 0.6123,
  "secondScore": 0.3011,
  "liveness": 0.97,
  "reason": null,
  "modelVersion": "buffalo_l-2024"
}
```

`reason` khi `matched=false`: `NO_FACE`, `MULTIPLE_FACES`, `LOW_QUALITY`, `LIVENESS_FAILED`, `NO_ENROLLED_CANDIDATE`, `BELOW_THRESHOLD`, `AMBIGUOUS`. Giới hạn 50 000 ứng viên mỗi request; vượt thì 400.

### 5.3 ticket-service (public, qua Gateway)

| Method | Path | Body | Trả về |
|---|---|---|---|
| POST | `/api/v1/gate/check-in/face` | Multipart `image`, `eventId`, `gateId` | 200 `GateScanResponse` mở rộng, hoặc 409 `FACE_MULTIPLE_TICKETS` |
| POST | `/api/v1/gate/check-in/face/select` | JSON `{matchToken, ticketId}` | 200 `GateScanResponse` mở rộng |
| POST | `/api/v1/gate/check-out/face` | như check-in | như check-in |
| POST | `/api/v1/gate/check-out/face/select` | như check-in | như check-in |

`GateScanResponse` thêm field (không phá client QR cũ): `scanMethod` (`QR`/`FACE`), `seatLabel`, `holderName`. Cổng hiển thị ghế và tên để nhân viên đối chiếu bằng mắt.

Body lỗi `FACE_MULTIPLE_TICKETS` theo tiền lệ `SEAT_TAKEN` kèm `takenSeatIds`:

```json
{
  "code": "FACE_MULTIPLE_TICKETS",
  "message": "Account has several tickets for this event",
  "matchToken": "eyJ1c2VySWQiOi…",
  "tickets": [
    {"ticketId": "…", "ticketTypeName": "VIP", "seatLabel": "A-03", "holderName": "Nguyễn Văn A"},
    {"ticketId": "…", "ticketTypeName": "VIP", "seatLabel": "A-04", "holderName": "Trần Thị B"}
  ]
}
```

`ErrorResponse` của Ticket hiện là record có sẵn field riêng `takenSeatIds`. Thêm hai field nullable `matchToken` và `tickets` theo cùng cách, chỉ có giá trị khi `code = FACE_MULTIPLE_TICKETS`. `BusinessException` thêm constructor tương ứng.

### 5.4 Mã lỗi mới

| Code | HTTP | Service | Khi nào |
|---|---|---|---|
| `FACE_IMAGE_INVALID` | 400 | Ticket, Face | Không có mặt, nhiều mặt, mặt quá nhỏ/mờ, ảnh sai định dạng hoặc quá lớn |
| `FACE_LIVENESS_FAILED` | 400 | Ticket, Face | Nghi ảnh in/màn hình |
| `FACE_NOT_MATCHED` | 400 | Ticket | Không khớp ứng viên nào, hoặc không đủ chắc chắn (`BELOW_THRESHOLD`, `AMBIGUOUS`, `NO_ENROLLED_CANDIDATE`). Cùng nhóm với `INVALID_QR` |
| `FACE_MULTIPLE_TICKETS` | 409 | Ticket | Có nhiều vé hợp lệ, cần chọn (§5.3) |
| `FACE_MATCH_TOKEN_INVALID` | 400 | Ticket | Token sai chữ ký, hết hạn, khác người quét/sự kiện/loại quét, hoặc `ticketId` không thuộc user đó |
| `FACE_SERVICE_UNAVAILABLE` | 503 | Ticket | face-service timeout/5xx. Không bao giờ đổi thành `FACE_NOT_MATCHED` |
| `FACE_CONSENT_REQUIRED` | 400 | Face | Thiếu `consent=true` hoặc `consentVersion` không phải phiên bản hiện hành |
| `FACE_ALREADY_ENROLLED` | 409 | Face | Mặt đã thuộc tài khoản khác (chỉ khi bật D5) |

Ticket chuyển lý do từ face-service sang mã lỗi: `NO_FACE`/`MULTIPLE_FACES`/`LOW_QUALITY` → `FACE_IMAGE_INVALID`; `LIVENESS_FAILED` → `FACE_LIVENESS_FAILED`; các lý do còn lại → `FACE_NOT_MATCHED`. Không trả về `score` hay `userId` khi không khớp, để người quét không dò được ai có vé.

## 6. Thay đổi trong ticket-service

### 6.1 Service

Tách `GateServiceImpl.scan` thành các bước dùng chung, để luồng QR và luồng mặt đi qua **cùng một** đoạn CAS và outbox:

| Method (đề xuất) | Nội dung |
|---|---|
| `authorizeAndCheckWindow(Actor, UUID eventId): InternalEventResponse` | Phần đầu của `scan` hiện tại: kiểm tra owner ORGANIZER và `ensureScanWindow` |
| `transition(Ticket, UUID gateId, ScanType, ScanMethod, BigDecimal matchScore): GateScanResponse` | Phần `tx.execute` hiện tại, thêm hai cột mới vào `TicketScan` |
| `scan(Actor, GateScanRequest, ScanType)` | Luồng QR: giữ hành vi cũ, gọi hai method trên |
| `FaceGateService.scanByFace(Actor, UUID eventId, UUID gateId, byte[] image, ScanType)` (mới) | Luồng §3.2 |
| `FaceGateService.selectTicket(Actor, String matchToken, UUID ticketId, ScanType)` (mới) | Xác minh token, kiểm vé thuộc `userId` + `eventId` + đúng trạng thái, rồi `transition` |

Thứ tự kiểm tra giữ như QR: **quyền trên sự kiện trước, rồi mới nhận diện**. Organizer khác không dùng được endpoint mặt để dò ai có vé ở sự kiện người khác.

### 6.2 Repository

| Method | Câu truy vấn |
|---|---|
| `TicketRepository.findOwnerIdsByEventAndStatus(UUID eventId, TicketStatus status): List<UUID>` | `SELECT DISTINCT t.ownerUserId FROM Ticket t WHERE t.ticketType.eventId = :eventId AND t.status = :status` |
| `TicketRepository.findByOwnerEventAndStatus(UUID ownerUserId, UUID eventId, TicketStatus status): List<Ticket>` | Vé của user trong sự kiện, sắp theo `seatLabel` |

Cần index `tickets(ticket_type_id, status, owner_user_id)`. Kiểm `EXPLAIN` với dữ liệu seed trước khi thêm.

### 6.3 Client và cấu hình

- `FaceClient.identify(byte[] image, List<UUID> candidates)`: `RestClient` multipart, connect timeout 2s, read timeout 4s, dùng `ServiceTokenProvider`; nhận 401 thì `invalidate()` rồi thử lại một lần như `EventClient`.
- Cấu hình mới: `eventhub.face.base-url` (`FACE_SERVICE_URL`), `eventhub.face.match-token-secret` (`FACE_MATCH_TOKEN_SECRET`, ≥ 32 byte), `eventhub.face.match-token-ttl` (mặc định `PT60S`), `spring.servlet.multipart.max-file-size: 1MB`.
- `eventhub.face.enabled` (mặc định `true`, tắt bằng `EVENTHUB_FACE_ENABLED=false`): tắt thì endpoint mặt trả 404; frontend ẩn nút bằng `NEXT_PUBLIC_FACE_CHECKIN=false`. Không ảnh hưởng QR.

### 6.4 Migration `V3__face_scan.sql`

```sql
ALTER TABLE ticket_scans
  ADD COLUMN scan_method VARCHAR(10) NOT NULL DEFAULT 'QR',
  ADD COLUMN match_score DECIMAL(5,4) NULL,
  ADD CONSTRAINT chk_scan_method CHECK (scan_method IN ('QR','FACE'));
```

Thêm enum `ScanMethod { QR, FACE }` ở `com.eventhub.ticket.common` (theo quy ước package). Cập nhật DDL tham chiếu `docs/database/ticket-service/init.sql` rồi chạy `node docs/database/render-erd.mjs` để sinh lại ERD.

### 6.5 Kafka

Giai đoạn đầu **không đổi** payload `ticket.checked-in/out`: Analytics đếm người có mặt, không cần biết quét bằng gì. Nếu sau này cần thống kê tỉ lệ QR/mặt thì thêm field tùy chọn `scanMethod`, nhưng phải kiểm `EventDecoder` của Analytics bỏ qua field lạ trước khi thêm.

### 6.6 Gateway

Thêm vào predicate route `ticket-service`: `/api/v1/gate/check-in/face`, `/api/v1/gate/check-in/face/select`, `/api/v1/gate/check-out/face`, `/api/v1/gate/check-out/face/select`. Thêm route mới `face-service` → `${FACE_SERVICE_URI:http://localhost:8087}` với `Path=/api/v1/faces/me`. Kiểm giới hạn kích thước body của Gateway cho phép multipart 3 MB (enroll 3 ảnh).

## 7. Nhận diện: model, ngưỡng, hiệu năng

### 7.1 Model

| Bước | Đề xuất cho đồ án | Ghi chú |
|---|---|---|
| Phát hiện mặt + 5 điểm mốc | SCRFD (trong gói InsightFace `buffalo_l`) | ONNX, chạy CPU |
| Embedding | ArcFace ResNet50 `w600k_r50` (cùng gói) | 512 chiều, cosine similarity |
| Liveness thụ động | MiniFASNet (Silent-Face-Anti-Spoofing), ONNX | Một khung hình, không bắt người dùng làm động tác |

**Giấy phép:** model pretrained của InsightFace chỉ được dùng **phi thương mại / nghiên cứu**. Dùng cho đồ án thì được; nếu EventHub thành sản phẩm thương mại phải mua license hoặc đổi model. Vì vậy mỗi embedding lưu kèm `model_version`. Embedding của hai model khác nhau **không so được với nhau**, nên khi đổi model phải yêu cầu khách đăng ký lại; hồ sơ khác `model_version` hiện hành bị coi như chưa đăng ký.

Model được tải lúc build Docker image, kiểm SHA-256 cố định trong Dockerfile, không tải lúc chạy.

### 7.2 Quy tắc khớp

Gọi `s1`, `s2` là cosine similarity cao nhất và cao nhì giữa ảnh cổng và hồ sơ của các ứng viên.

```
matched  ⇔  liveness ≥ T_live  ∧  s1 ≥ T_match  ∧  (s1 − s2) ≥ T_margin
```

| Tham số | Giá trị hiện tại (trước: khởi đầu) | Cấu hình |
|---|---|---|
| `T_match` | 0.40 (0.45) | `FACE_MATCH_THRESHOLD` |
| `T_margin` | 0.06 (0.08) | `FACE_MATCH_MARGIN` |
| `T_live` | 0.60 (0.90) | `FACE_LIVENESS_THRESHOLD` |
| Cỡ mặt tối thiểu | 80 px (100 px) | `FACE_MIN_SIZE` |

Hạ ngưỡng ngày 2026-12-13 vì camera thật quá khó: MiniFASNet chấm mặt thật trên ảnh mẫu chỉ 0,83–0,87 ở nhiều người (dưới 0,90), trong khi ảnh dán lên nền phẳng ~0,01; bản gốc Silent-Face-Anti-Spoofing coi là thật khi lớp "thật" có xác suất cao nhất, lỏng hơn 0,90 nhiều. Embedding dùng thêm ảnh lật ngang (flip TTA), cùng người trên ảnh mẫu 0,92–0,99, khác người ≤ 0,23, nên 0,40 vẫn còn biên rộng. Đo lại trên camera thật bằng `face-service/tools/calibrate.py` (in FAR/FRR theo từng ngưỡng và ngưỡng gợi ý); log `identify` của face-service ghi `score`, `second`, `liveness` của mỗi lần quét để xem vì sao không khớp.

Các số trên chỉ là điểm xuất phát. Trước khi bật, phải **hiệu chỉnh** trên bộ ảnh tự thu (≥ 20 người × 5 ảnh, nhiều điều kiện ánh sáng): chọn `T_match` sao cho tỉ lệ nhận nhầm người (FAR) ≈ 0 trên bộ thử, chấp nhận tỉ lệ từ chối đúng người (FRR) cao hơn. Nguyên tắc: **từ chối nhầm thì khách dùng QR; nhận nhầm thì người khác vào bằng vé của mình**, nên luôn ưu tiên giảm nhận nhầm.

### 7.3 Hiệu năng

- Một request ở cổng: phát hiện + liveness + embedding khoảng 100–200 ms trên CPU; so 10 000 ứng viên là một phép nhân ma trận 10 000×512, dưới 5 ms.
- face-service nạp **toàn bộ embedding đang hiệu lực vào RAM** lúc khởi động (`dict userId → vector`), cập nhật khi enroll/xóa. 100 000 hồ sơ ≈ 200 MB. Chỉ chạy **một instance**; muốn nhiều instance thì cần cơ chế đồng bộ cache (ngoài phạm vi).
- Ticket gửi danh sách ứng viên mỗi request: 10 000 UUID ≈ 370 KB, chấp nhận được. Sự kiện lớn hơn nhiều thì tối ưu sau bằng cache ứng viên theo `eventId` ở face-service.
- Mục tiêu: p95 toàn request cổng ≤ 1.5 s.

## 8. Dữ liệu face-service

Database `eventhub_face` (MySQL, container `face-db`), migration bằng file SQL đánh số chạy lúc khởi động (hoặc Alembic), UUID `CHAR(36)` theo quy ước chung.

```sql
CREATE TABLE face_profiles (
  user_id          CHAR(36)       PRIMARY KEY,
  embedding_enc    VARBINARY(2100) NOT NULL,  -- AES-256-GCM(nonce 12 + 2048 byte float32 + tag 16)
  model_version    VARCHAR(50)    NOT NULL,
  quality_score    DECIMAL(5,4)   NOT NULL,
  consent_version  VARCHAR(20)    NOT NULL,
  consented_at     TIMESTAMP      NOT NULL,
  enrolled_at      TIMESTAMP      NOT NULL,
  updated_at       TIMESTAMP      NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE face_consent_log (
  id               CHAR(36)    PRIMARY KEY,
  user_id          CHAR(36)    NOT NULL,
  action           VARCHAR(20) NOT NULL,      -- ENROLL, RE_ENROLL, DELETE
  consent_version  VARCHAR(20) NULL,
  occurred_at      TIMESTAMP   NOT NULL,
  CHECK (action IN ('ENROLL','RE_ENROLL','DELETE')),
  INDEX idx_consent_user (user_id, occurred_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

- Khóa mã hóa `FACE_EMBEDDING_KEY` (32 byte, base64) chỉ nằm trong biến môi trường. Mất khóa thì mọi người phải đăng ký lại; đây là đánh đổi chấp nhận được.
- `face_consent_log` không chứa dữ liệu sinh trắc, dùng làm bằng chứng đã xin đồng ý và đã xóa.
- Không có FK sang DB khác; `user_id` là `sub` Keycloak, theo quy ước "không JOIN xuyên DB".

## 9. Bảo mật và dữ liệu cá nhân

Dữ liệu sinh trắc học là **dữ liệu cá nhân nhạy cảm** theo Nghị định 13/2023/NĐ-CP và Luật Bảo vệ dữ liệu cá nhân 2025 (hiệu lực 2026). Khi viết báo cáo, đối chiếu lại điều khoản cụ thể của văn bản gốc. Thiết kế đáp ứng như sau:

| Yêu cầu | Cách làm |
|---|---|
| Đồng ý rõ ràng, tách riêng | Màn hình riêng, checkbox không tick sẵn, nêu mục đích (chỉ để check-in sự kiện EventHub), dữ liệu lưu (embedding đã mã hóa, không lưu ảnh), cách xóa. Lưu `consent_version`; đổi nội dung thì tăng phiên bản và bắt đồng ý lại |
| Tối thiểu dữ liệu | Không lưu ảnh; embedding mã hóa khi lưu; ảnh ở cổng chỉ nằm trong RAM trong một request |
| Quyền xóa | `DELETE /api/v1/faces/me` có hiệu lực ngay (xóa khỏi DB và cache RAM) |
| Không lộ qua log | Không log ảnh, embedding, `matchToken`; log chỉ ghi `requestId`, kết quả `matched`, `reason`, thời gian xử lý. `userId` chỉ ghi khi khớp |
| Phân quyền | Endpoint mặt ở cổng cùng quyền như QR (owner ORGANIZER/ADMIN, kiểm trước khi nhận diện); `/internal/faces/identify` chỉ nhận `azp = eventhub-ticket-service` |
| Chống dò | Không khớp thì không trả `score`/`userId`; giới hạn tần suất theo người quét (ví dụ 30 request/phút) ở Gateway hoặc ticket-service |

Các mối đe dọa và cách giảm:

| Đe dọa | Giảm thiểu |
|---|---|
| Giơ ảnh in hoặc màn hình điện thoại có mặt chủ vé | Liveness thụ động ở cả enroll và cổng; nhân viên có mặt tại cổng |
| Người giống nhau / anh em sinh đôi cùng có vé một sự kiện | Luật khoảng cách `T_margin`; mơ hồ thì từ chối, dùng QR |
| Người giống chủ vé nhưng không có vé | Chỉ so với ứng viên của sự kiện; `T_match` hiệu chỉnh theo FAR ≈ 0; cổng hiện `holderName` + ghế để đối chiếu |
| Đăng ký mặt người khác vào tài khoản mình | Liveness khi enroll buộc người thật đứng trước camera; tùy chọn D5 chặn một mặt nhiều tài khoản |
| face-service sập | Ticket trả 503 `FACE_SERVICE_UNAVAILABLE`, frontend gợi ý chuyển QR; QR không phụ thuộc face-service |

## 10. Frontend

**Trang tài khoản → mục "Khuôn mặt"** (mới, trong `front-end/src/app/(customer)/profile`):
- Chưa đăng ký: nội dung xin đồng ý + nút "Đăng ký khuôn mặt" → khung camera có khung oval hướng dẫn → tự chụp 3 khung khi đã phát hiện mặt ổn định (giai đoạn đầu chụp theo nút bấm; phát hiện mặt trong trình duyệt bằng MediaPipe Face Detection là F3).
- Đã đăng ký: ngày đăng ký, nút "Đăng ký lại", nút "Xóa dữ liệu khuôn mặt" (hộp thoại xác nhận).
- Lỗi: hiện hướng dẫn theo code (`FACE_IMAGE_INVALID` → "Đứng nơi đủ sáng, nhìn thẳng camera"; `FACE_LIVENESS_FAILED` → "Không dùng ảnh chụp hoặc màn hình").

**Trang soát vé** (`organizer.tsx`, khu vực `scan`):
- Thêm công tắc **QR | Khuôn mặt** cạnh lựa chọn check-in/check-out; ẩn khi `eventhub.face.enabled=false`.
- Chế độ mặt dùng lại luồng camera của `qr-scanner.tsx` (`getUserMedia`), nhưng thay giải mã jsQR bằng nút "Quét" (F1) hoặc tự chụp khi có mặt ổn định (F3). Ảnh gửi: JPEG cạnh dài 640 px, chất lượng 0.85.
- Kết quả dùng lại ô kết quả lớn + âm báo (`gateFeedback`) hiện có, thêm ghế và `holderName`.
- `FACE_MULTIPLE_TICKETS`: hộp chọn vé, đếm ngược 60 giây theo hạn `matchToken`.
- `FACE_SERVICE_UNAVAILABLE` / `FACE_NOT_MATCHED`: nút "Chuyển sang QR" ngay trong ô kết quả.
- Thêm vào `ticketApi`: `scanFace(action, {image, eventId, gateId})`, `selectFaceTicket(action, {matchToken, ticketId})`; thêm `faceApi`: `getMine`, `enroll`, `remove`.

## 11. Triển khai và vận hành

| Thành phần | Nội dung |
|---|---|
| `face-service/` | Python 3.11, FastAPI + uvicorn, `insightface`, `onnxruntime` (CPU), `opencv-python-headless`, `numpy`, `SQLAlchemy` + `PyMySQL`, `PyJWT` (JWKS Keycloak), `cryptography`. Dockerfile nhiều stage, model nằm trong image |
| docker-compose | Thêm `face-db` (MySQL, healthcheck như các DB khác) và `face-service` (`8087:8080`, phụ thuộc `face-db`, `keycloak`), giới hạn RAM 1.5 GB |
| Biến môi trường face-service | `DB_HOST/DB_NAME=eventhub_face`, `KEYCLOAK_ISSUER`, `KEYCLOAK_JWKS_URI`, `INTERNAL_CLIENTS=eventhub-ticket-service`, `FACE_EMBEDDING_KEY`, `FACE_CONSENT_VERSION`, các ngưỡng §7.2 |
| ticket-service | `FACE_SERVICE_URL=http://face-service:8080`, `FACE_MATCH_TOKEN_SECRET`, `EVENTHUB_FACE_ENABLED` |
| api-gateway | `FACE_SERVICE_URI`, route §6.6 |
| Healthcheck | `GET /health` (DB + model đã nạp); ticket-service không phụ thuộc health của face-service để khởi động |
| Chỉ số nên ghi | Số request mặt theo `reason`, tỉ lệ khớp, thời gian xử lý p50/p95, số lần chuyển sang QR sau khi mặt thất bại |

Cập nhật tài liệu cùng lúc với code: `services.md` (mục face-service), `docs/api/face-service-openapi.yaml` (mới) và `ticket-service-openapi.yaml`, `docs/database/face-service/`, `docs/local-development.md`, `Docker.md`.

## 12. Lộ trình

| Giai đoạn | Việc | Xong khi |
|---|---|---|
| **F1 — chạy được** | face-service: enroll/get/delete, identify (chưa liveness), lưu embedding mã hóa. Ticket: V2 migration, tách `GateServiceImpl`, `FaceGateService`, endpoint `/face` (chưa có `select`: nhiều vé thì check-in vé đầu tiên theo `seatLabel`). Gateway route, compose. FE: mục Khuôn mặt + công tắc QR/Mặt với nút "Quét" | Demo: đăng ký mặt → mua vé → quét mặt ở cổng → vé CHECKED_IN, Analytics tăng người có mặt; QR vẫn hoạt động như cũ |
| **F2 — an toàn** | Liveness MiniFASNet, luật `T_margin`, `matchToken` + endpoint `select` + hộp chọn vé, mã lỗi đầy đủ, giới hạn tần suất, hiệu chỉnh ngưỡng trên bộ ảnh tự thu | Ảnh in/màn hình bị từ chối; người có nhiều vé chọn được đúng vé; có bảng FAR/FRR cho báo cáo |
| **F3 — dễ dùng** | MediaPipe phát hiện mặt trong trình duyệt, tự chụp khi mặt ổn định, kiểm tra chất lượng trước khi gửi; enroll 3 khung | Không cần bấm nút ở cổng; ít request bị `FACE_IMAGE_INVALID` |
| **F4 — hoàn thiện** | Màn hình đồng ý có phiên bản, nhật ký đồng ý, D5 chặn trùng mặt, chỉ số vận hành, tài liệu OpenAPI/ERD | Đủ nội dung cho chương "bảo vệ dữ liệu cá nhân" trong báo cáo |

## 13. Quyết định cần chủ dự án chốt

| Mã | Câu hỏi | Đề xuất |
|---|---|---|
| D1 | Có làm tính năng này trong giai đoạn đồ án không, hay ghi là hướng phát triển (như C22)? | Làm F1–F2; F3–F4 làm nếu còn thời gian |
| D2 | Chủ vé có nhiều vé: một lần quét mặt check-in một vé hay cả nhóm? | Một vé mỗi lần, nhân viên chọn vé (§4) |
| D3 | Ngôn ngữ face-service | Python/FastAPI (§2); service Java gọi model ONNX cũng được nhưng tốn công hơn nhiều |
| D4 | Model InsightFace giấy phép phi thương mại | Chấp nhận cho đồ án, ghi rõ trong báo cáo và lưu `model_version` để đổi model sau |
| D5 | Chặn một khuôn mặt đăng ký cho nhiều tài khoản? | Có, ở F4 |
| D6 | Check-out bằng mặt có cần không? | Có; chi phí thêm rất nhỏ vì dùng chung luồng |
| D7 | Lưu khuôn mặt bao lâu khi không dùng? | Không tự xóa ở giai đoạn này; ghi "xóa sau 12 tháng không dùng" là hướng phát triển |

## 14. Kiểm tra thủ công

Theo quy ước hiện hành (không thêm file test), kiểm bằng script HTTP và thao tác trên trang:

1. Đăng ký mặt hợp lệ → `GET /faces/me` trả `enrolled=true`; DB chỉ có embedding mã hóa, không có ảnh.
2. Đăng ký với ảnh không có mặt / hai mặt / ảnh từ màn hình điện thoại → lần lượt `FACE_IMAGE_INVALID`, `FACE_IMAGE_INVALID`, `FACE_LIVENESS_FAILED` (F2).
3. Khách có một vé ISSUED, quét mặt trong khung giờ → 200, `scanMethod=FACE`, `ticket_scans.match_score` có giá trị, outbox `ticket.checked-in` được phát.
4. Cùng khách quét lại → `FACE_NOT_MATCHED` (không còn vé ISSUED). Quét QR của vé đó → `INVALID_TICKET_STATE`.
5. Khách có vé sự kiện A, quét ở cổng sự kiện B → `FACE_NOT_MATCHED`.
6. Khách đã đăng ký mặt nhưng không mua vé → `FACE_NOT_MATCHED`; Ticket không gọi face-service nếu sự kiện không có vé ISSUED nào.
7. Organizer sự kiện khác gọi endpoint mặt → 403 `FORBIDDEN_NOT_OWNER`, face-service không nhận request nào.
8. Ngoài khung giờ → `SCAN_OUTSIDE_EVENT_TIME`, face-service không nhận request nào.
9. Khách có 3 vé → `FACE_MULTIPLE_TICKETS`; chọn một vé → 200; dùng `matchToken` sau 60 giây → `FACE_MATCH_TOKEN_INVALID`; dùng token cho `ticketId` của người khác → `FACE_MATCH_TOKEN_INVALID`.
10. Một cổng quét mặt, một cổng quét QR cùng vé cùng lúc → chỉ một bên thành công.
11. Tắt face-service → `FACE_SERVICE_UNAVAILABLE`; quét QR vẫn bình thường.
12. Xóa mặt → quét mặt ở cổng `FACE_NOT_MATCHED` ngay lập tức (cache RAM đã xóa).
13. Log của ticket-service, face-service và Gateway không có ảnh, embedding hay `matchToken`.

## 15. Trạng thái triển khai (2026-12-10)

Chủ dự án đồng ý các đề xuất D1–D7 ở §13. Code nằm ở `face-service/`, `ticket-service`, `api-gateway`, `docker-compose.yml`, `front-end`.

| Mục | Trạng thái |
|---|---|
| face-service | Đã code: FastAPI, ONNX Runtime CPU tự cài SCRFD + ArcFace (không dùng gói `insightface` để khỏi biên dịch C++), liveness MiniFASNet chuyển sang ONNX lúc build image, MySQL `eventhub_face` (migration `face-service/migrations`), embedding mã hóa AES-256-GCM với AAD là `user_id`, cache RAM một instance |
| Đăng ký mặt | Đã code 1–5 ảnh (frontend chụp 5 khung cách nhau 250 ms; từ 3 khung trở lên chỉ cần 2 khung đạt, khung nhòe/chớp mắt/liveness thấp bị bỏ), kiểm cùng một người, liveness, chặn một mặt nhiều tài khoản (D5, bật bằng `FACE_DUPLICATE_CHECK`), nhật ký đồng ý |
| Ticket | Đã code: Flyway `V3__face_scan.sql`, `GateScanSupport` dùng chung cho QR và mặt, `FaceGateService`, `FaceClient`, `FaceMatchTokens`, 4 endpoint `/gate/*/face*`, giới hạn 30 lần/phút mỗi người quét, cờ `eventhub.face.enabled` |
| Gateway | Đã thêm route `face-service` và 4 đường quét mặt vào route `ticket-service`, luật quyền tương ứng |
| Frontend | Đã code: mục "Check-in bằng khuôn mặt" ở trang tài khoản (chỉ CUSTOMER), công tắc "Mã QR / Khuôn mặt" ở trang soát vé, hộp chọn vé khi nhiều vé, nút chuyển sang QR khi thất bại. Bật mặc định, tắt bằng `NEXT_PUBLIC_FACE_CHECKIN=false` |
| Phát hiện mặt trong trình duyệt (F3) | Đã code 2026-12-11: MediaPipe BlazeFace (`@mediapipe/tasks-vision`), WASM chép vào `public/mediapipe/wasm` bằng `scripts/copy-mediapipe.mjs` (predev/prebuild), model `blaze_face_short_range.tflite` nằm sẵn trong `public/mediapipe`, không qua CDN. Hiện gợi ý (chưa thấy mặt, lại gần, vào giữa, chỉ một người); ở trang soát vé tự chụp khi mặt đạt yêu cầu ~0,6 giây, rồi chờ người đó rời khung hình hoặc 6 giây. Tải lỗi thì vẫn dùng nút bấm |
| Chạy thử 2026-12-11 | Image face-service build được (model đúng SHA-256, MiniFASNet xuất ONNX), ticket-service chạy Flyway V2. Trên ảnh mẫu `t1.jpg` của InsightFace: cùng người cosine 0,97–1,00, khác người −0,10–0,20, cách xa ngưỡng 0,45. Liveness chặn ảnh dán lên nền xám phẳng (0,21) và chấm ảnh chụp lại thường 0,83–1,00. Lần chạy API đầu (18/34 đạt, phần lớn do ảnh thử) tìm ra 2 lỗi đã sửa: migration tách `;` cả trong comment, thiếu trường `consent` trả `VALIDATION_ERROR` thay vì `FACE_CONSENT_REQUIRED`. Lần chạy lại: **35/35 đạt** bằng `face-service/tests/e2e/run.mjs` (đăng ký và các lỗi đăng ký, chặn một mặt hai tài khoản, check-in/check-out bằng mặt, nhiều vé và token chọn vé, QR song song, liveness, xóa mặt, face-service dừng; kiểm `ticket_scans`, `face_profiles`, outbox). Giao diện: mục khuôn mặt ở trang tài khoản và công tắc QR/Khuôn mặt ở trang soát vé hiện đúng, báo đúng khi chưa có quyền camera; MediaPipe trong trình duyệt nhận đúng 1 mặt/2 mặt/không mặt trên ảnh tĩnh, 20–60 ms mỗi khung. **Chưa thử với camera thật** (trình duyệt kiểm thử chặn camera) |
| Chưa làm | Thử với camera thật trên điện thoại/laptop; hiệu chỉnh ngưỡng trên bộ ảnh thật và bảng FAR/FRR; chỉ số vận hành (F4); trường `scanMethod` trong Kafka (§6.5, cố ý chưa đổi) |

Khác với bản thiết kế ở trên:

- Bước 3.2 kiểm quyền + khung giờ trước khi lấy ứng viên, đúng như thiết kế; thêm bước giới hạn tần suất trước cả kiểm quyền.
- Model tải lúc build bằng `face-service/tools/fetch.py` (Python thuần, không cần apt/curl/git trong image), **đã ghim SHA-256** như §7.1: `buffalo_l.zip` v0.7 `80ffe37d…b0ca2f`, zip repo Silent-Face-Anti-Spoofing ở commit `b6d5f04` `801e5afc…131474`. Sai mã băm thì dừng build.
- Ngưỡng hạ còn `T_match` 0.40, `T_margin` 0.06, `T_live` 0.60 (§7.2), **chưa hiệu chỉnh trên camera thật**.
