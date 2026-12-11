"use client";
import type { VenueElement } from "@/lib/venue/types";
import type { TicketType } from "@/types";
import { money } from "@/lib/utils";

export interface StandingBlockProps {
  element: VenueElement;
  ticketType?: TicketType;
  sharedAvailable?: number;
  sharedQuota?: number;
  selectedQty?: number;
  mode: "editor" | "customer";
  highlighted?: boolean;
  onClickStanding?: (ticketTypeId: string, clientX: number, clientY: number) => void;
  onHoverStanding?: (ticketTypeId: string | null) => void;
}

/**
 * Khu đứng GA (Shared Pool): KHÔNG vẽ hàng trăm chấm tròn.
 * Vẽ khối diện tích + thanh tiến độ sức chứa chung của hạng vé GA và đồng bộ highlight giữa các block cùng hạng.
 */
export function StandingBlock({
  element,
  ticketType,
  sharedAvailable,
  sharedQuota,
  selectedQty = 0,
  mode,
  highlighted,
  onClickStanding,
  onHoverStanding,
}: StandingBlockProps) {
  const w = element.width ?? 260;
  const h = element.height ?? 140;
  const color = ticketType?.color ?? "#10b981";
  const cap = sharedQuota ?? ticketType?.quota ?? element.capacity ?? 0;
  const avail = sharedAvailable ?? ticketType?.available ?? cap;
  const soldRatio = cap > 0 ? Math.min(1, Math.max(0, (cap - avail) / cap)) : 0;
  const soldOut = mode === "customer" && avail <= 0;

  return (
    <g
      style={{ cursor: mode === "customer" ? (soldOut ? "not-allowed" : "pointer") : "move" }}
      onClick={(e) => {
        if (mode !== "customer" || soldOut || !element.ticketTypeId) return;
        e.stopPropagation();
        onClickStanding?.(element.ticketTypeId, e.clientX, e.clientY);
      }}
      onMouseEnter={() => mode === "customer" && element.ticketTypeId && onHoverStanding?.(element.ticketTypeId)}
      onMouseLeave={() => mode === "customer" && onHoverStanding?.(null)}
    >
      <rect
        x={element.x}
        y={element.y}
        width={w}
        height={h}
        rx={10}
        fill={color}
        fillOpacity={highlighted ? 0.3 : selectedQty > 0 ? 0.26 : 0.14}
        stroke={selectedQty > 0 ? "#ffffff" : color}
        strokeWidth={highlighted || selectedQty > 0 ? 2.2 : 1.4}
        strokeDasharray={selectedQty > 0 ? "none" : "6 4"}
      />
      <text
        x={element.x + w / 2}
        y={element.y + h / 2 - 14}
        textAnchor="middle"
        fill="#f8fafc"
        fontSize={12.5}
        fontWeight={700}
      >
        {element.label || ticketType?.name || "GA Standing"}
      </text>
      <text
        x={element.x + w / 2}
        y={element.y + h / 2 + 4}
        textAnchor="middle"
        fill="#cbd5e1"
        fontSize={10.5}
      >
        {mode === "editor"
          ? `Khu đứng · ${element.capacity ?? 0} chỗ`
          : `${money(ticketType?.price ?? 0)} · Còn ${avail}/${cap}`}
      </text>
      {/* Thanh tỷ lệ sức chứa */}
      <rect x={element.x + 18} y={element.y + h - 22} width={Math.max(20, w - 36)} height={6} rx={3} fill="rgba(15,23,42,0.7)" />
      <rect
        x={element.x + 18}
        y={element.y + h - 22}
        width={Math.max(0, (w - 36) * (1 - soldRatio))}
        height={6}
        rx={3}
        fill={soldOut ? "#64748b" : color}
      />
      {selectedQty > 0 && mode === "customer" && (
        <g>
          <rect x={element.x + w - 58} y={element.y + 8} width={50} height={20} rx={10} fill="#ffffff" />
          <text x={element.x + w - 33} y={element.y + 22} textAnchor="middle" fill="#0f172a" fontSize={10} fontWeight={800}>
            ×{selectedQty} vé
          </text>
        </g>
      )}
    </g>
  );
}
