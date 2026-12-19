# 06 · Câu hỏi mở và quyết định cần Product Owner xác nhận

Phase 00, ngày 19/12/2026. Chưa câu nào ở đây được coi là đã chốt. Khi PO trả lời, câu trả lời ghi vào `docs/decisions/` theo cách làm của repo. Mã vấn đề (V1…) ở [03](03-feature-rationalization.md), luồng ở [04](04-user-flows.md). Con số tiền trong ví dụ là giả.

## 1. Tóm tắt: PO cần trả lời gì

| # | Câu hỏi | Khuyến nghị | Nếu chưa trả lời |
|---|---|---|---|
| **Q1** | Cho người nhập ghi một lần cả giá lẫn phụ phí booking, có bước xem lại? | **Có** | Vẫn gõ từng ô, phụ phí dễ sót |
| **Q2** | Lời nhắn debit note tự nói "còn n cont chưa có giá"? | **Có**, vẫn không chặn xuất | Khách nhận tổng thấp hơn nợ thật mà không biết |
| **Q3** | Tháng cũ ghi thêm "Đến nay đã trả hết" hoặc "còn …"? | **Có** | Dễ báo nợ một kỳ khách đã trả |
| **Q4** | Tháng hiện tại cũng ẩn cột phí trống? *Trái lựa chọn 25/11* | **Có** | Bảng vẫn phải kéo ngang |
| **Q11** | Biết phiếu trừ vào kỳ nào **trước** khi ghi? *Trái lựa chọn 31/10* | **Có** | Ghi xong mới biết, như hiện nay |
| Q8 | Gom Bảng giá, VAT về "Cài đặt sổ" ở đầu sổ? *Đổi thanh vừa làm 19/12* | Có, sau Q1–Q4 | Không sai tiền, chỉ khó hiểu phạm vi |
| Q13 | Gom dòng booking chưa vào sổ thành một nhóm cuối bảng? | Có | Dòng thật và dòng chờ vẫn lẫn |
| Q7 | Debit note nhớ công ty, tài khoản theo khách ở máy chủ, và ghi Lịch sử mỗi lần xuất? | Có | Đổi máy là chọn lại, không biết đã gửi bản nào |
| Q14 | Booking chỉ đổi mã thì tự ghi nhận, không hỏi? *Đụng lựa chọn 9/11* | Có | Vẫn phải bấm "Đã xem" |
| Q6 | Hộp phụ phí nói rõ loại nào khác? | Có, làm sau | 1 cont đang gặp |
| Q9 | Công thức cho dòng Cộng và Còn nợ cuối tháng? | Có, làm sau | Như hiện nay |
| Q10 | Nút sửa ngày khoản thu sổ gốc? | Chưa cần | 45 khoản không ngày, không ảnh hưởng nợ |
| Q5 | Giữ việc ai cũng đổi được cột của mọi sổ? | **Giữ** | Giữ như lựa chọn 4/12 |
| Q15 | Hai PR gọt hình thức đang nháp (1098, 1100) làm gì? | Để yên tới khi chốt Q1–Q4 | Hai hướng sửa chồng nhau |
| Q12 | Cho thử với người nhập thật? | Có, 30 phút | Các giả thuyết vẫn là giả thuyết |

**Năm câu in đậm mã là đủ để sang giai đoạn sau.** Chúng chạm tiền, chạm số nói với khách, hoặc đổi bề ngang của bảng. Các câu còn lại chọn sau cũng không làm hỏng thiết kế.

---

## 2. Năm câu cần trước

### Q1 · Ghi một lần cả giá và phụ phí booking

**Hôm nay.** Booking ghi `38 + 1` (triệu). Ô giá trong sổ điền sẵn 38, còn 1 triệu phụ phí thì người nhập phải nhớ gõ ở cột khác. Ghi giá xong, dòng nhắc phụ phí biến mất.

| Số đo 19/12 | |
|---|---:|
| Chuyến chưa có giá | 239 |
| … có giá booking đọc được | 181, ở 20 sổ |
| … có kèm phụ phí | **94** |
| Sổ nhiều nhất | 55 chuyến, 52 có gợi ý |

| Cách | Được | Mất |
|---|---|---|
| **A. Một bảng xem lại trong sổ** (khuyến nghị) | Giá và phụ phí cùng hiện, bỏ tick dòng sai, thấy nợ trước → sau, ghi một lần | Người nhập ghi nhiều dòng một lúc, nên bước xem lại phải rõ |
| B. Giữ từng ô, nhưng ô ghi luôn cả phụ phí | Ít thay đổi nhất | Vẫn khoảng 104 lần Enter ở sổ 52 chuyến |
| C. Để như cũ | Không phải làm gì | Phụ phí vẫn dễ sót |

**Vì sao A làm được.** Trang Việc cần làm của quản lý đã có đúng bước này, kể cả câu nhắc "booking có phụ phí mà lệnh không kèm" (`viec-can-lam.js:415-440`). Không đổi luật: booking chỉ gợi ý, người bấm ghi ([GIA-BOOKING-01](../../docs/decisions/gia-booking-01.md)).

**Vì sao vẫn phải có người nhìn.** Trong 3.672 chuyến cũ đối chiếu được: 2.564 ghi tách đúng như booking, 831 dồn phụ phí vào đơn giá, 207 khác hẳn.

### Q2 · Lời nhắn debit note khi còn cont chưa có giá

**Hôm nay.** T12 có 10 cont, 2 cont chưa giá. Lời nhắn soạn sẵn ghi "10 container, tổng 400 triệu". Con số đó chỉ là tiền của 8 cont, và lời nhắn không nói vậy. Trong hộp có một dòng chữ nhắc người xuất; khách thì không thấy.

| Cách | Ý |
|---|---|
| **A. Lời nhắn tự thêm một câu** (khuyến nghị) | "…tổng 400 triệu. Còn 2 container chưa có giá, sẽ gửi bổ sung." Có cả bản tiếng Trung. Không thêm bước nào |
| B. Hỏi lại trước khi xuất | Chắc hơn, thêm một bước |
| C. Chặn xuất | **Trái** lựa chọn 12/11 "bảng có gì xuất nấy" ([DEBIT-NOTE-03](../../docs/decisions/debit-note-03.md)). Không khuyến nghị |

Cần PO cho ý về câu chữ gửi khách.

### Q3 · Tháng cũ đã được trả chưa

**Hôm nay.** Mở T9 thấy "Còn nợ cuối T9 · 80 triệu". Khách đã trả đủ ở T10, nhưng T9 không nói.

| Số đo 19/12 | |
|---|---:|
| Tháng cũ mà cuối tháng còn nợ | 346, ở 117 sổ |
| … đến nay đã trả hết | 228 |
| … đã trả một phần | 43 |
| … chưa trả đồng nào | 75 |

**Khuyến nghị:** ngay dưới số đó ghi "Đến nay đã trả hết", hoặc "Đến nay còn 20 triệu". Máy chủ đã trả đủ dữ liệu theo tháng để suy ra; đã kiểm ở cả 259 sổ, tổng khớp nợ hiện tại. Không đổi phép tính nào.

### Q4 · Ẩn cột phụ phí trống ở tháng hiện tại

**Trái lựa chọn 25/11/2026** ([SO-GON-07](../../docs/decisions/so-gon-07.md)): khi đó PO chọn tháng hiện tại hiện đủ cột, vì gõ phí tại ô sắp thành đường nhập duy nhất.

| Số đo mới | |
|---|---|
| Sổ có phụ phí trong tháng 12 | 6/36 |
| Sổ có người gõ phí tại ô cột, 1–19/12 | 11 |
| Sổ phải kéo ngang ở cửa sổ 1265×560 | 13/13 sổ từ 8 chuyến. Ẩn cột trống thì còn 1/13 |

| Cách | Được | Mất |
|---|---|---|
| **A. Ẩn cột trống, con mắt mở lại** (khuyến nghị) | Hết kéo ngang ở gần như mọi sổ | Khoản đầu tiên của một loại phí phải bấm con mắt trước, hoặc gõ ở ô Khác |
| B. Giữ như 25/11 | Gõ thẳng vào mọi cột | Kéo ngang 280–384px mỗi lần dò |
| C. Ẩn, trừ cột sổ đó đã dùng 3 tháng gần đây | Gần như không mất gì | Luật khó giải thích hơn |

Nếu người nhập dùng màn rộng từ 1905px thì câu này không còn đáng kể: ở cỡ đó không sổ nào phải kéo.

### Q11 · Biết phiếu trừ vào kỳ nào trước khi ghi

**Trái lựa chọn 31/10/2026** ([SO-GON-04](../../docs/decisions/so-gon-04.md), mục H5): khi đó chọn hiện ngay *sau* khi ghi, để không phải thêm cách tính thử ở máy chủ.

**Vì sao hỏi lại.** 40/142 phiếu trừ từ hai kỳ trở lên, nhiều nhất 4 kỳ. Từ đó tới nay máy chủ đã có cách tính thử rồi hoàn tác cho việc xóa và hủy (`web/v7_api_tables.py:112`), nên làm cho phiếu thu là cùng một kiểu.

| Cách | Ý |
|---|---|
| **A. Bước Xem lại ghi "Trừ vào: T9 · 1,2 triệu, T10 · 1,3 triệu"** (khuyến nghị) | Chỉ để biết, không cho chọn kỳ. Nợ cũ trước vẫn là luật |
| B. Giữ như cũ | Ghi xong mới thấy; sai thì bấm Hủy phiếu vừa ghi |

---

## 3. Các câu chọn sau được

| # | Hôm nay | Khuyến nghị | Đụng quyết định |
|---|---|---|---|
| **Q5** | Ai cũng dời, ẩn được cột phí của cả 259 sổ. Có nhãn "Áp dụng cho mọi sổ", có hỏi, có Hoàn tác, tiền không đổi | Giữ. Chỉ xem lại nếu có người ẩn nhầm | [COT-PHU-PHI-02](../../docs/decisions/cot-phu-phi-02.md), 4/12: PO chọn mở cho mọi người |
| **Q6** | "Chia loại khác bảng chi phí" mà không nói loại nào | Đặt cạnh nhau: sổ ghi Neo 1 triệu, bảng chi phí ghi Phí điện 1 triệu. Cần máy chủ gửi thêm cách chia | Không |
| **Q7** | Công ty, tài khoản, nơi gửi nằm trong trình duyệt từng máy. Xuất xong không để lại dấu vết | Lưu theo khách ở máy chủ. Mỗi lần xuất ghi: ai, tháng, số cont, tổng tiền | [DEBIT-NOTE-02](../../docs/decisions/debit-note-02.md): trình duyệt nhớ, không lưu máy chủ |
| **Q8** | Bảng giá, VAT, Làm mới nằm trong thanh của một tháng | Bảng giá, VAT về "Cài đặt sổ" ở đầu sổ; Làm mới lên đầu trang. Vẫn là nút hình. Riêng việc hộp VAT mở sai tháng thì sửa được ngay, không cần chờ câu này | [THANH-CHUYEN-01](../../docs/decisions/thanh-chuyen-01.md) mục 2, cách làm của Claude ngày 19/12 |
| **Q9** | Bấm Thành tiền của chuyến thì thấy công thức; bấm dòng Cộng thì không | Cùng kiểu đó, nói rõ chuyến nào chưa tính | Không |
| **Q10** | 45 khoản thu sổ gốc không có ngày; máy chủ sửa được, web chưa có nút | Chưa cần nút. Nếu muốn sạch dữ liệu thì sửa một đợt | [NGAY-THU-GOC-01](../../docs/decisions/ngay-thu-goc-01.md) mục 5: cần thì giao thêm |
| **Q13** | 66 dòng booking chưa vào sổ, bốn nhãn khác nhau, nằm lẫn với chuyến thật | Một nhóm "Booking chưa vào sổ · n" sau các chuyến, mỗi dòng một lý do. Nút Duyệt giữ ở từng dòng | [DUYET-TAI-HANG-01](../../docs/decisions/duyet-tai-hang-01.md) giữ nguyên; đổi cách hiện ở [CHUYEN-KHONG-HOI-01](../../docs/decisions/chuyen-khong-hoi-01.md) mục 2 |
| **Q14** | 3/8 dòng "Booking đổi" chỉ đổi mã, tiền không đổi, vẫn phải bấm "Đã xem, hết báo" | Tự ghi vào Lịch sử. Đổi ngày thì vẫn hỏi | [DUYET-TAI-HANG-01](../../docs/decisions/duyet-tai-hang-01.md) mục 4, 9/11 |
| **Q15** | Hai PR nháp gọt màu, nhãn, chiều cao dòng đang chờ duyệt ảnh | Để yên. Q4, Q8, Q13 đổi đúng những chỗ hai PR đó đang gọt | Không |

## 4. Làm được ngay khi PO cho sửa code, không cần chọn gì

Các mục này chỉ làm đúng quy tắc đã có. Giai đoạn này **chưa làm**.

| Việc | Vấn đề |
|---|---|
| Hộp VAT mở đúng tháng đang xem | V5 |
| Thêm, sửa điều chỉnh cả tháng thấy nợ trước → sau rồi mới ghi | V4 |
| Chấm ở ô tháng và nhãn trong tháng dùng một luật đếm; dòng sổ gốc cũ đếm riêng | V8 |
| Gõ tay khoản VAT ở sổ đã bật VAT thì hỏi lại | V15 |
| "Sheet" đổi thành "Booking", "Bảng chi phí" ở đúng chỗ | V11 |
| Sửa chú thích trỏ tới "Cài đặt sổ" không có thật | V20 |

## 5. Phải hỏi người làm thật (Q12)

Không suy ra được từ code hay số đo. Mỗi câu kèm cái sẽ đổi nếu câu trả lời khác giả thuyết.

| Cần biết | Giả thuyết đang dùng | Nếu sai thì |
|---|---|---|
| Hai tài khoản ghi 463 việc tháng này là vai nào | Một người nhập công nợ, một người phụ | Xếp lại vai A và thứ tự ưu tiên |
| Người đòi nợ có mở Sổ khách không, để xem gì | Có, để xem nợ và tháng | Q3 bớt gấp |
| Người nhập dùng màn cỡ nào | Laptop, khung nhìn khoảng 1265×560 | Q4 không cần nữa nếu là màn lớn |
| Nút chỉ có hình có đoán được không | Đoán được sau vài lần | Thêm chữ ở vài nút, và phải hỏi lại lựa chọn 19/12 |
| Có biết bấm ô Thành tiền để xem công thức không | Không biết | Cần dấu hiệu bấm được (V18) |
| Vì sao 117 chuyến thiếu giá đã quá 7 ngày | Chờ khách chốt giá | Nếu là bỏ sót thì Q1 gấp hơn |
| Vì sao thêm 4 rồi xóa 3 điều chỉnh tháng ở một sổ | Ghi nhầm dấu hoặc đang thử | Nếu dùng thay cho sửa giá thì phải chỉ đúng chỗ sửa |
| 16 nhóm sổ trùng phần đầu tên có phải cùng khách không | Phải | Nếu phải và nhiều nhóm cùng nợ, cần một số gộp theo khách |

**Cách làm đề xuất:** ngồi cạnh người nhập 30 phút trên sổ thật, không hướng dẫn. Giao năm việc: tìm một cont, ghi giá ba chuyến, ghi một phiếu, trả lời "T10 khách còn nợ bao nhiêu", tải debit note. Ghi lại chỗ dừng tay và chỗ hỏi. Không cần phần mềm gì thêm.

**Không đo được vì web không ghi:** lượt xem, đổi tháng, mở Lịch sử, rê chú thích, số lần xuất debit note. Nếu PO muốn có số thì chỉ cần đếm vài thao tác, không ghi tên khách hay số tiền. Đây là việc mới, phải giao riêng.

## 6. Thứ tự đề xuất cho giai đoạn sau

```mermaid
flowchart LR
  A["1 · PO trả lời<br/>Q1, Q2, Q3, Q4, Q11"] --> B["2 · Ngồi cạnh người nhập<br/>30 phút"]
  B --> C["3 · Sửa chỗ có thể sai tiền<br/>V1–V5"]
  C --> D["4 · Bản bấm thử<br/>bảng gọn và Cài đặt sổ"]
  D --> E["5 · Phần còn lại<br/>Q6–Q10, Q13, Q14"]
```

**Điều kiện để coi giai đoạn này là xong:** PO trả lời năm câu ở mục 2, và không phản đối mục 4.

## 7. Giới hạn của bản phân tích này

- Một người phân tích, chưa quan sát người dùng nào.
- Số đo ghi lấy từ 19 ngày của một mùa thấp, hai người ghi. Ngày 18/12 thiếu 211 việc vì nhật ký trả tối đa 2.000 việc mỗi ngày.
- V1 và V2 là đường có thật trong code. Chưa chứng minh được đã từng có chuyến sót phụ phí hay khách nhận sai tổng.
- Mọi thao tác trên web thật đều là lệnh đọc. Không có dữ liệu nào bị đổi.
