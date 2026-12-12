"use client";
import { useState } from "react";
import { LayoutTemplate, Pencil } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { blockCapacity, totalLayoutSeats } from "@/lib/venue/seat-generator";
import { isSellableElement, type VenueElement } from "@/lib/venue/types";
import type { VenueDraft } from "@/lib/venue/persist";
import { money } from "@/lib/utils";
import type { TicketType } from "@/types";
import { VenueEditor } from "./venue-editor";

/** Thẻ trong form sự kiện: tóm tắt sơ đồ hiện có và nút mở popup thiết kế. */
export function VenueSetupCard({
  elements,
  ticketTypes,
  loading,
  isNewEvent,
  onOpen,
}: {
  elements: VenueElement[];
  ticketTypes: TicketType[];
  loading?: boolean;
  isNewEvent: boolean;
  onOpen: () => void;
}) {
  const zones = elements.filter(isSellableElement);
  const hasLayout = elements.length > 0;
  const capacityByType = new Map<string, number>();
  for (const el of zones) {
    if (el.ticketTypeId) capacityByType.set(el.ticketTypeId, (capacityByType.get(el.ticketTypeId) ?? 0) + blockCapacity(el));
  }
  const usedTypes = ticketTypes.filter((t) => capacityByType.has(t.id));

  return (
    <div className="mb-6 rounded-xl border border-[#7c3aed]/30 bg-[#7c3aed]/5 p-4">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#7c3aed]/15 text-[#7c3aed]">
          <LayoutTemplate className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">Sơ đồ chỗ ngồi</h3>
          {loading ? (
            <p className="muted mt-1 text-xs">Đang tải sơ đồ...</p>
          ) : hasLayout ? (
            <p className="muted mt-1 text-xs">
              {totalLayoutSeats(elements).toLocaleString("vi-VN")} chỗ · {zones.length} khu bán vé · {usedTypes.length} hạng vé
              {isNewEvent && " · sẽ lưu cùng sự kiện"}
            </p>
          ) : (
            <p className="muted mt-1 text-xs leading-relaxed">
              Vẽ sân khấu, các khu ghế, bàn tiệc hoặc khu đứng trên bản đồ, gắn mỗi khu với một hạng vé. Khách sẽ chọn ghế
              trực tiếp trên sơ đồ này. Có sẵn mẫu bố cục và hướng dẫn từng bước.
            </p>
          )}
        </div>
      </div>

      {hasLayout && usedTypes.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {usedTypes.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-2 text-xs">
              <span className="flex min-w-0 items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: t.color }} />
                <span className="truncate font-medium">{t.name}</span>
                {t.seatingMode === "GA" && <span className="muted">(đứng)</span>}
              </span>
              <span className="muted shrink-0 font-mono">
                {(capacityByType.get(t.id) ?? 0).toLocaleString("vi-VN")} chỗ · {money(t.price)}
              </span>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        disabled={loading}
        onClick={onOpen}
        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#7c3aed] px-4 py-2.5 text-sm font-semibold text-white transition-transform hover:bg-[#6d28d9] active:scale-95 disabled:opacity-50"
      >
        {hasLayout ? <Pencil className="h-4 w-4" /> : <LayoutTemplate className="h-4 w-4" />}
        {hasLayout ? "Chỉnh sửa sơ đồ chỗ ngồi" : "Thiết lập sơ đồ chỗ ngồi"}
      </button>
    </div>
  );
}

/** Popup toàn màn hình chứa trình thiết kế sơ đồ. */
export function VenueEditorDialog({
  open,
  onOpenChange,
  eventId,
  draft,
  onDraftChange,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventId?: string;
  draft: VenueDraft | null;
  onDraftChange: (draft: VenueDraft) => void;
  onSaved?: () => void;
}) {
  const [dirty, setDirty] = useState(false);

  function requestClose(next: boolean) {
    if (next) return onOpenChange(true);
    // Sự kiện đã có: thay đổi chưa bấm "Lưu sơ đồ" sẽ mất khi đóng. Sự kiện mới: sơ đồ luôn được giữ ở form.
    if (dirty && !window.confirm("Sơ đồ có thay đổi chưa lưu. Đóng và bỏ các thay đổi này?")) return;
    setDirty(false);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={requestClose}>
      <DialogContent
        className="flex h-[94vh] max-w-[calc(100%-1rem)] flex-col gap-0 overflow-y-auto bg-white p-0 text-[#16161d] sm:max-w-[1440px] lg:overflow-hidden"
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogTitle className="sr-only">Thiết kế sơ đồ chỗ ngồi</DialogTitle>
        <DialogDescription className="sr-only">
          Chọn mẫu bố cục, thêm khu ghế và gắn hạng vé cho từng khu.
        </DialogDescription>
        <VenueEditor
          eventId={eventId}
          initialDraft={draft}
          onDraftChange={onDraftChange}
          onDirtyChange={setDirty}
          onSaved={onSaved}
          onDone={() => requestClose(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
