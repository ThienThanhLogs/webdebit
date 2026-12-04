# MAY-XOA-CHUYEN-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt: **chuyến máy lấy từ booking mà booking đã xóa hẳn dòng thì máy tự xóa chuyến trên web, không chờ người bấm "Xóa trên web".** Web chạy theo booking. Đây là đổi quy tắc tiền: xóa chuyến là bớt nợ, phiếu thu phân bổ lại như khi người xóa.

1. **Chuyến nào.** Đúng các chuyến Sổ khách đang báo "Sheet không còn dòng này" ([spec](../../specs/v7-sheet-removed-trips.md)): chuyến web lấy từ booking, chưa xóa, không bị loại, mà booking không còn dòng READY nào cùng container (lệch ≤ 3 ngày hoặc cùng booking). Chuyến booking chỉ sửa số container thì máy sửa container, không xóa ([`MAY-SUA-CONT-01`](may-sua-cont-01.md)).
2. **Chờ một giờ.** Máy chỉ xóa khi đã thấy chuyến mất ít nhất một giờ, liên tục qua các lượt (`REMOVE_AFTER_SECONDS`). Người cắt rồi dán lại dòng, hay sửa dòng làm hai bước, không bị xóa nhầm. Trong giờ đó Sổ khách báo "Máy tự xóa sau khoảng 1 giờ nếu booking vẫn không có; chuyến có thật thì bấm Giữ".
3. **Giữ thắng máy.** Chuyến người đã bấm "Giữ" thì máy không xóa (như nay: dòng booking liên quan đổi thì hỏi lại).
4. **Nghi lỗi nguồn thì không xóa gì.** Một lượt thấy hơn 5 chuyến mất ở mọi sổ (`REMOVE_MAX_PER_ROUND`) thì máy không xóa chuyến nào, ghi một dòng journal, để người xem. Chốt cũ vẫn giữ: một lượt chụp mất từ 10 dòng thì các dòng đó không bị coi là đã xóa trong 72 giờ (`tools/sheet_source_drop.py`).
5. **Cách xóa.** Bằng đúng lệnh xóa chuyến của người (`delete_trip`), Lịch sử ghi "Máy (theo Sheet)" và ảnh trước của chuyến. Tháng mở xóa thẳng; tháng khóa từ 10/2026 thì máy mở, xóa, khóa lại ([`MAY-KHOA-01`](may-khoa-01.md)); tháng khóa cũ hơn để người. Cùng cờ `trips` của `WEBDEBIT_AUTO_SHEET`. Trang Máy chạy hiện thẻ "Xóa chuyến booking đã bỏ".

Không đổi: luật nhận chuyến "Sheet không còn dòng này", nút Xóa trên web và Giữ, chuyến người gõ tay, dòng sổ gốc, chuyến bộ (CONT_BO). Không đổi DB, quyền, loại lệnh ghi.

## Thay thế

Vế "chỉ báo, không tự xóa theo Sheet; chuyến được báo vẫn tính nợ cho tới khi người nhập xóa" của [spec chuyến Sheet không còn dòng](../../specs/v7-sheet-removed-trips.md) và của [`MAY-SUA-CONT-01`](may-sua-cont-01.md) (đoạn "Không đổi").

## Vì sao

Người dùng: web phải chạy theo booking, không cần người duyệt lại trên web. Đo trên `hao` 4/12/2026: 475 chuyến máy lấy từ booking từ 10/2026, chỉ một chuyến từng bị báo "Sheet không còn dòng này" (ca sửa số container, đã dọn). Sự cố 2/12/2026 (tab tháng mới chưa vào nguồn, một lượt mất 63 dòng, người dùng xóa nhầm 16 chuyến thật) là lý do của mục 2 và 4: một giờ chờ và trần 5 chuyến chặn các ca mất ít dòng hơn chốt 10 dòng.

## Ngày / nguồn

4/12/2026, chat. Sau [`MAY-SUA-CONT-01`](may-sua-cont-01.md), Claude hỏi có cho máy tự xóa chuyến khi booking xóa hẳn dòng không (nêu là đổi quy tắc tiền); người dùng: "Cho máy tự xóa". Mục 2–4 (một giờ, Giữ thắng máy, trần 5 chuyến) là cách Claude đặt (ĐỀ XUẤT).

## Hiệu lực và giới hạn

ĐÃ CHỐT hướng. Chỉ đổi code app: `web/v7_inbox.py` (`_removal_due`, `_auto_removed`, `summarize` thêm `removed.trip_ids`), chữ báo ở Sổ khách, thẻ ở trang Máy chạy. Kiểm bằng dữ liệu giả: `tests/test_v7_inbox.py`. Lúc thấy mất lần đầu chỉ nhớ trong RAM: API khởi động lại (mỗi lần triển khai) thì đếm lại một giờ.
