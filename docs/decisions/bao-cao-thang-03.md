# BAO-CAO-THANG-03

[← Sổ quyết định](../decisions.md)

**Cập nhật 23/12/2026:** mục 1, 2, 5 (cột Phát sinh, bảng bung, ghi chú) thay bằng một tờ, xem [`BAO-CAO-THANG-04`](bao-cao-thang-04.md). Phép cộng ra đúng Phát sinh còn nguyên.

## Quyết định

Báo cáo tháng (sổ web) trả lời thêm câu "tháng này mỗi khách đi bao nhiêu cont, ra bao nhiêu tiền". Bổ sung cho
[`BAO-CAO-THANG-01`](bao-cao-thang-01.md), vẫn chỉ xem. Trang không thành trang công nợ thứ hai: đã thu, còn nợ vẫn ở Tổng quan lọc
tháng ([`KHACH-THANG-02`](khach-thang-02.md)).

1. **Bảng theo khách có một cột tiền: "Phát sinh (đ)", viết đủ đồng.** Tiêu đề hai tầng: Khách · Loại · Số cont (Booking, Web) ·
   Cần xem · Phát sinh. Cuối bảng có dòng "Cộng N khách" (cont và tiền của các khách đang hiện). Số Phát sinh là của
   `get_month_customers`, cùng số Tổng quan lọc tháng và dòng Tổng tháng của Sổ khách. Phát sinh 0 hiện "–"; chủ hàng chưa có sổ web
   hiện "—" (không như 0).
2. **Không đặt cột Đã thu, Còn nợ.** Hai cột tiền cạnh nhau người dùng thấy rối, không biết đọc số nào. Ghi chú đầu trang có một câu
   nói Phát sinh gồm gì và link "Tổng quan tháng MM/YYYY" (`/dashboard-v7.html?thang=`) cho đã thu, còn nợ.
3. **Bung một khách ra đủ cột như Sổ khách:** Container · Ngày chuyến · Booking · Web · Đơn giá · Phụ phí · Thành tiền · Tình trạng.
   Đơn giá, phụ phí, thành tiền như dòng chuyến của `get_ledger`: giá bản mới nhất, thành tiền có VAT khi sổ tính VAT theo dòng, chỉ
   chuyến đã xác nhận có thành tiền. Dòng sổ gốc lấy như `_legacy_current`. Chưa có đơn giá hiện "Chưa có giá", chuyến chờ kiểm hiện
   "Chờ kiểm"; không hiện 0.
4. **Cuối bảng bung là phép cộng ra đúng số ở hàng khách:**
   - "Cộng N cont": chỉ cont có thành tiền và tính vào nợ tháng đang xem;
   - "Khoản khác: VAT, phí lẻ, điều chỉnh" = Phát sinh − tiền các cont (dấu + hoặc −; bằng 0 thì không hiện);
   - "Phát sinh tháng MM/YYYY".

   Cont chưa có giá, chờ kiểm, hay tính vào nợ tháng khác chỉ ghi số đếm cạnh dòng Cộng ("không cộng"). Thành tiền của cont tính vào
   nợ tháng khác vẫn hiện, chữ nhạt, rê chuột thấy tháng nợ.
5. **Dòng khớp ghi chữ nhạt "Khớp", không chip.** Chỉ chỗ cần xem có nền màu, để mắt dừng ở chỗ lệch.
6. **Không thêm cột Cont vào Tổng quan.** Đã phác ngày 12/12 rồi bỏ: Tổng quan trả lời tiền, Báo cáo tháng trả lời cont.
7. **Chuyến chưa tới ngày không phải chuyến thiếu (18/12/2026, [`AUDIT-UX-1217`](audit-ux-1217.md) mục 10).** Booking đi từ ngày mai trở
   đi mà web chưa ghi thì đếm ở "Chờ tới ngày", vẫn nằm trong "Web chưa có" nhưng không tính vào Cần xem và không báo đỏ. Bung một khách
   thì chuyến cần xem đứng đầu, rồi tới các chuyến khớp theo ngày.

## Ngày / nguồn

12/12/2026, chat. Người dùng hỏi web đã tính công nợ theo số lượng cont và theo tên khách chưa, rồi muốn thêm vào Báo cáo tháng.
Claude phác trên canvas thiết kế (dữ liệu giả):
- bản hai cột tiền (Phát sinh, Còn nợ của tháng): người dùng thấy lộn xộn, không biết đọc số nào;
- bản một cột Phát sinh và bản bốn cột như thanh tháng của sổ;
- Claude chỉ ra phần trùng với Tổng quan lọc tháng (tiền từng khách) và Nợ tháng (giá từng cont), phác thêm cột Cont cho Tổng quan.

Người dùng chọn giữ kiểu bung đủ cột như bản đầu và nói "Chốt, làm thật".

## Hiệu lực và giới hạn

ĐÃ CHỐT (người dùng, 12/12/2026): một cột Phát sinh, bung khách thấy giá từng cont, phép cộng cuối bảng bằng số ở hàng khách, bỏ cột
Cont ở Tổng quan. Chữ từng dòng và cách xử lý cont tính vào nợ tháng khác là ĐỀ XUẤT của Claude.

- Chỉ đọc. `get_trip_month` trả thêm tháng nợ, trạng thái, đơn giá, phụ phí, thành tiền của từng chuyến; cùng chữ ký, cùng quyền
  (migration `2026-12-12-v7-bao-cao-thang-gia.sql`). API đọc thêm `get_month_customers` (đã có bộ nhớ đọc). Không đổi luật tiền,
  luật ghép hay dữ liệu.
- Chỉ ở báo cáo sổ web (`compare: "web"`). Báo cáo Sheet (trước khi thôi Sheet sổ nợ) giữ cột "Tiền trên Sheet" như cũ.
- "Khoản khác" gom mọi phần Phát sinh không nằm ở dòng cont trong bảng: VAT tính trên tổng tháng, phí lẻ không container, điều chỉnh
  chuyến và tháng, chuyến có tháng nợ này mà ngày chuyến ngoài cửa sổ ±3 ngày hay không ghép vào khách, phần chênh của dòng sổ gốc
  (tháng trước khi lên web lấy phát sinh theo số Sheet tháng). Trang không tách thêm; muốn xem từng khoản thì mở sổ.
- ĐÃ TRIỂN KHAI trên `hao` 13/12/2026, ĐÃ KIỂM CHỨNG trên dữ liệu thật ([nhật ký](../deploys/2026-12-13-bao-cao-thang-gia.md)).
- CÒN MỞ: người dùng tự đi hết trang trên `hao`.

Spec: [`specs/v7-bao-cao-thang.md`](../../specs/v7-bao-cao-thang.md#tiền-theo-khách-bao-cao-thang-03).
