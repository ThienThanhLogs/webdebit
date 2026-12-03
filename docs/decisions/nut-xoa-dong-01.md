# NUT-XOA-DONG-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt ngày 3/12/2026 (chat, chọn trong hộp hỏi): **trên Sổ khách, nút xóa/hủy của từng dòng hiện khi rê chuột
hoặc đứng ở dòng, không còn ẩn sau số STT hay số tiền**; làm ngay như sửa lỗi dưới [`DONG-BANG-01`](dong-bang-01.md).

Bối cảnh: người dùng thấy "nhiều cái chưa ổn về UX UI cho các button ẩn, ví dụ bật lên để xóa". Claude rà bản chạy (dữ liệu
giả) và người dùng xác nhận cả bốn chỗ:

1. Số STT là nút xóa chuyến/dòng sổ gốc, không có chữ hay hình, chỉ có chú thích khi rê chuột.
2. Bấm số tiền thì xóa điều chỉnh cả tháng, xóa khoản thu sổ gốc, hay mở hộp hủy phiếu thu; cùng dòng phiếu, bấm ngày là sửa.
3. Nút chỉ hiện khi rê chuột: "+" tham chiếu không có chữ; trên màn cảm ứng không bao giờ thấy.
4. Ba kiểu hộp hỏi khác nhau (chữ, màu, nút) cho cùng việc xóa/hủy.

Cách làm do Claude đặt (ĐỀ XUẤT, trong phạm vi câu đã chốt):

1. **Thùng rác ở dòng.** Cùng hình với nút xóa chặng của Đội xe, viền mảnh, màu đỏ. Hiện khi rê chuột hoặc đứng (Tab) ở dòng:
   - bảng chuyến: ô STT đổi số thành thùng rác, ô chọn phụ phí đứng cạnh; cột STT rộng 40 → 56px cho vừa cả hai;
   - dòng điều chỉnh cả tháng: ô ở cột STT;
   - danh sách phiếu thu: cột cuối mới (phiếu web → hủy phiếu hoặc hủy cấn trừ; khoản thu sổ gốc → xóa hẳn).

   STT và số tiền thôi là nút. Tháng khóa vẫn không có nút xóa như cũ.
2. **Dòng đang rê có vạch trên dưới** màu nhấn, để thấy nút thuộc dòng nào mà không che màu các cột tiền.
3. **Màn không rê chuột được** (`hover: none`) luôn hiện thùng rác, nút "+ Tham chiếu" và ô chọn phụ phí.
4. **Một kiểu hộp hỏi** cho xóa dòng, xóa chuyến Sheet không còn và hủy phiếu: việc + đối tượng in đậm, câu hệ quả, ô lý do
   nếu là hủy phiếu, rồi "Thôi" (nhận tiêu điểm) trước và nút đỏ sau. Câu hệ quả giữ nguyên như trước.
5. **"+" tham chiếu thành "+ Tham chiếu"**, cùng chữ với ô của khung Ghi phiếu thu.

Không đổi: lệnh gửi máy chủ, quyền, ổ khóa tháng, quy tắc tiền. Hủy cấn trừ ở hai sổ giữ hộp riêng, chỉ đổi lối vào.

Thay vế "bấm ô số tiền" ở (1) của [`XOA-THU-GOC-01`](xoa-thu-goc-01.md) và [`XOA-DC-THANG-01`](xoa-dc-thang-01.md), và
lối "bấm STT để xóa" của [`NHAP-SHEET-01`](nhap-sheet-01.md).

## Trạng thái

THAY BỞI [`NUT-XOA-DONG-02`](nut-xoa-dong-02.md) cùng ngày 3/12/2026 ở phần nút (1)–(5): thùng rác hiện khi rê chuột và hộp
chèn dưới dòng thành nút ⋯ cuối dòng, ô tích đầu dòng và hộp giữa màn có số nợ trước → sau; "+ Tham chiếu" của dòng phiếu thu
thành mục "Thêm tham chiếu" trong ⋯. Giữ: STT và số tiền không là nút, một kiểu hộp hỏi cho mọi xóa/hủy.

ĐÃ CHỐT hướng 3/12/2026. ĐÃ TRIỂN KHAI: xem PR và lượt `Deploy hao`. ĐÃ KIỂM CHỨNG: test trình duyệt và ảnh chụp bản chạy dữ
liệu giả ở 1280×720.

CÒN MỞ:

- Hộp hỏi chưa ghi số nợ trước → sau: làm ở [`NUT-XOA-DONG-02`](nut-xoa-dong-02.md).
- Trang mẫu `so-khach-v7.html` (bản fixture, không chạy trên `hao`) vẫn lối cũ.
- Người dùng thật chưa đi lại luồng xóa/hủy trên bản mới.
