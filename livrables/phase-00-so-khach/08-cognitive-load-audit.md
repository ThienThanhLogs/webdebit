# 08 · Cognitive Load Audit: Sổ khách

Phase 00B, ngày 19/12/2026, code tại `main` `36698b90`. Mã thành phần (A1, D12…) ở [02](02-feature-inventory.md), phương án ở [11](11-simplification-proposal.md). Cập nhật cùng ngày theo [SK-PHASE-00B](../../docs/decisions/sk-phase-00b.md).

| Nhãn | Nghĩa ở tài liệu này |
|---|---|
| **DỮ KIỆN** | Đo trên 36 sổ có chuyến tháng 12 (chỉ xem), hoặc đếm trong code |
| **ƯỚC TÍNH** | Đếm theo luồng trên giấy, chưa quan sát người dùng |
| **ĐỀ XUẤT** | Con số sẽ ra nếu làm theo tài liệu 11 |

## 1. Kết luận

1. **Gánh nặng lớn nhất không nằm ở số nút, mà ở bảy điều màn hình không nói** và người dùng phải tự nhớ (mục 4). Sáu trong bảy hết khi làm Q1–Q4, sửa lỗi hộp VAT và dùng một luật đếm.
2. **Muốn biết "sổ này còn việc gì" phải nhìn năm chỗ**, và hai chỗ trong đó đếm khác nhau.
3. **Một dòng chuyến mang hai nút đứng sẵn.** Sổ 17 chuyến có 34 nút như vậy, nhiều hơn mọi nút còn lại của phần sổ cộng lại.
4. **Phần nhấn mạnh đang làm đúng:** cả màn chỉ có một nút đặc màu, "+ Ghi phiếu thu". Không cần thêm màu hay thêm cỡ chữ.

## 2. Tám chỉ số

Cỡ 1265×560, sổ trung vị (4 chuyến) trừ khi ghi khác.

| # | Chỉ số | Hôm nay | Theo phương án 11 | Nguồn |
|---|---|---:|---:|---|
| 1 | Quyết định phải đưa ra, việc nặng nhất (ghi giá booking cho 10 chuyến) | 20 | 11 | ƯỚC TÍNH, mục 3 |
| 2 | Nút và link cùng đứng sẵn, chưa tính ô bảng | 46 | 35 | DỮ KIỆN, cột phải là phép cộng, mục 5 |
| 3 | Điều phải tự nhớ vì màn không nói | 7 | 1 | Đếm trong code, mục 4 |
| 4 | Cụm thành phần gần nghĩa | 7 cụm, 35 thứ | 7 cụm, 16 thứ | Đếm trong code, mục 6 |
| 5 | Thông tin lặp trên cùng màn | 5 chỗ | 3 chỗ | DỮ KIỆN, mục 7 |
| 6 | Câu hướng dẫn bỏ được bằng thiết kế | 8 | 0 | Đếm trong code, mục 8 |
| 7 | Chỗ phải nhìn để tìm việc còn lại của sổ | 5 | 2 | Đếm trong code, mục 3 |
| 8 | Lần đổi tháng để trả lời "kỳ cũ còn nợ không" | 1 tới 26 | 0 | DỮ KIỆN, mục 3 |

## 3. Theo từng việc

**Cách đếm (ƯỚC TÍNH).** Một *quyết định* là một chỗ người dùng phải tự chọn hoặc tự phán đoán. *Nhớ* là con số hay sự việc phải giữ trong đầu vì màn không còn hiện. Một *chỗ nhìn* là một vùng màn phải đưa mắt tới. Một *lần chuyển* là sang trang, tháng, hộp hoặc ứng dụng khác. Mỗi ô ghi **hôm nay → phương án**.

| Việc | Quyết định | Nhớ | Chỗ nhìn | Lần chuyển | Vì sao đổi |
|---|---:|---:|---:|---:|---|
| Khách còn nợ bao nhiêu | 1 → 1 | 0 → 0 | 2 → 2 | 1 → 1 | Không đổi. Đây là phần tốt nhất của màn |
| Kỳ T9 còn nợ không | 1 → **0** | 1 → **0** | 1 + mỗi tháng sau → **1** | mỗi tháng sau 1 → **0** | Số của riêng kỳ đứng ngay ở tháng đó (Q3) |
| Ghi giá booking, 10 chuyến | 20 → **11** | 1 mỗi chuyến có phí → **0** | 3 mỗi chuyến → **1 bảng** | 0 → 1 | Mỗi chuyến hết phải tự hỏi "có phí kèm không". Đổi lại có thêm một hộp (Q1) |
| Ghi một phiếu thu | 4 → **2** | 1 → **0** | 3 → 3 | 1 → 1 | Hình thức điền sẵn, chia sổ nằm sau "Cách ghi khác", kỳ được trừ hiện ở Xem lại (Q11) |
| Sổ này còn việc gì | 2 → **1** | 1 → **0** | 5 → **2** | 1 mỗi tháng → 1 mỗi tháng | Một vùng việc, một luật đếm |
| Trả lời câu hỏi phụ phí | 2 → 2 | 0 → 0 | 3 → **2** | 1 → 1 | Chỉ bớt một dải riêng. Nói rõ khác loại nào thì chờ Q6 |
| Gửi debit note | 7 lần đầu ở mỗi máy, rồi 2 → 7 lần đầu cho mỗi khách, rồi 2 | 2 → **1** | 4 → **3** | 2 → 2 | Lời nhắn tự nói còn cont chưa giá (Q2). "Đã gửi bản nào" vẫn phải nhớ tới khi có Q7 |
| Điều chỉnh cả tháng | 3 → 3 | 1 → **0** | 1 → 2 | 0 → 1 | **Nặng hơn có chủ ý:** thêm một lần nhìn nợ trước → sau |
| Đổi VAT, bảng giá | 3 → 3 | 1 → **0** | 2 → 2 | 1 → 1 | Hộp mở đúng tháng đang xem. Thêm một cú bấm để tới nút |

Hai số đo phía sau bảng (DỮ KIỆN):

- Phiếu thu trừ nợ của kỳ cách tháng ghi bao xa: trung vị 1 tháng, 1 trong 10 lần từ 4 tháng trở lên, xa nhất 26 tháng. Đó là số tháng phải mở để biết kỳ cũ đã được trả chưa.
- Sổ nhiều nhất đang chờ 55 giá, 52 có gợi ý từ booking.

## 4. Điều phải nhớ vì màn không nói

Đây là chỉ số đáng sửa nhất: quên một điều là sai tiền hoặc báo sai khách.

| # | Phải tự nhớ | Bao nhiêu chỗ đang gặp | Hết khi |
|---|---|---|---|
| 1 | Booking có phụ phí kèm giá. Ghi giá xong thì chữ nhắc biến mất (`edit-ui:214-216`) | 94 chuyến | Q1 |
| 2 | Kỳ cũ đã được trả ở tháng sau | 223 tháng, 90 sổ: số cuối kỳ còn dương mà riêng kỳ đó đã hết nợ | Q3 |
| 3 | Debit note đang thiếu cont chưa giá, phải tự nói với khách (`debit-ui:434-440`) | 29 sổ có chuyến thiếu giá | Q2 |
| 4 | Cột nào đang khuất khi kéo ngang | 36/36 sổ ở 1265 và 1280; sau khi ẩn cột trống còn 3 | Q4 |
| 5 | Hộp VAT mở ra là tháng hiện tại, không phải tháng đang xem (`vat-ui:110`) | 8 sổ có VAT | Lỗi đã ghi nhận |
| 6 | Số "chưa giá" nào là việc thật, số nào là dòng cũ đã tính | 38/70 tháng có nhãn | Một luật đếm |
| 7 | Đã gửi debit note nào, số bao nhiêu | Không đo được | Q7, còn mở |

**Trạng thái của màn, có hiện nhưng dễ quên.** Đọc code thấy 14 loại. Phần lớn có dấu ngay tại chỗ. Ba loại đáng để ý:

| Trạng thái | Dấu hôm nay | Rủi ro |
|---|---|---|
| Đang ẩn cột phí trống | Hình con mắt gạch chéo; số cột chỉ ở chú thích (`month-ui:223-230`) | Tưởng sổ không có cột đó. Q4 làm chuyện này thường xuyên hơn, nên màn phải nói "đang ẩn n cột trống" |
| Nháp phiếu chưa ghi | Chỉ thấy khi mở khung (`entry-ui:35`, `:198`) | Quên phiếu đang ghi dở ở một sổ khác |
| Công ty, tài khoản debit note nhớ theo máy | Chỉ thấy trong hộp (`debit-ui:161`) | Máy khác ra tài khoản khác |

Mười một loại còn lại đều thấy ngay tại chỗ: tháng đã chọn, kiểu bảng, năm thu gọn trên dải tháng, khối phiếu thu gọn, thanh dẫn tới dòng, các dòng đã tích, vùng ô đã chọn, công thức, phiếu hủy, khung Lịch sử, tắt con trỏ người khác.

## 5. Cái gì đang tranh sự chú ý

**Nút và link đứng sẵn lúc mở sổ (DỮ KIỆN, trung vị theo nhóm, 1265×560).** Ô bảng bấm được không tính, vì chúng là dữ liệu chứ không trông như nút.

| Nhóm | Hôm nay | Phương án 11 | Ghi chú |
|---|---:|---:|---|
| Menu trái | 9 | 9 | Không đổi |
| Đầu sổ | 2 | 3 | Tên khách, ⋯; thêm nút "Đến dòng tiếp" của vùng việc khi sổ còn việc |
| Dải tháng | 9 | 9 | Ô tháng và nhãn năm |
| Khối tháng | 1 | 1 | Ghi phiếu thu. Có phiếu thì thêm kẹp giấy và ⋯ của từng phiếu |
| Thanh bảng chuyến | 8 | **3** | Đối soát, Chi tiết, Debit note. Chưa tính nút Làm mới, chỗ mới chọn khi thiết kế |
| Nhãn "n chưa giá" | 1 | 0 | Có ở 25/36 sổ; vùng việc nói thay |
| Dòng Cộng | 1 | 1 | "+ Điều chỉnh cả tháng" thành ⋯ |
| Tên cột phí bấm được | 7 | **1** | 30/36 sổ tháng này không có khoản phí nào, chỉ còn cột Khác |
| Mỗi dòng chuyến | 2 | **2** | Ô tích và ⋯. Q19 chưa chốt; nếu bỏ ô tích đứng sẵn thì còn 1 |
| **Sổ 4 chuyến** | **46** | **35** | 38 + 8 → 27 + 8. Bỏ ô tích đứng sẵn: 31 |
| **Sổ 17 chuyến** | **72** | **61** | 38 + 34 → 27 + 34. Bỏ ô tích đứng sẵn: 44 |

Cột phải là phép cộng từ phương án, không phải số đo trên bản mới.

**Độ lộn xộn thị giác (DỮ KIỆN):**

| | 1920 | 1265 | 390 |
|---|---:|---:|---:|
| Cỡ chữ khác nhau | 7 | 7 | 7 |
| Màu chữ khác nhau | 13 | 13 | 11 |
| Màu nền khác nhau | 12 | 11 | 5 |
| Số từ nhìn thấy | 211 | 197 | 92 |
| Chỗ có chú thích khi rê chuột | 34 | 33 | 9 |

33 chú thích ở một màn là cái giá của thanh chỉ dùng hình. Người dùng đã chọn hình thay chữ ngày 19/12, nên cách giảm là **bớt hình**, không phải thêm chữ: thanh từ 8 nút còn 3.

## 6. Cụm thành phần gần nghĩa

| Cụm | Hôm nay | Đếm | Nên còn |
|---|---|---:|---:|
| Thiếu giá | "n chưa giá", "n chuyến thiếu đơn giá", "chưa có giá", "chưa giá", "chờ điền giá", số trên ô tháng | 6 | 3: ô tháng, vùng việc, ô giá |
| Booking chưa vào sổ | CHỜ DUYỆT, CHỜ TAB SHEET, KHÁC, CHƯA VÀO SỔ, dải "chuyến mới chờ duyệt" | 5 | 2: nhóm ở bảng, vùng việc |
| Phụ phí lệch | dấu cam, "phí chưa tính", "lệch phí", "khác loại phí", "không tính", dải "cần xem" | 6 | 2: dấu cam kèm lý do, vùng việc |
| Đổi khách | Nút Tìm kiếm, ▾ ở tên, hộp tìm | 3 | 2: hai nút, một hộp |
| Hiện bao nhiêu cột | Đối soát, Chi tiết, con mắt, "Ẩn cột cho mọi sổ" | 4 | 3: Đối soát, Chi tiết, một chỗ quản lý cột |
| Thêm một khoản phí | Ô cột, ô Khác, ⋯ của chuyến, tích nhiều dòng, dải tách theo bảng, hộp trả lời | 6 | 2 nhìn thấy: ô và hộp trả lời. Các đường khác vẫn chạy |
| Đóng hoặc lùi một bước | Thôi, Đóng, ×, Sửa lại, Quay lại | 5 | 2: "Thôi" cho việc chưa ghi, "Đóng" cho thứ chỉ xem |
| **Cộng** | | **35** | **16** |

"Thiếu giá" còn viết theo năm kiểu chữ ở nhiều file. [05, mục 8](05-information-architecture.md#8-tên-gọi-một-thứ-một-tên) đã đề xuất một tên.

## 7. Thông tin lặp trên cùng một màn

DỮ KIỆN trên 36 sổ, tháng hiện tại.

| Số | Lặp với | Số sổ | Xử lý |
|---|---|---:|---|
| Còn nợ cuối T12 | Còn nợ hiện tại ở đầu sổ | 36/36 | **Giữ.** Đáp số của phép cộng |
| Phát sinh | Thành tiền ở dòng Cộng | 36/36 | **Giữ.** Hai chỗ cách nhau cả bảng; trùng là cách kiểm |
| "Khách trả 0" | "Khách trả trong tháng · chưa có phiếu" | 26/36 | **Bỏ một.** Không phiếu thì không có khối phiếu |
| "n chưa giá" | Số trên ô tháng đang xem | 25/36 | **Bỏ nhãn.** Vùng việc nói thay |
| Khách trả | Số tiền của phiếu duy nhất | 7/36 | **Giữ.** Chỉ trùng khi có đúng một phiếu |

Hai mục bị bỏ, ba mục giữ có lý do.

## 8. Hướng dẫn bỏ được bằng thiết kế

Một câu hướng dẫn thường là dấu hiệu thiết kế chưa tự nói được.

| Câu hôm nay | Chỗ | Vì sao phải viết | Thay bằng |
|---|---|---|---|
| "Phần trừ nợ từng tháng hiện ngay sau khi ghi." | `entry-ui:317` | Bước Xem lại chưa có phần đó | Chính phần đó (Q11) |
| "Không cần làm gì trên web…" | `trips-ui:35` | Hàng hiện lên khi không có việc | Không hiện hàng, chỉ một số đếm |
| "Cộng VAT vào từng chuyến, kể cả dòng sổ gốc…" (3 câu) | `vat-ui:77` | Không thấy kết quả trước khi chọn | Bảng trước → sau đã có ngay bên dưới |
| "Hạn thanh toán = ngày phát hành + số ngày." | `debit-ui:60` | Chỉ nhập số ngày, không thấy ngày ra | Hiện luôn ngày hạn |
| "Một tỷ giá cho cả chứng từ, quy đổi một lần trên tổng." | `debit-ui:73` | Không thấy số USD | Hiện số USD của tổng |
| "Đổi ở Cài đặt sổ, mục VAT 8%" | `debit-ui:251` | Chỉ đường tới một chỗ không có tên đó | Bấm vào là mở hộp VAT |
| "Chỉ cộng giá đã có; bỏ qua chuyến thiếu giá…" | `month-ui:158` | Số tổng thiếu mà không nói | "Chưa gồm 2 chuyến", chỉ khi thật sự thiếu |
| "STT nhảy số theo sổ gốc, không thiếu dòng" | `month-ui:217` | Đúng ở 7/856 tháng | Chú thích ở tên cột STT |

Không đề xuất bỏ: câu hỏi lại trước khi xóa, hủy, đổi tháng, hoặc khi số lạ. Đó là bước chặn sai tiền, không phải hướng dẫn.

## 9. Giới hạn

- Chưa quan sát ai dùng thật. Cột "quyết định", "nhớ", "chỗ nhìn" đếm theo luồng trong code; người thạo việc có thể bỏ qua nhiều bước.
- Web không ghi lượt xem, đổi tháng hay rê chú thích, nên không biết ai thật sự đọc chú thích nào.
- Trung vị theo nhóm cộng lại không đúng bằng trung vị của tổng. Dùng để so trước và sau, không dùng làm chỉ tiêu.
