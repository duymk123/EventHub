"use client";
import { useEffect, useMemo, useState } from "react";
import { Download, Eye, Pencil, Redo2, Save, Undo2, Upload } from "lucide-react";
import { toast } from "sonner";
import { ticketApi } from "@/lib/api/endpoints";
import { toTicketType } from "@/lib/api/adapters";
import { ApiError } from "@/lib/api/errors";
import { buildPreset } from "@/lib/venue/presets";
import { totalLayoutSeats } from "@/lib/venue/seat-generator";
import type { ExportedVenuePackage, VenueElement, VenuePresetType } from "@/lib/venue/types";
import type { SeatingMode, TicketType } from "@/types";
import { VenueCanvas } from "../venue-canvas";
import { PresetPicker } from "./preset-picker";
import { TicketTypePanel } from "./ticket-type-panel";
import { BlockToolbar } from "./block-toolbar";
import { BlockInspector } from "./block-inspector";
import { JsonIoModal } from "./json-io-modal";

const MAX_HISTORY = 30;

export function VenueEditor({
  eventId,
  onSaved,
  renderJsonModal,
}: {
  eventId: string;
  onSaved?: () => void;
  renderJsonModal?: (ctx: {
    mode: "export" | "import" | null;
    close: () => void;
    presetType: VenuePresetType;
    canvasWidth: number;
    canvasHeight: number;
    elements: VenueElement[];
    ticketTypes: TicketType[];
    onApplyImport: (pkg: ExportedVenuePackage) => Promise<void>;
  }) => React.ReactNode;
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

  async function ensureTicketTypesForKeys(
    suggested: { key: string; name: string; price: number; color: string; seatingMode: SeatingMode; sortOrder: number }[],
  ): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    const existingByName = new Map(ticketTypes.map((t) => [t.name.trim().toLowerCase(), t]));
    const toCreate: { name: string; price: number; color: string; seatingMode: SeatingMode; sortOrder: number; key: string }[] = [];

    for (const s of suggested) {
      const found = existingByName.get(s.name.trim().toLowerCase());
      if (found) {
        map.set(s.key, found.id);
      } else {
        toCreate.push(s);
      }
    }

    if (toCreate.length > 0) {
      const createdDtos = await ticketApi.createTypes(
        eventId,
        toCreate.map((c) => ({
          name: c.name,
          price: c.price,
          rowCount: 0,
          seatsPerRow: 0,
          color: c.color,
          seatingMode: c.seatingMode,
          sortOrder: c.sortOrder,
        })),
      );
      const createdTypes = createdDtos.map((d) => toTicketType(d));
      setTicketTypes((prev) => [...prev, ...createdTypes]);
      for (const c of toCreate) {
        const match = createdTypes.find((t) => t.name.trim().toLowerCase() === c.name.trim().toLowerCase());
        if (match) map.set(c.key, match.id);
      }
    }
    return map;
  }

  async function applyPreset(preset: VenuePresetType) {
    if (hasAnyLockedBlock) {
      toast.error("Sự kiện đã có vé bán/giữ chỗ nên không thể đổi Preset.");
      return;
    }
    if (elements.length > 0 && !window.confirm("Áp dụng Preset mới sẽ thay thế các block hiện tại trên canvas. Tiếp tục?")) {
      return;
    }
    setSaving(true);
    try {
      const bp = buildPreset(preset);
      const keyMap = await ensureTicketTypesForKeys(bp.suggestedTicketTypes);
      const mapped: VenueElement[] = bp.elements.map(({ ticketTypeKey, ...rest }) => ({
        ...rest,
        ticketTypeId: ticketTypeKey ? keyMap.get(ticketTypeKey) : undefined,
      }));
      setPresetType(preset);
      setCanvasWidth(bp.canvasWidth);
      setCanvasHeight(bp.canvasHeight);
      pushElements(mapped);
      setSelectedElId(null);
      toast.success(`Đã áp dụng khuôn mẫu "${bp.label}". Bấm Lưu để đồng bộ ghế.`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Không áp dụng được Preset.");
    } finally {
      setSaving(false);
    }
  }

  async function applyImport(pkg: ExportedVenuePackage) {
    if (hasAnyLockedBlock) {
      toast.error("Sự kiện đã có vé bán/giữ chỗ nên không thể Import JSON.");
      return;
    }
    setSaving(true);
    try {
      const keyMap = await ensureTicketTypesForKeys(pkg.ticketTypes);
      const mapped: VenueElement[] = pkg.elements.map(({ ticketTypeKey, ...rest }) => ({
        ...rest,
        ticketTypeId: ticketTypeKey ? keyMap.get(ticketTypeKey) : undefined,
      }));
      setPresetType(pkg.presetType);
      setCanvasWidth(pkg.canvasWidth);
      setCanvasHeight(pkg.canvasHeight);
      pushElements(mapped);
      setSelectedElId(null);
      toast.success(`Đã import ${mapped.length} phần tử. Bấm Lưu để sinh ghế.`);
    } finally {
      setSaving(false);
    }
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
      codePrefix: src.codePrefix ? `${src.codePrefix.slice(0, 9)}2` : undefined,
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

  async function handleSave() {
    setSaving(true);
    try {
      const saved = await ticketApi.saveVenueLayout(eventId, {
        presetType,
        canvasWidth,
        canvasHeight,
        layout: { schemaVersion: 1, elements },
        expectedVersion: version,
      });
      setVersion(saved.version);
      setSavedElements(saved.layout.elements);
      setTicketTypes(saved.ticketTypes.map((d) => toTicketType(d)));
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
    return <div className="rounded-xl border border-slate-800 bg-slate-950 p-10 text-center text-sm text-slate-400">Đang tải Venue Editor...</div>;
  }

  const selectedEl = elements.find((e) => e.id === selectedElId);

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-950 p-4 text-slate-100">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <h3 className="text-sm font-bold text-white">Trình thiết kế sơ đồ địa điểm (Venue Editor)</h3>
          <p className="text-xs text-slate-400">
            Tổng sức chứa: <strong className="font-mono text-indigo-300">{totalSeats.toLocaleString("vi-VN")}</strong> chỗ · {elements.length} phần tử
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={history.length === 0}
            onClick={undo}
            className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
            title="Hoàn tác"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={future.length === 0}
            onClick={redo}
            className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
            title="Làm lại"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setJsonModal("export")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" /> Export JSON
          </button>
          <button
            type="button"
            disabled={hasAnyLockedBlock}
            onClick={() => setJsonModal("import")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-pink-500/40 bg-pink-500/10 px-2.5 py-1.5 text-xs font-medium text-pink-300 hover:bg-pink-500/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Upload className="h-3.5 w-3.5" /> Import JSON
          </button>
          <button
            type="button"
            onClick={() => setPreviewMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              previewMode
                ? "border-emerald-500 bg-emerald-500/20 text-emerald-200"
                : "border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
            }`}
          >
            {previewMode ? <Pencil className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {previewMode ? "Quay lại Editor" : "Preview Khách hàng"}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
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
            ticketTypes={ticketTypes}
            highlightedId={highlightedTypeId}
            onHighlight={setHighlightedTypeId}
            busy={saving}
            onCreate={async (input) => {
              const created = await ticketApi.createTypes(eventId, [
                { ...input, rowCount: 0, seatsPerRow: 0, sortOrder: ticketTypes.length + 1 },
              ]);
              setTicketTypes((prev) => [...prev, ...created.map((d) => toTicketType(d))]);
              toast.success(`Đã tạo hạng vé "${input.name}".`);
            }}
            onUpdate={async (id, patch) => {
              const updated = await ticketApi.updateType(id, patch);
              setTicketTypes((prev) => prev.map((t) => (t.id === id ? toTicketType(updated) : t)));
              toast.success("Đã cập nhật hạng vé.");
            }}
            onDelete={async (id) => {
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
            ticketTypes={ticketTypes}
            mode={previewMode ? "customer" : "editor"}
            selectedElementId={selectedElId}
            lockedBlockIds={lockedBlockIds}
            highlightedTicketTypeId={highlightedTypeId}
            onSelectElement={setSelectedElId}
            onMoveElement={(id, x, y) => updateElement(id, { x, y })}
          />
          {!previewMode && selectedEl && (
            <BlockInspector
              element={selectedEl}
              savedElement={savedElements.find((e) => e.id === selectedEl.id)}
              ticketTypes={ticketTypes}
              isLocked={lockedBlockIds.has(selectedEl.id)}
              onChange={(patch) => updateElement(selectedEl.id, patch)}
              onDuplicate={() => duplicateElement(selectedEl.id)}
              onDelete={() => deleteElement(selectedEl.id)}
              onClose={() => setSelectedElId(null)}
            />
          )}
        </div>
      </div>

      {jsonModal &&
        (renderJsonModal ? (
          renderJsonModal({
            mode: jsonModal,
            close: () => setJsonModal(null),
            presetType,
            canvasWidth,
            canvasHeight,
            elements,
            ticketTypes,
            onApplyImport: applyImport,
          })
        ) : (
          <JsonIoModal
            mode={jsonModal}
            presetType={presetType}
            canvasWidth={canvasWidth}
            canvasHeight={canvasHeight}
            elements={elements}
            ticketTypes={ticketTypes}
            onApplyImport={applyImport}
            onClose={() => setJsonModal(null)}
          />
        ))}
    </div>
  );
}
