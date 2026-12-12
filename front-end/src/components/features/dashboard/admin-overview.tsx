"use client";
// Tổng quan Admin dạng bảng thống kê: bộ lọc + KPI + các ô biểu đồ, mỗi ô xuất XLSX/PDF.
// Chỉ dùng API sẵn có: /admin/events, /categories, /analytics/overview, /analytics/events,
// /admin/refunds, /admin/users.
import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Download, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  useAdminEvents,
  useAdminRefunds,
  useAdminUsers,
  useAnalyticsEvents,
  useAnalyticsOverview,
  useCategories,
} from "@/hooks/use-api";
import { useNow } from "@/hooks/use-now";
import { dayKey, rangeOf } from "@/hooks/use-platform-analytics";
import { roleNames, statusLabels } from "@/lib/labels";
import { cn, dateLabel, money } from "@/lib/utils";
import { downloadXlsx, printElement, type Cell, type Sheet } from "@/lib/xlsx";
import type { EventStatus, Role } from "@/types";
import { PageTitle } from "../shared";

const STATUSES: EventStatus[] = [
  "PUBLISHED",
  "APPROVED",
  "SUBMITTED",
  "DRAFT",
  "CLOSED",
  "REJECTED",
];
const STATUS_COLOR: Record<EventStatus, string> = {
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
// Tên khu vé giờ do organizer tự đặt (venue layout): tên lạ thì xoay vòng theo thứ tự.
const SERIES_COLORS = ["var(--viz-series-1)", "var(--viz-series-2)", "var(--viz-series-3)"];
const tierColor = (name: string, index: number) =>
  TIER_COLOR[name] ?? SERIES_COLORS[index % SERIES_COLORS.length];
const ROLES: Role[] = ["CUSTOMER", "ORGANIZER", "ADMIN"];
const ROLE_COLOR: Record<Role, string> = {
  CUSTOMER: "var(--viz-series-1)",
  ORGANIZER: "var(--viz-series-2)",
  ADMIN: "var(--viz-revenue)",
};

const count = (n: number) => new Intl.NumberFormat("vi-VN").format(n);
function compactMoney(n: number) {
  const f = (v: number) =>
    new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(v);
  if (n >= 1e9) return `${f(n / 1e9)} tỷ`;
  if (n >= 1e6) return `${f(n / 1e6)} tr`;
  if (n >= 1e3) return `${f(n / 1e3)} N`;
  return f(n);
}
/** Vạch chia trục "đẹp" (1, 2, 5 × 10^k), luôn bắt đầu từ 0. */
function ticks(max: number, integer: boolean, target = 5) {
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
const monthLabel = (ym: string) => `${ym.slice(5, 7)}/${ym.slice(0, 4)}`;
function monthsBetween(from: string, to: string) {
  const out: string[] = [];
  const d = new Date(`${from.slice(0, 7)}-01T00:00:00Z`);
  const end = to.slice(0, 7);
  while (d.toISOString().slice(0, 7) <= end && out.length < 120) {
    out.push(d.toISOString().slice(0, 7));
    d.setUTCMonth(d.getUTCMonth() + 1);
  }
  return out;
}
function addMonths(day: string, n: number) {
  const d = new Date(`${day.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

interface Filters {
  from: string;
  to: string;
  status: EventStatus | "";
  categoryId: string;
}
const EMPTY: Filters = { from: "", to: "", status: "", categoryId: "" };

export function AdminOverview() {
  const now = useNow();
  const today = now ? dayKey(now) : null;
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [applied, setApplied] = useState<Filters>(EMPTY);

  const events = useAdminEvents();
  const categories = useCategories();
  const refunds = useAdminRefunds("REQUESTED");
  const users = useRoleCounts();

  // Analytics tối đa 36 tháng/lần gọi: không chọn ngày thì lấy 12 tháng gần nhất.
  const range = today
    ? (() => {
        const to = applied.to || today;
        const def = rangeOf("12m", to);
        let from = applied.from || def.from;
        if (from < addMonths(to, -35)) from = addMonths(to, -35);
        return { from, to };
      })()
    : null;
  const overview = useAnalyticsOverview(
    range ? { ...range, granularity: "MONTH" } : null,
  );
  const analyticsEvents = useAnalyticsEvents(
    range ? { ...range, page: 0, size: 100, sort: "netRevenue" } : null,
  );

  const all = events.data ?? [];
  const byId = new Map(all.map((e) => [e.id, e]));
  const filtered = all.filter((e) => {
    if (applied.status && e.status !== applied.status) return false;
    if (applied.categoryId && e.categoryId !== applied.categoryId) return false;
    const created = e.createdAt ? dayKey(e.createdAt) : null;
    if (applied.from && (!created || created < applied.from)) return false;
    if (applied.to && (!created || created > applied.to)) return false;
    return true;
  });
  const eventFilterOn = Boolean(applied.status || applied.categoryId);
  const revenueRows = (analyticsEvents.data?.content ?? []).filter((r) => {
    if (applied.status && r.status !== applied.status) return false;
    if (applied.categoryId && byId.get(r.eventId)?.categoryId !== applied.categoryId)
      return false;
    return true;
  });
  const totals = overview.data?.totals;
  const ticketsSold = eventFilterOn
    ? revenueRows.reduce((s, r) => s + r.ticketsSold, 0)
    : (totals?.ticketsSold ?? 0);
  const netRevenue = eventFilterOn
    ? revenueRows.reduce((s, r) => s + r.netRevenue, 0)
    : (totals?.netRevenue ?? 0);

  const byStatus = STATUSES.map((s) => ({
    key: s,
    label: statusLabels[s] ?? s,
    value: filtered.filter((e) => e.status === s).length,
    color: STATUS_COLOR[s],
  }));
  const statusCount = (s: EventStatus) =>
    byStatus.find((x) => x.key === s)?.value ?? 0;

  const catMap = new Map<string, number>();
  for (const e of filtered) catMap.set(e.category, (catMap.get(e.category) ?? 0) + 1);
  const byCategory = [...catMap]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);

  const startMonths = filtered.map((e) => dayKey(e.startTime).slice(0, 7)).sort();
  const months =
    startMonths.length > 0
      ? monthsBetween(startMonths[0], startMonths[startMonths.length - 1])
      : [];
  const byMonth = months.map((m) => ({
    label: monthLabel(m),
    value: startMonths.filter((x) => x === m).length,
  }));

  const revenueSeries = (overview.data?.series ?? []).map((p) => ({
    label: monthLabel(p.period),
    value: p.netRevenue,
    gross: p.grossRevenue,
    refunded: p.refundedAmount,
    sold: p.ticketsSold,
  }));
  const tiers = (overview.data?.byTicketType ?? []).map((t, i) => ({
    key: t.ticketTypeName,
    label: t.ticketTypeName,
    value: t.ticketsSold,
    color: tierColor(t.ticketTypeName, i),
    revenue: t.netRevenue,
  }));
  const top = [...revenueRows]
    .sort((a, b) => b.netRevenue - a.netRevenue)
    .slice(0, 10)
    .filter((r) => r.netRevenue > 0);

  const rangeText = range
    ? `${dateLabel(range.from, true)} – ${dateLabel(range.to, true)}`
    : "";
  const kpis = [
    { label: "Tổng số sự kiện", value: count(filtered.length) },
    { label: "Đang mở bán", value: count(statusCount("PUBLISHED")) },
    {
      label: "Chờ duyệt",
      value: count(statusCount("SUBMITTED")),
      href: "/admin/events",
    },
    { label: "Bị từ chối", value: count(statusCount("REJECTED")) },
    {
      label: "Yêu cầu hoàn tiền",
      value: count(refunds.data?.length ?? 0),
      href: "/admin/refunds",
    },
    { label: "Vé bán ra", value: count(ticketsSold) },
    { label: "Doanh thu thuần", value: compactMoney(netRevenue) },
  ];

  const sheets = {
    status: {
      name: "Theo trạng thái",
      rows: [["Trạng thái", "Số sự kiện"], ...byStatus.map((s) => [s.label, s.value])],
    },
    category: {
      name: "Theo chuyên mục",
      rows: [["Chuyên mục", "Số sự kiện"], ...byCategory.map((c) => [c.label, c.value])],
    },
    month: {
      name: "Theo tháng diễn ra",
      rows: [["Tháng", "Số sự kiện"], ...byMonth.map((m) => [m.label, m.value])],
    },
    revenue: {
      name: "Doanh thu theo tháng",
      rows: [
        ["Tháng", "Doanh thu gộp", "Hoàn tiền", "Doanh thu thuần", "Vé bán"],
        ...revenueSeries.map((p) => [p.label, p.gross, p.refunded, p.value, p.sold]),
      ],
    },
    tiers: {
      name: "Vé theo hạng",
      rows: [
        ["Hạng vé", "Vé hợp lệ", "Doanh thu thuần"],
        ...tiers.map((t) => [t.label, t.value, t.revenue]),
      ],
    },
    top: {
      name: "Top sự kiện",
      rows: [
        ["Sự kiện", "Trạng thái", "Ngày diễn ra", "Vé bán", "Vé hoàn", "Doanh thu gộp", "Hoàn tiền", "Doanh thu thuần"],
        ...revenueRows.map((r) => [
          r.title,
          statusLabels[r.status] ?? r.status,
          dateLabel(r.startTime, true),
          r.ticketsSold,
          r.ticketsRefunded,
          r.grossRevenue,
          r.refundedAmount,
          r.netRevenue,
        ]),
      ],
    },
    users: {
      name: "Tài khoản",
      rows: [
        ["Vai trò", "Số tài khoản"],
        ...ROLES.map((r) => [roleNames[r], users.byRole[r]]),
        ["Đang khóa", users.locked],
      ],
    },
  } satisfies Record<string, Sheet>;

  const pageRef = useRef<HTMLDivElement>(null);
  const exportAll = () =>
    downloadXlsx(
      [
        {
          name: "Tổng quan",
          rows: [
            ["Chỉ số", "Giá trị"],
            ["Khoảng số liệu giao dịch", rangeText],
            ...kpis.map((k): Cell[] => [k.label, k.value]),
          ],
        },
        ...Object.values(sheets),
        {
          name: "Danh sách sự kiện",
          rows: [
            ["Sự kiện", "Chuyên mục", "Trạng thái", "Ngày tạo", "Ngày diễn ra"],
            ...filtered.map((e) => [
              e.title,
              e.category,
              statusLabels[e.status] ?? e.status,
              e.createdAt ? dateLabel(e.createdAt, true) : "",
              dateLabel(e.startTime, true),
            ]),
          ],
        },
      ],
      `eventhub-tong-quan-${today ?? "export"}`,
    );

  const eventsState = { loading: events.isLoading, error: events.isError, retry: events.refetch };
  const analyticsState = {
    loading: !overview.data && !overview.isError,
    error: overview.isError,
    retry: overview.refetch,
  };
  const analyticsEventsState = {
    loading: (!analyticsEvents.data && !analyticsEvents.isError) || eventsState.loading,
    error: analyticsEvents.isError,
    retry: analyticsEvents.refetch,
  };

  return (
    <div ref={pageRef} className="ao">
      <PageTitle
        title="Tổng quan hệ thống"
        description="Sự kiện, doanh thu và tài khoản trên toàn EventHub."
      />
      <form
        className="ao-filters panel"
        onSubmit={(e) => {
          e.preventDefault();
          const next = { ...draft };
          if (next.from && next.to && next.from > next.to)
            [next.from, next.to] = [next.to, next.from];
          setDraft(next);
          setApplied(next);
        }}
      >
        <label className="ao-field">
          <span>Ngày tạo sự kiện</span>
          <div className="ao-range">
            <input
              type="date"
              aria-label="Từ ngày"
              value={draft.from}
              max={today ?? undefined}
              onChange={(e) => setDraft({ ...draft, from: e.target.value })}
            />
            <span aria-hidden>→</span>
            <input
              type="date"
              aria-label="Đến ngày"
              value={draft.to}
              max={today ?? undefined}
              onChange={(e) => setDraft({ ...draft, to: e.target.value })}
            />
          </div>
        </label>
        <label className="ao-field">
          <span>Trạng thái</span>
          <select
            aria-label="Trạng thái"
            value={draft.status}
            onChange={(e) =>
              setDraft({ ...draft, status: e.target.value as Filters["status"] })
            }
          >
            <option value="">Tất cả</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {statusLabels[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="ao-field">
          <span>Chuyên mục</span>
          <select
            aria-label="Chuyên mục"
            value={draft.categoryId}
            onChange={(e) => setDraft({ ...draft, categoryId: e.target.value })}
          >
            <option value="">Tất cả</option>
            {(categories.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <div className="ao-actions">
          <Button type="submit">Xem</Button>
          {(applied.from || applied.to || applied.status || applied.categoryId) && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setDraft(EMPTY);
                setApplied(EMPTY);
              }}
            >
              <RotateCcw size={14} />
              Bỏ lọc
            </Button>
          )}
        </div>
        <ExportButtons
          className="ao-export-all"
          disabled={!events.data}
          onXlsx={exportAll}
          onPdf={() => printElement(pageRef.current)}
        />
      </form>

      <div className="ao-kpis">
        {kpis.map((k) => {
          const body = (
            <>
              <strong>{events.isLoading ? "…" : k.value}</strong>
              <span>{k.label}</span>
            </>
          );
          return k.href ? (
            <Link
              key={k.label}
              href={k.href}
              className="ao-kpi ao-kpi-link"
              aria-label={`${k.label}: ${k.value}`}
            >
              {body}
            </Link>
          ) : (
            <div key={k.label} className="ao-kpi">
              {body}
            </div>
          );
        })}
      </div>
      <p className="ao-note">
        Số sự kiện lọc theo ngày tạo, trạng thái và chuyên mục. Vé và doanh thu
        tính theo ngày giao dịch trong khoảng {rangeText || "…"} (giờ Việt Nam).
      </p>

      <div className="ao-grid">
        <ChartPanel
          no="1a"
          title="Sự kiện theo trạng thái"
          span={6}
          sheet={sheets.status}
          state={eventsState}
          empty={!filtered.length}
        >
          <DonutWithTable
            items={byStatus.filter((s) => s.value > 0)}
            unit="sự kiện"
            head={["Trạng thái", "Số sự kiện"]}
          />
        </ChartPanel>
        <ChartPanel
          no="1b"
          title="Sự kiện theo chuyên mục"
          span={6}
          sheet={sheets.category}
          state={eventsState}
          empty={!byCategory.length}
        >
          <HBarChart items={byCategory} format={count} integer />
        </ChartPanel>
        <ChartPanel
          no="1c"
          title="Sự kiện theo tháng diễn ra"
          span={12}
          sheet={sheets.month}
          state={eventsState}
          empty={!byMonth.length}
        >
          <VBarChart items={byMonth} format={count} axis={count} integer />
        </ChartPanel>
        <ChartPanel
          no="1d"
          title="Doanh thu thuần theo tháng"
          subtitle={`Toàn hệ thống · ${rangeText}`}
          span={8}
          sheet={sheets.revenue}
          state={analyticsState}
          empty={!revenueSeries.some((p) => p.value || p.gross)}
        >
          <VBarChart
            items={revenueSeries}
            format={money}
            axis={compactMoney}
            color="var(--viz-revenue)"
          />
        </ChartPanel>
        <ChartPanel
          no="1e"
          title="Vé theo hạng"
          subtitle="Vé hợp lệ, toàn hệ thống"
          span={4}
          sheet={sheets.tiers}
          state={analyticsState}
          empty={!tiers.some((t) => t.value)}
        >
          <DonutWithTable
            items={tiers}
            unit="vé"
            head={["Hạng vé", "Số vé"]}
            stacked
          />
        </ChartPanel>
        <ChartPanel
          no="1f"
          title="Top 10 sự kiện theo doanh thu thuần"
          subtitle={rangeText}
          span={7}
          sheet={sheets.top}
          state={analyticsEventsState}
          empty={!top.length}
        >
          <HBarChart
            items={top.map((r) => ({ label: r.title, value: r.netRevenue }))}
            format={money}
            axis={compactMoney}
            color="var(--viz-revenue)"
          />
        </ChartPanel>
        <ChartPanel
          no="1g"
          title="Tài khoản theo vai trò"
          subtitle={`${count(users.locked)} tài khoản đang khóa`}
          span={5}
          sheet={sheets.users}
          state={users.state}
          empty={!ROLES.some((r) => users.byRole[r])}
        >
          <DonutWithTable
            items={ROLES.map((r) => ({
              key: r,
              label: roleNames[r],
              value: users.byRole[r],
              color: ROLE_COLOR[r],
            }))}
            unit="tài khoản"
            head={["Vai trò", "Số tài khoản"]}
            stacked
          />
        </ChartPanel>
      </div>
    </div>
  );
}

/** Đếm tài khoản theo vai trò bằng tổng phần tử của trang 1 phần tử (không tải danh sách). */
function useRoleCounts() {
  const customer = useAdminUsers({ page: 0, size: 1, role: "CUSTOMER" });
  const organizer = useAdminUsers({ page: 0, size: 1, role: "ORGANIZER" });
  const admin = useAdminUsers({ page: 0, size: 1, role: "ADMIN" });
  const locked = useAdminUsers({ page: 0, size: 1, status: "LOCKED" });
  const all = [customer, organizer, admin, locked];
  return {
    byRole: {
      CUSTOMER: customer.data?.total ?? 0,
      ORGANIZER: organizer.data?.total ?? 0,
      ADMIN: admin.data?.total ?? 0,
    } as Record<Role, number>,
    locked: locked.data?.total ?? 0,
    state: {
      loading: all.some((q) => q.isLoading),
      error: all.some((q) => q.isError),
      retry: () => all.forEach((q) => void q.refetch()),
    },
  };
}

function ExportButtons({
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

function ChartPanel({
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

interface Slice {
  key: string;
  label: string;
  value: number;
  color: string;
}
function DonutWithTable({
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
          {count(total)}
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

function HBarChart({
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
        {items.map((i) => (
          <div className="ao-hbar-row" key={i.label}>
            <span className="ao-hbar-label" title={i.label}>
              {i.label}
            </span>
            <div className="ao-hbar-track">
              <span
                style={{ width: `${(i.value / max) * 100}%`, background: color }}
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

function VBarChart({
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
          {items.map((i) => (
            <div className="ao-vbar-col" key={i.label} tabIndex={0} aria-label={`${i.label}: ${format(i.value)}`}>
              <span
                style={{ height: `${(i.value / max) * 100}%`, background: color }}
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
