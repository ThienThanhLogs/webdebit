# 11 · Simplification Proposal: Sổ khách

Phase 00B, ngày 19/12/2026. Toàn bộ tài liệu này là **ĐỀ XUẤT**, trừ chỗ ghi khác. Chưa vẽ giao diện, chưa sửa code. Số đo lấy từ [08](08-cognitive-load-audit.md) và [10](10-screen-real-estate.md), đánh giá từng thành phần ở [07](07-interface-rationalization.md). Số tiền trong ví dụ là giả.

## 1. Đề xuất trong một câu

**Màn chính chỉ giữ ba việc: đọc nợ, ghi giá, ghi phiếu thu.** Mọi thứ khác tự hiện khi có ca, hoặc nằm sau một cửa đã có sẵn.

| Chỗ | Bây giờ | Nên là |
|---|---|---|
| Việc còn lại của sổ | 8 dải, 1 thanh dẫn, 1 nhãn, đẩy bảng xuống 56px | Một dòng việc, không có hàng riêng |
| Thanh trên bảng chuyến | 8 nút hình | 2: kiểu xem và Debit note |
| Cột phụ phí trống | 7 cột, phải kéo ngang ở 36/36 sổ | Tự ẩn khi thiếu chỗ, còn 3/36 sổ phải kéo |
| Mỗi dòng chuyến | Ô tích và ⋯ | ⋯; bấm số STT để chọn dòng |
| Bảng giá, VAT, Làm mới | Đứng sẵn ở 259 sổ, 5 sổ và 8 sổ dùng | Trong ⋯ của sổ |

## 2. Nguyên tắc trừ

1. **Bỏ component, không bỏ năng lực.** Mỗi thứ rời màn chính phải có chỗ mới, ghi ở mục 4.
2. **Ưu tiên cửa đã có.** Không thêm vùng "Cài đặt sổ" như tài liệu 05 từng đề xuất; menu ⋯ của sổ đang có sẵn và mới chứa một mục.
3. **Một câu hỏi, một chỗ trả lời.** Hai thứ cùng trả lời một câu thì giữ một.
4. **Sửa chỗ khiến phải viết hướng dẫn**, rồi mới bỏ câu hướng dẫn.
5. **Không bớt bước chặn sai tiền.** Xem lại, trước → sau, hỏi khi số lạ: giữ, có chỗ còn thêm.
6. **Không đặt chỉ tiêu số lượng.** Số component giảm bao nhiêu là kết quả, không phải mục tiêu.

## 3. Đề xuất theo vùng

Cột "Đụng" là quyết định cũ phải thay nếu làm. **Đậm** là điều chính người dùng đã chọn, nên cần PO trả lời riêng ở mục 7.

### 3.1 Đầu sổ và dòng việc

| Đổi | Cách làm | Mất gì | Đụng |
|---|---|---|---|
| Một dòng việc cho cả sổ | Nói việc, số lượng và "Đến dòng tiếp". Ví dụ: "Còn 8 chuyến chưa giá · 2 phụ phí cần xem". Trả lời xong thì tự sang việc kế, hết việc thì biến mất | Không còn thấy từng loại việc trên một dải riêng | [PS-O-KHAC-01](../../docs/decisions/ps-o-khac-01.md) mục 5; **[DUYET-TAI-HANG-01](../../docs/decisions/duyet-tai-hang-01.md) mục 3** chỉ đổi chỗ báo, nút Duyệt vẫn ở hàng |
| ⋯ của sổ nhận thêm ba mục | Lịch sử (đang có), Bảng giá, VAT, Làm mới kèm giờ đọc gần nhất | Thêm một cú bấm | [THANH-CHUYEN-01](../../docs/decisions/thanh-chuyen-01.md) mục 2, cách làm của Claude |

**Dòng việc không được có hàng riêng.** Hôm nay 11/36 sổ có dải việc và bảng bị đẩy xuống 56px. Nếu dòng mới vẫn chiếm một hàng thì 26/36 sổ sẽ mất chỗ, tức tệ hơn hiện tại. Chỗ trống bên phải số nợ ở đầu sổ chiếm 7,2% màn laptop là ứng viên đầu tiên (**GIẢ THUYẾT**, chưa thử với câu dài nhất).

### 3.2 Khối tháng

| Đổi | Cách làm | Mất gì | Đụng |
|---|---|---|---|
| Không phiếu thì không có khối phiếu | Chỉ còn nút "+ Ghi phiếu thu". Phép cộng đã ghi "Khách trả 0" | Không gì | [SO-GON-08](../../docs/decisions/so-gon-08.md) mục 28 |
| Cột Hình thức chỉ ghi khi khác "Thu tiền" | 141/142 phiếu web là "Thu tiền" | Phải quen: trống nghĩa là thu tiền | **SO-GON-08 mục 25** |
| Tháng cũ có thêm số của riêng kỳ (Q3) | "Riêng T9 đến nay còn 20 triệu", chỉ ở tháng cũ còn dư nợ lịch sử | Không gì | [SK-PHASE-00](../../docs/decisions/sk-phase-00.md) |
| Bỏ nút "Tháng này" | Bấm ô tháng ở cuối dải | Không gì: năm mới nhất luôn mở sẵn (`month-ui:265-297`) | [SO-DOI-SOAT-01](../../docs/decisions/so-doi-soat-01.md) mục 7, làm theo bản audit |

### 3.3 Bảng chuyến

| Đổi | Cách làm | Mất gì | Đụng |
|---|---|---|---|
| Cột trống tự ẩn khi thiếu chỗ (Q4) | Không đổi trong lúc đang gõ; lựa chọn của người dùng thắng | Khoản đầu tiên của một loại phí gõ ở ô Khác hoặc mở cột | SK-PHASE-00 |
| Đối soát, Chi tiết và con mắt thành một nút ba mức | Gọn (chỉ Thành tiền), Vừa đủ (cột có tiền), Tất cả | Đổi kiểu xem thêm một cú bấm | **SO-DOI-SOAT-01 mục 1**, THANH-CHUYEN-01 mục 2 |
| Bấm STT để chọn dòng, bỏ ô tích | Như Excel: bấm số dòng, giữ Shift để chọn dải | **Khó tự phát hiện.** Rủi ro lớn nhất của phương án | **[NUT-XOA-DONG-02](../../docs/decisions/nut-xoa-dong-02.md) mục 2** |
| "+ Điều chỉnh cả tháng" vào ⋯ của dòng Cộng | Thêm hộp nợ trước → sau khi ghi | Thêm một cú bấm | **SO-GON-08 mục 14** |
| Booking chưa vào sổ thành một nhóm cuối bảng | Mỗi dòng một lý do, nút Duyệt ở từng dòng. Dòng không phải làm gì chỉ còn số đếm | Dòng chờ không nằm đúng thứ tự ngày | Q13, đang chờ PO |
| Bỏ nhãn "n chưa giá" cạnh tên bảng | Dòng việc nói thay | Không gì | Không |
| Thêm, sửa, ẩn cột phí ở một menu tên cột | Menu của cột Khác có thêm "Thêm cột phí" | Thêm một cú bấm | [MENU-COT-01](../../docs/decisions/menu-cot-01.md), không đổi luật |

### 3.4 Khung ghi phiếu và debit note

| Đổi | Cách làm | Mất gì | Đụng |
|---|---|---|---|
| Phân bổ hiện ở Xem lại (Q11) | Thay đúng câu "Phần trừ nợ từng tháng hiện ngay sau khi ghi" (`entry-ui:317`) | Không gì | SK-PHASE-00 |
| Ba cách ghi khác chung một lối | "Cách ghi khác": cấn trừ, ứng trước, chia nhiều sổ, dán nhiều phiếu | Thêm một cú bấm cho việc 1 lần trong 142 phiếu | Không |
| Debit note hiện một dòng tóm tắt | "Đứng tên … · tài khoản … đuôi …", bấm mới mở ô sửa | Không gì. Dòng này phải luôn thấy vì sai tài khoản là tiền đi sai chỗ | Không |
| Lời nhắn nói số cont chưa giá (Q2) | Đổi câu mẫu, không thêm ô | Không gì | SK-PHASE-00 |

### 3.5 Năm điều đã chốt không cần thêm component

| Chốt | Nằm ở |
|---|---|
| Q1 · Bảng xem lại giá và phụ phí booking | Bảng xem lại của "Điền giá theo bảng" (C5) đang có. Một bảng dùng cho ba nguồn: booking, bảng giá, bảng giá vừa đổi |
| Q2 · Câu "Đã tính 8/10 container" | Lời nhắn mẫu (J7) đang có |
| Q3 · Số của riêng kỳ | Chữ phụ của dòng "Còn nợ cuối T…" (D4) |
| Q4 · Ẩn cột | Thay con mắt (D14) |
| Q11 · Trừ vào kỳ nào | Thay một câu ở bước Xem lại (I7) |

## 4. Năng lực còn nguyên

Mọi thứ rời màn chính, với số cú bấm để làm được cùng việc đó.

| Năng lực | Chỗ mới | Bấm hôm nay → sau |
|---|---|---:|
| Đổi VAT của sổ | ⋯ của sổ | 1 → 2 để mở hộp |
| Xem, sửa bảng giá | ⋯ của sổ; có giá để điền thì dòng việc tự nhắc | 1 → 2 |
| Lấy booking mới ngay | ⋯ của sổ; máy vẫn tự lấy mỗi 15 phút | 1 → 2 |
| Thêm cột phí | Menu tên cột Khác | 1 → 2 |
| Quản lý loại phụ phí | Trang Quản trị | 2 → 2 |
| Xem mọi cột, kể cả trống | Nút kiểu xem, mức Tất cả | 1 → 2 |
| Điều chỉnh cả tháng | ⋯ của dòng Cộng, thêm xem trước → sau | 1 → 2, thêm 1 lần xác nhận |
| Chọn 10 dòng liền nhau | Bấm STT đầu, Shift bấm STT cuối | 10 → **2** |
| Xóa một chuyến | Không đổi: ⋯ → hộp hỏi | 2 → 2 |
| Duyệt chuyến chờ | Không đổi: nút ở hàng của chuyến | 1 → 1 |
| Ghi giá 10 chuyến theo booking | Dòng việc → bảng xem lại | 20 lần Enter → **khoảng 3** |
| Thêm ghi chú cho phiếu | Bấm thẳng ô Ghi chú trống | 2 → **1** |
| Cấn trừ, ứng trước | "Cách ghi khác" | +1 |
| Về tháng hiện tại | Ô tháng cuối dải | 1 → 1 |
| Xem booking không phải làm gì | Bấm số đếm ở nhóm cuối bảng | 0 → 1 |
| Xem phụ phí đã trả lời "không tính" | Chi tiết phụ phí của chuyến | 0 → 1 |

Đổi lại, việc làm hằng ngày ngắn đi và việc hiếm dài thêm một cú bấm. Không việc nào mất.

## 5. Sau khi đổi sẽ ra sao

| | Hôm nay | Dự kiến | Chắc tới đâu |
|---|---:|---:|---|
| Thành phần luôn hiện | 30 | 19 | Phép đếm từ [09](09-visibility-matrix.md) |
| Nút đứng sẵn, sổ 4 chuyến | 46 | 30 | Phép cộng |
| Nút đứng sẵn, sổ 17 chuyến | 72 | 43 | Phép cộng |
| Sổ phải kéo ngang ở 1265×560 | 36/36 | 3/36 | Đã đo bằng con mắt có sẵn |
| Điều phải tự nhớ | 7 | 1 | Đếm theo luồng |
| Dòng chuyến thấy ngay, sổ đông chuyến | 4 | 4, hoặc 5–6 ở sổ đang có dải việc | Chiều cao đã đo; chỗ đặt dòng việc chưa thử |

**Nói thẳng:** phương án này làm màn nhẹ đầu hơn và hết kéo ngang. Nó **không** làm thấy nhiều dòng chuyến hơn ở sổ không có việc chờ. Muốn vậy phải bớt một hàng phía trên bảng, là việc của giai đoạn thiết kế.

## 6. Đã cân nhắc, không đề xuất

| Ý | Vì sao không |
|---|---|
| Bỏ dòng "Nợ đầu tháng 0", "Khách trả 0" để lấy 38px | Phép cộng lúc ba dòng lúc bốn dòng khó đọc |
| Gộp bốn dòng số nợ thành một dải ngang | Người dùng đã loại ngày 16/12 (SO-GON-08 mục 24) |
| Ẩn ⋯ của dòng, rê chuột mới hiện | Người dùng đã loại ngày 3/12 |
| Thay nút hình bằng nút có chữ | Người dùng chọn hình ngày 19/12. Bớt hình thay vì thêm chữ |
| Bỏ dòng Cộng vì trùng Phát sinh | Chỗ duy nhất có tổng theo từng cột phí |
| Gộp Debit note vào ⋯ của sổ | Là đầu ra cuối của mỗi kỳ, và phụ thuộc tháng đang xem chứ không phụ thuộc sổ |

## 7. PO cần trả lời

Đã thêm vào [06](06-open-questions.md#1-tóm-tắt-po-cần-trả-lời-gì). Sáu câu này đều đổi một điều đã chọn trước đây hoặc đổi thói quen tay. Phần còn lại đi theo khi hướng chung được duyệt.

| # | Câu hỏi | Khuyến nghị | Nếu không |
|---|---|---|---|
| **Q8** | Bảng giá, VAT, Làm mới vào ⋯ của sổ? | Có | Thanh còn 5 nút thay vì 2 |
| **Q16** | Một dòng việc thay cho các dải? | Có | Phần lợi lớn nhất mất; các phần khác vẫn làm được |
| **Q17** | "+ Điều chỉnh cả tháng" vào ⋯ của dòng Cộng? | Có | Giữ chỗ cũ, vẫn thêm xem trước → sau |
| **Q18** | Đối soát, Chi tiết và con mắt thành một nút ba mức? | Có, sau khi Q4 chạy | Giữ hai kiểu, chỉ bỏ con mắt |
| **Q19** | Bỏ ô tích, bấm STT để chọn dòng? | **Thử với người nhập trước rồi mới quyết** | Giữ ô tích; nút ở sổ 17 chuyến là 60 thay vì 43 |
| **Q20** | Cột Hình thức chỉ ghi khi khác "Thu tiền"? | Có | Giữ nhãn ở mọi phiếu |

## 8. Thứ tự và cách kiểm

| Bước | Gồm | Biết là đúng khi |
|---|---|---|
| 1 | Hai lỗi đã ghi nhận, Q1, Q2, Q3, Q11 | Phụ phí, kỳ đã trả, cont chưa giá, tháng của hộp VAT không còn phải tự nhớ; tổng nợ 259 sổ không đổi |
| 2 | Q4 | Không quá 3/36 sổ phải kéo ngang ở 1265; không cột nào đổi trong lúc đang gõ |
| 3 | Q16 kèm một luật đếm, rồi Q8 | Dòng chuyến đầu vẫn ở 340px khi sổ có việc |
| 4 | Q17, Q18, Q20 | Người nhập tìm ra từng thứ mà không phải hỏi |
| 5 | Q19 | Người nhập chọn được 5 dòng trong lần thử đầu, không được chỉ |

Bước 1 sửa chỗ có thể sai tiền nên đi trước phần gọn màn. Q13 và Q14 xen vào bước 3 nếu PO đồng ý.

## 9. Rủi ro và giới hạn

- **Làm mới lệch phạm vi.** Lệnh này lấy booking cho mọi sổ, mà ⋯ là menu của một sổ. Chữ của mục phải nói "mọi sổ", hoặc đặt nó ở chỗ khác khi thiết kế.
- **Giấu đi thì có người không tìm thấy.** 38 thành phần không đo được lượt dùng, vì web chỉ ghi lệnh ghi. Nên thử với người nhập 30 phút (Q12) trước bước 3.
- Số đo lấy trong 19 ngày của mùa thấp. Mùa cao có thể cần ô tích nhiều hơn.
- Hai máy rộng hẹp khác nhau sẽ thấy hai bộ cột khác nhau. Màn phải nói "đang ẩn n cột trống".
- Hai PR gọt hình thức đang nháp (1098, 1100) sửa đúng những chỗ này. Nên để yên tới khi chốt (Q15).
