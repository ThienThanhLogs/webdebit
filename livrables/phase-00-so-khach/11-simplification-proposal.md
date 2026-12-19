# 11 · Simplification Proposal: Sổ khách

Phase 00B, ngày 19/12/2026. PO đã trả lời Q8, Q16–Q20 cùng ngày: [SK-PHASE-00B](../../docs/decisions/sk-phase-00b.md); bản này đã sửa theo. Phần còn lại là **ĐỀ XUẤT**. Chưa vẽ giao diện, chưa sửa code. Số đo lấy từ [08](08-cognitive-load-audit.md) và [10](10-screen-real-estate.md), đánh giá từng thành phần ở [07](07-interface-rationalization.md). Số tiền trong ví dụ là giả.

## 1. Đề xuất trong một câu

**Màn chính chỉ giữ ba việc: đọc nợ, ghi giá, ghi phiếu thu.** Mọi thứ khác tự hiện khi có ca, hoặc nằm sau một cửa đã có sẵn.

| Chỗ | Bây giờ | Nên là |
|---|---|---|
| Việc còn lại của sổ | 8 dải, 1 thanh dẫn, 1 nhãn, đẩy bảng xuống 56px | Một vùng việc theo ngữ cảnh, việc đụng tiền đứng trước |
| Thanh trên bảng chuyến | 8 nút hình | 3: Đối soát, Chi tiết, Debit note |
| Cột phụ phí trống | 7 cột, phải kéo ngang ở 36/36 sổ | Tự ẩn khi thiếu chỗ, còn 3/36 sổ phải kéo |
| Cột Hình thức | Nhãn "Thu tiền" ở mọi phiếu | Mọi phiếu cùng hình thức thì ẩn cả cột |
| Bảng giá, cấu hình VAT | Đứng sẵn ở 259 sổ, 5 sổ và 8 sổ dùng | Trong ⋯ của sổ |

## 2. Nguyên tắc trừ

1. **Bỏ component, không bỏ năng lực.** Mỗi thứ rời màn chính phải có chỗ mới, ghi ở mục 4.
2. **Ưu tiên cửa đã có.** Không thêm vùng "Cài đặt sổ" như tài liệu 05 từng đề xuất; menu ⋯ của sổ đang có sẵn và mới chứa một mục.
3. **Một câu hỏi, một chỗ trả lời.** Hai thứ cùng trả lời một câu thì giữ một.
4. **Sửa chỗ khiến phải viết hướng dẫn**, rồi mới bỏ câu hướng dẫn.
5. **Không bớt bước chặn sai tiền.** Xem lại, trước → sau, hỏi khi số lạ: giữ, có chỗ còn thêm.
6. **Không đặt chỉ tiêu số lượng.** Số component không phải KPI chính; giảm bao nhiêu là kết quả, không phải mục tiêu.

## 3. Đề xuất theo vùng

Cột "Đụng" là quyết định cũ phải thay nếu làm. **Đậm** là điều chính người dùng đã chọn trước đây; PO đã trả lời riêng ở mục 7.

### 3.1 Đầu sổ và vùng việc

| Đổi | Cách làm | Mất gì | Đụng |
|---|---|---|---|
| Một vùng việc cho cả sổ | Nói việc, số lượng và "Đến dòng tiếp". Việc đụng tiền đứng trước. Mỗi loại đếm theo đơn vị của nó, không cộng chung: "Còn 8 chuyến chưa giá · 2 phụ phí cần xem", không phải "10 việc". Hết việc thì biến mất | Không còn thấy từng loại việc trên một dải riêng | [PS-O-KHAC-01](../../docs/decisions/ps-o-khac-01.md) mục 5; **[DUYET-TAI-HANG-01](../../docs/decisions/duyet-tai-hang-01.md) mục 3** chỉ đổi chỗ báo, nút Duyệt vẫn ở hàng |
| ⋯ của sổ nhận thêm hai mục | Lịch sử (đang có), Bảng giá, cấu hình VAT. Trạng thái VAT của tháng vẫn đọc được mà không phải mở menu | Thêm một cú bấm | [THANH-CHUYEN-01](../../docs/decisions/thanh-chuyen-01.md) mục 2, cách làm của Claude |
| Làm mới rời thanh của tháng | Lệnh này lấy booking cho mọi sổ, nên không đứng trong menu của một khách. Chỗ mới chọn khi thiết kế | Chưa rõ, tùy chỗ mới | THANH-CHUYEN-01 mục 2 |

**Vùng việc tốn bao nhiêu chỗ.** Hôm nay 11/36 sổ có dải việc và bảng bị đẩy xuống 56px. Nếu vùng mới luôn chiếm một hàng thì 26/36 sổ sẽ mất chỗ, tức tệ hơn hiện tại. Chỗ trống bên phải số nợ ở đầu sổ chiếm 7,2% màn laptop là ứng viên đầu tiên (**GIẢ THUYẾT**, chưa thử với câu dài nhất). PO đã chốt: không đủ chỗ thì xuống hàng, không ép một dòng.

### 3.2 Khối tháng

| Đổi | Cách làm | Mất gì | Đụng |
|---|---|---|---|
| Không phiếu thì không có khối phiếu | Chỉ còn nút "+ Ghi phiếu thu". Phép cộng đã ghi "Khách trả 0" | Không gì | [SO-GON-08](../../docs/decisions/so-gon-08.md) mục 28 |
| Cột Hình thức ẩn cả cột khi mọi phiếu cùng hình thức | 141/142 phiếu web là "Thu tiền". Có từ hai hình thức thì hiện đầy đủ ở mọi dòng; không để ô trống thay cho "Thu tiền" | Không gì, nếu ngữ cảnh đã rõ | **SO-GON-08 mục 25** |
| Tháng cũ có thêm số của riêng kỳ (Q3) | "Riêng T9 đến nay còn 20 triệu", chỉ ở tháng cũ còn dư nợ lịch sử | Không gì | [SK-PHASE-00](../../docs/decisions/sk-phase-00.md) |
| Bỏ nút "Tháng này" | Bấm ô tháng ở cuối dải | Không gì: năm mới nhất luôn mở sẵn (`month-ui:265-297`) | [SO-DOI-SOAT-01](../../docs/decisions/so-doi-soat-01.md) mục 7, làm theo bản audit |

### 3.3 Bảng chuyến

| Đổi | Cách làm | Mất gì | Đụng |
|---|---|---|---|
| Cột trống tự ẩn khi thiếu chỗ (Q4) | Không đổi trong lúc đang gõ; lựa chọn của người dùng thắng | Khoản đầu tiên của một loại phí gõ ở ô Khác hoặc mở cột | SK-PHASE-00 |
| Con mắt rời cạnh Đối soát, Chi tiết | Đối soát và Chi tiết giữ nguyên, chọn theo mục đích. Hiện, ẩn, thêm cột thuộc một chỗ quản lý cột riêng | Hiện cột trống thêm một cú bấm | THANH-CHUYEN-01 mục 2 |
| Chọn nhiều dòng: **chưa chốt** | Thử ba cách với người nhập: ô tích thường trực, bấm STT, ô tích theo ngữ cảnh | Bấm STT **khó tự phát hiện** | **[NUT-XOA-DONG-02](../../docs/decisions/nut-xoa-dong-02.md) mục 2** |
| "+ Điều chỉnh cả tháng" vào ⋯ của dòng Cộng | Thêm hộp nợ trước → sau khi ghi | Thêm một cú bấm | **SO-GON-08 mục 14** |
| Booking chưa vào sổ thành một nhóm cuối bảng | Mỗi dòng một lý do, nút Duyệt ở từng dòng. Dòng không phải làm gì chỉ còn số đếm | Dòng chờ không nằm đúng thứ tự ngày | Q13, đang chờ PO |
| Bỏ nhãn "n chưa giá" cạnh tên bảng | Vùng việc nói thay | Không gì | Không |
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
| Xem, sửa bảng giá | ⋯ của sổ; có giá để điền thì vùng việc tự nhắc | 1 → 2 |
| Lấy booking mới ngay | Ngoài menu của khách, chỗ chọn khi thiết kế; máy vẫn tự lấy mỗi 15 phút | 1 → chưa rõ |
| Thêm cột phí | Menu tên cột Khác | 1 → 2 |
| Quản lý loại phụ phí | Trang Quản trị | 2 → 2 |
| Xem mọi cột, kể cả trống | Chỗ quản lý cột | 1 → 2 |
| Điều chỉnh cả tháng | ⋯ của dòng Cộng, thêm xem trước → sau | 1 → 2, thêm 1 lần xác nhận |
| Chọn 10 dòng liền nhau | Không đổi tới khi thử xong Q19 | 10 → 10; nếu bấm STT thì 2 |
| Xóa một chuyến | Không đổi: ⋯ → hộp hỏi | 2 → 2 |
| Duyệt chuyến chờ | Không đổi: nút ở hàng của chuyến | 1 → 1 |
| Ghi giá 10 chuyến theo booking | Vùng việc → bảng xem lại | 20 lần Enter → **khoảng 3** |
| Thêm ghi chú cho phiếu | Bấm thẳng ô Ghi chú trống | 2 → **1** |
| Cấn trừ, ứng trước | "Cách ghi khác" | +1 |
| Về tháng hiện tại | Ô tháng cuối dải | 1 → 1 |
| Xem booking không phải làm gì | Bấm số đếm ở nhóm cuối bảng | 0 → 1 |
| Xem phụ phí đã trả lời "không tính" | Chi tiết phụ phí của chuyến | 0 → 1 |

Đổi lại, việc làm hằng ngày ngắn đi và việc hiếm dài thêm một cú bấm. Không việc nào mất.

## 5. Sau khi đổi sẽ ra sao

| | Hôm nay | Dự kiến | Chắc tới đâu |
|---|---:|---:|---|
| Thành phần luôn hiện | 30 | 20, gồm ô tích chờ Q19 | Phép đếm từ [09](09-visibility-matrix.md) |
| Nút đứng sẵn, sổ 4 chuyến | 46 | 35 | Phép cộng |
| Nút đứng sẵn, sổ 17 chuyến | 72 | 61; nếu bỏ ô tích đứng sẵn thì 44 | Phép cộng |
| Sổ phải kéo ngang ở 1265×560 | 36/36 | 3/36 | Đã đo bằng con mắt có sẵn |
| Điều phải tự nhớ | 7 | 1 | Đếm theo luồng |
| Dòng chuyến thấy ngay, sổ đông chuyến | 4 | 4, hoặc 5–6 ở sổ đang có dải việc | Chiều cao đã đo; chỗ đặt vùng việc chưa thử |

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

## 7. PO đã trả lời

Ngày 19/12/2026, [SK-PHASE-00B](../../docs/decisions/sk-phase-00b.md). Hai câu PO chọn khác khuyến nghị của bản đầu: Q18 và Q20.

| # | Câu hỏi | Khuyến nghị bản đầu | PO chốt |
|---|---|---|---|
| **Q8** | Bảng giá, VAT, Làm mới vào ⋯ của sổ? | Có | **Một phần.** Bảng giá, cấu hình VAT thì có; trạng thái VAT vẫn nhận ra được; Làm mới không vào menu của khách |
| **Q16** | Một dòng việc thay cho các dải? | Có | **Duyệt**, thành một vùng theo ngữ cảnh; tiền trước; không tổng đếm sai đơn vị; không ép một dòng |
| **Q17** | "+ Điều chỉnh cả tháng" vào ⋯ của dòng Cộng? | Có | **Duyệt**, có xem trước trước và sau |
| **Q18** | Đối soát, Chi tiết và con mắt thành một nút ba mức? | Có, sau khi Q4 chạy | **Không.** Giữ hai kiểu theo mục đích; quản lý cột là trục riêng; cột trống theo Q4 |
| **Q19** | Bỏ ô tích, bấm STT để chọn dòng? | Thử với người nhập trước rồi mới quyết | **Chưa chốt.** So ba cách, thử với người nhập |
| **Q20** | Cột Hình thức chỉ ghi khi khác "Thu tiền"? | Có | **Không để ô trống.** Cùng hình thức thì ẩn cả cột; nhiều hình thức thì hiện đủ |

## 8. Thứ tự và cách kiểm

| Bước | Gồm | Biết là đúng khi |
|---|---|---|
| 1 | Hai lỗi đã ghi nhận, Q1, Q2, Q3, Q11 | Phụ phí, kỳ đã trả, cont chưa giá, tháng của hộp VAT không còn phải tự nhớ; tổng nợ 259 sổ không đổi |
| 2 | Q4 | Không quá 3/36 sổ phải kéo ngang ở 1265; không cột nào đổi trong lúc đang gõ |
| 3 | Q16 kèm một luật đếm, rồi Q8 | Dòng chuyến đầu vẫn ở 340px khi sổ có việc |
| 4 | Q17, chỗ quản lý cột, Q20 | Người nhập tìm ra từng thứ mà không phải hỏi |
| 5 | Thử ba cách của Q19 rồi chốt | Người nhập chọn được 5 dòng trong lần thử đầu, không được chỉ |

Bước 1 sửa chỗ có thể sai tiền nên đi trước phần gọn màn. Q13 và Q14 xen vào bước 3 nếu PO đồng ý.

## 9. Rủi ro và giới hạn

- **Làm mới chưa có chỗ.** Đã chốt là không nằm trong menu của khách; chỗ mới chọn khi thiết kế.
- **Giấu đi thì có người không tìm thấy.** 38 thành phần không đo được lượt dùng, vì web chỉ ghi lệnh ghi. Nên thử với người nhập 30 phút (Q12) trước bước 3.
- Số đo lấy trong 19 ngày của mùa thấp. Mùa cao có thể cần ô tích nhiều hơn.
- Hai máy rộng hẹp khác nhau sẽ thấy hai bộ cột khác nhau. Màn phải nói "đang ẩn n cột trống".
- Hai PR gọt hình thức đang nháp (1098, 1100) sửa đúng những chỗ này. Nên để yên tới khi chốt (Q15).
