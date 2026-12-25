# NUT-XOA-DONG-02

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt ngày 3/12/2026 (chat "Chốt C", sau khi bấm thử ba phương án trên bản thiết kế): **trên Sổ khách, việc làm
với một dòng nằm ở nút ⋯ cuối dòng; việc làm với nhiều dòng bằng ô tích đầu dòng và thanh việc làm; xóa hay hủy đều hỏi
trong một hộp giữa màn có số nợ trước → sau do máy chủ tính thử.** Thay cách "thùng rác hiện khi rê chuột" và hộp hỏi chèn
dưới dòng của [`NUT-XOA-DONG-01`](nut-xoa-dong-01.md); người dùng chê bản đó "xấu và khó hiểu, chưa effective".

Cách làm (ĐỀ XUẤT trong phạm vi đã chốt, theo bản thiết kế C người dùng đã bấm thử):

1. **Nút ⋯ cuối mỗi dòng** luôn hiện, bấm mở danh sách việc của dòng đó:
   - chuyến web, dòng sổ gốc: "Thêm phụ phí" (khi dòng thêm được), "Xóa chuyến…" / "Xóa dòng…";
   - điều chỉnh cả tháng: "Xóa điều chỉnh…"; khoản thu sổ gốc: "Xóa khoản thu…";
   - phiếu thu web: "Thêm ghi chú" (khi chưa có; tên cũ "Thêm tham chiếu", đổi 19/12/2026 theo [SO-GON-08](so-gon-08.md) mục 30), "Hủy phiếu…" (mục ảnh chứng từ bỏ 19/12/2026, xem Sửa đổi); khoản cấn trừ: "Hủy cấn trừ…" mở hộp
     hai sổ có sẵn.
   - Tháng khóa: mục xóa vẫn có trong danh sách nhưng mờ, ghi "mở khóa tháng trước" (lệnh vẫn bị máy chủ chặn như cũ).
2. **Ô tích ở cột STT** luôn hiện trên dòng xóa được của tháng mở (chuyến web, dòng sổ gốc, điều chỉnh cả tháng). Tích một
   dòng trở lên thì thanh việc làm hiện ở đầu sổ: "Đã chọn N dòng · cộng X đ", "Thêm phụ phí cho K chuyến" (K là số chuyến
   thêm phụ phí được), "Xóa N dòng", "Bỏ chọn". Phiếu thu không có ô tích: hủy phiếu cần lý do riêng từng phiếu.
3. **Một hộp hỏi giữa màn** cho mọi xóa/hủy, một dòng hay nhiều dòng: tên việc, danh sách dòng (chuyến, ngày, số tiền), phần
   "Sau khi xóa" ghi Phát sinh, Khách trả, Còn nợ cuối tháng trước → sau của từng tháng đổi, và câu "Tháng sau trở đi tính
   lại từ số mới" khi có tháng sau. Dòng chưa tính vào nợ thì ghi số nợ không đổi. Hủy phiếu bắt buộc lý do. "Thôi" đứng
   trước và nhận tiêu điểm, nút đỏ đứng sau; nút đỏ chỉ bấm được khi đã có số tính thử.
4. **Số trước → sau do máy chủ tính thử**: chạy đúng lệnh xóa/hủy trong một khối con, đọc số tháng của sổ, rồi hoàn tác (cùng
   cách xem trước bảng giá, [`BANG-GIA-05`](bang-gia-05.md)). Không ghi gì: không sự kiện, không đổi phiên bản sổ. Lỗi của
   lệnh thật (tháng khóa, sổ vừa đổi) hiện ngay trong hộp, trước khi bấm.
5. **Xóa nhiều dòng là một lệnh**: tất cả cùng xóa hoặc không dòng nào (như thêm phụ phí cho nhiều chuyến). Mỗi dòng vẫn
   một sự kiện Lịch sử như khi xóa riêng. Tối đa 50 dòng một lần.

Không đổi: quy tắc tiền, quyền, ổ khóa tháng, cách lệnh xóa từng dòng tính lại nợ (phân bổ lại phiếu theo nợ cũ trước).
Hủy phiếu vẫn là lệnh một phiếu có lý do.

## Sửa đổi 19/12/2026: ảnh chứng từ chỉ còn một lối

⋯ của phiếu thu thôi có "Thêm ảnh chứng từ" / "Xem ảnh chứng từ". Kẹp giấy luôn hiện ngay cạnh ⋯, mở cùng khung xem ảnh và chọn file,
nên mục trong ⋯ là lối thứ hai cho đúng một việc. Người dùng chốt trong chat ("Làm cả bốn việc") sau bản kiểm kê Sổ khách 19/12/2026.

## Trạng thái

**Cập nhật 25/12/2026:** ⋯ của phiếu thu web chỉ còn "Chỉnh sửa" (một hộp cho mọi ô và ảnh) và "Hủy phiếu…"; "Đổi hình thức", "Thêm ghi chú", "Thêm ảnh chứng từ" vào hộp đó. Khoản cấn trừ hai sổ: "Đổi ngày", "Thêm ghi chú", "Thêm ảnh chứng từ", "Hủy cấn trừ…" ([`SUA-PHIEU-01`](sua-phieu-01.md)).

**Cập nhật 23/12/2026:** hộp hỏi gọi "Khách trả" là "Đã thu", "Còn nợ cuối tháng" là "Nợ cuối tháng" như ở sổ; "Thêm ảnh chứng từ" trở lại ⋯ của phiếu thu chưa có ảnh, kẹp giấy chỉ hiện ở phiếu đã có ảnh ([`SO-KHACH-MOT-TO-01`](so-khach-mot-to-01.md)).

ĐÃ CHỐT hướng 3/12/2026. Triển khai lên `hao` và kiểm chứng: ghi trong nhật ký triển khai ở `docs/deploys/` sau khi chạy
(migration theo mục NUT-XOA-DONG-02 của [runbook](../v7-deploy-runbook.md)).

CÒN MỞ:

- Người dùng thật chưa đi lại luồng xóa/hủy trên bản mới.
- Trang mẫu `so-khach-v7.html` (bản fixture, không chạy trên `hao`) vẫn lối cũ.
- Lịch sử theo từng dòng (mục "Xem lịch sử dòng" của bản thiết kế) chưa làm: Lịch sử vẫn là khung chung của sổ.
