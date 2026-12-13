"use client";
// Camera chụp khuôn mặt cho đăng ký (trang tài khoản) và quét mặt ở cổng. Ảnh gửi đi là JPEG cạnh dài 1280px (mặt
// đủ nhiều điểm ảnh khi đứng cách camera ~1 m), không lưu lại trên trình duyệt (docs/plans/face-service.md §10).
import { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, ScanFace } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cameraError, type CameraState } from "../ticket/qr-scanner";
import { checkFrame, FRAME_HINTS, loadFaceDetector, SEND_LONG_SIDE, type FrameResult } from "./face-detector";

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

/** Lần tự chụp ở cổng: canRetry = được thử lại ngay nếu lần này không nhận ra (tối đa AUTO_ATTEMPTS lần mỗi người). */
export interface CaptureAttempt {
  auto: boolean;
  canRetry: boolean;
}

/** Số lần tự chụp cho một người đứng trước camera trước khi chờ họ rời khung hình. */
const AUTO_ATTEMPTS = 3;
const RETRY_DELAY = 1200;

/** Chụp khung hình hiện tại thành JPEG cạnh dài tối đa SEND_LONG_SIDE. */
function grab(video: HTMLVideoElement, canvas: HTMLCanvasElement): Promise<Blob> {
  const scale = Math.min(1, SEND_LONG_SIDE / Math.max(video.videoWidth, video.videoHeight));
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("capture failed"))), "image/jpeg", 0.92),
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
  /**
   * Nhận các ảnh đã chụp; trả Promise để nút bị khóa tới khi xử lý xong. Khi tự chụp, trả false nghĩa là chưa nhận
   * ra: camera chụp lại sau RETRY_DELAY nếu attempt.canRetry.
   */
  onCapture: (images: Blob[], attempt: CaptureAttempt) => unknown;
  actionLabel: string;
  /** Số khung hình chụp liên tiếp, cách nhau 250ms (đăng ký dùng 5; server bỏ khung nhòe/chớp mắt). */
  frames?: number;
  facingMode?: "user" | "environment";
  disabled?: boolean;
  /**
   * Tự chụp khi thấy đúng một khuôn mặt đủ lớn, ở giữa, đủ sáng, giữ yên khoảng 0,6 giây (cổng soát vé). Không nhận
   * ra thì thử lại tối đa AUTO_ATTEMPTS lần; xong một người thì chờ họ rời khung hình (hoặc 6 giây) mới chụp tiếp.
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
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          frameRate: { ideal: 30 },
        },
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

  async function capture(attempt: CaptureAttempt = { auto: false, canRetry: false }) {
    if (busy.current || !video.current || !canvas.current || video.current.readyState < 2) return;
    busy.current = true;
    setCapturing(true);
    try {
      const images: Blob[] = [];
      for (let i = 0; i < frames; i++) {
        if (i > 0) await sleep(250);
        images.push(await grab(video.current, canvas.current));
      }
      return await onCapture(images, attempt);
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
    let previous: FrameResult["center"];
    // Xong một người (nhận ra, hoặc hết lượt thử): chờ không còn mặt trong khung hình hoặc hết 6 giây.
    let waitUntil = 0;
    let waitingForExit = false;
    // Chưa nhận ra nhưng còn lượt: chụp lại sau thời điểm này.
    let retryAt = 0;
    let attempts = 0;
    void loadFaceDetector().then((detector) => {
      if (stopped || !detector) return;
      timer = setInterval(() => {
        const el = video.current;
        if (!el || el.readyState < 2 || busy.current) return;
        let frame: FrameResult;
        try {
          frame = checkFrame(detector, el, performance.now(), previous);
        } catch {
          return;
        }
        previous = frame.center;
        const check = frame.check;
        setHint(FRAME_HINTS[check]);
        if (!autoCapture || blocked.current) return;
        const now = Date.now();
        if (waitingForExit) {
          if (check === "none" || now > waitUntil) {
            waitingForExit = false;
            attempts = 0;
          } else return;
        }
        // Người cũ đã đi mà chưa kịp hết lượt thử: người tiếp theo được đủ lượt.
        if (check === "none") attempts = 0;
        if (now < retryAt) return;
        stable = check === "ok" ? stable + 1 : 0;
        if (stable >= 3) {
          stable = 0;
          attempts++;
          const canRetry = attempts < AUTO_ATTEMPTS;
          // Mặc định coi như xong người này; kết quả "chưa nhận ra" bên dưới mở lại lượt thử.
          waitingForExit = true;
          waitUntil = now + 6000;
          void captureRef.current({ auto: true, canRetry }).then((result) => {
            if (result === false && canRetry) {
              waitingForExit = false;
              retryAt = Date.now() + RETRY_DELAY;
            } else {
              attempts = 0;
            }
          });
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
      <div className="relative w-full overflow-hidden rounded-xl bg-black" style={{ display: on ? "block" : "none" }}>
        <video
          ref={video}
          muted
          playsInline
          aria-label="Camera chụp khuôn mặt"
          // Giữ preview cùng chiều với luồng video gốc, không lật như gương.
          style={{
            display: "block",
            width: "100%",
            borderRadius: 12,
            transform: "none",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 h-[78%] w-[42%] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-2 border-dashed border-white shadow-[0_0_0_999px_rgba(12,18,30,0.24)]"
        />
      </div>
      <canvas ref={canvas} hidden />
      {!on && <ScanFace size={90} strokeWidth={1} />}
      <span role="status">{on && hint ? hint : MESSAGES[state]}</span>
      {on && <span className="muted text-xs">Canh khuôn mặt bên trong khung oval.</span>}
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
