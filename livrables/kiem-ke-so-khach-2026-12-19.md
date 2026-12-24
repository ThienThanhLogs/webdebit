# Sổ khách: kiểm kê chức năng và so sánh ví dụ ngành

> Ảnh chụp hiện trạng ngày 19/12/2026, đưa vào repo ngày 25/12/2026. Màn Sổ khách đã đổi sau đó ([PR 1097](https://github.com/ThienThanhLogs/webdebit/pull/1097) làm lại menu cột, [PR 1109](https://github.com/ThienThanhLogs/webdebit/pull/1109) dựng lại màn), nên số đo, ảnh, số dòng code và các mục ghi "chưa làm" không phải hiện trạng.

Nhiệm vụ 00, ngày 19/12/2026. Bốn việc nhỏ ở mục 1 đã được người dùng duyệt trong chat ("Làm cả bốn việc") và đã làm trừ nhãn "Ẩn cột", xem [Đã làm](#đã-làm-19122026). Đ5, Đ6, Đ7 vẫn là ĐỀ XUẤT, chưa làm.

Đo trên `main` tại `3afa22f3` (đã có [PR 1094](https://github.com/ThienThanhLogs/webdebit/pull/1094), thanh bảng chuyến chỉ dùng nút hình), bằng dữ liệu giả. Web thật chỉ đọc, và chỉ lấy số đếm.

## 1. Kết luận

| Ca | Kết quả | Còn vướng |
|---|---|---|
| 1. Một khoản thu trừ nhiều kỳ | Đạt khi ghi: 7 thao tác, không phải chọn kỳ | Đứng ở kỳ cũ không biết kỳ đó đã được trả. Băng xác nhận có lúc trôi khỏi màn |
| 2. Báo số dư hiện tại khi xem kỳ cũ | Đạt ở máy tính: 0 thao tác | Từ 1100px trở xuống, cuộn là mất "Còn nợ hiện tại", chỉ còn số của kỳ cũ |
| 3. Tổng khớp, khác loại phí | **Chưa đạt** | Web báo có khác nhưng không cho biết khác ở loại nào. Phải mở Sheet |

Bốn việc nhỏ, không cần đổi API và không đụng phép tính:

1. Xem phụ phí xong thì về lại kiểu Đối soát (Đ1).
2. Sửa ba nhãn đang dùng chung một chữ cho hai phạm vi hoặc hai mức rủi ro (Đ2).
3. Bỏ mục ảnh trong menu ⋯ của phiếu, giữ kẹp giấy (Đ3).
4. Ghi phiếu xong, băng xác nhận và nút hủy luôn thấy được (Đ4).

Đ3 sửa một chi tiết người dùng đã chốt nên cần đồng ý. Đ5 phần B, Đ6 và Đ7 cũng cần người dùng quyết trước.

### Đã làm (19/12/2026)

Các mục còn lại của báo cáo giữ nguyên số đo lúc kiểm kê, trước khi sửa.

| Việc | Trước | Bây giờ | Đo sau |
|---|---|---|---|
| Đ1 | Xem phụ phí xong, bảng nằm lại ở Chi tiết | Vẫn ở Đối soát | [PR 1095](https://github.com/ThienThanhLogs/webdebit/pull/1095) đã sửa trước. Đo lại ở 1280, 1265, 800px: không đổi kiểu bảng |
| Đ2 (a) | Hai chỗ cùng tên "Lịch sử" | Trong sổ là "Lịch sử sổ này" | Test trình duyệt |
| Đ2 (b) | "Ẩn cột Neo" | Chưa đổi. Nhánh `claude/menu-cot` đang viết lại cả menu: mục nằm trong nhóm "Áp dụng cho mọi sổ" và hỏi "Ẩn cột Neo ở mọi sổ?" trước khi ẩn | Đo khi nhánh đó xong |
| Đ2 (c) | "hỏi phí" cho cả lệch tiền lẫn lệch loại | "lệch phí" và "khác loại phí, tổng đúng" | PR 1095 đã sửa trước |
| Đ3 | Menu ⋯ của phiếu có mục ảnh, trùng kẹp giấy | Chỉ còn kẹp giấy ([ảnh](kiem-ke-so-khach-anh/truoc-sau-menu-phieu.png)) | Bấm kẹp mở đúng phiếu, Esc về lại kẹp, ở 1280 và 390px |
| Đ4 | Tháng 5 phiếu: băng và nút hủy mất khỏi màn thấp và điện thoại | Luôn thấy đủ ([máy tính](kiem-ke-so-khach-anh/truoc-sau-bang-1280.png), [điện thoại](kiem-ke-so-khach-anh/truoc-sau-bang-390.png)) | 14/14 lượt thấy đủ; trước đó 9/14. Thêm 18/18 lượt có cuộn mượt, tới 25 phiếu một tháng |

Chưa làm: đưa ba nhãn cho người làm thật xem; theo dõi số lần gắn ảnh sau khi bỏ mục trong ⋯. Ở điện thoại, tháng có rất nhiều phiếu thì dòng phiếu mới có thể nằm dưới mép màn; băng vẫn ghi đủ số tiền và tháng trừ nợ.

## 2. Ba người dùng giả định

Chưa xác nhận với người đang làm thật. Cột "Dấu hiệu" lấy từ web thật, chỉ đếm.

| Vai | Khi… | Tôi muốn… | Để… | Dấu hiệu |
|---|---|---|---|---|
| Kế toán | khách chuyển một khoản trả nhiều tháng | ghi một lần và thấy tiền trừ vào tháng nào | trả lời được khi khách hỏi | 40/142 phiếu web trừ từ 2 kỳ trở lên, nhiều nhất 4 kỳ. Tháng 12: 11/22 |
| Nhân viên công nợ | đang mở tháng cũ thì khách hỏi còn nợ bao nhiêu | đọc đúng số hiện tại | không báo nhầm số cuối kỳ | 271/346 tháng cũ ghi "còn nợ cuối kỳ" thì nay đã trả hết (228) hoặc một phần (43), ở 96 sổ |
| Người đối soát | tổng tiền khớp bảng phụ phí nhưng web vẫn hỏi | biết loại nào lệch và nguồn ở đâu | quyết giữ hay chia lại | Hiện 13 cont ở 11 sổ có câu hỏi phụ phí, 1 cont đúng ca này |

Điều chưa biết: việc **xem** (mở Lịch sử, đổi tháng, bấm Đối soát, đọc số dư) không được ghi lại, nên tần suất ghi "chưa rõ".

## 3. Sơ đồ tác vụ và số bước

```mermaid
flowchart TD
  S[Mở sổ khách] --> A[Ca 1: ghi khoản thu]
  S --> B[Ca 2: hỏi số dư khi xem kỳ cũ]
  S --> C[Ca 3: tổng khớp, khác loại phí]
  A --> A1[Ngày, số tiền] --> A2[Xem lại: tổng nợ trước và sau] --> A3[Ghi phiếu]
  A3 --> A4[Băng kết quả và cột Trừ nợ vào tháng]
  A4 -. đứng ở kỳ cũ: không có đường ngược về phiếu .-> A5[Dò từng tháng sau]
  B --> B1[Còn nợ hiện tại, đầu sổ]
  B --> B2[Còn nợ cuối T…, thẻ tháng]
  C --> C1[Dải việc: Đến cont] --> C2[Hộp: Loại phụ phí khác bảng chi phí]
  C2 --> C3[Chia lại: thấy cách sổ chia]
  C3 -. không thấy cách bảng phụ phí chia .-> C4[Rời web, mở Sheet]
```

| Ca | 1280×560, 1265×600 | 800×1000 | 390×844 |
|---|---|---|---|
| 1, bàn phím | 7: bấm 1, gõ 2 (ngày, số tiền), phím 4 | 7 | 7 |
| 1, chuột, ngày hôm nay | 5: bấm 4, gõ 1 | chưa đo | chưa đo |
| 1, tra lại phiếu đã trừ kỳ nào | 0 (cột luôn hiện) | 1 (mở khối phiếu) | 1 |
| 1, từ kỳ cũ tìm phiếu đã trả kỳ đó | không có lối; dò từng tháng sau | như trên | như trên |
| 2 | 0 | 0 ở đầu trang, 1 lần cuộn khi ở cuối | như 800 |
| 3, biết là có khác | 1 | 1 | 1 |
| 3, biết sổ đang chia sao | 1 nếu loại phí có cột riêng, 2 nếu nằm trong cột Khác | 2 | 1 |
| 3, biết bảng phụ phí chia sao | **không trả lời được trong web** | như trên | như trên |

Ảnh (dữ liệu giả): [ca 1](kiem-ke-so-khach-anh/ca1-bang-ket-qua-bi-che-1280x720.png), [ca 2](kiem-ke-so-khach-anh/ca2-ky-cu-800x1000.png), [ca 3](kiem-ke-so-khach-anh/ca3-hop-khac-loai-phi-1280x560.png), [kẹp giấy và menu](kiem-ke-so-khach-anh/kep-giay-va-menu-1280x560.png).

## 4. Bảng quyết định

Tần suất: số lần **người** ghi trên web thật từ 1 đến 19/12/2026. "Đạt" nghĩa là đã kiểm và để nguyên.

### Khung trang và đầu sổ

| Thành phần | Trả lời câu hỏi | Tác động lên | Tần suất | Cách mở | Nếu bỏ | Quyết định |
|---|---|---|---|---|---|---|
| Menu trái | Đi màn nào? | Cả web | chưa rõ | 1 bấm | Mất đường đi | KEEP |
| Menu trái › Lịch sử | Hôm đó ai làm gì, ở mọi sổ? | Cả web, một ngày | chưa rõ | 1 bấm, rời trang | Không soát được theo ngày, theo người | KEEP |
| Tên khách ▾ | Đang ở sổ nào? | Đổi sổ | chưa rõ | 1 bấm | Phải về Tổng quan | KEEP |
| Phân loại, mặt hàng | Khách làm hàng gì? | Khách | 21 lần, 15 sổ | Bấm vào dòng | Mất chỗ sửa | KEEP |
| Còn nợ hiện tại | Đến giờ khách nợ bao nhiêu? | Cả sổ | chưa rõ | Luôn hiện ở máy tính | Báo nhầm số kỳ cũ | KEEP (Đ7) |
| ⋯ › Lịch sử | Sổ này đã đổi gì? | Một sổ, mọi ngày | chưa rõ | 2 bấm, không rời sổ | Không có chỗ thay | SIMPLIFY nhãn (Đ2) |
| ⋯ › Ẩn con trỏ | Có hiện người đang cùng xem không? | Chỉ máy đang dùng | chưa rõ | 2 bấm | Không tắt được | KEEP |
| Trạng thái ghi, Thử lại | Lệnh vừa rồi lưu chưa? | Lệnh đang ghi | khi có sự cố | Tự hiện | Tưởng đã lưu | KEEP (đã là CONTEXTUAL) |

### Dải việc

Mọi mục ở đây chỉ hiện khi có việc.

| Thành phần | Trả lời câu hỏi | Tác động lên | Tần suất | Cách mở | Nếu bỏ | Quyết định |
|---|---|---|---|---|---|---|
| Chuyến mới chờ duyệt · Đến chuyến tiếp | Sheet có chuyến nào chưa vào sổ? | Cả sổ | chưa tách được | 1 bấm | Sót chuyến | CONTEXTUAL, giữ |
| Điền giá theo bảng (n) | Giá nào điền được luôn? | Các chuyến chưa giá | 2 lần | 1 bấm, có hỏi lại | Gõ tay từng ô | CONTEXTUAL, giữ |
| Tách n phụ phí theo bảng | Khoản nào tách được theo loại? | n chuyến | chưa tách được | 1 bấm, có hỏi lại | Tách tay | CONTEXTUAL, giữ |
| n cont cần xem · Đến cont | Sổ còn bao nhiêu câu hỏi? | Cả sổ, mọi tháng | 13 cont, 11 sổ lúc đo | 1 bấm | Không biết tháng khác còn việc | CONTEXTUAL, giữ; sửa đường về (Đ1) |
| Dòng phụ phí không gắn chuyến | Khoản nào chưa có chỗ? | Cả sổ | chưa rõ | 1 bấm | Mất dấu khoản phí | CONTEXTUAL, giữ |
| Thanh "chuyến mở từ…" | Vì sao dòng này được tô? | Lượt mở này | chưa rõ | Mở từ màn khác | Không biết đang xem gì | CONTEXTUAL, giữ |

### Tháng và phiếu thu

| Thành phần | Trả lời câu hỏi | Tác động lên | Tần suất | Cách mở | Nếu bỏ | Quyết định |
|---|---|---|---|---|---|---|
| Dải năm, tháng, số việc chờ | Đang ở kỳ nào, kỳ nào còn việc? | Kỳ đang xem | chưa rõ | 1 bấm | Không đổi được kỳ | KEEP |
| Tháng này | Về kỳ hiện tại | Kỳ đang xem | chưa rõ | Chỉ hiện ở kỳ khác | Phải dò tháng | CONTEXTUAL, giữ |
| Nợ đầu, Phát sinh, Khách trả | Số cuối kỳ từ đâu ra? | Một kỳ | chưa rõ | Luôn hiện | Không giải thích được số | KEEP |
| Còn nợ cuối T… | Hết kỳ đó còn bao nhiêu? | Một kỳ, đã qua | chưa rõ | Luôn hiện | Không đối chiếu được với Sheet | KEEP, **không gộp** với Còn nợ hiện tại; thêm dòng "đến nay" (Đ6) |
| ⓘ n chưa giá | Phát sinh đã đủ chưa? | Một kỳ | chưa rõ | Tự hiện, 1 bấm | Tin nhầm tổng | CONTEXTUAL, giữ |
| + Ghi phiếu thu | Ghi tiền khách trả | Cả sổ; phiếu vào kỳ theo ngày | 41 phiếu, 30 sổ | 1 bấm | Mất việc chính | KEEP |
| Cột Hình thức | Trả bằng cách nào? | Một phiếu | có ở mọi phiếu | Luôn hiện | — | Chưa rõ: "Sổ gốc" là nguồn, "Thu tiền" là hình thức. Để việc SK03 (câu hỏi 5) |
| Cột Trừ nợ vào tháng | Tiền trừ vào kỳ nào? | Một phiếu | 105/142 phiếu trừ vào kỳ khác tháng thu | Luôn hiện; ≤1100px mở 1 bấm | Mất câu trả lời duy nhất của ca 1 | KEEP |
| Kẹp giấy | Có chứng từ chưa? Xem, thêm | Một phiếu | 37 lần, 24 sổ | 1 bấm | Phải mở menu từng phiếu | KEEP |
| ⋯ › Thêm/Xem ảnh chứng từ | Như kẹp giấy | Một phiếu | gộp trong 37 lần trên | 2 bấm | Không mất gì | **REMOVE** (Đ3, mục 5) |
| ⋯ › Thêm ghi chú | Ghi chú phiếu đang trống | Một phiếu | 2 lần sửa phiếu | 2 bấm | Ô trống khó tìm | KEEP |
| ⋯ › Hủy phiếu, Hủy cấn trừ, Xóa khoản thu | Bỏ một khoản ghi sai | Một phiếu, cả số dư | 4 lần hủy phiếu | 2 bấm, hỏi lại | Không sửa được | KEEP |
| n phiếu đã hủy · Xem | Phiếu nào bị hủy, vì sao? | Một kỳ | chưa rõ | 1 bấm | Mất dấu vết | CONTEXTUAL, giữ |
| Khung Ghi phiếu: ngày, hình thức, số tiền, ghi chú, ảnh | Nhập một khoản thu | Một phiếu nháp | như trên | Từ nút trên | — | KEEP |
| Chia cho nhiều sổ… | Một khoản trả cho nhiều **khách** | Nhiều sổ | chưa rõ | Trong khung ghi | Ghi tay từng sổ | KEEP. Khác ca 1 (một khách, nhiều **kỳ**) |
| Dán nhiều phiếu… | Nhập hàng loạt | Nhiều phiếu | chưa tách được | Trong khung ghi | Gõ từng phiếu | KEEP |
| Bước xem lại | Ghi xong còn nợ bao nhiêu? | Một phiếu nháp | mỗi lần ghi | Enter | Dễ ghi nhầm số | KEEP (câu hỏi 1) |
| Băng kết quả · Hủy phiếu vừa ghi | Đã trừ kỳ nào? Lỡ sai thì sao? | Phiếu vừa ghi | mỗi lần ghi | Tự hiện | Phải tìm lại phiếu | KEEP; sửa chỗ bị che (Đ4) |

### Bảng chuyến

| Thành phần | Trả lời câu hỏi | Tác động lên | Tần suất | Cách mở | Nếu bỏ | Quyết định |
|---|---|---|---|---|---|---|
| Đối soát / Chi tiết | Xem gọn hay đủ cột? | Cách xem | chưa rõ | 1 bấm | Bảng rộng khi chỉ cần soát | KEEP; sửa đường về (Đ1) |
| Con mắt: cột phí trống | Có hiện cột không có số không? | Cách xem | chưa rõ | 1 bấm | Bảng rộng thừa | CONTEXTUAL, giữ |
| Thêm cột phí | Sổ này cần cột nào? | Cài đặt một sổ | 4 lần, 2 sổ | 1 bấm | Phí nằm chung cột Khác | Đạt: PR 1094 đã MOVE sang nhóm cài đặt |
| Menu ở tiêu đề cột phí | Dời, ẩn, dùng chung cột | **Mọi sổ** với cột chung, một sổ với cột riêng | chưa rõ | 1 bấm | Không đổi được cột | SIMPLIFY nhãn "Ẩn cột" (Đ2) |
| Bảng giá, VAT 8% | Sổ này tính thế nào? | Cài đặt một sổ | chưa rõ | 1 bấm | Phải sang màn khác | Đạt, KEEP |
| Làm mới từ Sheet | Dữ liệu có mới không? | Cả sổ | chưa rõ | 1 bấm | Chờ lượt tự tải | KEEP |
| Debit note | In chứng từ cho khách | Một kỳ | chưa rõ | 1 bấm | Làm tay | KEEP |
| Công thức ƒx | Thành tiền này gồm gì? | Một ô | chưa rõ | Chọn ô | Không giải thích được số bị ẩn cột | Đạt: PR 1094 chỉ hiện khi chọn ô |
| Ô đơn giá, cột phí, Khác | Chuyến này bao nhiêu? | Một chuyến | 140 lần sửa giá, 31 sổ | Gõ thẳng | Mất việc chính | KEEP |
| Góc cam ở ô phí | Đúng dòng nào cần xem? | Một chuyến | như dải việc | Bấm vào ô | Có tổng số mà không biết dòng | KEEP, **không trùng** với dải việc |
| Nhãn "hỏi phí" khi Đối soát | Dòng này thiếu việc gì? | Một chuyến | như trên | Bấm nhãn | Mất cảnh báo khi cột phí bị ẩn | SIMPLIFY (Đ2) |
| ⋯ của chuyến | Thêm phí, xóa một chuyến | Một chuyến | chưa tách được | 2 bấm | Không xóa được một dòng | KEEP |
| Ô tích và thanh chọn nhiều dòng | Làm một việc cho nhiều chuyến | Các dòng đã tích | 34 lần thêm phí hàng loạt, 12 sổ | Tích dòng | Làm từng dòng | CONTEXTUAL, giữ |
| Dòng điều chỉnh, dòng mờ "đã chuyển tháng" | Vì sao tổng khác tổng các chuyến? | Một kỳ | 4 điều chỉnh | Tự hiện | Tổng không giải thích được | CONTEXTUAL, giữ |
| + Điều chỉnh cả tháng | Cộng, trừ một khoản của kỳ | Một kỳ | 4 lần, 1 sổ | 1 bấm | Phải gắn vào một chuyến | KEEP tại chỗ (xem dưới) |
| Cộng | Tổng từng cột | Một kỳ | chưa rõ | Luôn hiện | Không đối chiếu được | KEEP |

**Vì sao không chuyển "+ Điều chỉnh cả tháng"** như hai bản audit trước đề nghị (SK12, M12): nút nằm đúng chỗ dòng điều chỉnh sẽ hiện ra, sát trái, cách số tổng cả bảng, và chỉ một sổ dùng. Chuyển đi thì mọi sổ thêm một hình hoặc một dòng. Chưa có bằng chứng ai đọc nhầm, nên để nguyên tới khi có.

## 5. Hai lối vào cần kiểm riêng

### Kẹp giấy và mục ảnh trong ⋯: bỏ mục trong ⋯

| So | Kẹp giấy | Mục trong ⋯ |
|---|---|---|
| Phạm vi, quyền, kết quả | Cùng một phiếu, cùng hộp ảnh | Y hệt: menu chỉ bấm hộ kẹp (`so-khach-v7-row-act-ui.js:60-61`) |
| Số bấm | 1 | 2 |
| Biết đã có ảnh chưa | Có, hiện số ảnh | Phải mở menu |
| Sau khi đóng hộp | Con trỏ về đúng kẹp | **Rơi ra đầu trang**, người dùng bàn phím mất chỗ |
| Phiếu đã hủy còn ảnh | Mở được | Không có menu |

Đo ở 1280 và 390px. Cách quay lại không bằng nhau, nhưng lối bị bỏ là lối kém hơn và không làm được gì mà kẹp không làm được. Việc này sửa mục 1 của [NUT-XOA-DONG-02](../docs/decisions/nut-xoa-dong-02.md), nên cần người dùng đồng ý.

### Lịch sử toàn web và Lịch sử trong sổ: giữ cả hai

| So | Trong sổ (⋯) | Toàn web (menu trái) |
|---|---|---|
| Phạm vi | Một sổ, mọi ngày | Mọi sổ, một ngày |
| Lọc | Loại việc | Người hay máy, ô tìm |
| Quyền | Như nhau | Như nhau |
| Quay lại | Esc, vẫn ở đúng chỗ | Rời trang; Back về đúng khách và tháng |

Khác phạm vi và khác cách quay lại nên không bỏ bên nào. Chỉ có tên là trùng (Đ2).

## 6. Điểm trùng giữ lại và lý do

| Cặp | Lý do giữ |
|---|---|
| Còn nợ hiện tại và Còn nợ cuối T… | Hai mốc thời gian. Ở tháng cũ, phần lớn hai số khác nhau |
| Dải "n cont cần xem" và góc cam, nhãn ở dòng | Một bên đếm cả sổ gồm tháng khác, một bên chỉ đúng dòng |
| "n chưa giá" ở thẻ tháng và ô "chưa có giá" | Một bên nói tổng chưa đủ, một bên là chỗ gõ giá |
| Chip tháng và "Tháng này" | Nút chỉ hiện khi đang ở tháng khác |
| Thêm phụ phí ở ⋯, ở thanh chọn nhiều dòng và gõ vào ô | Một chuyến, nhiều chuyến, một loại phí có cột |
| Băng kết quả và cột Trừ nợ vào tháng | Một bên báo ngay kèm nút hủy, một bên để tra về sau |
| Con mắt và "Ẩn cột" ở tiêu đề | Một bên đổi cách xem, một bên đổi bộ cột của mọi sổ. Giữ, nhưng nhãn phải nói ra (Đ2) |

## 7. So sánh sản phẩm

Nhiệm vụ nhắc nguồn R1–R3 nhưng danh sách đó không có trong phần nhận được, nên các nguồn dưới đây là tự chọn. Đều là trang hướng dẫn chính thức.

### Ca 1: một khoản thu, nhiều kỳ

| Sản phẩm, màn | Thấy trong tài liệu | Học được | Không áp dụng |
|---|---|---|---|
| [Business Central, Apply Customer Entries](https://learn.microsoft.com/en-us/dynamics365/business-central/receivables-how-apply-sales-transactions-manually) | Khách đặt "trừ khoản cũ nhất" thì hệ thống tự trừ, trừ khi người chỉ định; đặt "tay" thì tự chọn dòng. Không có ảnh màn | Trừ cũ trước tự động là cách làm chuẩn, không phải thiếu tính năng | Phần chọn tay: trái luật trừ nợ cũ trước của HTH |
| [QuickBooks Online, Receive payment](https://quickbooks.intuit.com/learn-support/en-us/help-article/invoicing/record-invoice-payments-quickbooks-online/L4ZadDW7F_US_en_US) | Liệt kê hóa đơn còn nợ, sửa được số trừ từng dòng trước khi lưu | Người ghi thấy tiền đi đâu ngay tại màn ghi | Danh sách để tích: thêm bước mà người ghi HTH không có gì để chọn |
| [MISA AMIS, Đối trừ chứng từ](https://helpact.misa.vn/kb/html_15110200/) | **Đã xem ảnh màn:** bảng trên là phiếu thu và số chưa đối trừ, bảng dưới là chứng từ nợ và số còn nợ | Nhìn được từ **cả hai phía**: phiếu trừ vào đâu, và khoản nợ còn bao nhiêu | Tích tay hai bảng rồi bấm Đối trừ; muốn sửa phải bỏ đối trừ |

**Chọn:** giữ cách tự trừ cũ trước như Business Central, học MISA ở chiều ngược lại, tức đứng ở kỳ cũ thấy kỳ đó còn bao nhiêu (Đ6). Bỏ cách tích tay của QuickBooks và MISA vì trái luật đã chốt và thêm bước cho mỗi phiếu.

### Ca 2: số của kỳ và số hiện tại

[Odoo 18, Customer Statement](https://www.odoo.com/documentation/18.0/applications/finance/accounting/payments/follow_up.html): sao kê mở từ hồ sơ khách là phần sổ cái của riêng khách đó, còn việc đòi nợ xem ở báo cáo khác có tách đến hạn và quá hạn. Học được: hai câu hỏi thì hai con số, mỗi số có nhãn riêng. Không áp dụng đến hạn và quá hạn vì sổ HTH theo tháng, không có hạn từng hóa đơn. Suy luận: tài liệu không nói vì sao tách.

### Ca 3: tổng khớp, khác chi tiết

| Sản phẩm, màn | Thấy trong tài liệu | Học được | Không áp dụng |
|---|---|---|---|
| [ServiceTitan, 3-Way Matching](https://help.servicetitan.com/commercial/docs/find-vendor-bill-discrepancies-with-3-way-matching) | **Đã xem ảnh màn:** cờ ở danh sách, cờ ở từng dòng, bấm cờ thì nói khoản nào có ở chứng từ này mà thiếu ở chứng từ kia, kèm link | Câu cảnh báo phải nói **khác cái gì, giữa hai nguồn nào** | Đối chiếu ba chứng từ: HTH chỉ có sổ và bảng phụ phí |
| [Dynamics 365 Supply Chain, đối chiếu cước vận tải](https://learn.microsoft.com/en-us/dynamics365/supply-chain/transportation/reconcile-freight-transportation-management) | Ghép từng dòng hóa đơn cước với từng dòng phải trả, phần lệch chọn mã lý do rồi gửi duyệt. Chỉ có sơ đồ quy trình | Đối chiếu theo dòng loại phí, không chỉ theo tổng | Mã lý do và bước duyệt: HTH không tách người nhập và người duyệt |

**Chọn:** cách của ServiceTitan, nói chỗ khác ngay trong hộp đang có (Đ5). Bỏ cách của Dynamics vì thêm bước duyệt và thêm danh mục lý do.

### Lịch sử

QuickBooks Online giữ hai lối và đặt **hai tên khác nhau**: [Audit history](https://quickbooks.intuit.com/learn-support/en-us/help-article/audit-log/view-transaction-changes-audit-history/L7obVhic2_US_en_US) của một giao dịch và [Audit log](https://quickbooks.intuit.com/learn-support/en-global/help-article/audit-log/use-audit-log-quickbooks-online/L2WoVnW6I_ROW_en) của cả công ty. Học được cách đặt tên theo phạm vi. Không áp dụng việc giấu nhật ký cả công ty trong phần cài đặt.

## 8. Đề xuất

Chưa thử phương án nào. Cột "Đo sau" là điều kiện để báo đạt.

| Việc | Trước | Tác động | Phương án chọn | Đo sau |
|---|---|---|---|---|
| **Đ1** Về lại Đối soát | Đang Đối soát, bấm "Đến cont" hoặc nhãn "hỏi phí", đóng hộp: bảng vẫn ở Chi tiết (`so-khach-v7-ps-ui.js:222`, `:376`) | Việc xem lại đổi luôn cách xem; mỗi cont phải bấm lại một lần | Đóng hộp thì trả về kiểu trước khi mở. Người tự bấm Chi tiết thì không đổi | Kiểu xem, tháng và dòng trước và sau giống nhau, bằng chuột và Esc |
| **Đ2** Nhãn nói đúng phạm vi | (a) Hai chỗ cùng tên "Lịch sử". (b) "Ẩn cột Neo" ở tiêu đề ẩn ở **mọi sổ**, cạnh nút con mắt chỉ đổi cách xem. (c) "hỏi phí" dùng chung cho lệch tiền và lệch loại | Mở nhầm chỗ; ẩn cột của mọi người (có Hoàn tác); không biết dòng nào ảnh hưởng tiền | (a) "Lịch sử sổ này". (b) "Ẩn cột Neo ở mọi sổ". (c) "lệch tiền" khi tổng khác, "lệch loại" khi tổng bằng | Đưa ba nhãn cho người làm thật, hỏi bấm vào thì đổi cái gì |
| **Đ3** Một lối vào ảnh | Mục 5 | Menu ⋯ dài thêm một dòng, đóng xong mất chỗ | Bỏ mục ảnh trong ⋯, giữ kẹp | Thêm, xem, đóng ảnh bằng chuột và bàn phím ở 1280, 390px. Số lần gắn ảnh không giảm so với 37 lần trong 19 ngày |
| **Đ4** Băng xác nhận không trôi khỏi màn | Ghi xong, trang tự cuộn phiếu mới ra giữa màn (`so-khach-v7-entry-ui.js:427`). Tháng có 5 phiếu: băng mất hẳn ở 1280×560 và 1280×650, còn thấy một nửa ở 1280×720. Điện thoại: mất 80% tới hết. Từ 800px cao trở lên, hoặc tháng có 1 phiếu ở máy tính: đủ | Không thấy nút "Hủy phiếu vừa ghi". Câu trả lời trừ kỳ nào vẫn còn ở cột bên dưới. Ít gặp: từ tháng 10, 3/76 tháng có từ 5 phiếu | Chỉ cuộn vừa đủ để thấy dòng mới, không kéo ra giữa | Đo lại 14 lượt (7 khung, tháng có 1 và 5 phiếu): băng và nút hủy thấy đủ |
| **Đ5** Hộp nói khác loại nào | Hộp chỉ ghi "chia loại phụ phí khác bảng chi phí" | Phải rời web mở Sheet mới quyết được | **A, làm được ngay:** ghi cách sổ đang chia và đúng tab, dòng của bảng phụ phí. **B, cần đổi API:** ghi luôn cách bảng phụ phí chia | A: mở đúng dòng Sheet không phải tìm. B: 1 bấm là trả lời được ca 3, không rời web |
| **Đ6** Kỳ cũ biết mình đã được trả | Đứng ở T8 đã trả hết bằng phiếu T10 vẫn thấy "chưa có phiếu" và "Còn nợ cuối T8" nguyên số | Dễ báo nhầm là còn nợ | Một dòng nhỏ dưới "Còn nợ cuối T…", chỉ ở kỳ cũ có thay đổi: "Đến nay đã trả hết" hoặc "Đến nay còn …". Máy chủ đã gửi sẵn số còn nợ từng tháng | Hỏi "T8 còn nợ không?" khi đang mở T8: trả lời đúng mà không đổi tháng |
| **Đ7** Số hiện tại ở màn hẹp | ≤1100px đầu sổ cuộn mất | Chỉ còn số kỳ cũ trên màn | Làm sau Đ6. Nếu vẫn cần thì ghim riêng số nợ, không ghim cả đầu sổ | Ở 800 và 390px, cuối trang vẫn đọc được số hiện tại |

Lưu ý Đ6: [KHACH-THANG-02](../docs/decisions/khach-thang-02.md) từng bỏ cột "Còn nợ của tháng" ở Tổng quan vì dễ đọc nhầm. Vì vậy đề xuất này dùng lời là chính, và 228/271 trường hợp chỉ cần câu "đã trả hết", không có thêm số.

Không đề xuất hiện phân bổ từng kỳ **trước** khi ghi. Người ghi không được chọn kỳ nên thấy sớm cũng không đổi được gì, còn trang thì không tự tính đúng được (`specs/v7-so-khach-ux-dot-2.md`, H5). Sau khi ghi, cột Trừ nợ vào tháng trả lời ngay.

## 9. Câu hỏi cho người đang làm việc thật

1. Kế toán: có lần nào khách yêu cầu trừ vào một tháng cụ thể, không phải tháng cũ nhất không?
2. Nhân viên công nợ: khi khách hỏi, anh chị đọc số nào, "Còn nợ hiện tại" hay số cuối tháng? Có hay mở tháng cũ lúc đang nói chuyện không?
3. Người đối soát: khi tổng bằng nhau nhưng khác loại phí, có cần sửa không, hay chỉ cần giữ như sổ? Đang tra ở tab nào?
4. Người dùng: có đồng ý cho máy chủ gửi thêm cách bảng phụ phí chia loại không (Đ5 phần B)? Chỉ thêm phần đọc, không đổi phép tính.
5. Người dùng: "Sổ gốc" là nguồn hay hình thức trả? Có cần biết khoản sổ gốc trả bằng tiền mặt hay chuyển khoản không?

## 10. Đối chiếu tiêu chí

| Tiêu chí | Kết quả |
|---|---|
| Mỗi việc có lối đi rõ | Ca 1, 2 đạt ở máy tính. **Ca 3 chưa đạt**, cần Đ5 |
| Mỗi hành động một phạm vi | Chưa đạt ở bốn chỗ: "Đến cont" đổi luôn kiểu xem (Đ1) và ba nhãn (Đ2) |
| Điểm trùng giữ lại có lý do | Đạt, mục 6 |

Giới hạn:

- Chưa hỏi người dùng thật. Ba vai vẫn là giả định.
- Không nhận được nguồn R1–R3 và mẫu trả kết quả; báo cáo này tự sắp mục.
- Đo trên trình duyệt chạy ngầm với dữ liệu giả, chưa thử trên điện thoại thật.
- Số đếm thao tác thiếu 211 việc của ngày 18/12 vì trang Lịch sử trả tối đa 2.000 việc một ngày.
- Băng xác nhận đo khi đã ẩn dải vàng "Dữ liệu thử", để chiều cao màn giống web thật.
- Lúc kiểm kê không chạy `npm run check` vì chưa sửa code.
