"use client";
import { useMemo } from "react";
import { generateBlockSeats, getElementBounds } from "@/lib/venue/seat-generator";
import { money } from "@/lib/utils";
import type { SeatBlockProps } from "./grid-block";

export function CurvedGridBlock({
  element,
  ticketType,
  seatMap,
  selectedSeatIds,
  mode,
  overviewMode,
  highlighted,
  onSeatClick,
  onSeatHover,
  onFocusBlock,
}: SeatBlockProps) {
  const seats = useMemo(() => generateBlockSeats(element), [element]);
  const bounds = useMemo(() => getElementBounds(element), [element]);
  const color = ticketType?.color ?? "#a855f7";
  const price = ticketType?.price ?? 0;

  if (overviewMode && mode === "customer") {
    const total = seats.length;
    const taken = seatMap
      ? seats.filter((s) => {
          const st = seatMap[s.seatLabel]?.status;
          return st && st !== "AVAILABLE";
        }).length
      : 0;
    const available = Math.max(0, total - taken);
    return (
      <g
        style={{ cursor: "pointer" }}
        onClick={(e) => {
          e.stopPropagation();
          onFocusBlock?.(element.id);
        }}
      >
        <rect
          x={bounds.x - 6}
          y={bounds.y - 6}
          width={bounds.w + 12}
          height={bounds.h + 12}
          rx={14}
          fill={color}
          fillOpacity={highlighted ? 0.34 : 0.22}
          stroke={color}
          strokeWidth={highlighted ? 2.5 : 1.5}
        />
        <text x={bounds.x + bounds.w / 2} y={bounds.y + bounds.h / 2 - 6} textAnchor="middle" fill="#f8fafc" fontSize={13} fontWeight={700}>
          {element.label || ticketType?.name || element.codePrefix}
        </text>
        <text x={bounds.x + bounds.w / 2} y={bounds.y + bounds.h / 2 + 12} textAnchor="middle" fill="#e2e8f0" fontSize={11}>
          {money(price)} · Còn {available}/{total} ghế
        </text>
      </g>
    );
  }

  return (
    <g>
      <rect
        x={bounds.x - 6}
        y={bounds.y - 6}
        width={bounds.w + 12}
        height={bounds.h + 12}
        rx={12}
        fill={highlighted ? color : "transparent"}
        fillOpacity={highlighted ? 0.09 : 0}
        stroke={highlighted ? color : "transparent"}
        strokeOpacity={0.5}
      />
      {element.label && (
        <text x={bounds.x + bounds.w / 2} y={bounds.y - 10} textAnchor="middle" fill="#94a3b8" fontSize={10} fontWeight={600}>
          {element.label}
        </text>
      )}
      {seats.map((pt) => {
        const info = seatMap?.[pt.seatLabel];
        const status = info?.status ?? "AVAILABLE";
        const realSeatId = info?.seatId ?? `${element.ticketTypeId ?? "draft"}:${pt.seatLabel}`;
        const isTaken = mode === "customer" && status !== "AVAILABLE";
        const isSelected = mode === "customer" && selectedSeatIds.has(realSeatId);

        return (
          <rect
            key={pt.seatLabel}
            x={pt.x}
            y={pt.y}
            width={pt.size}
            height={pt.size}
            rx={3}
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
