"use client";
// Mục "Khuôn mặt" trong trang tài khoản khách: xin đồng ý, đăng ký, đăng ký lại, xóa (docs/plans/face-service.md
// §3.1, §9, §10). Chỉ embedding đã mã hóa được lưu ở face-service; ảnh không được lưu.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ScanFace, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAction, useRefresh } from "@/hooks/use-api";
import { faceApi } from "@/lib/api/endpoints";
import { dateLabel } from "@/lib/utils";
import { ConfirmDialog } from "../shared";
import { FaceCamera } from "./face-camera";

export function FaceEnrollment() {
  const query = useQuery({ queryKey: ["face-profile"], queryFn: faceApi.mine });
  const { busy, run } = useAction();
  const refresh = useRefresh();
  const [consent, setConsent] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const profile = query.data;

  function enroll(images: Blob[]) {
    if (!profile) return;
    return run(
      () => faceApi.enroll(images, profile.currentConsentVersion),
      () => {
        toast.success("Đã đăng ký khuôn mặt", { description: "Bạn có thể check-in bằng khuôn mặt ở cổng." });
        setCapturing(false);
        setConsent(false);
        void refresh(["face-profile"]);
      },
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
                <FaceCamera
                  frames={3}
                  facingMode="user"
                  actionLabel={busy ? "Đang đăng ký..." : "Chụp và đăng ký"}
                  disabled={busy}
                  onCapture={enroll}
                />
              ) : (
                <p className="muted text-xs mb-3">Đánh dấu đồng ý để bật camera.</p>
              )}
              <Button type="button" variant="ghost" size="sm" className="mt-3" onClick={() => setCapturing(false)}>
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
