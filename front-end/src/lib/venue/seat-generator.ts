import { rowLabel } from "@/lib/seats";
import type { GeneratedSeatPoint, VenueElement } from "./types";

export function gridLabel(prefix: string, rLabel: string, seatNumber: number): string {
  const num = seatNumber < 10 ? `0${seatNumber}` : String(seatNumber);
  return `${prefix.trim().toUpperCase()}-${rLabel}${num}`;
}

export function tableLabel(prefix: string, seatNumber: number): string {
  const num = seatNumber < 10 ? `0${seatNumber}` : String(seatNumber);
  return `${prefix.trim().toUpperCase()}-${num}`;
}

export function gaLabel(prefix: string, seatNumber: number): string {
  const num = seatNumber < 10 ? `00${seatNumber}` : seatNumber < 100 ? `0${seatNumber}` : String(seatNumber);
  return `${prefix.trim().toUpperCase()}-${num}`;
}

export function blockCapacity(el: VenueElement): number {
  switch (el.type) {
    case "grid":
    case "curved_grid":
      return (el.rows ?? 0) * (el.seatsPerRow ?? 0);
    case "table":
      return el.seats ?? 0;
    case "standing":
      return el.capacity ?? 0;
    default:
      return 0;
  }
}

export function totalLayoutSeats(elements: VenueElement[]): number {
  return elements.reduce((sum, el) => sum + blockCapacity(el), 0);
}

export const SEAT_SIZE = 12;
export const SEAT_GAP = 4;
export const AISLE_GAP = 12;

export function generateBlockSeats(el: VenueElement): GeneratedSeatPoint[] {
  const prefix = (el.codePrefix ?? "Z").trim().toUpperCase();
  const points: GeneratedSeatPoint[] = [];

  if (el.type === "grid") {
    const rows = Math.max(1, el.rows ?? 1);
    const cols = Math.max(1, el.seatsPerRow ?? 1);
    const aisles = new Set(el.aisleAfter ?? []);
    const step = SEAT_SIZE + SEAT_GAP;
    for (let r = 1; r <= rows; r++) {
      const rLabel = rowLabel(r);
      const staggerOffset = el.stagger && r % 2 === 0 ? step / 2 : 0;
      let cursorX = el.x + staggerOffset;
      for (let s = 1; s <= cols; s++) {
        points.push({
          blockId: el.id,
          rowIndex: r,
          rowLabel: rLabel,
          seatNumber: s,
          seatLabel: gridLabel(prefix, rLabel, s),
          x: cursorX,
          y: el.y + (r - 1) * step,
          size: SEAT_SIZE,
        });
        cursorX += step + (aisles.has(s) ? AISLE_GAP : 0);
      }
    }
    return points;
  }

  if (el.type === "curved_grid") {
    const rows = Math.max(1, el.rows ?? 1);
    const cols = Math.max(1, el.seatsPerRow ?? 1);
    const innerR = Math.max(40, el.innerRadius ?? 140);
    const arcDeg = Math.min(240, Math.max(25, el.arcAngle ?? 110));
    const arcRad = (arcDeg * Math.PI) / 180;
    const rowSpacing = Math.max(14, el.rowSpacing ?? 18);
    // Center of arc is at (el.x, el.y)
    for (let r = 1; r <= rows; r++) {
      const rLabel = rowLabel(r);
      const radius = innerR + (r - 1) * rowSpacing;
      for (let s = 1; s <= cols; s++) {
        const t = cols === 1 ? 0.5 : (s - 1) / (cols - 1);
        const angle = Math.PI / 2 - arcRad / 2 + arcRad * t;
        const cx = el.x + Math.cos(angle) * radius;
        const cy = el.y + Math.sin(angle) * radius;
        points.push({
          blockId: el.id,
          rowIndex: r,
          rowLabel: rLabel,
          seatNumber: s,
          seatLabel: gridLabel(prefix, rLabel, s),
          x: Math.round((cx - SEAT_SIZE / 2) * 100) / 100,
          y: Math.round((cy - SEAT_SIZE / 2) * 100) / 100,
          size: SEAT_SIZE,
        });
      }
    }
    return points;
  }

  if (el.type === "table") {
    const count = Math.max(2, el.seats ?? 8);
    const r = el.radius ?? 26;
    const ring = r + 13;
    for (let s = 1; s <= count; s++) {
      const angle = ((s - 1) / count) * Math.PI * 2 - Math.PI / 2;
      const cx = el.x + Math.cos(angle) * ring;
      const cy = el.y + Math.sin(angle) * ring;
      points.push({
        blockId: el.id,
        rowIndex: 1,
        rowLabel: prefix,
        seatNumber: s,
        seatLabel: tableLabel(prefix, s),
        x: Math.round((cx - 5) * 100) / 100,
        y: Math.round((cy - 5) * 100) / 100,
        size: 10,
      });
    }
    return points;
  }

  return points;
}

export function getElementBounds(el: VenueElement): { x: number; y: number; w: number; h: number } {
  if (el.type === "standing" && el.shape === "polygon" && el.points && el.points.length >= 3) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of el.points) {
      const px = el.x + p.x;
      const py = el.y + p.y;
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }
    return { x: minX, y: minY, w: Math.max(40, maxX - minX), h: Math.max(40, maxY - minY) };
  }
  if (el.type === "stage" || el.type === "decor" || el.type === "standing") {
    return { x: el.x, y: el.y, w: el.width ?? 200, h: el.height ?? 60 };
  }
  if (el.type === "grid") {
    const rows = Math.max(1, el.rows ?? 1);
    const cols = Math.max(1, el.seatsPerRow ?? 1);
    const aisles = (el.aisleAfter ?? []).filter((a) => a >= 1 && a < cols).length;
    const step = SEAT_SIZE + SEAT_GAP;
    return {
      x: el.x,
      y: el.y,
      w: cols * step - SEAT_GAP + aisles * AISLE_GAP + (el.stagger ? step / 2 : 0),
      h: rows * step - SEAT_GAP,
    };
  }
  if (el.type === "table") {
    const r = (el.radius ?? 26) + 20;
    return { x: el.x - r, y: el.y - r, w: r * 2, h: r * 2 };
  }
  if (el.type === "curved_grid") {
    const pts = generateBlockSeats(el);
    if (pts.length === 0) return { x: el.x - 60, y: el.y, w: 120, h: 80 };
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x + p.size > maxX) maxX = p.x + p.size;
      if (p.y + p.size > maxY) maxY = p.y + p.size;
    }
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }
  return { x: el.x, y: el.y, w: 80, h: 60 };
}
