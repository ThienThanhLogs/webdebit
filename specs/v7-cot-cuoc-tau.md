# Cột Cước tàu, Nội địa, DV hải quan trên Sổ khách

Trạng thái: ĐÃ CHỐT mục đích (người dùng, 16/12/2026, chat); cách làm ĐỀ XUẤT; ĐÃ TRIỂN KHAI 16/12/2026 ([nhật ký](../docs/deploys/2026-12-16-cot-cuoc-tau.md)). Quyết định: [COT-CUOC-TAU-01](../docs/decisions/cot-cuoc-tau-01.md).

## Người dùng và luồng

Người lập sổ giữ công nợ một khách trong Excel, mỗi container một dòng: giá trọn gói, phí phát sinh, dịch vụ hải quan, cước nội địa, cước tàu, VAT, tổng. Khách tự trả cước tàu cho hãng tàu.

1. Ở sổ của khách, bấm "+ Cột phí", chọn Cước tàu (một lần cho cả sổ). Ba cột Cước tàu, DV hải quan, Nội địa hiện ra.
2. Với mỗi container: gõ Đơn giá trọn gói, Phí phát sinh (nếu có), Nội địa, Cước tàu. DV hải quan, VAT, Thành tiền máy tính.
3. Nhiều container: chép cả cột trong Excel, dán vào ô đầu, xem lại rồi ghi.
4. So Thành tiền từng dòng với cột tổng của Excel.

Bị chặn: tháng khóa; Nội địa số âm hoặc 0; chuyến đã xóa.

## Đầu ra

Bảng chuyến của sổ có Giá trọn gói (tên cột Đơn giá ở sổ này), Cước tàu, rồi DV hải quan, Nội địa, các cột phí, Khác, VAT: từ DV hải quan trở đi cộng ngang ra Thành tiền như file Excel (sửa đổi 17/12/2026). Gõ và dán được như Excel, Thành tiền bằng cột tổng của Excel.

## Đối chiếu dữ liệu và code hiện có

| Cột Excel | Trên web | Nguồn |
| --- | --- | --- |
| Giá trọn gói | Đơn giá | `trip_price_rev.unit_price_vnd`, đã có |
| Phí phát sinh | cột riêng của sổ | loại phụ phí thường, tạo ở Quản trị › Loại phụ phí |
| DV hải quan | DV hải quan | máy tính, không lưu |
| Cước nội địa | Nội địa | `trip_domestic_rev.domestic_vnd`, bảng mới |
| Cước tàu | Cước tàu | `trip_fee_line` loại hệ thống `ocean`, số âm |
| Cước tàu công ty trả thay khách | Cước tàu trả hộ | `trip_fee_line` loại thường tên cố định, số dương, không chịu VAT ([CUOC-TAU-TRA-HO-01](../docs/decisions/cuoc-tau-tra-ho-01.md)) |
| VAT 8% | VAT 8% | mốc VAT `row` của sổ, đã có |
| Tổng | Thành tiền | đã có |

Phụ phí âm đã đi đúng đường tiền từ trước (Giảm trừ), nên không thêm công thức nợ.

## Giao tiếp frontend–backend

- `GET /api/v7/ledger`: mỗi chuyến thêm `domestic_vnd` (chuỗi số hoặc null); `fee_columns` của cột Cước tàu có `"ocean": true`.
- `POST /api/v7/trips/domestic` → `set_trip_domestic(customer_id, expected_version, idempotency_key, trip_id, domestic_vnd)`: số nguyên dương dạng chuỗi, null là bỏ số. Lỗi: `INVALID_VND`, `TRIP_NOT_FOUND`, `MONTH_LOCKED`, `NO_CHANGE`, `STALE_LEDGER`. Sự kiện `trip_edit`, field `domestic_vnd`, trước → sau.
- Dòng sổ gốc: `GET /api/v7/ledger` trả `domestic_vnd` ở `legacy_rows`; ghi bằng `POST /api/v7/legacy/edit` với `field: "domestic_vnd"`, `value` là số nguyên dương dạng chuỗi, chữ trống là bỏ số. Sự kiện `legacy_edit`, trước → sau; không thêm bản sửa dòng, không phân bổ lại.
- `POST /api/v7/trips/fees/set` và các lệnh phụ phí: như cũ, loại `ocean` chỉ nhận số âm.
- `POST /api/v7/books/fee-columns`: nhận loại `ocean`. `POST /api/v7/fee-columns` (bộ chung) vẫn từ chối loại hệ thống.

## Hành vi và bất biến

- VND nguyên; thiếu số là NULL, không phải 0. DV hải quan chỉ tính khi đủ ba số.
- Ghi hoặc sửa Nội địa không đổi nợ, VAT, phân bổ của sổ.
- Cột Cước tàu trả hộ: tháng chưa có container nào được trả hộ thì ẩn, cả ở tháng hiện tại; nút "Hiện N cột phí trống" mở lại.
- Sổ không có cột Cước tàu: không đổi gì trên màn, không chọn được Cước tàu trong khung thêm khoản.
- Hàng chờ phụ phí theo bảng kho: bỏ khoản cước tàu và cước tàu trả hộ ra khỏi phép so; tách phí thì ghi lại khoản đó nguyên số.

## Tiêu chí nghiệm thu

- [x] Harness PostgreSQL ca `COT-CUOC-TAU.01`: loại luôn âm, làm cột riêng được, không vào bộ chung; Nội địa không đổi nợ; tháng khóa từ chối; VAT trên cả chuyến tính trên giá đã trừ cước tàu.
- [x] Migration chạy hai lần, rollback trả bản cũ, rollback dừng khi loại đã có khoản.
- [x] `test-so-khach-v7-cuoc-tau-browser.js`: thứ tự cột, cộng ngang các cột nền vàng và VAT bằng Thành tiền, chữ cam khi thiếu cước tàu, gõ, dán, xóa, Lịch sử, số âm, tháng khóa, cuộn ngang ở 1265×560, điện thoại.
- [x] `test-so-khach-v7-model.js`: tách giá, dấu số gõ, debit note mẫu v3.
- [x] `test-debit-note-v4.js`, `test-so-khach-v7-cuoc-tau-browser.js`: debit note v4 tách DV hải quan, Nội địa, cước tàu không cộng ([DEBIT-NOTE-07](../docs/decisions/debit-note-07.md)).
- [x] `test_v7_ps_queue.py`: cước tàu ngoài phép so và còn nguyên sau khi tách phí.
- [x] Cước tàu trả hộ và Nội địa của dòng sổ gốc: harness ca `CUOC-TAU-TRA-HO.01`, `test-so-khach-v7-cuoc-tau-browser.js`, `test-so-khach-v7-cong-thuc.js`, `test-debit-note-v4.js`.
- [ ] Người lập sổ tự nhập một tháng trên web và so từng dòng với Excel.

## Ảnh chụp giao diện

Ảnh Trước/Sau và bản bấm thử ở thẻ Theo dõi việc, dữ liệu giả.

## Hoàn tác

`2026-12-16-v7-cot-cuoc-tau.rollback.sql` cùng lúc với lùi code. Rollback dừng khi sổ nào đã có khoản Cước tàu: chuyển các khoản đó sang Giảm trừ trước, để nợ không đổi. Số Nội địa mất theo bảng, chép ra trước nếu cần.

## Câu hỏi mở

- Không có.
