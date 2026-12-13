import type { PresetBlueprint, VenuePresetType } from "./types";

export const VENUE_PRESETS: Record<VenuePresetType, PresetBlueprint> = {
  CONCERT_STAGE: {
    presetType: "CONCERT_STAGE",
    label: "Concert / Sân khấu chữ T",
    description: "Sân khấu chính + 2 khu đứng GA đối xứng + ghế VIP & Standard",
    canvasWidth: 1000,
    canvasHeight: 640,
    suggestedTicketTypes: [
      { key: "vip", name: "VIP", tier: "VIP", price: 2000000, color: "#f59e0b", seatingMode: "ASSIGNED", sortOrder: 1 },
      { key: "ga", name: "GA Standing", tier: "STANDARD", price: 900000, color: "#10b981", seatingMode: "GA", sortOrder: 2 },
      { key: "std", name: "Standard", tier: "STANDARD", price: 600000, color: "#3b82f6", seatingMode: "ASSIGNED", sortOrder: 3 },
    ],
    elements: [
      { id: "st_main", type: "stage", x: 300, y: 20, width: 400, height: 54, shape: "rect", label: "SÂN KHẤU CHÍNH" },
      { id: "dec_catwalk", type: "decor", decorKind: "aisle", x: 470, y: 74, width: 60, height: 140, label: "CATWALK" },
      { id: "blk_ga_l", type: "standing", x: 160, y: 95, width: 280, height: 150, label: "GA Trái", ticketTypeKey: "ga", codePrefix: "GAL", capacity: 250 },
      { id: "blk_ga_r", type: "standing", x: 560, y: 95, width: 280, height: 150, label: "GA Phải", ticketTypeKey: "ga", codePrefix: "GAR", capacity: 250 },
      { id: "blk_vip", type: "grid", x: 250, y: 275, label: "Khu VIP", ticketTypeKey: "vip", codePrefix: "VIP", rows: 5, seatsPerRow: 28, aisleAfter: [14] },
      { id: "blk_std", type: "grid", x: 190, y: 390, label: "Khu Standard", ticketTypeKey: "std", codePrefix: "STD", rows: 8, seatsPerRow: 34, aisleAfter: [11, 23] },
    ],
  },
  THEATER_HALL: {
    presetType: "THEATER_HALL",
    label: "Rạp hát / Nhà hát",
    description: "Sân khấu cong + Sàn Orchestra cong + Lầu 1 Balcony",
    canvasWidth: 1000,
    canvasHeight: 640,
    suggestedTicketTypes: [
      { key: "orc", name: "Orchestra", tier: "VIP", price: 1800000, color: "#f59e0b", seatingMode: "ASSIGNED", sortOrder: 1 },
      { key: "bal", name: "Balcony", tier: "PREMIUM", price: 1000000, color: "#a855f7", seatingMode: "ASSIGNED", sortOrder: 2 },
    ],
    elements: [
      { id: "st_th", type: "stage", x: 290, y: 20, width: 420, height: 52, shape: "curved", label: "SÂN KHẤU NHÀ HÁT" },
      { id: "blk_orc", type: "curved_grid", x: 500, y: 0, label: "Orchestra", ticketTypeKey: "orc", codePrefix: "ORC", rows: 8, seatsPerRow: 20, innerRadius: 130, arcAngle: 86, rowSpacing: 20 },
      { id: "blk_bal", type: "curved_grid", x: 500, y: 0, label: "Balcony (Lầu 1)", ticketTypeKey: "bal", codePrefix: "BAL", rows: 7, seatsPerRow: 26, innerRadius: 340, arcAngle: 94, rowSpacing: 22 },
    ],
  },
  BANQUET_HALL: {
    presetType: "BANQUET_HALL",
    label: "Tiệc / Hội nghị dạng bàn",
    description: "Sân khấu + Bàn tròn VIP phía trước + Bàn tiêu chuẩn phía sau",
    canvasWidth: 1000,
    canvasHeight: 640,
    suggestedTicketTypes: [
      { key: "vip_tbl", name: "Bàn VIP", tier: "VIP", price: 2500000, color: "#f59e0b", seatingMode: "ASSIGNED", sortOrder: 1 },
      { key: "std_tbl", name: "Bàn Tiêu chuẩn", tier: "STANDARD", price: 1200000, color: "#3b82f6", seatingMode: "ASSIGNED", sortOrder: 2 },
    ],
    elements: [
      { id: "st_bq", type: "stage", x: 310, y: 20, width: 380, height: 48, shape: "rect", label: "HEAD TABLE / SÂN KHẤU" },
      { id: "blk_t1", type: "table", x: 240, y: 175, shape: "round", seats: 8, radius: 28, label: "Bàn VIP 1", ticketTypeKey: "vip_tbl", codePrefix: "TV1" },
      { id: "blk_t2", type: "table", x: 500, y: 175, shape: "round", seats: 8, radius: 28, label: "Bàn VIP 2", ticketTypeKey: "vip_tbl", codePrefix: "TV2" },
      { id: "blk_t3", type: "table", x: 760, y: 175, shape: "round", seats: 8, radius: 28, label: "Bàn VIP 3", ticketTypeKey: "vip_tbl", codePrefix: "TV3" },
      { id: "blk_t4", type: "table", x: 200, y: 345, shape: "round", seats: 10, radius: 30, label: "Bàn 4", ticketTypeKey: "std_tbl", codePrefix: "T04" },
      { id: "blk_t5", type: "table", x: 400, y: 345, shape: "round", seats: 10, radius: 30, label: "Bàn 5", ticketTypeKey: "std_tbl", codePrefix: "T05" },
      { id: "blk_t6", type: "table", x: 600, y: 345, shape: "round", seats: 10, radius: 30, label: "Bàn 6", ticketTypeKey: "std_tbl", codePrefix: "T06" },
      { id: "blk_t7", type: "table", x: 800, y: 345, shape: "round", seats: 10, radius: 30, label: "Bàn 7", ticketTypeKey: "std_tbl", codePrefix: "T07" },
    ],
  },
  STADIUM: {
    presetType: "STADIUM",
    label: "Sân vận động / Thể thao",
    description: "Sân thi đấu ở giữa + 4 khán đài A/B/C/D với mức giá riêng",
    canvasWidth: 1000,
    canvasHeight: 640,
    suggestedTicketTypes: [
      { key: "kha", name: "Khán đài A (VIP)", tier: "VIP", price: 1500000, color: "#f59e0b", seatingMode: "ASSIGNED", sortOrder: 1 },
      { key: "khb", name: "Khán đài B", tier: "PREMIUM", price: 900000, color: "#a855f7", seatingMode: "ASSIGNED", sortOrder: 2 },
      { key: "khcd", name: "Khán đài C & D", tier: "STANDARD", price: 450000, color: "#3b82f6", seatingMode: "ASSIGNED", sortOrder: 3 },
    ],
    elements: [
      { id: "dec_field", type: "decor", decorKind: "field", x: 260, y: 185, width: 480, height: 270, label: "SÂN THI ĐẤU" },
      { id: "blk_a", type: "grid", x: 270, y: 30, label: "Khán đài A", ticketTypeKey: "kha", codePrefix: "KHA", rows: 8, seatsPerRow: 28, aisleAfter: [14] },
      { id: "blk_b", type: "grid", x: 270, y: 475, label: "Khán đài B", ticketTypeKey: "khb", codePrefix: "KHB", rows: 8, seatsPerRow: 28, aisleAfter: [14] },
      { id: "blk_c", type: "grid", x: 40, y: 195, label: "Khán đài C", ticketTypeKey: "khcd", codePrefix: "KHC", rows: 14, seatsPerRow: 11 },
      { id: "blk_d", type: "grid", x: 775, y: 195, label: "Khán đài D", ticketTypeKey: "khcd", codePrefix: "KHD", rows: 14, seatsPerRow: 11 },
    ],
  },
  AMPHITHEATER: {
    presetType: "AMPHITHEATER",
    label: "Nhà hát ngoài trời",
    description: "Bố cục bán nguyệt hướng tâm về sân khấu ngoài trời",
    canvasWidth: 1000,
    canvasHeight: 640,
    suggestedTicketTypes: [
      { key: "front", name: "Vòng trong", tier: "VIP", price: 1600000, color: "#f59e0b", seatingMode: "ASSIGNED", sortOrder: 1 },
      { key: "outer", name: "Vòng ngoài", tier: "STANDARD", price: 850000, color: "#3b82f6", seatingMode: "ASSIGNED", sortOrder: 2 },
    ],
    elements: [
      { id: "st_amp", type: "stage", x: 370, y: 20, width: 260, height: 50, shape: "curved", label: "SÂN KHẤU NGOÀI TRỜI" },
      { id: "blk_in", type: "curved_grid", x: 500, y: 35, label: "Vòng trong", ticketTypeKey: "front", codePrefix: "AMP1", rows: 6, seatsPerRow: 18, innerRadius: 115, arcAngle: 130, rowSpacing: 20 },
      { id: "blk_out", type: "curved_grid", x: 500, y: 35, label: "Vòng ngoài", ticketTypeKey: "outer", codePrefix: "AMP2", rows: 8, seatsPerRow: 28, innerRadius: 265, arcAngle: 140, rowSpacing: 22 },
    ],
  },
  BLANK: {
    presetType: "BLANK",
    label: "Canvas trống (Tự thiết kế)",
    description: "Tự thêm sân khấu, lưới ghế, ghế cong, bàn tròn, khu đứng",
    canvasWidth: 1000,
    canvasHeight: 640,
    suggestedTicketTypes: [
      { key: "vip", name: "VIP", tier: "VIP", price: 1500000, color: "#f59e0b", seatingMode: "ASSIGNED", sortOrder: 1 },
    ],
    elements: [
      { id: "st_blank", type: "stage", x: 340, y: 25, width: 320, height: 48, shape: "rect", label: "SÂN KHẤU" },
    ],
  },
};

export function buildPreset(preset: VenuePresetType): PresetBlueprint {
  return VENUE_PRESETS[preset];
}
