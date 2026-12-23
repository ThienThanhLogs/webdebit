# Ghi chú của từng chuyến (GHI-CHU-CHUYEN-01)

Trạng thái: **ĐỀ XUẤT.** Người dùng chọn "ghi chú cho một chuyến" và giao dựng bản xem ở máy (23/12/2026, chat). Chốt sau khi người dùng bấm thử.

Initiative: [SK-001](../product/initiatives/sk-001.md)

## Bài toán và bằng chứng

Người dùng muốn có chỗ ghi chú ở Sổ khách, cho một chuyến cụ thể. Hiện chưa có chỗ nào gõ được ghi chú của chuyến.

Đếm chỉ đọc trên `hao` ngày 23/12/2026 (chỉ số đếm, không đọc nội dung):

| Chỗ | Ghi chú do người gõ |
| --- | --- |
| Phiếu thu người ghi trên web | 34 trên 73 |
| Khoản phụ phí người ghi | 7 trên 196 |
| Chuyến web | 0 trên 1.112 (không có chỗ gõ; 1.107 chuyến có chữ trong cột `note` đều do máy ghi) |

Chưa biết: người dùng sẽ ghi gì, bao nhiêu. Thẻ Trao đổi từng bỏ vì không ai dùng ([BO-THE-KHACH-01](../docs/decisions/bo-the-khach-01.md)), nên sau hai tuần đếm lại; không ai dùng thì bỏ.

## Người dùng và luồng

Người nhập và quản lý, trên máy tính, khi đang xem bảng chuyến của một tháng.

1. Bấm ⋯ cuối dòng, chọn **Thêm ghi chú** (đã có thì **Sửa ghi chú**). Phím tắt như Excel: Shift+F2 khi đang đứng ở một ô của dòng.
2. Khung nhỏ mở dưới ô số container, con trỏ ở ô chữ. Enter ghi, Shift+Enter hay Alt+Enter xuống dòng, Esc bỏ. Bấm ra ngoài khi đã sửa chữ thì ghi, như ghi chú của Excel.
3. Ô số container có góc xanh. Rê chuột hay Tab tới ô thì đọc được: người ghi, ngày, rồi nội dung.
4. Nút **Ghi chú (n)** trên thanh bảng chuyến lọc bảng còn các chuyến có ghi chú; tháng không có ghi chú thì không có nút.
5. Bỏ ghi chú: nút Xóa trong khung, hoặc xóa hết chữ rồi Enter. Không hỏi lại, vì Lịch sử giữ chữ cũ.

## Hành vi và bất biến

- Một chuyến một ghi chú, tối đa 500 ký tự. Áp cho chuyến web (kể cả chờ kiểm, đã loại) và dòng chuyến sổ gốc, ở mọi tháng.
- Không vào phép tính nào: Thành tiền, nợ, phân bổ, VAT không đổi. Ghi chú không làm dòng hiện "…" chờ máy chủ tính.
- Mỗi chuyến vẫn đúng một dòng 35px ([SO-KHACH-MOT-TO-01](../docs/decisions/so-khach-mot-to-01.md)).
- Góc xanh, khác góc cam của phụ phí cần xem ([PS-O-KHAC-01](../docs/decisions/ps-o-khac-01.md)). Ghi chú không tính vào Cần xử lý.
- Không lên debit note, không theo khi chép ô sang Sheet, không gửi cho bot.
- Lệnh bị từ chối thì khung mở lại với đúng chữ vừa gõ.
- Điện thoại chỉ đọc: chữ ghi chú nằm trong khung chi tiết của chuyến.
- Chuyến chờ vào sổ chưa có mã nên chưa ghi chú được.

## Đối chiếu dữ liệu và code hiện có

- **Không dùng cột `sokhach.trip.note`:** máy so đúng chữ của cột đó để nhận ra chuyến do nó dán (`ROAD_NOTE`, `SYNC_NOTE` ở `web/v7_sheet_queue.py`, `web/v7_api_sheet.py`, `web/v7_inbox.py`). Cột đó cũng không sửa được sau khi ghi (`trip_immutable`).
- Mẫu làm theo: `trip_domestic_rev` và `set_trip_domestic` (chuyến web hoặc dòng sổ gốc, chỉ thêm, đi kèm sự kiện Lịch sử).
- Giao diện: phần mới `note` (`so-khach-v7-ghi-chu-ui.js`, `so-khach-v7-ghi-chu.css`); bộ lọc dùng chung với Cần xử lý ở `so-khach-v7-kieu-bang-ui.js`.

## Giao tiếp frontend–backend

- Bản đọc sổ: mỗi chuyến và dòng sổ gốc có `row_note`: `null` hoặc `{ "text", "by", "at" }` (`by` là tên ngắn như Lịch sử). Bản đọc không có khóa này thì giao diện không hiện chỗ ghi chú.
- Ghi: `POST /api/v7/trips/note` với `target` là `{trip_id}` hoặc `{legacy_row_id}`, `note` là chuỗi (rỗng là bỏ ghi chú), cùng `customer_id`, `expected_version`, `idempotency_key` như mọi lệnh sổ.
- Lịch sử: sự kiện `trip_edit`, `legacy_edit` với `field` là `row_note`, trước → sau.

## Làm theo hai đợt

1. **Giao diện trên bản xem ở máy, dữ liệu giả (đợt này).** Người dùng bấm thử.
2. **Máy chủ, sau khi người dùng đồng ý:** bảng `row_note_rev`, hàm ghi, bản đọc, route, migration, harness PostgreSQL; thêm `row_note` vào `FREE_TEXT_FIELDS` của bot để chữ ghi chú không theo Lịch sử ra ngoài. PR chỉ merge khi có đủ cả hai đợt.

## Tiêu chí nghiệm thu

Đợt 1, dữ liệu giả: `test-so-khach-v7-ghi-chu-browser.js`, `test-so-khach-v7-model.js`. Đợt 2 kiểm lại với máy chủ thật.

- [x] Thêm, sửa, xóa ghi chú ở chuyến web và dòng sổ gốc; Thành tiền và các số nợ không đổi.
- [x] Chữ gõ không mất: bấm ra ngoài, lệnh bị từ chối, gõ tiếng Việt bằng bộ gõ có soạn chữ (Enter chọn chữ không ghi).
- [x] Chỉ bằng bàn phím: mở, ghi, bỏ, tiêu điểm về đúng dòng.
- [x] Lọc Ghi chú và Cần xử lý không chồng nhau; Esc về đủ bảng.
- [x] Chép vùng ô không kèm chữ ghi chú; điện thoại đọc được trong khung chi tiết.
- [ ] Người dùng tự đi hết luồng trên bản xem và xác nhận.

## Ảnh chụp giao diện

```json
{
  "page": "trang.html",
  "viewports": [[1280, 560], [1265, 560]],
  "states": [
    {"name": "1-bang", "note": "Tháng có một chuyến ghi chú", "shot": ".trip-card", "steps": []},
    {"name": "2-khung", "note": "Đang sửa ghi chú",
     "steps": [{"click": "tr:has(.has-note) .row-more"}, {"click": "[data-act=\"note\"]"}]}
  ]
}
```

## Hoàn tác

Đợt 1: revert PR. Đợt 2: bỏ route và phần giao diện; bảng chỉ thêm nên để lại, không ảnh hưởng số tiền.
