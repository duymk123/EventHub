"use client";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useOrganizerEvents, useSession } from "@/hooks/use-api";
import { AdminOverview } from "./admin-overview";
import { OverviewBoard } from "./overview-board";
import { ChartPanel, HBarChart } from "./overview-charts";

export function downloadCsv(rows: string[][], filename: string) {
  const safe = (v: string) =>
    `"${(/^[=+@-]/.test(v) ? "'" : "") + v.replaceAll('"', '""')}"`;
  const csv = "﻿" + rows.map((r) => r.map(safe).join(",")).join("\r\n");
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function Overview({ admin = false }: { admin?: boolean }) {
  return admin ? <AdminOverview /> : <OrganizerOverview />;
}

const percent = (n: number) =>
  `${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(n)}%`;

/** Tổng quan Ban tổ chức: cùng bố cục với Admin, số liệu chỉ gồm sự kiện của mình. */
function OrganizerOverview() {
  const events = useOrganizerEvents();
  const { user } = useSession();
  const name = (user?.name ?? "").split(" ").slice(-2).join(" ");
  return (
    <OverviewBoard
      title={name ? `Chào ${name},` : "Tổng quan"}
      description="Sự kiện, vé bán ra và doanh thu của bạn trên EventHub."
      action={
        <Button asChild>
          <Link href="/organizer/events/new">
            <Plus size={16} />
            Tạo sự kiện
          </Link>
        </Button>
      }
      scopeLabel="Sự kiện của bạn"
      pendingHref="/organizer/events"
      exportPrefix="eventhub-btc"
      events={events}
      extra={({ rows, state }) => {
        const fill = rows
          .filter((r) => (r.capacity ?? 0) > 0)
          .map((r) => ({
            label: r.title,
            value: (r.validTicketsLifetime / (r.capacity ?? 1)) * 100,
            valid: r.validTicketsLifetime,
            capacity: r.capacity ?? 0,
          }))
          .sort((a, b) => b.value - a.value)
          .slice(0, 10);
        const sheet = {
          name: "Tỉ lệ lấp đầy",
          rows: [
            ["Sự kiện", "Vé hợp lệ", "Sức chứa", "Tỉ lệ lấp đầy (%)"],
            ...fill.map((f) => [f.label, f.valid, f.capacity, Math.round(f.value * 10) / 10]),
          ],
        };
        return {
          kpi: {
            label: "Khán giả check-in",
            value: rows.reduce((s, r) => s + r.attendees, 0),
            accent: "var(--viz-series-2)",
          },
          sheet,
          panel: (
            <ChartPanel
              no="1g"
              title="Tỉ lệ lấp đầy theo sự kiện"
              subtitle="Vé hợp lệ / sức chứa, tính trên toàn bộ vé"
              span={5}
              sheet={sheet}
              state={state}
              empty={!fill.length}
            >
              <HBarChart items={fill} format={percent} color="var(--viz-series-2)" />
            </ChartPanel>
          ),
        };
      }}
    />
  );
}
