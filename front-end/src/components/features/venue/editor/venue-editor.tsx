"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, CircleHelp, Download, Eye, LayoutTemplate, Pencil, Redo2, Save, Undo2, Upload } from "lucide-react";
import { toast } from "sonner";
import { ticketApi } from "@/lib/api/endpoints";
import { toTicketType } from "@/lib/api/adapters";
import { ApiError } from "@/lib/api/errors";
import { tierFromName } from "@/lib/tiers";
import { buildPreset } from "@/lib/venue/presets";
import { blockCapacity, totalLayoutSeats } from "@/lib/venue/seat-generator";
import { findUnlinkedBlock, isDraftTypeId, persistVenueDraft, takePendingVenueDraft, type VenueDraft } from "@/lib/venue/persist";
import type { ExportedVenuePackage, SuggestedTicketType, VenueElement, VenuePresetType } from "@/lib/venue/types";
import type { TicketType } from "@/types";
import { VenueCanvas } from "../venue-canvas";
import { PresetPicker } from "./preset-picker";
import { TicketTypePanel } from "./ticket-type-panel";
import { BlockToolbar } from "./block-toolbar";
import { BlockInspector } from "./block-inspector";
import { JsonIoModal } from "./json-io-modal";
import { VenueGuide } from "./venue-guide";

const MAX_HISTORY = 30;
const GUIDE_SEEN_KEY = "eh_venue_guide_seen";

function guideNotSeenYet(): boolean {
  try {
    return typeof window !== "undefined" && !window.localStorage.getItem(GUIDE_SEEN_KEY);
  } catch {
    return false;
  }
}

function makeDraftTicketType(s: SuggestedTicketType): TicketType {
  return {
    id: `draft-${s.key}-${Math.random().toString(36).slice(2, 6)}`,
    name: s.name,
    tier: s.tier ?? tierFromName(s.name),
    price: s.price,
    rowCount: 0,
    seatsPerRow: 0,
    quota: 0,
    available: 0,
    taken: {},
    active: true,
    color: s.color,
    seatingMode: s.seatingMode,
    sortOrder: s.sortOrder,
  };
}

/**
 * Trình thiết kế sơ đồ chỗ ngồi.
 * - Có `eventId`: đọc/lưu sơ đồ trực tiếp với server (nút "Lưu sơ đồ").
 * - Không có `eventId` (sự kiện chưa tạo): sơ đồ chỉ nằm ở client, mọi thay đổi báo qua `onDraftChange`
 *   để form tạo sự kiện lưu cùng lúc khi bấm "Lưu bản nháp".
 */
export function VenueEditor({
  eventId,
  initialDraft,
  onDraftChange,
  onDirtyChange,
  onSaved,
  onDone,
}: {
  eventId?: string;
  initialDraft?: VenueDraft | null;
  onDraftChange?: (draft: VenueDraft) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onSaved?: () => void;
  onDone?: () => void;
}) {
  const draftMode = !eventId;
  const [loading, setLoading] = useState(!draftMode);
  const [saving, setSaving] = useState(false);
  const [presetType, setPresetType] = useState<VenuePresetType>(initialDraft?.presetType ?? "BLANK");
  const [canvasWidth, setCanvasWidth] = useState(initialDraft?.canvasWidth ?? 1000);
  const [canvasHeight, setCanvasHeight] = useState(initialDraft?.canvasHeight ?? 640);
  const [elements, setElements] = useState<VenueElement[]>(initialDraft?.elements ?? []);
  const [savedElements, setSavedElements] = useState<VenueElement[]>([]);
  const [version, setVersion] = useState<number | null>(null);
  const [ticketTypes, setTicketTypes] = useState<TicketType[]>(initialDraft?.ticketTypes ?? []);
  const [lockedBlockIds, setLockedBlockIds] = useState<Set<string>>(new Set());

  const [selectedElId, setSelectedElId] = useState<string | null>(null);
  const [highlightedTypeId, setHighlightedTypeId] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [jsonModal, setJsonModal] = useState<"export" | "import" | null>(null);
  const [guideOpen, setGuideOpen] = useState(guideNotSeenYet);
  const [history, setHistory] = useState<VenueElement[][]>([]);
  const [future, setFuture] = useState<VenueElement[][]>([]);

  // Callback của cha đổi danh tính mỗi lần render: giữ trong ref để effect không chạy vòng lặp.
  const draftCb = useRef(onDraftChange);
  const dirtyCb = useRef(onDirtyChange);
  useEffect(() => {
    draftCb.current = onDraftChange;
    dirtyCb.current = onDirtyChange;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(GUIDE_SEEN_KEY, "1");
    } catch {
      // localStorage không dùng được: lần sau vẫn tự mở hướng dẫn.
    }
  }, []);

  useEffect(() => {
    if (draftMode) draftCb.current?.({ presetType, canvasWidth, canvasHeight, elements, ticketTypes });
  }, [draftMode, presetType, canvasWidth, canvasHeight, elements, ticketTypes]);

  const dirty = useMemo(
    () =>
      !draftMode &&
      !loading &&
      (JSON.stringify(elements) !== JSON.stringify(savedElements) ||
        ticketTypes.some((t) => isDraftTypeId(t.id) && elements.some((e) => e.ticketTypeId === t.id))),
    [draftMode, loading, elements, savedElements, ticketTypes],
  );
  useEffect(() => {
    dirtyCb.current?.(dirty);
  }, [dirty]);

  useEffect(() => {
    if (!eventId) return;
    let active = true;
    ticketApi
      .getVenueLayout(eventId)
      .then((layout) => {
        if (!active) return;
        setPresetType(layout.presetType);
        setCanvasWidth(layout.canvasWidth);
        setCanvasHeight(layout.canvasHeight);
        setElements(layout.layout.elements);
        setSavedElements(layout.layout.elements);
        setVersion(layout.version);
        setTicketTypes(layout.ticketTypes.map((d) => toTicketType(d)));
        setLockedBlockIds(new Set(layout.lockedBlockIds));
      })
      .catch(async (err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 404) {
          const types = (await ticketApi.typesOf(eventId).catch(() => [])).map((d) => toTicketType(d));
          if (!active) return;
          // Sơ đồ thiết kế lúc tạo sự kiện nhưng chưa lưu được: khôi phục để organizer bấm Lưu lại.
          const pending = takePendingVenueDraft(eventId);
          setVersion(null);
          setSavedElements([]);
          if (pending) {
            setPresetType(pending.presetType);
            setCanvasWidth(pending.canvasWidth);
            setCanvasHeight(pending.canvasHeight);
            setTicketTypes([...types, ...pending.ticketTypes.filter((t) => isDraftTypeId(t.id))]);
            setElements(pending.elements);
            toast.info("Đã khôi phục sơ đồ chỗ ngồi chưa lưu. Bấm “Lưu sơ đồ” để lưu lại.");
          } else {
            setTicketTypes(types);
            setElements([]);
          }
        } else {
          toast.error("Không tải được cấu hình sơ đồ sự kiện.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [eventId]);

  const hasAnyLockedBlock = lockedBlockIds.size > 0;
  const totalSeats = useMemo(() => totalLayoutSeats(elements), [elements]);

  // Tính lại quota hiển thị live trên sidebar theo các block hiện tại trên canvas
  const ticketTypesWithLiveQuota = useMemo(() => {
    const capByType = new Map<string, number>();
    for (const el of elements) {
      if (el.ticketTypeId) {
        capByType.set(el.ticketTypeId, (capByType.get(el.ticketTypeId) ?? 0) + blockCapacity(el));
      }
    }
    return ticketTypes.map((t) => ({ ...t, quota: capByType.get(t.id) ?? 0 }));
  }, [ticketTypes, elements]);

  function pushElements(next: VenueElement[]) {
    setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), elements]);
    setFuture([]);
    setElements(next);
  }

  function undo() {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [elements, ...f]);
    setElements(prev);
  }

  function redo() {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setHistory((h) => [...h, elements]);
    setElements(next);
  }

  /**
   * Áp dụng Preset / Import hoàn toàn ở local state (KHÔNG gọi POST /ticket-types ngay)
   * để tránh tạo rác và tránh lỗi 409 khi chuyển qua lại giữa các Preset.
   */
  function applyBlueprintLocally(
    nextPreset: VenuePresetType,
    w: number,
    h: number,
    suggestedTypes: SuggestedTicketType[],
    rawElements: (Omit<VenueElement, "ticketTypeId"> & { ticketTypeKey?: string })[],
    successMsg: string,
  ) {
    const nextTypes = [...ticketTypes];
    const keyToId = new Map<string, string>();

    for (const s of suggestedTypes) {
      // Ưu tiên khớp hạng vé đã có cùng tên VÀ cùng seatingMode
      const existing = nextTypes.find(
        (t) => t.name.trim().toLowerCase() === s.name.trim().toLowerCase() && t.seatingMode === s.seatingMode,
      );
      if (existing) {
        keyToId.set(s.key, existing.id);
      } else {
        // Nếu trùng tên nhưng khác seatingMode, đổi tên nháp cho rõ ràng
        const nameConflict = nextTypes.some((t) => t.name.trim().toLowerCase() === s.name.trim().toLowerCase());
        const draft = makeDraftTicketType({
          ...s,
          name: nameConflict ? `${s.name} (${s.seatingMode === "GA" ? "Đứng" : "Ghế"})` : s.name,
        });
        nextTypes.push(draft);
        keyToId.set(s.key, draft.id);
      }
    }

    const mapped: VenueElement[] = rawElements.map(({ ticketTypeKey, ...rest }) => ({
      ...rest,
      ticketTypeId: ticketTypeKey ? keyToId.get(ticketTypeKey) : undefined,
    }));

    const usedIds = new Set(mapped.map((e) => e.ticketTypeId).filter(Boolean));
    const cleanedTypes = nextTypes.filter((t) => !t.id.startsWith("draft-") || usedIds.has(t.id));

    setTicketTypes(cleanedTypes);
    setPresetType(nextPreset);
    setCanvasWidth(w);
    setCanvasHeight(h);
    pushElements(mapped);
    setSelectedElId(null);
    toast.success(successMsg);
  }

  function applyPreset(preset: VenuePresetType) {
    if (hasAnyLockedBlock) {
      toast.error("Sự kiện đã có vé bán/giữ chỗ nên không thể đổi Preset.");
      return;
    }
    const bp = buildPreset(preset);
    applyBlueprintLocally(
      preset,
      bp.canvasWidth,
      bp.canvasHeight,
      bp.suggestedTicketTypes,
      bp.elements,
      `Đã nạp mẫu "${bp.label}". Bấm vào từng khu để chỉnh số hàng/ghế.`,
    );
  }

  async function applyImport(pkg: ExportedVenuePackage) {
    if (hasAnyLockedBlock) {
      toast.error("Sự kiện đã có vé bán/giữ chỗ nên không thể Import JSON.");
      return;
    }
    applyBlueprintLocally(
      pkg.presetType,
      pkg.canvasWidth,
      pkg.canvasHeight,
      pkg.ticketTypes,
      pkg.elements,
      `Đã import ${pkg.elements.length} phần tử.`,
    );
  }

  function addBlock(type: VenueElement["type"]) {
    const id = `blk_${Date.now().toString(36).slice(-5)}`;
    const prefixNum = elements.length + 1;
    const defaultAssigned = ticketTypes.find((t) => t.seatingMode === "ASSIGNED")?.id;
    const defaultGa = ticketTypes.find((t) => t.seatingMode === "GA")?.id;

    let el: VenueElement;
    if (type === "stage") {
      el = { id, type, x: 320, y: 30, width: 360, height: 50, shape: "rect", label: "SÂN KHẤU" };
    } else if (type === "decor") {
      el = { id, type, decorKind: "field", x: 300, y: 200, width: 360, height: 200, label: "SÂN THI ĐẤU" };
    } else if (type === "grid") {
      el = { id, type, x: 240, y: 160, label: `Khu ${prefixNum}`, ticketTypeId: defaultAssigned, codePrefix: `G${prefixNum}`, rows: 5, seatsPerRow: 12 };
    } else if (type === "curved_grid") {
      el = { id, type, x: 500, y: 40, label: `Vòng ${prefixNum}`, ticketTypeId: defaultAssigned, codePrefix: `C${prefixNum}`, rows: 5, seatsPerRow: 16, innerRadius: 150, arcAngle: 95, rowSpacing: 20 };
    } else if (type === "table") {
      el = { id, type, x: 300, y: 240, shape: "round", seats: 8, radius: 26, label: `Bàn ${prefixNum}`, ticketTypeId: defaultAssigned, codePrefix: `T${prefixNum}` };
    } else {
      el = { id, type: "standing", x: 260, y: 160, width: 260, height: 140, label: `GA ${prefixNum}`, ticketTypeId: defaultGa, codePrefix: `GA${prefixNum}`, capacity: 200 };
    }
    pushElements([...elements, el]);
    setSelectedElId(id);
  }

  function updateElement(id: string, patch: Partial<VenueElement>) {
    setElements((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  }

  function duplicateElement(id: string) {
    const src = elements.find((e) => e.id === id);
    if (!src) return;
    const copyId = `blk_${Date.now().toString(36).slice(-5)}`;
    const copy: VenueElement = {
      ...src,
      id: copyId,
      x: src.x + 30,
      y: src.y + 30,
      codePrefix: src.codePrefix ? `${src.codePrefix.slice(0, 9)}${elements.length + 1}` : undefined,
    };
    pushElements([...elements, copy]);
    setSelectedElId(copyId);
  }

  function deleteElement(id: string) {
    if (lockedBlockIds.has(id)) {
      toast.error("Block này đã có vé bán/giữ chỗ nên không thể xóa.");
      return;
    }
    pushElements(elements.filter((e) => e.id !== id));
    setSelectedElId(null);
  }

  /**
   * Sự kiện đã có: lưu toàn bộ sơ đồ lên server (tạo hạng vé nháp trước khi PUT /venue-layout).
   * Sự kiện chưa tạo: sơ đồ đã được giữ ở form cha, chỉ kiểm tra rồi đóng popup.
   */
  async function handleSave() {
    const unlinked = findUnlinkedBlock(elements);
    if (unlinked) {
      toast.error(`Khu "${unlinked.label || unlinked.id}" chưa được gắn vào hạng vé nào. Chọn hạng vé ở bảng bên phải.`);
      setPreviewMode(false);
      setSelectedElId(unlinked.id);
      return;
    }

    if (!eventId) {
      if (elements.length > 0) toast.success("Đã giữ sơ đồ. Sơ đồ sẽ được lưu cùng sự kiện khi bạn bấm “Lưu bản nháp”.");
      onDone?.();
      return;
    }

    setSaving(true);
    try {
      const { layout: saved, ticketTypes: keptTypes } = await persistVenueDraft(
        eventId,
        { presetType, canvasWidth, canvasHeight, elements, ticketTypes },
        version,
      );

      setVersion(saved.version);
      setElements(saved.layout.elements);
      setSavedElements(saved.layout.elements);
      setTicketTypes(keptTypes);
      setLockedBlockIds(new Set(saved.lockedBlockIds));
      toast.success("Đã lưu sơ đồ địa điểm và đồng bộ ghế thành công!");
      onSaved?.();
    } catch (err) {
      if (err instanceof ApiError && err.code === "VENUE_LAYOUT_VERSION_CONFLICT") {
        toast.error("Sơ đồ vừa được sửa ở tab khác. Vui lòng tải lại trước khi lưu.");
      } else {
        toast.error(err instanceof ApiError ? err.message : "Lưu sơ đồ thất bại.");
      }
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="grid h-full place-items-center p-8 text-center text-sm text-[#5f5f6e]">
        Đang tải sơ đồ chỗ ngồi...
      </div>
    );
  }

  const selectedEl = elements.find((e) => e.id === selectedElId);
  const toolBtn =
    "inline-flex items-center gap-1.5 rounded-lg border border-[#e5e5ec] bg-white px-2.5 py-1.5 text-xs font-medium text-[#16161d] transition-transform hover:bg-[#f1f1f5] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <div className="flex flex-col gap-3 p-4 lg:h-full lg:min-h-0">
      {/* Thanh công cụ */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e5ec] pb-3 pr-8">
        <div>
          <h2 className="text-base font-bold text-[#16161d]">Thiết kế sơ đồ chỗ ngồi</h2>
          <p className="text-xs text-[#5f5f6e]">
            Tổng sức chứa: <strong className="font-mono text-[#7c3aed]">{totalSeats.toLocaleString("vi-VN")}</strong> chỗ ·{" "}
            {elements.length} phần tử
            {draftMode && " · Sơ đồ được lưu cùng sự kiện khi bạn bấm “Lưu bản nháp”"}
            {dirty && <span className="ml-1 font-semibold text-amber-700">· Có thay đổi chưa lưu</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => setGuideOpen(true)} className={toolBtn}>
            <CircleHelp className="h-3.5 w-3.5 text-[#7c3aed]" /> Hướng dẫn
          </button>
          <button type="button" disabled={history.length === 0} onClick={undo} className={toolBtn} title="Hoàn tác">
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" disabled={future.length === 0} onClick={redo} className={toolBtn} title="Làm lại">
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={() => setJsonModal("export")} className={toolBtn}>
            <Download className="h-3.5 w-3.5" /> Export JSON
          </button>
          <button
            type="button"
            disabled={hasAnyLockedBlock}
            onClick={() => setJsonModal("import")}
            className={toolBtn}
          >
            <Upload className="h-3.5 w-3.5" /> Import JSON
          </button>
          <button
            type="button"
            onClick={() => setPreviewMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-transform active:scale-95 ${
              previewMode
                ? "border-emerald-600 bg-emerald-50 text-emerald-700"
                : "border-[#e5e5ec] bg-white text-[#16161d] hover:bg-[#f1f1f5]"
            }`}
          >
            {previewMode ? <Pencil className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {previewMode ? "Quay lại chỉnh sửa" : "Xem trước Khách hàng"}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#7c3aed] px-3.5 py-1.5 text-xs font-semibold text-white transition-transform hover:bg-[#6d28d9] active:scale-95 disabled:opacity-50"
          >
            {draftMode ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            {saving ? "Đang lưu..." : draftMode ? "Xong" : "Lưu sơ đồ"}
          </button>
        </div>
      </div>

      {!previewMode && (
        <p className="-mt-1 text-[11px] text-[#5f5f6e]">
          <strong className="text-[#16161d]">Mẹo:</strong> bấm vào một khu để chỉnh số hàng/ghế và hạng vé · kéo khu để di
          chuyển · kéo ô vuông trắng ở góc để đổi kích thước
        </p>
      )}

      {/* Khu làm việc 2 cột */}
      <div className="grid grid-cols-1 gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-[310px_1fr]">
        <aside className="flex flex-col gap-3 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
          <PresetPicker activePreset={presetType} disabled={hasAnyLockedBlock || saving} onSelectPreset={applyPreset} />
          <TicketTypePanel
            ticketTypes={ticketTypesWithLiveQuota}
            highlightedId={highlightedTypeId}
            onHighlight={setHighlightedTypeId}
            busy={saving}
            onCreate={(input) => {
              const dup = ticketTypes.some((t) => t.name.trim().toLowerCase() === input.name.trim().toLowerCase());
              if (dup) {
                toast.error(`Hạng vé "${input.name}" đã có trong danh sách.`);
                return;
              }
              const draft = makeDraftTicketType({
                key: `custom_${Date.now().toString(36).slice(-4)}`,
                name: input.name,
                tier: input.tier,
                price: input.price,
                color: input.color,
                seatingMode: input.seatingMode,
                sortOrder: ticketTypes.length + 1,
              });
              setTicketTypes((prev) => [...prev, draft]);
              toast.success(`Đã thêm hạng vé "${input.name}".`);
            }}
            onUpdate={async (id, patch) => {
              if (isDraftTypeId(id)) {
                setTicketTypes((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
                toast.success("Đã cập nhật hạng vé.");
                return;
              }
              const updated = await ticketApi.updateType(id, patch);
              setTicketTypes((prev) => prev.map((t) => (t.id === id ? toTicketType(updated) : t)));
              toast.success("Đã cập nhật hạng vé.");
            }}
            onDelete={async (id) => {
              if (elements.some((e) => e.ticketTypeId === id)) {
                toast.error("Đang có khu trên bản đồ dùng hạng vé này. Hãy xóa khu hoặc đổi hạng vé của khu trước.");
                return;
              }
              if (isDraftTypeId(id)) {
                setTicketTypes((prev) => prev.filter((t) => t.id !== id));
                return;
              }
              try {
                await ticketApi.deleteType(id);
                setTicketTypes((prev) => prev.filter((t) => t.id !== id));
                toast.success("Đã xóa hạng vé.");
              } catch (err) {
                toast.error(err instanceof ApiError ? err.message : "Không thể xóa hạng vé đang được dùng.");
              }
            }}
          />
        </aside>

        <div className="relative h-[420px] min-w-0 lg:h-full lg:min-h-[420px]">
          {!previewMode && <BlockToolbar onAdd={addBlock} />}
          <VenueCanvas
            canvasWidth={canvasWidth}
            canvasHeight={canvasHeight}
            elements={elements}
            ticketTypes={ticketTypesWithLiveQuota}
            mode={previewMode ? "customer" : "editor"}
            selectedElementId={selectedElId}
            lockedBlockIds={lockedBlockIds}
            highlightedTicketTypeId={highlightedTypeId}
            onSelectElement={setSelectedElId}
            onMoveElement={(id, x, y) => updateElement(id, { x, y })}
            onUpdateElement={updateElement}
          />
          {elements.length === 0 && (
            <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center p-6">
              <div className="pointer-events-auto max-w-sm rounded-xl border border-[#7c3aed]/30 bg-white/95 p-5 text-center text-[#16161d] shadow-xl">
                <LayoutTemplate className="mx-auto h-8 w-8 text-[#7c3aed]" />
                <p className="mt-2 text-sm font-semibold">Sơ đồ đang trống</p>
                <p className="mt-1 text-xs leading-relaxed text-[#5f5f6e]">
                  Cách nhanh nhất: chọn một <strong>mẫu bố cục</strong> ở cột trái, hệ thống dựng sẵn các khu ghế và hạng vé.
                  Hoặc bấm <strong>+ Thêm Block</strong> ở góc trái bản đồ để tự vẽ.
                </p>
                <button
                  type="button"
                  onClick={() => setGuideOpen(true)}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[#7c3aed]/30 bg-[#7c3aed]/10 px-3 py-1.5 text-xs font-semibold text-[#7c3aed] transition-transform hover:bg-[#7c3aed]/15 active:scale-95"
                >
                  <CircleHelp className="h-3.5 w-3.5" /> Xem hướng dẫn từng bước
                </button>
              </div>
            </div>
          )}
          {!previewMode && selectedEl && (
            <BlockInspector
              element={selectedEl}
              savedElement={savedElements.find((e) => e.id === selectedEl.id)}
              ticketTypes={ticketTypesWithLiveQuota}
              isLocked={lockedBlockIds.has(selectedEl.id)}
              onChange={(patch) => updateElement(selectedEl.id, patch)}
              onDuplicate={() => duplicateElement(selectedEl.id)}
              onDelete={() => deleteElement(selectedEl.id)}
              onClose={() => setSelectedElId(null)}
            />
          )}
        </div>
      </div>

      {jsonModal && (
        <JsonIoModal
          mode={jsonModal}
          presetType={presetType}
          canvasWidth={canvasWidth}
          canvasHeight={canvasHeight}
          elements={elements}
          ticketTypes={ticketTypesWithLiveQuota}
          onApplyImport={applyImport}
          onClose={() => setJsonModal(null)}
        />
      )}
      <VenueGuide open={guideOpen} onOpenChange={setGuideOpen} />
    </div>
  );
}
