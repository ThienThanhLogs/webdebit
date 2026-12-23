# MAY-XOA-CHUYEN-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt: **chuyến máy lấy từ booking mà booking đã xóa hẳn dòng thì máy tự xóa chuyến trên web, không chờ người bấm "Xóa trên web".** Web chạy theo booking. Đây là đổi quy tắc tiền: xóa chuyến là bớt nợ, phiếu thu phân bổ lại như khi người xóa.

1. **Chuyến nào.** Đúng các chuyến Sổ khách đang báo "Sheet không còn dòng này" ([spec](../../specs/v7-sheet-removed-trips.md)): chuyến web lấy từ booking, chưa xóa, không bị loại, chưa có tiền (từ 23/12/2026, mục bổ sung dưới), mà booking không còn dòng READY nào cùng container (lệch ≤ 3 ngày hoặc cùng booking). Chuyến booking chỉ sửa số container thì máy sửa container, không xóa ([`MAY-SUA-CONT-01`](may-sua-cont-01.md)).
2. **Chờ một giờ.** Máy chỉ xóa khi đã thấy chuyến mất ít nhất một giờ, liên tục qua các lượt (`REMOVE_AFTER_SECONDS`). Người cắt rồi dán lại dòng, hay sửa dòng làm hai bước, không bị xóa nhầm. Trong giờ đó Sổ khách báo "Máy tự xóa sau khoảng 1 giờ nếu booking vẫn không có; chuyến có thật thì bấm Giữ".
3. **Giữ thắng máy.** Chuyến người đã bấm "Giữ" thì máy không xóa (như nay: dòng booking liên quan đổi thì hỏi lại; từ [`BOOKING-GACH-01`](booking-gach-01.md) chuyến đã từng Giữ thì người trả lời, máy không tự xóa).
4. **Nghi lỗi nguồn thì không xóa gì.** Một lượt thấy hơn 5 chuyến mất ở mọi sổ (`REMOVE_MAX_PER_ROUND`) thì máy không xóa chuyến nào, ghi một dòng journal, để người xem. Chốt cũ vẫn giữ: một lượt chụp mất từ 10 dòng thì các dòng đó không bị coi là đã xóa trong 72 giờ (`tools/sheet_source_drop.py`).
5. **Cách xóa.** Bằng đúng lệnh xóa chuyến của người (`delete_trip`), Lịch sử ghi "Máy (theo Sheet)" và ảnh trước của chuyến. Tháng mở xóa thẳng; tháng khóa từ 10/2026 thì máy mở, xóa, khóa lại ([`MAY-KHOA-01`](may-khoa-01.md)); tháng khóa cũ hơn để người. Cùng cờ `trips` của `WEBDEBIT_AUTO_SHEET`. Trang Máy chạy hiện thẻ "Xóa chuyến booking đã bỏ".

Không đổi: luật nhận chuyến "Sheet không còn dòng này", nút Xóa trên web và Giữ, chuyến người gõ tay, dòng sổ gốc. Chuyến bộ (CONT_BO) vốn đứng ngoài; từ 12/12/2026 vào cùng luật này (mục dưới). Không đổi DB, quyền, loại lệnh ghi.

## Bổ sung 12/12/2026: chuyến bộ

Người dùng chốt: **booking bộ bỏ dòng thì máy cũng tự xóa chuyến bộ máy đã lấy từ booking bộ**, như chuyến biển. Đây vẫn là đổi quy tắc tiền.

Cách làm là ĐỀ XUẤT của Claude:

1. **Chuyến nào.** Chuyến web ghi chú "Chuyến bộ đồng bộ" (máy dán, hay người chọn sổ cho chuyến bộ), chưa xóa, không bị loại. Bị báo khi `road.json` không còn dòng nào cùng container, ngày cách không quá 3 ngày, ở bất kỳ chủ hàng nào. Dòng booking bộ không có số booking, nên chỉ container và ngày giữ chuyến lại.
2. **Báo và xóa chung đường chuyến biển.** Chuyến vào `sheet_sync.removed_items`: Sổ khách báo "Sheet không còn dòng này", có nút Giữ; máy chờ một giờ, trần 5 chuyến mỗi lượt cho cả biển lẫn bộ, cùng cờ `trips`.
3. **Chốt mất hàng loạt cho booking bộ.** Một lượt chụp `road.json` mất từ 10 dòng thì các dòng đó không bị coi là đã xóa trong 72 giờ (`tools/sheet_source_drop.py`, như bản chụp biển). Máy canh báo khi `road.json` còn chốt này.
4. **Thiếu hay hỏng `road.json` thì không báo chuyến bộ nào.**

Không đổi: [`MAY-SUA-CONT-01`](may-sua-cont-01.md) vẫn chỉ cho chuyến biển. Ca booking bộ gõ nhầm số container rồi sửa: máy dán chuyến số đúng như mọi chuyến bộ mới, chuyến số sai bị báo rồi xóa sau một giờ.

Ngày / nguồn: 12/12/2026, chat. Người dùng hỏi trên Báo cáo tháng vì sao một sổ đi bộ có chuyến "Booking không có". Claude tra ra một ca: booking bộ gõ thiếu một chữ số container rồi 5 phút sau sửa; máy giữ chuyến số sai vì luật này chưa xét chuyến bộ. Claude xóa tay chuyến đó ([nhật ký](../deploys/2026-12-12-xoa-chuyen-bo-thua-917.md)). Claude hỏi có cho máy tự xóa cả chuyến bộ không; người dùng: "Cho máy tự xóa". Đo trên `hao` trước khi lên (chỉ đọc, sau khi đã xóa chuyến đó): 282 chuyến bộ đồng bộ, không chuyến nào sẽ bị báo.

Hiệu lực: ĐÃ CHỐT hướng. Đổi code app:

- `web/v7_sheet_queue.py`: `removed_trips` có tham số `note`;
- `web/v7_api_sheet.py`: `road_removed`, nối vào `sheet_projection`;
- `tools/sheet_sync_runner.py`: `source_drop` cho `road.json`;
- `tools/v7_watchdog.py`: thêm báo `source_drop` của `road.json`.

Kiểm bằng dữ liệu giả ở các file `tests/test_v7_ledger_read_cost.py`, `tests/test_v7_road_queue.py`, `tests/test_sheet_sync_runner.py`, `tests/test_v7_watchdog.py`.

## Bổ sung 23/12/2026: chuyến có tiền luôn để người

Người dùng chốt: **chuyến đã có tiền thì máy không bao giờ tự xóa, kể cả khi booking xóa hẳn dòng.** Người chọn Xóa hay Giữ. Tới lúc đó chuyến vẫn tính nợ. Chuyến chưa có tiền vẫn theo mục 1–5. Áp cho cả chuyến biển lẫn chuyến bộ. Đây là đổi quy tắc tiền: trước đó máy xóa cả chuyến có giá.

Cách làm là ĐỀ XUẤT của Claude:

1. **Thế nào là có tiền:** như [`BOOKING-GACH-01`](booking-gach-01.md): một ô tiền bất kỳ, khoản phụ phí hay điều chỉnh của chuyến; số 0 cũng là đã ghi. Màn hỏi "Xóa hay giữ?"; nhãn "Sheet không còn dòng này" đổi thành "Booking đã xóa", dòng gạch là "Booking đã hủy" (người dùng chọn bản ngắn nhất, cùng ngày).
2. **Trần 5 chuyến của mục 4 vẫn đếm cả chuyến có tiền.** Trần đó để bắt lỗi nguồn: file hỏng làm mất 8 dòng, 6 chuyến có tiền, thì máy không được xóa 2 chuyến còn lại. Hệ quả: hơn 5 chuyến bị xóa dòng mà chưa ai trả lời thì máy cũng ngừng xóa cho tới khi có người trả lời; lúc đó nhãn của chuyến chưa có tiền vẫn ghi "Máy xóa sau khoảng 1 giờ".
3. **Booking chuyển chuyến sang khách khác** mà chuyến cũ đã có giá: chuyến cũ ở lại chờ người. Trong lúc đó dòng mới ở sổ kia báo "Container ở khách khác", nên không bị tính hai lần.
4. **Chuyến chờ người không giữ chân chuyến sau.** Cùng khách, cùng container, booking có dòng mới (cách hơn 3 ngày, số booking khác hay trống): dòng mới vẫn vào sổ, kể cả khi chuyến cũ đã được bấm Giữ, như với dòng bị gạch. Trước khi có luật này máy xóa chuyến cũ nên chuyến sau tự vào; giữ chuyến cũ mà chặn chuyến sau thì sổ thiếu một chuyến, không màn nào báo. Đổi lại, đối tác dời chính chuyến đó hơn 3 ngày mà số booking cũng đổi, hoặc không ghi số booking, thì sổ hiện cả hai cho tới khi người xóa chuyến cũ. Sổ không có bảng giá thì chuyến mới chưa có giá, nợ chưa đổi. **Sổ có bảng giá thì máy áp giá ngay cho chuyến mới, nên nợ tính cả hai tới lúc đó;** nhãn "Tính 2 lần?" không bắt được vì hai chuyến khác ngày, chỉ có nhãn "Booking đã xóa" ở chuyến cũ. Đã bấm Giữ chuyến cũ thì xóa chuyến mới không xong: dòng booking còn nên máy thêm lại; phải xóa chuyến cũ, hoặc sửa ngày nó theo booking. Đo trên `hao` cùng ngày (chỉ đọc): 752 chuyến máy lấy từ booking đều có số booking; máy từng áp giá ở 4 sổ. Hai lượt review riêng PR 1131 tìm ra; chiếu cả 260 sổ trên `hao` (chỉ đọc, 23/12/2026) thì chưa sổ nào đổi vì mục này.

Ngày / nguồn: 23/12/2026, chat. Hai lượt review riêng của BOOKING-GACH-01 cùng nêu: đối tác gạch dòng thì chuyến có tiền chờ người, nhưng dọn file xóa luôn dòng đó thì một giờ sau máy xóa cả chuyến lẫn tiền. Claude hỏi: "Should a trip with a price always wait for a person, even when the partner deletes the row?". Người dùng: "Always ask a person". Đo trên `hao` cùng ngày (chỉ đọc): máy đã tự xóa 8 chuyến từ trước tới nay, không chuyến nào có tiền.

## Thay thế

Vế "chỉ báo, không tự xóa theo Sheet; chuyến được báo vẫn tính nợ cho tới khi người nhập xóa" của [spec chuyến Sheet không còn dòng](../../specs/v7-sheet-removed-trips.md) và của [`MAY-SUA-CONT-01`](may-sua-cont-01.md) (đoạn "Không đổi").

## Vì sao

Người dùng: web phải chạy theo booking, không cần người duyệt lại trên web. Đo trên `hao` 4/12/2026: 475 chuyến máy lấy từ booking từ 10/2026, chỉ một chuyến từng bị báo "Sheet không còn dòng này" (ca sửa số container, đã dọn). Sự cố 2/12/2026 (tab tháng mới chưa vào nguồn, một lượt mất 63 dòng, người dùng xóa nhầm 16 chuyến thật) là lý do của mục 2 và 4: một giờ chờ và trần 5 chuyến chặn các ca mất ít dòng hơn chốt 10 dòng.

## Ngày / nguồn

4/12/2026, chat. Sau [`MAY-SUA-CONT-01`](may-sua-cont-01.md), Claude hỏi có cho máy tự xóa chuyến khi booking xóa hẳn dòng không (nêu là đổi quy tắc tiền); người dùng: "Cho máy tự xóa". Mục 2–4 (một giờ, Giữ thắng máy, trần 5 chuyến) là cách Claude đặt (ĐỀ XUẤT).

## Hiệu lực và giới hạn

**Cập nhật 23/12/2026:** dải báo ở đầu sổ thay bằng nút "Cần xử lý (n)" ([`SO-KHACH-MOT-TO-01`](so-khach-mot-to-01.md)); nút Xóa trên web và Giữ vẫn ở hàng của chuyến. Cùng ngày, người dùng chê hàng báo thứ hai dưới mỗi chuyến ("looks too messy"): nay chuyến chỉ có nhãn "Booking đã xóa" hoặc "Booking đã hủy" trên dòng của nó, bấm nhãn mới hiện Giữ chuyến và Xóa chuyến.

ĐÃ CHỐT hướng. Chỉ đổi code app: `web/v7_inbox.py` (`_removal_due`, `_auto_removed`, `summarize` thêm `removed.trip_ids`), chữ báo ở Sổ khách, thẻ ở trang Máy chạy. Kiểm bằng dữ liệu giả: `tests/test_v7_inbox.py`. Lúc thấy mất lần đầu chỉ nhớ trong RAM: API khởi động lại (mỗi lần triển khai) thì đếm lại một giờ.
