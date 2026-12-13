"use client";
// Camera chụp khuôn mặt cho đăng ký (trang tài khoản) và quét mặt ở cổng. Chỉ chụp khi người dùng bấm nút; ảnh
// gửi đi là JPEG cạnh dài 640px, không lưu lại trên trình duyệt (docs/plans/face-service.md §10).
import { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, ScanFace } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cameraError, type CameraState } from "../ticket/qr-scanner";
import { checkFrame, FRAME_HINTS, loadFaceDetector, type FrameCheck } from "./face-detector";

const MESSAGES: Record<CameraState, string> = {
  off: "Bật camera để chụp khuôn mặt.",
  starting: "Đang mở camera... Nếu trình duyệt hỏi quyền camera, hãy chọn Cho phép.",
  on: "Nhìn thẳng camera, đứng nơi đủ sáng, chỉ một người trong khung hình.",
  unsupported: "Trình duyệt này không hỗ trợ camera. Dùng Chrome, Edge hoặc Firefox bản mới.",
  insecure: "Camera chỉ mở được trên trang bảo mật (http://localhost:3000 hoặc https://).",
  denied: "Chưa được cấp quyền camera. Bấm biểu tượng camera trên thanh địa chỉ, chọn Cho phép rồi thử lại.",
  "no-camera": "Không tìm thấy camera trên thiết bị này.",
  busy: "Camera đang được ứng dụng khác dùng. Tắt ứng dụng đó rồi thử lại.",
  error: "Không mở được camera. Hãy thử lại.",
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Chụp khung hình hiện tại thành JPEG cạnh dài tối đa 640px. */
function grab(video: HTMLVideoElement, canvas: HTMLCanvasElement): Promise<Blob> {
  const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("capture failed"))), "image/jpeg", 0.85),
  );
}

export function FaceCamera({
  onCapture,
  actionLabel,
  frames = 1,
  facingMode = "user",
  disabled = false,
  autoCapture = false,
}: {
  /** Nhận các ảnh đã chụp; trả Promise để nút bị khóa tới khi xử lý xong. */
  onCapture: (images: Blob[]) => unknown;
  actionLabel: string;
  /** Số khung hình chụp liên tiếp, cách nhau 300ms (đăng ký dùng 3). */
  frames?: number;
  facingMode?: "user" | "environment";
  disabled?: boolean;
  /**
   * Tự chụp khi thấy đúng một khuôn mặt đủ lớn, ở giữa, giữ yên khoảng 0,6 giây (cổng soát vé). Sau mỗi lần chụp
   * chờ người đó rời khung hình (hoặc 6 giây) mới chụp tiếp, để không quét lại cùng một người.
   */
  autoCapture?: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [state, setState] = useState<CameraState>("off");
  const [capturing, setCapturing] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const busy = useRef(false);
  const blocked = useRef(disabled);
  useEffect(() => {
    blocked.current = disabled;
  }, [disabled]);

  function release() {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }

  async function start() {
    if (!window.isSecureContext) return setState("insecure");
    if (!navigator.mediaDevices?.getUserMedia) return setState("unsupported");
    setState("starting");
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (video.current) {
        video.current.srcObject = stream.current;
        await video.current.play();
      }
      setState("on");
    } catch (error) {
      release();
      setState(cameraError(error));
    }
  }

  async function capture() {
    if (busy.current || !video.current || !canvas.current || video.current.readyState < 2) return;
    busy.current = true;
    setCapturing(true);
    try {
      const images: Blob[] = [];
      for (let i = 0; i < frames; i++) {
        if (i > 0) await sleep(300);
        images.push(await grab(video.current, canvas.current));
      }
      await onCapture(images);
    } finally {
      busy.current = false;
      setCapturing(false);
    }
  }
  const captureRef = useRef(capture);
  useEffect(() => {
    captureRef.current = capture;
  });

  // Phát hiện mặt trong trình duyệt: luôn hiện gợi ý; autoCapture thì tự chụp khi khung hình đạt.
  useEffect(() => {
    if (state !== "on") return;
    let stopped = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    let stable = 0;
    // Sau một lần chụp: chờ không còn mặt trong khung hình hoặc hết 6 giây.
    let waitUntil = 0;
    let waitingForExit = false;
    void loadFaceDetector().then((detector) => {
      if (stopped || !detector) return;
      timer = setInterval(() => {
        const el = video.current;
        if (!el || el.readyState < 2 || busy.current) return;
        let check: FrameCheck;
        try {
          check = checkFrame(detector, el, performance.now());
        } catch {
          return;
        }
        setHint(FRAME_HINTS[check]);
        if (!autoCapture || blocked.current) return;
        const now = Date.now();
        if (waitingForExit) {
          if (check === "none" || now > waitUntil) waitingForExit = false;
          else return;
        }
        stable = check === "ok" ? stable + 1 : 0;
        if (stable >= 3) {
          stable = 0;
          waitingForExit = true;
          waitUntil = now + 6000;
          void captureRef.current();
        }
      }, 200);
    });
    return () => {
      stopped = true;
      clearInterval(timer);
      setHint(null);
    };
  }, [state, autoCapture]);

  useEffect(() => () => release(), []);

  const on = state === "on";
  return (
    <div className="scanner-preview">
      <video
        ref={video}
        muted
        playsInline
        aria-label="Camera chụp khuôn mặt"
        // Camera trước hiển thị như gương cho dễ canh mặt; ảnh gửi đi không bị lật.
        style={{
          display: on ? "block" : "none",
          width: "100%",
          borderRadius: 12,
          transform: facingMode === "user" ? "scaleX(-1)" : undefined,
        }}
      />
      <canvas ref={canvas} hidden />
      {!on && <ScanFace size={90} strokeWidth={1} />}
      <span role="status">{on && hint ? hint : MESSAGES[state]}</span>
      {on && autoCapture && <span className="muted text-xs">Tự chụp khi thấy rõ khuôn mặt, hoặc bấm nút.</span>}
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {on ? (
          <>
            <Button type="button" size="sm" disabled={disabled || capturing} onClick={() => void capture()}>
              <ScanFace size={15} />
              {capturing ? "Đang chụp..." : actionLabel}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                release();
                setState("off");
              }}
            >
              <CameraOff size={15} />
              Tắt camera
            </Button>
          </>
        ) : (
          state !== "unsupported" &&
          state !== "insecure" &&
          state !== "starting" && (
            <Button type="button" size="sm" onClick={() => void start()}>
              <Camera size={15} />
              {state === "off" ? "Bật camera" : "Thử lại"}
            </Button>
          )
        )}
      </div>
    </div>
  );
}

/**
 * Bật mặc định, khớp eventhub.face.enabled=true của ticket-service. Đặt NEXT_PUBLIC_FACE_CHECKIN=false để ẩn mục
 * Khuôn mặt ở trang tài khoản và công tắc QR/Khuôn mặt ở trang soát vé (chỉ dùng QR).
 */
export const FACE_ENABLED = process.env.NEXT_PUBLIC_FACE_CHECKIN !== "false";
