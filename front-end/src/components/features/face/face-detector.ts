// Phát hiện mặt ngay trong trình duyệt bằng MediaPipe BlazeFace (F3, docs/plans/face-service.md §10): chỉ để
// hướng dẫn người dùng và tự chụp khi khung hình đạt yêu cầu. Nhận diện thật vẫn ở face-service.
// WASM và model tải từ chính trang (public/mediapipe), không qua CDN; tải lỗi thì camera vẫn dùng nút bấm.
import type { FaceDetector } from "@mediapipe/tasks-vision";

let loading: Promise<FaceDetector | null> | null = null;
let imageLoading: Promise<FaceDetector | null> | null = null;

/** Tạo một lần, dùng chung giữa các lần bật camera. Trả null nếu trình duyệt không chạy được. */
export function loadFaceDetector(): Promise<FaceDetector | null> {
  loading ??= (async () => {
    try {
      const vision = await import("@mediapipe/tasks-vision");
      const fileset = await vision.FilesetResolver.forVisionTasks("/mediapipe/wasm");
      return await vision.FaceDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: "/mediapipe/blaze_face_short_range.tflite", delegate: "CPU" },
        runningMode: "VIDEO",
        minDetectionConfidence: 0.6,
      });
    } catch {
      loading = null;
      return null;
    }
  })();
  return loading;
}

/** Detector riêng cho ảnh tĩnh tải lên; dùng cùng model nội bộ với khung camera. */
export function loadImageFaceDetector(): Promise<FaceDetector | null> {
  imageLoading ??= (async () => {
    try {
      const vision = await import("@mediapipe/tasks-vision");
      const fileset = await vision.FilesetResolver.forVisionTasks("/mediapipe/wasm");
      return await vision.FaceDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: "/mediapipe/blaze_face_short_range.tflite", delegate: "CPU" },
        runningMode: "IMAGE",
        minDetectionConfidence: 0.6,
      });
    } catch {
      imageLoading = null;
      return null;
    }
  })();
  return imageLoading;
}

export type ImageCheck = "none" | "many" | "small" | "off-center" | "dark" | "bright" | "blurry" | "ok";

/** Sàng lọc ảnh tải lên trước khi gửi: đúng một mặt, đủ lớn và gần giữa ảnh. */
export function checkImage(detector: FaceDetector, image: ImageBitmap): ImageCheck {
  const boxes = detector
    .detect(image)
    .detections.map((d) => d.boundingBox)
    .filter((b): b is NonNullable<typeof b> => Boolean(b))
    .sort((a, b) => b.width * b.height - a.width * a.height);
  if (!boxes.length) return "none";
  const [face, second] = boxes;
  if (second && second.width >= face.width * 0.7) return "many";
  const longest = Math.max(image.width, image.height);
  if (Math.min(face.width, face.height) < longest * 0.2) return "small";
  const cx = (face.originX + face.width / 2) / image.width;
  const cy = (face.originY + face.height / 2) / image.height;
  if (cx < 0.25 || cx > 0.75 || cy < 0.2 || cy > 0.8) return "off-center";

  const left = Math.max(0, face.originX);
  const top = Math.max(0, face.originY);
  const right = Math.min(image.width, face.originX + face.width);
  const bottom = Math.min(image.height, face.originY + face.height);
  const crop = document.createElement("canvas");
  crop.width = 96;
  crop.height = 96;
  const context = crop.getContext("2d", { willReadFrequently: true });
  if (!context || right <= left || bottom <= top) return "none";
  context.drawImage(image, left, top, right - left, bottom - top, 0, 0, crop.width, crop.height);
  const { data } = context.getImageData(0, 0, crop.width, crop.height);
  const gray = new Float32Array(crop.width * crop.height);
  let brightness = 0;
  for (let i = 0; i < gray.length; i++) {
    const offset = i * 4;
    const value = data[offset] * 0.299 + data[offset + 1] * 0.587 + data[offset + 2] * 0.114;
    gray[i] = value;
    brightness += value;
  }
  brightness /= gray.length;
  if (brightness < 35) return "dark";
  if (brightness > 225) return "bright";

  let laplacianSum = 0;
  let laplacianSquaredSum = 0;
  let count = 0;
  for (let y = 1; y < crop.height - 1; y++) {
    for (let x = 1; x < crop.width - 1; x++) {
      const i = y * crop.width + x;
      const value = gray[i - crop.width] + gray[i - 1] + gray[i + 1] + gray[i + crop.width] - 4 * gray[i];
      laplacianSum += value;
      laplacianSquaredSum += value * value;
      count++;
    }
  }
  const sharpness = laplacianSquaredSum / count - (laplacianSum / count) ** 2;
  if (sharpness < 12) return "blurry";
  return "ok";
}

export type FrameCheck = "none" | "many" | "small" | "off-center" | "dark" | "moving" | "ok";

export const FRAME_HINTS: Record<FrameCheck, string> = {
  none: "Chưa thấy khuôn mặt trong khung hình.",
  many: "Chỉ một người đứng trước camera.",
  small: "Lại gần camera hơn một chút.",
  "off-center": "Đưa khuôn mặt vào giữa khung hình.",
  dark: "Khuôn mặt đang tối: đứng nơi sáng hơn, đừng quay lưng về phía đèn hoặc cửa sổ.",
  moving: "Giữ yên đầu một chút...",
  ok: "Giữ yên...",
};

/** Cạnh dài của ảnh gửi lên face-service (server cũng thu ảnh về 1280). Dùng chung với face-camera. */
export const SEND_LONG_SIDE = 1280;
/** face-service từ chối mặt nhỏ hơn 80 px (FACE_MIN_SIZE); ở đây đòi ~110 px trên ảnh gửi đi cho chắc. */
const MIN_FACE_PX = 110;
/** Độ sáng trung bình (0–255) của vùng mặt dưới mức này thì liveness và nhận diện kém hẳn. */
const MIN_BRIGHTNESS = 55;

let probe: CanvasRenderingContext2D | null | undefined;

/** Độ sáng trung bình vùng mặt, đọc trên canvas 24x24 (rẻ, chạy mỗi 200 ms được). */
function brightness(video: HTMLVideoElement, x: number, y: number, w: number, h: number): number {
  if (probe === undefined) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 24;
    probe = canvas.getContext("2d", { willReadFrequently: true });
  }
  if (!probe) return 255;
  probe.drawImage(video, x, y, w, h, 0, 0, 24, 24);
  const data = probe.getImageData(0, 0, 24, 24).data;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  return sum / (data.length / 4);
}

export interface FrameResult {
  check: FrameCheck;
  /** Tâm mặt theo tỉ lệ khung hình (0–1), để kiểm người đã đứng yên chưa. */
  center?: { x: number; y: number };
}

/**
 * Kiểm khung hình như face-service sẽ kiểm: đúng một mặt nổi bật, đủ lớn trên ảnh gửi đi, nằm gần giữa, đủ sáng.
 * Truyền tâm mặt của lần kiểm trước để báo "moving" khi người còn đang di chuyển (ảnh sẽ nhòe).
 */
export function checkFrame(
  detector: FaceDetector,
  video: HTMLVideoElement,
  now: number,
  previous?: { x: number; y: number },
): FrameResult {
  const boxes = detector
    .detectForVideo(video, now)
    .detections.map((d) => d.boundingBox)
    .filter((b): b is NonNullable<typeof b> => Boolean(b))
    .sort((a, b) => b.width * b.height - a.width * a.height);
  if (!boxes.length) return { check: "none" };
  const [face, second] = boxes;
  if (second && second.width >= face.width * 0.7) return { check: "many" };
  const center = {
    x: (face.originX + face.width / 2) / video.videoWidth,
    y: (face.originY + face.height / 2) / video.videoHeight,
  };
  const scale = Math.min(1, SEND_LONG_SIDE / Math.max(video.videoWidth, video.videoHeight));
  if (Math.min(face.width, face.height) * scale < MIN_FACE_PX) return { check: "small", center };
  if (center.x < 0.2 || center.x > 0.8 || center.y < 0.15 || center.y > 0.85) return { check: "off-center", center };
  if (brightness(video, face.originX, face.originY, face.width, face.height) < MIN_BRIGHTNESS) {
    return { check: "dark", center };
  }
  if (previous && Math.hypot(center.x - previous.x, center.y - previous.y) > 0.03) return { check: "moving", center };
  return { check: "ok", center };
}
