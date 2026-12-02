from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.enum.section import WD_SECTION

OUT = r"D:\Code\EventHub\docs\3.1.5-api-services-docker.docx"

doc = Document()
sec = doc.sections[0]
sec.top_margin = Inches(.68)
sec.bottom_margin = Inches(.68)
sec.left_margin = Inches(.72)
sec.right_margin = Inches(.72)

styles = doc.styles
normal = styles['Normal']
normal.font.name = 'Aptos'
normal.font.size = Pt(10)
normal.font.color.rgb = RGBColor(39, 50, 65)
normal.paragraph_format.space_after = Pt(5)
normal.paragraph_format.line_spacing = 1.08
for name, size, color in [('Title', 22, '12304A'), ('Heading 1', 16, '12304A'), ('Heading 2', 12, '087E8B'), ('Heading 3', 10, '12304A')]:
    s = styles[name]
    s.font.name = 'Aptos Display' if name != 'Heading 3' else 'Aptos'
    s.font.size = Pt(size)
    s.font.bold = True
    s.font.color.rgb = RGBColor.from_string(color)
    s.paragraph_format.space_before = Pt(12 if name != 'Title' else 0)
    s.paragraph_format.space_after = Pt(5)

def shade(cell, fill):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement('w:shd')
    shd.set(qn('w:fill'), fill)
    tcPr.append(shd)

def set_cell_margins(cell, top=75, start=85, bottom=75, end=85):
    tc = cell._tc
    tcPr = tc.get_or_add_tcPr()
    mar = tcPr.first_child_found_in('w:tcMar')
    if mar is None:
        mar = OxmlElement('w:tcMar')
        tcPr.append(mar)
    for edge, value in [('top', top), ('start', start), ('bottom', bottom), ('end', end)]:
        node = mar.find(qn('w:' + edge))
        if node is None:
            node = OxmlElement('w:' + edge)
            mar.append(node)
        node.set(qn('w:w'), str(value))
        node.set(qn('w:type'), 'dxa')

def repeat_header(row):
    trPr = row._tr.get_or_add_trPr()
    el = OxmlElement('w:tblHeader')
    el.set(qn('w:val'), 'true')
    trPr.append(el)

def no_split(row):
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement('w:cantSplit'))

def api_table(rows):
    table = doc.add_table(rows=1, cols=4)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    widths = [Inches(.58), Inches(2.6), Inches(3.25), Inches(1.1)]
    hdr = table.rows[0]
    repeat_header(hdr)
    for i, (cell, title) in enumerate(zip(hdr.cells, ['Method', 'Endpoint', 'Chức năng', 'Quyền gọi'])):
        cell.width = widths[i]
        shade(cell, '12304A')
        set_cell_margins(cell)
        cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.keep_with_next = True
        run = p.add_run(title)
        run.bold = True
        run.font.name = 'Aptos'
        run.font.size = Pt(8.5)
        run.font.color.rgb = RGBColor(255, 255, 255)
    for idx, values in enumerate(rows):
        row = table.add_row()
        no_split(row)
        for i, (cell, value) in enumerate(zip(row.cells, values)):
            cell.width = widths[i]
            set_cell_margins(cell)
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            if idx % 2 == 1:
                shade(cell, 'F1F6F8')
            p = cell.paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.0
            run = p.add_run(value)
            run.font.name = 'Aptos'
            run.font.size = Pt(8 if i != 2 else 8.2)
            run.font.color.rgb = RGBColor.from_string('12304A' if i < 2 else '273241')
            if i == 0:
                run.bold = True
            if i == 1:
                run.font.name = 'Consolas'
                run.font.size = Pt(7.8)
    doc.add_paragraph().paragraph_format.space_after = Pt(0)

def para(text, bold_lead=None):
    p = doc.add_paragraph()
    if bold_lead and text.startswith(bold_lead):
        p.add_run(bold_lead).bold = True
        p.add_run(text[len(bold_lead):])
    else:
        p.add_run(text)
    return p

def bullet(text):
    p = doc.add_paragraph(style='List Bullet')
    p.paragraph_format.space_after = Pt(2)
    p.add_run(text)
    return p

# Title block
p = doc.add_paragraph(style='Title')
p.add_run('3.1.5 Xây dựng API endpoints, tích hợp service và triển khai bằng Docker')
p = doc.add_paragraph()
p.paragraph_format.space_before = Pt(4)
p.paragraph_format.space_after = Pt(12)
r = p.add_run('Danh mục API và mô tả luồng triển khai của hệ thống EventHub')
r.font.size = Pt(11)
r.font.color.rgb = RGBColor.from_string('607286')

para('EventHub cung cấp các API REST theo tiền tố /api/v1. Các endpoint được nhóm theo service sở hữu nghiệp vụ; API Gateway là cửa vào thống nhất cho frontend, còn endpoint /internal chỉ phục vụ giao tiếp service-to-service. Danh mục dưới đây ghi lại các route trong controller và nêu riêng những route chưa được cấu hình qua Gateway, đồng thời phân biệt hợp đồng OpenAPI dự thảo với trạng thái triển khai.')

doc.add_heading('Nguyên tắc thiết kế và quy ước chung', level=1)
bullet('Dùng danh từ số nhiều cho tài nguyên như /events, /orders, /tickets và /notifications. Các thao tác đổi trạng thái dùng sub-resource, ví dụ POST /api/v1/events/{id}/submit, POST /api/v1/orders/{id}/payment và POST /api/v1/orders/{id}/cancel.')
bullet('Các request/response nghiệp vụ trao đổi JSON. ID của tài nguyên dùng UUID; lỗi ứng dụng theo cấu trúc ErrorResponse gồm code, message, timestamp và path. Lỗi xác thực OIDC và phản hồi ACK của VNPay tuân theo giao thức tương ứng.')
bullet('API công khai được gọi qua Gateway tại http://localhost:8080. Tiền tố /api/v1 được giữ nguyên khi định tuyến. Endpoint /internal/** được gọi trực tiếp trong mạng Docker, không đi qua Gateway.')
bullet('Quyền trong cột dưới đây tóm tắt vai trò chính. Gateway kiểm tra JWT và role; service tiếp tục kiểm tra chủ sở hữu tài nguyên, dữ liệu đầu vào và trạng thái nghiệp vụ.')

doc.add_heading('Auth Service', level=1)
para('Auth Service cung cấp giao diện tài khoản cho ứng dụng và tích hợp Keycloak để xác thực, quản lý phiên và vai trò. Access token được gửi bằng Bearer token; refresh token được trao đổi qua cookie HttpOnly theo cấu hình hiện hành.')
api_table([
('POST','/api/v1/auth/register','Đăng ký tài khoản.','Công khai'),
('POST','/api/v1/auth/register/otp','Gửi OTP xác minh email đăng ký.','Công khai'),
('POST','/api/v1/auth/register/otp/verify','Kiểm tra OTP trước khi hoàn tất đăng ký.','Công khai'),
('POST','/api/v1/auth/login','Đăng nhập và tạo phiên.','Công khai'),
('POST','/api/v1/auth/refresh','Làm mới access token từ cookie phiên.','Công khai'),
('POST','/api/v1/auth/logout','Đăng xuất và xóa cookie phiên.','Công khai'),
('POST','/api/v1/auth/forgot-password','Khởi tạo quy trình quên mật khẩu.','Công khai'),
('POST','/api/v1/auth/change-password','Đổi mật khẩu tài khoản hiện tại.','Người dùng'),
('POST','/api/v1/auth/verify-email/resend','Gửi lại email xác minh.','Người dùng'),
('GET','/api/v1/auth/me','Lấy thông tin tài khoản hiện tại.','Người dùng'),
('GET','/api/v1/me/profile','Đọc hồ sơ nghiệp vụ.','Người dùng'),
('PUT','/api/v1/me/profile','Khởi tạo hồ sơ nếu chưa tồn tại.','Người dùng'),
('PATCH','/api/v1/me/profile','Cập nhật một phần hồ sơ.','Người dùng'),
('GET','/api/v1/auth/me/sessions','Liệt kê phiên đăng nhập của mình.','Người dùng'),
('DELETE','/api/v1/auth/me/sessions/{sessionId}','Thu hồi một phiên của mình.','Người dùng'),
('GET','/api/v1/admin/users','Liệt kê tài khoản, có phân trang và lọc.','ADMIN'),
('GET','/api/v1/admin/users/{userId}','Xem chi tiết tài khoản.','ADMIN'),
('POST','/api/v1/admin/users/{userId}/reset-password','Đặt lại mật khẩu cho tài khoản.','ADMIN'),
('PATCH','/api/v1/admin/users/{userId}/lock','Khóa tài khoản.','ADMIN'),
('PATCH','/api/v1/admin/users/{userId}/unlock','Mở khóa tài khoản.','ADMIN'),
('PATCH','/api/v1/admin/users/{userId}/role','Thay đổi vai trò nghiệp vụ.','ADMIN'),
])

doc.add_heading('Event Service', level=1)
para('Event Service quản lý sự kiện, danh mục và vòng đời từ bản nháp đến công khai. Các bước submit, review, publish và close được tách thành endpoint con để thể hiện rõ chuyển trạng thái.')
api_table([
('POST','/api/v1/events','Tạo sự kiện ở trạng thái DRAFT.','ORGANIZER'),
('GET','/api/v1/events','Tìm kiếm sự kiện công khai theo bộ lọc và phân trang.','Công khai'),
('GET','/api/v1/events/featured','Lấy sự kiện nổi bật.','Công khai'),
('GET','/api/v1/events/{id}','Xem chi tiết sự kiện công khai.','Công khai'),
('PUT','/api/v1/events/{id}','Cập nhật sự kiện do organizer sở hữu.','ORGANIZER'),
('POST','/api/v1/events/{id}/submit','Gửi sự kiện để duyệt.','ORGANIZER'),
('POST','/api/v1/events/{id}/publish','Công bố sự kiện đã được duyệt.','ORGANIZER'),
('POST','/api/v1/events/{id}/close','Đóng sự kiện hoặc dừng bán vé.','ORGANIZER'),
('GET','/api/v1/organizer/events','Liệt kê sự kiện của organizer hiện tại.','ORGANIZER'),
('GET','/api/v1/admin/events','Liệt kê sự kiện cho quản trị và duyệt.','ADMIN'),
('PATCH','/api/v1/admin/events/{id}/review','Duyệt hoặc từ chối sự kiện, kèm thông tin review.','ADMIN'),
('PATCH','/api/v1/admin/events/{id}/featured','Bật/tắt trạng thái nổi bật. Route hiện có tại Event Service nhưng chưa khai báo ở Gateway.','ADMIN trực tiếp'),
('GET','/api/v1/categories','Liệt kê danh mục sự kiện.','Công khai'),
('POST','/api/v1/categories','Tạo danh mục.','ADMIN'),
('PUT','/api/v1/categories/{id}','Cập nhật danh mục.','ADMIN'),
('DELETE','/api/v1/categories/{id}','Xóa danh mục.','ADMIN'),
])
doc.add_heading('API nội bộ của Event Service', level=2)
api_table([
('GET','/internal/events/{id}','Lấy thông tin sự kiện để service khác kiểm tra.','S2S'),
('GET','/internal/events/ids?organizerId={id}','Lấy ID các sự kiện của organizer.','S2S'),
('GET','/internal/events?ids={id1,id2}','Lấy theo lô các sự kiện được yêu cầu.','S2S'),
])

doc.add_heading('Ticket Service', level=1)
para('Ticket Service quản lý hạng vé, sơ đồ ghế, reservation và vé đã phát hành. Order Service gọi các API nội bộ để giữ ghế, xác nhận reservation sau khi thanh toán thành công hoặc giải phóng ghế khi đơn hết hạn/hủy.')
api_table([
('POST','/api/v1/ticket-types','Khởi tạo hạng vé cho sự kiện.','ORGANIZER'),
('PUT','/api/v1/ticket-types/{id}','Cập nhật giá, quota, sơ đồ và trạng thái hạng vé.','ORGANIZER'),
('GET','/api/v1/events/{eventId}/ticket-types','Xem hạng vé và số lượng còn lại.','Công khai'),
('GET','/api/v1/ticket-types/{id}/seats','Lấy sơ đồ ghế của một hạng vé.','Công khai'),
('GET','/api/v1/tickets/me','Liệt kê vé của người dùng hiện tại.','CUSTOMER'),
('GET','/api/v1/tickets/{id}/qr','Lấy nội dung/mã QR vé.','Chủ vé'),
('POST','/api/v1/gate/check-in','Quét vé để ghi nhận check-in.','Gate operator'),
('POST','/api/v1/gate/check-out','Ghi nhận check-out.','Gate operator'),
])
doc.add_heading('API nội bộ của Ticket Service', level=2)
api_table([
('POST','/internal/reservations','Giữ ghế và tạo reservation cho đơn hàng.','Order S2S'),
('POST','/internal/reservations/{id}/confirm','Xác nhận reservation và phát hành vé.','Order S2S'),
('POST','/internal/reservations/{id}/release','Giải phóng reservation và ghế.','Order S2S'),
('POST','/internal/tickets/cancel-by-order/{orderId}','Hủy vé theo đơn trong quy trình hoàn tiền.','Order S2S'),
('GET','/internal/events/{eventId}/ticket-types/configuration','Kiểm tra cấu hình vé trước khi publish.','Event S2S'),
('GET','/internal/ticket-types/capacity?eventIds={ids}','Lấy sức chứa vé theo danh sách sự kiện.','Analytics S2S'),
])

doc.add_heading('Order Service', level=1)
para('Order Service tạo đơn, lưu trạng thái thanh toán, tích hợp VNPay và điều phối giữ/hoàn ghế. Khi tạo đơn, frontend gửi Idempotency-Key để tránh tạo đơn trùng nếu gửi lại request. Giá và hạn giữ ghế được lấy từ phản hồi của Ticket Service, không tin giá do client gửi lên.')
api_table([
('POST','/api/v1/orders','Tạo đơn và giữ ghế; nhận Idempotency-Key tùy chọn.','CUSTOMER'),
('GET','/api/v1/orders/me','Lịch sử đơn hàng của khách hiện tại.','CUSTOMER'),
('GET','/api/v1/orders/{id}','Xem chi tiết đơn của chủ đơn.','Chủ đơn'),
('POST','/api/v1/orders/{id}/cancel','Hủy đơn chưa thanh toán và trả ghế.','Chủ đơn'),
('POST','/api/v1/orders/{id}/payment','Khởi tạo thanh toán và tạo URL VNPay.','Chủ đơn'),
('POST','/api/v1/orders/{id}/payment/verify','Đối soát trạng thái giao dịch sau khi khách quay về.','Chủ đơn'),
('GET','/api/v1/payments/vnpay/ipn','IPN do VNPay gọi; Order xác minh chữ ký và giao dịch.','VNPay'),
('POST','/api/v1/orders/{id}/refunds','Tạo yêu cầu hoàn tiền cho đơn.','Chủ đơn'),
('GET','/api/v1/orders/{id}/refunds','Liệt kê yêu cầu hoàn của đơn.','Chủ đơn'),
('GET','/api/v1/admin/refunds','Liệt kê yêu cầu hoàn theo trạng thái.','ADMIN'),
('POST','/api/v1/admin/refunds/{id}/approve','Duyệt và thực hiện yêu cầu hoàn.','ADMIN'),
('POST','/api/v1/admin/refunds/{id}/reject','Từ chối yêu cầu hoàn.','ADMIN'),
('POST','/api/v1/admin/refunds/{id}/retry','Thử lại yêu cầu hoàn bị lỗi.','ADMIN'),
('GET','/api/v1/admin/payments/reconciliation','Liệt kê thanh toán cần đối soát thủ công.','ADMIN'),
('POST','/api/v1/admin/payments/{id}/resolve','Đánh dấu đã xử lý một bản ghi đối soát.','ADMIN'),
])

doc.add_heading('Notification Service', level=1)
para('Notification Service nhận sự kiện nghiệp vụ từ Kafka để gửi email hoặc tạo thông báo in-app. Các API REST dưới đây phục vụ đọc thông báo, đánh dấu đã đọc và quản lý template.')
api_table([
('GET','/api/v1/notifications/me','Danh sách thông báo in-app của người dùng.','Người dùng'),
('GET','/api/v1/notifications/me/unread-count','Đếm thông báo in-app chưa đọc.','Người dùng'),
('PUT','/api/v1/notifications/{id}/read','Đánh dấu thông báo đã đọc.','Chủ thông báo'),
('GET','/api/v1/admin/notification-templates','Liệt kê template thông báo.','ADMIN'),
('GET','/api/v1/admin/notification-templates/{code}','Đọc template theo mã.','ADMIN'),
('PUT','/api/v1/admin/notification-templates/{code}','Tạo hoặc cập nhật template theo mã/kênh.','ADMIN'),
])

doc.add_heading('Analytics Service', level=1)
para('Analytics Service tổng hợp doanh thu, số vé bán và lượt tham dự. ADMIN xem dữ liệu toàn hệ thống; ORGANIZER chỉ xem phạm vi sự kiện do mình sở hữu. Dashboard đẩy cập nhật thời gian thực bằng WebSocket/STOMP.')
api_table([
('GET','/api/v1/analytics/overview','Tổng quan doanh thu, vé bán và lượt tham dự theo khoảng thời gian.','ADMIN / ORGANIZER'),
('GET','/api/v1/analytics/events','Bảng số liệu phân trang theo từng sự kiện.','ADMIN / ORGANIZER'),
('GET','/api/v1/analytics/events/{id}/sales','Báo cáo bán vé của một sự kiện.','ADMIN / ORGANIZER'),
('GET','/api/v1/analytics/events/{id}/attendance','Số liệu người tham dự/check-in.','ADMIN / ORGANIZER'),
('GET','/api/v1/analytics/events/{id}/dashboard','Snapshot dashboard trước khi nhận cập nhật trực tiếp.','ADMIN / ORGANIZER'),
])
para('WebSocket dashboard: kết nối tại /ws/dashboard qua Gateway. Client xác thực và phân quyền ở frame STOMP CONNECT/SUBSCRIBE; WebSocket không thuộc nhóm REST endpoint trong bảng trên.')

doc.add_heading('API Gateway', level=1)
para('Gateway không sở hữu DTO hay logic nghiệp vụ. Gateway chuyển tiếp các route /api/v1 đến Auth, Event, Ticket, Order, Notification hoặc Analytics; xác thực JWT, kiểm tra role theo method/path, xử lý CORS, tạo X-Request-Id và chuẩn hóa lỗi hạ tầng. Gateway từ chối /internal/** và không định tuyến tùy ý mọi URL. Các route WebSocket /ws/dashboard được chuyển riêng tới Analytics.')

doc.add_heading('Luồng tích hợp mua vé và phát hành vé', level=1)
for t in [
    'Frontend gọi POST /api/v1/orders kèm Idempotency-Key. Order kiểm tra dữ liệu và người mua, sau đó gọi POST /internal/reservations của Ticket để giữ ghế trong thời hạn thanh toán.',
    'Order lưu đơn PENDING_PAYMENT cùng snapshot giá, người mua và hạn giữ ghế; phản hồi đơn cho frontend. Frontend gọi POST /api/v1/orders/{id}/payment để nhận URL thanh toán VNPay.',
    'VNPay gửi kết quả giao dịch đến GET /api/v1/payments/vnpay/ipn. Order kiểm tra chữ ký HMAC, mã đơn, số tiền, currency và chống xử lý trùng. Khi thành công, Order cập nhật trạng thái thanh toán và gọi Ticket xác nhận reservation.',
    'Ticket phát hành vé, lưu dữ liệu vé và ghi sự kiện ticket.issued vào outbox. Consumer Notification gửi email vé kèm mã QR; Analytics nhận sự kiện bán vé/check-in để cập nhật số liệu.',
    'Analytics cung cấp snapshot qua REST và đẩy số liệu mới lên dashboard qua WebSocket/STOMP. Các thao tác giữ ghế, xác nhận và phát sự kiện được thiết kế idempotent để hỗ trợ retry an toàn.',
]: bullet(t)
para('Giao tiếp service-to-service dùng access token client_credentials của Keycloak. Kafka truyền sự kiện bất đồng bộ giữa các service; outbox giúp lưu sự kiện cùng transaction nghiệp vụ trước khi publisher đưa lên Kafka.')

doc.add_heading('Hợp đồng API và kiểm thử Postman', level=1)
para('Thư mục docs/api chứa sáu đặc tả OpenAPI 3.0.3 cho Auth, Event, Ticket, Order, Notification và Analytics. Tài liệu README trong cùng thư mục nêu rõ đây là hợp đồng mục tiêu phiên bản 2.0.0-draft; một số operation là đề xuất hoặc phần bổ sung kỹ thuật. Vì vậy cần đối chiếu với controller và trạng thái Gateway khi nghiệm thu, không xem toàn bộ nội dung draft là đã triển khai.')
para('Repository hiện có Postman collection EventHub-Auth-Collection.postman_collection.json. Chưa thấy collection Postman tổng hợp cho các service còn lại; để đáp ứng đầy đủ yêu cầu kiểm thử API, cần bổ sung collection theo service hoặc một collection tích hợp, kèm environment local, token, biến baseUrl và ví dụ request cho luồng mua vé/VNPay. Không đưa secret thật vào collection hoặc environment được commit.')

doc.add_heading('Đóng gói và khởi động bằng Docker', level=1)
para('Docker Compose ở thư mục gốc điều phối hạ tầng, bảy backend (Auth, Event, Ticket, Order, Notification, Analytics và API Gateway) cùng frontend. Mỗi backend có Dockerfile nhiều giai đoạn: Maven build trên JDK và image chạy trên JRE 21. Các image backend được build từ context gốc để Maven wrapper có thể lấy các module phụ thuộc.')
bullet('Hạ tầng gồm Kafka, Keycloak cùng PostgreSQL riêng cho Keycloak, sáu MySQL dành cho sáu service nghiệp vụ và Mailpit để nhận email khi chạy local.')
bullet('Các service backend phụ thuộc database riêng và Keycloak healthcheck; service sử dụng Kafka đợi Kafka khởi tạo topic thành công. Gateway đợi các backend ở trạng thái started; frontend đợi Gateway started.')
bullet('Frontend hiện dùng image Node 22, mount mã nguồn và build Next.js khi container khởi động; không có Dockerfile riêng cho frontend trong cấu hình hiện tại.')
bullet('Khởi động toàn bộ stack từ thư mục gốc bằng: docker compose up -d --build. Kiểm tra trạng thái bằng docker compose ps và log bằng docker compose logs -f.')
bullet('Mật khẩu MySQL, thông tin VNPay sandbox và thông tin SMTP được truyền qua biến môi trường; file .env đã được loại khỏi Git theo .gitignore. Chỉ commit .env.sample không chứa thông tin bí mật.')
para('Trong cấu hình hiện tại, Auth và Event không phụ thuộc Kafka trực tiếp; các service cần Kafka mới chờ bước khởi tạo Kafka. Điều kiện Gateway/frontend là service_started chứ không phải healthcheck của downstream. Vì vậy mô tả thứ tự khởi động cần hiểu đúng theo healthcheck/depends_on được khai báo trong docker-compose.yml.')

doc.add_heading('Tóm tắt', level=1)
para('Thiết kế tách API theo trách nhiệm của từng service và đưa frontend qua Gateway thống nhất. Luồng mua vé kết hợp REST đồng bộ giữa Order và Ticket, IPN của VNPay, outbox/Kafka cho thông báo và phân tích, cùng WebSocket cho dashboard. Danh mục endpoint trong mục này là cơ sở để hoàn thiện OpenAPI và Postman; các contract draft và phần chưa có collection cần được đồng bộ trước khi chốt nghiệm thu.')

# Header/footer with unobtrusive report label and page number.
header = sec.header.paragraphs[0]
header.alignment = WD_ALIGN_PARAGRAPH.RIGHT
hr = header.add_run('EVENTHUB  |  TÀI LIỆU BÁO CÁO')
hr.font.name = 'Aptos'
hr.font.size = Pt(8)
hr.font.color.rgb = RGBColor.from_string('607286')
footer = sec.footer.paragraphs[0]
footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
fr = footer.add_run('3.1.5  •  ')
fr.font.size = Pt(8)
fr.font.color.rgb = RGBColor.from_string('607286')
field = OxmlElement('w:fldSimple')
field.set(qn('w:instr'), 'PAGE')
footer._p.append(field)

doc.core_properties.title = '3.1.5 Xây dựng API endpoints, tích hợp service và triển khai bằng Docker'
doc.core_properties.subject = 'Danh mục API EventHub, luồng tích hợp và cấu hình Docker Compose'
doc.core_properties.author = 'EventHub'
# Remove the built-in Word Title paragraph border so the title block stays clean.
for element in [styles['Title']._element, doc.paragraphs[0]._p]:
    pPr = element.find(qn('w:pPr'))
    if pPr is not None:
        for border in pPr.findall(qn('w:pBdr')):
            pPr.remove(border)
doc.save(OUT)
print(OUT)
