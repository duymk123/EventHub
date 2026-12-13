import type { SeatingMode, Tier } from "@/types";
import type { VenueElementDto, VenueLayoutJsonDto, VenuePresetTypeDto } from "@/types/api";

export type VenuePresetType = VenuePresetTypeDto;
export type VenueElement = VenueElementDto;
export type VenueLayoutJson = VenueLayoutJsonDto;

export type SellableBlockType = "grid" | "curved_grid" | "table" | "standing";
export type NonSellableElementType = "stage" | "decor";

export function isSellableElement(el: VenueElement): boolean {
  return el.type === "grid" || el.type === "curved_grid" || el.type === "table" || el.type === "standing";
}

export interface GeneratedSeatPoint {
  blockId: string;
  rowIndex: number;
  rowLabel: string;
  seatNumber: number;
  seatLabel: string;
  x: number;
  y: number;
  size: number;
}

export interface SuggestedTicketType {
  key: string;
  name: string;
  /** Hạng vé; thiếu (file JSON cũ) thì suy ra từ tên. */
  tier?: Tier;
  price: number;
  color: string;
  seatingMode: SeatingMode;
  sortOrder: number;
}

export interface PresetBlueprint {
  presetType: VenuePresetType;
  label: string;
  description: string;
  canvasWidth: number;
  canvasHeight: number;
  suggestedTicketTypes: SuggestedTicketType[];
  /** Elements using `ticketTypeKey` before mapping to real `ticketTypeId`. */
  elements: (Omit<VenueElement, "ticketTypeId"> & { ticketTypeKey?: string })[];
}

export interface ExportedVenuePackage {
  schemaVersion: 1;
  presetType: VenuePresetType;
  canvasWidth: number;
  canvasHeight: number;
  ticketTypes: SuggestedTicketType[];
  elements: (Omit<VenueElement, "ticketTypeId"> & { ticketTypeKey?: string })[];
}
