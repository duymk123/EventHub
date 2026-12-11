"use client";
import { useEffect, useMemo, useState } from "react";
import { Download, Eye, Pencil, Redo2, Save, Undo2, Upload } from "lucide-react";
import { toast } from "sonner";
import { ticketApi } from "@/lib/api/endpoints";
import { toTicketType } from "@/lib/api/adapters";
import { ApiError } from "@/lib/api/errors";
import { buildPreset } from "@/lib/venue/presets";
import { blockCapacity, totalLayoutSeats } from "@/lib/venue/seat-generator";
import { isSellableElement, type ExportedVenuePackage, type SuggestedTicketType, type VenueElement, type VenuePresetType } from "@/lib/venue/types";
import type { TicketType } from "@/types";
import { VenueCanvas } from "../venue-canvas";
import { PresetPicker } from "./preset-picker";
import { TicketTypePanel } from "./ticket-type-panel";
import { BlockToolbar } from "./block-toolbar";
import { BlockInspector } from "./block-inspector";
import { JsonIoModal } from "./json-io-modal";

const MAX_HISTORY = 30;

function makeDraftTicketType(s: SuggestedTicketType): TicketType {
  return {
    id: `draft-${s.key}-${Math.random().toString(36).slice(2, 6)}`,
    name: s.name,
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

export function VenueEditor({
  eventId,
  onSaved,
}: {
  eventId: string;
  onSaved?: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [presetType, setPresetType] = useState<VenuePresetType>("CONCERT_STAGE");
  const [canvasWidth, setCanvasWidth] = useState(1000);
  const [canvasHeight, setCanvasHeight] = useState(640);
  const [elements, setElements] = useState<VenueElement[]>([]);
  const [savedElements, setSavedElements] = useState<VenueElement[]>([]);
  const [version, setVersion] = useState<number | null>(null);
  const [ticketTypes, setTicketTypes] = useState<TicketType[]>([]);
  const [lockedBlockIds, setLockedBlockIds] = useState<Set<string>>(new Set());

  const [selectedElId, setSelectedElId] = useState<string | null>(null);
  const [highlightedTypeId, setHighlightedTypeId] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [jsonModal, setJsonModal] = useState<"export" | "import" | null>(null);
  const [history, setHistory] = useState<VenueElement[][]>([]);
  const [future, setFuture] = useState<VenueElement[][]>([]);

  useEffect(() => {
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
          const types = await ticketApi.typesOf(eventId).catch(() => []);
          if (!active) return;
          setTicketTypes(types.map((d) => toTicketType(d)));
          setVersion(null);
          setElements([]);
          setSavedElements([]);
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
      `Đã nạp mẫu "${bp.label}". Bạn có thể click từng khu để chỉnh số hàng/ghế rồi bấm Lưu sơ đồ.`,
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
      `Đã import ${pkg.elements.length} phần tử. Bấm Lưu sơ đồ để đồng bộ ghế.`,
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

  /** Lưu toàn bộ sơ đồ: đồng bộ hạng vé nháp (nếu có) trước khi gọi PUT /venue-layout. */
  async function handleSave() {
    // Kiểm tra mọi block bán vé đều đã gắn hạng vé
    const unlinked = elements.find((el) => isSellableElement(el) && !el.ticketTypeId);
    if (unlinked) {
      toast.error(`Block "${unlinked.label || unlinked.id}" chưa được gắn vào hạng vé nào.`);
      setSelectedElId(unlinked.id);
      return;
    }

    setSaving(true);
    try {
      // 1. Lấy danh sách hạng vé thật mới nhất từ server
      const serverDtos = await ticketApi.typesOf(eventId).catch(() => []);
      const serverTypes = serverDtos.map((d) => toTicketType(d));
      const serverByName = new Map(serverTypes.map((t) => [t.name.trim().toLowerCase(), t]));

      // 2. Chỉ tạo các hạng vé draft đang thực sự được sử dụng bởi block trên canvas
      const usedTypeIds = new Set(elements.map((e) => e.ticketTypeId).filter(Boolean) as string[]);
      const draftToRealId = new Map<string, string>();
      const toCreate: { draftId: string; type: TicketType; finalName: string }[] = [];

      for (const t of ticketTypes) {
        if (!t.id.startsWith("draft-") || !usedTypeIds.has(t.id)) continue;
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
          const found = createdTypes.find(
            (ct) => ct.name.trim().toLowerCase() === item.finalName.trim().toLowerCase(),
          );
          if (found) draftToRealId.set(item.draftId, found.id);
        }
      }

      // 3. Ánh xạ draft ID → UUID thật trên elements
      const finalElements: VenueElement[] = elements.map((el) => {
        if (el.ticketTypeId && draftToRealId.has(el.ticketTypeId)) {
          return { ...el, ticketTypeId: draftToRealId.get(el.ticketTypeId) };
        }
        return el;
      });

      // 4. Lưu Venue Layout & đồng bộ ghế
      const saved = await ticketApi.saveVenueLayout(eventId, {
        presetType,
        canvasWidth,
        canvasHeight,
        layout: { schemaVersion: 1, elements: finalElements },
        expectedVersion: version,
      });

      // 5. Tự động xóa các hạng vé thừa có quota = 0 (không được block nào dùng & chưa có lịch sử)
      const finalUsedIds = new Set(saved.layout.elements.map((e) => e.ticketTypeId).filter(Boolean) as string[]);
      const keptTypes: TicketType[] = [];
      for (const dto of saved.ticketTypes) {
        const mapped = toTicketType(dto);
        if (mapped.quota === 0 && !finalUsedIds.has(mapped.id)) {
          try {
            await ticketApi.deleteType(mapped.id);
            continue;
          } catch {
            // Nếu hạng vé có lịch sử đặt vé không xóa được thì giữ lại
          }
        }
        keptTypes.push(mapped);
      }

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
      <div className="panel p-8 text-center text-sm text-[#5f5f6e]">
        Đang tải Trình thiết kế sơ đồ địa điểm...
      </div>
    );
  }

  const selectedEl = elements.find((e) => e.id === selectedElId);

  return (
    <div className="panel flex flex-col gap-3">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e5ec] pb-3">
        <div>
          <h2 className="text-base font-bold text-[#16161d]">Trình thiết kế sơ đồ địa điểm (Venue Editor)</h2>
          <p className="text-xs text-[#5f5f6e]">
            Tổng sức chứa: <strong className="font-mono text-[#7c3aed]">{totalSeats.toLocaleString("vi-VN")}</strong> chỗ ·{" "}
            {elements.length} phần tử · Bấm vào từng khu trên bản đồ để tùy chỉnh số hàng/ghế
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={history.length === 0}
            onClick={undo}
            className="rounded-lg border border-[#e5e5ec] bg-white p-2 text-[#5f5f6e] hover:bg-[#f1f1f5] hover:text-[#16161d] disabled:opacity-40"
            title="Hoàn tác"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={future.length === 0}
            onClick={redo}
            className="rounded-lg border border-[#e5e5ec] bg-white p-2 text-[#5f5f6e] hover:bg-[#f1f1f5] hover:text-[#16161d] disabled:opacity-40"
            title="Làm lại"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setJsonModal("export")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#e5e5ec] bg-white px-2.5 py-1.5 text-xs font-medium text-[#16161d] hover:bg-[#f1f1f5]"
          >
            <Download className="h-3.5 w-3.5" /> Export JSON
          </button>
          <button
            type="button"
            disabled={hasAnyLockedBlock}
            onClick={() => setJsonModal("import")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#7c3aed]/30 bg-[#7c3aed]/10 px-2.5 py-1.5 text-xs font-medium text-[#7c3aed] hover:bg-[#7c3aed]/15 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Upload className="h-3.5 w-3.5" /> Import JSON
          </button>
          <button
            type="button"
            onClick={() => setPreviewMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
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
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#7c3aed] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#6d28d9] disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" /> {saving ? "Đang lưu..." : "Lưu sơ đồ"}
          </button>
        </div>
      </div>

      {/* Main 2-column Workspace */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[310px_1fr]">
        <aside className="flex max-h-[600px] flex-col gap-3 overflow-y-auto pr-1">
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
                price: input.price,
                color: input.color,
                seatingMode: input.seatingMode,
                sortOrder: ticketTypes.length + 1,
              });
              setTicketTypes((prev) => [...prev, draft]);
              toast.success(`Đã thêm hạng vé "${input.name}".`);
            }}
            onUpdate={async (id, patch) => {
              if (id.startsWith("draft-")) {
                setTicketTypes((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
                toast.success("Đã cập nhật giá hạng vé nháp.");
                return;
              }
              const updated = await ticketApi.updateType(id, patch);
              setTicketTypes((prev) => prev.map((t) => (t.id === id ? toTicketType(updated) : t)));
              toast.success("Đã cập nhật hạng vé.");
            }}
            onDelete={async (id) => {
              if (elements.some((e) => e.ticketTypeId === id)) {
                toast.error("Đang có block trên canvas sử dụng hạng vé này. Hãy xóa hoặc đổi hạng vé của block trước.");
                return;
              }
              if (id.startsWith("draft-")) {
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

        <div className="relative h-[600px] min-w-0">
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
    </div>
  );
}
