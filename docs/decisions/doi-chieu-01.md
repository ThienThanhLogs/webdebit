# DOI-CHIEU-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Màn Báo cáo tháng đổi tên thành **Đối chiếu chuyến** (menu: "Đối chiếu") và chỉ trả lời hai câu hỏi, không phải bấm gì. Vẫn chỉ xem.

1. **Bên trái, Booking và web:** số chuyến booking, số chuyến web, số chuyến lệch, rồi danh sách từng chuyến lệch theo ngày: web chưa có, booking không có, lệch ngày, web không ghi ngày. Không lệch chuyến nào thì ghi "Khớp hết".
2. **Bên phải, Chưa có giá:** số chuyến và số khách, rồi từng khách còn bao nhiêu chuyến chưa có giá trên tổng số chuyến, nhiều nhất trước. "Mở sổ" vào thẳng các chuyến thiếu đơn giá của tháng đó ở Sổ khách.
3. **Bỏ khỏi màn này:** danh sách mọi chuyến kèm giá, phụ phí, thành tiền; STT khách; thu gọn, mở ra; ô tìm. Giá từng chuyến xem ở Sổ khách.
4. **Hai số phải giải thích được bằng danh sách:** web trừ booking luôn bằng số chuyến web dư (booking không có, web không ghi ngày) trừ số chuyến web chưa có. Hai số bằng nhau mà một chuyến thiếu, một chuyến dư thì vẫn hiện hai chuyến lệch.
5. **Chuyến không so được không tính vào số nào**, ghi ở một dòng "Chưa tính": booking chưa tới ngày, booking trước khi khách có sổ, chuyến web hàng nhập hay bán cước, chuyến web chờ so.
6. **Mỗi chuyến booking đếm một lần.** Web có hai chuyến cùng container gần một chuyến booking thì một chuyến khớp, chuyến kia là "Booking không có", kể cả khi chuyến khớp chưa có giá. Trước đây ca chưa có giá bị ghi là lệch ngày với chuyến booking đã khớp, nên chuyến booking đó đếm hai lần. Sửa ở lượt so mỗi giờ (`month_report`), nên tổng của bot cũng đúng theo. Phiên riêng review bắt được.
7. Chuyến web chưa có vẫn kèm lý do máy chưa đưa vào sổ và chỗ xử lý ([`BAO-CAO-THANG-02`](bao-cao-thang-02.md)), nay hiện sẵn, không phải lọc.

## Ngày / nguồn

30/12/2026, người dùng, chat. Người dùng hỏi đặt tên "Báo cáo tháng" có sai mục đích không, rồi nói: "mình chỉ dùng tab này để cross check số chuyến giữa sheet booking và web, và bao nhiêu chuyến chưa có giá". Claude đưa hai bản phác dữ liệu giả (A: theo khách, mỗi khách một dòng; B: theo câu hỏi, hai bên) kèm điều B bỏ đi. Người dùng: "ừa mình nghĩ nên thiết kế lại màn này luôn", rồi "Build sketch B".

## Hiệu lực và giới hạn

ĐÃ CHỐT (người dùng): bản phác B, gồm tên mới, hai bên, bỏ danh sách mọi chuyến kèm giá (mục 1 tới 3).

ĐÃ CHỐT (người dùng xem bản đã code, 30/12/2026: "OK, go live"): dòng "Chưa tính" (mục 5), lý do hiện sẵn dưới từng chuyến (mục 7), nhãn "Web không ghi ngày", "Mở sổ" lọc sẵn chuyến thiếu đơn giá.

- Thay bố cục của [`BAO-CAO-THANG-04`](bao-cao-thang-04.md). Còn nguyên: tháng theo ngày chuyến, cách ghép booking với web, mã lý do.
- Địa chỉ `/bao-cao-thang.html`, tên tệp và API giữ như cũ để link cũ còn chạy.
- Không đổi luật tiền, dữ liệu đã lưu hay điều kiện máy ghi. Không có migration. Phía máy chủ chỉ đổi mục 6; nhóm lệch ngày ở Máy chạy ([`KIEM-BOOKING-01`](kiem-booking-01.md)) giữ nguyên.
- Chưa làm: dòng booking không ghi ngày không nằm trong "Chưa tính" (xem ở Máy chạy); câu bot đếm cont theo khách vẫn dẫn về màn này dù màn không còn số cont từng khách.
- Triển khai tự động khi merge qua `Deploy hao`. Tên màn trong kỹ năng của Hermes web cần cài lại Hermes web mới có hiệu lực.

Spec: [`specs/v7-bao-cao-thang.md`](../../specs/v7-bao-cao-thang.md). Initiative: [BCT-001](../../product/initiatives/bct-001.md).
