# 03 · Feature Rationalization: Sổ khách

Phase 00, ngày 19/12/2026, code tại `main` `36698b90`. Mọi mục ở đây là **ĐỀ XUẤT**, chưa làm gì. Mã thành phần (A1, D12…) lấy từ [02 · Kiểm kê](02-feature-inventory.md), cách ghi `file:dòng` cũng vậy. Câu hỏi (Q1…) ở [06](06-open-questions.md).

## 1. Bảng tổng hợp vấn đề

Mức: **1** có thể làm sai tiền hoặc báo sai số cho khách · **2** làm chậm việc hằng ngày, sai phạm vi hoặc mất tin vào số · **3** lộn xộn, khó tìm. Cột Hỏi: mã câu cần PO trả lời; dấu – là làm được theo quy tắc đã có.

| # | Mức | Vấn đề | Chạm tới | Bằng chứng | Hướng xử lý | Hỏi |
|---|:-:|---|---|---|---|---|
| V1 | **1** | Booking ghi giá kèm phụ phí, ô ở Sổ khách chỉ điền đơn giá; ghi xong thì dòng nhắc phụ phí mất. Trang Việc cần làm của quản lý đã ghi kèm và cảnh báo khi sót | 94 chuyến đang chờ giá | `edit-ui:214-216`, `web/v7_sheet_queue.py:618-619`, `viec-can-lam.js:415-416` | Đưa bước xem lại có sẵn đó vào Sổ khách | Q1 |
| V2 | **1** | Lời nhắn gửi kèm debit note ghi tổng tiền mà không nói còn cont chưa có giá, nên khách nhận số thấp hơn nợ thật | 29 sổ đang có chuyến thiếu giá | `debit-note-v4.js:266-300`, `debit-ui:363-368`, `:434-440` | Vẫn không chặn xuất, đúng lựa chọn 12/11; chỉ nói rõ ở lời nhắn và màn xuất xong | Q2 |
| V3 | **1** | Tháng cũ ghi "Còn nợ cuối T…" mà không nói kỳ đó đã được trả | 223/346 tháng cũ, 90 sổ: số cuối kỳ còn dương nhưng riêng kỳ đó đã hết nợ | `month-ui:121-123` | Thêm số còn lại của riêng kỳ đến hiện tại, tách khỏi số dư lịch sử | Q3 |
| V4 | **1** | Điều chỉnh cả tháng: Enter là ghi, không thấy nợ trước → sau. Xóa dòng đó thì lại có | 6 khoản, 5 sổ | `edit-ui:451-452` so với `row-ask-ui:80-95` | Dùng chung hộp trước → sau | – |
| V5 | **1** | Đang xem T11, bấm VAT: hộp chọn sẵn T12 | 8 sổ có VAT | `vat-ui:36-41` so với `:110` | Mở đúng tháng đang xem | – |
| V6 | 2 | Nhập giá phải mở từng ô dù booking đã ghi sẵn số | 181/239 chuyến, 20 sổ | [01, mục 7](01-product-discovery.md#7-chuyến-nào-đang-chờ-người) | Cùng việc với V1 | Q1 |
| V7 | 2 | Cửa sổ thường chỉ thấy 3–6 dòng chuyến, phải kéo ngang | 13/13 sổ từ 8 chuyến | [01, mục 3](01-product-discovery.md#3-quy-mô-thật) | Ẩn cột phí trống ở mọi tháng | **Q4** |
| V8 | 2 | Cùng việc "thiếu giá", chấm trên ô tháng và nhãn trong tháng ra hai số khác nhau | 38/70 tháng, 22 sổ | `month-ui:92-98` so với `loc-ui:19-26` | Một luật đếm, tách việc hôm nay và dữ liệu cũ | – |
| V9 | 2 | Ghi phiếu xong mới thấy tiền trừ kỳ nào | 40/142 phiếu trừ từ hai kỳ | `entry-ui:317` | Hiện các kỳ ngay ở bước Xem lại | Q11 |
| V10 | 3 | Từ sổ một khách đổi được cột phí của **mọi sổ**, login nào cũng đổi được | 259 sổ, tiền không đổi | `cot-phi-menu:27`, `web/v7_role.py:29-31` | Giữ. Đã có nhãn phạm vi, hộp hỏi, Hoàn tác | Q5 |
| V11 | 2 | Chữ "Sheet" chỉ booking, bảng chi phí, tab công nợ cũ và thông tin công ty | 43 dòng booking | Nhóm G ở 02 | Gọi đúng tên nguồn | – |
| V12 | 2 | Hộp phụ phí nói "chia loại khác bảng chi phí" mà không nói loại nào | 1 cont hôm nay | `ps-ui:91-92` | Đặt số của sổ và của bảng cạnh nhau theo loại | Q6 |
| V13 | 2 | Debit note nhớ công ty, tài khoản trên từng máy; đổi máy là chọn lại | Không đo được | `debit-ui:161`, `:381` | Nhớ theo khách ở máy chủ | Q7 |
| V14 | 2 | Xuất debit note không để lại dấu: không biết đã gửi bản nào, số nào | Không đo được | Không có lệnh ghi nào trong `debit-ui` | Ghi vào Lịch sử mỗi lần xuất | Q7 |
| V15 | 2 | Sổ đã bật VAT, gõ tay thêm khoản VAT thì giao diện không hỏi lại | 8 sổ | `vat-ui:62-65` chỉ kiểm lúc đổi cài đặt | Hỏi ngay ở ô phí | – |
| V16 | 3 | Thanh "Chuyến trong tháng" có nút của bốn phạm vi, tách nhóm bằng chỗ đứng và một vạch, phạm vi không nói ra | Mọi sổ | `ui:349-362`, `month-ui:223-230` | Đưa nút của sổ và nút của cả web về đúng chỗ, giữ kiểu hình | Q8 |
| V17 | 3 | Bốn nhãn cho cùng một chuyện "booking có, sổ chưa có"; một nhãn còn ghi "Không cần làm gì" | 66 dòng | `trips-ui:191-215` | Gom thành một nhóm, mỗi dòng một lý do | Q13 |
| V18 | 3 | Ô bấm được mà không có dấu hiệu nào | Mọi sổ | [02, mục cuối](02-feature-inventory.md#những-thứ-không-có-dù-dễ-tưởng-là-có) | Thử với người thật trước khi thêm dấu | Q12 |
| V19 | 3 | Công thức có ở ô chuyến, không có ở dòng Cộng và Còn nợ cuối tháng | Mọi tháng | `cong-thuc-ui:7` | Mở rộng cùng kiểu | Q9 |
| V20 | 3 | Chú thích debit note bảo "Đổi ở Cài đặt sổ, mục VAT 8%"; trên màn không có chỗ nào mang tên đó | 8 sổ | `debit-ui:251` | Sửa chữ theo tên nút thật | – |
| V21 | 3 | 45 khoản thu sổ gốc không có ngày, máy chủ sửa được mà web chưa có nút | 45 khoản | `pay-ui:87-103` | Mở nút sửa ngày | Q10 |

## 2. Kết quả phân loại 119 thành phần

| Nhóm | Số | Thành phần |
|---|---:|---|
| **KEEP** | 104 | Mọi thành phần không nằm ở năm dòng dưới |
| **REMOVE** | 0 | Không đề xuất bỏ chức năng nào. Chỉ bỏ 3 kiểu chữ hoặc cách đếm (mục 4) |
| **MERGE** | 5 | D2, D8 (đếm thiếu giá) · G1, G3, G4 (booking có, sổ chưa có) |
| **MOVE** | 5 | H5, H7 (VAT, bảng giá) · H9, B7 (làm mới) · H10 (cấu hình debit note) |
| **HIDE** | 2 | F8 (chỉ cột phí trống) · G2 (chờ nguồn) |
| **AUTOMATE** | 3 | F4 (giá booking) · J7 (lời nhắn kèm debit note) · G5 (chỉ dòng đổi mã booking) |

> **Đính chính 19/12/2026.** Mục này chỉ xét *chức năng*, chưa xét có cần component riêng hay có cần hiện thường trực. Câu "không có thành phần thừa" vì vậy là kết luận vội. Đánh giá lại ở [07](07-interface-rationalization.md).

**Về chức năng, Sổ khách không có gì thừa.** Thành phần nào cũng trả lời một quyết định đã ghi hoặc một ca sai đã gặp. Chỗ rối nằm ở *phạm vi* (nút của cả sổ và cả web nằm trong thanh của một tháng), *cách đếm* (một việc hai số) và *chỗ chưa nhất quán* (có thao tác tiền được xem trước, có thao tác không). Nên sửa ba thứ đó trước, không cắt chức năng.

## 3. KEEP: giữ, và vì sao

| Nhóm | Lý do |
|---|---|
| A, B · khung và đầu sổ | Nợ hiện tại là số được hỏi nhiều nhất (J3). Cảng/bộ phân biệt hai sổ cùng khách |
| C · thanh việc | Mỗi dải là một loại việc khác nhau, và hôm nay không sổ nào có hai dải cùng lúc. Không cần gộp |
| D · tháng | Nợ đầu tháng + Phát sinh − Khách trả = Còn nợ là cách kế toán dò. Thêm V3, V4, không đổi phép tính |
| E, I · phiếu thu | Chia nhiều sổ và cấn trừ dùng rất ít, nhưng không có lối thay thế nào đúng tiền. Phiếu hủy phải còn vết |
| F · bảng chuyến | Thứ tự cột, dòng Cộng, STT là lựa chọn đã chốt. Mỗi nhãn là một ca thật: nghi trùng, đã loại, chưa trừ cước, giá lệch bảng |
| G6, G7 · booking đổi hoặc mất dòng | Đổi ngày là đổi tháng; máy sắp xóa chuyến thì người phải kịp giữ |
| H1–H4, H6, H8 · cấu hình | Cột của mọi sổ đổi ngay trên tiêu đề là lựa chọn của người dùng 4/12; menu đã chia phạm vi và hỏi trước (19/12). Hộp VAT và bảng giá đã có trước → sau |
| J · debit note | Giấy gửi khách. Sáu phép kiểm đang giữ đúng tổng |
| K · sửa sai | Hộp trước → sau là mẫu đúng, nên nhân rộng (V4) |
| L · điện thoại | Người dùng chốt: bảng chuyến chỉ để xem |

## 4. REMOVE: chỉ bỏ chữ và cách đếm

| Bỏ | Ảnh hưởng nghiệp vụ | Ngoại lệ | Thay bằng |
|---|---|---|---|
| Luật đếm riêng của chấm trên ô tháng (V8) | Không đổi tiền. Hết cảnh một việc hai số | Vẫn phải biết tháng nào còn việc | Cùng luật với nhãn trong tháng, và tách dòng sổ gốc thiếu giá thành "dữ liệu cũ" |
| Chữ "Sheet" ở mọi câu trong sổ (V11) | Không đổi tiền. Người nhập biết đúng file phải sửa | Dòng chép từ sổ cũ giữ chữ "Sổ gốc". Trang quản trị không đổi | "Booking", "Bảng chi phí", "Thông tin cty" |
| Chữ "Không cần làm gì" trong bảng chuyến (V17) | Không đổi tiền: chuyến chưa vào sổ nên chưa tính nợ | Người hỏi "cont này đâu" vẫn phải tìm ra | Gọn một dòng "n cont đang chờ nguồn", bấm mới bung |

## 5. MERGE

| Cụm | Hiện có | Gộp thành | Rủi ro và ngoại lệ |
|---|---|---|---|
| Thiếu giá | Chấm ở ô tháng (D2), nhãn trong tháng (D8). Thanh tô dòng (C13) và nhãn ở Đối soát (F20) vẫn giữ nhưng dùng cùng số | Một số duy nhất: chuyến web chưa giá là **việc hôm nay**; dòng sổ gốc thiếu giá là **dữ liệu cũ** | 245 dòng sổ gốc có Thành tiền đã nằm trong nợ: không được gộp im lặng thành "chưa tính" |
| Booking có, sổ chưa có | CHỜ DUYỆT (G1), KHÁC chưa nối (G3), CHƯA VÀO SỔ (G4), chờ nguồn (G2) | Một nhóm đặt sau các chuyến thật; mỗi dòng một lý do, nút Duyệt còn nguyên ở dòng duyệt được | Duyệt tại hàng là quyết định đã chốt ([DUYET-TAI-HANG-01](../../docs/decisions/duyet-tai-hang-01.md)): giữ. Máy so sổ dùng mã cont, hai chuyến cùng cont cách xa ngày không được gộp |

**Không gộp các đường thêm phụ phí.** Ô cột có tên, ô Khác, ⋯ của chuyến, tick nhiều chuyến, hộp trả lời bảng chi phí, tách theo bảng, dán cột: mỗi đường một ca thật, và đều đổ về cùng một danh sách khoản. Người dùng đã chốt cách này. Chỉ cần mọi đường cùng cho thấy Thành tiền trước → sau.

## 6. MOVE: về đúng phạm vi

| Dời | Từ | Sang | Ảnh hưởng | Ai còn làm được |
|---|---|---|---|---|
| Nút Làm mới và giờ cập nhật (H9, B7) | Thanh bảng chuyến | Đầu trang | Nút kéo booking cho cả web, không thuộc tháng đang xem | Mọi người |
| Bảng giá, VAT (H5, H7) | Thanh của tháng | Nhóm "cài đặt của sổ này" ở đầu sổ | Đặt một lần, áp cho mọi tháng sau. VAT phải nói rõ "từ tháng nào" | Mọi người như hiện nay |
| Cấu hình debit note (H10) | Trình duyệt của từng máy | Theo khách, ở máy chủ | Hai máy thấy cùng một tài khoản; Lịch sử ghi ai đổi | Mọi người |

## 7. HIDE: vẫn có, không đứng sẵn

| Ẩn | Hiện lại khi | Ảnh hưởng nếu sai |
|---|---|---|
| Cột phụ phí trống ở **tháng hiện tại** (V7) | Tháng có khoản ở cột đó, hoặc bấm con mắt | Người gõ phí thẳng vào cột phải bấm thêm một lần. **Trái lựa chọn 25/11/2026** ([SO-GON-07](../../docs/decisions/so-gon-07.md)), lúc đó lý do là gõ phí tại ô là đường nhập duy nhất. Số đo mới: 19 ngày chỉ 11 sổ gõ ô cột phí; tháng này 6/36 sổ có phí |
| Cont đang chờ nguồn (G2) | Bấm số đếm | Không ai thấy nếu bỏ luôn số, nên giữ số |

## 8. AUTOMATE: máy kiểm và điền sẵn, người bấm ghi

| Việc | Hôm nay | Đề xuất | Ranh giới đã chốt |
|---|---|---|---|
| Giá booking (F4, V1, V6) | Mở từng ô, phụ phí phải nhớ gõ riêng | Một bảng xem lại: giá và phụ phí booking đã điền sẵn, bỏ tick dòng không muốn, thấy tổng nợ trước → sau rồi mới ghi. Bước này đã chạy ở Việc cần làm (GIA-TUYEN-01), không phải làm mới phần nghiệp vụ | Booking chỉ gợi ý, người bấm ghi ([GIA-BOOKING-01](../../docs/decisions/gia-booking-01.md)). Chuyến booking đọc không ra số thì để trống |
| Lời nhắn kèm debit note (J7, V2) | Ghi số cont và tổng tiền | Khi còn cont chưa giá thì ghi "Tổng tạm tính" và "Đã tính 8/10 container · 2 chưa có giá", cả hai thứ tiếng. Không hứa gửi bổ sung | Không chặn xuất, không thêm ô xác nhận ([DEBIT-NOTE-03](../../docs/decisions/debit-note-03.md)) |
| Booking chỉ đổi mã (G5, Q14) | Bấm "Đã xem, hết báo" từng dòng | Ghi thẳng vào Lịch sử, không hỏi. Đổi ngày thì vẫn hỏi | Sổ giữ mã cũ, tiền không đổi ([BOOKING-EDIT-01](../../docs/decisions/booking-edit-01.md)) |

## 9. Kiểm MECE theo nhóm

Ở đây hiểu là: mỗi việc có đúng một chỗ, và không việc nào bị sót.

| Nhóm | Có trùng không | Có sót không |
|---|---|---|
| Số tiền đầu sổ và tháng | Không | **Sót:** kỳ cũ đã trả tới đâu (V3) |
| Phiếu thu | Không | **Sót:** kỳ nào được trừ, trước khi ghi (V9) |
| Điều chỉnh, hủy, xóa | Không | **Sót:** bước xem trước ở điều chỉnh tháng (V4) |
| Thiếu giá | **Trùng:** hai luật đếm (V8) | Không |
| Nhập giá | Không: năm đường, năm ca | **Sót:** phụ phí đi kèm giá booking (V1) |
| Booking chưa vào sổ | **Trùng:** bốn nhãn (V17) | Không |
| Cấu hình | Không | Không sót, nhưng **lẫn phạm vi:** V5, V16 |
| Debit note | Không | **Sót:** nhắc cont thiếu giá trong lời nhắn (V2), dấu vết đã gửi (V14) |

## 10. Thao tác tiền nào có bước xem trước

Chỗ không nhất quán rõ nhất. Nguyên tắc đề xuất: *gõ một ô thì ghi ngay; đổi nhiều ô một lúc, hoặc cộng trừ ngoài chuyến, thì xem trước*.

| Thao tác | Xem trước | Khớp nguyên tắc |
|---|---|---|
| Sửa một ô giá, một ô phí | Không, có hỏi khi số lạ | Có |
| Thêm một khoản phí trong khung chi tiết | Phép tính Thành tiền ngay trong khung | Có |
| Ghi phiếu thu | Tổng nợ trước → sau | Thiếu phần từng kỳ (V9) |
| Hủy phiếu, xóa chuyến, xóa dòng | Nợ trước → sau, phiếu cần lý do | Có |
| Điền giá theo bảng, áp lại giá mới, dán cột giá | Danh sách chuyến và phần tăng | Có |
| Đổi VAT | Trước → sau từng tháng | Có, nhưng mở sai tháng (V5) |
| Cấn trừ, chia một lần chuyển cho nhiều sổ | Hộp xác nhận | Có |
| **Thêm hoặc sửa điều chỉnh cả tháng** | **Không có** | **Không** (V4) |
| Thêm một khoản cho n chuyến | Liệt kê chuyến, không có tổng nợ trước → sau | Thiếu |

## 11. Chỗ đề xuất đụng quyết định đã chốt

| Đề xuất | Đụng tới | Cách xử lý |
|---|---|---|
| Ẩn cột phí trống ở tháng hiện tại | [SO-GON-07](../../docs/decisions/so-gon-07.md), người dùng chọn 25/11/2026 | Hỏi lại ở Q4, kèm số đo mới |
| Bảng giá, VAT, Làm mới rời thanh chuyến | [THANH-CHUYEN-01](../../docs/decisions/thanh-chuyen-01.md) mục 2, cách làm của Claude 19/12/2026 | Hỏi ở Q8. Kiểu nút hình (mục 1, người dùng chốt) giữ nguyên |
| Thấy kỳ được trừ trước khi ghi phiếu | [SO-GON-04](../../docs/decisions/so-gon-04.md) mục H5, người dùng chốt 31/10/2026: không thêm hàm đọc thử ở DB | Hỏi ở Q11. Từ đó tới nay máy chủ đã có cách tính thử cho xóa và hủy (`web/v7_api_tables.py:112`) |
| Gom dòng "chờ nguồn", bỏ chữ "Không cần làm gì" | [CHUYEN-KHONG-HOI-01](../../docs/decisions/chuyen-khong-hoi-01.md) mục 2 | Hỏi ở Q13 |
| Booking chỉ đổi mã thì không hỏi | [DUYET-TAI-HANG-01](../../docs/decisions/duyet-tai-hang-01.md) mục 4, 9/11/2026 | Hỏi ở Q14 |
| Debit note nhớ ở máy chủ | [DEBIT-NOTE-02](../../docs/decisions/debit-note-02.md): trình duyệt nhớ, không lưu máy chủ | Hỏi ở Q7 |

Không đề xuất đổi: thanh công cụ chỉ dùng hình, thứ tự cột, dòng Cộng, STT, chỗ "+ Điều chỉnh cả tháng", tháng trống chữ mờ, phiếu thu luôn mở ở máy tính, bỏ ba thẻ khách, bỏ trang Chưa giá, một bộ cột chung cho mọi sổ và ai cũng đổi được, debit note có gì xuất nấy, điện thoại chỉ xem.

## 12. Mười dấu hiệu cần soát

| Dấu hiệu | Kết quả | Chỗ |
|---|---|---|
| Redundant information | Ít | Nợ hiện tại trùng số với nợ cuối tháng mới nhất. Chấp nhận được: hai câu hỏi khác nhau |
| Duplicate functionality | Có | Đếm thiếu giá (V8), bốn nhãn booking (V17) |
| Feature clutter | Có | Khoảng 30 nút và link lúc mở sổ, bảy cột phí đa số trống (V7) |
| Unnecessary complexity | Có | Nút VAT nói một tháng, hộp VAT mở tháng khác (V5) |
| Inconsistent interaction | Có | Điều chỉnh tháng không xem trước (V4) |
| Excessive microcopy | Ít | Đã gọt nhiều đợt. Còn lại chữ sai tên: "Sheet" (V11), "Cài đặt sổ" (V20) |
| Poor discoverability | Có | Ô bấm được, chọn vùng để chép, bấm ô xem công thức (V18) |
| Cognitive overload | Có | Muốn đọc bảng phải kéo ngang và nhớ cột nào đang khuất (V7) |
| Mixed scopes | Có | Nút VAT, Bảng giá, Làm mới nằm trong thanh của tháng (V16); hộp VAT mở sai tháng (V5) |
| Unnecessary decisions | Có | Bấm "Đã xem" cho dòng chỉ đổi mã booking; chọn lại tài khoản debit note ở mỗi máy (V13) |
