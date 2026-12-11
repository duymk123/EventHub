"use client";
import { useState } from "react";
import { Copy, Download, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { buildExportPayload, validateImportPayload } from "@/lib/venue/schema-validator";
import type { ExportedVenuePackage, VenueElement, VenuePresetType } from "@/lib/venue/types";
import type { TicketType } from "@/types";

export function JsonIoModal({
  mode,
  presetType,
  canvasWidth,
  canvasHeight,
  elements,
  ticketTypes,
  onApplyImport,
  onClose,
}: {
  mode: "export" | "import";
  presetType: VenuePresetType;
  canvasWidth: number;
  canvasHeight: number;
  elements: VenueElement[];
  ticketTypes: TicketType[];
  onApplyImport: (pkg: ExportedVenuePackage) => Promise<void>;
  onClose: () => void;
}) {
  const exportedText = JSON.stringify(
    buildExportPayload(presetType, canvasWidth, canvasHeight, elements, ticketTypes),
    null,
    2,
  );
  const [raw, setRaw] = useState(mode === "export" ? exportedText : "");
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(exportedText);
      toast.success("Đã copy JSON sơ đồ vào clipboard!");
    } catch {
      toast.error("Không truy cập được clipboard, hãy copy thủ công từ ô văn bản.");
    }
  }

  async function handleImport() {
    const res = validateImportPayload(raw.trim());
    if (!res.valid || !res.data) {
      setErrors(res.errors);
      return;
    }
    setErrors([]);
    setBusy(true);
    try {
      await onApplyImport(res.data);
      onClose();
    } catch {
      toast.error("Import thất bại.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4 backdrop-blur-xs" onClick={onClose}>
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#e5e5ec] bg-white text-[#16161d] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#e5e5ec] px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-bold">
            {mode === "export" ? <Download className="h-4 w-4 text-[#7c3aed]" /> : <Upload className="h-4 w-4 text-[#7c3aed]" />}
            <span>{mode === "export" ? "Export Venue JSON" : "Import Venue JSON (liên sự kiện)"}</span>
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-[#5f5f6e] hover:bg-[#f1f1f5] hover:text-[#16161d]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <p className="mb-3 text-xs text-[#5f5f6e]">
            {mode === "export"
              ? "File JSON đã đóng gói kèm metadata hạng vé (dùng ticketTypeKey thay cho UUID sự kiện), sẵn sàng import sang bất kỳ sự kiện nào khác."
              : "Dán JSON đã export từ sự kiện khác. Hệ thống sẽ kiểm tra schema, nạp toàn bộ block và hạng vé lên canvas."}
          </p>
          <textarea
            value={mode === "export" ? exportedText : raw}
            readOnly={mode === "export"}
            onChange={(e) => {
              setRaw(e.target.value);
              if (errors.length > 0) setErrors([]);
            }}
            spellCheck={false}
            placeholder='{"schemaVersion": 1, "presetType": "CONCERT_STAGE", "ticketTypes": [...], "elements": [...]}'
            className="h-72 w-full rounded-xl border border-[#e5e5ec] bg-[#f7f7fa] p-3 font-mono text-xs text-[#16161d] outline-none focus:border-[#7c3aed]"
          />
          {errors.length > 0 && (
            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              <div className="mb-1 font-bold text-[#dc2626]">JSON không hợp lệ:</div>
              <ul className="list-disc space-y-0.5 pl-4 font-mono text-[11px]">
                {errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-[#e5e5ec] bg-[#f7f7fa] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#e5e5ec] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#16161d] hover:bg-[#f1f1f5]"
          >
            Đóng
          </button>
          {mode === "export" ? (
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#7c3aed] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#6d28d9]"
            >
              <Copy className="h-3.5 w-3.5" /> Copy JSON
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || !raw.trim()}
              onClick={handleImport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#7c3aed] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#6d28d9] disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" /> {busy ? "Đang import..." : "Áp dụng Import"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
