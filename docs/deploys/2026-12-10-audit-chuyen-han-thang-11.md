# Audit chuyển hẳn cuối tháng 11 (10/12/2026)

**ĐÃ CHẠY trên `hao` 10/12/2026, 12:44–12:49 giờ VN, chỉ đọc.** Đây là lượt chạy cuối của
[`v7_cutover_audit.py`](../../specs/v7-cutover-audit.md) theo [`WEB-CHINH-01`](../decisions/web-chinh-01.md) ("chạy lần cuối cho đối
soát cuối tháng 11, sau đó thôi dùng"), và là điều kiện riêng của đợt 2 trong [gỡ mã theo Sheet sổ nợ](../../specs/go-ma-theo-sheet-so-no.md).
Người dùng giao trong chat ngày 10/12/2026 ("mở session mới để audit và làm đợt 2"). Phiên điều phối không chạy lúc này.

Không ghi DB thật, không ghi Google Sheet, không đổi unit hay file nào của web. Kết quả có tên khách và số tiền nằm ở
`/srv/v7/audit-20261210-thang-11/` (root, 700): `ket-qua/bao-cao.txt`, `ket-qua/chi-tiet.json`, `stdout.json`, `lenh.txt`. Nhật ký này
chỉ ghi số đếm và mã sổ.

## So cái gì

Máy thôi chép từ Sheet sổ nợ từ 04:26 ngày 1/12, nhưng người nhập vẫn gõ Sheet sau đó ([PLAN](../../PLAN.md) P5), còn web đã đi tiếp
(giá tháng 11 nhập trễ, tháng 12). So Sheet hôm nay với web hôm nay vì vậy không phải lượt "cuối tháng 11". Lượt này so hai bên ở cùng
mốc cuối tháng:

| Phía | Nguồn | Giờ (VN) |
| --- | --- | --- |
| Sheet sổ nợ | `prices.json`, `receipts.json` của lượt runner giá cuối, đóng băng từ khi tắt runner | 04:15 ngày 1/12 |
| Web | Bản sao lưu hằng ngày `v7-20261201-024028`, phục hồi vào một cụm PostgreSQL 18 tạm (chỉ socket, không cổng TCP), đọc qua API của mã đang chạy lúc đó (`757c2ba4`, `--real-copy`) | 02:40 ngày 1/12 |
| Lượt đối soát | `reconcile.json` lượt 22:05 ngày 30/11, bản chép ở `/srv/v7/backup-20261201-tat-may/` | 22:16 ngày 30/11 |

- Phục hồi: `MATCH` với manifest, 37 bảng, 253 sổ.
- Từ 22:16 ngày 30/11 tới 02:40 ngày 1/12, web có 25 lệnh: 24 lệnh mở tháng 11 của `giu-mo-thang` và 1 lệnh dán chuyến của máy. Log sửa
  Sheet không có lượt sửa tay nào từ 22:05 ngày 30/11 ([nhật ký tắt máy](2026-12-01-tat-may-theo-sheet.md)). Hai phía vì vậy cùng
  một mốc.
- Không có bản tải xlsx nên phép kiểm TONG của lệnh bỏ qua; phần TONG lấy từ khối `tong` của `reconcile.json`, do máy đối soát tính
  bằng đúng hàm `audit_tong` ([`KIEM-TONG-01`](../decisions/kiem-tong-01.md)).
- Nhật ký thao tác: 1/11 tới 1/12.
- Lệnh: `--api` loopback, `--prices`, `--receipts`, `--reconcile`, `--since 2026-11-01 --until 2026-12-01`. Chạy 123 giây, mã thoát 1.
- Dọn: cụm PostgreSQL tạm, bản chép sao lưu, bản chép bản chụp và mã đã xóa; không còn tiến trình nào của lượt này.

## Kết quả (số đếm)

**Mã thoát 1: còn mục tiền phải có người xem.** Mọi mục đều thuộc việc P2 "chủ sổ rà" đã biết từ lượt so cuối.

| Phép kiểm | Kết quả |
| --- | --- |
| A1 lượt đối soát 22:05 | 237 khớp, 9 lệch tổng, 7 chỉ có trên web, 1 chỉ có trên Sheet. 2 sổ web đi trước được nhận. 16 dòng chưa khớp: sổ 64, 82, 104, 108, 114, 134, 153, 205, 228, 232, 239, 249, 250, 252, 254 và 1 tab chỉ có trên Sheet (trùng container với sổ 250) |
| A3 dòng chuyến | 10.803 dòng Sheet ở 253 sổ: 9.456 khớp giá, 558 Sheet không giá, 265 khác giá, 251 không container, 245 trỏ nhiều dòng web đã có giá, 17 không tìm thấy, 10 trỏ nhiều dòng, 1 nhập tay |
| A3 tiền từng dòng | 303 dòng ghép được mà tiền khác, chưa giải thích, ở 9 sổ: sổ 82 (230 dòng, sổ có VAT, lệch được dự kiến), 104 (40), 153 (12), 149 (11), 114 (4), 252 (2), 239 (2), 205 (1), 232 (1). Tháng 6–11/2026. 248 dòng web thấp hơn Sheet |
| A3 tháng | 17 tháng phát sinh khác: 13 chưa giải thích ở 10 sổ (64, 82, 104, 114, 134, 153, 228, 232, 239, 252; 6 là tháng 11), 2 web đi trước, 1 tổng trải đều lúc nạp, 1 dòng bù chuyển năm |
| A3 tổng thu | 6 sổ khác: 3 chưa giải thích (64, 104, 228), 2 dòng bù chuyển năm, 1 làm tròn |
| A3 dòng một bên có | 27: 10 khác chữ ở ô container, 8 dời sang sổ khác, 5 web đi trước, 1 đã ghi bằng điều chỉnh, 3 chưa giải thích (sổ 134, 205, 239) |
| Tab và sổ | 6 tab không ứng sổ nào; 3 sổ web không có tab (249, 250, 254; lượt 22:05 cũng ghi ba sổ này là sổ chỉ có trên web) |
| A2 TONG khối tháng 11 (lượt 22:05) | 48 dòng khớp, 10 lệch, 1 tên không ứng sổ nào, 23 sổ còn số dư mà TONG để trống |
| A5 lệnh máy (1/11–1/12) | 3.795 lệnh. 457 lần điền giá, 51 lần đè, 0 lần đè rồi quay lại, 2 lần người sửa lại sau máy. 611 chuyến dán. 56 phiếu thu, 2 bị hủy sau đó (sổ 12, 104). 19 dòng điều chỉnh, 18 đã xóa. Mọi tháng máy mở đều đã khóa |
| C2 người làm | 2 login, 831 lệnh trong 31 ngày, không ngày nào bị API cắt bớt. Chưa ai làm: "Điều chỉnh theo chuyến", "Sửa ngày, hình thức phiếu"; người chưa làm thêm "Xóa dòng điều chỉnh", "Kết luận chuyến chờ kiểm" |
| Trạng thái sổ lúc 02:40 | 48 tháng cũ đang mở ở 31 sổ (24 là tháng 11 được giữ mở tới 15/12); 93 chuyến chưa giá (87 của tháng 11); 0 chờ kiểm; 117 phiếu web, 12 đã hủy; 0 cấn trừ hai sổ; không việc treo |

So với [lượt 11/11](../chuyen-han-checklist.md#lượt-đo-11112026): số dòng ghép được mà tiền khác không được đếm ở lượt đó; số sổ lệch
tổng ở lượt 22:05 (9) cao hơn lượt 11/11 (0 lệch chưa giải thích, 3 web đi trước).

## Kết luận rà P2

**ĐÃ CHỐT 10/12/2026** (người dùng, chat): người nhập đã chuyển sang web từ 1/12, nên web là số đúng; không đối chiếu hay sửa
theo Sheet sổ nợ nữa. Việc P2 ở [PLAN](../../PLAN.md) đóng; đợt 2 gỡ mã theo Sheet hết phải chờ.

Trước khi chốt, Claude rà cùng ngày, chỉ đọc: báo cáo trên, lượt so 22:05 ngày 30/11, bản chụp phiếu thu cuối của Sheet và DB hôm
nay (truy vấn `default_transaction_read_only`). Không ghi DB, không ghi Sheet. Bảng chi tiết có tên khách và số tiền:
`ra-p2-20261210.txt` cùng thư mục bằng chứng trên `hao`. Kết quả theo mã sổ:

| Nhóm | Sổ |
| --- | --- |
| Web đi trước (giá gõ trên web, Sheet trống hoặc 0) | 104 (tháng 11), 107, 149 (tháng 11), 153 (11 chuyến tháng 11), 238 |
| Cùng tổng, khác cách ghi | 82 tháng 7–9 (Sheet ghi giá gồm VAT, web tính VAT riêng), 205 (phí kiểm định ghi bằng điều chỉnh tháng) |
| Chuyến đã chuyển sổ, Sheet còn giữ dòng | 134 (sang sổ 85 ngày 25/11, [nhật ký](2026-11-25-chuyen-85.md)) |
| Máy không đọc được phiếu thu của tab | 104, 228 (228 nợ 0, khớp TONG) |
| Tab Sheet đặt tên khác, tiền tháng 11 khớp | 250, 254 |
| Còn khác Sheet, giữ số web theo lần chốt này | 64, 82 (VAT tháng 6), 104, 108, 114, 153 (1 chuyến), 232, 239, 252 |

Sổ 239 và 252 có người nhập sửa trên web ngày 10/12. Sổ 82: web tính VAT từ tháng 6/2026 theo cấu hình đặt ngày 30/11; trong các
tháng web tính VAT, tháng 6 là tháng duy nhất Sheet không tính.
