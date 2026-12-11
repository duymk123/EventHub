"use client";
import type { VenueElement } from "@/lib/venue/types";

const TOOLS: { type: VenueElement["type"]; icon: string; label: string }[] = [
  { type: "stage", icon: "▭", label: "Sân khấu" },
  { type: "decor", icon: "⬭", label: "Sân / Decor" },
  { type: "grid", icon: "▦", label: "Lưới ghế" },
  { type: "curved_grid", icon: "◠", label: "Ghế cong" },
  { type: "table", icon: "◉", label: "Bàn tiệc" },
  { type: "standing", icon: "▒", label: "Khu đứng GA" },
];

export function BlockToolbar({ onAdd }: { onAdd: (type: VenueElement["type"]) => void }) {
  return (
    <div className="absolute top-3 left-3 z-20 flex flex-col gap-1 rounded-xl border border-[#e5e5ec] bg-white/95 p-2 shadow-lg backdrop-blur">
      <div className="border-b border-[#e5e5ec] px-2 pb-1.5 text-[10px] font-bold tracking-wider text-[#7c3aed] uppercase">
        + Thêm Block
      </div>
      {TOOLS.map((tool) => (
        <button
          key={tool.type}
          type="button"
          onClick={() => onAdd(tool.type)}
          className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#16161d] transition hover:bg-[#f1f1f5]"
        >
          <span className="grid h-6 w-6 place-items-center rounded-md bg-[#f1f1f5] text-sm text-[#7c3aed]">{tool.icon}</span>
          <span>{tool.label}</span>
        </button>
      ))}
    </div>
  );
}
