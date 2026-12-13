"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { SeatingMode, TicketType, Tier } from "@/types";
import { money } from "@/lib/utils";
import { TIER_DEFAULT_COLOR, TIER_LABEL, TIERS } from "@/lib/tiers";

const SWATCHES = ["#f59e0b", "#7c3aed", "#3b82f6", "#10b981", "#ec4899", "#ef4444", "#06b6d4", "#6366f1"];

export function TicketTypePanel({
  ticketTypes,
  highlightedId,
  onHighlight,
  onCreate,
  onUpdate,
  onDelete,
  busy,
}: {
  ticketTypes: TicketType[];
  highlightedId: string | null;
  onHighlight: (id: string | null) => void;
  onCreate: (input: {
    name: string;
    tier: Tier;
    price: number;
    color: string;
    seatingMode: SeatingMode;
  }) => Promise<void> | void;
  onUpdate: (id: string, patch: { name?: string; tier?: Tier; price?: number; color?: string }) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
  busy: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [tier, setTier] = useState<Tier>("STANDARD");
  const [price, setPrice] = useState("1000000");
  const [color, setColor] = useState(TIER_DEFAULT_COLOR.STANDARD);
  const [seatingMode, setSeatingMode] = useState<SeatingMode>("ASSIGNED");

  async function submitNew(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await onCreate({
      name: name.trim(),
      tier,
      price: Math.max(0, Number(price) || 0),
      color,
      seatingMode,
    });
    setName("");
    setAdding(false);
  }

  return (
    <div className="rounded-xl border border-[#e5e5ec] bg-[#f7f7fa] p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] font-semibold tracking-wider text-[#5f5f6e] uppercase">
          Hạng vé ({ticketTypes.length})
        </span>
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="inline-flex items-center gap-1 rounded-md bg-[#7c3aed] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#6d28d9]"
        >
          <Plus className="h-3 w-3" /> Thêm hạng
        </button>
      </div>

      {adding && (
        <form onSubmit={submitNew} className="mb-3 space-y-2 rounded-lg border border-[#e5e5ec] bg-white p-2.5 shadow-xs">
          <input
            type="text"
            placeholder="Tên khu (vd: Khán đài A, GA Pit...)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            required
            className="w-full rounded-md border border-[#e5e5ec] bg-white px-2.5 py-1.5 text-xs text-[#16161d] outline-none focus:border-[#7c3aed]"
          />
          <label className="flex items-center gap-2 text-[11px] text-[#5f5f6e]">
            <span className="shrink-0 font-semibold">Hạng vé</span>
            <select
              value={tier}
              onChange={(e) => {
                const next = e.target.value as Tier;
                setTier(next);
                setColor(TIER_DEFAULT_COLOR[next]);
              }}
              className="w-full rounded-md border border-[#e5e5ec] bg-white px-2 py-1.5 text-xs text-[#16161d] outline-none"
            >
              {TIERS.map((t) => (
                <option key={t} value={t}>
                  {TIER_LABEL[t]}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min={0}
              step={10000}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="Giá (VND)"
              className="rounded-md border border-[#e5e5ec] bg-white px-2.5 py-1.5 text-xs text-[#16161d] outline-none focus:border-[#7c3aed]"
            />
            <select
              value={seatingMode}
              onChange={(e) => setSeatingMode(e.target.value as SeatingMode)}
              className="rounded-md border border-[#e5e5ec] bg-white px-2 py-1.5 text-xs text-[#16161d] outline-none"
            >
              <option value="ASSIGNED">Chọn ghế</option>
              <option value="GA">Vé đứng (GA)</option>
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            {SWATCHES.map((sw) => (
              <button
                key={sw}
                type="button"
                onClick={() => setColor(sw)}
                className={`h-5 w-5 rounded-full border-2 ${color === sw ? "border-[#16161d] scale-110" : "border-transparent"}`}
                style={{ background: sw }}
              />
            ))}
          </div>
          <div className="flex justify-end gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => setAdding(false)}
              className="rounded-md px-2.5 py-1 text-xs text-[#5f5f6e] hover:bg-[#f1f1f5]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-md bg-[#7c3aed] px-3 py-1 text-xs font-semibold text-white hover:bg-[#6d28d9] disabled:opacity-50"
            >
              Tạo
            </button>
          </div>
        </form>
      )}

      <div className="space-y-1.5">
        {ticketTypes.map((t) => {
          const active = highlightedId === t.id;
          const isDraft = t.id.startsWith("draft-");
          return (
            <div
              key={t.id}
              onClick={() => onHighlight(active ? null : t.id)}
              className={`group flex cursor-pointer items-center gap-2 rounded-lg border p-2 transition ${
                active
                  ? "border-[#7c3aed] bg-[#7c3aed]/10"
                  : "border-[#e5e5ec] bg-white hover:border-[#7c3aed]/40"
              }`}
            >
              <span className="h-7 w-1.5 shrink-0 rounded-full" style={{ background: t.color }} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-xs font-semibold text-[#16161d]">{t.name}</span>
                  <select
                    aria-label={`Hạng vé của khu ${t.name}`}
                    title="Hạng vé dùng để lọc và báo cáo"
                    value={t.tier}
                    disabled={busy}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => void onUpdate(t.id, { tier: e.target.value as Tier })}
                    className="rounded bg-[#7c3aed]/10 px-1 py-0.5 text-[9px] font-semibold text-[#7c3aed] outline-none"
                  >
                    {TIERS.map((x) => (
                      <option key={x} value={x}>
                        {TIER_LABEL[x]}
                      </option>
                    ))}
                  </select>
                  <span className="rounded bg-[#f1f1f5] px-1.5 py-0.5 text-[9px] font-semibold text-[#5f5f6e]">
                    {t.seatingMode === "GA" ? "GA" : "Ghế"}
                  </span>
                  {isDraft && (
                    <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-semibold text-amber-800">
                      Nháp
                    </span>
                  )}
                </div>
                <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#5f5f6e]">
                  <span className="font-mono font-semibold text-[#b45309]">{money(t.price)}</span>
                  <span>·</span>
                  <span>{t.quota} chỗ</span>
                </div>
              </div>
              <button
                type="button"
                title="Đổi giá nhanh"
                onClick={(e) => {
                  e.stopPropagation();
                  const next = window.prompt(`Giá mới cho "${t.name}" (VND):`, String(t.price));
                  if (next != null && !Number.isNaN(Number(next)) && Number(next) >= 0) {
                    void onUpdate(t.id, { price: Number(next) });
                  }
                }}
                className="rounded px-1.5 py-1 text-[10px] font-medium text-[#5f5f6e] hover:bg-[#f1f1f5] hover:text-[#16161d]"
              >
                Sửa giá
              </button>
              <button
                type="button"
                title="Xóa hạng vé"
                disabled={busy}
                onClick={(e) => {
                  e.stopPropagation();
                  void onDelete(t.id);
                }}
                className="rounded p-1 text-[#5f5f6e] hover:bg-red-50 hover:text-[#dc2626]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
        {ticketTypes.length === 0 && (
          <p className="py-3 text-center text-xs text-[#5f5f6e]">
            Chọn một Preset ở trên hoặc bấm &quot;Thêm hạng&quot; để bắt đầu.
          </p>
        )}
      </div>
    </div>
  );
}
