// Phát hiện mặt ngay trong trình duyệt bằng MediaPipe BlazeFace (F3, docs/plans/face-service.md §10): chỉ để
// hướng dẫn người dùng và tự chụp khi khung hình đạt yêu cầu. Nhận diện thật vẫn ở face-service.
// WASM và model tải từ chính trang (public/mediapipe), không qua CDN; tải lỗi thì camera vẫn dùng nút bấm.
import type { FaceDetector } from "@mediapipe/tasks-vision";

let loading: Promise<FaceDetector | null> | null = null;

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

export type FrameCheck = "none" | "many" | "small" | "off-center" | "ok";

export const FRAME_HINTS: Record<FrameCheck, string> = {
  none: "Chưa thấy khuôn mặt trong khung hình.",
  many: "Chỉ một người đứng trước camera.",
  small: "Lại gần camera hơn một chút.",
  "off-center": "Đưa khuôn mặt vào giữa khung hình.",
  ok: "Giữ yên...",
};

/**
 * Kiểm khung hình như face-service sẽ kiểm: đúng một mặt nổi bật, đủ lớn so với ảnh gửi đi (cạnh dài 640px, mặt
 * ≥ 100px ở server → ở đây ≥ 20% cạnh dài cho chắc), nằm gần giữa.
 */
export function checkFrame(detector: FaceDetector, video: HTMLVideoElement, now: number): FrameCheck {
  const boxes = detector
    .detectForVideo(video, now)
    .detections.map((d) => d.boundingBox)
    .filter((b): b is NonNullable<typeof b> => Boolean(b))
    .sort((a, b) => b.width * b.height - a.width * a.height);
  if (!boxes.length) return "none";
  const [face, second] = boxes;
  if (second && second.width >= face.width * 0.7) return "many";
  const longest = Math.max(video.videoWidth, video.videoHeight);
  if (Math.min(face.width, face.height) < longest * 0.2) return "small";
  const cx = (face.originX + face.width / 2) / video.videoWidth;
  const cy = (face.originY + face.height / 2) / video.videoHeight;
  if (cx < 0.25 || cx > 0.75 || cy < 0.2 || cy > 0.8) return "off-center";
  return "ok";
}
