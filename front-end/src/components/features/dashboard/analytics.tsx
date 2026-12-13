"use client";
import { useState, type CSSProperties } from "react";
import {
  Download,
  Wallet,
  Ticket,
  Users,
  RotateCcw,
  TrendingUp,
  TrendingDown,
  X,
  ArrowDownUp,
  Trophy,
  CalendarRange,
  Receipt,
  Percent,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn, dateLabel, money } from "@/lib/utils";
import {
  defaultGranularity,
  rangePresets,
  usePlatformAnalytics,
  type PlatformAnalytics,
  type RangePreset,
} from "@/hooks/use-platform-analytics";
import type {
  AnalyticsSeriesPoint,
  EventAnalyticsRow,
  EventAnalyticsSort,
  Granularity,
} from "@/types/analytics";
import { DataBoundary, Empty, PageTitle, Pagination, Status } from "../shared";
import { downloadCsv } from "./overview";
import { CountUp, tierLabel } from "./overview-charts";

const SERIES = {
  revenue: "var(--viz-revenue)",
  sold: "var(--viz-series-1)",
  attendees: "var(--viz-series-2)",
};
const TIER_COLOR = {
  STANDARD: "var(--viz-series-1)",
  PREMIUM: "var(--viz-series-2)",
  VIP: "var(--viz-series-3)",
} as const;

const count = (n: number) => new Intl.NumberFormat("vi-VN").format(n);
const pct = (n: number) =>
  new Intl.NumberFormat("vi-VN", {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(n);
function compactMoney(n: number) {
  const f = (v: number) =>
    new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(v);
  if (n >= 1e9) return `${f(n / 1e9)} tỷ`;
  if (n >= 1e6) return `${f(n / 1e6)} tr`;
  if (n >= 1e3) return `${f(n / 1e3)} N`;
  return f(n);
}
function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((m) => m * p >= v) ?? 10) * p;
}
function periodLabel(period: string, g: Granularity, long = false) {
  if (g === "MONTH") {
    const [y, m] = period.split("-");
    return long ? `Tháng ${Number(m)}/${y}` : `T${Number(m)}/${y.slice(2)}`;
  }
  const [y, m, d] = period.split("-");
  return long ? `${d}/${m}/${y}` : `${d}/${m}`;
}

/** Trang Phân tích: ADMIN xem toàn hệ thống, ORGANIZER chỉ sự kiện của mình (Analytics tự lọc theo token). */
export function AnalyticsAdmin({ organizer = false }: { organizer?: boolean }) {
  const [preset, setPreset] = useState<RangePreset>("12m");
  const [granularity, setGranularity] = useState<Granularity>("MONTH");
  const [eventId, setEventId] = useState<string | null>(null);
  const { data, isError, refetch } = usePlatformAnalytics(
    preset,
    granularity,
    eventId,
  );
  const unit = granularity === "MONTH" ? "tháng" : "ngày";
  const selected = data?.catalog.find((e) => e.id === eventId);

  return (
    <>
      <PageTitle
        title="Phân tích & thống kê"
        description={
          organizer
            ? "Doanh thu, vé bán ra và khán giả tham gia các sự kiện của bạn — theo sự kiện, theo tháng và theo ngày."
            : "Doanh thu, vé bán ra và khán giả tham gia trên toàn hệ thống — theo sự kiện, theo tháng và theo ngày."
        }
        action={
          data && (
            <Button
              variant="secondary"
              onClick={() =>
                downloadCsv(
                  [
                    [
                      "Kỳ",
                      "Doanh thu gộp",
                      "Hoàn tiền",
                      "Doanh thu thuần",
                      "Vé bán",
                      "Vé hoàn",
                      "Khán giả check-in",
                    ],
                    ...data.overview.series.map((p) => [
                      p.period,
                      String(p.grossRevenue),
                      String(p.refundedAmount),
                      String(p.netRevenue),
                      String(p.ticketsSold),
                      String(p.ticketsRefunded),
                      String(p.attendees),
                    ]),
                  ],
                  `eventhub-phan-tich-${data.range.from}-${data.range.to}.csv`,
                )
              }
            >
              <Download size={15} />
              Xuất CSV
            </Button>
          )
        }
      />
      <div className="analytics-filters">
        <select
          aria-label="Khoảng thời gian"
          value={preset}
          onChange={(e) => {
            const p = e.target.value as RangePreset;
            setPreset(p);
            setGranularity(defaultGranularity(p));
          }}
        >
          {rangePresets.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
        <div className="segmented" role="group" aria-label="Nhóm theo">
          {(["DAY", "MONTH"] as const).map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={granularity === g}
              className={cn(granularity === g && "selected")}
              disabled={g === "DAY" && (preset === "12m" || preset === "ytd")}
              title={
                g === "DAY" && (preset === "12m" || preset === "ytd")
                  ? "Chọn khoảng ≤ 90 ngày để xem theo ngày"
                  : undefined
              }
              onClick={() => setGranularity(g)}
            >
              Theo {g === "DAY" ? "ngày" : "tháng"}
            </button>
          ))}
        </div>
        <select
          aria-label="Sự kiện"
          value={eventId ?? "all"}
          onChange={(e) =>
            setEventId(e.target.value === "all" ? null : e.target.value)
          }
        >
          <option value="all">Tất cả sự kiện</option>
          {data?.catalog.map((e) => (
            <option key={e.id} value={e.id}>
              {e.title}
            </option>
          ))}
        </select>
        {selected && (
          <button
            type="button"
            className="filter-chip"
            onClick={() => setEventId(null)}
          >
            {selected.title}
            <X size={13} aria-label="Bỏ lọc sự kiện" />
          </button>
        )}
        {data && (
          <span className="analytics-range">
            {dateLabel(data.range.from, true)} –{" "}
            {dateLabel(data.range.to, true)} · Giờ Việt Nam
          </span>
        )}
      </div>
      <DataBoundary error={isError} onRetry={refetch}>
        {!data ? (
          <div aria-label="Đang tải dữ liệu" className="skeleton-grid">
            {Array.from({ length: 4 }, (_, i) => (
              <div className="skeleton" key={i} />
            ))}
          </div>
        ) : (
          <>
            <RevenueHero data={data.overview} granularity={granularity} />
            <Insights data={data.overview} granularity={granularity} />
            <div className="dashboard-charts">
              <section className="panel analytics-main-chart">
                <div className="section-heading">
                  <div>
                    <h2>Doanh thu thuần theo {unit}</h2>
                    <p className="muted text-[10px] mt-2">
                      Doanh thu gộp trừ tiền hoàn · ghi nhận theo ngày thanh
                      toán / ngày hoàn
                    </p>
                  </div>
                </div>
                <BarChart
                  points={data.overview.series}
                  granularity={granularity}
                  series={[
                    {
                      name: "Doanh thu thuần",
                      color: SERIES.revenue,
                      value: (p) => p.netRevenue,
                    },
                  ]}
                  format={money}
                  axis={compactMoney}
                  extra={(p) => [
                    ["Doanh thu gộp", money(p.grossRevenue)],
                    ["Hoàn tiền", money(p.refundedAmount)],
                  ]}
                />
              </section>
              <section className="panel analytics-side">
                <h2>Theo hạng vé</h2>
                <p className="muted text-[10px] mt-2 mb-6">
                  Vé hợp lệ (đã trừ vé hoàn)
                </p>
                <TierBreakdown items={data.overview.byTicketType} />
              </section>
              <section className="panel analytics-wide">
                <div className="section-heading">
                  <div>
                    <h2>Vé bán ra & khán giả tham gia theo {unit}</h2>
                    <p className="muted text-[10px] mt-2">
                      Khán giả = số vé đã check-in, ghi nhận vào ngày diễn ra sự
                      kiện
                    </p>
                  </div>
                </div>
                <BarChart
                  points={data.overview.series}
                  granularity={granularity}
                  series={[
                    {
                      name: "Vé bán ra",
                      color: SERIES.sold,
                      value: (p) => p.ticketsSold,
                    },
                    {
                      name: "Khán giả check-in",
                      color: SERIES.attendees,
                      value: (p) => p.attendees,
                    },
                  ]}
                  format={(n) => `${count(n)}`}
                  axis={(n) => count(n)}
                  extra={(p) => [["Vé hoàn", count(p.ticketsRefunded)]]}
                />
              </section>
            </div>
            <EventTable
              rows={data.events}
              now={data.today}
              selected={eventId}
              onSelect={(id) => setEventId(id === eventId ? null : id)}
            />
            <PeriodTable
              points={data.overview.series}
              granularity={granularity}
            />
          </>
        )}
      </DataBoundary>
    </>
  );
}

/** Thay đổi so với kỳ liền trước cùng độ dài; invert = giảm mới là tốt (hoàn tiền). */
function Delta({ cur, prev, invert = false }: { cur: number; prev: number; invert?: boolean }) {
  if (!prev)
    return <span className="delta-pill neutral">Kỳ trước chưa có dữ liệu</span>;
  const delta = (cur - prev) / prev;
  const good = invert ? delta <= 0 : delta >= 0;
  return (
    <span className={cn("delta-pill", good ? "up" : "down")}>
      {delta >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
      {delta >= 0 ? "+" : ""}
      {pct(delta)} so với kỳ trước
    </span>
  );
}

/** Đường doanh thu thuần thu nhỏ trong thẻ nổi bật, vẽ dần khi hiện ra. */
function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2 || !values.some(Boolean)) return null;
  const max = Math.max(...values) || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * 100, 36 - (v / max) * 32]);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`).join(" ");
  return (
    <svg className="rev-spark" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id="rev-spark-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path className="rev-spark-area" d={`${line} L100 40 L0 40 Z`} fill="url(#rev-spark-fill)" />
      <path
        className="rev-spark-line"
        d={line}
        pathLength={1}
        fill="none"
        stroke="#fff"
        strokeWidth="1.6"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function RevenueHero({
  data,
  granularity,
}: {
  data: PlatformAnalytics["overview"];
  granularity: Granularity;
}) {
  const { totals: t, previousTotals: p, series } = data;
  const netShare = t.grossRevenue ? Math.max(0, t.netRevenue / t.grossRevenue) : 0;
  const cards = [
    {
      label: "Vé bán ra",
      value: t.ticketsSold,
      format: count,
      caption: `${count(t.ticketsSold - t.ticketsRefunded)} vé hợp lệ`,
      Icon: Ticket,
      tone: "var(--viz-series-1)",
      prev: p.ticketsSold,
    },
    {
      label: "Khán giả tham gia",
      value: t.attendees,
      format: count,
      caption: "Vé đã check-in tại cổng",
      Icon: Users,
      tone: "var(--viz-series-2)",
      prev: p.attendees,
    },
    {
      label: "Hoàn tiền",
      value: t.refundedAmount,
      format: money,
      caption: `${count(t.ticketsRefunded)} vé đã hoàn`,
      Icon: RotateCcw,
      tone: "var(--viz-bad)",
      prev: p.refundedAmount,
      invert: true,
    },
  ];
  return (
    <div className="rev-top">
      <section className="rev-hero" aria-label="Doanh thu thuần">
        <div className="rev-hero-head">
          <span className="rev-hero-icon">
            <Wallet size={18} />
          </span>
          <span>Doanh thu thuần</span>
        </div>
        <strong className="rev-hero-value">
          <CountUp value={t.netRevenue} format={money} duration={1100} />
        </strong>
        <Delta cur={t.netRevenue} prev={p.netRevenue} />
        <Sparkline values={series.map((s) => s.netRevenue)} />
        <div className="rev-split" aria-hidden>
          <span style={{ width: `${netShare * 100}%` }} />
        </div>
        <dl className="rev-split-legend">
          <div>
            <dt>Doanh thu gộp</dt>
            <dd>{money(t.grossRevenue)}</dd>
          </div>
          <div>
            <dt>Đã hoàn</dt>
            <dd>{money(t.refundedAmount)}</dd>
          </div>
          <div>
            <dt>Giữ lại</dt>
            <dd>{pct(netShare)}</dd>
          </div>
        </dl>
        <small className="rev-hero-foot">
          {series.length} {granularity === "MONTH" ? "tháng" : "ngày"} · ghi nhận theo ngày thanh
          toán / ngày hoàn
        </small>
      </section>
      {cards.map(({ label, value, format, caption, Icon, tone, prev, invert }, i) => (
        <div
          className="metric-card rev-card"
          key={label}
          style={{ "--tone": tone, animationDelay: `${(i + 1) * 70}ms` } as CSSProperties}
        >
          <div>
            <span>{label}</span>
            <span className="rev-card-icon">
              <Icon size={16} />
            </span>
          </div>
          <strong>
            <CountUp value={value} format={format} />
          </strong>
          <p>{caption}</p>
          <Delta cur={value} prev={prev} invert={invert} />
        </div>
      ))}
    </div>
  );
}

/** Vài con số rút ra từ chuỗi theo kỳ, đọc nhanh không cần nhìn biểu đồ. */
function Insights({
  data,
  granularity,
}: {
  data: PlatformAnalytics["overview"];
  granularity: Granularity;
}) {
  const { totals: t, series } = data;
  if (!t.grossRevenue && !t.ticketsSold) return null;
  const unit = granularity === "MONTH" ? "tháng" : "ngày";
  const peak = series.reduce<AnalyticsSeriesPoint | null>(
    (best, s) => (!best || s.netRevenue > best.netRevenue ? s : best),
    null,
  );
  const items = [
    {
      Icon: Trophy,
      label: `${unit[0].toUpperCase()}${unit.slice(1)} cao nhất`,
      value: peak && peak.netRevenue > 0 ? periodLabel(peak.period, granularity, true) : "—",
      sub: peak && peak.netRevenue > 0 ? money(peak.netRevenue) : "",
    },
    {
      Icon: CalendarRange,
      label: `Trung bình mỗi ${unit}`,
      value: money(series.length ? t.netRevenue / series.length : 0),
      sub: `${count(series.filter((s) => s.ticketsSold).length)}/${series.length} ${unit} có bán vé`,
    },
    {
      Icon: Receipt,
      label: "Giá vé bình quân",
      value: money(t.ticketsSold ? t.grossRevenue / t.ticketsSold : 0),
      sub: "Doanh thu gộp / vé bán",
    },
    {
      Icon: Percent,
      label: "Tỉ lệ hoàn tiền",
      value: pct(t.grossRevenue ? t.refundedAmount / t.grossRevenue : 0),
      sub: `${count(t.ticketsRefunded)} / ${count(t.ticketsSold)} vé`,
    },
  ];
  return (
    <div className="rev-insights">
      {items.map(({ Icon, label, value, sub }, i) => (
        <div key={label} style={{ animationDelay: `${200 + i * 60}ms` }}>
          <span className="rev-insight-icon">
            <Icon size={16} />
          </span>
          <p>
            <small>{label}</small>
            <b>{value}</b>
            {sub && <em>{sub}</em>}
          </p>
        </div>
      ))}
    </div>
  );
}

interface Series {
  name: string;
  color: string;
  value: (p: AnalyticsSeriesPoint) => number;
}
function BarChart({
  points,
  series,
  granularity,
  format,
  axis,
  extra,
}: {
  points: AnalyticsSeriesPoint[];
  series: Series[];
  granularity: Granularity;
  format: (n: number) => string;
  axis: (n: number) => string;
  extra?: (p: AnalyticsSeriesPoint) => [string, string][];
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(
    Math.max(0, ...points.flatMap((p) => series.map((s) => s.value(p)))),
  );
  const step = Math.ceil(points.length / 12);
  const active = hover === null ? null : points[hover];
  // Đánh dấu kỳ cao nhất của chuỗi đầu tiên (chuỗi chính của biểu đồ).
  const lead = points.map((p) => series[0].value(p));
  const peak = lead.indexOf(Math.max(...lead));
  const all = points.every((p) => series.every((s) => !s.value(p)));
  if (all)
    return (
      <p className="muted text-sm text-center py-16">
        Chưa có số liệu trong khoảng thời gian này.
      </p>
    );
  return (
    <div className="viz">
      {series.length > 1 && (
        <div className="viz-legend">
          {series.map((s) => (
            <span key={s.name}>
              <i style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      )}
      <div className="viz-plot" onPointerLeave={() => setHover(null)}>
        <div className="viz-grid" aria-hidden>
          {[max, max / 2, 0].map((v) => (
            <span key={v}>
              <small>{axis(v)}</small>
            </span>
          ))}
        </div>
        <div className={cn("viz-cols", points.length > 31 && "dense")}>
          {points.map((p, i) => (
            <div
              key={p.period}
              className={cn("viz-col", hover === i && "hovered")}
              tabIndex={0}
              aria-label={`${periodLabel(p.period, granularity, true)}: ${series
                .map((s) => `${s.name} ${format(s.value(p))}`)
                .join(", ")}`}
              onPointerEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
            >
              {i === peak && lead[peak] > 0 && hover === null && (
                <b
                  className="viz-peak"
                  style={{ bottom: `calc(${(lead[peak] / max) * 100}% + 6px)` }}
                >
                  {axis(lead[peak])}
                </b>
              )}
              <div className="viz-bars">
                {series.map((s) => (
                  <span
                    key={s.name}
                    style={
                      {
                        "--bar": s.color,
                        height: `${(s.value(p) / max) * 100}%`,
                        animationDelay: `${Math.min(i, 31) * 25}ms`,
                      } as CSSProperties
                    }
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
        {active && hover !== null && (
          <div
            className="viz-tooltip"
            role="status"
            style={{
              left: `${((hover + 0.5) / points.length) * 100}%`,
              transform: `translateX(${hover < points.length / 4 ? "-10%" : hover > (points.length * 3) / 4 ? "-90%" : "-50%"})`,
            }}
          >
            <small>{periodLabel(active.period, granularity, true)}</small>
            {series.map((s) => (
              <div key={s.name}>
                <i style={{ background: s.color }} />
                <b>{format(s.value(active))}</b>
                <span>{s.name}</span>
              </div>
            ))}
            {extra?.(active).map(([k, v]) => (
              <div key={k} className="viz-tooltip-extra">
                <b>{v}</b>
                <span>{k}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="viz-x" aria-hidden>
        {points.map((p, i) => (
          <small key={p.period}>
            {i % step === 0 ? periodLabel(p.period, granularity) : ""}
          </small>
        ))}
      </div>
    </div>
  );
}

function TierBreakdown({
  items,
}: {
  items: PlatformAnalytics["overview"]["byTicketType"];
}) {
  const total = items.reduce((s, t) => s + t.ticketsSold, 0);
  if (!total)
    return <p className="muted text-sm py-8 text-center">Chưa có vé bán ra.</p>;
  const revenue = items.reduce((s, t) => s + t.netRevenue, 0);
  return (
    <div className="tier-bars">
      <div className="tier-total-row">
        <strong>
          <CountUp value={total} format={count} />
        </strong>
        <span>vé hợp lệ · {money(revenue)}</span>
      </div>
      {items.map((t, i) => (
        <div key={t.ticketTier} style={{ "--d": `${150 + i * 90}ms` } as CSSProperties}>
          <div>
            <span>
              <i style={{ background: (TIER_COLOR as Record<string, string>)[t.ticketTier] ?? "var(--viz-series-1)" }} />
              {tierLabel(t.ticketTier)}
            </span>
            <b>
              {count(t.ticketsSold)} vé{" "}
              <small>({pct(t.ticketsSold / total)})</small>
            </b>
          </div>
          <div className="tier-track">
            <span
              style={{
                width: `${(t.ticketsSold / total) * 100}%`,
                background: (TIER_COLOR as Record<string, string>)[t.ticketTier] ?? "var(--viz-series-1)",
              }}
            />
          </div>
          <small>{money(t.netRevenue)}</small>
        </div>
      ))}
    </div>
  );
}

function EventTable({
  rows,
  now,
  selected,
  onSelect,
}: {
  rows: EventAnalyticsRow[];
  now: string;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const [sort, setSort] = useState<EventAnalyticsSort>("netRevenue");
  const [requestedPage, setPage] = useState(0);
  const sorted = [...rows].sort((a, b) => b[sort] - a[sort]);
  const totalNet = rows.reduce((s, r) => s + Math.max(0, r.netRevenue), 0);
  const page = Math.min(
    requestedPage,
    Math.max(0, Math.ceil(sorted.length / 8) - 1),
  );
  const head = (key: EventAnalyticsSort, label: string) => (
    <th aria-sort={sort === key ? "descending" : "none"}>
      <button
        type="button"
        className={cn("th-sort", sort === key && "active")}
        onClick={() => {
          setSort(key);
          setPage(0);
        }}
      >
        {label}
        <ArrowDownUp size={11} />
      </button>
    </th>
  );
  return (
    <section className="panel mt-6 dash-rise">
      <div className="section-heading">
        <div>
          <h2>Thống kê theo sự kiện</h2>
          <p className="muted text-[10px] mt-2">
            Số liệu phát sinh trong khoảng đã chọn · tỉ lệ check-in tính trên
            toàn bộ vé của sự kiện · bấm tên sự kiện để lọc biểu đồ
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          disabled={!rows.length}
          onClick={() =>
            downloadCsv(
              [
                [
                  "Sự kiện",
                  "Trạng thái",
                  "Ngày diễn ra",
                  "Doanh thu gộp",
                  "Hoàn tiền",
                  "Doanh thu thuần",
                  "Vé bán",
                  "Vé hoàn",
                  "Sức chứa",
                  "Khán giả check-in",
                ],
                ...sorted.map((r) => [
                  r.title,
                  r.status,
                  r.startTime.slice(0, 10),
                  String(r.grossRevenue),
                  String(r.refundedAmount),
                  String(r.netRevenue),
                  String(r.ticketsSold),
                  String(r.ticketsRefunded),
                  String(r.capacity),
                  String(r.attendees),
                ]),
              ],
              "eventhub-thong-ke-su-kien.csv",
            )
          }
        >
          <Download size={14} />
          CSV
        </Button>
      </div>
      {sorted.length ? (
        <>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>SỰ KIỆN</th>
                  <th>TRẠNG THÁI</th>
                  {head("netRevenue", "DOANH THU THUẦN")}
                  <th>HOÀN TIỀN</th>
                  {head("ticketsSold", "VÉ BÁN / SỨC CHỨA")}
                  {head("attendees", "KHÁN GIẢ")}
                  <th title="Khán giả check-in / vé hợp lệ của toàn sự kiện">
                    TỈ LỆ CHECK-IN
                  </th>
                </tr>
              </thead>
              <tbody>
                {sorted.slice(page * 8, (page + 1) * 8).map((r, idx) => {
                  const valid = r.validTicketsLifetime;
                  const held = r.startTime.slice(0, 10) <= now;
                  const rank = page * 8 + idx + 1;
                  const fill = valid / Math.max(1, r.capacity);
                  return (
                    <tr
                      key={r.eventId}
                      className={cn(selected === r.eventId && "row-selected")}
                      style={{ animationDelay: `${idx * 40}ms` }}
                    >
                      <td className="event-cell">
                        <span
                          className={cn("rank-badge", rank <= 3 && `rank-${rank}`)}
                          aria-label={`Hạng ${rank}`}
                        >
                          {rank}
                        </span>
                        <div>
                        <button
                          type="button"
                          className="row-link truncate-cell"
                          title={r.title}
                          aria-pressed={selected === r.eventId}
                          onClick={() => onSelect(r.eventId)}
                        >
                          {r.title}
                        </button>
                        <span className="sub">
                          {dateLabel(r.startTime, true)}
                        </span>
                        </div>
                      </td>
                      <td>
                        <Status value={r.status} />
                      </td>
                      <td>
                        <strong>{money(r.netRevenue)}</strong>
                        <span className="share-track" aria-hidden>
                          <span
                            style={{
                              width: `${totalNet > 0 ? Math.max(0, (r.netRevenue / totalNet) * 100) : 0}%`,
                            }}
                          />
                        </span>
                        <span className="sub">
                          {totalNet > 0 ? `${pct(Math.max(0, r.netRevenue) / totalNet)} tổng · ` : ""}
                          Gộp {money(r.grossRevenue)}
                        </span>
                      </td>
                      <td>{money(r.refundedAmount)}</td>
                      <td>
                        <strong>
                          {count(r.ticketsSold)} / {count(r.capacity)}
                        </strong>
                        <span
                          className={cn(
                            "fill-track",
                            fill >= 0.7 ? "high" : fill >= 0.4 ? "mid" : "low",
                          )}
                          title={`Lấp đầy ${pct(Math.min(1, fill))}`}
                        >
                          <span style={{ width: `${Math.min(100, fill * 100)}%` }} />
                        </span>
                      </td>
                      <td>{held ? count(r.attendees) : "—"}</td>
                      <td>
                        {held ? (
                          valid ? (
                            pct(r.attendeesLifetime / valid)
                          ) : (
                            "—"
                          )
                        ) : (
                          <span className="muted">Chưa diễn ra</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            page={page}
            total={sorted.length}
            pageSize={8}
            onChange={setPage}
          />
        </>
      ) : (
        <Empty
          title="Không có sự kiện phát sinh giao dịch"
          description="Thử mở rộng khoảng thời gian để xem thêm số liệu."
        />
      )}
    </section>
  );
}

function PeriodTable({
  points,
  granularity,
}: {
  points: AnalyticsSeriesPoint[];
  granularity: Granularity;
}) {
  const [requestedPage, setPage] = useState(0);
  const rows = [...points].reverse();
  const page = Math.min(
    requestedPage,
    Math.max(0, Math.ceil(rows.length / 10) - 1),
  );
  return (
    <section className="panel mt-6 dash-rise">
      <div className="section-heading">
        <div>
          <h2>Chi tiết theo {granularity === "MONTH" ? "tháng" : "ngày"}</h2>
          <p className="muted text-[10px] mt-2">Mới nhất ở trên cùng</p>
        </div>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>{granularity === "MONTH" ? "THÁNG" : "NGÀY"}</th>
              <th>DOANH THU GỘP</th>
              <th>HOÀN TIỀN</th>
              <th>DOANH THU THUẦN</th>
              <th>VÉ BÁN</th>
              <th>VÉ HOÀN</th>
              <th>KHÁN GIẢ</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(page * 10, (page + 1) * 10).map((p) => (
              <tr
                key={p.period}
                className={cn(
                  !p.grossRevenue && !p.refundedAmount && !p.ticketsSold && !p.attendees && "row-idle",
                )}
              >
                <td>{periodLabel(p.period, granularity, true)}</td>
                <td>{money(p.grossRevenue)}</td>
                <td className={cn(p.refundedAmount > 0 && "cell-refund")}>
                  {p.refundedAmount > 0 ? `−${money(p.refundedAmount)}` : money(0)}
                </td>
                <td>
                  <strong>{money(p.netRevenue)}</strong>
                </td>
                <td>{count(p.ticketsSold)}</td>
                <td>{count(p.ticketsRefunded)}</td>
                <td>{count(p.attendees)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination
        page={page}
        total={rows.length}
        pageSize={10}
        onChange={setPage}
      />
    </section>
  );
}
