# SK-PHASE-00B

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng duyệt phân tích Phase 00B của Sổ khách và trả lời sáu câu về tinh giản giao diện. Bản phân tích: [`11 · Simplification Proposal`](../../livrables/phase-00-so-khach/11-simplification-proposal.md). **Chưa triển khai code.**

1. **Cài đặt của sổ (Q8), duyệt một phần.** Bảng giá và cấu hình VAT vào menu của sổ. Trạng thái VAT vẫn phải nhận diện được khi cần. Làm mới booking là lệnh của toàn hệ thống nên **không** đặt trong menu của một khách.
2. **Việc cần xử lý (Q16), duyệt.** Gom thành một vùng theo ngữ cảnh. Ưu tiên việc ảnh hưởng đến tiền. Không tạo tổng đếm sai đơn vị. Không ép một dòng khi không đủ chỗ.
3. **Điều chỉnh cả tháng (Q17), duyệt.** Vào menu của dòng Cộng, có xem trước số trước và sau.
4. **Kiểu xem (Q18), không duyệt ba mức Gọn / Vừa đủ / Tất cả.** Giữ Đối soát và Chi tiết theo mục đích nghiệp vụ. Quản lý cột là một trục chức năng riêng. Cột phí trống theo Adaptive Column Visibility đã chốt ở [SK-PHASE-00](sk-phase-00.md) mục 4.
5. **Chọn nhiều dòng (Q19), chưa chốt.** So sánh ba phương án: ô tích thường trực, bấm số STT, ô tích theo ngữ cảnh. Kiểm thử với người nhập rồi mới quyết định. Tới lúc đó giữ như [NUT-XOA-DONG-02](nut-xoa-dong-02.md).
6. **Cột Hình thức (Q20).** Không để ô trống với ý nghĩa "Thu tiền". Được ẩn cả cột khi mọi phiếu cùng hình thức và ngữ cảnh đã rõ. Có từ hai hình thức trở lên thì hiện đầy đủ ở mọi dòng.

Số lượng component không phải KPI chính.

## Ví dụ cho mục 2

Đếm sai đơn vị: "10 việc" khi cộng 8 chuyến chưa có giá với 2 khoản phụ phí. Đúng: "8 chuyến chưa có giá · 2 phụ phí cần xem". Ví dụ là cách hiểu của Claude, số là giả.

## Ngày / nguồn

19/12/2026, chat: "Đã review Phase 00B. Chốt các quyết định như sau", kèm sáu câu trả lời ở trên.

## Hiệu lực và giới hạn

ĐÃ CHỐT hướng (mục 1–4, 6); mục 5 CÒN MỞ. CHƯA CODE, CHƯA TRIỂN KHAI. Chỗ đặt mới của Làm mới booking, cách nhận diện VAT và thứ tự việc trong vùng ở mục 2 chọn ở giai đoạn thiết kế.

Khi triển khai sẽ thay:
- [SO-GON-08](so-gon-08.md) mục 14, phần "+ Điều chỉnh cả tháng"; mục 25, phần cột Hình thức luôn hiện.
- [THANH-CHUYEN-01](thanh-chuyen-01.md) mục 2, phần bảng giá, VAT, làm mới nằm trên thanh bảng chuyến.
- [PS-O-KHAC-01](ps-o-khac-01.md) mục 5 và [DUYET-TAI-HANG-01](duyet-tai-hang-01.md) mục 3, phần dải báo riêng. Nút Duyệt vẫn ở hàng của chuyến.

Tới lúc đó các quyết định trên vẫn là hành vi đang chạy.
