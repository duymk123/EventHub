import { ticketApi } from "@/lib/api/endpoints";
import { toTicketType } from "@/lib/api/adapters";
import type { TicketType } from "@/types";
import type { VenueLayoutDto } from "@/types/api";
import { isSellableElement, type VenueElement, type VenuePresetType } from "./types";

/** Sơ đồ đang thiết kế ở phía client, chưa (hoặc chưa hết) lưu lên server. */
export interface VenueDraft {
  presetType: VenuePresetType;
  canvasWidth: number;
  canvasHeight: number;
  elements: VenueElement[];
  /** Hạng vé dùng trong sơ đồ; id bắt đầu bằng `draft-` là hạng vé chưa tạo trên server. */
  ticketTypes: TicketType[];
}

export const isDraftTypeId = (id: string) => id.startsWith("draft-");

/** Block bán vé đầu tiên chưa gắn hạng vé (nếu có). */
export function findUnlinkedBlock(elements: VenueElement[]): VenueElement | undefined {
  return elements.find((el) => isSellableElement(el) && !el.ticketTypeId);
}

/**
 * Lưu sơ đồ lên server cho một sự kiện:
 * 1. tạo các hạng vé nháp đang được block dùng (khớp tên với hạng vé có sẵn nếu trùng),
 * 2. PUT venue-layout để đồng bộ ghế,
 * 3. xóa hạng vé thừa có quota 0 không block nào dùng.
 */
export async function persistVenueDraft(
  eventId: string,
  draft: VenueDraft,
  expectedVersion: number | null,
): Promise<{ layout: VenueLayoutDto; ticketTypes: TicketType[] }> {
  const { elements, ticketTypes } = draft;

  const serverDtos = await ticketApi.typesOf(eventId).catch(() => []);
  const serverTypes = serverDtos.map((d) => toTicketType(d));
  const serverByName = new Map(serverTypes.map((t) => [t.name.trim().toLowerCase(), t]));

  const usedTypeIds = new Set(elements.map((e) => e.ticketTypeId).filter(Boolean) as string[]);
  const draftToRealId = new Map<string, string>();
  const toCreate: { draftId: string; type: TicketType; finalName: string }[] = [];

  for (const t of ticketTypes) {
    if (!isDraftTypeId(t.id) || !usedTypeIds.has(t.id)) continue;
    const match = serverByName.get(t.name.trim().toLowerCase());
    if (match && match.seatingMode === t.seatingMode) {
      draftToRealId.set(t.id, match.id);
    } else {
      const finalName = match ? `${t.name} (${t.seatingMode === "GA" ? "GA" : "Ghế"})` : t.name;
      toCreate.push({ draftId: t.id, type: t, finalName });
    }
  }

  if (toCreate.length > 0) {
    const createdDtos = await ticketApi.createTypes(
      eventId,
      toCreate.map((item, idx) => ({
        name: item.finalName,
        tier: item.type.tier,
        price: item.type.price,
        rowCount: 0,
        seatsPerRow: 0,
        color: item.type.color,
        seatingMode: item.type.seatingMode,
        sortOrder: serverTypes.length + idx + 1,
      })),
    );
    const createdTypes = createdDtos.map((d) => toTicketType(d));
    for (const item of toCreate) {
      const found = createdTypes.find((ct) => ct.name.trim().toLowerCase() === item.finalName.trim().toLowerCase());
      if (found) draftToRealId.set(item.draftId, found.id);
    }
  }

  const finalElements: VenueElement[] = elements.map((el) =>
    el.ticketTypeId && draftToRealId.has(el.ticketTypeId)
      ? { ...el, ticketTypeId: draftToRealId.get(el.ticketTypeId) }
      : el,
  );

  const saved = await ticketApi.saveVenueLayout(eventId, {
    presetType: draft.presetType,
    canvasWidth: draft.canvasWidth,
    canvasHeight: draft.canvasHeight,
    layout: { schemaVersion: 1, elements: finalElements },
    expectedVersion,
  });

  const finalUsedIds = new Set(saved.layout.elements.map((e) => e.ticketTypeId).filter(Boolean) as string[]);
  const keptTypes: TicketType[] = [];
  for (const dto of saved.ticketTypes) {
    const mapped = toTicketType(dto);
    if (mapped.quota === 0 && !finalUsedIds.has(mapped.id)) {
      try {
        await ticketApi.deleteType(mapped.id);
        continue;
      } catch {
        // Hạng vé đã có lịch sử đặt vé thì không xóa được: giữ lại.
      }
    }
    keptTypes.push(mapped);
  }

  return { layout: saved, ticketTypes: keptTypes };
}

// Sơ đồ chưa lưu được khi vừa tạo sự kiện (lỗi mạng...): giữ tạm trong phiên trình duyệt để khôi phục ở trang sửa.
const pendingKey = (eventId: string) => `eh_venue_pending_${eventId}`;

export function stashPendingVenueDraft(eventId: string, draft: VenueDraft) {
  try {
    sessionStorage.setItem(pendingKey(eventId), JSON.stringify(draft));
  } catch {
    // sessionStorage không dùng được (chế độ riêng tư...): bỏ qua.
  }
}

export function takePendingVenueDraft(eventId: string): VenueDraft | null {
  try {
    const raw = sessionStorage.getItem(pendingKey(eventId));
    if (!raw) return null;
    sessionStorage.removeItem(pendingKey(eventId));
    return JSON.parse(raw) as VenueDraft;
  } catch {
    return null;
  }
}
