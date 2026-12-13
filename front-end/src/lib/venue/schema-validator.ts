import type { TicketType } from "@/types";
import { isTier, tierFromName } from "@/lib/tiers";
import {
  isSellableElement,
  type ExportedVenuePackage,
  type SuggestedTicketType,
  type VenueElement,
  type VenuePresetType,
} from "./types";

const VALID_PRESETS: VenuePresetType[] = [
  "CONCERT_STAGE",
  "THEATER_HALL",
  "BANQUET_HALL",
  "STADIUM",
  "AMPHITHEATER",
  "BLANK",
];

const VALID_TYPES = ["stage", "decor", "grid", "curved_grid", "table", "standing"] as const;

export function buildExportPayload(
  presetType: VenuePresetType,
  canvasWidth: number,
  canvasHeight: number,
  elements: VenueElement[],
  ticketTypes: TicketType[],
): ExportedVenuePackage {
  const idToKey = new Map<string, string>();
  const exportedTypes: SuggestedTicketType[] = ticketTypes.map((t, idx) => {
    const key = `tt_${idx + 1}`;
    idToKey.set(t.id, key);
    return {
      key,
      name: t.name,
      tier: t.tier,
      price: t.price,
      color: t.color,
      seatingMode: t.seatingMode,
      sortOrder: t.sortOrder,
    };
  });

  const exportedElements = elements.map((el) => {
    const { ticketTypeId, ...rest } = el;
    if (isSellableElement(el) && ticketTypeId) {
      return { ...rest, ticketTypeKey: idToKey.get(ticketTypeId) };
    }
    return rest;
  });

  return {
    schemaVersion: 1,
    presetType,
    canvasWidth,
    canvasHeight,
    ticketTypes: exportedTypes,
    elements: exportedElements,
  };
}

export interface ValidationResult {
  valid: boolean;
  data?: ExportedVenuePackage;
  errors: string[];
}

export function validateImportPayload(raw: string): ValidationResult {
  const errors: string[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    return { valid: false, errors: [`Lỗi cú pháp JSON: ${(err as Error).message}`] };
  }
  if (!parsed || typeof parsed !== "object") {
    return { valid: false, errors: ["Root phải là một JSON object."] };
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.schemaVersion !== 1) {
    errors.push('Trường "schemaVersion" phải bằng 1.');
  }
  const presetType = (typeof obj.presetType === "string" && VALID_PRESETS.includes(obj.presetType as VenuePresetType))
    ? (obj.presetType as VenuePresetType)
    : "BLANK";
  const canvasWidth = typeof obj.canvasWidth === "number" ? Math.min(4000, Math.max(400, Math.round(obj.canvasWidth))) : 1000;
  const canvasHeight = typeof obj.canvasHeight === "number" ? Math.min(3000, Math.max(300, Math.round(obj.canvasHeight))) : 640;

  if (!Array.isArray(obj.ticketTypes)) {
    errors.push('Thiếu mảng "ticketTypes".');
  }
  if (!Array.isArray(obj.elements) || obj.elements.length === 0) {
    errors.push('Mảng "elements" phải có ít nhất 1 phần tử.');
  }
  if (errors.length > 0) return { valid: false, errors };

  const ticketTypes: SuggestedTicketType[] = [];
  const validKeys = new Set<string>();
  (obj.ticketTypes as unknown[]).forEach((rawT, idx) => {
    if (!rawT || typeof rawT !== "object") {
      errors.push(`ticketTypes[${idx}] phải là object.`);
      return;
    }
    const t = rawT as Record<string, unknown>;
    const key = typeof t.key === "string" && t.key.trim() ? t.key.trim() : `tt_${idx + 1}`;
    const name = typeof t.name === "string" && t.name.trim() ? t.name.trim().slice(0, 100) : "";
    if (!name) {
      errors.push(`ticketTypes[${idx}]: thiếu "name".`);
      return;
    }
    const price = typeof t.price === "number" && t.price >= 0 ? t.price : 0;
    const color = typeof t.color === "string" && t.color.trim() ? t.color.trim().slice(0, 16) : "#6366f1";
    const seatingMode = t.seatingMode === "GA" ? "GA" : "ASSIGNED";
    const sortOrder = typeof t.sortOrder === "number" ? Math.round(t.sortOrder) : idx + 1;
    // File cũ không có tier: suy ra từ tên khu.
    const tier = isTier(t.tier) ? t.tier : tierFromName(name);
    validKeys.add(key);
    ticketTypes.push({ key, name, tier, price, color, seatingMode, sortOrder });
  });

  const elements: ExportedVenuePackage["elements"] = [];
  const seenIds = new Set<string>();
  const seenPrefixes = new Set<string>();

  (obj.elements as unknown[]).slice(0, 100).forEach((rawEl, idx) => {
    if (!rawEl || typeof rawEl !== "object") {
      errors.push(`elements[${idx}] phải là object.`);
      return;
    }
    const e = rawEl as Record<string, unknown>;
    const type = e.type as VenueElement["type"];
    if (!VALID_TYPES.includes(type)) {
      errors.push(`elements[${idx}]: type "${String(e.type)}" không hợp lệ.`);
      return;
    }
    const id = typeof e.id === "string" && e.id.trim() ? e.id.trim().slice(0, 36) : `el_${idx + 1}`;
    if (seenIds.has(id)) {
      errors.push(`elements[${idx}]: trùng id "${id}".`);
      return;
    }
    seenIds.add(id);

    const x = typeof e.x === "number" && !Number.isNaN(e.x) ? e.x : 100;
    const y = typeof e.y === "number" && !Number.isNaN(e.y) ? e.y : 100;
    const sellable = type === "grid" || type === "curved_grid" || type === "table" || type === "standing";

    if (sellable) {
      const ttKey = typeof e.ticketTypeKey === "string" ? e.ticketTypeKey : undefined;
      if (!ttKey || !validKeys.has(ttKey)) {
        errors.push(`elements[${idx}] (${id}): "ticketTypeKey" không khớp với danh sách ticketTypes.`);
        return;
      }
      const prefix = typeof e.codePrefix === "string" && e.codePrefix.trim()
        ? e.codePrefix.trim().toUpperCase().slice(0, 12)
        : `Z${idx + 1}`;
      if (seenPrefixes.has(prefix)) {
        errors.push(`elements[${idx}] (${id}): trùng codePrefix "${prefix}".`);
        return;
      }
      seenPrefixes.add(prefix);
      elements.push({ ...(e as Omit<VenueElement, "ticketTypeId">), id, type, x, y, codePrefix: prefix, ticketTypeKey: ttKey });
    } else {
      elements.push({ ...(e as Omit<VenueElement, "ticketTypeId">), id, type, x, y });
    }
  });

  if (errors.length > 0) return { valid: false, errors };
  return {
    valid: true,
    data: { schemaVersion: 1, presetType, canvasWidth, canvasHeight, ticketTypes, elements },
    errors: [],
  };
}
