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
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
          Khuôn mẫu địa điểm (Preset)
        </span>
        {disabled && (
          <span className="inline-flex items-center gap-1 text-[10px] text-amber-400" title="Đã có khu vực bán vé nên không thể đổi preset">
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
                  ? "border-indigo-500 bg-indigo-500/15 text-white"
                  : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:bg-slate-800/70"
              } disabled:cursor-not-allowed disabled:opacity-45`}
            >
              <div className="text-xs font-semibold leading-tight">{p.label}</div>
              <div className="mt-0.5 line-clamp-2 text-[10px] text-slate-400">{p.description}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
