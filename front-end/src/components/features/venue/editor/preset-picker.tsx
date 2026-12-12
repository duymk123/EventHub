"use client";
import { Lock } from "lucide-react";
import { VENUE_PRESETS } from "@/lib/venue/presets";
import type { VenuePresetType } from "@/lib/venue/types";

const PRESET_ORDER: VenuePresetType[] = [
  "CONCERT_STAGE",
  "THEATER_HALL",
  "BANQUET_HALL",
  "STADIUM",
  "AMPHITHEATER",
  "BLANK",
];

export function PresetPicker({
  activePreset,
  disabled,
  onSelectPreset,
}: {
  activePreset: VenuePresetType;
  disabled: boolean;
  onSelectPreset: (preset: VenuePresetType) => void;
}) {
  return (
    <div className="rounded-xl border border-[#e5e5ec] bg-[#f7f7fa] p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] font-semibold tracking-wider text-[#5f5f6e] uppercase">
          Mẫu bố cục sự kiện (Preset)
        </span>
        {disabled && (
          <span
            className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800"
            title="Sự kiện đã có vé bán/giữ chỗ nên không thể đổi toàn bộ preset"
          >
            <Lock className="h-3 w-3" /> Đã khóa
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {PRESET_ORDER.map((key) => {
          const p = VENUE_PRESETS[key];
          const isActive = activePreset === key;
          return (
            <button
              key={key}
              type="button"
              disabled={disabled}
              onClick={() => onSelectPreset(key)}
              className={`rounded-lg border p-2 text-left transition ${
                isActive
                  ? "border-[#7c3aed] bg-[#7c3aed]/10 text-[#16161d] ring-1 ring-[#7c3aed]"
                  : "border-[#e5e5ec] bg-white text-[#16161d] hover:border-[#7c3aed]/50 hover:bg-[#f1f1f5]"
              } disabled:cursor-not-allowed disabled:opacity-45`}
            >
              <div className="text-xs font-semibold leading-tight">{p.label}</div>
              <div className="mt-0.5 line-clamp-2 text-[10px] text-[#5f5f6e]">{p.description}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
