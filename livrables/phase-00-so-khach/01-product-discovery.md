# 01 · Product Discovery: Sổ khách

Phase 00, ngày 19/12/2026, đọc code tại `main` `36698b90`. Giai đoạn này chỉ phân tích: không sửa code, CSS, không vẽ giao diện, không triển khai, không ghi dữ liệu thật. Mọi đề xuất trong bộ tài liệu là **ĐỀ XUẤT**, chờ Product Owner (PO) ở [06](06-open-questions.md).

Bộ tài liệu: **01 Discovery** · [02 Kiểm kê](02-feature-inventory.md) · [03 Rationalization](03-feature-rationalization.md) · [04 Luồng thao tác](04-user-flows.md) · [05 Kiến trúc thông tin](05-information-architecture.md) · [06 Câu hỏi mở](06-open-questions.md)

Phase 00B: [07 Đánh giá lại giao diện](07-interface-rationalization.md) · [08 Tải nhận thức](08-cognitive-load-audit.md) · [09 Cấp hiển thị](09-visibility-matrix.md) · [10 Diện tích màn](10-screen-real-estate.md) · [11 Phương án tinh giản](11-simplification-proposal.md)

Phase 01: [12 Xem các sản phẩm khác](../phase-01-so-khach/12-industry-benchmarking.md) · [13 Ma trận pattern](../phase-01-so-khach/13-design-pattern-matrix.md)

Phase 02: [14 Đo bốn sản phẩm tham khảo](../phase-02-so-khach/14-visual-design-benchmarking.md) · [15 Phần nhìn của HTH](../phase-02-so-khach/15-hth-visual-dna.md) · [16 Ba hướng A, B, C](../phase-02-so-khach/16-art-direction.md) · [17 Bản bấm được](../phase-02-so-khach/17-style-tiles.html)

Phase 03: [18 Ba bố cục](../phase-03-so-khach/18-layout-exploration.md) · [19 Bản bấm thử](../phase-03-so-khach/19-layout-comparison.html) · [20 Số đo](../phase-03-so-khach/20-layout-evaluation.md)

## 1. Kết luận chính

1. **Phần tính tiền đứng vững. Phần nặng nằm ở giao diện.** Cấu trúc sổ (một khách × một mặt hàng, theo tháng, trừ nợ cũ trước) khớp nghiệp vụ và đã có quyết định. Không có lý do đổi luật.
2. **Màn phục vụ ca hiếm trước ca thường.** Tháng điển hình có 4 chuyến và 1 phiếu, nhưng người dùng vào là gặp khoảng 30 nút, link và 7 cột phụ phí, đa số trống.
3. **Việc nhiều nhất là gõ giá**, gấp hơn ba lần việc ghi phiếu. Hiện 239 chuyến chưa có giá, 181 chuyến trong đó booking đã ghi sẵn số, và người nhập vẫn phải mở từng ô. Trang Việc cần làm ghi được cả loạt, nhưng chỉ quản lý vào được.
4. **Năm chỗ có thể ra sai tiền hoặc báo sai số cho khách** mà màn chưa chặn hoặc chưa nói rõ (bảng ở mục 8, chi tiết ở [03](03-feature-rationalization.md#1-bảng-tổng-hợp-vấn-đề)).
5. **Chưa biết gì về việc xem.** Web không ghi lượt xem, nên câu "màn nào, số nào được nhìn nhiều nhất" phải hỏi người dùng, không suy ra được.

## 2. Cách đọc tài liệu: ba mức chắc chắn

| Nhãn | Nghĩa |
|---|---|
| **ĐÃ XÁC MINH** | Đọc thấy trong code (`file:dòng`), đo trên web thật bằng lệnh chỉ đọc, hoặc có quyết định đã ghi |
| **GIẢ THUYẾT** | Suy ra từ dấu hiệu, chưa ai làm thật xác nhận |
| **CẦN TRẢ LỜI** | Không đo được, đã đưa sang [06](06-open-questions.md) |

### Nguồn đã dùng

| Nguồn | Phạm vi | Giới hạn |
|---|---|---|
| Code Sổ khách | Lõi và 25 phần giao diện `so-khach-v7-*-ui.js`, model, API, phân quyền | Phần nào đọc bằng tìm kiếm thì dẫn đúng dòng đã thấy |
| Quyết định, spec | Khoảng 45 quyết định liên quan trong [mục lục](../../docs/decisions.md), [quy tắc nghiệp vụ](../../docs/business-rules.md), [nền UX](../../docs/ux-nen-nguoi-dung.md), các bản audit 25/11 và 17/12 | |
| PR gần nhất | 1094 đến 1099 đọc bằng diff đã vào `main`; hai PR nháp 1098, 1100 chỉ xem phạm vi | |
| Web thật, 19/12/2026 | Trạng thái của cả 259 sổ; nhật ký ghi 1–19/12; đo màn ở 36 sổ có chuyến tháng này | Chỉ lệnh đọc, chỉ lấy số đếm. Nhật ký ngày 18/12 thiếu 211 việc vì máy chủ trả tối đa 2.000 việc một ngày |
| Bản thử dữ liệu giả | Đi hết kịch bản màn Sổ khách, kiểm riêng hộp VAT | Không chứng minh được phía máy chủ |
| Kiểm kê 19/12 của phiên trước | Số bước của luồng ghi phiếu, so sánh với phần mềm khác | Đo trước PR 1095–1099, đã đối chiếu lại phần còn đúng |

### Cách kiểm bộ tài liệu này

Mọi `file:dòng` được in ra và đối chiếu bằng script với code ở `36698b90`. Đã chạy `node scripts/check-doc-links.js`, `node scripts/check-business-rules.js`, `node scripts/check-secrets.js`: không lỗi. Năm sơ đồ đã dựng thử được.

## 3. Quy mô thật

ĐÃ XÁC MINH, web thật 19/12/2026 trừ dòng ghi khác.

| Chỉ số | Số đo | Ý nghĩa cho thiết kế |
|---|---|---|
| Sổ đang dùng | 259 | Không ai duyệt hết bằng tay: phải có lối tới đúng sổ |
| Sổ còn nợ / hết nợ / dư tiền | 61 / 196 / 2 | Ba phần tư số sổ mở ra là số 0 |
| Sổ có chuyến tháng 12 | 36 (301 chuyến) | Việc hằng ngày dồn vào một phần bảy số sổ |
| Chuyến một tháng của một sổ | giữa 4, p90 28, nhiều nhất 220 | Phải tốt cho cả bảng 4 dòng và bảng 220 dòng |
| Phiếu thu một tháng của một sổ | giữa 1, p90 3, nhiều nhất 30 | Danh sách phiếu thường ngắn |
| Số tháng của một sổ | giữa 3, p90 9, nhiều nhất 29 | Dải tháng thường ngắn |
| Mùa cao điểm (Sheet 2026) | 800–1.000 chuyến, 65–100 phiếu mỗi tháng | Tháng 12 đang là mùa thấp, không lấy làm mức trần |

**Màn của người nhập** (cửa sổ thấy được khoảng 1265×560, đo ở 13 sổ có từ 8 chuyến trở lên trong tháng):

| Lúc vừa mở sổ | Mặc định | Ẩn cột trống | Đối soát |
|---|---|---|---|
| Dòng chuyến đầu tiên cách đỉnh | 340px, tức 61% màn | 340px | 340px |
| Số dòng chuyến thấy được | 3–6 | 3–6 | 4–6 |
| Sổ phải kéo ngang | **13/13**, dư 280–384px | 1/13 | 0/13 |

Đo cả 36 sổ có chuyến tháng này: giữa 30 nút và link trong phần sổ (không tính ô bảng và menu trái), và cả 36 sổ đều phải kéo ngang ở kiểu mặc định. Màn rộng 1905px thì không sổ nào phải kéo.

## 4. Người dùng

Persona dựng từ [nền UX](../../docs/ux-nen-nguoi-dung.md), câu trả lời của PO và nhật ký ghi. **Chưa có buổi quan sát nào với người đang làm thật**, nên phần hành vi là GIẢ THUYẾT.

| | A. Người nhập công nợ | B. Người tra và trả lời khách | C. Sếp, quản lý | D. Người cấu hình |
|---|---|---|---|---|
| Vai trên web | người dùng hoặc quản lý | người dùng | quản lý | quản lý |
| Đã xác minh | 1–19/12: hai tài khoản ghi 463 việc, một tài khoản làm phần lớn | Có người mở xem mà không ghi (PO, 1/11) | Chỉ mở xem tổng nợ, ai nợ nhiều (PO, 1/11) | Phân loại mặt hàng 21 lần, 15 sổ; thêm cột phí riêng 4 sổ |
| Giả thuyết | Trên 40 tuổi, quen Excel, không đọc chữ nhỏ | Cần số trong vài giây khi đang nghe điện thoại | Vào Sổ khách từ Tổng quan để soi một khách | Trùng với A hoặc với chủ dự án |
| Cần trả lời | Hai tài khoản này là vai nào (Q12) | Người đòi nợ có mở Sổ khách không (Q12) | Có cần Sổ khách không | Ai được đổi cột của mọi sổ (Q5) |

**Quyền** (ĐÃ XÁC MINH): máy chủ chỉ chia hai vai, quản lý và người dùng. Trong Sổ khách hai vai ghi tiền như nhau, và người dùng cũng đổi được cột phí của **mọi sổ** (`web/v7_role.py:29-31` không chặn `/api/v7/fee-columns`). Menu chỉ ẩn lối sang trang danh mục (`so-khach-v7-cot-phi-menu.js:17`).

## 5. Jobs to Be Done

| # | Khi… | Tôi muốn… | Để… | Vai | Bằng chứng |
|---|---|---|---|---|---|
| J1 | có chuyến mới vào sổ | ghi giá và phụ phí nhanh mà không nhầm dòng | tháng đó tính đủ tiền | A | 140 lần ghi giá, 31 sổ, 13 ngày |
| J2 | khách chuyển tiền | ghi một lần và biết tiền trừ vào tháng nào | trả lời được khi khách hỏi | A | 41 phiếu, 30 sổ; 40/142 phiếu trừ từ hai kỳ trở lên |
| J3 | khách hoặc sếp hỏi "còn nợ bao nhiêu" | đọc đúng số hiện tại trong vài giây | không báo nhầm số của kỳ cũ | A, B, C | Không đo được lượt xem |
| J4 | cuối kỳ hoặc khi khách khiếu nại | dò từng container, từng khoản phí | chốt được chỗ lệch | A | 26 lần chọn khi lệch Sheet; 15 cont có câu hỏi phụ phí |
| J5 | cần gửi bảng kê | xuất debit note đúng tháng, đúng công ty, đúng tài khoản | khách đối chiếu và trả | A | Xuất file không ghi lại nên không đếm được |
| J6 | phát hiện ghi sai | sửa và thấy ngay số nợ đổi thế nào | yên tâm là đã đúng | A | 32/140 lần ghi giá là đổi số đã có; hủy 4 phiếu |
| J7 | khách có thỏa thuận riêng | đặt cách tính cho sổ này một lần | không phải nhớ từng chuyến | D, A | 8 sổ có VAT, 4 sổ có cột phí riêng, 1 sổ có Consignee |

## 6. Tác vụ, tần suất, rủi ro

Tần suất là số lần **người** ghi, 1–19/12/2026. Việc máy ghi không tính. Tháng 12 là mùa thấp và chỉ có hai người ghi, nên đây là tỷ lệ giữa các việc, không phải mức chuẩn.

### Tác vụ chính

| Tác vụ | Số lần | Sổ | Rủi ro tiền | Ghi chú |
|---|---:|---:|---|---|
| Ghi hoặc sửa đơn giá | 140 | 31 | **Cao**: vào thẳng số nợ | 108 lần ghi ô trống, 32 lần đổi số cũ |
| Ghi phụ phí tại ô, thêm khoản, xóa khoản | 50 + 34 + 16 | 12 | **Cao** | Ba đường, cùng một kết quả |
| Ghi phiếu thu | 41 | 30 | **Cao** | 105/142 phiếu trừ vào kỳ khác tháng thu |
| Xem tổng nợ, xem tháng, dò chuyến | không rõ | không rõ | **Cao** nếu đọc nhầm số | Web không ghi lượt xem |

### Tác vụ phụ

| Tác vụ | Số lần | Sổ | Rủi ro tiền |
|---|---:|---:|---|
| Đính ảnh chứng từ | 37 | 24 | Thấp: không đổi số |
| Chọn khi lệch booking | 26 | 10 | Trung bình: đổi ngày thì đổi tháng |
| Xóa chuyến, xóa dòng sổ gốc | 16 + 7 | 1 | **Cao**, có hộp xem trước |
| Sửa dòng sổ gốc | 14 | 7 | Trung bình |
| Hủy phiếu | 4 | 4 | **Cao**, bắt buộc lý do |
| Điều chỉnh cả tháng: thêm / xóa | 4 / 3 | 1 | **Cao**, thêm thì không có xem trước |
| Điền giá theo bảng | 2 | 2 | **Cao**, có xem trước |
| Sửa ngày, hình thức, ghi chú phiếu | 2 | 1 | Thấp |
| Debit note | không rõ | không rõ | **Cao**: là giấy gửi khách |

### Nhịp làm

Cùng một người, nghỉ quá 15 phút tính là đợt mới: 80 đợt. Nửa số đợt chỉ 3 việc trong 1 phút ở **một sổ**. Đợt dài (p90) 17 việc, 2 sổ, 11 phút. Người dùng vào một sổ, làm vài việc, rồi ra. Màn vì vậy phải nhanh ở cú mở đầu tiên, không phải ở phiên làm dài.

## 7. Chuyến nào đang chờ người

ĐÃ XÁC MINH, 19/12/2026.

| Việc chờ | Số | Sổ | Ghi chú |
|---|---:|---:|---|
| Chuyến chưa có giá | 239 | 29 | 230 ở tháng này. 117 chuyến đã quá 7 ngày |
| … booking đã ghi sẵn số | 181 | 20 | **94 gợi ý có kèm phụ phí** |
| Dòng sổ gốc gắn cờ thiếu giá | 245 | 22 | Dữ liệu cũ, đa số không phải việc của hôm nay |
| Chuyến booking chưa vào sổ | 31 | 10 | Máy tự thử lại mỗi giờ |
| Booking đổi sau khi vào sổ | 8 | 4 | 5 dòng đổi ngày, 3 dòng chỉ đổi mã booking |
| Dòng booking khác, chưa nối được chuyến nào | 13 | 4 | Nhãn "KHÁC" |
| Chờ tab trên Sheet | 16 | 10 | Nhãn ghi "Không cần làm gì" |
| Câu hỏi phụ phí | 15 | 10 | Một cont đúng ca "tổng đúng, khác loại" |
| Chuyến mới chờ duyệt | 6 | 4 | |
| Chờ kiểm, nghi trùng | 0 | 0 | Vẫn phải giữ: đây là chốt chặn trùng cont |

Các dải việc dưới đầu sổ không chồng nhau: 4 sổ có dải chuyến mới, 11 sổ có dải phụ phí, **không sổ nào có hai dải**. Chỗ này không cần làm lại.

## 8. Pain points

| # | Điều người dùng gặp | Bằng chứng | Mức |
|---|---|---|---|
| PP1 | Booking ghi giá kèm phụ phí, ô gợi ý chỉ điền đơn giá. Ghi xong thì dòng nhắc phụ phí mất | `so-khach-v7-trips-ui.js:147-148`, `so-khach-v7-edit-ui.js:214-216`, `web/v7_sheet_queue.py:618-619`. Trang Việc cần làm của quản lý có ghi kèm phụ phí và cảnh báo khi sót (`viec-can-lam.js:415`), Sổ khách thì không | Sai tiền |
| PP2 | Debit note xuất được khi còn chuyến chưa có giá, lời nhắn gửi khách vẫn ghi tổng tiền và không nhắc | `debit-note-v4.js:266-300` không có phép kiểm này; `so-khach-v7-debit-ui.js:365-368`, `:434-440`. Không chặn là lựa chọn của người dùng 12/11 ([DEBIT-NOTE-03](../../docs/decisions/debit-note-03.md)); lời nhắn thì chưa ai bàn | Báo sai số |
| PP3 | Đứng ở tháng cũ thấy "Còn nợ cuối T…" mà không biết đã được trả | 223/346 tháng cũ, ở 90 sổ: riêng kỳ đó đã hết nợ | Báo sai số |
| PP4 | Đang xem T11 bấm VAT, hộp chọn sẵn T12 trong khi nút ghi T11 | `so-khach-v7-vat-ui.js:36-41` so với `:110`; tái hiện trên bản thử | Sai phạm vi |
| PP5 | Điều chỉnh cả tháng bấm Enter là ghi, không thấy số nợ trước → sau; xóa thì lại có | `so-khach-v7-edit-ui.js:451-452`; trong 19 ngày có 4 lần thêm, 3 lần xóa, cùng một sổ | Sai tiền |
| PP6 | Mở sổ chỉ thấy 3–6 dòng chuyến và phải kéo ngang | Đo ở mục 3 | Chậm |
| PP7 | Gõ giá theo booking phải mở từng ô: 52 chuyến là khoảng 104 lần Enter | Sổ nhiều nhất thiếu 55, gợi ý được 52 | Chậm |
| PP8 | Cùng việc "thiếu giá" mà chip tháng và nhãn trong tháng ra hai số khác nhau | 38/70 tháng, 22 sổ; `so-khach-v7-month-ui.js:92-98` so với `so-khach-v7-loc-ui.js:19-26` | Mất tin |
| PP9 | Chữ "Sheet" chỉ bốn nguồn khác nhau | Mục kiểm kê [02, nhóm G](02-feature-inventory.md#g-việc-chờ-và-dòng-từ-nguồn-ngoài) | Khó hiểu |
| PP10 | Từ sổ một khách đổi được cột phí của mọi sổ | `so-khach-v7-cot-phi-menu.js:27`. Người dùng chọn mở cho mọi người 4/12 ([COT-PHU-PHI-02](../../docs/decisions/cot-phu-phi-02.md)); đã có hộp hỏi và Hoàn tác | Nhẹ |

PP1 và PP2 là đường có thật trong code. **Chưa đo được đã có lần nào xảy ra**: API không cho biết chuyến đã ghi giá có từng kèm phụ phí booking hay không, và web không lưu lần xuất debit note.

## 9. Edge cases phải giữ

Thiết kế mới nào cũng phải xử lý đủ danh sách này.

| Ca | Vì sao quan trọng | Có thật hôm nay |
|---|---|---|
| Chưa có giá khác với giá 0 | Ô trống không phải số 0; gộp lại là mất việc phải làm | 239 chuyến |
| Dòng sổ gốc thiếu đơn giá nhưng Sheet đã ghi Thành tiền | Vẫn nằm trong Phát sinh, chuyến web thì không | 245 dòng |
| Một phiếu trừ nhiều kỳ | Kỳ cũ đã trả hết mà phiếu nằm ở tháng sau | 40/142 phiếu, nhiều nhất 4 kỳ |
| Khách dư tiền | Số nợ âm, phần dư tự trừ vào chuyến mới | 2 sổ |
| Khoản thu sổ gốc | Không sửa được số, không có hình thức, có khoản ngày lệch tháng ghi sổ | 1.221 khoản, 230 sổ |
| Đổi ngày chuyến sang tháng khác | Đổi tiền của hai tháng | Có hỏi và có Hoàn tác |
| Trùng container | Không chặn cứng, đưa vào CHỜ KIỂM và không tính nợ | 0 lúc đo |
| Sổ có Cước tàu | Giá trọn gói, cước trừ ra, VAT tính trên phần còn lại | 1 sổ |
| VAT 8% theo mốc tháng | Đổi một lần là đổi mọi tháng sau | 8 sổ |
| Mất mạng giữa lúc ghi | Không được ghi hai lần | Có khóa chống trùng và Thử lại |
| Hai người cùng mở một sổ | Bản cũ không được đè bản mới | Có phiên bản sổ |
| Sổ 220 chuyến một tháng | Bảng dài, dòng Cộng phải còn thấy | 1 sổ |
| Sầu riêng thiếu cảng hay bộ | Cùng khách có hai sổ khác giá | Chữ nhắc màu nâu ở đầu sổ |

## 10. Điều còn chưa biết

Không suy đoán các điểm này thành dữ kiện:

1. Người ta **xem** gì và bao nhiêu lần: đổi tháng, mở Lịch sử, Đối soát, bấm công thức, rê chú thích.
2. Debit note xuất bao nhiêu lần, ai xuất, có xuất khi còn thiếu giá không.
3. Người nhập có hiểu các nút chỉ có hình không. Chưa thử với ai.
4. Vì sao 4 lần thêm điều chỉnh cả tháng đi kèm 3 lần xóa: ghi nhầm hay thử.
5. Vì sao 117 chuyến thiếu giá quá 7 ngày: chờ khách chốt giá, chờ bảng giá hay bỏ sót.
