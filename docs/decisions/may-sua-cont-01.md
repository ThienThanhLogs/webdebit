# MAY-SUA-CONT-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt: **booking sửa số container của một chuyến máy đã đưa vào sổ thì máy sửa ô container của chuyến đó theo booking, không thêm chuyến thứ hai, không cần người duyệt trên web.** Web chạy theo booking.

1. **Nhận ra "booking sửa container".** Ở một sổ, một dòng booking mới (chưa có chuyến) và một chuyến web do máy lấy từ booking mà booking không còn container của nó ([chuyến "Sheet không còn dòng này"](../../specs/v7-sheet-removed-trips.md)) là cùng một chuyến khi **cùng số booking** (khác rỗng; viết hoa, bỏ khoảng trắng) và **ngày lệch không quá 3 ngày**. Một booking chung nhiều container là thường, nên chỉ ghép khi mỗi bên có **đúng một** bên kia; hai dòng mới hoặc hai chuyến mất cùng booking thì giữ như cũ (chuyến mới vào sổ, chuyến kia hiện "Sheet không còn dòng này").
2. **Máy sửa.** Khi `WEBDEBIT_AUTO_SHEET` có `trips`, máy sửa ô container của chuyến cũ bằng đúng lệnh sửa ô của người (`edit_trip_info`), Lịch sử ghi "Máy (theo Sheet)" và container trước → sau. Tháng mở sửa thẳng; tháng khóa từ 10/2026 thì máy mở, sửa, khóa lại như [`MAY-KHOA-01`](may-khoa-01.md); tháng khóa cũ hơn để người. Việc này chạy trước bước đưa chuyến mới vào sổ của cùng lượt. Container mới trùng một chuyến khác thì chuyến vào CHỜ KIỂM như mọi lần sửa container.
3. **Trong lúc chờ máy** (hoặc khi cờ `trips` tắt), dòng là "cần xem" với lý do "Booking sửa số container của chuyến này"; chuyến cũ không còn bị báo "Sheet không còn dòng này".

Không đổi: tiền, giá, phụ phí, booking và ngày của chuyến (ngày lệch thì lượt sau là lệch ngày như cũ); luật ghép chuyến theo container; chuyến người gõ tay; chuyến bộ (CONT_BO); chuyến bị báo "Sheet không còn dòng này" mà không có dòng booking ghép được vẫn chỉ báo, máy không tự xóa (**sửa cùng ngày:** máy tự xóa sau một giờ theo [`MAY-XOA-CHUYEN-01`](may-xoa-chuyen-01.md)). Không đổi DB, quyền, loại lệnh ghi.

## Thay thế

Vế "giữ nguyên mã chuyến đã ghi, không sửa đè" của [`BOOKING-EDIT-01`](booking-edit-01.md), **chỉ cho số container** khi booking sửa như mục 1. Vế về tiền của quyết định đó giữ nguyên.

## Vì sao

Ca thật sáng 4/12/2026 (đọc Lịch sử trên `hao`, chỉ đọc): booking gõ nhầm một chữ số container (chữ số kiểm tra ISO 6346 sai), máy đưa chuyến vào sổ; ba phút sau booking sửa đúng số, máy thấy container mới và thêm chuyến thứ hai. Máy ghép chuyến theo container, còn tham chiếu nguồn trên chuyến đổi theo mỗi bản chụp nên không biết đó vẫn là dòng cũ. Báo cáo tháng hiện "Booking không có" cho chuyến số nhầm và sổ tính thừa một chuyến. Đo cùng ngày: 475 chuyến máy lấy từ booking từ 10/2026, đúng một chuyến bị báo "Sheet không còn dòng này" (chính ca này); 40 nhóm có cùng booking cùng ngày nhiều container, nên chỉ ghép theo booking là không đủ.

## Ngày / nguồn

4/12/2026, chat. Người dùng hỏi vì sao booking không có mà web có; Claude tra ra ca trên và đề xuất sửa máy đồng bộ; người dùng: "Sửa máy đồng bộ", rồi "máy có thể tự làm luôn ko, vì chúng ta phải theo web mà, ko cần người duyệt lại ở web nữa". Điều kiện ghép ở mục 1 là cách Claude đặt (ĐỀ XUẤT).

## Hiệu lực và giới hạn

ĐÃ CHỐT hướng (máy tự sửa, không cần người). Chỉ đổi code app: `web/v7_sheet_queue.py` (`_container_changes`), `web/v7_inbox.py` (`_auto_container`, đếm `container_fix`), nhãn ở Sổ khách, Việc cần làm, trang Máy chạy. Kiểm bằng dữ liệu giả: `tests/test_sheet_queue.py`, `tests/test_v7_inbox.py`. Chuyến thừa đã có trước bản này (ca 4/12) không tự hết: booking đã có chuyến khớp nên không còn dòng mới để ghép. Claude đã xóa tay chuyến thừa đó cùng ngày ([nhật ký](../deploys/2026-12-04-xoa-chuyen-trung-806.md)).
