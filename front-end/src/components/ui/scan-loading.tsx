import type { CSSProperties } from "react";

// Mã QR thu nhỏ 7×7 (gợi vé điện tử): 2 = ô hồng ở 4 góc, 1 = ô tím, 0 = trống. Tia quét chạy lên xuống.
const PATTERN = [
  [2, 2, 1, 0, 1, 2, 2],
  [2, 0, 1, 1, 0, 0, 2],
  [1, 1, 0, 1, 1, 0, 0],
  [0, 1, 1, 0, 1, 0, 1],
  [1, 0, 1, 1, 0, 1, 1],
  [2, 0, 0, 1, 1, 0, 2],
  [2, 2, 1, 0, 0, 2, 2],
];

/** Loader dạng quét mã QR, dùng khi tải trang, chuyển trang và mở sự kiện. */
export function ScanLoading({ label = "Đang tải trang" }: { label?: string }) {
  return (
    <div className="scan-loading" role="status" aria-label={label}>
      <span className="scan-loading-frame" aria-hidden="true">
        <span className="scan-loading-corner tl" />
        <span className="scan-loading-corner tr" />
        <span className="scan-loading-corner bl" />
        <span className="scan-loading-corner br" />
        <span className="scan-loading-grid">
          {PATTERN.flatMap((row, r) =>
            row.map((cell, c) => (
              <span
                key={`${r}-${c}`}
                className={cell === 2 ? "accent" : cell === 1 ? "on" : undefined}
                style={{ "--cell-delay": `${(r * 7 + c * 3) % 11 * 90}ms` } as CSSProperties}
              />
            )),
          )}
        </span>
        <span className="scan-loading-beam" />
      </span>
      <span className="scan-loading-label">{label}</span>
    </div>
  );
}
