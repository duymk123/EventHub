"use client";
// Tổng quan Admin: OverviewBoard trên toàn hệ thống, thêm KPI yêu cầu hoàn tiền và ô tài khoản theo vai trò.
// Chỉ dùng API sẵn có: /admin/events, /categories, /analytics/overview, /analytics/events,
// /admin/refunds, /admin/users.
import { useAdminEvents, useAdminRefunds, useAdminUsers } from "@/hooks/use-api";
import { roleNames } from "@/lib/labels";
import type { Role } from "@/types";
import { OverviewBoard } from "./overview-board";
import { ChartPanel, DonutWithTable, count } from "./overview-charts";

const ROLES: Role[] = ["CUSTOMER", "ORGANIZER", "ADMIN"];
const ROLE_COLOR: Record<Role, string> = {
  CUSTOMER: "var(--viz-series-1)",
  ORGANIZER: "var(--viz-series-2)",
  ADMIN: "var(--viz-revenue)",
};

export function AdminOverview() {
  const events = useAdminEvents();
  const refunds = useAdminRefunds("REQUESTED");
  const users = useRoleCounts();
  const usersSheet = {
    name: "Tài khoản",
    rows: [
      ["Vai trò", "Số tài khoản"],
      ...ROLES.map((r) => [roleNames[r], users.byRole[r]]),
      ["Đang khóa", users.locked],
    ],
  };
  return (
    <OverviewBoard
      title="Tổng quan hệ thống"
      description="Sự kiện, doanh thu và tài khoản trên toàn EventHub."
      scopeLabel="Toàn hệ thống"
      pendingHref="/admin/events"
      exportPrefix="eventhub"
      events={events}
      extra={() => ({
        kpi: {
          label: "Yêu cầu hoàn tiền",
          value: refunds.data?.length ?? 0,
          href: "/admin/refunds",
          accent: "var(--viz-series-2)",
        },
        sheet: usersSheet,
        panel: (
          <ChartPanel
            no="1g"
            title="Tài khoản theo vai trò"
            subtitle={`${count(users.locked)} tài khoản đang khóa`}
            span={5}
            sheet={usersSheet}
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
        ),
      })}
    />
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
