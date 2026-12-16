# BO-KHOA-THANG-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt: **bỏ khóa tháng cho người dùng.** Tháng cũ sửa thẳng trên Sổ khách như tháng này. Khóa tháng chỉ còn chặn máy.

1. **Người:** Sổ khách không còn ổ khóa, câu hỏi "Mở khóa tháng…?" hay câu "mở khóa tháng trước". Sửa giá, phụ phí, ngày, container, xóa dòng, điều chỉnh, VAT, kết luận CHỜ KIỂM, duyệt chuyến Sheet ở mọi tháng đều ghi ngay.
2. **Giữ nguyên:** mọi lần sửa vào Lịch sử (ai, lúc nào, trước → sau); hủy phiếu bắt buộc lý do; phiếu thu phân bổ lại theo nợ cũ trước khi tiền tháng đổi.
3. **Máy vẫn bị khóa chặn** như trước. Lý do: máy tự điền giá theo bảng ở mọi tháng đang mở ([`BANG-GIA-06`](bang-gia-06.md)) và tự đổi giá khi lưu bảng ([`BANG-GIA-02`](bang-gia-02.md)); mở hết thì nợ tháng cũ có thể tự đổi mà không ai bấm. Các đường máy được mở, ghi, khóa lại ([`MAY-KHOA-01`](may-khoa-01.md), [`MAY-PS-01`](may-ps-01.md)) không đổi.
4. **Bảng giá với chuyến tháng cũ:** lưu bảng không tự đổi. Sổ báo số chuyến; người bấm "Áp lại giá mới" hoặc "Điền giá theo bảng" thì ghi được, không phải mở khóa.
5. **Cột phụ phí trống** ([`SO-GON-07`](so-gon-07.md)): tháng hiện tại hiện đủ cột, tháng cũ ẩn cột trống, có nút "Hiện N cột phí trống".

Thay: luật [khóa tháng 24/10/2026](khoa-thang-2026-10-24.md) phần người dùng; lựa chọn "Chỉ máy bỏ qua khóa" trong [`MAY-KHOA-01`](may-khoa-01.md); danh sách bốn ô chữ của [`KHOA-CHU-01`](khoa-chu-01.md) cho người; vế ổ khóa của [`V7-SO`](v7-so.md); câu hỏi trước khi khóa/mở H6 của [`SO-GON-04`](so-gon-04.md).

## Ngày / nguồn

16/12/2026, chat. Người dùng gửi ảnh dải "Mở khóa tháng 11/2026?" và nói cái mở khóa này người dùng không cần dùng. Claude đo trên `hao` (chỉ đọc): từ 30/11, tài khoản nhập liệu mở khóa 21 lần thì 20 lần sửa ngay sau đó. Ổ khóa không chặn lần sửa nào, chỉ thêm bước; bỏ nút mà giữ chặn thì người nhập mất đường sửa. Claude đề xuất bỏ cả chặn cho người, giữ cho máy, và nói rõ cái mất: gõ nhầm vào tháng cũ sẽ ghi luôn. Người dùng trả lời "Đồng ý, bỏ khóa".

## Cách làm

- Chốt chặn nằm ở một hàm DB, `sokhach._month_open`. Người làm là login web (có `@`, [`V7-ID`](v7-id.md)) thì đi qua; người làm là tên máy hay công cụ (`may-theo-sheet`, `may-theo-bang-gia`, `claude`…) thì vẫn nhận `MONTH_LOCKED` ở tháng khóa.
- Ba hàm khác đọc cờ khóa riêng nên sửa cùng: `set_customer_vat`, `get_ledger` (`editable`), `get_price_status`.
- Không mở rồi khóa lại ở phía sau, nên Lịch sử không thêm dòng mở/khóa nào; các dòng mở/khóa cũ vẫn đọc được.
- Lệnh `set_month_lock` và đường API giữ lại cho máy và công cụ. Không đổi bảng `month_state`, số dư, phân bổ hay quyền DB.

## Hiệu lực và giới hạn

ĐÃ CHỐT. Migration `2026-12-16-v7-nguoi-qua-khoa-thang.sql` (bốn hàm, có rollback), giao diện đi cùng release. Trạng thái triển khai ghi ở `docs/deploys/`.

- **Gõ nhầm vào tháng cũ ghi ngay**, không còn bước chặn. Tìm lại bằng Lịch sử của sổ.
- Tháng cũ mà người đã mở trước ngày này (43 cặp sổ và tháng, đo 16/12/2026) vẫn mở đối với máy, như trước. Không khóa lại hàng loạt.
- Công cụ chạy bằng tên `claude` vẫn phải mở khóa, ghi, khóa lại ở tháng cũ.
- Khóa tháng của Đội xe là luật riêng ([`CHI-PHI-XE-01`](chi-phi-xe-01.md)), không đổi.
