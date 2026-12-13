import type { CSSProperties } from "react";

// Độ rộng (px) từng vạch mã vạch trên cuống vé; nhấp nháy lệch nhịp như đang được quét.
const BARS = [2, 1.5, 3, 1.5, 2, 4, 1.5];

/** Loader dạng tấm vé, dùng khi tải trang, chuyển trang và mở sự kiện. */
export function TicketLoading({ label = "Đang tải trang" }: { label?: string }) {
  return (
    <div className="ticket-loading" role="status" aria-label={label}>
      <span className="ticket-loading-main">
        <span className="ticket-loading-brand" aria-hidden="true">
          EventHub
        </span>
        <span className="ticket-loading-label">{label}</span>
      </span>
      <span className="ticket-loading-stub" aria-hidden="true">
        {BARS.map((width, i) => (
          <span key={i} style={{ "--bar-w": `${width}px`, "--bar-delay": `${i * 110}ms` } as CSSProperties} />
        ))}
      </span>
    </div>
  );
}
