# Danh mục service EventHub — sau đối chiếu BC_32_V2

Cập nhật 2026-10-27. Đây là thiết kế mục tiêu, mã nguồn hiện là scaffold. [Quyết định nguồn](docs/architecture/source-decisions.md), [database](docs/database/README.md), [câu hỏi còn mở](docs/project-clarifications.md).

Kế hoạch triển khai chi tiết ngày 2026-10-28: [docs/plans](docs/plans/README.md), gồm từng hàm service/repository, API, transaction, worker, migration và test cho cả sáu service.

Bổ sung 2026-10-31: [plan API Gateway](docs/plans/api-gateway.md) và [tài liệu nhập môn có sơ đồ luồng](docs/architecture/api-gateway.md). Gateway đã triển khai ngày 2026-11-24 (route, JWT, CORS, X-Request-Id; không dùng DB), xem plan §10.

Public API có prefix /api/v1 ở server URL OpenAPI; /internal/** là đường trực tiếp service, WS /ws/dashboard là ngoại lệ có route Gateway riêng. UUID cho mọi PK/tham chiếu bảng. Không FK/JOIN xuyên DB.

API có phân trang dùng `Pageable` (query `page`, `size`, `sort`) và trả `Page<ResponseDTO>`. Page từ 0, size mặc định 20/tối đa 100; JSON gồm `content` và `page` (size, number, totalElements, totalPages) theo cấu hình Spring Data `via-dto`. Notification đã áp dụng; Event/Order dùng cùng quy ước khi triển khai. Các API trả array giữ hợp đồng hiện tại.

## auth-service

Đã chốt giữ UI/API tài khoản riêng, Auth gọi Keycloak. Identity, credentials, session, token và role thuộc Keycloak; không tự ký JWT hoặc tạo password_hash/refresh_tokens local. eventhub_auth chỉ là datasource scaffold, profile DB chỉ bổ sung nếu có nhu cầu nghiệp vụ riêng.

Role CUSTOMER/ORGANIZER/ADMIN và ACTIVE/LOCKED trong DTO là mapping ứng dụng. Grant flow, role/sub mapping, quyền gọi Admin API/service account, TTL và S2S cần cấu hình; không tự bật password grant hoặc cho rằng khóa user làm mọi JWT mất hiệu lực ngay.

[Auth API](docs/api/auth-service-openapi.yaml), [database identity](docs/database/auth-service/README.md). Các shape login/password là draft tùy cơ chế Keycloak, không phải code đã có.

| Method | Đường dẫn (chưa gồm /api/v1) | Mục đích | Kiến trúc |
|---|---|---|---|
| POST | `/auth/register` | AUTH-UC01 Đăng ký | Facade Auth → Keycloak |
| POST | `/auth/login` | AUTH-UC02 Đăng nhập | Facade Auth → Keycloak |
| POST | `/auth/refresh` | AUTH-UC03 Refresh token (rotation) | Facade Auth → Keycloak |
| POST | `/auth/logout` | AUTH-UC04 Đăng xuất | Facade Auth → Keycloak |
| GET | `/auth/me` | AUTH-UC05 Thông tin tài khoản hiện tại | Facade Auth → Keycloak |
| POST | `/auth/change-password` | AUTH-UC06 Đổi mật khẩu (user tự đổi) | Facade Auth → Keycloak |
| POST | `/auth/forgot-password` | AUTH-UC10 Yêu cầu reset mật khẩu | Facade Auth → Keycloak |
| POST | `/auth/reset-password` | AUTH-UC11 Đặt lại mật khẩu bằng token | Facade Auth → Keycloak |
| POST | `/auth/verify-email` | AUTH-UC12 Xác thực email | Facade Auth → Keycloak |
| POST | `/auth/resend-verification` | AUTH-UC13 Gửi lại email xác thực | Facade Auth → Keycloak |
| GET | `/auth/me/sessions` | AUTH-UC14 Xem session của mình | Facade Auth → Keycloak |
| DELETE | `/auth/me/sessions/{sessionId}` | AUTH-UC15 Revoke một session của mình | Facade Auth → Keycloak |
| GET | `/admin/users` | AUTH-UC07 Danh sách user (phân trang, tìm kiếm, lọc) | Facade Auth → Keycloak |
| GET | `/admin/users/{userId}` | AUTH-UC08 Xem chi tiết user | Facade Auth → Keycloak |
| PATCH | `/admin/users/{userId}/lock` | AUTH-UC09 Khóa tài khoản | Facade Auth → Keycloak |
| PATCH | `/admin/users/{userId}/unlock` | AUTH-UC10 Mở khóa tài khoản | Facade Auth → Keycloak |
| PATCH | `/admin/users/{userId}/role` | AUTH-UC11 Gán / chuyển role | Facade Auth → Keycloak |
| POST | `/admin/users/{userId}/reset-password` | AUTH-UC12 Reset mật khẩu bởi admin | Facade Auth → Keycloak |
| GET | `/admin/users/{userId}/sessions` | AUTH-UC13 Xem session của user | Facade Auth → Keycloak |
| DELETE | `/admin/users/{userId}/sessions` | AUTH-UC14 Revoke tất cả session của user | Facade Auth → Keycloak |

## event-service

Database: eventhub_event. Nguồn: Bảng 2.3–2.4, Hình 2.36–2.43.

Chỉ owner ORGANIZER được sửa/submit/publish/close; ADMIN review. Chỉ DRAFT/REJECTED được sửa, sửa REJECTED đưa về DRAFT. Public chỉ PUBLISHED. CLOSED ngừng bán, không tự hủy vé. C03 chốt một địa điểm: text cấu hình chung hiển thị trong email QR, chưa cần thêm venue/location vào Event. C08 cho cấu hình Ticket sau tạo Event, quota 0 hợp lệ; submit không cần đủ ba hạng, publish cần ít nhất một hạng ACTIVE có total_quota > 0. review_reason lưu lý do review.

**Trạng thái:** DRAFT → SUBMITTED → APPROVED → PUBLISHED → CLOSED; SUBMITTED → REJECTED → DRAFT khi sửa.

Schema/kiểu/NULL/unique: [DDL tham chiếu](docs/database/event-service/init.sql) (nguồn chuẩn là Flyway [`V1__init.sql`](event-service/src/main/resources/db/migration/V1__init.sql), Hibernate chỉ validate), [ERD](docs/database/event-service/erd.md), [từ điển cột](docs/database/event-service/fields.md). OpenAPI: [event](docs/api/event-service-openapi.yaml).

| Method | Đường dẫn (chưa gồm prefix public) | Mục đích | Trạng thái |
|---|---|---|---|
| POST | `/events` | EVT-01 Tạo Event (DRAFT) | Mục tiêu V2 |
| GET | `/events` | EVT-07 Tìm kiếm Event (public) | Mục tiêu V2 |
| GET | `/events/{id}` | EVT-08 Xem chi tiết Event (public) | Mục tiêu V2 |
| PUT | `/events/{id}` | EVT-02 Cập nhật Event | Mục tiêu V2 |
| POST | `/events/{id}/submit` | EVT-03 Nộp duyệt | Mục tiêu V2 |
| POST | `/events/{id}/publish` | EVT-05 Publish Event | Mục tiêu V2 |
| POST | `/events/{id}/close` | EVT-06 Đóng bán vé | Mục tiêu V2 |
| GET | `/admin/events` | EVT-11 Admin xem danh sách Event chờ duyệt (lọc `status`, phân trang) | Mục tiêu V2 |
| PATCH | `/admin/events/{id}/review` | EVT-04 Admin duyệt / từ chối Event | Mục tiêu V2 |
| GET | `/organizer/events` | EVT-09 Event của tôi | Mục tiêu V2 |
| GET | `/categories` | CAT-02 Danh sách Category (public) | Mục tiêu V2 |
| POST | `/categories` | CAT-01 Tạo Category | Mục tiêu V2 |
| PUT | `/categories/{id}` | CAT-03 Cập nhật Category | Mục tiêu V2 |
| DELETE | `/categories/{id}` | CAT-04 Xóa Category | Mục tiêu V2 |
| GET | `/internal/events/{id}` | INT-01 Thông tin Event cho service khác | Mục tiêu V2 |
| GET | `/internal/events/ids?organizerId=` | INT-03 ID Event của một organizer (C10) | Đã có |
| GET | `/internal/events?ids=` | INT-02 Batch Event theo danh sách ID (C10) | Đã có |

## ticket-service

Database: eventhub_ticket. Nguồn: Bảng 2.5–2.9, Hình 2.44–2.56.

ticket_types gộp quota/counters; ba tên VIP/PREMIUM/STANDARD, cho phép quota 0. Reserve 10 phút (C16) với DB lock/UPDATE điều kiện, UNIQUE(order_id), giá snapshot; kiểm tra Event PUBLISHED, hạng ACTIVE và tồn kho hiện tại. Confirm phát vé/QR một lần, retry trả kết quả cũ. Release CONFIRMED trả 409; release/expire không trả quota hai lần. Owner vé là buyer; holder là người sử dụng. Refund C05 phải prepare giữ quyền hủy toàn bộ vé ISSUED và >=48 giờ trước provider; commit theo token sau provider success, không từ chối lại vì thời gian trôi. Hold chặn scan và không tự mở khi tiền UNKNOWN. Check-in/out CAS cùng log, không tái nhập. C07 thiết bị để sau. Xem [thiết kế phục hồi](docs/architecture/payment-refund-recovery.md); API/hold mới cần triển khai.

**Trạng thái:** Reservation RESERVED → CONFIRMED|RELEASED|EXPIRED. Ticket ISSUED → CHECKED_IN → CHECKED_OUT; ISSUED → CANCELLED.

Schema/kiểu/NULL/unique: [DDL](docs/database/ticket-service/init.sql), [ERD](docs/database/ticket-service/erd.md). OpenAPI: [ticket](docs/api/ticket-service-openapi.yaml).

| Method | Đường dẫn (chưa gồm prefix public) | Mục đích | Trạng thái |
|---|---|---|---|
| POST | `/ticket-types` | Khởi tạo 3 Ticket Type cho Event | Mục tiêu V2 |
| PUT | `/ticket-types/{id}` | Cập nhật giá, quota, trạng thái | Mục tiêu V2 |
| GET | `/events/{eventId}/ticket-types` | Xem Ticket Type, giá và số vé còn lại | Mục tiêu V2 |
| GET | `/tickets/me` | Danh sách vé của tôi | Mục tiêu V2 |
| GET | `/tickets/{id}/qr` | Lấy QR của vé | Mục tiêu V2 |
| POST | `/gate/check-in` | Check-in bằng QR | Mục tiêu V2 |
| POST | `/gate/check-out` | Check-out bằng QR | Mục tiêu V2 |
| POST | `/gate/check-in/face`, `/gate/check-out/face` | Check-in/out bằng khuôn mặt (C24), multipart ảnh + query eventId/gateId | Đã có 2026-12-10 |
| POST | `/gate/check-in/face/select`, `/gate/check-out/face/select` | Chọn vé sau `FACE_MULTIPLE_TICKETS` | Đã có 2026-12-10 |
| POST | `/internal/reservations` | Reserve Ticket (Order Service gọi) | Mục tiêu V2 |
| POST | `/internal/reservations/{id}/confirm` | Confirm Reservation và phát hành vé | Mục tiêu V2 |
| POST | `/internal/reservations/{id}/release` | Release Reservation | Mục tiêu V2 |
| POST | `/internal/tickets/cancel-by-order/{orderId}` | Hủy vé sau Refund thành công | Mục tiêu V2 |

## order-service

Database: eventhub_order. Nguồn: Bảng 2.10–2.15, Hình 2.57–2.72.

Sinh orderId → snapshot email buyer đã xác minh → reserve → lưu Order/items/holders, một holder mỗi vé. Giá/hạn từ Ticket; owner=buyer. Webhook xác minh chữ ký, tiền/currency/transaction, dedup provider+provider_event_id và task bền vững trước ACK. Chỉ order.paid sau phát vé. C04 hoàn khách cả đơn 70% giá mua, giữ 30%, không thêm phí; ADMIN duyệt, PAID/mọi vé chưa dùng/>=48h lúc yêu cầu và duyệt. C05 prepare quyền hủy trước provider, verify timeout, commit hủy sau success; không phát được vé thì fence phát vé và bù 100% thực thu chưa hoàn. Không phát refund sale cho khoản chưa có sale. [Thiết kế trạng thái/đối soát](docs/architecture/payment-refund-recovery.md). Provider C06 để sau; không coi adapter đã có.

**Trạng thái:** Order PENDING_PAYMENT → PAID|FAILED|EXPIRED; PAID → REFUNDED. Payment CREATED → PENDING → SUCCEEDED|FAILED. Refund REQUESTED → APPROVED → PROCESSING → REFUNDED; REQUESTED → REJECTED; APPROVED|PROCESSING → FAILED.

Schema/kiểu/NULL/unique: [DDL](docs/database/order-service/init.sql), [ERD](docs/database/order-service/erd.md). OpenAPI: [order](docs/api/order-service-openapi.yaml).

| Method | Đường dẫn (chưa gồm prefix public) | Mục đích | Trạng thái |
|---|---|---|---|
| POST | `/orders` | Tạo Order và reserve vé | Mục tiêu V2 |
| GET | `/orders/me` | Lịch sử Order của tôi | Mục tiêu V2 |
| GET | `/orders/{id}` | Chi tiết Order | Mục tiêu V2 |
| POST | `/orders/{id}/payment` | Khởi tạo thanh toán | Mục tiêu V2 |
| POST | `/payments/webhook/{provider}` | Payment webhook (gateway gọi) | Mục tiêu V2 |
| POST | `/orders/{id}/refunds` | Yêu cầu Refund | Mục tiêu V2 |
| GET | `/admin/refunds` | Danh sách Refund | Mục tiêu V2 |
| POST | `/admin/refunds/{id}/approve` | Duyệt Refund | Mục tiêu V2 |
| POST | `/admin/refunds/{id}/reject` | Từ chối Refund | Mục tiêu V2 |

## notification-service

Database: eventhub_notification. Nguồn: Bảng 2.16–2.18, Hình 2.73–2.77; Flyway V1 bổ sung để thực hiện in-app và retry.

Consume ticket.issued, order.failed, order.refunded; EMAIL và IN_APP. C02 dùng buyer email đã snapshot, email vé ưu tiên holderEmail và fallback buyer; gom theo địa chỉ, IN_APP thuộc buyer. C03 text địa điểm chung dự kiến EVENTHUB_VENUE_TEXT, chụp vào nội dung khi tạo batch. Code hiện buyer-only cần mở rộng target theo chính sách mới. QR PNG nhúng cid; không trả email/QR/payload qua REST in-app. Dedup từng message/channel/recipient, SMTP ngoài transaction, processed chỉ khi mọi target xong; SMTP vẫn có cửa sổ gửi trùng lúc crash. Message payment.compensated cho hoàn bù là bổ sung thiết kế, chưa có consumer. API page/unread-count/PUT template giữ hợp đồng hiện tại.

**Trạng thái:** Delivery PENDING → SENT|FAILED; FAILED có thể retry → SENT. Đọc IN_APP chỉ set read_at lần đầu. Template UUID PK, UNIQUE(code,channel).

Schema/kiểu/NULL/unique: [DDL](docs/database/notification-service/init.sql), [ERD](docs/database/notification-service/erd.md). OpenAPI: [notification](docs/api/notification-service-openapi.yaml).

| Method | Đường dẫn (chưa gồm prefix public) | Mục đích | Trạng thái |
|---|---|---|---|
| GET | `/notifications/me` | Danh sách thông báo in-app của tôi | Mục tiêu V2 |
| PUT | `/notifications/{id}/read` | Đánh dấu đã đọc | Mục tiêu V2 |
| GET | `/admin/notification-templates` | Danh sách template, chỉ ADMIN | Mục tiêu V2 |
| GET | `/notifications/me/unread-count` | Số thông báo IN_APP chưa đọc | Mục tiêu V2 |
| PUT | `/admin/notification-templates/{code}` | Upsert theo code và channel, chỉ ADMIN | Mục tiêu V2 |
| GET | `/admin/notification-templates/{code}` | Chi tiết template, chỉ ADMIN | Mục tiêu V2 |

## analytics-service

Database: eventhub_analytics. Nguồn: Bảng 2.19–2.21, Hình 2.78–2.81; Flyway V1 là nền, chưa là projection hoàn chỉnh.

Chỉ order.paid cộng sales, order.refunded ghi refund; không cộng ticket.issued hoặc trừ ticket.cancelled lần hai. Phân hạng vé cần ticketTypeId/name và tiền hoàn từng hạng. Claim messageId + UPSERT + log/snapshot cùng transaction. Attendance phải chịu check-out đến trước check-in, không giảm/clamp đơn thuần. GET dashboard tải ban đầu, WS /ws/dashboard có Gateway route riêng. CONNECT xác minh JWT, SUBSCRIBE kiểm tra owner/Admin, chặn client SEND vào topic server; session cần hết hạn theo token. Gọi Event Service để phân quyền và xác minh tồn tại; cache ownership chỉ ngắn hạn có invalidation. Quy tắc ngày báo cáo/thuần-gộp còn C09.

**Trạng thái:** Read model một snapshot/event, log nghiệp vụ bất biến. Chưa có dữ liệu trả 0 và updatedAt=null sau kiểm tra sự kiện; provider nội bộ lỗi trả 503, không giả số 0.

Schema/kiểu/NULL/unique: [DDL](docs/database/analytics-service/init.sql), [ERD](docs/database/analytics-service/erd.md). OpenAPI: [analytics](docs/api/analytics-service-openapi.yaml).

| Method | Đường dẫn (chưa gồm prefix public) | Mục đích | Trạng thái |
|---|---|---|---|
| GET | `/analytics/events/{id}/sales` | Báo cáo doanh số theo khoảng thời gian | Mục tiêu V2 |
| GET | `/analytics/events/{id}/attendance` | Số người đang có mặt | Mục tiêu V2 |
| GET | `/analytics/events/{id}/dashboard` | Snapshot ban đầu trước khi subscribe WS | Mục tiêu V2 |

## face-service

Database: eventhub_face (migration `face-service/migrations`). Python/FastAPI + ONNX Runtime CPU, cổng 8087. Quyết định [C24](docs/project-clarifications.md), thiết kế và trạng thái ở [plan face-service](docs/plans/face-service.md).

Khách tự đăng ký khuôn mặt (opt-in) để check-in không cần QR. Chỉ lưu embedding đã mã hóa AES-256-GCM, không lưu ảnh. Service không biết vé/sự kiện: ticket-service gửi ảnh cổng kèm danh sách chủ vé hợp lệ của sự kiện, face-service trả user khớp (ngưỡng + khoảng cách top1/top2 + liveness), ticket-service tự CAS trạng thái vé như QR. Không phát hay nghe Kafka.

[OpenAPI](docs/api/face-service-openapi.yaml).

| Method | Đường dẫn | Mục đích | Trạng thái |
|---|---|---|---|
| GET | `/api/v1/faces/me` | Trạng thái khuôn mặt của tôi (CUSTOMER) | Đã có 2026-12-10 |
| POST | `/api/v1/faces/me` | Đăng ký/đăng ký lại, 1–3 ảnh + đồng ý theo phiên bản | Đã có 2026-12-10 |
| DELETE | `/api/v1/faces/me` | Xóa dữ liệu khuôn mặt, hiệu lực ngay | Đã có 2026-12-10 |
| POST | `/internal/faces/identify` | Ticket hỏi ảnh là ai trong danh sách ứng viên (client_credentials `eventhub-ticket-service`) | Đã có 2026-12-10 |

## Kafka và luồng phối hợp

Hợp đồng đầy đủ tại [docs/kafka/events.md](docs/kafka/events.md). Topic order.paid → Analytics; order.failed → Notification; order.refunded → Notification + Analytics; ticket.issued → Notification; ticket.checked-in/out → Analytics; ticket.cancelled chưa có consumer giai đoạn này. Có notification.dlq và analytics.dlq.

Order reserve → thanh toán → webhook đã xác minh → CAS PAID → REST Ticket confirm → Ticket commit vé/QR và outbox ticket.issued → Order ghi outbox order.paid. Không phát vé qua hai đường. Consumer idempotent; lỗi đồng bộ phải có retry task bền vững và đối soát.

Sự kiện hủy/hoàn qua các topic có thể đến khác thứ tự; cùng key không bảo đảm thứ tự xuyên topic. C04/C05 đã có quyết định trong [project-clarifications](docs/project-clarifications.md) và [luồng phục hồi](docs/architecture/payment-refund-recovery.md); triển khai provider vẫn chờ C06, thiết bị chờ C07.
