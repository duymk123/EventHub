"use client";
import { Eye, LayoutTemplate, MousePointerClick, Move, Plus, Save, Tags } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const STEPS = [
  {
    icon: LayoutTemplate,
    title: "Chọn một mẫu bố cục",
    body: "Ở cột trái, mục “Mẫu bố cục sự kiện (Preset)”, chọn mẫu gần với địa điểm của bạn (concert, nhà hát, tiệc/hội nghị, sân vận động...). Hệ thống dựng sẵn sân khấu, các khu ghế và hạng vé gợi ý. Chọn “Canvas trống” nếu muốn tự vẽ từ đầu.",
  },
  {
    icon: Tags,
    title: "Kiểm tra hạng vé",
    body: "Mục “Hạng vé” liệt kê các hạng vé, giá và số chỗ đang có. Bấm “Thêm hạng” để tạo hạng mới: nhập tên, giá, chọn màu và kiểu “Chọn ghế” (khách chọn từng ghế) hoặc “Vé đứng (GA)” (khách chỉ chọn số lượng). Bấm vào một hạng vé để tô sáng các khu thuộc hạng đó trên bản đồ.",
  },
  {
    icon: Plus,
    title: "Thêm khu mới (nếu cần)",
    body: "Bảng “+ Thêm Block” ở góc trái bản đồ có: Sân khấu, Sân/Decor (không bán vé), Lưới ghế, Ghế cong, Bàn tiệc và Khu đứng GA.",
  },
  {
    icon: MousePointerClick,
    title: "Bấm vào một khu để chỉnh",
    body: "Bấm vào khu bất kỳ trên bản đồ: bảng thuộc tính hiện ở góc phải. Tại đây bạn đổi tên khu, gắn khu vào hạng vé, đặt mã ghế (ví dụ VIP → ghế VIP-A01), kéo thanh trượt số hàng và số ghế mỗi hàng, chỉnh số ghế quanh bàn hoặc sức chứa khu đứng. Cũng có nút nhân bản và xóa khu.",
  },
  {
    icon: Move,
    title: "Sắp xếp trên bản đồ",
    body: "Kéo một khu để di chuyển. Kéo ô vuông trắng ở góc dưới phải để đổi kích thước. Với khu đứng, chọn hình “Đa giác kéo đỉnh” trong bảng thuộc tính rồi kéo các chấm đỉnh để đổi hình. Dùng nút kính lúp ở góc dưới phải bản đồ để phóng to, thu nhỏ; nút Hoàn tác/Làm lại trên thanh công cụ nếu lỡ tay.",
  },
  {
    icon: Eye,
    title: "Xem trước như khách hàng",
    body: "Bấm “Xem trước Khách hàng” để thấy đúng sơ đồ người mua sẽ thấy. Bấm “Quay lại chỉnh sửa” để tiếp tục sửa.",
  },
  {
    icon: Save,
    title: "Lưu",
    body: "Sự kiện mới: bấm “Xong”, sơ đồ được giữ lại và lưu cùng sự kiện khi bạn bấm “Lưu bản nháp”. Sự kiện đã có: bấm “Lưu sơ đồ” để lưu ngay. Mọi khu bán vé phải được gắn hạng vé trước khi lưu.",
  },
];

export function VenueGuide({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] overflow-y-auto bg-white text-[#16161d] sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Hướng dẫn thiết kế sơ đồ chỗ ngồi</DialogTitle>
          <DialogDescription className="text-[#5f5f6e]">
            Làm theo 7 bước dưới đây. Bạn có thể mở lại hướng dẫn bất cứ lúc nào bằng nút “Hướng dẫn” trên thanh công cụ.
          </DialogDescription>
        </DialogHeader>
        <ol className="space-y-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className="flex gap-3 rounded-xl border border-[#e5e5ec] bg-[#f7f7fa] p-3">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#7c3aed]/10 text-[#7c3aed]">
                <step.icon className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold">
                  {i + 1}. {step.title}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#5f5f6e]">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
          <strong>Lưu ý:</strong> khu đã có vé được giữ hoặc bán sẽ bị khóa (nhãn “Đã bán”): không xóa được, không đổi hạng vé và không giảm số hàng/ghế. Khi đã có vé bán thì cũng không đổi được mẫu bố cục.
        </div>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className="justify-self-end rounded-lg bg-[#7c3aed] px-4 py-2 text-sm font-semibold text-white transition-transform hover:bg-[#6d28d9] active:scale-95"
        >
          Đã hiểu
        </button>
      </DialogContent>
    </Dialog>
  );
}
