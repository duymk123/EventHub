"use client";
import { getElementBounds } from "@/lib/venue/seat-generator";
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
 * Khu đứng GA (Shared Pool): hỗ trợ Chữ nhật, Hình tròn/Oval, Tam giác, và Đa giác tự do (kéo đỉnh bằng chuột).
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
  const bounds = getElementBounds(element);
  const cx = bounds.x + bounds.w / 2;
  const cy = bounds.y + bounds.h / 2;

  const color = ticketType?.color ?? "#10b981";
  const cap = sharedQuota ?? ticketType?.quota ?? element.capacity ?? 0;
  const avail = sharedAvailable ?? ticketType?.available ?? cap;
  const soldRatio = cap > 0 ? Math.min(1, Math.max(0, (cap - avail) / cap)) : 0;
  const soldOut = mode === "customer" && avail <= 0;

  const fillOpacity = highlighted ? 0.3 : selectedQty > 0 ? 0.26 : 0.16;
  const stroke = selectedQty > 0 ? "#ffffff" : color;
  const strokeWidth = highlighted || selectedQty > 0 ? 2.2 : 1.5;
  const strokeDasharray = selectedQty > 0 ? "none" : "6 4";

  const shape = element.shape ?? "rect";
  let shapeNode: React.ReactNode;
  if (shape === "polygon" && element.points && element.points.length >= 3) {
    const pts = element.points.map((p) => `${element.x + p.x},${element.y + p.y}`).join(" ");
    shapeNode = (
      <polygon
        points={pts}
        fill={color}
        fillOpacity={fillOpacity}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={strokeDasharray}
        strokeLinejoin="round"
      />
    );
  } else if (shape === "circle") {
    shapeNode = (
      <ellipse
        cx={element.x + w / 2}
        cy={element.y + h / 2}
        rx={w / 2}
        ry={h / 2}
        fill={color}
        fillOpacity={fillOpacity}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={strokeDasharray}
      />
    );
  } else if (shape === "triangle") {
    const pts = `${element.x + w / 2},${element.y} ${element.x + w},${element.y + h} ${element.x},${element.y + h}`;
    shapeNode = (
      <polygon
        points={pts}
        fill={color}
        fillOpacity={fillOpacity}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={strokeDasharray}
        strokeLinejoin="round"
      />
    );
  } else {
    shapeNode = (
      <rect
        x={element.x}
        y={element.y}
        width={w}
        height={h}
        rx={10}
        fill={color}
        fillOpacity={fillOpacity}
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={strokeDasharray}
      />
    );
  }

  const barW = Math.max(40, Math.min(180, bounds.w - 36));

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
      {shapeNode}
      <text x={cx} y={cy - 10} textAnchor="middle" fill="#f8fafc" fontSize={12.5} fontWeight={700} pointerEvents="none">
        {element.label || ticketType?.name || "GA Standing"}
      </text>
      <text x={cx} y={cy + 8} textAnchor="middle" fill="#cbd5e1" fontSize={10.5} pointerEvents="none">
        {mode === "editor"
          ? `Khu đứng · ${element.capacity ?? 0} chỗ`
          : `${money(ticketType?.price ?? 0)} · Còn ${avail}/${cap}`}
      </text>
      <rect x={cx - barW / 2} y={cy + 18} width={barW} height={6} rx={3} fill="rgba(15,23,42,0.7)" pointerEvents="none" />
      <rect
        x={cx - barW / 2}
        y={cy + 18}
        width={Math.max(0, barW * (1 - soldRatio))}
        height={6}
        rx={3}
        fill={soldOut ? "#64748b" : color}
        pointerEvents="none"
      />
      {selectedQty > 0 && mode === "customer" && (
        <g pointerEvents="none">
          <rect x={cx - 26} y={bounds.y + 8} width={52} height={20} rx={10} fill="#ffffff" />
          <text x={cx} y={bounds.y + 22} textAnchor="middle" fill="#0f172a" fontSize={10} fontWeight={800}>
            ×{selectedQty} vé
          </text>
        </g>
      )}
    </g>
  );
}
