// Kiểm thử đầu-cuối check-in bằng khuôn mặt qua API Gateway, với hệ thống chạy bằng docker compose.
//
//   node face-service/tests/e2e/run.mjs            (từ thư mục gốc repo; gateway mặc định http://localhost:8080)
//   API=http://localhost:18080 node face-service/tests/e2e/run.mjs
//
// Cần: các service đang chạy, tài khoản demo trong realm Keycloak, mạng để tải ảnh mẫu t1.jpg của InsightFace lần đầu.
// Dữ liệu thử (sự kiện, vé) chèn thẳng vào MySQL bằng docker compose exec; mỗi lần chạy tạo một sự kiện mới.
// Ảnh thử tạo trong container face-service bởi prep_faces.py rồi lưu ở face-service/tests/e2e/.work (gitignore).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../..");
const work = join(here, ".work");
const faces = join(work, "faces");
const API = (process.env.API ?? "http://localhost:8080") + "/api/v1";
const SAMPLE = "https://raw.githubusercontent.com/deepinsight/insightface/master/python-package/insightface/data/images/t1.jpg";
// Người trong ảnh nhóm (theo cỡ mặt giảm dần) dùng cho kịch bản. spoof.jpg (mặt dán lên nền phẳng) có liveness ~0,2.
const PERSON = { A: "P1", B: "P4", C: "P5" };
const SPOOF_LIKE = "spoof.jpg";

const docker = (args, opts = {}) =>
  execFileSync("docker", args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts }).trim();

async function prepareImages() {
  if (existsSync(join(faces, "spoof.jpg"))) return;
  mkdirSync(work, { recursive: true });
  const sample = join(work, "t1.jpg");
  if (!existsSync(sample)) {
    const res = await fetch(SAMPLE);
    if (!res.ok) throw new Error(`download ${SAMPLE}: ${res.status}`);
    writeFileSync(sample, Buffer.from(await res.arrayBuffer()));
  }
  const container = docker(["compose", "ps", "-q", "face-service"]);
  if (!container) throw new Error("face-service is not running");
  const env = { ...process.env, MSYS_NO_PATHCONV: "1" };
  docker(["exec", container, "rm", "-rf", "/tmp/e2e"], { env });
  docker(["exec", container, "mkdir", "-p", "/tmp/e2e/src"], { env });
  docker(["cp", sample, `${container}:/tmp/e2e/src/t1.jpg`], { env });
  docker(["cp", join(here, "prep_faces.py"), `${container}:/tmp/e2e/prep_faces.py`], { env });
  console.log(docker(["exec", container, "python", "-I", "/tmp/e2e/prep_faces.py", "/tmp/e2e/src", "/tmp/e2e/out"], { env }));
  rmSync(faces, { recursive: true, force: true });
  docker(["cp", `${container}:/tmp/e2e/out`, faces], { env });
}

let failures = 0;
const results = [];
function check(name, ok, detail = "") {
  results.push(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!ok) failures++;
  console.log(results.at(-1));
}

function sql(service, db, statement) {
  return docker(["compose", "exec", "-T", service, "mysql", "--default-character-set=utf8mb4", "-uroot",
    `-p${process.env.MYSQL_ROOT_PASSWORD ?? "root"}`, "-N", "-B", db, "-e", statement]);
}

async function call(method, path, token, body, query) {
  const url = new URL(API + path);
  Object.entries(query ?? {}).forEach(([k, v]) => url.searchParams.set(k, v));
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const res = await fetch(url, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
  return { status: res.status, body: json };
}

async function login(email, password) {
  const r = await call("POST", "/auth/login", null, { email, password });
  if (r.status !== 200) throw new Error(`login ${email} -> ${r.status} ${JSON.stringify(r.body)}`);
  const token = r.body.accessToken;
  return { token, sub: JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).sub };
}

const image = (name) => new Blob([readFileSync(join(faces, name))], { type: "image/jpeg" });
const person = (who, suffix) => `${PERSON[who]}_${suffix}.jpg`;
function enrollForm(names, consent = true) {
  const form = new FormData();
  names.forEach((n) => form.append("images", image(n), n));
  if (consent) {
    form.append("consent", "true");
    form.append("consentVersion", "2026-12-v1");
  }
  return form;
}
function gateForm(name) {
  const form = new FormData();
  form.append("image", image(name), name);
  return form;
}

await prepareImages();
const org = await login("org-demo@eventhub.local", "1");
const admin = await login("admin-demo@eventhub.local", "1");
const c1 = await login("customer-demo@eventhub.local", "1");
const c2 = await login("customer@eventhub.local", "Customer@123");
await call("DELETE", "/faces/me", c1.token);
await call("DELETE", "/faces/me", c2.token);

// ------------------------------------------------------------------ dữ liệu thử
let categories = (await call("GET", "/categories")).body;
if (!categories?.length) {
  await call("POST", "/categories", admin.token, { name: "Face test", description: "e2e" });
  categories = (await call("GET", "/categories")).body;
}
const start = new Date(Date.now() + 2 * 86400_000);
const ev = await call("POST", "/events", org.token, {
  title: `Face check-in e2e ${new Date().toISOString()}`, description: "e2e", categoryId: categories[0].id,
  startTime: start.toISOString(), endTime: new Date(start.getTime() + 3 * 3600_000).toISOString(),
});
check("organizer tạo sự kiện", ev.status === 201, `status ${ev.status}`);
const eventId = ev.body.id;
const types = await call("POST", "/ticket-types", org.token, {
  eventId, ticketTypes: [{ name: "VIP", price: 100000, rowCount: 1, seatsPerRow: 6 }],
});
check("tạo hạng vé", types.status === 201, `status ${types.status}`);
const typeId = types.body[0].id;
// Sự kiện đã duyệt và đang diễn ra để cổng mở.
sql("event-db", "eventhub_event", `UPDATE events SET status='PUBLISHED', start_time=UTC_TIMESTAMP(6) - INTERVAL 10 MINUTE, end_time=UTC_TIMESTAMP(6) + INTERVAL 3 HOUR WHERE id='${eventId}'`);
const seats = sql("ticket-db", "eventhub_ticket", `SELECT id, CONCAT(row_label,'-',LPAD(seat_number,2,'0')) FROM seats WHERE ticket_type_id='${typeId}' ORDER BY seat_number`)
  .split("\n").map((l) => l.split("\t"));
const reservation = randomUUID();
const order = randomUUID();
sql("ticket-db", "eventhub_ticket", `INSERT INTO reservations (id, order_id, status, expires_at, created_at, confirmed_at, event_start_time) VALUES ('${reservation}','${order}','CONFIRMED',UTC_TIMESTAMP(),UTC_TIMESTAMP(),UTC_TIMESTAMP(),UTC_TIMESTAMP())`);
const plan = [[c1.sub, "Khách Một"], [c1.sub, "Bạn của Khách Một"], [c2.sub, "Khách Hai"], [c1.sub, "Vé QR"]];
const tickets = plan.map(([owner, holder], i) => {
  const id = randomUUID();
  sql("ticket-db", "eventhub_ticket", `UPDATE seats SET status='SOLD', reservation_id='${reservation}' WHERE id='${seats[i][0]}'`);
  sql("ticket-db", "eventhub_ticket", `INSERT INTO tickets (id, reservation_id, order_id, ticket_type_id, seat_id, seat_label, owner_user_id, holder_name, qr_code_value, status, issued_at) VALUES ('${id}','${reservation}','${order}','${typeId}','${seats[i][0]}','${seats[i][1]}','${owner}','${holder}','e2e-qr-${id}','ISSUED',UTC_TIMESTAMP())`);
  return { id, seat: seats[i][1], qr: `e2e-qr-${id}` };
});
const gateId = randomUUID();
const q = { eventId, gateId };
console.log(`event ${eventId}, tickets ${tickets.map((t) => t.seat).join(",")} (A-01..A-02, A-04 của khách 1; A-03 của khách 2)`);

// ------------------------------------------------------------------ đăng ký khuôn mặt
let r = await call("GET", "/faces/me", c1.token);
check("GET /faces/me trước khi đăng ký", r.status === 200 && r.body.enrolled === false, JSON.stringify(r.body));
r = await call("GET", "/faces/me", org.token);
check("ORGANIZER không vào /faces/me", r.status === 403, `status ${r.status}`);
r = await call("GET", "/faces/me", null);
check("không token → 401", r.status === 401, `status ${r.status}`);
r = await call("POST", "/faces/me", c1.token, enrollForm([person("A", 0)], false));
check("thiếu đồng ý → FACE_CONSENT_REQUIRED", r.body?.code === "FACE_CONSENT_REQUIRED", `${r.status} ${r.body?.code}`);
r = await call("POST", "/faces/me", c1.token, enrollForm(["blank.jpg"]));
check("ảnh không có mặt → FACE_IMAGE_INVALID", r.body?.code === "FACE_IMAGE_INVALID", `${r.status} ${r.body?.message}`);
r = await call("POST", "/faces/me", c1.token, enrollForm(["group.jpg"]));
check("ảnh nhiều người → FACE_IMAGE_INVALID", r.body?.code === "FACE_IMAGE_INVALID", `${r.status} ${r.body?.message}`);
r = await call("POST", "/faces/me", c1.token, enrollForm([person("A", 0), person("B", 0)]));
check("hai ảnh khác người → FACE_IMAGE_INVALID", r.body?.code === "FACE_IMAGE_INVALID", `${r.status} ${r.body?.message}`);
r = await call("POST", "/faces/me", c1.token, enrollForm([0, 1, 2].map((i) => person("A", i))));
check("khách 1 đăng ký mặt A (3 ảnh)", r.status === 201, `${r.status} ${JSON.stringify(r.body)}`);
r = await call("POST", "/faces/me", c2.token, enrollForm([person("A", 0), person("A", 1)]));
check("khách 2 dùng mặt A → FACE_ALREADY_ENROLLED", r.body?.code === "FACE_ALREADY_ENROLLED", `${r.status} ${r.body?.code}`);
r = await call("POST", "/faces/me", c2.token, enrollForm([0, 1, 2].map((i) => person("B", i))));
check("khách 2 đăng ký mặt B", r.status === 201, `${r.status} ${JSON.stringify(r.body)}`);
r = await call("GET", "/faces/me", c1.token);
check("GET /faces/me sau khi đăng ký", r.body?.enrolled === true, JSON.stringify(r.body));

// ------------------------------------------------------------------ soát vé
r = await call("POST", "/gate/check-in/face", c1.token, gateForm(person("B", "gate")), q);
check("CUSTOMER không quét được", r.status === 403, `status ${r.status}`);
r = await call("POST", "/gate/check-in/face", org.token, gateForm(person("C", "gate")), q);
check("người lạ C → FACE_NOT_MATCHED", r.body?.code === "FACE_NOT_MATCHED", `${r.status} ${r.body?.code}`);
r = await call("POST", "/gate/check-in/face", org.token, gateForm(SPOOF_LIKE), q);
check("điểm mặt thật thấp → FACE_LIVENESS_FAILED", r.body?.code === "FACE_LIVENESS_FAILED", `${r.status} ${r.body?.code}`);
r = await call("POST", "/gate/check-in/face", org.token, gateForm("blank.jpg"), q);
check("ảnh trống ở cổng → FACE_IMAGE_INVALID", r.body?.code === "FACE_IMAGE_INVALID", `${r.status} ${r.body?.code}`);
r = await call("POST", "/gate/check-in/face", org.token, gateForm(person("B", "gate")), q);
check("khách 2 (1 vé) check-in bằng mặt", r.status === 200 && r.body.scanMethod === "FACE" && r.body.seatLabel === tickets[2].seat,
  JSON.stringify(r.body));
r = await call("POST", "/gate/check-in/face", org.token, gateForm(person("B", "gate")), q);
check("khách 2 quét lại → FACE_NOT_MATCHED", r.body?.code === "FACE_NOT_MATCHED", `${r.status} ${r.body?.code}`);
r = await call("POST", "/gate/check-in/face", org.token, gateForm(person("A", "gate")), q);
check("khách 1 (3 vé) → FACE_MULTIPLE_TICKETS", r.status === 409 && r.body?.code === "FACE_MULTIPLE_TICKETS" && r.body.tickets?.length === 3,
  `${r.status} ${r.body?.code} ${r.body?.tickets?.map((t) => t.seatLabel).join(",") ?? ""}`);
const token = r.body?.matchToken ?? "";
r = await call("POST", "/gate/check-in/face/select", org.token, { matchToken: token, ticketId: tickets[2].id });
check("chọn vé của người khác → FACE_MATCH_TOKEN_INVALID", r.body?.code === "FACE_MATCH_TOKEN_INVALID", `${r.status} ${r.body?.code}`);
r = await call("POST", "/gate/check-in/face/select", admin.token, { matchToken: token, ticketId: tickets[0].id });
check("người quét khác dùng token → FACE_MATCH_TOKEN_INVALID", r.body?.code === "FACE_MATCH_TOKEN_INVALID", `${r.status} ${r.body?.code}`);
r = await call("POST", "/gate/check-out/face/select", org.token, { matchToken: token, ticketId: tickets[0].id });
check("token check-in dùng cho check-out → FACE_MATCH_TOKEN_INVALID", r.body?.code === "FACE_MATCH_TOKEN_INVALID", `${r.status} ${r.body?.code}`);
r = await call("POST", "/gate/check-in/face/select", org.token, { matchToken: token + "x", ticketId: tickets[0].id });
check("token bị sửa → FACE_MATCH_TOKEN_INVALID", r.body?.code === "FACE_MATCH_TOKEN_INVALID", `${r.status} ${r.body?.code}`);
r = await call("POST", "/gate/check-in/face/select", org.token, { matchToken: token, ticketId: tickets[0].id });
check("chọn vé A-01 → check-in", r.status === 200 && r.body.seatLabel === tickets[0].seat && r.body.holderName === "Khách Một",
  JSON.stringify(r.body));
r = await call("POST", "/gate/check-in/face/select", org.token, { matchToken: token, ticketId: tickets[0].id });
check("chọn lại vé đã vào → bị từ chối", r.status === 409, `${r.status} ${r.body?.code}`);
r = await call("POST", "/gate/check-in", org.token, { qrCodeValue: tickets[3].qr, eventId, gateId });
check("QR vẫn chạy (vé A-04)", r.status === 200 && r.body.scanMethod === "QR", JSON.stringify(r.body));
r = await call("POST", "/gate/check-out/face", org.token, gateForm(person("B", "gate")), q);
check("khách 2 check-out bằng mặt", r.status === 200 && r.body.scanType === "CHECK_OUT" && r.body.scanMethod === "FACE",
  JSON.stringify(r.body));

// ------------------------------------------------------------------ xóa, face-service dừng
r = await call("DELETE", "/faces/me", c1.token);
check("khách 1 xóa khuôn mặt", r.status === 204, `status ${r.status}`);
r = await call("POST", "/gate/check-in/face", org.token, gateForm(person("A", "gate")), q);
check("sau khi xóa → FACE_NOT_MATCHED", r.body?.code === "FACE_NOT_MATCHED", `${r.status} ${r.body?.code}`);
r = await call("DELETE", "/faces/me", c1.token);
check("xóa lần hai vẫn 204", r.status === 204, `status ${r.status}`);
docker(["compose", "stop", "face-service"]);
try {
  r = await call("POST", "/gate/check-in/face", org.token, gateForm(person("A", "gate")), q);
  check("face-service dừng → FACE_SERVICE_UNAVAILABLE", r.body?.code === "FACE_SERVICE_UNAVAILABLE", `${r.status} ${r.body?.code}`);
} finally {
  docker(["compose", "start", "face-service"]);
}

// ------------------------------------------------------------------ dữ liệu đã lưu
const scans = sql("ticket-db", "eventhub_ticket", `SELECT s.scan_type, s.scan_method, IFNULL(s.match_score,'-'), t.seat_label FROM ticket_scans s JOIN tickets t ON t.id=s.ticket_id WHERE t.ticket_type_id='${typeId}' ORDER BY s.scanned_at`);
console.log("ticket_scans:\n" + scans);
check("ticket_scans: FACE có match_score, QR không", /FACE\t0\.\d{4}/.test(scans) && /QR\t-/.test(scans));
const profiles = sql("face-db", "eventhub_face", "SELECT user_id FROM face_profiles");
check("face_profiles: còn khách 2, không còn khách 1", profiles.includes(c2.sub) && !profiles.includes(c1.sub));
const outbox = sql("ticket-db", "eventhub_ticket", `SELECT event_type, COUNT(*) FROM outbox_events WHERE payload LIKE '%${eventId}%' GROUP BY event_type`);
console.log("outbox:\n" + outbox);
check("outbox có ticket.checked-in và ticket.checked-out", outbox.includes("checked-in") && outbox.includes("checked-out"));

await call("DELETE", "/faces/me", c2.token);
console.log(`\n${results.length - failures}/${results.length} PASS`);
process.exit(failures ? 1 : 0);
