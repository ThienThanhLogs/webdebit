<!-- du-lieu-gia: 1.200.000 -->
# 20 · Số đo ba bố cục

Phase 03, ngày 19/12/2026. Đo tự động trên [bản bấm thử](19-layout-comparison.html), có thanh cuộn thật 10–15px, số nợ 24px, phông Inter nếu không ghi khác. Mô tả bố cục ở [18](18-layout-exploration.md).

"Hiện tại" là cách xếp đang chạy trên web, khoác cùng hướng D và gồm luôn các điểm đã chốt ở Phase 00, 00B, nên có thứ web thật chưa có. Nó là mốc so, không phải ảnh web thật và không phải phương án.

## 1. Bảng chuyến

**Bảng bắt đầu ở đâu** (px từ đỉnh màn, sổ 16 chuyến; càng nhỏ càng sớm):

| Khổ màn | L1 | L2 | L3 | Hiện tại |
|---|---|---|---|---|
| 1920×1080 | 88 | 341 | 333 | 391 |
| 1440×900 | 134 | 347 | 339 | 397 |
| 1280×800 | 134 | 347 | 215 | 397 |
| 1265×560 | 130 | 347 | 211 | 393 |
| 800×900 | 166 | 451 | 380 | 397 |
| 390×844 | 217 | 580 | 267 | 726 |

**Số chuyến thấy trọn khi mở sổ 80 chuyến:**

| Khổ màn | L1 | L2 | L3 | Hiện tại |
|---|---|---|---|---|
| 1920×1080 | 24 | 20 | 20 | 18 |
| 1440×900 | 18 | 14 | 15 | 13 |
| 1280×800 | 14 | 11 | 15 | 10 |
| 1265×560 | 9 | 4 | 8 | 4 |
| 800×900 | 15 | 10 | 13 | 13 |
| 390×844 | 8 | 3 | 9 | 2 |

L1 bắt đầu sớm nhất nhưng trả lại khoảng 100px ở đáy cho chân sổ. Vì vậy ở 1280×800 và điện thoại, L3 lúc gập thấy nhiều hơn L1 một chuyến.

## 2. Cột và chữ bị cắt

Ba bố cục dùng chung cách chia cột nên số gần như nhau. Khác biệt nằm ở phông:

| Sổ, khổ màn | D1 Inter | D2 Segoe UI |
|---|---|---|
| 80 chuyến, 1920 | 13/13 cột, không cắt | 13/13 cột, không cắt |
| 80 chuyến, 1440 | 11/11 cột, không cắt | 11/11 cột, không cắt |
| 80 chuyến, 1280 | 9/11 cột, phải kéo ngang | 11/11 cột, 42 ô Hãng tàu và Shipper bị cắt |
| 24 chuyến kiểu sổ 149, 1920 | 15/20 cột, phải kéo ngang | 20/20 cột, 35 ô chữ bị cắt |

"11 cột" là đã ẩn hai cột phí trống; nút Cột ghi "ẩn 2". Không ô tiền, số container, ngày hay tuyến nào bị cắt ở cả 252 tổ hợp đã quét.

Bản Hiện tại ở 1440 với Inter: 25 ô Hãng tàu bị cắt.

## 3. Khoảng trống ngoài bảng

Sổ 16 chuyến, 1920×1080. Chia màn thành ô 8px, ô nào không có chữ, hình hay nút thì tính là trống:

| | L1 | L2 | L3 | Hiện tại |
|---|---|---|---|---|
| Tổng (nghìn px²) | 196 | 451 | 440 | 539 |
| Mảng lớn nhất (px) | 736×96 | 1424×96 | 432×296 | 696×352 |

Khoảng trắng dưới bảng khi sổ ít chuyến không tính: nó là chỗ cho chuyến sau.

## 4. Số bước cho từng việc

Máy tính 1280×800. "Cuộn" là phải cuộn lên đầu hoặc xuống cuối trước.

| Việc | L1 | L2 | L3 | Hiện tại |
|---|---|---|---|---|
| Đọc nợ hiện tại | 0 | 0 | 0 | 0 |
| Đọc nợ cuối tháng 10 | 1 | 1 | 1 | 1 |
| Biết riêng tháng 10 đã trả hết chưa | 1 | **0** | 1 | 1 |
| Xem phiếu trừ bao nhiêu vào kỳ nào, 2 phiếu | 0 | 0 | 1 | 0 |
| Như trên, một phiếu trừ 4 kỳ | 1 | **0** | 1 | 1 |
| Nhập giá chuyến thiếu đầu tiên | 1 bấm, gõ, Enter | như L1 | như L1 | như L1 |
| Giá chuyến thiếu tiếp theo | gõ, Enter | như L1 | như L1 | như L1 |
| Ghi phiếu thu khi đang ở chuyến 80 | 1 | cuộn + 1 | 1 | cuộn + 1 |
| Đổi tháng khi đang ở chuyến 80 | 1 | cuộn + 1 | 1 | cuộn + 1 |
| Điều chỉnh cả tháng | 2 | 2 | 2 | cuộn + 2 |

Số bước là trên bản thử, không phải đo người thật.

## 5. Đọc đúng số

| | L1 | L2 | L3 |
|---|---|---|---|
| Chữ "tạm tính" thấy ngay khi mở, sổ nhiều cảnh báo, 1280×800 | 8 chỗ | 11 chỗ | 6 chỗ |
| Nợ hiện tại và nợ cuối kỳ cũ | Trên và dưới màn, xa nhau | Cạnh nhau | Cạnh nhau |
| Nhận ra kỳ đang xem | Gạch chân tháng, nhãn ở chân sổ | Cả cột tháng tô nhạt, nhãn ở mọi tiêu đề | Gạch chân tháng, nhãn ở ô phép cộng |
| Điện thoại, kỳ mới nhất: thấy phép cộng bốn dòng | Có | Có | Phải bấm mở |

## 6. Giữ ngữ cảnh

| | L1 | L2 | L3 | Hiện tại |
|---|---|---|---|---|
| Bảng dịch khi mở ô sửa, gõ xong, chọn dòng | 0px | 0px | 0px | 0px |
| Ở chuyến 80 còn thấy: khách, nợ, tháng, đầu cột, dòng Cộng | Đủ | Đủ | Đủ | Đủ |
| Ở chuyến 80 còn với tới: đổi tháng, Ghi phiếu thu, cảnh báo | Đủ | Không | Đủ | Không |
| Bảng dịch khi đổi từ tháng 12 sang tháng 10, 1280×800 | 0px | lên 27px | xuống 189px | lên 26px |
| Như trên, 1920×1080 | 0px | lên 27px | xuống 24px | lên 26px |

L3 dịch bảng khi đổi tháng vì phép cộng tự mở ở kỳ cũ. Đây là giá của việc thích ứng.

## 7. Được và mất

| | Được | Mất |
|---|---|---|
| **L1** | Nhiều chuyến nhất ở màn lớn. Bảng luôn bắt đầu đúng một chỗ. Phép cộng thẳng cột với Thành tiền | Nợ hiện tại và nợ cuối kỳ ở hai đầu màn. Thứ tự phép cộng khác thói quen. Màn thấp phải bấm để xem đủ phép cộng |
| **L2** | Trả lời "kỳ nào còn nợ, phiếu nào trả kỳ nào" mà không bấm | Ít chuyến nhất trong ba bố cục. Trên điện thoại, bảng bắt đầu ở 580px. Nhập liệu ở cuối sổ xa nút Ghi phiếu thu |
| **L3** | Ít chuyến thì đủ như L2, nhiều chuyến thì gần bằng L1 | Bố cục không giống nhau ở mọi sổ. Phải học luật mở gập. Lúc gập thì phiếu thu tốn thêm một lần bấm |

**D1 và D2.** Inter cho chữ rõ nét và số đều hơn ở cỡ lớn, có đủ mức đậm 500; phải tải phông và sửa CSP. Segoe UI hẹp hơn khoảng 6–8%, đủ để màn 1280 hiện hết cột mà không kéo ngang; không có mức 500 nên thứ bậc chữ kém mịn hơn. Nhận xét về chữ là cảm nhận của Claude, không đo được.

## 8. Đã kiểm, chưa kiểm

| Đã kiểm | Kết quả |
|---|---|
| 252 tổ hợp: 3 bố cục × 2 phông × 6 khổ × 7 tình huống | Không chồng chữ, không cắt tiền, không tràn ngang |
| 62 bước bấm và gõ: sửa ô, Enter, Tab, Esc, mũi tên, chọn dòng, ẩn hiện cột, ghi phiếu, đổi tháng | Đạt cả 62 |
| Tương phản chữ, cỡ chữ trên 18 màn mẫu | Từ 4,5 trở lên; không chữ nào dưới 13px |
| Cộng nợ còn lại từng kỳ so với nợ hiện tại, 7 tình huống | Khớp |

Chưa kiểm: người nhập thật dùng thử, sổ trên 80 chuyến, màn in, trình đọc màn hình, điện thoại thật.
