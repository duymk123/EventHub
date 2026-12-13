import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { Workspace } from "@/components/features/dashboard/workspace";
import { Overview } from "@/components/features/dashboard/overview";
import { AnalyticsAdmin } from "@/components/features/dashboard/analytics";
import {
  OrganizerEvents,
  EventEditor,
  Attendees,
  Checkin,
} from "@/components/features/dashboard/organizer";
export default async function OrganizerPage({
  params,
}: {
  params: Promise<{ section?: string[] }>;
}) {
  const { section = [] } = await params;
  const path = section.join("/");
  // "Báo cáo doanh thu" cũ đã gộp vào trang Phân tích.
  if (path === "reports") redirect("/organizer/analytics");
  const page =
    path === "" ? (
      <Overview />
    ) : path === "analytics" ? (
      <AnalyticsAdmin organizer />
    ) : path === "events" ? (
      <OrganizerEvents />
    ) : path === "events/new" ? (
      <EventEditor />
    ) : section.length === 3 &&
      section[0] === "events" &&
      section[2] === "edit" ? (
      <EventEditor id={section[1]} />
    ) : path === "attendees" ? (
      <Attendees />
    ) : path === "checkin" ? (
      // Checkin đọc ?event= bằng useSearchParams nên cần Suspense.
      <Suspense>
        <Checkin />
      </Suspense>
    ) : null;
  if (!page) notFound();
  return <Workspace>{page}</Workspace>;
}
