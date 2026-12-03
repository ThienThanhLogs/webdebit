# Sổ khách — xóa/hủy dòng: nút ⋯, ô tích, hộp hỏi có số nợ trước → sau (NUT-XOA-DONG-02)

Trạng thái: hướng **ĐÃ CHỐT** (người dùng, 3/12/2026, "Chốt C" trên bản thiết kế); cách làm dưới đây là **ĐỀ XUẤT** (Claude). **ĐÃ TRIỂN KHAI** trên `hao` 3/12/2026 (#782, [nhật ký](../docs/deploys/2026-12-03-xoa-nhieu-dong.md)).
Quyết định: [`NUT-XOA-DONG-02`](../docs/decisions/nut-xoa-dong-02.md).

## Mục tiêu và tiêu chí xong

Người dùng thấy ngay mỗi dòng làm được gì, xóa một hay nhiều dòng bằng một lối, và trước khi bấm biết số nợ của tháng đổi
ra sao. Xong khi:

1. Mọi dòng xóa/hủy được có nút ⋯ cuối dòng; không còn nút chỉ hiện khi rê chuột.
2. Tích nhiều dòng rồi "Xóa N dòng" xóa cả lô trong một lệnh; một dòng lỗi thì không dòng nào bị xóa.
3. Hộp hỏi ghi Phát sinh, Khách trả, Còn nợ cuối tháng trước → sau đúng bằng số thanh tháng hiện sau khi xóa (kể cả tháng có
   VAT, dòng sổ gốc, khoản thu sổ gốc, phiếu thu phân bổ nhiều tháng).
4. Xem trước không ghi gì: phiên bản sổ, sự kiện, idempotency, phân bổ giữ nguyên.
5. `npm run check` xanh; harness PostgreSQL có case mới; ảnh bản chạy dữ liệu giả 1280×720.

## Luồng người dùng

1. **Một dòng.** Bấm ⋯ cuối dòng → danh sách việc → "Xóa chuyến…". Hộp giữa màn hiện tên việc, dòng (chuyến, ngày, số tiền),
   "Đang tính số nợ sau khi xóa…", rồi các dòng trước → sau. Bấm "Xóa chuyến" → hộp đóng, dòng biến mất ngay; lệnh đi hàng
   chờ ghi nền như các lệnh nhập nhanh (`NHAP-NHANH-01`: đầu sổ "Đang lưu…", máy chủ từ chối thì đọc lại sổ và báo), nên không có băng
   "đã xóa". Esc hoặc "Thôi" đóng hộp, tiêu điểm về nút ⋯.
2. **Nhiều dòng.** Tích ô ở cột STT → thanh việc làm ở đầu sổ "Đã chọn N dòng · cộng X đ" → "Xóa N dòng" → cùng hộp, danh
   sách đủ các dòng → "Xóa N dòng". "Thêm phụ phí cho K chuyến" mở khung phụ phí nhiều chuyến có sẵn (PHU-PHI-01).
3. **Hủy phiếu.** ⋯ của phiếu → "Hủy phiếu…" → hộp có ô lý do (bắt buộc) và số trước → sau → "Hủy phiếu". Hủy phiếu
   không đi hàng chờ: chờ máy chủ trả lời rồi băng báo "Đã hủy phiếu … Lịch sử đã ghi lại." ⋯ của phiếu còn "Thêm tham
   chiếu" (phiếu chưa có) và "Thêm/Xem ảnh chứng từ"; 📎 vẫn hiện ở dòng phiếu như trước.
4. **Tháng khóa.** Không có ô tích; ⋯ có mục xóa mờ "mở khóa tháng trước". Phiếu thu tháng khóa vẫn hủy được như cũ.
5. **Lỗi.** Máy chủ từ chối khi tính thử (tháng khóa, sổ vừa đổi, dòng không còn) → câu lỗi trong hộp, nút đỏ không bấm được.
   Mất mạng khi tính thử → "Chưa tính được số nợ sau khi xóa" và nút "Tính lại".
6. **Chuyến Sheet không còn** ("Xóa trên web" của băng báo dòng Sheet bị xóa): cùng hộp, cùng lệnh.

## Đối chiếu dữ liệu

| Trên hộp | Nguồn | Ghi chú |
| --- | --- | --- |
| Phát sinh tháng M | `get_ledger.months[M].charges_vnd` trước/sau | cùng số ô Phát sinh của thanh tháng |
| Khách trả tháng M | `received_vnd` trước/sau | chỉ hiện khi đổi (hủy phiếu, xóa khoản thu sổ gốc) |
| Còn nợ cuối tháng M | `end_of_month_vnd` trước/sau | luôn hiện cho tháng có dòng bị xóa |
| Tổng còn nợ | `total_outstanding_vnd` trước/sau | hiện khi có tháng sau tháng cuối của dòng bị xóa |
| Số tiền của dòng | `amount_vnd` (chuyến), `counted_vnd` (sổ gốc), `amount_vnd` (điều chỉnh, phiếu) của bản GET đang vẽ | chỉ hiện, không tính |

Máy chủ trả các tháng có ít nhất một trong ba số đổi; trang không tự cộng trừ (ARCH-03). Xóa/hủy dòng cuối của một tháng
thì tháng đó thôi có trong `get_ledger`, nên số "sau" của tháng là null: hộp ghi Phát sinh/Khách trả về 0 và câu "Tháng này
không còn dòng nào nên thôi hiện trong sổ", không ghi Còn nợ cuối tháng của tháng đó (harness: hủy phiếu ở tháng chỉ có phiếu đó).

## Máy chủ

- `sokhach.delete_rows(customer_id, expected_version, idempotency_key, rows jsonb)`: `rows` 1–50 phần tử
  `{"kind":"trip"|"legacy"|"adjustment","id":n}`, không trùng. Gọi lần lượt `delete_trip`, `delete_legacy_trip`,
  `delete_month_adjustment` với khóa con `<khóa>#<thứ tự>` và phiên bản nối tiếp, trong cùng giao dịch; xong thì
  `_finish_command` cho khóa ngoài. Gửi lại cùng khóa trả kết quả đã lưu. `POST /api/v7/rows/delete`.
- `sokhach.preview_delete_rows(customer_id, expected_version, idempotency_key, rows jsonb)`: `rows` như trên, hoặc đúng một
  `{"kind":"receipt","pid":"…"}`. Đọc `get_ledger` trước, chạy `delete_rows` (hoặc `void_receipt` với lý do tạm) trong khối
  con, đọc lại, ném `DELETE_PREVIEW_ROLLBACK` để hoàn tác, trả `{months:[{month, charges_before, charges_after,
  received_before, received_after, end_before, end_after}], total_before, total_after}`. `POST /api/v7/rows/delete/preview`;
  API không coi là lệnh ghi (không chạm hàng chờ, không làm nóng bộ nhớ đọc).
- Migration `2026-12-03-v7-xoa-nhieu-dong.sql` (có rollback), không tăng `schema_level` (bảng băm hàm của release bắt DB
  thiếu hai hàm). Không đổi bảng, view, dữ liệu, hàm có sẵn. Chạy lại được.

## Giao diện

- Phần mới `so-khach-v7-row-act-ui.js`: ô tích + thanh việc làm (thay thanh chọn của `so-khach-v7-fee-ui.js`), danh sách ⋯,
  hộp hỏi giữa màn. Bỏ thùng rác (`deleteMark`), hộp chèn dưới dòng (`askBox`) và đường xóa/hủy cũ của
  `so-khach-v7-edit-ui.js`.
- Nút ⋯ nằm tuyệt đối trong ô cuối của dòng, nên bảng không thêm cột và hàng giữ chiều cao cũ. Cột Thành tiền chừa lề phải
  42px ở mọi hàng (tiêu đề, chuyến, điều chỉnh, dòng cộng) để số vẫn thẳng mép với tổng; ở danh sách phiếu ⋯ nằm giữa cột cuối.
- Màu, cỡ chữ, bo góc qua token (`lint:tok`).

## Kiểm

| Thao tác | Module | Kiểm | Bằng chứng |
| --- | --- | --- | --- |
| Xóa nhiều dòng, tất cả hoặc không | `delete_rows` | harness PG case mới | log harness |
| Tính thử không ghi gì, số = sau khi xóa thật | `preview_delete_rows` | harness PG | log harness |
| Route, kiểm thân lệnh | `v7_api_*` | `tests/test_v7_ledger_api.py` | `npm run check` |
| ⋯, ô tích, thanh, hộp, Esc, tiêu điểm | phần row-act | test trình duyệt | `npm run check` |
| Bố cục 1280 | CSS | ảnh bản chạy dữ liệu giả | PR |
