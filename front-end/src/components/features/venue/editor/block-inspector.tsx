"use client";
import { Copy, Lock, Trash2, X } from "lucide-react";
import { isSellableElement, type VenueElement } from "@/lib/venue/types";
import type { TicketType } from "@/types";

export function BlockInspector({
  element,
  savedElement,
  ticketTypes,
  isLocked,
  onChange,
  onDuplicate,
  onDelete,
  onClose,
}: {
  element: VenueElement;
  savedElement?: VenueElement;
  ticketTypes: TicketType[];
  isLocked: boolean;
  onChange: (patch: Partial<VenueElement>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const sellable = isSellableElement(element);
  const compatibleTypes = ticketTypes.filter((t) =>
    element.type === "standing" ? t.seatingMode === "GA" : t.seatingMode === "ASSIGNED",
  );

  const minRows = isLocked ? (savedElement?.rows ?? element.rows ?? 1) : 1;
  const minSeats = isLocked ? (savedElement?.seats ?? element.seats ?? 2) : 2;
  const minCap = isLocked ? (savedElement?.capacity ?? element.capacity ?? 10) : 10;

  return (
    <div className="absolute top-3 right-3 z-20 max-h-[calc(100%-24px)] w-64 overflow-y-auto rounded-xl border border-pink-500/60 bg-slate-900/95 text-slate-100 shadow-2xl backdrop-blur">
      <div className="sticky top-0 flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3 py-2.5">
        <div className="flex items-center gap-1.5">
          <span className="rounded bg-pink-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-pink-300 uppercase">
            {element.type}
          </span>
          {isLocked && (
            <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
              <Lock className="h-3 w-3" /> Đã bán
            </span>
          )}
        </div>
        <button type="button" onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-3 p-3 text-xs">
        <div>
          <label className="mb-1 block text-[10px] font-semibold text-slate-400 uppercase">Nhãn hiển thị</label>
          <input
            type="text"
            value={element.label ?? ""}
            onChange={(e) => onChange({ label: e.target.value })}
            className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white outline-none focus:border-pink-500"
          />
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <div>
            <label className="mb-1 block text-[10px] text-slate-400">X</label>
            <input
              type="number"
              value={Math.round(element.x)}
              onChange={(e) => onChange({ x: Number(e.target.value) || 0 })}
              className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] text-slate-400">Y</label>
            <input
              type="number"
              value={Math.round(element.y)}
              onChange={(e) => onChange({ y: Number(e.target.value) || 0 })}
              className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] text-slate-400">Xoay°</label>
            <input
              type="number"
              min={-180}
              max={180}
              value={Math.round(element.rotation ?? 0)}
              onChange={(e) => onChange({ rotation: Number(e.target.value) || 0 })}
              className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-white"
            />
          </div>
        </div>

        {sellable && (
          <>
            <div>
              <label className="mb-1 block text-[10px] font-semibold text-slate-400 uppercase">Thuộc hạng vé</label>
              <select
                disabled={isLocked}
                value={element.ticketTypeId ?? ""}
                onChange={(e) => onChange({ ticketTypeId: e.target.value })}
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white disabled:opacity-50"
              >
                <option value="">-- Chọn hạng vé --</option>
                {compatibleTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-semibold text-slate-400 uppercase">Mã Block (Prefix ghế)</label>
              <input
                type="text"
                disabled={isLocked}
                maxLength={12}
                value={element.codePrefix ?? ""}
                onChange={(e) => onChange({ codePrefix: e.target.value.toUpperCase() })}
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-white uppercase disabled:opacity-50"
              />
            </div>
          </>
        )}

        {(element.type === "grid" || element.type === "curved_grid") && (
          <div className="space-y-2">
            <div>
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-400">Số hàng</span>
                <span className="font-mono text-indigo-300">{element.rows ?? 5}</span>
              </div>
              <input
                type="range"
                min={minRows}
                max={30}
                value={element.rows ?? 5}
                onChange={(e) => onChange({ rows: Number(e.target.value) })}
                className="w-full accent-indigo-500"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-400">Ghế / hàng</span>
                <span className="font-mono text-indigo-300">{element.seatsPerRow ?? 12}</span>
              </div>
              <input
                type="range"
                disabled={isLocked}
                min={2}
                max={50}
                value={element.seatsPerRow ?? 12}
                onChange={(e) => onChange({ seatsPerRow: Number(e.target.value) })}
                className="w-full accent-indigo-500 disabled:opacity-40"
              />
            </div>
            {element.type === "curved_grid" && (
              <>
                <div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-400">Bán kính trong</span>
                    <span className="font-mono text-indigo-300">{element.innerRadius ?? 140}px</span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={450}
                    value={element.innerRadius ?? 140}
                    onChange={(e) => onChange({ innerRadius: Number(e.target.value) })}
                    className="w-full accent-indigo-500"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-400">Góc mở (°)</span>
                    <span className="font-mono text-indigo-300">{element.arcAngle ?? 100}°</span>
                  </div>
                  <input
                    type="range"
                    min={30}
                    max={220}
                    value={element.arcAngle ?? 100}
                    onChange={(e) => onChange({ arcAngle: Number(e.target.value) })}
                    className="w-full accent-indigo-500"
                  />
                </div>
              </>
            )}
          </div>
        )}

        {element.type === "table" && (
          <div className="space-y-2">
            <div>
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-400">Số chỗ / bàn</span>
                <span className="font-mono text-indigo-300">{element.seats ?? 8}</span>
              </div>
              <input
                type="range"
                min={minSeats}
                max={16}
                value={element.seats ?? 8}
                onChange={(e) => onChange({ seats: Number(e.target.value) })}
                className="w-full accent-indigo-500"
              />
            </div>
            <select
              value={element.shape ?? "round"}
              onChange={(e) => onChange({ shape: e.target.value as "round" | "rect" })}
              className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
            >
              <option value="round">Bàn tròn</option>
              <option value="rect">Bàn chữ nhật</option>
            </select>
          </div>
        )}

        {(element.type === "stage" || element.type === "decor" || element.type === "standing") && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[10px] text-slate-400">Rộng (px)</label>
              <input
                type="number"
                min={40}
                max={1200}
                value={element.width ?? 220}
                onChange={(e) => onChange({ width: Math.max(40, Number(e.target.value) || 40) })}
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] text-slate-400">Cao (px)</label>
              <input
                type="number"
                min={24}
                max={800}
                value={element.height ?? 100}
                onChange={(e) => onChange({ height: Math.max(24, Number(e.target.value) || 24) })}
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-white"
              />
            </div>
          </div>
        )}

        {element.type === "decor" && (
          <select
            value={element.decorKind ?? "field"}
            onChange={(e) => onChange({ decorKind: e.target.value as VenueElement["decorKind"] })}
            className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
          >
            <option value="field">Sân thi đấu (Field)</option>
            <option value="aisle">Lối đi / Catwalk</option>
            <option value="foh">Bàn kỹ thuật (FOH)</option>
            <option value="bar">Quầy bar / F&amp;B</option>
            <option value="label">Nhãn khu vực</option>
          </select>
        )}

        {element.type === "standing" && (
          <div>
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-400">Sức chứa (chỗ)</span>
              <span className="font-mono text-emerald-300">{element.capacity ?? 200}</span>
            </div>
            <input
              type="range"
              min={minCap}
              max={2000}
              step={10}
              value={element.capacity ?? 200}
              onChange={(e) => onChange({ capacity: Number(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </div>
        )}

        <div className="flex gap-2 border-t border-slate-800 pt-2.5">
          <button
            type="button"
            onClick={onDuplicate}
            className="flex flex-1 items-center justify-center gap-1 rounded-md border border-indigo-500/40 bg-indigo-500/15 py-1.5 text-xs font-semibold text-indigo-300 hover:bg-indigo-500/25"
          >
            <Copy className="h-3.5 w-3.5" /> Nhân bản
          </button>
          <button
            type="button"
            disabled={isLocked}
            onClick={onDelete}
            className="flex flex-1 items-center justify-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" /> Xóa
          </button>
        </div>
      </div>
    </div>
  );
}
