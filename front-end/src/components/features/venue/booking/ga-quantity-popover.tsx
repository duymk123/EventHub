"use client";
import { Minus, Plus, X } from "lucide-react";
import type { TicketType } from "@/types";
import { money } from "@/lib/utils";

export function GaQuantityPopover({
  ticketType,
  available,
  totalQuota,
  blockCount,
  quantity,
  maxAddable,
  position,
  onChange,
  onClose,
}: {
  ticketType: TicketType;
  available: number;
  totalQuota: number;
  blockCount: number;
  quantity: number;
  maxAddable: number;
  position: { x: number; y: number };
  onChange: (nextQty: number) => void;
  onClose: () => void;
}) {
  const maxQty = Math.min(available, quantity + maxAddable);

  return (
    <div
      className="fixed z-50 w-72 rounded-xl border border-slate-700 bg-slate-900/95 p-4 text-slate-100 shadow-2xl backdrop-blur"
      style={{
        left: Math.min(typeof window !== "undefined" ? window.innerWidth - 304 : position.x, Math.max(12, position.x - 140)),
        top: Math.min(typeof window !== "undefined" ? window.innerHeight - 210 : position.y, Math.max(12, position.y + 12)),
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full" style={{ background: ticketType.color }} />
          <div>
            <div className="text-sm font-bold">{ticketType.name}</div>
            <div className="text-xs text-amber-300 font-semibold">{money(ticketType.price)} / vé</div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <p className="mt-2 text-xs text-slate-400">
        Còn <strong className="text-emerald-300">{available}</strong>/{totalQuota} chỗ trống
        {blockCount > 1 && ` (quỹ chỗ dùng chung cho cả ${blockCount} khu đứng)`}.
      </p>

      <div className="mt-3 flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2">
        <span className="text-xs text-slate-300">Số lượng vé đứng</span>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={quantity <= 0}
            onClick={() => onChange(Math.max(0, quantity - 1))}
            className="grid h-7 w-7 place-items-center rounded-md border border-slate-700 bg-slate-800 text-slate-100 disabled:opacity-40 hover:bg-slate-700"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-6 text-center font-mono text-sm font-bold">{quantity}</span>
          <button
            type="button"
            disabled={quantity >= maxQty}
            onClick={() => onChange(Math.min(maxQty, quantity + 1))}
            className="grid h-7 w-7 place-items-center rounded-md border border-slate-700 bg-indigo-600 text-white disabled:opacity-40 hover:bg-indigo-500"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
