# Debit theo kho / nơi đóng hàng

Đã triển khai trên hao ngày 7/12/2026 qua PR #893;
[kiểm chứng và giới hạn](../docs/deploys/2026-12-07-tra-cuu-bang-bieu-debit-kho.md).

## Kết quả và phạm vi

Người lập debit cần chọn nơi đóng hàng ngay trong hộp Debit note của một khách, một tháng,
xem đúng các dòng rồi tải Excel hoặc in PDF. Người dùng xác nhận ngày 7/12/2026:
kho / nơi đóng hàng chính là cột Nơi đi. Áp dụng mẫu v4 đang dùng, giữ mẫu v3.

Thêm một ô chọn trước thông tin công ty, dùng kiểu trường hiện có. Mặc định Tất cả;
đóng mở hộp hoặc đổi tháng trở lại Tất cả để tránh xuất thiếu do bộ lọc cũ.
Hiện phạm vi, số container và tổng ngay cạnh bản xem trước. Nhận biết lựa chọn
và xem trước kết quả giúp tránh xuất nhầm (visibility of system status, error prevention).

## Hợp đồng hoàn thành

- Nguồn là snapshot GET ledger đã có; không thêm API, không ghi DB/Sheet hoặc đổi tiền sổ.
- Lấy Nơi đi hiện tại của dòng sổ gốc có thể sửa, display.from của dòng lịch sử,
  và origin của chuyến web. Chỉ các dòng đủ điều kiện lên debit hiện hành tạo lựa chọn.
- Ghép tên khi chỉ khác hoa thường hoặc khoảng trắng; giữ dấu và chữ Hán, không suy tên đồng nghĩa.
- Mỗi dòng thuộc đúng một nhóm. Dòng thiếu Nơi đi và điều chỉnh cả tháng vào
  "Chưa có kho / phí chung". Đây là cách trình bày đề xuất, không tự phân bổ phí chung cho kho.
- Kho riêng chỉ có dòng thuộc kho, phí và VAT đi cùng dòng, tổng cộng lại từ các dòng đó;
  NULL giữ nguyên. Không tự phân bổ số dư/phiếu thu của cả sổ cho kho; tắt ACCOUNT STATUS
  khi lọc và giải thích tại ô chọn. Tất cả giữ hành vi cũ.
- Excel và PDF dùng cùng chứng từ với bản xem trước; tên file có thêm kho. Xuất nhóm rỗng bị chặn.
- Kiểm model: nhóm đủ, không trùng/sót, dòng đã sửa/xóa/chờ kiểm, NULL, phí chung, VAT,
  không sửa snapshot. Kiểm browser: đổi kho/tháng, khôi phục ACCOUNT STATUS, tải Excel,
  khung in PDF, bàn phím và màn hẹp. Chạy npm run check và xem ảnh thật với dữ liệu giả.
- Không deploy hoặc thử ghi thật trong công việc này. Người dùng nghiệm thu luồng bản thử
  và phát hành còn là bước tiếp theo, không suy từ test giả thành kết quả live.

## Bản đồ kiểm chứng

| Thao tác | Điểm vào | Kiểm |
| --- | --- | --- |
| Chọn kho | so-khach-v7-debit-ui.js, debit-note-v4.js fromLedger | test-debit-kho.js, test-debit-kho-browser.js |
| Xuất Excel/PDF | sendV4, printV4, DebitNoteV4Xlsx | browser tải file/khung in và model tổng |

## Ảnh chụp giao diện

```json
{
  "page": "trang.html",
  "viewports": [[1280, 560], [1265, 560], [390, 844]],
  "states": [
    {"name": "debit", "steps": [{"click": ".debit-open"}], "shot": ".debit-dialog"}
  ]
}
```
