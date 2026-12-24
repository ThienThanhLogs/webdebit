# Giấy bảo hiểm đọc sót chữ số được đọc lại nét hơn (24/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` lúc 14:45 UTC ngày 24/12/2026 (21:45 giờ VN), ĐÃ KIỂM CHỨNG (bảng dưới).** Người dùng giao "Fix the reader" sau
khi xem nguyên nhân gốc, rồi "Watch, merge, install" sau khi phiên riêng review đạt, trong chat cùng ngày
([`SUA-LOI-01`](../decisions/sua-loi-01.md), [`BAO-HIEM-ZALO-01`](../decisions/bao-hiem-zalo-01.md)).

| Mục | Kết quả |
| --- | --- |
| PR | ThienThanhLogs/webdebit#1151 (merge `5b950e96`), chỉ đổi `tools/insurance_import_downloads.py`; không SQL, không đổi `web/` |
| Vì sao làm tay | `~/webdebit-insurance/tools/` là bản chép tay, `Deploy hao` không chép file này |
| Nguyên nhân gốc | OCR ở 200 dpi bỏ các chữ số đầu của dòng VAT trên một giấy scan rõ, nên phí cộng VAT không ra tổng và giấy bị giữ lại |
| Đo trước khi sửa | 60 PDF đã lưu, chỉ đọc: 200 dpi đạt 55; 300 dpi cho mọi giấy đạt 54; đọc lại ở 300 dpi chỉ giấy trượt đạt 58, không giấy nào kém đi |

## Các bước

1. File đang chạy trùng file của repo trước PR (SHA-256 `3c6cf59917f7c360…`): không có sửa tay nào bị đè.
2. Sao lưu và đọc lại được: `~/webdebit-insurance/backup-20261224T144530Z-doc-lai/` (file cũ, `import-state.json`, `certificates.sqlite3`,
   snapshot, hai log, `SHA256SUMS`).
3. Giữ `job.lock`, thay file; SHA-256 `b3364e0115bc8cf4…` trùng commit merge và trùng bản đã review.

## Kiểm sau khi chép

| Lượt theo lịch | Kết quả |
| --- | --- |
| Nhập giấy 14:50 UTC | 28 PDF, 27 đã biết, 1 đọc lại, 0 lỗi |
| Ghi phí 15:00 UTC | 67 giấy, 260 sổ, 0 ghi, 0 lỗi; file biên nhận không đổi |
| Nhập giấy 15:05 UTC | 28 PDF, 28 đã biết, 0 lỗi: giấy đã đạt không bị đọc lại |

- So snapshot với bản sao lưu: 67 dòng trước và sau, đúng một dòng đổi, từ `review` sang `ok` và có đủ phí, VAT, tổng khớp chữ in trên giấy.
- `GET /api/v7/inbox` trên máy thật: giấy đó từ `CERT_REVIEW` không có số thành `NO_BOOKING` có số. Cả danh sách: `CERT_REVIEW` 13 xuống 12,
  `NO_BOOKING` 17 lên 18.
- Máy không tự ghi phí cho giấy này vì tin Zalo không có booking của container đó; luật ghi phí không đổi. Người dùng tự nhập nếu thu khách.

**Quay lại:** giữ `job.lock`, chép file cũ từ thư mục sao lưu.

## Còn lại

- Lần đọc 300 dpi mất ngày khởi hành mà lần 200 dpi đọc được trên giấy này. Không màn nào hiện ngày đó, không bước ghép hay ghi tiền nào
  dùng tới; 5 giấy đạt khác cũng đã trống ngày từ trước.
- Danh sách giấy chờ người xem chỉ có ở API, chưa màn nào hiện (PR-2 trong [spec](../../specs/v7-bao-hiem-zalo.md) chưa làm). Đếm ngày
  24/12/2026 trên 30 giấy chờ: 26 của sổ không thu bảo hiểm, 2 của chuyến đã có phí, 1 chưa có chuyến, 1 là giấy vừa sửa. Chỉ giấy cuối
  thuộc chuyến chưa có phí Bảo hiểm.
