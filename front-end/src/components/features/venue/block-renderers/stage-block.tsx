"use client";
import type { VenueElement } from "@/lib/venue/types";

export function StageBlock({ element }: { element: VenueElement }) {
  const w = element.width ?? 360;
  const h = element.height ?? 50;
  const label = element.label || "SÂN KHẤU";

  if (element.shape === "curved") {
    const x0 = element.x;
    const x1 = element.x + w;
    const cx = element.x + w / 2;
    const y0 = element.y;
    const y1 = element.y + h;
    const d = `M ${x0} ${y0} Q ${cx} ${y0 + 18} ${x1} ${y0} L ${x1} ${y1} Q ${cx} ${y1 + 22} ${x0} ${y1} Z`;
    return (
      <g>
        <path d={d} fill="url(#venueStageGrad)" stroke="#6366f1" strokeOpacity={0.75} strokeWidth={1.5} />
        <ellipse cx={cx} cy={y1 + 8} rx={w * 0.6} ry={22} fill="url(#venueSpotGrad)" pointerEvents="none" />
        <text x={cx} y={y0 + h / 2 + 10} textAnchor="middle" fill="#c7d2fe" fontSize={11} fontWeight={700} letterSpacing={2.5}>
          {label}
        </text>
      </g>
    );
  }

  return (
    <g>
      <rect
        x={element.x}
        y={element.y}
        width={w}
        height={h}
        rx={8}
        fill="url(#venueStageGrad)"
        stroke="#6366f1"
        strokeOpacity={0.75}
        strokeWidth={1.5}
      />
      <ellipse cx={element.x + w / 2} cy={element.y + h} rx={w * 0.62} ry={24} fill="url(#venueSpotGrad)" pointerEvents="none" />
      <text
        x={element.x + w / 2}
        y={element.y + h / 2 + 4}
        textAnchor="middle"
        fill="#c7d2fe"
        fontSize={11}
        fontWeight={700}
        letterSpacing={2.5}
      >
        {label}
      </text>
    </g>
  );
}
