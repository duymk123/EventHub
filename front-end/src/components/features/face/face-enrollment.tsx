"use client";
// Mục "Khuôn mặt" trong trang tài khoản khách: xin đồng ý, đăng ký, đăng ký lại, xóa (docs/plans/face-service.md
// §3.1, §9, §10). Chỉ embedding đã mã hóa được lưu ở face-service; ảnh không được lưu.
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Camera, Save, ScanFace, ShieldCheck, Trash2, Upload } from "lucide-react";
import Image from "next/image";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAction, useRefresh } from "@/hooks/use-api";
import { faceApi } from "@/lib/api/endpoints";
import { dateLabel } from "@/lib/utils";
import { ConfirmDialog } from "../shared";
import { FaceCamera } from "./face-camera";
import { checkImage, loadImageFaceDetector, type ImageCheck } from "./face-detector";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_BYTES = 1024 * 1024;

const IMAGE_CHECK_MESSAGES: Record<Exclude<ImageCheck, "ok">, string> = {
  none: "Không tìm thấy khuôn mặt. Hãy chọn ảnh có thấy rõ mặt.",
  many: "Ảnh có nhiều người. Hãy chọn ảnh chỉ có một khuôn mặt.",
  small: "Khuôn mặt quá nhỏ. Hãy chọn ảnh chụp gần hơn.",
  "off-center": "Hãy chọn ảnh có khuôn mặt nằm gần chính giữa.",
  dark: "Ảnh quá tối. Hãy chọn ảnh đủ sáng hoặc chụp ở nơi sáng hơn.",
  bright: "Ảnh bị chói hoặc quá sáng. Hãy chọn ảnh khác, tránh ngược sáng.",
  blurry: "Ảnh bị mờ. Hãy chọn ảnh rõ nét hơn hoặc chụp lại.",
};

async function prepareFacePhoto(file: File): Promise<File> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Chỉ nhận ảnh JPG, PNG hoặc WebP.");
  }
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("Ảnh tải lên phải nhỏ hơn 10 MB.");

  const bitmap = await createImageBitmap(file);
  try {
    if (Math.min(bitmap.width, bitmap.height) < 480) {
      throw new Error("Ảnh cần có cạnh ngắn tối thiểu 480 px để đủ rõ.");
    }

    const detector = await loadImageFaceDetector();
    if (!detector) throw new Error("Không tải được công cụ kiểm tra ảnh. Hãy thử lại hoặc chụp ảnh bằng camera.");
    const check = checkImage(detector, bitmap);
    if (check !== "ok") throw new Error(IMAGE_CHECK_MESSAGES[check]);

    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Trình duyệt không đọc được ảnh này.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    for (const quality of [0.92, 0.86, 0.8, 0.74]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= MAX_IMAGE_BYTES) {
        return new File([blob], "face-upload.jpg", { type: "image/jpeg", lastModified: file.lastModified });
      }
    }
    throw new Error("Ảnh không thể nén đủ rõ. Hãy chọn ảnh nhỏ hơn hoặc chụp lại.");
  } finally {
    bitmap.close();
  }
}

type FacePhoto = { file: File; preview: string };

export function FaceEnrollment() {
  const query = useQuery({ queryKey: ["face-profile"], queryFn: faceApi.mine });
  const { busy, run } = useAction();
  const refresh = useRefresh();
  const [consent, setConsent] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [photos, setPhotos] = useState<FacePhoto[]>([]);
  const [checkingPhotos, setCheckingPhotos] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [mode, setMode] = useState<"upload" | "camera" | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const profile = query.data;

  useEffect(() => () => photos.forEach(({ preview }) => URL.revokeObjectURL(preview)), [photos]);

  async function selectPhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (!files.length) return;
    setPhotos([]);
    setUploadError(null);
    if (files.length > 3) {
      setUploadError("Chỉ chọn tối đa 3 ảnh. Hãy chọn lại ảnh hoặc chuyển sang chụp bằng camera.");
      return;
    }

    setCheckingPhotos(true);
    try {
      const prepared = await Promise.all(files.map(prepareFacePhoto));
      setPhotos(prepared.map((file) => ({ file, preview: URL.createObjectURL(file) })));
    } catch (error) {
      setPhotos([]);
      setUploadError(error instanceof Error ? error.message : "Không thể đọc ảnh đã chọn.");
    } finally {
      setCheckingPhotos(false);
    }
  }

  function chooseMode(nextMode: "upload" | "camera") {
    setMode(nextMode);
    setPhotos([]);
    setUploadError(null);
  }

  function enrolled() {
    toast.success("Đã đăng ký khuôn mặt", { description: "Bạn có thể check-in bằng khuôn mặt ở cổng." });
    setCapturing(false);
    setConsent(false);
    setPhotos([]);
    setMode(null);
    setUploadError(null);
    void refresh(["face-profile"]);
  }

  function enrollFromCamera(images: Blob[]) {
    if (!profile) return;
    return run(
      // Gửi mọi khung; face-service kiểm liveness từng khung và bỏ khung nhòe/chớp mắt.
      () => faceApi.enroll(images, profile.currentConsentVersion, undefined, "CAMERA"),
      enrolled,
    );
  }

  function saveUploadedPhotos() {
    if (!profile || photos.length === 0) return;
    return run(
      () => faceApi.enroll(photos.map(({ file }) => file), profile.currentConsentVersion, undefined, "UPLOAD"),
      enrolled,
    );
  }

  return (
    <section className="panel mt-6">
      <h2 className="text-xl font-semibold mb-3">Check-in bằng khuôn mặt</h2>
      {query.isLoading && <p className="muted">Đang tải...</p>}
      {query.isError && (
        <p className="muted">
          Chưa tải được trạng thái khuôn mặt.{" "}
          <Button type="button" variant="link" size="sm" onClick={() => void query.refetch()}>
            Thử lại
          </Button>
        </p>
      )}
      {profile && (
        <>
          {profile.enrolled ? (
            <div className="notice-box mb-4">
              <ShieldCheck size={18} />
              <p>
                Đã đăng ký{profile.enrolledAt ? ` ngày ${dateLabel(profile.enrolledAt)}` : ""}. Ở cổng, nhân viên có thể
                nhận ra bạn mà không cần mở mã QR. QR trên vé vẫn luôn dùng được.
              </p>
            </div>
          ) : (
            <p className="muted mb-4">
              Không muốn mở mã QR ở cổng? Đăng ký khuôn mặt để nhân viên nhận ra bạn khi bạn có vé của sự kiện. Tính
              năng này hoàn toàn tự nguyện.
            </p>
          )}

          {capturing ? (
            <>
              <label className="flex gap-2 items-start text-sm mb-4">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                />
                <span>
                  Tôi đồng ý cho EventHub dùng dữ liệu khuôn mặt của tôi <strong>chỉ để check-in sự kiện</strong>.
                  EventHub không lưu ảnh, chỉ lưu một dãy số đặc trưng khuôn mặt đã mã hóa. Ảnh chụp ở cổng chỉ dùng
                  để so khớp rồi bỏ. Tôi có thể xóa dữ liệu này bất cứ lúc nào tại đây. (Phiên bản điều khoản{" "}
                  {profile.currentConsentVersion})
                </span>
              </label>
              {consent ? (
                <>
                  <div className="mb-4 grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant={mode === "upload" ? "default" : "secondary"}
                      disabled={busy || checkingPhotos}
                      onClick={() => chooseMode("upload")}
                    >
                      <Upload size={16} />
                      Tải ảnh lên
                    </Button>
                    <Button
                      type="button"
                      variant={mode === "camera" ? "default" : "secondary"}
                      disabled={busy || checkingPhotos}
                      onClick={() => chooseMode("camera")}
                    >
                      <Camera size={16} />
                      Chụp ảnh
                    </Button>
                  </div>

                  {mode === "upload" && (
                    <div className="mb-4 rounded-lg border p-3">
                      <p className="text-sm font-medium">Ảnh cần đạt các yêu cầu sau</p>
                      <p className="muted mt-2 text-xs">
                        Tối đa 3 ảnh JPG, PNG hoặc WebP, mỗi ảnh dưới 10 MB. Ảnh phải rõ, đủ sáng, chỉ có một người,
                        mặt nhìn thẳng và ở gần giữa; cạnh ngắn tối thiểu 480 px.
                      </p>
                      <input
                        ref={photoInput}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        disabled={busy || checkingPhotos}
                        onChange={(event) => void selectPhotos(event)}
                        className="sr-only"
                        tabIndex={-1}
                        aria-hidden="true"
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        className="mt-3"
                        disabled={busy || checkingPhotos}
                        onClick={() => photoInput.current?.click()}
                      >
                        <Upload size={16} />
                        {photos.length ? "Chọn ảnh khác" : "Chọn ảnh tải lên"}
                      </Button>
                      {checkingPhotos && <p className="mt-3 text-sm" role="status">Đang kiểm tra ảnh...</p>}
                      {uploadError && (
                        <div className="mt-3 rounded-md border border-destructive/40 bg-destructive/5 p-3" role="alert">
                          <p className="text-sm font-medium">Ảnh chưa đạt chuẩn</p>
                          <p className="mt-1 text-sm">{uploadError} Hãy dùng ảnh khác hoặc chọn “Chụp ảnh”.</p>
                          <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => chooseMode("camera")}>
                            <Camera size={15} />
                            Chụp ảnh bằng camera
                          </Button>
                        </div>
                      )}
                      {photos.length > 0 && (
                        <div className="mt-3" aria-label="Ảnh đạt yêu cầu">
                          <p className="text-sm font-medium text-green-700" role="status">
                            Ảnh đạt yêu cầu
                          </p>
                          <div className="mt-2 flex flex-wrap gap-3">
                            {photos.map(({ file, preview }, index) => (
                              <div key={`${file.name}-${index}`} className="flex items-center gap-2">
                                <Image
                                  unoptimized
                                  src={preview}
                                  alt={`Ảnh khuôn mặt đã chọn ${index + 1}`}
                                  width={64}
                                  height={64}
                                  className="h-16 w-16 rounded-md object-cover"
                                />
                                <span className="text-xs">Ảnh {index + 1}</span>
                              </div>
                            ))}
                          </div>
                          <p className="muted mt-3 text-xs">
                            Ảnh sẽ được lưu ngay. Khi check-in, camera tại cổng sẽ xác nhận người thật và so khớp với
                            khuôn mặt đã đăng ký.
                          </p>
                          <Button
                            type="button"
                            className="mt-3"
                            disabled={busy || checkingPhotos}
                            onClick={() => void saveUploadedPhotos()}
                          >
                            <Save size={16} />
                            {busy ? "Đang lưu..." : "Lưu ảnh và đăng ký"}
                          </Button>
                        </div>
                      )}
                    </div>
                  )}

                  {mode === "camera" && (
                    <FaceCamera
                      frames={5}
                      facingMode="user"
                      actionLabel={busy ? "Đang đăng ký..." : "Chụp và đăng ký"}
                      disabled={busy}
                      onCapture={enrollFromCamera}
                    />
                  )}
                </>
              ) : (
                <p className="muted text-xs mb-3">Đánh dấu đồng ý để bật camera.</p>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="mt-3"
                onClick={() => {
                  setCapturing(false);
                  setPhotos([]);
                  setMode(null);
                  setUploadError(null);
                }}
              >
                Hủy
              </Button>
            </>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => setCapturing(true)}>
                <ScanFace size={16} />
                {profile.enrolled ? "Đăng ký lại" : "Đăng ký khuôn mặt"}
              </Button>
              {profile.enrolled && (
                <Button type="button" variant="secondary" onClick={() => setConfirmDelete(true)}>
                  <Trash2 size={16} />
                  Xóa dữ liệu khuôn mặt
                </Button>
              )}
            </div>
          )}
        </>
      )}
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Xóa dữ liệu khuôn mặt?"
        description="Dữ liệu khuôn mặt của bạn sẽ bị xóa ngay. Từ lúc này bạn check-in bằng mã QR trên vé; muốn dùng lại khuôn mặt thì đăng ký lại."
        busy={busy}
        confirmLabel="Xóa"
        onConfirm={() =>
          void run(
            () => faceApi.remove(),
            () => {
              setConfirmDelete(false);
              toast.success("Đã xóa dữ liệu khuôn mặt");
              void refresh(["face-profile"]);
            },
          )
        }
      />
    </section>
  );
}
