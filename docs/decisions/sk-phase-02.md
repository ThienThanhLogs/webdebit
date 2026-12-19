# SK-PHASE-02

[← Sổ quyết định](../decisions.md)

## Quyết định

> Ba ý cảnh báo không khung vàng, dải tháng gạch chân và ít đường kẻ dọc đã thay ngày 20/12/2026, theo hướng B: [SK-PHASE-04](sk-phase-04.md) mục 8.

Người dùng chọn hướng thẩm mỹ **D · Refined Financial Workspace** cho Sổ khách: bản lai của ba hướng A, B, C ở [`16 · Art Direction`](../../livrables/phase-02-so-khach/16-art-direction.md). Không lấy nguyên hướng nào. **Chưa triển khai code.**

| Lấy gì | Từ |
|---|---|
| Cấu trúc component, mật độ, bảng dữ liệu, tổng kết tháng, nền xám nhạt | B |
| Chữ, màu, đầu sổ (gọn hơn), cảnh báo không khung vàng, dải tháng gạch chân, nút chính navy | A |
| Nhận diện HTH | C |

Cụ thể: menu trái navy giữ nguyên; ít đường kẻ dọc; không đóng khung từng icon; đầu bảng trung tính; Thành tiền nét 600, số đều cột; dòng 35px làm mốc.

Sáu điểm phải sửa (D01–D06): khoảng trống ở màn 1920; nhãn cảnh báo và tiêu đề dài; điện thoại dành quá nhiều chỗ cho cảnh báo; số thiếu giá, thiếu cước phải ghi **tạm tính** cạnh số, kể cả số nợ ở đầu sổ; thanh công cụ theo [SK-PHASE-00B](sk-phase-00b.md); chia cột theo ưu tiên nghiệp vụ, không dựa vào đổi phông.

Phase 03 được đổi bố cục và dựng ba phương án L1, L2, L3. Claude không tự chọn phương án thắng.

## Ngày / nguồn

19/12/2026, chat: "Đã review Phase 02. Chọn hướng lai D — Refined Financial Workspace.", kèm nhận xét ba hướng và đề bài Phase 03.

## Hiệu lực và giới hạn

ĐÃ CHỐT hướng D và sáu điểm phải sửa. CHƯA CODE, CHƯA TRIỂN KHAI. Chưa đổi phông đang chạy, chưa sửa CSP, chưa đổi token chung, chưa merge hay triển khai.

Bố cục, phông, cỡ số nợ và chữ trên thanh công cụ đã chốt cùng ngày ở [SK-PHASE-03](sk-phase-03.md). Bản so ba bố cục: [`18`](../../livrables/phase-03-so-khach/18-layout-exploration.md), [`19`](../../livrables/phase-03-so-khach/19-layout-comparison.html), [`20`](../../livrables/phase-03-so-khach/20-layout-evaluation.md).

Khi triển khai sẽ thay [SO-GON-08](so-gon-08.md) mục 2 (ba nhóm màu cột) và [CHUAN-GIAO-DIEN-01](chuan-giao-dien-01.md) mục 6 (bốn mức đậm). Bản thử Phase 03 còn dùng chữ trên thanh công cụ, khác [THANH-CHUYEN-01](thanh-chuyen-01.md) mục 1: đã chốt dùng chữ. Tới lúc đó các quyết định trên vẫn là hành vi đang chạy.
