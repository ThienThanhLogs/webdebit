# Tên chủ hàng nhiều sổ theo mặt hàng, giữ chuyến khi booking đổi tên (TEN-MAT-HANG-01)

Trạng thái: ĐÃ CHỐT hướng (người dùng, 8/12/2026); cách làm là ĐỀ XUẤT của Claude ([quyết định](../docs/decisions/ten-mat-hang-01.md)).

## Người dùng và luồng

**Ai, khi nào:** quản lý, khi Báo cáo tháng hay Việc cần làm báo chuyến booking "Mặt hàng trên booking khác mặt hàng của sổ". Thường gặp khi một khách có nhiều sổ theo mặt hàng mà booking ghi cùng một tên (mã khách) cho mọi mặt hàng.

**Câu hỏi theo thứ tự:**
1. Chuyến này của sổ nào?
2. Máy có tự làm đúng những lần sau không, hay lần nào cũng phải bấm?

**Luồng:**
1. Quản trị → Việc cần làm, sổ đang giữ chuyến (sổ tên booking dẫn tới, sai mặt hàng). Dòng chuyến ghi "Sheet ghi <mặt hàng>, khác mặt hàng sổ này · <lý do của sổ gợi ý đầu>", ô chọn sổ gợi ý thay ô chọn sổ cùng khách (tối đa ba sổ, sổ điểm cao nhất chọn sẵn, mỗi sổ ghi tên · mặt hàng, chữ rê chuột nêu lý do: "cùng tên", "cùng số khách", "cùng nơi đi", "cùng nơi đến", "cùng hãng tàu", "cùng shipper") và nút **"Vào sổ, nhớ tên"**.
2. Bấm nút: dòng hỏi lại tại chỗ như các việc khác của trang, "Gán tên «X» cho sổ Y (Z) · chuyến Z tên này tự vào sổ đó ở lượt máy sau, chưa giá; nợ chưa đổi". Bấm lần nữa: web gán tên (Lịch sử ở sổ Y như gán ở trang Khách). Dòng báo "Đã nhớ. Máy đưa chuyến vào sổ ở lượt sau."
3. Lượt máy sau: chuyến vào sổ Y, chưa giá; chuyến cùng tên khác mặt hàng vẫn vào sổ cũ. Báo cáo tháng hết dòng đó.
4. Ô chọn chỉ có sổ cùng mặt hàng với chuyến: sổ khác mặt hàng thì "nhớ" không đúng nữa. Không có sổ gợi ý nào thì dòng giữ như nay (Duyệt ở sổ, hay gán ở trang Khách).

**Booking đổi tên chủ hàng (A):** không có màn mới. Chuyến đã vào sổ ở lại; dòng booking tên mới hiện ở Việc cần làm của sổ tên mới dẫn tới (sai mặt hàng: có gợi ý như trên; cùng container ở sổ khác: "Container ở khách khác" như nay).

## Luật

**A. Chuyến "booking không còn dòng"** (`removed_trips`): một chuyến web lấy từ booking được giữ khi booking còn dòng cùng container (cùng số booking, hoặc ngày lệch ≤ 3) thuộc một trong:
- dòng READY gắn sổ này, hay chưa gắn sổ nào (như nay);
- dòng READY gắn sổ khác mà máy không tự đưa vào đó (`book_match` khác `COMMODITY_OK`);
- dòng chưa READY (thiếu thông tin) có container và ngày đọc được.

Dòng READY gắn sổ khác với `COMMODITY_OK` vẫn làm chuyến bị báo rồi xóa sau một giờ (chuyến chuyển sổ theo booking, như nay; từ 23/12/2026 chuyến có tiền thì chờ người). Mọi luật khác của [`MAY-XOA-CHUYEN-01`](../docs/decisions/may-xoa-chuyen-01.md) giữ.

**B1. Tên ở nhiều sổ** (`set_booking_name`, `POST /api/v7/admin/booking-names`): gán tên đã ở sổ khác được khi sổ đích và mọi sổ đang giữ tên đều có mặt hàng, không là sổ bộ, mặt hàng khác nhau từng đôi (sổ đích lưu trữ thì `CUSTOMER_ARCHIVED` như nay); không thì `BOOKING_NAME_TAKEN` như nay. API kiểm "tên đang dẫn chuyến vào sổ khác" (`Routes.booking`) bỏ qua sổ khác mặt hàng với sổ đích (cả hai có mặt hàng, không sổ bộ); các ca chuyến bộ và tên "gần trùng" giữ nguyên.

**B2. Chọn sổ** (`build_queue`): sau luật hiện có (tên web, `WEB_GHEP_KHACH`, tên sổ, tên khách, máy nhận tên viết khác), dòng có sổ sai mặt hàng (`COMMODITY_MISMATCH`) hay chưa có sổ thì xét tập sổ tên dẫn tới: sổ giữ tên booking đó, sổ bảng ghép trỏ tới, sổ cùng tên/tên khách, sổ máy nhận tên viết khác; chỉ sổ hoạt động, chưa lưu trữ, không đi bộ. Đúng một sổ cùng mặt hàng (khóa mặt hàng như `_pick_book`) thì chọn, `COMMODITY_OK`. Không thì giữ kết quả cũ. Tên ở hai sổ trên web thì `web_aliases` bỏ tên đó như nay, bước này chọn. Dòng PS (`project_ps`) của tên dẫn tới từ hai sổ, mọi đôi có mặt hàng khác nhau và không đi bộ: sổ nào có chuyến cùng container thì nhận, sổ khác bỏ qua dòng đó; tên dẫn tới các sổ không phân được theo mặt hàng giữ luật cũ (tên web thắng bảng ghép).

**B3. Gợi ý** (`v7_book_fingerprint.py`): từ các dòng READY của hàng chờ đã gắn sổ, mỗi sổ đi biển có bảng đếm theo đặc trưng: tên chủ hàng, tên gốc (bỏ mã HTH/TTH, số, dấu), số khách, nơi đi, nơi đến, tuyến, hãng tàu, shipper, mặt hàng, loại sầu riêng (hàng chờ chưa có cột nhà xe; phép đo có, nên số đo có thể lệch chút). Điểm một sổ = log tần suất sổ + Σ log((đếm + 0,1) / (tổng sổ + 0,1·(số giá trị + 1))) trên đặc trưng của dòng (giá trị chưa gặp ở đâu thì bỏ qua), như phép đo 8/12/2026. Chỉ sổ cùng mặt hàng với dòng, trừ sổ đang giữ; ba sổ điểm cao nhất. Lý do là các đặc trưng (trừ mặt hàng) mà sổ đã từng có đúng giá trị của dòng. Dựng một lần mỗi bản hàng chờ (cùng khóa bộ nhớ `cached_queue`), chỉ tính cho dòng bị giữ vì mặt hàng.

**B4. Lệnh nhớ** (`POST /api/v7/admin/booking-names/remember`, chỉ quản lý như gán tên): `{customer_id, expected_version, source_fingerprint, target_customer_id, target_version, idempotency_key, name}`. `name` là ô chủ hàng của dòng như trang thấy. Máy chủ chiếu lại sổ đang giữ, tìm dòng theo dấu vân dòng có gợi ý (`NEW` hay `CONFLICT`, `COMMODITY_MISMATCH`), sổ đích phải nằm trong gợi ý và `name` (chuẩn hóa tên booking) phải đúng ô chủ hàng của dòng. Kiểm `Routes.booking` (B1) rồi gọi `set_booking_name` trên sổ đích với `target_version`. Sổ đích đã có tên đó thì chuyển thẳng lệnh cho DB: bấm lại cùng khóa nhận kết quả cũ (`_begin_command`), khóa khác là `NO_CHANGE` (sau lượt máy dòng đã rời sổ, chiếu lại sẽ báo đổi). Dòng/sổ/tên đổi thì 409 `STALE_SHEET`.

## Đối chiếu dữ liệu (`hao`, 8/12/2026, chỉ đọc)

- Ca gốc: bốn chuyến cùng một số booking; ba dòng tên mã khách (dẫn tới sổ sầu riêng qua `WEB_GHEP_KHACH`), một dòng ô chủ hàng trống. Lịch sử sổ chuối: máy dán 08:32, xóa 12:02 (bốn `trip_delete` "may-theo-sheet").
- 2/69 chủ hàng có chuyến từ 9/2026 gửi nhiều mặt hàng; 9 nhóm sổ anh em (cùng tên khách) trong file tên khách trên `hao`; 104 tên `WEB_GHEP_KHACH`, 36 tên booking gán trên web.
- Dấu vân: số đo ở [quyết định](../docs/decisions/ten-mat-hang-01.md#vì-sao).

## Module → kiểm → bằng chứng

| Việc | Module | Kiểm |
| --- | --- | --- |
| A | `web/v7_sheet_queue.py` (`removed_trips`) | `tests/test_v7_ten_mat_hang.py`, `tests/test_sheet_queue.py` (ca đổi tên sang sổ sai mặt hàng giữ chuyến; sang sổ khớp vẫn báo; dòng thiếu tên giữ chuyến) |
| B1 DB | `tools/migrations/2026-12-08-v7-ten-nhieu-so.sql` (+ `.rollback.sql`: dừng `BOOKING_NAME_SHARED` khi còn tên ở hai sổ) | `tools/test_pg_v7_backend_khach_web.py` (hai sổ khác mặt hàng nhận một tên; cùng mặt hàng, sổ không mặt hàng, sổ bộ bị từ chối; bỏ tên ở một sổ không đụng sổ kia), `--migration-test` |
| B1 API | `web/v7_api_khach.py` | `tests/test_v7_api_khach.py` |
| B2 | `web/v7_booking_name_split.py`, `web/v7_sheet_queue.py`, `web/v7_ps_queue.py` | `tests/test_v7_ten_mat_hang.py` |
| B3 | `web/v7_book_fingerprint.py`, `web/v7_api_sheet.py` (`sheet_projection`, trường `suggested_books`) | `tests/test_v7_book_fingerprint.py` |
| B4 | `web/v7_api_sheet_remember.py`, `web/v7_ledger_api.py`, `preview/viec-can-lam-table.js`, `preview/viec-can-lam.js` | `tests/test_v7_sheet_remember.py`, `preview/test-viec-can-lam-table-browser.js` |

Model, trình duyệt, DB test và `hao` là các phạm vi riêng: phép đo dấu vân là dữ liệu thật chỉ đọc; test dùng dữ liệu giả.
