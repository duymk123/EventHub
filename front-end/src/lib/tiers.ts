import type { Tier } from "@/types";

/**
 * Hạng vé (VIP, PREMIUM, STANDARD) tách khỏi tên khu tự do: tên khu như "Khán đài C & D" vẫn lọc và gom báo cáo
 * đúng theo hạng. Thứ tự mảng là thứ tự hiển thị từ cao xuống thấp.
 */
export const TIERS: Tier[] = ["VIP", "PREMIUM", "STANDARD"];

export const TIER_LABEL: Record<Tier, string> = {
  VIP: "VIP",
  PREMIUM: "Premium",
  STANDARD: "Standard",
};

export const TIER_DEFAULT_COLOR: Record<Tier, string> = {
  VIP: "#f59e0b",
  PREMIUM: "#a855f7",
  STANDARD: "#3b82f6",
};

export const TIER_RANK: Record<Tier, number> = { VIP: 0, PREMIUM: 1, STANDARD: 2 };

export function isTier(value: unknown): value is Tier {
  return value === "VIP" || value === "PREMIUM" || value === "STANDARD";
}

/** Suy ra hạng từ tên khu khi server chưa trả tier, cùng quy tắc với TicketTier.fromName ở ticket-service. */
export function tierFromName(name: string | null | undefined): Tier {
  const upper = (name ?? "").trim().toUpperCase();
  if (isTier(upper)) return upper;
  if (upper.includes("VIP")) return "VIP";
  if (upper.includes("PREMIUM")) return "PREMIUM";
  return "STANDARD";
}
