# Bộ cột phụ phí chung, sửa trên tiêu đề cột (COT-PHU-PHI-02)

Trạng thái: ĐÃ CHỐT hướng (người dùng, 4/12/2026, "Chốt bản C" và ba câu trả lời); cách làm dưới đây là ĐỀ XUẤT của Claude ([quyết định](../docs/decisions/cot-phu-phi-02.md)). Cùng ngày, + Cột phí đổi thành thêm cột riêng cho sổ đang mở: xem [Cột riêng của sổ](#cột-riêng-của-sổ-cot-phu-phi-03) ([COT-PHU-PHI-03](../docs/decisions/cot-phu-phi-03.md)); chỗ nào bên dưới nói + Cột phí thêm vào bộ chung thì theo mục đó. Từ 19/12/2026 nội dung menu và bước hỏi trước khi ẩn, bỏ cột theo [spec menu cột](v7-menu-cot.md) ([MENU-COT-01](../docs/decisions/menu-cot-01.md)); các dòng cũ dưới đây đã sửa theo đó.

## Người dùng và luồng

**Ai, khi nào:** người nhập sổ, mỗi ngày, khi gõ phí vào lưới chuyến như Sheet. Khi có loại phí mới (máy tách theo tên cột Sheet, khách có phí lạ), họ cần cột cho loại đó. Quản lý vài lần mỗi tháng, khi đổi tên hoặc ngừng dùng một loại phí.

**Câu hỏi theo thứ tự:**
1. Cột phí của sổ đang xem có đúng loại tháng này dùng không?
2. Loại đang nằm lẫn trong cột Khác thì đưa lên cột thế nào?
3. Đổi cột có làm mất số hay đổi tiền không? Có áp cho sổ khác không?

**Luồng trên Sổ khách (mọi người dùng):**
1. Tiêu đề mỗi cột phí riêng là nút có mũi tên ▾. Bấm thì mở menu ngay dưới tiêu đề:
   - nhãn nhóm "Áp dụng cho mọi sổ";
   - Dời sang trái (mờ ở cột đầu), Dời sang phải (mờ ở cột cuối);
   - Ẩn cột…: mở hộp hỏi ghi "Sổ này, tháng M/YYYY: <số tiền> đ → cột Khác" hoặc "Cột trống". Số là tổng khoản loại đó của các dòng đang hiện trong tháng.
2. Thanh "Chuyến trong tháng" có nút **+ Cột phí**, mở menu "Thêm cột ở mọi sổ":
   - liệt kê loại đang dùng chưa có cột, mỗi loại một dòng;
   - loại có tiền trong tháng ghi số ở mép phải, dưới nhãn "Ở cột Khác"; loại có số xếp trước, nhiều tiền trước, rồi theo tên;
   - mục cuối "Quản lý loại phụ phí" sang Quản trị › Loại phụ phí, chỉ quản lý có.
   Không còn loại nào để thêm thì menu ghi "Mọi loại phí đang dùng đã có cột".
3. Dời và thêm cột thì đổi ngay; ẩn, bỏ cột và thêm cột Cước tàu thì hỏi trước. Đổi xong có thông báo góc dưới trái, ví dụ "Đã ẩn cột Neo ở mọi sổ. <số tiền> đ của Neo nay nằm trong cột Khác.", có nút **Hoàn tác** và nút đóng.
   - Cột vừa thêm hoặc dời, hay cột Khác khi vừa ẩn cột có số, được tô nhạt khoảng 2 giây rồi mờ đi (từ 25/12/2026; trước đó tô tới khi đóng thông báo). Hoàn tác vẫn theo thông báo.
   - Khi tiền chuyển sang cột khác, bảng cuộn tới cột đó.
   - Sổ vẽ lại xong, focus về nút tên cột vừa đổi; ẩn cột thì về nút + Cột phí.
4. Hoàn tác gửi lại bộ cột trước đó, thông báo đổi thành "Đã hoàn tác.", không còn nút Hoàn tác.
5. Bàn phím: Enter/Space mở menu, mũi tên lên/xuống, Home/End đi giữa các mục, Esc đóng menu và trả focus về nút mở. Bấm ra ngoài thì đóng.
6. Tháng khóa vẫn đổi được cột (chỉ đổi cách hiện). Cột trống vẫn ẩn như SO-GON-07; menu của nó chỉ mở được khi cột đang hiện.

**Luồng ở Quản trị › Loại phụ phí (chỉ quản lý):**
1. Thẻ "Loại phụ phí" cuối dải Quản trị. Trang cùng khuôn trang Người dùng, ba thẻ, mỗi thẻ có tiêu đề, số đếm và một câu dẫn:
   - **Có cột trên sổ** (số cột), theo thứ tự trên sổ, mỗi dòng có số thứ tự cột; câu dẫn "Mọi sổ dùng chung các cột này, đúng thứ tự này. Dời, ẩn hay thêm cột: bấm tên cột trên Sổ khách.";
   - **Cộng vào cột Khác** (số loại), theo thứ tự danh mục, loại hệ thống cuối; nút **Thêm loại** ở đầu thẻ;
   - **Đã ngừng dùng**, chỉ hiện khi có; câu dẫn "Không chọn được cho khoản mới; khoản đã ghi giữ nguyên."
   Mỗi dòng: tên, nhãn "Chi hộ" nếu là khoản chi hộ, chữ phụ "12 chuyến · 3 sổ có khoản" hoặc "Chưa có khoản nào", một nút: **Sửa** (loại đang dùng) hoặc **Dùng lại** (loại đã ngừng).
2. **Sửa** mở dòng sửa tại chỗ: ô tên, ô chọn tính chất (Phí dịch vụ / Chi hộ), nút Ngừng dùng… (chữ đỏ), Thôi, Lưu ở mọi sổ; ghi chú "Tên và tính chất đổi ở mọi sổ, cả khoản đã ghi; số tiền không đổi." Đổi cả tên lẫn tính chất là hai lệnh: đổi tên trước, được rồi mới đổi tính chất.
   - Bấm Ngừng dùng… thì dòng đổi thành câu hỏi nền đỏ "Ngừng dùng Neo? Khoản mới ở mọi sổ không chọn được loại này. Cột Neo bỏ khỏi mọi sổ, tiền của loại này cộng vào cột Khác. Khoản đã ghi giữ nguyên." (câu về cột chỉ có khi loại đang có cột) cùng hai nút Thôi và Ngừng dùng; Thôi là nút được focus.
   - Dùng lại không hỏi, loại về nhóm Cộng vào cột Khác (không tự có cột).
3. **Thêm loại** mở một dòng nhập đầu thẻ Cộng vào cột Khác: tên, ô chọn tính chất, Thôi, Thêm. Loại mới vào nhóm Cộng vào cột Khác. Esc bỏ dòng đang sửa hay đang thêm; Enter trong ô tên bấm nút chính.
4. Loại hệ thống (Khác, Giảm trừ, Phụ phí ban đầu) không có nút; chữ phụ "Loại hệ thống, không sửa · …".
5. Khối **Lịch sử** cuối trang liệt kê 50 lần gần nhất: câu bên trái, "người làm · ngày giờ" (giờ VN) bên phải. Ví dụ:
   - "Ẩn cột Neo: Lưu bãi, Ghép, Điện" (bộ cột sau khi đổi);
   - "Thêm cột Cân hàng: Lưu bãi, Ghép, Cân hàng";
   - "Đổi thứ tự cột: Ghép, Lưu bãi";
   - "Đổi tên Neo → Neo cont";
   - "Neo: Phí dịch vụ → Chi hộ";
   - "Ngừng dùng Neo, bỏ cột", "Dùng lại Neo";
   - "Thêm loại Cân hàng (Phí dịch vụ)".

**Bị chặn:**
- Hai người cùng đổi cột: lệnh mang `expected_fee_type_ids` (bộ người gửi đang thấy). Bộ trên máy chủ khác thì `FEE_COLUMNS_CHANGED`. Trang tải lại danh mục và sổ rồi báo "Bộ cột vừa được người khác đổi. Đã tải bộ mới, thử lại nếu cần."
- Loại vừa bị ngừng dùng (`FEE_TYPE_INACTIVE`): báo, tải lại.
- Gửi lại cùng mã yêu cầu: trả kết quả cũ. Cùng mã mà khác nội dung thì `IDEMPOTENCY_CONFLICT`.
- Người không phải quản lý mở trang Loại phụ phí hay gọi `/api/v7/admin/fee-types`: 403 (`v7_role`).
- Tên loại trống, trùng (`FEE_TYPE_DUPLICATE`), quá 200 ký tự: báo ngay dưới ô, giữ chữ đang gõ.

## Đầu ra

Mọi sổ thấy cùng một bộ cột phí. Người nhập đưa một loại từ cột Khác lên cột, dời hay ẩn cột trong hai lần bấm, không mở hộp nào, có Hoàn tác. Danh mục sửa ở một trang riêng của quản lý, có Lịch sử. Máy không tự đổi cột nữa.

## Đối chiếu dữ liệu và code hiện có

| Cần | Có sẵn | Đổi / thêm |
| --- | --- | --- |
| Bộ cột của sổ | `book_fee_column` theo sổ; `_fee_columns(customer)` đọc bảng này; `get_ledger` trả `fee_columns` | `_fee_columns` đọc `fee_type.default_position` (giữ chữ ký, bỏ qua mã sổ), `get_ledger` không đổi |
| Đổi cột | `set_book_fee_columns(customer, version, key, ids)`, event sổ `set_book_fee_columns` | Bỏ hàm. Thêm `set_fee_columns(key, expected_ids, ids)`, ghi `fee_type_audit` (`fee_type_id` NULL), khóa tư vấn 771029 như danh mục |
| Ngừng dùng | `_change_fee_type` đặt `active=false` | Đặt luôn `default_position=NULL` |
| Đổi cột làm mới sổ | `get_ledger_stamp` đã gồm bảng `fee_type` | Không đổi: đổi `default_position` đổi dấu của mọi sổ |
| Sổ mới | `create_book_from_sheet`, `create_customer` ghi bộ mặc định vào `book_fee_column` | Không đổi. Bảng thôi đọc, giữ để hoàn tác có đủ bộ cột cho mọi sổ |
| Trang quản trị | `get_fee_types()` | Thêm `get_fee_type_overview()`: loại kèm `trips`, `books` (khoản chưa hủy), 50 dòng `fee_type_audit` mới nhất |
| Máy | `v7_inbox._auto_columns` (`best_columns`, MAY-PS-01) và `_header_columns` (`added_columns`) gọi `set_book_fee_columns` | Bỏ cả hai cùng hàm chọn cột; `tools/v7_split_fee_by_header.py` bỏ bước đặt cột |
| Giao diện | `so-khach-v7-fee-ui.js` hộp Cài đặt; nút `.fee-settings-open`; contact-ui mở hộp từ hồ sơ | Bỏ hộp; thêm `so-khach-v7-cot-phi-ui.js` và `.css` (menu tiêu đề, + Cột phí, thông báo có Hoàn tác qua `cong-no-thong-bao.js`); trang `loai-phu-phi.html`, `loai-phu-phi-ui.js`, `loai-phu-phi.css` |

## Giao tiếp frontend–backend

| Đường | Hàm | Vào | Ra |
| --- | --- | --- | --- |
| `POST /api/v7/fee-columns` | `set_fee_columns` | `idempotency_key`, `expected_fee_type_ids` (mảng số), `fee_type_ids` (mảng số, không trùng, loại đang dùng, không phải loại hệ thống) | `{fee_columns: [ids]}` |
| `GET /api/v7/admin/fee-types` | `get_fee_type_overview` | không | `{fee_types: [{…loại, trips, books}], events: [{id, at, actor, actor_name, fee_type_id, payload, before, after}]}` (`actor_name` do API thêm) |
| `POST /api/v7/fee-types`, `/api/v7/fee-types/update` | có sẵn | như cũ | như cũ; trang Loại phụ phí dùng |
| `POST /api/v7/books/fee-columns` | bỏ | | 404 |

Lỗi mới: `FEE_COLUMNS_CHANGED` (409, "Bộ cột vừa được người khác đổi. Tải lại rồi thử tiếp.").

Sau khi đổi cột, trang Sổ khách đọc lại danh mục (`/api/v7/fee-types`) và sổ. Sổ khác đang mở thấy bộ mới ở lần tự đọc lại sau, vì dấu sổ đổi.

## Kiểm

| Thao tác | Module | Kiểm | Bằng chứng |
| --- | --- | --- | --- |
| Đổi, dời, ẩn, thêm cột; bộ cũ khác; loại ngừng dùng, loại hệ thống, trùng; gửi lại | `set_fee_columns` | `tools/test_pg_v7_backend_fee_commands.py` | harness PostgreSQL |
| Ngừng dùng bỏ cột; dùng lại không thêm cột | `_change_fee_type` | như trên | harness |
| Mọi sổ thấy cùng bộ, sổ mới thấy bộ chung | `_fee_columns`, `get_ledger` | như trên, `test_pg_v7_backend_tao_so.py`, `test_pg_v7_backend_khach_web.py` | harness |
| Dấu sổ đổi khi đổi cột | `get_ledger_stamp` | `test_pg_v7_backend_read_stamp.py` | harness |
| Tổng quan danh mục, đếm đã dùng, Lịch sử | `get_fee_type_overview` | `test_pg_v7_backend_fee_commands.py` | harness |
| Quyền hàm | grants | `test_pg_v7_grants.py`, `v7_post_deploy_check.sql`, manifest | harness |
| Route, kiểm thân lệnh, admin 403 | `v7_api_tables`, `v7_api_validate`, `v7_role` | `tests/test_v7_ledger_api.py`, `tests/test_v7_role.py` | unittest |
| Máy không gọi đổi cột | `v7_inbox` | `tests/test_v7_inbox_headers.py`, `tests/test_v7_inbox_ps.py` | unittest |
| Menu tiêu đề, + Cột phí, thông báo, Hoàn tác, bàn phím, lỗi bộ cũ | Sổ khách | `preview/test-so-khach-v7-fee-browser.js` (phần COT-PHU-PHI-02) | Playwright |
| Ba nhóm, Sửa, Ngừng dùng hỏi trên dòng, Thêm loại, Lịch sử | trang Loại phụ phí | `preview/test-loai-phu-phi-browser.js` | Playwright |
| Bố cục 1280×560 | hai trang | ảnh bản thử, dữ liệu giả (`preview/ban-thu-du-lieu/loai-phu-phi.js`) | `ban-thu.js` |

## Triển khai

Migration `2026-12-04-v7-cot-phu-phi-chung.sql`, chạy sau `2026-12-03-v7-xoa-nhieu-dong.sql`, chạy lại được.
- Dọn `default_position` của loại đã ngừng dùng hoặc loại hệ thống (giữ đúng điều kiện của bộ chung).
- Thay `_fee_columns`, `_change_fee_type`; thêm `set_fee_columns`, `get_fee_type_overview`; bỏ `set_book_fee_columns`.

Không đổi bảng, dòng phụ phí, tiền hay version sổ. Không tăng `schema_level`, vì API mới gọi hàm mới chỉ sau khi DB có hàm: bộ đếm hàm của release bắt được DB thiếu hàm, như `dau-theo-so`.

Trước khi chạy:
- đo chỉ đọc trên `hao`: `default_position` đang đúng bảy loại;
- đếm số sổ có bộ cột riêng khác bảy cột (để ghi nhật ký);
- backup.

Sau khi chạy:
- `v7_post_deploy_check.sql`;
- đối soát tổng khách trước = sau;
- `get_ledger` của hai sổ trả cùng `fee_columns`.

Hoàn tác: `tools/migrations/2026-12-04-v7-cot-phu-phi-chung.rollback.sql` trả `_fee_columns`, `_change_fee_type`, `set_book_fee_columns` bản trước và bỏ hai hàm mới. `book_fee_column` vẫn còn nên mỗi sổ về bộ cũ. Hoàn tác DB thì phải trả cả code web bản trước (API mới gọi hàm mới).

## Cột riêng của sổ (COT-PHU-PHI-03)

ĐÃ CHỐT hướng (người dùng, 4/12/2026: "cái thêm cột thì chỉ thêm cho sổ đó thôi", chọn "Menu của cột riêng" và "Trả lại"); cách làm là ĐỀ XUẤT ([quyết định](../docs/decisions/cot-phu-phi-03.md)).

**Luồng trên Sổ khách:**
1. **+ Cột phí** (từ 25/12/2026 là dấu + cạnh chữ Khác, [menu hai nhóm](v7-menu-cot.md#nội-dung-từng-menu)). Bấm một loại thì loại đó thành cột riêng cuối cùng của sổ. Thông báo: "Đã thêm cột Bảo hiểm cho sổ này: <số tiền> đ tách khỏi cột Khác."
2. Cột riêng đứng sau bộ chung, tên có gạch chân đứt, chữ rê chuột "Cột X · chỉ sổ này: dời, bỏ, dùng cho mọi sổ".
3. Bấm tên cột riêng: menu có nhãn nhóm "Chỉ sổ này":
   - Dời sang trái, Dời sang phải: chỉ trong các cột riêng (cột riêng đầu tiên không dời trái qua cột chung);
   - **Bỏ cột…**: hộp hỏi "Bỏ cột X khỏi sổ này?" nói số tiền của tháng sang cột Khác hoặc "Cột trống";
   - nhóm sau: **Dùng cho mọi sổ** (vào cuối bộ cột chung, hiện ở mọi sổ).
4. Thông báo và Hoàn tác như luồng (3), (4) ở trên: "Đã dời cột X sang phải ở sổ này.", "Đã bỏ cột X khỏi sổ này. <số tiền> đ của X nay nằm trong cột Khác.", "Đã dùng cột X cho mọi sổ." Hoàn tác Dùng cho mọi sổ gửi hai lệnh: trả bộ chung, rồi trả cột riêng của sổ.
5. Cột chung giữ nguyên luồng (1) ở trên; thông báo dời ghi "ở mọi sổ".

**Bị chặn:**
- Loại vừa được người khác đưa vào bộ chung: lệnh cột riêng nhận `FEE_COLUMNS_CHANGED`, sổ tải lại và báo, không có Hoàn tác.
- Sổ vừa đổi ở máy khác: `STALE_LEDGER` như mọi lệnh sổ.
- Loại đã ngừng dùng, loại hệ thống, mã không có: `FEE_TYPE_INACTIVE`. Mã trùng, không phải số dương: `INVALID_COMMAND`. Không đổi gì: `NO_CHANGE`.

**Quản trị › Loại phụ phí:** hai thẻ đầu đổi tên thành "Có cột ở mọi sổ" và "Không có cột chung". Câu dẫn thẻ sau: tiền cộng vào cột Khác, trừ sổ đã thêm cột riêng cho loại đó. Chữ phụ của loại có cột riêng thêm " · cột riêng ở N sổ". Câu hỏi Ngừng dùng loại đó thêm "Cột riêng ở N sổ cũng bỏ, tiền cộng vào cột Khác." Lời nhắc sau Thêm loại, Dùng lại: "bấm + Cột phí trên Sổ khách".

**Đối chiếu dữ liệu:**

| Cần | Có sẵn (sau COT-PHU-PHI-02) | Đổi / thêm |
| --- | --- | --- |
| Cột riêng | `book_fee_column` còn nguyên, thôi đọc | `_fee_columns(customer)`: bộ chung theo `default_position`, rồi dòng `book_fee_column` của loại đang dùng, không phải loại hệ thống, `default_position` NULL, theo `position`, gắn `"book": true`; đánh lại số 1..n |
| Đổi cột riêng | không có | `set_book_fee_columns(customer, version, key, ids)` lệnh sổ (`_begin_command`/`_finish_command`, event `set_book_fee_columns` trước → sau `{fee_columns}`); loại đang ở bộ chung thì `FEE_COLUMNS_CHANGED` |
| Loại rời bộ chung | `set_fee_columns`, `_change_fee_type` | Xóa dòng `book_fee_column` của loại rời bộ chung (ẩn) hay ngừng dùng |
| Đếm sổ có cột riêng | `get_fee_type_overview` | Thêm `own_books` cho mỗi loại |
| Lịch sử sổ | câu `set_book_fee_columns` cũ | Danh sách trống ghi "không có" |

**Giao tiếp:** `POST /api/v7/books/fee-columns` → `set_book_fee_columns`; vào `customer_id`, `expected_version`, `idempotency_key`, `fee_type_ids` (mảng số); ra `{fee_columns: [ids], version}`.

**Kiểm:**

| Thao tác | Kiểm | Bằng chứng |
| --- | --- | --- |
| Thêm, dời, bỏ cột riêng; loại chung, hệ thống, ngừng dùng, trùng, cũ; gửi lại; Dùng cho mọi sổ và hoàn tác; ẩn, ngừng dùng bỏ cột riêng; `own_books` | `tools/test_pg_v7_backend_fee_commands.py` | harness PostgreSQL |
| Migration trả cột riêng cũ, chạy lại được, rollback | `tools/test_pg_v7_backend.py --migration-test`, `test_pg_v7_backend_fee_commands.py` (dựng lại sau migration 02) | harness |
| Quyền hàm | `test_pg_v7_grants.py`, `v7_post_deploy_check.sql`, manifest | harness |
| Route, kiểm thân lệnh | `tests/test_v7_ledger_api.py` | unittest |
| Menu cột riêng, + Cột phí cho sổ, Hoàn tác, lỗi bộ chung vừa đổi | `preview/test-so-khach-v7-fee-browser.js` (phần COT-PHU-PHI-03) | Playwright |
| Tên thẻ, "cột riêng ở N sổ", câu hỏi Ngừng dùng | `preview/test-loai-phu-phi-browser.js` | Playwright |

**Triển khai:** migration `2026-12-04-v7-cot-rieng-cua-so.sql`, chạy sau `2026-12-04-v7-cot-phu-phi-chung.sql`.
- Chỉ lần chạy đầu (khi chưa có `set_book_fee_columns`): xóa dòng `book_fee_column` của loại hiện không ở bộ chung mà từng ở bộ chung (theo `fee_type_audit`). Các dòng còn lại của loại không ở bộ chung là cột riêng được trả lại.
- Thay `_fee_columns`, `_change_fee_type`, `set_fee_columns`, `get_fee_type_overview`; thêm `set_book_fee_columns` (quyền `sokhach_app`).
- Không đổi bảng, dòng phụ phí, tiền hay version sổ; không tăng `schema_level`.

Trước khi chạy, đo chỉ đọc trên `hao`: số sổ và số loại có dòng `book_fee_column` ngoài bộ chung, số dòng migration sẽ xóa. Sau khi chạy: `v7_post_deploy_check.sql`, đối soát tổng khách trước = sau, `get_ledger` của một sổ có cột riêng trả cột đó với `"book": true`.

Hoàn tác: `2026-12-04-v7-cot-rieng-cua-so.rollback.sql` trả bốn hàm bản COT-PHU-PHI-02 và bỏ `set_book_fee_columns`. Dòng đã xóa lúc dọn không trả lại (đó là loại đã rời bộ chung). Hoàn tác DB thì trả cả code web bản trước.
