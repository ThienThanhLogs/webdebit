# Sổ 79 khớp booking: tháng, ngày và biển số của các chuyến (23/12/2026)

**ĐÃ GHI SỔ trên `hao` lúc 11:17 ngày 23/12/2026 (giờ VN), ĐÃ KIỂM CHỨNG (bảng dưới).** Chỉ sửa dữ liệu của sổ 79: không có mã,
migration hay release. Người dùng nêu trong chat rằng chuyến xếp tháng theo ngày, yêu cầu đối chiếu sổ với file booking, xem bảng số
trước/sau rồi trả lời "Apply the fixes" ([`SUA-LOI-01`](../decisions/sua-loi-01.md) bước 2, [`TU-LAM-01`](../decisions/tu-lam-01.md)).

## Nguyên nhân

- **Sai tháng:** Sheet sổ nợ ghi các chuyến cuối tháng vào khối tháng sau. Lúc nạp mốc, ngày nằm ngoài tháng của khối thì web để ô ngày
  trống (cờ `DATE_OUT_OF_BLOCK`), nên chuyến ở lại tháng của khối. Chuyến nhập trên web luôn theo ngày, không bị.
- **Biển số "0.0":** Google Sheet đọc biển có chữ E giữa hai cụm số thành số khoa học rồi ra 0.
- **Lệch ngày 1–2 ngày:** 27 chuyến (10 dòng sổ gốc, 17 chuyến web). Lịch sử không có lần sửa ngày nào của người ở các chuyến này. Chuyến
  web chép ngày từ booking nên nhiều khả năng booking đổi sau khi chép; dòng sổ gốc lấy ngày gõ trên Sheet.

## Đã ghi

Một script, **một giao dịch**, chỉ gọi các lệnh sổ web đang dùng, người làm `claude`, 22 giây. Mỗi dòng kiểm giá trị cũ trước khi sửa;
trước `COMMIT` so tổng nợ, phiếu thu, tháng của mọi chuyến, lệch là bỏ hết.

| Việc | Số dòng |
| --- | --- |
| Ngày theo booking | 74 (57 dòng sổ gốc, 17 chuyến web); 55 chuyến đổi tháng, đều nằm trong tháng 5–9 |
| Biển số theo booking | 33 |
| Xóa dòng chép trống giá, 0 đồng, của chuyến đã có dòng giá | 19 |
| Mở rồi khóa lại tháng 5–10 | 6 tháng |

Ngày của sổ 79 theo booking kể cả khi chỉ lệch 1–2 ngày, khác [`CHUYEN-KHONG-HOI-01`](../decisions/chuyen-khong-hoi-01.md) (1), vì người
dùng yêu cầu khớp booking. Chỉ áp cho lần này ở sổ 79, không đổi luật của máy.

## Kiểm

| Kiểm | Kết quả |
| --- | --- |
| Chạy trước trên bản sao phục hồi từ backup giờ | Số từng tháng trùng với lần ghi thật |
| Sổ so với booking sau khi ghi | 767 trên 768 chuyến trùng container, ngày, tháng, biển số |
| Tổng nợ sổ 79 | Tăng đúng phần VAT của một khoản phụ phí, vì chuyến đó sang tháng 5 (VAT tính cả phụ phí) |
| Phiếu thu của sổ 79 | Số phiếu và tổng tiền không đổi; phân bổ tính lại theo nợ cũ trước |
| 259 sổ còn lại | Nợ từng sổ không đổi (cùng dấu vân tay) |
| Web thật, tháng 5–9 (chỉ xem) | Mọi chuyến đúng tháng, không lỗi trang; API không có lỗi 5xx |

## Bằng chứng và rollback

- `/srv/v7-evidence-20261223-so79-khop-booking/` trên `hao`, thư mục 700, ngoài Git: sao lưu ngay trước khi ghi (dump SHA-256
  `eb2a018f5a0dd569…`, đọc lại được), script, số từng tháng trước và sau.
- Quay lại: sửa từng dòng trên web theo Lịch sử, hoặc lấy giá trị cũ từ cột `old_val` của script và bản sao lưu.

## CÒN MỞ

- Một container ngày 20/5 bị tính tiền hai lần trong khi booking có một chuyến; một chuyến 19/5 có ở booking mà sổ chưa tính. Chờ người
  lập bill xác nhận.
- Ba chuyến booking tự ghi hai lần (cùng container, xe, ngày) và sổ cũng tính hai lần. Chờ người giữ file booking xác nhận.
- Tổng tháng 5–9 không còn bằng bill khách đã trả, vì bill xếp theo khối tháng của Sheet.
- Sổ khác còn chuyến sổ gốc khác tháng với ngày và biển số "0.0", chưa làm.
