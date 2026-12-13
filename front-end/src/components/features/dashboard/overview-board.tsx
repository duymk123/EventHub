"use client";
// Trang Tổng quan dạng bảng thống kê, dùng chung cho Admin và Ban tổ chức:
// bộ lọc + KPI + các ô biểu đồ, mỗi ô xuất XLSX/PDF. Phạm vi số liệu do API quyết định:
// /analytics/** trả mọi sự kiện cho ADMIN và chỉ sự kiện của mình cho ORGANIZER.
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAnalyticsEvents, useAnalyticsOverview, useCategories } from "@/hooks/use-api";
import { useNow } from "@/hooks/use-now";
import { dayKey, rangeOf } from "@/hooks/use-platform-analytics";
import { statusLabels } from "@/lib/labels";
import { dateLabel, money } from "@/lib/utils";
import { downloadXlsx, printElement, type Cell, type Sheet } from "@/lib/xlsx";
import type { Event, EventStatus } from "@/types";
import type { EventAnalyticsRowDto } from "@/types/api";
import { PageTitle } from "../shared";
import {
  ChartPanel,
  CountUp,
  DonutWithTable,
  ExportButtons,
  HBarChart,
  STATUSES,
  STATUS_COLOR,
  VBarChart,
  addMonths,
  compactMoney,
  count,
  monthLabel,
  monthsBetween,
  tierColor,
  tierLabel,
} from "./overview-charts";

interface Filters {
  from: string;
  to: string;
  status: EventStatus | "";
  categoryId: string;
}
const EMPTY: Filters = { from: "", to: "", status: "", categoryId: "" };

export interface PanelState {
  loading: boolean;
  error: boolean;
  retry: () => unknown;
}
export interface Kpi {
  label: string;
  value: number;
  /** Mặc định đếm số nguyên kiểu vi-VN. */
  format?: (n: number) => string;
  href?: string;
  /** Màu nhấn của ô (viền trên), mặc định màu thương hiệu. */
  accent?: string;
}
/** Phần riêng của từng vai trò: một ô KPI và ô biểu đồ cuối (1g). */
export interface BoardExtra {
  kpi: Kpi;
  sheet: Sheet;
  panel: ReactNode;
}

export function OverviewBoard({
  title,
  description,
  action,
  scopeLabel,
  pendingHref,
  exportPrefix,
  events,
  extra,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  /** Ghi chú phạm vi trên ô doanh thu/hạng vé, ví dụ "Toàn hệ thống". */
  scopeLabel: string;
  /** Nơi xử lý sự kiện chờ duyệt (ô KPI "Chờ duyệt" dẫn tới đây). */
  pendingHref: string;
  exportPrefix: string;
  events: { data?: Event[]; isLoading: boolean; isError: boolean; refetch: () => unknown };
  /** Nhận các dòng thống kê theo sự kiện đã lọc, trả KPI + ô biểu đồ riêng. */
  extra: (ctx: { rows: EventAnalyticsRowDto[]; rangeText: string; state: PanelState }) => BoardExtra;
}) {
  const now = useNow();
  const today = now ? dayKey(now) : null;
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [applied, setApplied] = useState<Filters>(EMPTY);
  const categories = useCategories();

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
  const overview = useAnalyticsOverview(range ? { ...range, granularity: "MONTH" } : null);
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
  const statusCount = (s: EventStatus) => byStatus.find((x) => x.key === s)?.value ?? 0;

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
    key: t.ticketTier,
    label: tierLabel(t.ticketTier),
    value: t.ticketsSold,
    color: tierColor(t.ticketTier, i),
    revenue: t.netRevenue,
  }));
  const top = [...revenueRows]
    .sort((a, b) => b.netRevenue - a.netRevenue)
    .slice(0, 10)
    .filter((r) => r.netRevenue > 0);

  const rangeText = range ? `${dateLabel(range.from, true)} – ${dateLabel(range.to, true)}` : "";

  const eventsState: PanelState = {
    loading: events.isLoading,
    error: events.isError,
    retry: events.refetch,
  };
  const analyticsState: PanelState = {
    loading: !overview.data && !overview.isError,
    error: overview.isError,
    retry: overview.refetch,
  };
  const analyticsEventsState: PanelState = {
    loading: (!analyticsEvents.data && !analyticsEvents.isError) || eventsState.loading,
    error: analyticsEvents.isError,
    retry: analyticsEvents.refetch,
  };
  const own = extra({ rows: revenueRows, rangeText, state: analyticsEventsState });

  const kpis: Kpi[] = [
    { label: "Tổng số sự kiện", value: filtered.length, accent: "var(--viz-series-1)" },
    { label: "Đang mở bán", value: statusCount("PUBLISHED"), accent: "var(--viz-ok)" },
    { label: "Chờ duyệt", value: statusCount("SUBMITTED"), href: pendingHref, accent: "var(--viz-warn)" },
    { label: "Bị từ chối", value: statusCount("REJECTED"), accent: "var(--viz-bad)" },
    own.kpi,
    { label: "Vé bán ra", value: ticketsSold, accent: "var(--viz-series-3)" },
    { label: "Doanh thu thuần", value: netRevenue, format: compactMoney, accent: "var(--viz-revenue)" },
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
            ...kpis.map((k): Cell[] => [k.label, (k.format ?? count)(k.value)]),
          ],
        },
        ...Object.values(sheets),
        own.sheet,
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
      `${exportPrefix}-tong-quan-${today ?? "export"}`,
    );

  return (
    <div ref={pageRef} className="ao">
      <PageTitle title={title} description={description} action={action} />
      <form
        className="ao-filters panel"
        onSubmit={(e) => {
          e.preventDefault();
          const next = { ...draft };
          if (next.from && next.to && next.from > next.to) [next.from, next.to] = [next.to, next.from];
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
            onChange={(e) => setDraft({ ...draft, status: e.target.value as Filters["status"] })}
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
        {kpis.map((k, i) => {
          const format = k.format ?? count;
          const style = {
            "--accent": k.accent ?? "var(--primary)",
            animationDelay: `${i * 50}ms`,
          } as CSSProperties;
          const body = (
            <>
              <strong>
                {events.isLoading ? "…" : <CountUp value={k.value} format={format} />}
              </strong>
              <span>{k.label}</span>
            </>
          );
          return k.href ? (
            <Link
              key={k.label}
              href={k.href}
              className="ao-kpi ao-kpi-link"
              style={style}
              aria-label={`${k.label}: ${format(k.value)}`}
            >
              {body}
            </Link>
          ) : (
            <div key={k.label} className="ao-kpi" style={style}>
              {body}
            </div>
          );
        })}
      </div>
      <p className="ao-note">
        Số sự kiện lọc theo ngày tạo, trạng thái và chuyên mục. Vé và doanh thu tính theo
        ngày giao dịch trong khoảng {rangeText || "…"} (giờ Việt Nam).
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
          subtitle={`${scopeLabel} · ${rangeText}`}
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
          subtitle={`Vé hợp lệ, ${scopeLabel.toLowerCase()}`}
          span={4}
          sheet={sheets.tiers}
          state={analyticsState}
          empty={!tiers.some((t) => t.value)}
        >
          <DonutWithTable items={tiers} unit="vé" head={["Hạng vé", "Số vé"]} stacked />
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
        {own.panel}
      </div>
    </div>
  );
}
