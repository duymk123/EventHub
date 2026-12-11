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
    <div className="absolute top-3 right-3 z-20 max-h-[calc(100%-24px)] w-64 overflow-y-auto rounded-xl border border-[#7c3aed]/40 bg-white/95 text-[#16161d] shadow-xl backdrop-blur">
      <div className="sticky top-0 flex items-center justify-between border-b border-[#e5e5ec] bg-white px-3 py-2.5">
        <div className="flex items-center gap-1.5">
          <span className="rounded bg-[#7c3aed]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#7c3aed] uppercase">
            {element.type}
          </span>
          {isLocked && (
            <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
              <Lock className="h-3 w-3" /> Đã bán
            </span>
          )}
        </div>
        <button type="button" onClick={onClose} className="rounded p-1 text-[#5f5f6e] hover:bg-[#f1f1f5] hover:text-[#16161d]">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-3 p-3 text-xs">
        <div>
          <label className="mb-1 block text-[10px] font-semibold text-[#5f5f6e] uppercase">Nhãn hiển thị</label>
          <input
            type="text"
            value={element.label ?? ""}
            onChange={(e) => onChange({ label: e.target.value })}
            className="w-full rounded-md border border-[#e5e5ec] bg-white px-2.5 py-1.5 text-xs text-[#16161d] outline-none focus:border-[#7c3aed]"
          />
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <div>
            <label className="mb-1 block text-[10px] text-[#5f5f6e]">X</label>
            <input
              type="number"
              value={Math.round(element.x)}
              onChange={(e) => onChange({ x: Number(e.target.value) || 0 })}
              className="w-full rounded-md border border-[#e5e5ec] bg-[#f7f7fa] px-2 py-1 font-mono text-xs text-[#16161d]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] text-[#5f5f6e]">Y</label>
            <input
              type="number"
              value={Math.round(element.y)}
              onChange={(e) => onChange({ y: Number(e.target.value) || 0 })}
              className="w-full rounded-md border border-[#e5e5ec] bg-[#f7f7fa] px-2 py-1 font-mono text-xs text-[#16161d]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] text-[#5f5f6e]">Xoay°</label>
            <input
              type="number"
              min={-180}
              max={180}
              value={Math.round(element.rotation ?? 0)}
              onChange={(e) => onChange({ rotation: Number(e.target.value) || 0 })}
              className="w-full rounded-md border border-[#e5e5ec] bg-[#f7f7fa] px-2 py-1 font-mono text-xs text-[#16161d]"
            />
          </div>
        </div>

        {sellable && (
          <>
            <div>
              <label className="mb-1 block text-[10px] font-semibold text-[#5f5f6e] uppercase">Thuộc hạng vé</label>
              <select
                disabled={isLocked}
                value={element.ticketTypeId ?? ""}
                onChange={(e) => onChange({ ticketTypeId: e.target.value })}
                className="w-full rounded-md border border-[#e5e5ec] bg-white px-2 py-1.5 text-xs text-[#16161d] disabled:opacity-50"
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
              <label className="mb-1 block text-[10px] font-semibold text-[#5f5f6e] uppercase">Mã Block (Prefix ghế)</label>
              <input
                type="text"
                disabled={isLocked}
                maxLength={12}
                value={element.codePrefix ?? ""}
                onChange={(e) => onChange({ codePrefix: e.target.value.toUpperCase() })}
                className="w-full rounded-md border border-[#e5e5ec] bg-white px-2.5 py-1.5 font-mono text-xs text-[#16161d] uppercase disabled:opacity-50"
              />
            </div>
          </>
        )}

        {(element.type === "grid" || element.type === "curved_grid") && (
          <div className="space-y-2">
            <div>
              <div className="flex justify-between text-[11px]">
                <span className="text-[#5f5f6e]">Số hàng</span>
                <span className="font-mono font-semibold text-[#7c3aed]">{element.rows ?? 5}</span>
              </div>
              <input
                type="range"
                min={minRows}
                max={30}
                value={element.rows ?? 5}
                onChange={(e) => onChange({ rows: Number(e.target.value) })}
                className="w-full accent-[#7c3aed]"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px]">
                <span className="text-[#5f5f6e]">Ghế / hàng</span>
                <span className="font-mono font-semibold text-[#7c3aed]">{element.seatsPerRow ?? 12}</span>
              </div>
              <input
                type="range"
                disabled={isLocked}
                min={2}
                max={50}
                value={element.seatsPerRow ?? 12}
                onChange={(e) => onChange({ seatsPerRow: Number(e.target.value) })}
                className="w-full accent-[#7c3aed] disabled:opacity-40"
              />
            </div>
            {element.type === "curved_grid" && (
              <>
                <div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#5f5f6e]">Bán kính trong</span>
                    <span className="font-mono font-semibold text-[#7c3aed]">{element.innerRadius ?? 140}px</span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={450}
                    value={element.innerRadius ?? 140}
                    onChange={(e) => onChange({ innerRadius: Number(e.target.value) })}
                    className="w-full accent-[#7c3aed]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#5f5f6e]">Góc mở (°)</span>
                    <span className="font-mono font-semibold text-[#7c3aed]">{element.arcAngle ?? 100}°</span>
                  </div>
                  <input
                    type="range"
                    min={30}
                    max={220}
                    value={element.arcAngle ?? 100}
                    onChange={(e) => onChange({ arcAngle: Number(e.target.value) })}
                    className="w-full accent-[#7c3aed]"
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
                <span className="text-[#5f5f6e]">Số chỗ / bàn</span>
                <span className="font-mono font-semibold text-[#7c3aed]">{element.seats ?? 8}</span>
              </div>
              <input
                type="range"
                min={minSeats}
                max={16}
                value={element.seats ?? 8}
                onChange={(e) => onChange({ seats: Number(e.target.value) })}
                className="w-full accent-[#7c3aed]"
              />
            </div>
            <select
              value={element.shape ?? "round"}
              onChange={(e) => onChange({ shape: e.target.value as "round" | "rect" })}
              className="w-full rounded-md border border-[#e5e5ec] bg-white px-2 py-1 text-xs text-[#16161d]"
            >
              <option value="round">Bàn tròn</option>
              <option value="rect">Bàn chữ nhật</option>
            </select>
          </div>
        )}

        {(element.type === "stage" || element.type === "decor" || element.type === "standing") && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[10px] text-[#5f5f6e]">Rộng (px)</label>
              <input
                type="number"
                min={40}
                max={1200}
                value={element.width ?? 220}
                onChange={(e) => onChange({ width: Math.max(40, Number(e.target.value) || 40) })}
                className="w-full rounded-md border border-[#e5e5ec] bg-[#f7f7fa] px-2 py-1 font-mono text-xs text-[#16161d]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] text-[#5f5f6e]">Cao (px)</label>
              <input
                type="number"
                min={24}
                max={800}
                value={element.height ?? 100}
                onChange={(e) => onChange({ height: Math.max(24, Number(e.target.value) || 24) })}
                className="w-full rounded-md border border-[#e5e5ec] bg-[#f7f7fa] px-2 py-1 font-mono text-xs text-[#16161d]"
              />
            </div>
          </div>
        )}

        {element.type === "decor" && (
          <select
            value={element.decorKind ?? "field"}
            onChange={(e) => onChange({ decorKind: e.target.value as VenueElement["decorKind"] })}
            className="w-full rounded-md border border-[#e5e5ec] bg-white px-2 py-1.5 text-xs text-[#16161d]"
          >
            <option value="field">Sân thi đấu (Field)</option>
            <option value="aisle">Lối đi / Catwalk</option>
            <option value="foh">Bàn kỹ thuật (FOH)</option>
            <option value="bar">Quầy bar / F&amp;B</option>
            <option value="label">Nhãn khu vực</option>
          </select>
        )}

        {element.type === "standing" && (
          <div className="space-y-2.5">
            <div>
              <label className="mb-1 block text-[10px] font-semibold text-[#5f5f6e] uppercase">Hình dạng khu đứng</label>
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    ["rect", "Chữ nhật"],
                    ["circle", "Hình tròn"],
                    ["triangle", "Tam giác"],
                    ["polygon", "Đa giác kéo đỉnh"],
                  ] as const
                ).map(([sh, label]) => {
                  const active = (element.shape ?? "rect") === sh;
                  return (
                    <button
                      key={sh}
                      type="button"
                      onClick={() => {
                        const w = element.width ?? 260;
                        const h = element.height ?? 140;
                        if (sh === "polygon") {
                          const defaultPts =
                            element.points && element.points.length >= 3
                              ? element.points
                              : [
                                  { x: 0, y: 0 },
                                  { x: w, y: 0 },
                                  { x: w, y: h },
                                  { x: 0, y: h },
                                ];
                          onChange({ shape: "polygon", points: defaultPts });
                        } else {
                          onChange({ shape: sh, points: undefined });
                        }
                      }}
                      className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                        active
                          ? "border-[#7c3aed] bg-[#7c3aed]/10 text-[#7c3aed]"
                          : "border-[#e5e5ec] bg-white text-[#5f5f6e] hover:bg-[#f1f1f5]"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {element.shape === "polygon" && element.points && (
                <div className="mt-1.5 flex items-center justify-between gap-1">
                  <span className="text-[10px] text-[#5f5f6e]">Kéo chấm trắng trên bản đồ ({element.points.length} đỉnh)</span>
                  <button
                    type="button"
                    onClick={() => {
                      const pts = element.points ?? [];
                      if (pts.length >= 12) return;
                      const last = pts[pts.length - 1];
                      const first = pts[0];
                      const mid = {
                        x: Math.round((last.x + first.x) / 2),
                        y: Math.round((last.y + first.y) / 2) + 15,
                      };
                      onChange({ points: [...pts, mid] });
                    }}
                    className="rounded border border-[#7c3aed]/30 bg-[#7c3aed]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#7c3aed] hover:bg-[#7c3aed]/20"
                  >
                    + Thêm đỉnh
                  </button>
                </div>
              )}
            </div>
            <div>
              <div className="flex justify-between text-[11px]">
                <span className="text-[#5f5f6e]">Sức chứa (chỗ)</span>
                <span className="font-mono font-semibold text-[#047857]">{element.capacity ?? 200}</span>
              </div>
              <input
                type="range"
                min={minCap}
                max={2000}
                step={10}
                value={element.capacity ?? 200}
                onChange={(e) => onChange({ capacity: Number(e.target.value) })}
                className="w-full accent-[#047857]"
              />
            </div>
          </div>
        )}

        <div className="flex gap-2 border-t border-[#e5e5ec] pt-2.5">
          <button
            type="button"
            onClick={onDuplicate}
            className="flex flex-1 items-center justify-center gap-1 rounded-md border border-[#7c3aed]/30 bg-[#7c3aed]/10 py-1.5 text-xs font-semibold text-[#7c3aed] hover:bg-[#7c3aed]/15"
          >
            <Copy className="h-3.5 w-3.5" /> Nhân bản
          </button>
          <button
            type="button"
            disabled={isLocked}
            onClick={onDelete}
            className="flex flex-1 items-center justify-center gap-1 rounded-md border border-red-200 bg-red-50 py-1.5 text-xs font-semibold text-[#dc2626] hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" /> Xóa
          </button>
        </div>
      </div>
    </div>
  );
}
