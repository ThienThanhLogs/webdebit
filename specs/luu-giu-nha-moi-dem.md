# Lưu ETA và giữ, nhả mỗi đêm

Trạng thái: ĐÃ CHỐT làm bản nháp (người dùng, 27/12/2026, chat: "Build it"); CHƯA BẬT trên `hao`, chờ người dùng đồng ý.

Initiative: CRD-001, kiểm soát rủi ro công nợ và giữ, nhả chứng từ. Bước này chỉ gom dữ liệu, không phải luật hay cảnh báo.

## Bài toán

File booking chỉ cho biết trạng thái hôm nay; bản chụp 15 phút trên `hao` bị ghi đè. Không ai trả lời được container bị giữ từ hôm nào, nhả hôm nào, ETA đã dời mấy lần. Ngày nào không lưu thì mất hẳn ngày đó, nên lưu trước khi chốt xong các luật.

## Đầu ra

Mỗi ngày (giờ VN) một file `giu-nha/YYYY-MM-DD.json.gz` trong thư mục trạng thái trên `hao`, ngoài Git, mode 600: ngày, giờ đọc, tab thiếu cột, và mỗi dòng có số container hoặc booking gồm tab, số dòng, số container, booking, tàu, ngày đóng, ETD và ETA máy đọc được, chữ gốc của ba ô ETD, ETA, `HOLD - NHẢ`, dòng có bị gạch không.

## Hành vi và bất biến

- Chỉ đọc Google Sheets. Không mở DB, không đụng sổ tiền, không hiện lên màn nào, không đề xuất giữ hay nhả.
- Lưu chữ gốc, không lưu kết luận. Nghĩa người dùng đã xác nhận 27/12/2026: `HOLD - NHẢ` là đã giữ rồi nhả, `HOLD PHY + CO` nền đỏ là đang giữ. Bước đọc sau mới áp nghĩa này.
- Ô trống là `""`; tab không có cột là `null`. Hai thứ khác nhau: một bên là không ai ghi, một bên là không biết.
- Không lưu tên khách và giá: nối lại với sổ bằng số container và ngày đóng.
- ETA máy đọc được có thể trống dù ô có chữ (gõ sai dạng, tàu dời quá xa ngày đóng), hoặc ra năm 1900 khi ô là số chứ không phải ngày, nên luôn lưu kèm chữ hiện trên ô.
- Chạy 21:30, 22:30 và 23:30; lượt sau thay file của ngày đó. Lượt sau lỗi, hoặc thiếu tab hay cột mà lượt trước có, thì giữ file của lượt trước. Đọc lỗi hay không có dòng nào thì không ghi, file cũ giữ nguyên.
- Lỗi thì máy canh báo nhóm riêng `giunha` (chưa có check riêng thì đi chung check sao lưu): quá 26 giờ không có file mới, file hỏng, hoặc tab thiếu cột. Chưa cài thì im.

## Giới hạn

- Biết trạng thái theo ngày, không theo giờ. Giữ rồi nhả trong cùng một ngày thì không thấy.
- Chỉ lưu chữ, không lưu màu nền: đổi màu mà không đổi chữ thì không thấy.
- Ô gộp dọc trong cột giữ, nhả chỉ có chữ ở dòng đầu, các dòng dưới thành trống. Đo 27/12/2026: cả file có 2 ô gộp như vậy.
- Lịch sử bắt đầu từ ngày bật, không có phần trước đó. Chuyến bộ không có ETA nên không lưu.
- Dung lượng đo 27/12/2026: khoảng 110 KB một ngày, tăng dần khi thêm tab tháng; một năm cỡ 40 MB và nằm trong mỗi gói sao lưu cấu hình (hôm nay 6,5 MB).

## Tiêu chí nghiệm thu

| Kiểm | Bằng chứng |
| --- | --- |
| Chữ gốc, ETA, ô trống và thiếu cột lưu đúng; lỗi thì không ghi | `tests/test_v7_hold_history.py` |
| Máy canh im khi chưa cài, báo khi trễ, hỏng, thiếu cột | `tests/test_v7_hold_history.py` |
| Chạy trên file thật | Chạy thử 27/12/2026 vào thư mục tạm rồi xóa: 6.155 dòng, không tab nào thiếu cột, 7 giây |

Cách bật, tắt: [runbook](../docs/v7-deploy-runbook.md#lưu-eta-và-giữ-nhả-mỗi-đêm-crd-001--timer-webdebit-hold-history).

- [ ] Kiểm lại 2027-01-27: đếm số ngày có file và số container đổi chữ giữ, nhả hoặc đổi ETA; không dùng được cho luật CRD-001 thì đề xuất bỏ, và quyết có cần bỏ bớt tab cũ cho nhẹ không.
