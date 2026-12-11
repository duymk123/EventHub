"use client";
import { money } from "@/lib/utils";
import { MAX_SEATS_PER_ORDER } from "@/lib/seats";
import type { TicketType } from "@/types";

export function BookingCartBar({
  ticketTypes,
  selectedSeats,
  gaQuantities,
}: {
  ticketTypes: TicketType[];
  selectedSeats: { ticketTypeId: string; seatLabel: string }[];
  gaQuantities: Record<string, number>;
}) {
  const typeMap = new Map(ticketTypes.map((t) => [t.id, t]));
  const totalCount = selectedSeats.length + Object.values(gaQuantities).reduce((s, q) => s + q, 0);
  const totalPrice =
    selectedSeats.reduce((s, item) => s + (typeMap.get(item.ticketTypeId)?.price ?? 0), 0) +
    Object.entries(gaQuantities).reduce((s, [tid, qty]) => s + (typeMap.get(tid)?.price ?? 0) * qty, 0);

  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/80 px-4 py-2.5 text-xs text-slate-300">
      <div className="flex flex-wrap items-center gap-3">
        {ticketTypes.map((t) => (
          <span key={t.id} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: t.color }} />
            <span className="font-medium text-slate-200">{t.name}</span>
            <span className="text-slate-400">({money(t.price)})</span>
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-slate-600" />
          <span className="text-slate-400">Đã bán / giữ</span>
        </span>
      </div>
      <div className="flex items-center gap-4 font-medium">
        <span>
          Đã chọn:{" "}
          <strong className="font-mono text-white">
            {totalCount}/{MAX_SEATS_PER_ORDER}
          </strong>
        </span>
        <span className="font-mono font-bold text-amber-300">{money(totalPrice)}</span>
      </div>
    </div>
  );
}
