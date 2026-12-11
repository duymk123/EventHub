"use client";
import { useMemo } from "react";
import { generateBlockSeats } from "@/lib/venue/seat-generator";
import type { SeatBlockProps } from "./grid-block";

export function TableBlock({
  element,
  ticketType,
  seatMap,
  selectedSeatIds,
  mode,
  highlighted,
  onSeatClick,
  onSeatHover,
}: SeatBlockProps) {
  const seats = useMemo(() => generateBlockSeats(element), [element]);
  const color = ticketType?.color ?? "#f59e0b";
  const price = ticketType?.price ?? 0;
  const r = element.radius ?? 26;

  return (
    <g>
      {element.shape === "rect" ? (
        <rect
          x={element.x - r}
          y={element.y - r * 0.72}
          width={r * 2}
          height={r * 1.44}
          rx={6}
          fill="#1e293b"
          stroke={highlighted ? color : "#475569"}
          strokeWidth={highlighted ? 2 : 1.5}
        />
      ) : (
        <circle
          cx={element.x}
          cy={element.y}
          r={r}
          fill="#1e293b"
          stroke={highlighted ? color : "#475569"}
          strokeWidth={highlighted ? 2 : 1.5}
        />
      )}
      <text x={element.x} y={element.y + 3} textAnchor="middle" fill="#cbd5e1" fontSize={9.5} fontWeight={700}>
        {element.label || element.codePrefix || "T"}
      </text>
      {seats.map((pt) => {
        const info = seatMap?.[pt.seatLabel];
        const status = info?.status ?? "AVAILABLE";
        const realSeatId = info?.seatId ?? `${element.ticketTypeId ?? "draft"}:${pt.seatLabel}`;
        const isTaken = mode === "customer" && status !== "AVAILABLE";
        const isSelected = mode === "customer" && selectedSeatIds.has(realSeatId);

        return (
          <circle
            key={pt.seatLabel}
            cx={pt.x + pt.size / 2}
            cy={pt.y + pt.size / 2}
            r={pt.size / 2}
            fill={isTaken ? "#334155" : color}
            opacity={isTaken ? 0.4 : 1}
            stroke={isSelected ? "#ffffff" : "none"}
            strokeWidth={isSelected ? 2 : 0}
            style={{ cursor: mode === "customer" ? (isTaken ? "not-allowed" : "pointer") : "move" }}
            onClick={(e) => {
              if (mode !== "customer" || isTaken || !element.ticketTypeId) return;
              e.stopPropagation();
              onSeatClick?.({ seatId: realSeatId, seatLabel: pt.seatLabel, ticketTypeId: element.ticketTypeId, price });
            }}
            onMouseEnter={(e) => {
              if (mode !== "customer") return;
              onSeatHover?.({
                label: pt.seatLabel,
                status: isTaken ? "Đã bán / đang giữ" : isSelected ? "Đang chọn" : "Còn trống",
                price,
                clientX: e.clientX,
                clientY: e.clientY,
              });
            }}
            onMouseLeave={() => mode === "customer" && onSeatHover?.(null)}
          />
        );
      })}
    </g>
  );
}
