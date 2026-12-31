# Ghi chú của từng ô ở bảng chuyến (GHI-CHU-CHUYEN-01)

Trạng thái: **ĐÃ TRIỂN KHAI** trên `hao` 23/12/2026 ([nhật ký](../docs/deploys/2026-12-23-ghi-chu-o.md)), [`GHI-CHU-CHUYEN-01`](../docs/decisions/ghi-chu-chuyen-01.md). Người dùng chọn "ghi chú cho một chuyến" và giao dựng bản xem ở máy (23/12/2026, chat). Bấm thử xong cùng ngày, người dùng chê mở ở ⋯ cuối dòng không tiện, muốn ghi ở ô bất kỳ bằng chuột phải: ghi chú chuyển từ mỗi chuyến một cái sang mỗi ô một cái. Bản chuột phải được nhận cùng ngày: người dùng giao làm phần lưu và đưa lên web.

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

1. Bấm chuột phải vào ô, chọn **Thêm ghi chú** (đã có thì **Sửa ghi chú**, **Xóa ghi chú**). Phím như Excel: Shift+F2 ở ô đang đứng, hoặc phím Menu. Bấm chuột trái vẫn là sửa ô.
2. Khung nhỏ mở dưới ô đó, con trỏ ở ô chữ. Enter ghi, Shift+Enter hay Alt+Enter xuống dòng, Esc bỏ. Bấm ra ngoài khi đã sửa chữ thì ghi, như ghi chú của Excel.
3. Ô có ghi chú có góc xanh. Rê chuột hay Tab tới ô thì đọc được: người ghi, ngày, rồi nội dung.
4. Nút **Ghi chú (n)** trên thanh bảng chuyến lọc bảng còn các chuyến có ghi chú; tháng không có ghi chú thì không có nút.
5. Bỏ ghi chú: Xóa ghi chú ở menu, nút Xóa trong khung, hoặc xóa hết chữ rồi Enter. Không hỏi lại, vì Lịch sử giữ chữ cũ.

## Hành vi và bất biến

- Một ô một ghi chú, tối đa 500 ký tự; mọi cột trừ STT, kể cả ô máy tính. Áp cho chuyến web (kể cả chờ kiểm, đã loại) và dòng chuyến sổ gốc, ở mọi tháng.
- Ghi chú bám theo tên cột, không theo vị trí: dời, thêm cột thì vẫn ở đúng ô. Cột đang ẩn thì ghi chú hiện ở ô Khác (cột phí) hoặc Số container, kèm tên cột, vẫn sửa được.
- Chuột phải ở ô đang gõ dở, ở chữ đang bôi, ở phiếu thu và dòng khác thì vẫn là menu của trình duyệt. Ô vừa bấm chuột trái mở ra mà chưa gõ gì thì vẫn là menu ghi chú: ô sửa đóng lại như Esc, không ghi gì.
- Mỗi lúc một menu: menu ghi chú đang mở mà bấm vào chính ô đó thì menu đóng.
- Không vào phép tính nào: Thành tiền, nợ, phân bổ, VAT không đổi. Ghi chú không làm dòng hiện "…" chờ máy chủ tính.
- Mỗi chuyến vẫn đúng một dòng 35px ([SO-KHACH-MOT-TO-01](../docs/decisions/so-khach-mot-to-01.md)).
- Góc xanh, khác góc cam của phụ phí cần xem ([PS-O-KHAC-01](../docs/decisions/ps-o-khac-01.md)); ô có cả hai thì góc xanh sang trái. Ghi chú không tính vào Cần xử lý.
- Không lên debit note, không theo khi chép ô sang Sheet, không gửi cho bot.
- Lệnh bị từ chối thì khung mở lại với đúng chữ vừa gõ, kèm câu "Chữ này chưa lưu". Người gõ đã sang ô khác thì khung không tự mở; mở ghi chú của ô đó thì
  chữ còn. Trong lúc ấy ô có ghi chú khác thì khung nêu cả ghi chú đó, và bấm ra ngoài khi chưa sửa chữ thì không ghi đè (NHAP-LIEU-01 (9)). Còn chữ chưa lưu mà đóng tab thì trình duyệt hỏi.
- Điện thoại chỉ đọc: góc xanh ở hàng, chữ ghi chú kèm tên cột nằm trong khung chi tiết của chuyến.
- Chuyến chờ vào sổ chưa có mã nên chưa ghi chú được.

## Đối chiếu dữ liệu và code hiện có

- **Không dùng cột `sokhach.trip.note`:** máy so đúng chữ của cột đó để nhận ra chuyến do nó dán (`ROAD_NOTE`, `SYNC_NOTE` ở `web/v7_sheet_queue.py`, `web/v7_api_sheet.py`, `web/v7_inbox.py`). Cột đó cũng không sửa được sau khi ghi (`trip_immutable`).
- Mẫu làm theo: `trip_domestic_rev` và `set_trip_domestic` (chuyến web hoặc dòng sổ gốc, chỉ thêm, đi kèm sự kiện Lịch sử). Khác mẫu ở chỗ đọc: `get_ledger` giữ nguyên, ghi chú có hàm đọc riêng `get_cell_notes`, nên không hàm tính tiền nào phải thay.
- Dấu theo sổ `get_ledger_stamp` đã tính version và Lịch sử, mỗi ghi chú làm cả hai tăng, nên bộ nhớ đọc của API không giữ bản cũ.
- Giao diện: phần mới `note` (`so-khach-v7-ghi-chu-ui.js`, `so-khach-v7-ghi-chu.css`); bộ lọc dùng chung với Cần xử lý ở `so-khach-v7-kieu-bang-ui.js`.

## Giao tiếp frontend–backend

- Bản đọc sổ: mỗi chuyến và dòng sổ gốc có `cell_notes`: `{ "<ô>": { "text", "by", "at" } }`, không có ghi chú là `{}` (`by` là tên ngắn như Lịch sử). API ghép khóa này từ `get_cell_notes`; đọc hỏng thì sổ vẫn mở, không có khóa, giao diện không hiện chỗ ghi chú và máy chủ ghi một dòng log.
- `<ô>` là một trong `container`, `carrier`, `shipper`, `consignee`, `event_date`, `route`, `unit_price_vnd`, `customs`, `domestic`, `other_fee_vnd`, `vat_vnd`, `amount_vnd`, hoặc `fee:<mã loại phụ phí>`. Máy chủ từ chối tên khác.
- Ghi: `POST /api/v7/trips/note` với `target` là `{trip_id}` hoặc `{legacy_row_id}`, `field` là `<ô>`, `note` là chuỗi (rỗng là bỏ ghi chú), cùng `customer_id`, `expected_version`, `idempotency_key` như mọi lệnh sổ.
- Lịch sử: sự kiện `trip_edit`, `legacy_edit` với `field` là `cell_note`, `cell` là `<ô>`, trước → sau.

## Làm theo hai đợt

1. **Giao diện trên bản xem ở máy, dữ liệu giả.** Người dùng đã bấm thử 23/12/2026.
2. **Máy chủ:** bảng `cell_note_rev`, lệnh `set_cell_note`, hàm đọc `get_cell_notes` (chỉ cấp cho app), route, migration, harness PostgreSQL; `cell_note` nằm trong `FREE_TEXT_FIELDS` của bot để chữ ghi chú không theo Lịch sử ra ngoài. Hai đợt đi chung một PR.

## Tiêu chí nghiệm thu

Đợt 1, dữ liệu giả: `test-so-khach-v7-ghi-chu-browser.js`, `test-so-khach-v7-model.js`. Đợt 2: `test_pg_v7_backend_ghi_chu.py` (ca `GHI-CHU.01`), `test_v7_ledger_api.py`, `test_zalo_bot_tools.py`; đi lại luồng bằng trình duyệt trên máy chủ thật và PostgreSQL dùng một lần, dữ liệu giả (23/12/2026).

- [x] Bấm chuột phải thêm được ghi chú ở mọi cột trừ STT; sửa, xóa ở chuyến web và dòng sổ gốc; Thành tiền và các số nợ không đổi.
- [x] Cột phí đang ẩn: ghi chú của nó vẫn thấy và sửa được.
- [x] Chữ gõ không mất: bấm ra ngoài, bấm phải sang ô khác, lệnh bị từ chối, gõ tiếng Việt bằng bộ gõ có soạn chữ (Enter chọn chữ không ghi).
- [x] Chỉ bằng bàn phím: mở, ghi, bỏ, tiêu điểm về đúng dòng.
- [x] Lọc Ghi chú và Cần xử lý không chồng nhau; Esc về đủ bảng.
- [x] Chép vùng ô không kèm chữ ghi chú; điện thoại đọc được trong khung chi tiết.
- [x] Người dùng xem bản đã code trên bản xem ở máy và đồng ý (23/12/2026).
- [x] Ghi chú còn sau khi tải lại trang, người thứ hai mở sổ thì thấy, xóa thì mất ở cả hai; gửi lặp không ghi hai lần.
- [x] Thân bản đọc sổ trước và sau khi ghi chú giống hệt, trừ version và Lịch sử.
- [x] Chữ ghi chú không có trong bất kỳ trả lời nào của công cụ bot.
- [x] Trên `hao`: tổng nợ từng khách trước và sau khi nâng DB trùng nhau.
- [ ] Sau hai tuần: đếm số ghi chú người dùng gõ.

## Ảnh chụp giao diện

```json
{
  "page": "trang.html",
  "viewports": [[1280, 560], [1265, 560]],
  "states": [
    {"name": "1-bang", "note": "Tháng có một chuyến ghi chú", "shot": ".trip-card", "steps": []},
    {"name": "2-khung", "note": "Đang sửa ghi chú ở ô Lưu bãi",
     "steps": [{"focus": "td.has-note.fee"}, {"press": "Shift+F2"}]}
  ]
}
```

## Hoàn tác

Lùi code là đủ: bảng ghi chú nằm yên, không hàm tiền nào đọc. Muốn bỏ hẳn thì chạy `2026-12-23-v7-ghi-chu-o.rollback.sql` rồi lùi code; rollback dừng với `CELL_NOTES_IN_USE` khi đã có ghi chú.
