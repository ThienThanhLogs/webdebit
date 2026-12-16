# BANG-GIA-06

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt: **sổ có bảng giá thì máy tự điền giá theo bảng cho chuyến chưa có giá ở tháng đang mở, không phải bấm "Điền giá theo bảng" nữa.** Thay hàng "Chưa có giá: vẫn bấm" trong bảng của [`BANG-GIA-02`](bang-gia-02.md).

| Chuyến | Máy làm gì |
| --- | --- |
| Đã xác nhận, có container, chưa có đơn giá, tháng đang mở, bảng tra ra giá | **Tự điền** giá bảng (giá TT hay giá khách theo shipper như nút), phiếu thu phân bổ lại theo nợ cũ trước, ghi Lịch sử "Điền giá theo bảng", người làm "Máy (theo bảng giá)" |
| Chưa có giá, tháng khóa | Máy không đụng. Người bấm "Điền giá theo bảng" (không phải mở khóa từ 16/12/2026, [`BO-KHOA-THANG-01`](bo-khoa-thang-01.md)) |
| Chưa có giá, bảng không tra ra (ngoài ngày có giá, thiếu nơi đi, thiếu giá nhóm) | Để trống (không thành 0), ô vẫn hiện lý do |
| Chuyến chờ kiểm | Không đụng |
| Đã có giá (gõ tay, từ Sheet hay từ bảng) | Không đổi. Gõ tay vẫn thắng bảng; chuyến đang theo bảng vẫn tự đổi khi lưu bảng giá như `BANG-GIA-02` |

"Tháng đang mở" là tháng có ổ khóa mở lúc máy chạy: mặc định tháng hiện tại (giờ VN), cộng tháng người hoặc công cụ đã mở (ví dụ tháng 11 giữ mở tới 15/12/2026 ở sổ còn chuyến chưa giá, [`WEB-CHINH-01`](web-chinh-01.md)). Máy không mở tháng khóa.

## Ngày / nguồn

4/12/2026, chat. Người dùng gửi ảnh Sổ khách tháng 12 có dải "Điền giá theo bảng cho 1 chuyến" và hỏi "khi có giá từ bảng giá thì nó ko tự điền vô luôn dc hả?". Claude giải thích lý do cũ: lúc làm `BANG-GIA-02`, Sheet sổ nợ còn là sổ chính thức và máy tự chép giá Sheet ([`MAY-GIA-01`](may-gia-01.md)); từ 1/12/2026 máy chép giá Sheet đã tắt, còn chuyến booking vẫn tự vào sổ ở dạng chưa giá. Claude đề xuất tự điền ở tháng đang mở, tháng khóa vẫn bấm tay; người dùng trả lời "Chốt, làm đi".

## Cách làm (Claude, ĐỀ XUẤT)

- Máy chạy trong lượt nền của hộp việc (`web/v7_inbox.py`), ngay sau bước máy dán chuyến và ghi giá Sheet, nên chuyến máy vừa đưa từ booking vào sổ nhận giá bảng trong cùng lượt. Chuyến người thêm tay thì nhận ở lượt sau.
- Đi đúng lệnh của nút: `get_price_status` lấy chuyến `ready`, rồi `apply_price_table` (`web/v7_auto_price_table.py`). Server tra lại giá, không nhận giá từ máy; không đổi SQL, DB, quyền hay phân bổ.
- Chỉ gọi `get_price_status` cho sổ mà `get_ledger` vừa đọc có chuyến chưa giá ở tháng mở, hoặc sổ máy vừa dán chuyến.
- Mỗi lệnh tối đa 500 chuyến, mỗi sổ tối đa 4 lệnh một lượt. Khóa chống ghi trùng cố định theo (sổ, phiên bản, danh sách chuyến). Lỗi (người vừa sửa sổ, tháng vừa khóa) thì dừng sổ đó, lượt sau thử lại; chuyến đã ghi trước lỗi vẫn vào số "máy đã làm".
- Bật bằng `WEBDEBIT_AUTO_SHEET` có `table`, mặc định tắt; máy canh ([`CANH-BAO-01`](canh-bao-01.md)) coi `table` là cờ phải có. Tab Máy chạy hiện thẻ "Điền giá theo bảng"; chip Máy ở Việc cần làm đếm thêm "giá theo bảng giá".

## Hiệu lực và giới hạn

ĐÃ CHỐT chính sách. ĐÃ TRIỂN KHAI trên `hao` 4/12/2026 07:16 (cờ `table` bật, 18 chuyến ở 3 sổ được điền ở lượt đầu, tổng nợ tăng đúng bằng giá bảng của các chuyến đó; [nhật ký](../deploys/2026-12-04-may-dien-gia-bang.md)). Cái giá: bảng giá nhập sai thì nợ sai luôn mà không ai xem trước, cùng loại rủi ro `BANG-GIA-02` đã nhận khi lưu bảng giá. Dòng sổ gốc vẫn ngoài phạm vi bảng giá. Tiêu chí và hợp đồng API: [`specs/v7-bang-gia-hieu-luc.md`](../../specs/v7-bang-gia-hieu-luc.md).
