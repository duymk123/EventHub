"use client";
import { useMemo } from "react";
import { generateBlockSeats, getElementBounds } from "@/lib/venue/seat-generator";
import type { VenueElement } from "@/lib/venue/types";
import type { TicketType } from "@/types";
import type { VenueSeatInfoDto } from "@/types/api";
import { money } from "@/lib/utils";

export interface SeatBlockProps {
  element: VenueElement;
  ticketType?: TicketType;
  seatMap?: Record<string, VenueSeatInfoDto>;
  selectedSeatIds: Set<string>;
  mode: "editor" | "customer";
  overviewMode?: boolean;
  highlighted?: boolean;
  onSeatClick?: (seat: { seatId: string; seatLabel: string; ticketTypeId: string; price: number }) => void;
  onSeatHover?: (info: { label: string; status: string; price: number; clientX: number; clientY: number } | null) => void;
  onFocusBlock?: (blockId: string) => void;
}

export function GridBlock({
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
  const color = ticketType?.color ?? "#6366f1";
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
          rx={10}
          fill={color}
          fillOpacity={highlighted ? 0.34 : 0.22}
          stroke={color}
          strokeWidth={highlighted ? 2.5 : 1.5}
        />
        <text x={bounds.x + bounds.w / 2} y={bounds.y + bounds.h / 2 - 8} textAnchor="middle" fill="#f8fafc" fontSize={13} fontWeight={700}>
          {element.label || ticketType?.name || element.codePrefix}
        </text>
        <text x={bounds.x + bounds.w / 2} y={bounds.y + bounds.h / 2 + 10} textAnchor="middle" fill="#e2e8f0" fontSize={11}>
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
        rx={8}
        fill={highlighted ? color : "transparent"}
        fillOpacity={highlighted ? 0.1 : 0}
        stroke={highlighted ? color : "transparent"}
        strokeOpacity={0.55}
        strokeWidth={1.5}
      />
      {element.label && (
        <text
          x={bounds.x + bounds.w / 2}
          y={bounds.y - 10}
          textAnchor="middle"
          fill="#94a3b8"
          fontSize={10}
          fontWeight={600}
        >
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
            rx={2.5}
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
            onMouseMove={(e) => {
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
