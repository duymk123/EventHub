// Chép WASM của @mediapipe/tasks-vision vào public/mediapipe/wasm để trang tự phục vụ
// (face-detector.ts gọi FilesetResolver.forVisionTasks("/mediapipe/wasm"), không qua CDN).
// Chạy tự động ở predev/prebuild; thư mục đích nằm trong .gitignore.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm");
const dest = join(root, "public", "mediapipe", "wasm");

if (!existsSync(src)) {
  // Không chặn dev/build: thiếu WASM thì camera vẫn dùng nút chụp thủ công.
  console.warn(`[copy-mediapipe] Không thấy ${src}; bỏ qua (chạy npm install trước).`);
  process.exit(0);
}

mkdirSync(dest, { recursive: true });
const files = readdirSync(src).filter((f) => f.endsWith(".js") || f.endsWith(".wasm"));
for (const f of files) copyFileSync(join(src, f), join(dest, f));
console.log(`[copy-mediapipe] Đã chép ${files.length} file vào public/mediapipe/wasm`);
