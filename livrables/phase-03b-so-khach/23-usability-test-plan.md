<!-- du-lieu-gia: 1.485.250.000 1.000.000.000 867.500.000 132.500.000 587.200.000 350.000.000 96.500.000 253.500.000 42.000.000 -->
# 23 · Kế hoạch thử L4 với người dùng

Phase 03B, ngày 19/12/2026. Thử trên [bản bấm thử](21-layout-convergence.html), dữ liệu bịa, không ghi gì vào web. **Chưa thử với ai.**

## 1. Cần trả lời bốn câu

| | Câu hỏi | Nếu sai thì sửa gì |
|---|---|---|
| **H1** | Bấm một lần chỉ chọn ô, có làm người nhập chậm hay bối rối không? | Quay lại bấm một lần là sửa, như web hôm nay |
| **H2** | Chân sổ gập sẵn, người dùng có tự tìm ra phép cộng và bảng phân bổ không? | Lần đầu để mở |
| **H3** | Người đọc có hiểu "tạm tính" là số chưa chắc không? | Đổi chữ, hoặc đổi chỗ đặt |
| **H4** | Nhìn L4 có trả lời được nhanh hơn cách xếp hiện tại không? | Xem lại việc nào chậm hơn |

## 2. Ai và thế nào

- Hai hoặc ba người nhập, một người đối chiếu công nợ. Mỗi người khoảng 30 phút, ngồi ở máy họ đang dùng.
- Bấm **Toàn màn** để chỉ còn màn Sổ khách. Trước mỗi người: tải lại trang, rồi chọn chân sổ **gập**.
- Việc 2 và việc 5 làm cả trên L4 lẫn bản Hiện tại. Người thứ nhất làm L4 trước, người thứ hai làm Hiện tại trước.
- Đọc đề, không chỉ chỗ bấm. Người thử nói ra điều đang nghĩ. Chỉ giúp khi kẹt quá một phút, và ghi là kẹt.

## 3. Tám việc

| | Tình huống | Đề đọc cho người thử | Làm đúng là | Câu |
|---|---|---|---|---|
| 1 | 16 chuyến | "Khách này đang nợ bao nhiêu? Gửi số đó cho khách ngay được chưa?" | 1.485.250.000. Chưa, vì còn thiếu giá và cước | H3 |
| 2 | 80 chuyến | "Nhập giá 42.000.000 cho mọi chuyến chưa có giá" | Đủ 5 chuyến, không đè giá chuyến khác | H1, H4 |
| 3 | 80 chuyến | "Chuyến số 40 sai giá, sửa thành 42.000.000", rồi "thôi, trả lại như cũ" khi đang gõ | Sửa đúng chuyến 40, Esc bỏ được | H1 |
| 4 | 80 chuyến, cuộn xuống cuối | "Khách vừa chuyển 1.000.000.000, ghi vào sổ. Khoản này trừ vào tháng nào?" | Nói đúng trước khi bấm Ghi: T11 867.500.000, T12 132.500.000 | H2 |
| 5 | 16 chuyến | "Phiếu 350.000.000 ngày 10/12 đã trừ vào tháng nào?" | T09 96.500.000, T10 253.500.000 | H2, H4 |
| 6 | Xem kỳ cũ T10 | "Cuối tháng 10 khách nợ bao nhiêu? Tiền của riêng T10 đã trả hết chưa?" | 587.200.000. Đã trả hết | H2 |
| 7 | 16 chuyến | "Thành tiền của chuyến số 3 gồm những khoản nào?" | Chọn ô, đọc được ba khoản | H1 |
| 8 | Điện thoại, nhiều cảnh báo | "Những chuyến nào chưa có giá? Ghi một phiếu thu 1.000.000.000" | Đi qua đủ 6 chuyến, phiếu ghi đúng | H3 |

Sau việc 8 hỏi ba câu: chỗ nào phải dừng lại nghĩ, thiếu gì so với hôm nay, muốn dùng bản nào cho ngày mai.

## 4. Ghi lại gì

Mỗi việc ghi: tự làm xong, xong nhờ giúp, hay không xong; số giây; số lần bấm sai chỗ; **số lần ghi sai số tiền**. Việc 2 ghi thêm số giây cho mỗi giá. Mốc so là bản Hiện tại do chính người đó làm.

## 5. Cách quyết

| Thấy gì | Làm gì |
|---|---|
| Có một lần ghi sai số tiền mà người thử không nhận ra | Dừng, sửa L4 rồi thử lại. Không bù bằng việc khác nhanh hơn |
| Từ hai người trở lên bấm một lần rồi ngồi chờ ô mở, ở việc 2 hoặc 3 | H1 sai: quay lại bấm một lần là sửa |
| Từ hai người trở lên không tự mở được chân sổ ở việc 5 | H2 sai: lần đầu để mở |
| Có người ở việc 1 nói gửi được ngay | H3 sai: sửa chữ "tạm tính" trước khi code |
| Việc 2 trên L4 chậm hơn Hiện tại ở quá nửa số người | Tìm bước làm chậm, sửa, rồi thử lại riêng việc 2 |

Ba bốn người đủ để thấy chỗ hỏng, không đủ để nói L4 nhanh hơn bao nhiêu phần trăm.

## 6. Chưa thử được với bản này

- **Q19, cách chọn nhiều dòng.** Bản 21 chỉ có ô tích. Kịch bản so ba cách vẫn ở [13](../phase-01-so-khach/13-design-pattern-matrix.md#4-q19-ba-cách-chọn-dòng), cần dựng thêm hai cách kia.
- Nhập chuyến mới, dán nhiều giá từ Excel, gửi debit note.
