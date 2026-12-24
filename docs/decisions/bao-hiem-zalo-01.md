# BAO-HIEM-ZALO-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt ngày 19/11/2026 theo đề xuất của Claude: giấy chứng nhận bảo hiểm hàng xuất gửi trong group Zalo là **nguồn phụ, không cộng tiền**, giống bảng PS ([`MAY-PS-01`](may-ps-01.md)). Web dùng giấy theo ba cách, không đổi tổng còn nợ của khách:

1. **Nhắc:** chuyến (booking + container) có giấy mà Sheet và web chưa có khoản bằng số giấy thì hiện "Bảo hiểm cần xem"; người nhập ghi số vào cột `BẢO HIỂM` của tab khách, máy đối soát đưa lên web như mọi phí Sheet.
2. **Phân loại:** chuyến có đúng một khoản Khác hoặc Phụ phí ban đầu bằng đúng số giấy, chưa có khoản Bảo hiểm, thì máy đổi loại khoản đó thành Bảo hiểm bằng `rewrite_trip_fees` (tổng giữ nguyên tới từng đồng); tháng khóa thì mở, ghi, khóa lại như [`MAY-KHOA-01`](may-khoa-01.md).
3. **Chứng cứ:** khoản Bảo hiểm khớp giấy có số giấy và nút mở PDF gốc.

Số so là **tổng có VAT** trên giấy (người dùng chốt 19/11/2026). Giấy thiếu booking, khớp nhiều chuyến, có nhiều container hoặc chưa qua kiểm phép cộng chỉ hiện cho người xem; không gắn giấy vào chuyến chỉ theo container và ngày ([`NEWTRIP-01`](newtrip-01.md)).

## Ngày / nguồn

19/11/2026, chat. Người dùng hỏi phí bảo hiểm đã được tự điền vào webdebit chưa. Claude kiểm: dự án `zalo-audit-viewer` ở máy có Zalo đã đọc được giấy thành `insurance-snapshot.json` (cập nhật 15 phút một lần) nhưng webdebit chưa đọc file này. Claude nêu ba vướng (Sheet có thể đã ghi bảo hiểm nên dễ tính trùng, mã chuyến cần booking mà một phần giấy không có, chưa chốt khách trả là ai). Người dùng trả lời "Viết spec". Claude viết spec kèm bốn câu Q1–Q4 có đề xuất; người dùng trả lời "Chốt theo đề xuất":

- Q1: chuyến thuộc sổ nào thì sổ đó trả, không so tên với người mua hay người được bảo hiểm.
- Q2: máy tự đổi loại Khác → Bảo hiểm khi bằng đúng số giấy, kể cả tháng khóa.
- Q3: đồng ý mở đường đẩy bản gọn và PDF từ máy có Zalo lên `hao`, làm như G5 của [Group Zalo trên web](../../specs/v7-zalo-group-web.md).
- Q4: việc web tự ghi tiền theo giấy sau khi chuyển hẳn để xét sau.

Lý do không cộng tiền: [`SONG-SONG-01`](song-song-01.md) và [`CHUYEN-HAN-01`](chuyen-han-01.md) giữ Sheet là sổ chính thức; [`MAY-DOI-SOAT-01`](may-doi-soat-01.md) đưa web về đúng tổng Sheet mỗi giờ, nên khoản web tự cộng sẽ thành lệch.

## Hiệu lực và giới hạn

ĐÃ CHỐT 19/11/2026. ĐÃ TRIỂN KHAI (hao, 19/11/2026): phía đọc (FinanceBullkk/webdebit#531) và đường đẩy giấy từ máy có Zalo ([nhật ký](../deploys/2026-11-19-bao-hiem-zalo.md)). ĐÃ KIỂM CHỨNG: hash bản gọn đúng, không tên hay mã số thuế trên `hao`, PDF mở được qua API, 16 giấy chia đủ vào sổ và Việc cần làm. Giao diện chưa làm; người dùng chưa đi luồng. Chi tiết, trạng thái từng giấy, tiêu chí và thứ tự PR ở [spec](../../specs/v7-bao-hiem-zalo.md). Hết hiệu lực khi chuyển hẳn khỏi Sheet; khi đó xét Q4.

**Điều chỉnh sau P0 (người dùng chốt 19/11/2026, chat).** Bước đo chỉ đọc trên `hao` cho thấy dòng sổ gốc không có booking, 3/16 giấy bị chặn chỉ vì cảnh báo `info:`, và chưa có ca nào để máy đổi loại. Người dùng chọn ba đề xuất:

1. Khớp theo container chỉ để gắn giấy khi đúng một chuyến có khoản Bảo hiểm bằng đúng số giấy; không ghi gì.
2. Chỉ cảnh báo không phải `info:` mới chặn.
3. Hoãn máy đổi loại (mục 2 ở trên): `CLASSIFY` hiện cho người đổi loại bằng nút sửa loại phí có sẵn; làm máy khi có ca thật.

Chi tiết ở [mục điều chỉnh của spec](../../specs/v7-bao-hiem-zalo.md#điều-chỉnh-sau-p0-đã-chốt-19112026).

**Q4 chốt 8/12/2026 (người dùng, chat).** Khi giao review job trên `hao`, người dùng ghi quy tắc đã chốt: chỉ thêm tổng phí có VAT khi booking và container khớp đúng một chuyến, chuyến chưa có phí Bảo hiểm và tháng đang mở; bỏ qua ca trùng, lệch hoặc mơ hồ. Lý do "không cộng tiền" ở trên hết hiệu lực: web đã là sổ chính thức ([`WEB-CHINH-01`](web-chinh-01.md)), thôi gõ Sheet và máy theo Sheet đã tắt từ 1/12/2026 ([nhật ký](../deploys/2026-12-01-tat-may-theo-sheet.md)). Job ghi dưới tên `zalo-insurance` bằng lệnh `add_trip_fees`, khóa chống lặp theo số giấy. ĐÃ TRIỂN KHAI (hao, 8/12/2026, chép tay, ngoài gói release). Đường chạy, điều kiện ghi, cách chịu lỗi và việc CÒN MỞ trước khi tắt task Windows `WebDebitInsuranceSync` ở [mục Q4 của spec](../../specs/v7-bao-hiem-zalo.md#q4-hao-tự-ghi-phí-bảo-hiểm-chốt-8122026).

**F2 chốt 8/12/2026 (người dùng, chat).** Sau review, người dùng chọn "Đọc thêm nhóm booking": extension Zalo Web trên `hao` đọc thêm nhóm Zalo có tin booking, để `hao` tự ghép booking như task Windows rồi mới tính chuyện tắt task đó. Luật ghi ở Q4 không đổi. `hao` chỉ lưu cặp container–booking tách từ tin, không lưu chữ tin. Zalo Web trên `hao` dùng cùng tài khoản với máy có Zalo, nên mỗi lần extension đọc, tin mới của nhóm hiện là đã xem trên tài khoản đó. Chi tiết ở [mục F2 của spec](../../specs/v7-bao-hiem-zalo.md#f2-hao-đọc-booking-từ-nhóm-zalo-giao-8122026).

**F3 giao 9/12/2026 (phiên rà việc tắt task Windows).** Máy canh có sẵn ([`CANH-BAO-01`](canh-bao-01.md#bổ-sung-9122026-job-giấy-bảo-hiểm-zalo)) báo email qua nhóm Zalo khi bộ tải, bộ đọc booking, bước nhập hay bước ghi phí đứng hoặc lỗi, cả ngày đêm. Một script trong crontab của `aohanh` chép file trạng thái của job ra chỗ máy canh đọc được; không nới quyền nhà `aohanh`. Câu báo chỉ có giờ, số đếm và trạng thái. Cùng ngày người dùng chọn "Tách check riêng": job báo về check email riêng, chưa có link thì vẫn đi chung check Zalo ([`CANH-BAO-01`](canh-bao-01.md#bổ-sung-9122026-check-riêng-cho-giấy-bảo-hiểm)). Chi tiết ở [mục F3 của spec](../../specs/v7-bao-hiem-zalo.md#f3-cảnh-báo-khi-job-đứng-giao-9122026). ĐÃ TRIỂN KHAI trên `hao` 9/12/2026: [nhật ký](../deploys/2026-12-09-canh-bao-bao-hiem-zalo-f3.md).

**Tắt task Windows và đường `msi` (9/12/2026, người dùng, chat).** Đủ (a) (b) (c) của F2, nhưng lần thử tắt task Windows đầu tiên phải bật lại: agent trên `msi` vẫn đẩy đè snapshot trên `hao` bằng bản cũ ([nhật ký](../deploys/2026-12-09-thu-tat-task-windows-bao-hiem-zalo.md)). Người dùng cho tắt đường đó ("Tắt đường MSI"); các lượt sau ổn thì task `WebDebitInsuranceSync` tắt (`Disable`, không xóa). Từ đó `hao` chạy một mình: tải giấy, đọc giấy, ghép booking, ghi phí. ĐÃ TRIỂN KHAI 9/12/2026: [nhật ký](../deploys/2026-12-09-tat-day-bao-hiem-msi.md).

**Sổ không thu bảo hiểm (16/12/2026, người dùng, chat).** Khách của sổ 149 có bảng công nợ Excel không tính bảo hiểm, còn web đã tự thêm 13 khoản theo giấy. Được hỏi có bỏ bảo hiểm ở sổ này không, cả các khoản đang có lẫn việc máy tự thêm, người dùng trả lời "Bỏ bảo hiểm". Từ đó sổ có mã trong `NO_CHARGE_BOOKS` (`web/v7_insurance_queue.py`) không được máy ghi phí và không hiện nhắc thiếu Bảo hiểm; các khoản máy đã ghi thì hủy. Sổ khác giữ nguyên Q4. Người nhập tự thêm phí Bảo hiểm ở sổ này thì khoản đó vẫn tính nợ và vẫn đối chiếu với giấy. Câu này thay Q1 cho riêng các sổ đó.

**F4 — kênh bot Zalo tải giấy (chốt 16/12/2026, người dùng, chat).** Zalo Web trên `hao` ngừng nhận tin từ 11/12/2026 vì kênh bot đăng nhập cùng nick. Claude nêu hai cách (bot tải luôn, hoặc nick Zalo thứ hai), người dùng chọn "Cho bot tải luôn". Kênh bot lấy đúng phạm vi đã duyệt ở F2: tệp PDF của nhóm bảo hiểm và cặp container–booking của nhóm booking, không lưu chữ tin. Luật ghi phí không đổi. Từ đó container `webdebit-zalo-web` thôi dùng. ĐÃ TRIỂN KHAI trên `hao` 16/12/2026 ([nhật ký](../deploys/2026-12-16-bao-hiem-zalo-chay-lai.md)). Chi tiết ở [mục F4 của spec](../../specs/v7-bao-hiem-zalo.md#f4-kênh-bot-zalo-tải-giấy-chốt-16122026).

**Đọc lại giấy trượt phép kiểm (24/12/2026, người dùng, chat: "Fix the reader").** Giấy scan đọc ở 200 dpi mà không qua phép kiểm của chính nó thì đọc lại một lần ở 300 dpi; chỉ nhận lần hai khi nó qua đủ phép kiểm và không trái lần đầu. Luật ghi phí không đổi. ĐÃ TRIỂN KHAI, ĐÃ KIỂM CHỨNG trên `hao` cùng ngày ([nhật ký](../deploys/2026-12-24-doc-lai-giay-bao-hiem.md)).

**Booking lấy từ số vận đơn (24/12/2026, người dùng, chat).** Một giấy đọc đủ số tiền nhưng nhóm Zalo không có booking của container đó, trong khi số vận đơn in trên giấy chính là booking của chuyến, thêm bốn chữ mã hãng ở đầu. Claude nêu luật "container trùng và số vận đơn là số booking của chuyến có thêm chữ ở đầu", nói rõ máy sẽ tự ghi phí cho giấy đó; người dùng trả lời "and also, add the rule". Giấy đó đã lưu và đã đạt nên job không tự đọc lại: khi triển khai, Claude chạy lại đúng một PDF đó bằng bản đã cài, rồi lượt ghi phí theo lịch mới ghi. Vẫn cần trùng cả container lẫn booking ở đúng một chuyến. Thêm một điều kiện giữ lại: container chỉ có một chuyến mà còn giấy đạt khác cùng container chưa ghép được thì máy không ghi, người xem chọn. Các điều kiện ghi phí khác không đổi. Số vận đơn chỉ khác booking ở chữ số cuối (COSCO) thì chưa nhận, chờ người dùng chọn. ĐÃ CHỐT, ĐÃ TRIỂN KHAI, ĐÃ KIỂM CHỨNG trên `hao` 25/12/2026 ([nhật ký](../deploys/2026-12-25-ghep-giay-theo-van-don.md)). Chi tiết và số đo ở [bước nhập của spec](../../specs/v7-bao-hiem-zalo.md#q4-hao-tự-ghi-phí-bảo-hiểm-chốt-8122026).

- [ ] Kiểm lại 2027-01-14: đếm phí Bảo hiểm máy ghi (người làm `zalo-insurance`) từ 24/12/2026 cho giấy không có booking từ Zalo, và có phí nào bị người sửa hay xóa không; có phí sai chuyến thì bỏ luật.

Không đổi DB, quyền hay luật phân bổ. `hao` chỉ nhận bản gọn của giấy (số giấy, container, booking, số tiền, ngày, trạng thái) và PDF, không nhận tên hay mã số thuế; từ F2 thêm cặp container–booking tách từ tin nhóm booking.
