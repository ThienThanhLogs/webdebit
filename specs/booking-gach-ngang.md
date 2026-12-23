# Dòng booking bị gạch ngang là chuyến đã hủy

Trạng thái: **ĐÃ CHỐT** quy tắc 23/12/2026 ([`BOOKING-GACH-01`](../docs/decisions/booking-gach-01.md)). Cách làm dưới đây là ĐỀ XUẤT của Claude. Đổi quy tắc tiền ở hai chỗ: máy thôi thêm chuyến của dòng bị gạch, và tự xóa chuyến của dòng đó khi chưa có tiền. Không đổi DB, quyền, loại lệnh ghi.

## Người dùng thấy gì

| | Bây giờ | Nên là |
| --- | --- | --- |
| Dòng bị gạch, chưa có trong sổ | Máy thêm vào sổ như chuyến thật | Không thêm |
| Dòng bị gạch, chuyến chưa có tiền | Không ai được báo; chuyến nằm lại trong sổ | Dòng chuyến có nhãn "Booking đã hủy"; bấm nhãn: "Máy xóa sau khoảng 1 giờ", hai việc Giữ chuyến và Xóa chuyến |
| Dòng bị gạch, chuyến đã có tiền | Không ai được báo; chuyến vẫn tính nợ | Nhãn "Booking đã hủy"; bấm nhãn: "Xóa hay giữ?", hai việc Giữ chuyến và Xóa chuyến |
| Cùng container ở sổ khách khác | Bị chặn vì "container ở khách khác" | Hết bị chặn sau khi chuyến đã gạch được xóa: máy tự đưa vào nếu chắc sổ, mặt hàng chưa khớp sổ thì hiện là chuyến mới chờ người duyệt |

Chuyến booking xóa hẳn dòng ([spec](v7-sheet-removed-trips.md)) báo cùng một cách, nhãn là "Booking đã xóa". Chuyến máy không tự xóa (có tiền, tháng nợ trước 10/2026, người từng Giữ) đều hỏi "Xóa hay giữ?"; lý do ở chú thích khi rê chuột.

**Chữ và bố cục (người dùng góp ý 23/12/2026: "shortest, however need better layout", rồi "looks too messy" khi thấy hàng báo thứ hai dưới mỗi chuyến; xem bản một dòng thì "looks right"):** mỗi chuyến vẫn đúng một dòng ([`SO-KHACH-MOT-TO-01`](../docs/decisions/so-khach-mot-to-01.md)), nền như dòng thường. Nhãn tím đứng đầu ô Tuyến, cùng dáng nhãn "Thiếu giá"; rê chuột đọc lý do và tuyến, bấm mở menu hai việc, đứng sẵn ở Giữ chuyến. Ô Tuyến hẹp thì nhãn thay chữ tuyến; đủ chỗ thì đứng cạnh nhau. Tiền không gạch, không làm mờ, vì chuyến vẫn tính nợ tới khi xóa. Điện thoại: nhãn dưới số container; chạm hàng, khung chi tiết có lý do và hai nút cao 44px.

Ở Việc cần làm, nhóm "Sheet đã xóa" đổi tên thành "Booking đã bỏ" vì nay gồm cả hai loại. Nếu giữ tên cũ, người mở Sheet ra vẫn thấy dòng đó và tưởng web sai.

## Đường đi của dữ liệu

1. `tools/booking_file_source.py`: thêm một lượt đọc định dạng (`spreadsheets.get`, chỉ ba cột, chỉ `strikethrough`). Lượt này đọc kèm chữ của cột Số cont và so với lượt đầu; lệch thì đọc lại tất cả, như hai lượt đang có.
2. `tools/webdebit_export_connector.py`: dòng bị gạch có `status` là `CANCELLED`, đặt trước bước tìm trùng, nên không làm dòng còn sống thành `DUPLICATE`.
3. `tools/sheet_source_drop.py`: dòng chuyển từ `READY` sang `CANCELLED` không phải dòng bị mất.
4. `web/v7_sheet_queue.py`: dòng `CANCELLED` không vào hàng chờ và không giữ chuyến lại. Chuyến chỉ còn dòng bị gạch vào `cancelled_items`, một danh sách **riêng** với `removed_items`, vì mọi chuyến trong `removed_items` sẽ bị máy xóa sau một giờ. Mỗi mục có `has_money` và `machine_deletes`.
5. `web/v7_api_sheet.py`: `sheet_sync.cancelled_items` gồm cả chuyến biển lẫn chuyến bộ; nút Giữ nhận cả hai danh sách.
6. `web/v7_inbox.py`: đếm chung vào nhóm `removed`, nhưng `trip_ids` (danh sách máy được xóa) chỉ gồm `removed_items` và mục có `machine_deletes`. Ngay trước khi xóa máy đọc lại sổ, nên vừa có người gõ giá thì thôi.
7. `web/v7_api_doixe.py`, `web/v7_month_missing.py`, `tools/v7_booking_check.py`: bỏ dòng `CANCELLED`.
8. `tools/zalo_bot/lookup.py`: bot nêu lý do `SOURCE_CANCELLED`.

Hàng chờ có thêm `row_books` (số dòng nguồn → các sổ tên chủ hàng dẫn tới), để ngoài dòng vì dấu vân của chuyến đã Giữ băm cả dòng.

`cancelled_items[]` có các trường của `removed_items[]`, thêm `has_money`, `machine_deletes`.

## Tiêu chí nghiệm thu

- [x] Đọc nguồn: dòng gạch đủ là `CANCELLED`; gạch một ô thì không; dòng còn sống cùng container cùng ngày vẫn `READY`; đổi gạch làm `sha256` đổi; file đổi giữa các lượt thì đọc lại; lượt đọc định dạng hỏng, hay cả câu trả lời không ghi định dạng, thì cả lượt hỏng (một tab trơn thì không).
- [x] Hàng chờ: dòng bị gạch không thành chuyến mới; chuyến của nó vào `cancelled_items`, không vào `removed_items`; còn dòng sống của sổ này thì không báo; dòng sống ghi khách khác chỉ thắng khi giống chuyến ít nhất bằng dòng bị gạch.
- [x] Giữ rồi dòng bị xóa hẳn: không báo lại, máy không xóa. Dòng khác cùng container đổi: hỏi lại, máy vẫn không xóa.
- [x] Chuyến của dòng bị gạch không giữ chân chuyến sau của cùng container; dòng bị gạch chỉ trùng container (mất ngày, lệch ngày) thì không mở đường cho chuyến mới.
- [x] Dòng bị gạch mất ngày hay đổi ngày: chuyến có tiền vẫn để người, không theo luật dòng bị xóa hẳn.
- [x] Chuyến bộ, và dòng mới chưa gắn sổ: tên chỉ để giữ chuyến hay hỏi người, không để máy xóa. Tên của sổ này hay cùng tên với dòng bị gạch thì giữ chuyến; tên khác, kể cả tên dẫn tới sổ khác, thì báo và để người.
- [x] Booking sửa số container ở dòng còn sống trong khi một dòng cũ cùng container bị gạch: sửa tại chỗ, không thêm chuyến thứ hai.
- [x] Bỏ từng phần của bản sửa (31 phần) thì phần nào cũng có test đỏ.
- [x] Một test đi cả đường từ bản chụp booking tới lệnh xóa: chỉ chuyến chưa có tiền bị xóa.
- [x] Máy tự xóa chuyến bị gạch chưa có tiền sau một giờ; không bao giờ nhận chuyến đã có tiền hay tháng nợ trước 10/2026.
- [x] Ca gốc bằng dữ liệu giả: khách A có chuyến của dòng bị gạch, khách B có dòng mới cùng container. Xóa chuyến ở A thì chuyến ở B thành "chuyến mới" (máy đưa vào khi chắc sổ, không thì chờ người duyệt).
- [x] Trình duyệt: nhãn và hai việc ở Sổ khách (máy tính, điện thoại), nhóm "Booking đã bỏ" ở Việc cần làm.
- [x] Chạy thử chỉ đọc trên file booking thật: số dòng bị gạch và số chuyến bị báo khớp số đếm trước khi làm (32 dòng; tối đa 5 chuyến). Chạy 23/12/2026 bằng code của nhánh: 32 dòng, 260 sổ, đúng 5 chuyến trong `cancelled_items`, không chuyến nào trong `removed_items`; lượt đọc định dạng thêm khoảng 1,4 giây và 9 MB cho hai nguồn.

## Hoàn tác

Revert PR. Bản chụp kế tiếp (15 phút) không còn `CANCELLED`; các chuyến người đã bấm Giữ vẫn được giữ.
