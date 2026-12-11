"use client";
import type { VenueElement } from "@/lib/venue/types";

export function DecorBlock({ element }: { element: VenueElement }) {
  const w = element.width ?? 200;
  const h = element.height ?? 100;
  const kind = element.decorKind ?? "label";
  const label = element.label ?? (kind === "field" ? "SÂN THI ĐẤU" : kind.toUpperCase());

  if (kind === "field") {
    const cx = element.x + w / 2;
    const cy = element.y + h / 2;
    const circleR = Math.min(w, h) * 0.16;
    return (
      <g>
        <rect
          x={element.x}
          y={element.y}
          width={w}
          height={h}
          rx={10}
          fill="url(#venueFieldGrad)"
          stroke="#10b981"
          strokeOpacity={0.45}
          strokeWidth={1.5}
        />
        <line x1={cx} y1={element.y + 8} x2={cx} y2={element.y + h - 8} stroke="#10b981" strokeOpacity={0.35} strokeDasharray="4 4" />
        <circle cx={cx} cy={cy} r={circleR} fill="none" stroke="#10b981" strokeOpacity={0.35} />
        <text x={cx} y={cy + 4} textAnchor="middle" fill="#6ee7b7" fontSize={12} fontWeight={700} letterSpacing={3} opacity={0.75}>
          {label}
        </text>
      </g>
    );
  }

  const palette: Record<string, { fill: string; stroke: string; text: string }> = {
    aisle: { fill: "rgba(99,102,241,0.14)", stroke: "#6366f1", text: "#a5b4fc" },
    foh: { fill: "rgba(148,163,184,0.14)", stroke: "#64748b", text: "#cbd5e1" },
    bar: { fill: "rgba(245,158,11,0.14)", stroke: "#f59e0b", text: "#fcd34d" },
    label: { fill: "rgba(30,41,59,0.5)", stroke: "#475569", text: "#cbd5e1" },
  };
  const style = palette[kind] ?? palette.label;

  return (
    <g>
      <rect
        x={element.x}
        y={element.y}
        width={w}
        height={h}
        rx={6}
        fill={style.fill}
        stroke={style.stroke}
        strokeOpacity={0.45}
        strokeDasharray="4 3"
      />
      <text
        x={element.x + w / 2}
        y={element.y + h / 2 + 4}
        textAnchor="middle"
        fill={style.text}
        fontSize={10}
        fontWeight={600}
        letterSpacing={1.5}
      >
        {label}
      </text>
    </g>
  );
}
