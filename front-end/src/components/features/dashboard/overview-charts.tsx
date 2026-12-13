"use client";
// Khung ô biểu đồ dùng chung cho trang Tổng quan của Admin và Ban tổ chức:
// ô có tiêu đề + xuất XLSX/PDF, donut kèm bảng, cột ngang, cột dọc. Không gọi API.
// Hiệu ứng (cột mọc, donut vẽ dần, ô hiện lần lượt) nằm trong dashboard.css, tắt khi prefers-reduced-motion.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { downloadXlsx, printElement, type Sheet } from "@/lib/xlsx";
import type { EventStatus } from "@/types";

/**
 * Số chạy từ giá trị đang hiện tới `value` (ease-out ~0,9 giây). Chỉ để hiển thị:
 * số cuối luôn đúng bằng `value`; người dùng chọn giảm chuyển động thì nhảy thẳng tới giá trị.
 */
export function CountUp({
  value,
  format,
  duration = 900,
}: {
  value: number;
  format: (n: number) => string;
  duration?: number;
}) {
  const [shown, setShown] = useState(0);
  const current = useRef(0);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = current.current;
    const total = reduce ? 0 : duration;
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const p = total ? Math.min(1, (t - t0) / total) : 1;
      const next = p < 1 ? Math.round(start + (value - start) * (1 - (1 - p) ** 3)) : value;
      current.current = next;
      setShown(next);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{format(shown)}</>;
}

export const STATUSES: EventStatus[] = [
  "PUBLISHED",
  "APPROVED",
  "SUBMITTED",
  "DRAFT",
  "CLOSED",
  "REJECTED",
];
export const STATUS_COLOR: Record<EventStatus, string> = {
  PUBLISHED: "var(--viz-ok)",
  APPROVED: "var(--viz-series-1)",
  SUBMITTED: "var(--viz-warn)",
  DRAFT: "var(--viz-muted)",
  CLOSED: "var(--viz-muted-strong)",
  REJECTED: "var(--viz-bad)",
};
const TIER_COLOR: Record<string, string> = {
  STANDARD: "var(--viz-series-1)",
  PREMIUM: "var(--viz-series-2)",
  VIP: "var(--viz-series-3)",
};
// Analytics gom theo hạng (ticketTier); giá trị lạ thì xoay vòng theo thứ tự.
const SERIES_COLORS = ["var(--viz-series-1)", "var(--viz-series-2)", "var(--viz-series-3)"];
export const tierColor = (name: string, index: number) =>
  TIER_COLOR[name] ?? SERIES_COLORS[index % SERIES_COLORS.length];
/** Vé bán trước khi tách hạng vé khỏi tên khu có ticketTier rỗng. */
export const tierLabel = (tier: string) => tier || "Chưa phân hạng";

export const count = (n: number) => new Intl.NumberFormat("vi-VN").format(n);
export function compactMoney(n: number) {
  const f = (v: number) =>
    new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(v);
  if (n >= 1e9) return `${f(n / 1e9)} tỷ`;
  if (n >= 1e6) return `${f(n / 1e6)} tr`;
  if (n >= 1e3) return `${f(n / 1e3)} N`;
  return f(n);
}
/** Vạch chia trục "đẹp" (1, 2, 5 × 10^k), luôn bắt đầu từ 0. */
export function ticks(max: number, integer: boolean, target = 5) {
  if (max <= 0) return [0, 1];
  const raw = max / target;
  const p = 10 ** Math.floor(Math.log10(raw));
  const nice = integer ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10];
  let step = (nice.find((m) => m * p >= raw) ?? 10) * p;
  if (integer) step = Math.max(1, Math.round(step));
  const out: number[] = [];
  for (let v = 0; v < max + step; v += step) out.push(v);
  return out;
}
export const monthLabel = (ym: string) => `${ym.slice(5, 7)}/${ym.slice(0, 4)}`;
export function monthsBetween(from: string, to: string) {
  const out: string[] = [];
  const d = new Date(`${from.slice(0, 7)}-01T00:00:00Z`);
  const end = to.slice(0, 7);
  while (d.toISOString().slice(0, 7) <= end && out.length < 120) {
    out.push(d.toISOString().slice(0, 7));
    d.setUTCMonth(d.getUTCMonth() + 1);
  }
  return out;
}
export function addMonths(day: string, n: number) {
  const d = new Date(`${day.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

export function ExportButtons({
  onXlsx,
  onPdf,
  disabled,
  className,
}: {
  onXlsx: () => void;
  onPdf: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("ao-export", className)}>
      <button type="button" disabled={disabled} onClick={onXlsx}>
        <Download size={13} />
        XLSX
      </button>
      <button type="button" disabled={disabled} onClick={onPdf}>
        <Download size={13} />
        PDF
      </button>
    </div>
  );
}

export function ChartPanel({
  no,
  title,
  subtitle,
  span,
  sheet,
  state,
  empty,
  children,
}: {
  no: string;
  title: string;
  subtitle?: string;
  span: number;
  sheet: Sheet;
  state: { loading: boolean; error: boolean; retry: () => unknown };
  empty: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const ready = !state.loading && !state.error;
  return (
    <section ref={ref} className="ao-panel panel" style={{ gridColumn: `span ${span}` }}>
      <header>
        <div>
          <h2>
            <b>{no}.</b> {title}
          </h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <ExportButtons
          disabled={!ready}
          onXlsx={() =>
            downloadXlsx(
              [sheet],
              `eventhub-${no}-${title.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "-")}`,
            )
          }
          onPdf={() => printElement(ref.current)}
        />
      </header>
      {state.loading ? (
        <div className="skeleton ao-skeleton" aria-label="Đang tải" />
      ) : state.error ? (
        <div className="ao-empty">
          <p>Không tải được số liệu.</p>
          <Button size="sm" variant="secondary" onClick={() => void state.retry()}>
            Thử lại
          </Button>
        </div>
      ) : empty ? (
        <div className="ao-empty">
          <p>Chưa có số liệu phù hợp bộ lọc.</p>
        </div>
      ) : (
        children
      )}
    </section>
  );
}

export interface Slice {
  key: string;
  label: string;
  value: number;
  color: string;
}
export function DonutWithTable({
  items,
  unit,
  head,
  stacked = false,
}: {
  items: Slice[];
  unit: string;
  head: [string, string];
  stacked?: boolean;
}) {
  const total = items.reduce((s, i) => s + i.value, 0);
  const r = 70;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className={cn("ao-donut-wrap", stacked && "stacked")}>
      <svg
        viewBox="0 0 200 200"
        className="ao-donut"
        role="img"
        aria-label={items.map((i) => `${i.label}: ${i.value}`).join(", ")}
      >
        <circle cx="100" cy="100" r={r} fill="none" stroke="var(--secondary)" strokeWidth="34" />
        {total > 0 &&
          items.map((i) => {
            const len = (i.value / total) * c;
            const seg = (
              <circle
                key={i.key}
                cx="100"
                cy="100"
                r={r}
                fill="none"
                stroke={i.color}
                strokeWidth="34"
                strokeDasharray={`${len} ${c - len}`}
                strokeDashoffset={-acc}
                transform="rotate(-90 100 100)"
              >
                <title>{`${i.label}: ${count(i.value)} (${Math.round((i.value / total) * 100)}%)`}</title>
              </circle>
            );
            acc += len;
            return seg;
          })}
        <text x="100" y="98" textAnchor="middle" className="ao-donut-total">
          <CountUp value={total} format={count} />
        </text>
        <text x="100" y="120" textAnchor="middle" className="ao-donut-unit">
          {unit}
        </text>
      </svg>
      <table className="ao-table">
        <thead>
          <tr>
            <th>{head[0]}</th>
            <th>{head[1]}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.key}>
              <td>
                <i style={{ background: i.color }} />
                {i.label}
              </td>
              <td>
                {count(i.value)}
                <small>{total ? ` · ${Math.round((i.value / total) * 100)}%` : ""}</small>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function HBarChart({
  items,
  format,
  axis = format,
  color = "var(--viz-series-1)",
  integer = false,
}: {
  items: { label: string; value: number }[];
  format: (n: number) => string;
  axis?: (n: number) => string;
  color?: string;
  integer?: boolean;
}) {
  const t = ticks(Math.max(0, ...items.map((i) => i.value)), integer);
  const max = t[t.length - 1];
  return (
    <div className="ao-hbar">
      <div className="ao-hbar-rows">
        <div className="ao-hbar-grid" aria-hidden>
          {t.map((v) => (
            <span key={v} style={{ left: `${(v / max) * 100}%` }} />
          ))}
        </div>
        {items.map((i, idx) => (
          <div className="ao-hbar-row" key={i.label}>
            <span className="ao-hbar-label" title={i.label}>
              {i.label}
            </span>
            <div className="ao-hbar-track">
              <span
                style={{
                  width: `${(i.value / max) * 100}%`,
                  background: color,
                  animationDelay: `${idx * 60}ms`,
                }}
                title={`${i.label}: ${format(i.value)}`}
              >
                <em>{format(i.value)}</em>
              </span>
            </div>
          </div>
        ))}
      </div>
      <div className="ao-hbar-axis" aria-hidden>
        <span />
        <div>
          {t.map((v) => (
            <small key={v} style={{ left: `${(v / max) * 100}%` }}>
              {axis(v)}
            </small>
          ))}
        </div>
      </div>
    </div>
  );
}

export function VBarChart({
  items,
  format,
  axis,
  color = "var(--viz-series-1)",
  integer = false,
}: {
  items: { label: string; value: number }[];
  format: (n: number) => string;
  axis: (n: number) => string;
  color?: string;
  integer?: boolean;
}) {
  const t = ticks(Math.max(0, ...items.map((i) => i.value)), integer);
  const max = t[t.length - 1];
  const step = Math.ceil(items.length / 18);
  return (
    <div className="ao-vbar">
      <div className="ao-vbar-y" aria-hidden>
        {[...t].reverse().map((v) => (
          <small key={v}>{axis(v)}</small>
        ))}
      </div>
      <div className="ao-vbar-main">
        <div className="ao-vbar-plot">
          <div className="ao-vbar-grid" aria-hidden>
            {t.map((v) => (
              <span key={v} style={{ bottom: `${(v / max) * 100}%` }} />
            ))}
          </div>
          {items.map((i, idx) => (
            <div className="ao-vbar-col" key={i.label} tabIndex={0} aria-label={`${i.label}: ${format(i.value)}`}>
              <span
                style={{
                  height: `${(i.value / max) * 100}%`,
                  background: color,
                  animationDelay: `${Math.min(idx, 24) * 30}ms`,
                }}
                title={`${i.label}: ${format(i.value)}`}
              />
              <em>{format(i.value)}</em>
            </div>
          ))}
        </div>
        <div className="ao-vbar-x" aria-hidden>
          {items.map((i, idx) => (
            <small key={i.label}>{idx % step === 0 ? i.label : ""}</small>
          ))}
        </div>
      </div>
    </div>
  );
}
