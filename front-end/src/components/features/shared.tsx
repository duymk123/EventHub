"use client";
import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Inbox,
  RefreshCw,
  ShieldCheck,
  LoaderCircle,
  AlertCircle,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
} from "@/components/ui/dialog";
import { useSession } from "@/hooks/use-api";
import { statusLabels } from "@/lib/labels";
import type { Event, Role } from "@/types";
import { cn } from "@/lib/utils";
export function Status({ value }: { value: string }) {
  return (
    <span
      className={cn(
        "status",
        [
          "PAID",
          "PUBLISHED",
          "ONGOING",
          "APPROVED",
          "ACTIVE",
          "ISSUED",
          "REFUNDED",
        ].includes(value)
          ? "status-green"
          : [
                "SUBMITTED",
                "UPCOMING",
                "PENDING_PAYMENT",
                "REQUESTED",
                "PROCESSING",
                "CHECKED_IN",
              ].includes(value)
            ? "status-amber"
            : ["REJECTED", "FAILED", "LOCKED", "CANCELLED"].includes(value)
              ? "status-red"
              : "status-muted",
      )}
    >
      {statusLabels[value] ?? value}
    </span>
  );
}
export function EventLifecycleStatus({
  event,
  now,
}: {
  event: Pick<Event, "status" | "startTime" | "endTime">;
  now: number;
}) {
  const end = Date.parse(event.endTime);
  if (now > 0 && end <= now && ["PUBLISHED", "CLOSED"].includes(event.status)) {
    return <Status value="ENDED" />;
  }
  if (event.status !== "PUBLISHED" || now <= 0) return <Status value={event.status} />;
  const start = Date.parse(event.startTime);
  const value = now >= end ? "ENDED" : now >= start ? "ONGOING" : "UPCOMING";
  return <Status value={value} />;
}
export function PageTitle({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p className="muted mt-3">{description}</p>}
      </div>
      {action}
    </div>
  );
}
export function Empty({
  title = "Chưa có dữ liệu",
  description = "Nội dung sẽ xuất hiện tại đây khi có cập nhật.",
  action,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Inbox size={30} />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}
/** Bốn trạng thái của màn hình dữ liệu: đang tải, lỗi (có thử lại), rỗng, có dữ liệu. */
export function DataBoundary({
  children,
  empty = false,
  loading = false,
  error = false,
  onRetry,
  title,
  description,
}: {
  children: React.ReactNode;
  empty?: boolean;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  title?: string;
  description?: string;
}) {
  if (loading)
    return (
      <div aria-label="Đang tải dữ liệu" className="skeleton-grid">
        {Array.from({ length: 4 }, (_, i) => (
          <div className="skeleton" key={i} />
        ))}
      </div>
    );
  if (error)
    return (
      <div className="empty-state">
        <AlertCircle size={36} />
        <h3>Chưa tải được nội dung</h3>
        <p>Hãy thử lại để tiếp tục.</p>
        {onRetry && (
          <Button onClick={onRetry}>
            <RefreshCw size={16} />
            Thử lại
          </Button>
        )}
      </div>
    );
  if (empty)
    return <Empty title={title} description={description} />;
  return <>{children}</>;
}
export function RoleGuard({
  roles,
  children,
}: {
  roles: Role[];
  children: React.ReactNode;
}) {
  const { user, ready } = useSession();
  if (!ready)
    return (
      <div
        className="container py-16"
        role="status"
        aria-label="Đang khôi phục phiên đăng nhập"
      >
        <div className="skeleton" />
      </div>
    );
  if (!user)
    return (
      <div className="container py-20">
        <Empty
          title="Đăng nhập để tiếp tục"
          description="Đăng nhập để lưu vé, theo dõi đơn hàng và quản lý trải nghiệm của bạn."
          action={
            <Button asChild>
              <Link href="/login">
                Đăng nhập
                <ArrowRight size={16} />
              </Link>
            </Button>
          }
        />
      </div>
    );
  if (!roles.includes(user.role) || user.status === "LOCKED")
    return (
      <div className="container py-20">
        <Empty
          title="Khu vực dành cho vai trò khác"
          description="Tài khoản của bạn không có quyền vào khu vực này."
          action={
            <Button asChild variant="secondary">
              <Link href="/">Về trang chủ</Link>
            </Button>
          }
        />
      </div>
    );
  return <>{children}</>;
}
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  busy = false,
  destructive = true,
  children,
  confirmLabel = "Xác nhận",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  onConfirm: () => void;
  busy?: boolean;
  destructive?: boolean;
  children?: React.ReactNode;
  confirmLabel?: string;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!busy) onOpenChange(v);
      }}
    >
      <DialogContent className="modal">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
        <div className="flex justify-end gap-3 mt-4">
          <Button
            disabled={busy}
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            Quay lại
          </Button>
          <Button
            disabled={busy}
            variant={destructive ? "destructive" : "default"}
            onClick={onConfirm}
          >
            {busy && <LoaderCircle className="animate-spin" size={16} />}{" "}
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
export function Pagination({
  page,
  total,
  onChange,
  pageSize = 5,
}: {
  page: number;
  total: number;
  onChange: (page: number) => void;
  pageSize?: number;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="pagination">
      <span>
        {total
          ? `${Math.min(page * pageSize + 1, total)}-${Math.min((page + 1) * pageSize, total)} trong ${total} kết quả`
          : "0 kết quả"}
      </span>
      <div>
        <Button
          size="sm"
          variant="secondary"
          disabled={page === 0}
          onClick={() => onChange(page - 1)}
        >
          Trước
        </Button>
        <span>
          {page + 1} / {pages}
        </span>
        <Button
          size="sm"
          variant="secondary"
          disabled={page + 1 >= pages}
          onClick={() => onChange(page + 1)}
        >
          Sau
        </Button>
      </div>
    </div>
  );
}
export function Benefit({ children }: { children: React.ReactNode }) {
  return (
    <span className="benefit">
      <ShieldCheck size={15} />
      {children}
    </span>
  );
}
export function Disclosure({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="disclosure">
      <button onClick={() => setOpen(!open)} aria-expanded={open}>
        {title}
        <span>
          {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </span>
      </button>
      {open && <div className="muted pb-5 leading-7">{children}</div>}
    </div>
  );
}
