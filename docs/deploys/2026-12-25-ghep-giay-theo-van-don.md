# Giấy bảo hiểm ghép chuyến theo số vận đơn (25/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` lúc 17:02 UTC ngày 24/12/2026 (00:02 giờ VN ngày 25/12), ĐÃ KIỂM CHỨNG (bảng dưới).** Người dùng đồng ý thêm luật
trong chat ngày 24/12/2026, sau khi được báo máy sẽ tự ghi phí cho giấy đang chờ
([`BAO-HIEM-ZALO-01`](../decisions/bao-hiem-zalo-01.md)). Hai lượt review ở phiên riêng: lượt đầu cần sửa, lượt hai đạt.

| Mục | Kết quả |
| --- | --- |
| PR | ThienThanhLogs/webdebit#1155 (merge `fb17a70a`): `insurance_import_downloads.py`, `insurance_post.py`; không SQL, không đổi `web/` |
| Vì sao làm tay | `~/webdebit-insurance/tools/` là bản chép tay, `Deploy hao` không chép hai file này |
| Thử trước, chỉ đọc | Trên dữ liệu thật: bước ghi phí sẽ thêm đúng 1 khoản; thêm một giấy giả cùng container thì giữ lại, không ghi |

## Các bước

1. Hai file đang chạy trùng `main` trước PR; hai file mới trùng bản đã review (SHA-256 `5beb6a5c9dff569c…` và `2e92382af85e51b6…`).
2. Lấy dấu vân tay nội dung 260 sổ (chỉ đọc). Bản sao lưu DB theo giờ gần nhất: 15:00 UTC.
3. Sao lưu và đọc lại được: `~/webdebit-insurance/backup-20261224T170215Z-van-don/` (hai file cũ, `import-state.json`,
   `certificates.sqlite3`, snapshot, hai log, dấu vân tay các sổ).
4. Giữ `job.lock`, thay cả hai file trong một lượt, vì thiếu `insurance_post.py` mới thì luật ghép chạy mà không có điều kiện giữ lại.
5. Giấy đang chờ đã lưu và đã đạt nên job không tự đọc lại. Giữ `job.lock`, chạy `extract()` của bản đã cài cho đúng PDF đó, so đủ
   trạng thái, số tiền, container, booking với giá trị mong đợi rồi mới `add()`. Snapshot vẫn 67 dòng, chỉ ô `bookings` của giấy đó đổi.

## Kiểm sau khi chép

| Lượt theo lịch | Kết quả |
| --- | --- |
| Ghi phí 17:15 UTC | 67 giấy, 260 sổ, ghi 1, 0 lỗi |
| Ghi phí 17:30 UTC | ghi 0, 0 lỗi: không ghi lần hai |
| Nhập giấy | 28 PDF, 28 đã biết, 0 lỗi |

- So nội dung 260 sổ với trước khi chép: chỉ một sổ đổi, đúng một khoản Bảo hiểm ở đúng chuyến, bằng tổng có VAT trên giấy.
- Web thật: giấy ra `DONE`, ghép theo booking; chuyến và khoản phí hiện trên màn Sổ khách; Lịch sử có người làm `zalo-insurance`.

**Quay lại:** giữ `job.lock`, chép hai file cũ từ thư mục sao lưu. Khoản phí đã ghi thì hủy bằng nút có sẵn ở Sổ khách, có Lịch sử.

## Còn lại

- Khoản bị giữ lại vì còn giấy khác cùng container không được đếm trong kết quả lượt ghi phí và chưa màn nào hiện. Hôm nay chưa có ca nào.
- Số vận đơn COSCO khác booking ở chữ số cuối chưa được nhận, chờ người dùng chọn.
