"use client";
import { useMemo, useRef, useState } from "react";
import { Lock, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { getElementBounds, totalLayoutSeats } from "@/lib/venue/seat-generator";
import type { VenueElement } from "@/lib/venue/types";
import type { TicketType } from "@/types";
import type { VenueSeatsDto } from "@/types/api";
import { money } from "@/lib/utils";
import { StageBlock } from "./block-renderers/stage-block";
import { DecorBlock } from "./block-renderers/decor-block";
import { GridBlock } from "./block-renderers/grid-block";
import { CurvedGridBlock } from "./block-renderers/curved-grid-block";
import { TableBlock } from "./block-renderers/table-block";
import { StandingBlock } from "./block-renderers/standing-block";

const OVERVIEW_SEAT_THRESHOLD = 600;
const SNAP_GRID = 10;

export interface VenueCanvasProps {
  canvasWidth: number;
  canvasHeight: number;
  elements: VenueElement[];
  ticketTypes: TicketType[];
  venueSeats?: VenueSeatsDto;
  mode: "editor" | "customer";
  // Editor props
  selectedElementId?: string | null;
  lockedBlockIds?: Set<string>;
  highlightedTicketTypeId?: string | null;
  onSelectElement?: (id: string | null) => void;
  onMoveElement?: (id: string, x: number, y: number) => void;
  // Customer props
  selectedSeatIds?: Set<string>;
  gaQuantities?: Record<string, number>;
  onSeatClick?: (seat: { seatId: string; seatLabel: string; ticketTypeId: string; price: number }) => void;
  onStandingClick?: (ticketTypeId: string, clientX: number, clientY: number) => void;
}

export function VenueCanvas({
  canvasWidth,
  canvasHeight,
  elements,
  ticketTypes,
  venueSeats,
  mode,
  selectedElementId,
  lockedBlockIds,
  highlightedTicketTypeId,
  onSelectElement,
  onMoveElement,
  selectedSeatIds = new Set(),
  gaQuantities = {},
  onSeatClick,
  onStandingClick,
}: VenueCanvasProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [hoveredGaTypeId, setHoveredGaTypeId] = useState<string | null>(null);
  const [tooltip, setTooltip] = useState<{ label: string; status: string; price: number; clientX: number; clientY: number } | null>(null);

  const dragRef = useRef<
    | { kind: "element"; id: string; startX: number; startY: number; origX: number; origY: number }
    | { kind: "pan"; startClientX: number; startClientY: number; origPanX: number; origPanY: number }
    | null
  >(null);

  const typeMap = useMemo(() => new Map(ticketTypes.map((t) => [t.id, t])), [ticketTypes]);
  const totalSeats = useMemo(() => totalLayoutSeats(elements), [elements]);
  const useOverview = mode === "customer" && totalSeats > OVERVIEW_SEAT_THRESHOLD && !focusedBlockId;

  const activeViewBox = useMemo(() => {
    if (focusedBlockId) {
      const target = elements.find((e) => e.id === focusedBlockId);
      if (target) {
        const b = getElementBounds(target);
        const pad = 48;
        return `${b.x - pad} ${b.y - pad} ${Math.max(240, b.w + pad * 2)} ${Math.max(180, b.h + pad * 2)}`;
      }
    }
    const vbW = canvasWidth / zoom;
    const vbH = canvasHeight / zoom;
    const vbX = (canvasWidth - vbW) / 2 - pan.x;
    const vbY = (canvasHeight - vbH) / 2 - pan.y;
    return `${vbX} ${vbY} ${vbW} ${vbH}`;
  }, [canvasWidth, canvasHeight, zoom, pan, focusedBlockId, elements]);

  function clientToSvg(clientX: number, clientY: number) {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const mapped = pt.matrixTransform(ctm.inverse());
    return { x: mapped.x, y: mapped.y };
  }

  function handlePointerDownBg(e: React.PointerEvent<SVGSVGElement>) {
    if (e.button !== 0) return;
    if (mode === "editor") onSelectElement?.(null);
    dragRef.current = {
      kind: "pan",
      startClientX: e.clientX,
      startClientY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    };
  }

  function handlePointerDownElement(e: React.PointerEvent<SVGGElement>, el: VenueElement) {
    if (mode !== "editor" || e.button !== 0) return;
    e.stopPropagation();
    onSelectElement?.(el.id);
    const pt = clientToSvg(e.clientX, e.clientY);
    dragRef.current = {
      kind: "element",
      id: el.id,
      startX: pt.x,
      startY: pt.y,
      origX: el.x,
      origY: el.y,
    };
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    const d = dragRef.current;
    if (!d) return;
    if (d.kind === "element" && mode === "editor") {
      const pt = clientToSvg(e.clientX, e.clientY);
      const nextX = Math.round((d.origX + (pt.x - d.startX)) / SNAP_GRID) * SNAP_GRID;
      const nextY = Math.round((d.origY + (pt.y - d.startY)) / SNAP_GRID) * SNAP_GRID;
      onMoveElement?.(d.id, nextX, nextY);
    } else if (d.kind === "pan") {
      const dx = (e.clientX - d.startClientX) / zoom;
      const dy = (e.clientY - d.startClientY) / zoom;
      setPan({ x: d.origPanX + dx, y: d.origPanY + dy });
    }
  }

  function handlePointerUp() {
    dragRef.current = null;
  }

  function resetCamera() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setFocusedBlockId(null);
  }

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-950 select-none">
      {/* Zoom / Pan / Overview HUD */}
      <div className="absolute right-3 bottom-3 z-20 flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 p-1 backdrop-blur">
        {focusedBlockId && (
          <button
            type="button"
            onClick={() => setFocusedBlockId(null)}
            className="flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Toàn cảnh
          </button>
        )}
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}
          className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
          title="Phóng to"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}
          className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
          title="Thu nhỏ"
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={resetCamera}
          className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
          title="Đặt lại góc nhìn"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      {useOverview && (
        <div className="pointer-events-none absolute top-3 left-1/2 z-10 -translate-x-1/2 rounded-full border border-indigo-500/40 bg-slate-900/90 px-3 py-1 text-xs text-indigo-200">
          Chế độ Toàn cảnh ({totalSeats.toLocaleString("vi-VN")} chỗ) — bấm vào một khu để phóng to chọn ghế
        </div>
      )}

      <svg
        ref={svgRef}
        viewBox={activeViewBox}
        preserveAspectRatio="xMidYMid meet"
        className="h-full w-full touch-none"
        onPointerDown={handlePointerDownBg}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onWheel={(e) => {
          if (focusedBlockId) return;
          e.preventDefault();
          const delta = e.deltaY < 0 ? 0.12 : -0.12;
          setZoom((z) => Math.min(3, Math.max(0.5, +(z + delta).toFixed(2))));
        }}
      >
        <defs>
          <linearGradient id="venueStageGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6366f1" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#6366f1" stopOpacity="0.12" />
          </linearGradient>
          <linearGradient id="venueFieldGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.06" />
          </linearGradient>
          <radialGradient id="venueSpotGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#6366f1" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
          </radialGradient>
          <pattern id="venueGridPattern" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(255,255,255,0.035)" strokeWidth="1" />
          </pattern>
        </defs>

        {/* Background subtle grid */}
        <rect x={-1000} y={-1000} width={canvasWidth + 2000} height={canvasHeight + 2000} fill="url(#venueGridPattern)" />

        {elements.map((el) => {
          const tt = el.ticketTypeId ? typeMap.get(el.ticketTypeId) : undefined;
          const isSelectedEl = mode === "editor" && selectedElementId === el.id;
          const isLocked = mode === "editor" && !!lockedBlockIds?.has(el.id);
          const isHighlighted =
            (!!highlightedTicketTypeId && el.ticketTypeId === highlightedTicketTypeId) ||
            (!!hoveredGaTypeId && el.type === "standing" && el.ticketTypeId === hoveredGaTypeId);
          const bounds = getElementBounds(el);
          const cx = bounds.x + bounds.w / 2;
          const cy = bounds.y + bounds.h / 2;
          const transform = el.rotation ? `rotate(${el.rotation} ${cx} ${cy})` : undefined;

          const typeSeatState = el.ticketTypeId ? venueSeats?.byTicketType[el.ticketTypeId] : undefined;
          const blockSeats = typeSeatState?.blocks?.[el.id];

          return (
            <g
              key={el.id}
              transform={transform}
              onPointerDown={(e) => handlePointerDownElement(e, el)}
            >
              {el.type === "stage" && <StageBlock element={el} />}
              {el.type === "decor" && <DecorBlock element={el} />}
              {el.type === "grid" && (
                <GridBlock
                  element={el}
                  ticketType={tt}
                  seatMap={blockSeats}
                  selectedSeatIds={selectedSeatIds}
                  mode={mode}
                  overviewMode={useOverview}
                  highlighted={isHighlighted}
                  onSeatClick={onSeatClick}
                  onSeatHover={setTooltip}
                  onFocusBlock={setFocusedBlockId}
                />
              )}
              {el.type === "curved_grid" && (
                <CurvedGridBlock
                  element={el}
                  ticketType={tt}
                  seatMap={blockSeats}
                  selectedSeatIds={selectedSeatIds}
                  mode={mode}
                  overviewMode={useOverview}
                  highlighted={isHighlighted}
                  onSeatClick={onSeatClick}
                  onSeatHover={setTooltip}
                  onFocusBlock={setFocusedBlockId}
                />
              )}
              {el.type === "table" && (
                <TableBlock
                  element={el}
                  ticketType={tt}
                  seatMap={blockSeats}
                  selectedSeatIds={selectedSeatIds}
                  mode={mode}
                  highlighted={isHighlighted}
                  onSeatClick={onSeatClick}
                  onSeatHover={setTooltip}
                />
              )}
              {el.type === "standing" && (
                <StandingBlock
                  element={el}
                  ticketType={tt}
                  sharedAvailable={typeSeatState?.availableCount}
                  sharedQuota={typeSeatState?.totalQuota}
                  selectedQty={el.ticketTypeId ? gaQuantities[el.ticketTypeId] ?? 0 : 0}
                  mode={mode}
                  highlighted={isHighlighted}
                  onClickStanding={onStandingClick}
                  onHoverStanding={setHoveredGaTypeId}
                />
              )}

              {/* Editor selection outline + lock indicator */}
              {isSelectedEl && (
                <rect
                  x={bounds.x - 6}
                  y={bounds.y - 6}
                  width={bounds.w + 12}
                  height={bounds.h + 12}
                  rx={8}
                  fill="none"
                  stroke="#ec4899"
                  strokeWidth={2}
                  strokeDasharray="5 3"
                  pointerEvents="none"
                />
              )}
              {isLocked && (
                <g transform={`translate(${bounds.x + bounds.w - 14}, ${bounds.y - 14})`} pointerEvents="none">
                  <circle cx={8} cy={8} r={10} fill="#f59e0b" />
                  <Lock x={3} y={3} width={10} height={10} color="#0f172a" />
                </g>
              )}
            </g>
          );
        })}
      </svg>

      {/* Seat Hover Tooltip */}
      {tooltip && mode === "customer" && (
        <div
          className="pointer-events-none fixed z-50 rounded-md border border-slate-700 bg-slate-900/95 px-2.5 py-1.5 text-xs text-slate-100 shadow-lg"
          style={{ left: tooltip.clientX + 12, top: tooltip.clientY + 12 }}
        >
          <span className="font-mono font-bold text-indigo-300">{tooltip.label}</span>
          <span className="mx-1.5 text-slate-500">·</span>
          <span>{tooltip.status}</span>
          <span className="mx-1.5 text-slate-500">·</span>
          <span className="font-semibold text-amber-300">{money(tooltip.price)}</span>
        </div>
      )}
    </div>
  );
}
