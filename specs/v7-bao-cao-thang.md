# Báo cáo tháng: khách, cont, đối chiếu booking ↔ Sheet ↔ web

> Từ 17/12/2026: nhãn "Khớp booking", số chuyến đã tính cạnh Phát sinh, bộ lọc "Chờ lượt so" và "Chưa tính tiền" ([AUDIT-UX-1217](audit-ux-2026-12-17.md), BC-01 tới BC-03).

Trạng thái: ĐÃ CHỐT (người dùng, 16/11/2026, [`BAO-CAO-THANG-01`](../docs/decisions/bao-cao-thang-01.md)): bố cục, cột Web, tháng theo ngày chuyến, bản chép 0đ. Thêm 19/11/2026 ([`BAO-CAO-THANG-02`](../docs/decisions/bao-cao-thang-02.md)): hàng "Booking có, web chưa có" và lý do máy giữ, chỗ hiện do người dùng chốt. Thêm 29/11/2026: từ khi thôi Sheet sổ nợ, bỏ cột Sheet, chỉ so booking với web (người dùng đồng ý; mục [Sau khi thôi Sheet sổ nợ](#sau-khi-thôi-sheet-sổ-nợ-chỉ-so-booking-với-web-r2-từ-1122026)). Cách làm là ĐỀ XUẤT của Claude.

## Người dùng và luồng (bước 1, bắt buộc với frontend)

Người mở: chủ sổ, sếp (trên 40 tuổi, Chrome thấy khoảng 1280×560). Chỉ xem, không ghi. Gắn với chỉ số M2 của [`UX-NEN-01`](../docs/decisions/ux-nen-01.md): mỗi container của booking có đúng một chuyến.

Câu hỏi mang tới, theo thứ tự:

1. Tháng này booking có bao nhiêu cont, Sheet và web đã ghi bao nhiêu, thiếu mấy? (bảng tổng)
2. Có những khách nào, mỗi khách loại gì, đi bao nhiêu cont? (bảng theo khách)
3. Khách nào lệch, lệch cont nào, sửa ở đâu? (chip Cần xem, bung danh sách cont, link Mở sổ)
4. Chuyến nào booking có mà web chưa có, máy giữ vì sao, ai phải làm? (hàng "Booking có, web chưa có", bấm mở danh sách; BAO-CAO-THANG-02)

Luồng:

1. Mở mục **Báo cáo tháng** ở menu trái. Mặc định là tháng hiện tại.
2. Nhìn thứ nhất: bảng tổng Booking / Sheet sổ nợ / Web, theo Biển, Bộ, Tổng. Ba hàng lệch ("Booking có, Sheet chưa ghi", "Booking có, web chưa có", "Sheet có, web chưa có") tô đỏ khi khác 0.
   - Tên hàng "Booking có, web chưa có" là nút (khi khác 0): bấm thì mở ngay dưới bảng tổng danh sách chuyến, mỗi dòng: Ngày chuyến, Container, Loại, Chủ hàng trên booking (kèm sổ nếu khác tên), lý do máy chưa đưa vào web, Xử lý (Tự hết khi Sheet ghi / Cần người / Máy tự làm / Xem trong sổ, kèm link Mở sổ hoặc Việc cần làm; tên chủ hàng chưa gắn sổ, `NO_BOOK` và `ROAD_NO_TAB`, kèm link Trang Khách). Bấm lại thì thu. Lý do chỉ tải khi mở; địa chỉ giữ `webchua=1`.
3. Nhìn thứ hai: bảng theo khách. Cột: Khách (kèm mặt hàng), Loại, Booking, Sheet, Web, Cần xem, Tiền trên Sheet. Khách có lệch lên đầu. Có ô "Chỉ khách cần xem" và nút lọc Tất cả / Biển / Bộ.
4. Bấm một khách: bung danh sách cont. Cột: Container, Ngày chuyến, Booking (ngày, số booking), Sheet (dòng, khối tháng nếu khác, tiền), Web (ngày), Tình trạng. Dưới danh sách có link "Mở sổ tháng …". Bấm lại thì thu.
   - Khách có chuyến web chưa có: mở khách thì trang đọc lý do (cùng `/missing`, mỗi tháng một lần). Chuyến máy giữ vì tên chủ hàng chưa gắn sổ (`NO_BOOK`, `ROAD_NO_TAB`) thì link là "Gán tên «…» vào sổ ở trang Khách": máy chỉ nhận đúng tên đã gán, còn sổ báo cáo đoán theo tên bỏ số đuôi mở ra không có chuyến đó. Link Mở sổ chỉ còn khi khách đã có chuyến trên web; khách chưa rõ sổ thì link này thay câu "máy chưa đoán được sổ". Người dùng không phải quản lý (QUYEN-01) thấy câu, không có link. Lý do chưa tải xong hay lỗi thì link như cũ (người dùng báo 3/12/2026).
5. Đổi tháng bằng ‹ › hoặc ô chọn tháng. Tháng, ô lọc và biển/bộ giữ trên địa chỉ để gửi link.

Sửa ở đâu: Sheet vẫn là sổ chính thức tới ngày chuyển hẳn ([`SONG-SONG-01`](../docs/decisions/song-song-01.md)), nên chỗ thiếu sửa trên Sheet. Lượt máy sau tự cập nhật. Chuyến web sửa trong sổ.

Không có điều kiện bị chặn vì trang không ghi gì.

## Đầu ra

- Trang `/bao-cao-thang.html`, mục thứ năm của menu trái.
- Đọc `GET /api/v7/report/month?month=YYYY-MM`.
- Tháng 10/2026 trên `hao` cho cùng số với file Excel đối chiếu đã gửi người dùng: booking 463, Sheet 460–461, thiếu 2–3, tùy Sheet sửa thêm.

## Đối chiếu dữ liệu và code hiện có (bước 2)

- **Booking ↔ Sheet:** `tools/v7_booking_check.py` đã đọc sổ gốc và hai bản chụp mỗi giờ (KIEM-BOOKING-01). `evaluate()` trả thêm `month_report()`, ghi `booking-report.json` cạnh `booking-check.json`, cùng lượt đạt; lượt lỗi giữ file cũ.
  - Mỗi dòng có: `tab`, `row`, `block` (khối tháng Sheet), `cont`, `family` (`BIEN`/`BO`/null), `amount_vnd` (chuỗi hoặc null), `date` (ngày Sheet), `status`, `booking` {`date`, `owner`, `ref`}.
- **Trạng thái:**
  - `khop`: Sheet ghép booking.
  - `lech_ngay`: lệch 4–31 ngày.
  - `khong_booking`: Sheet có ngày, booking không có.
  - `khong_ngay`: Sheet không ngày.
  - `chep`: bản chép 0đ.
  - `ngoai`: hàng nhập, bán cước.
  - `thieu`: booking có, Sheet chưa ghi. Tab là sổ đoán theo tên chủ hàng, nên dòng này ghép chuyến web ở mọi sổ (cùng container, lệch không quá 3 ngày, gần nhất trước, sổ id nhỏ trước) và chuyển sang sổ có chuyến web; tab đoán giữ ở `guess_tab`. Các trạng thái khác chỉ ghép trong sổ của tab.
  - Chuyến trước tháng đầu của tab khách chỉ đếm ở `before_book`.
- **Web:** hàm đọc mới `sokhach.get_trip_month(date)` trả:
  - `books` (id, tên, mặt hàng, biển/bộ của mọi sổ đang hoạt động);
  - `trips` (sổ, ngày, container, nguồn web/sổ gốc) có container, ngày từ 3 ngày trước tới 3 ngày sau tháng.

  Không có hàm sẵn nào đếm chuyến theo sổ và tháng ngày chuyến: các hàm đang có đều theo tháng nợ.
- **Ghép tên tab ↔ sổ:** theo tên, bỏ khoảng trắng thừa, như `may-chay-booking.js`. Tên trùng thì không ghép.
- **Định dạng:** `CongNoFormat.short`, `dateText`, `monthTitle`, `loadError`. Thanh đầu, nút tháng theo Bảng thu.

## Giao tiếp frontend–backend (bước 5)

`GET /api/v7/report/month[?month=YYYY-MM]`, sau xác thực danh tính như mọi route. Không có `month` thì lấy tháng hiện tại theo giờ VN. Tháng sai dạng, sau tháng hiện tại, hoặc có tham số khác: 422 `INVALID_MONTH`.

Trả về:
- `month`, `now`, `checked_at`, `start`, `end`, `current`, `before_book`.
- `state`:
  - `ok`;
  - `stale`: lượt đạt gần nhất cũ hơn lượt liền trước lượt theo lịch;
  - `none`: chưa có file;
  - `outside`: tháng ngoài khoảng có booking.
- `totals.{BIEN,BO,ALL}` có các trường:
  - `booking`, `sheet`: null khi chưa có số;
  - `web`, `thieu`, `khong_booking`, `lech_ngay`, `khong_ngay`, `chep`, `ngoai`, `chi_web`, `web_thieu`;
  - `web_chua`: chuyến booking (`khop`, `lech_ngay`, `thieu`) không có chuyến web nào ghép; `thieu_web`: phần trong đó Sheet cũng chưa ghi (chưa nằm ở `web_thieu`);
  - `amount_vnd` (chuỗi), `issues`.
- `customers[]`: các trường như trên, kèm `name` (tên tab, hoặc null), `owner` (chủ hàng khi chưa rõ sổ), `book_id`, `commodity`, `families`, `rows` (từng cont, thêm `web` {`date`, `source`} hoặc null).

Lỗi tải thì trang hiện câu theo mẫu `loadError` và nút Thử lại.

`GET /api/v7/report/month/missing[?month=YYYY-MM]` (BAO-CAO-THANG-02), cùng kiểm tháng như trên. Trả `month`, `state`, `checked_at`, `now`, `rows[]`: mỗi chuyến booking chưa có chuyến web, gồm `name` (sổ trong báo cáo), `owner` (chủ hàng trên booking), `book_id`, `cont`, `family`, `date`, `ref`, `status`, `reason` (mã), `machine_book` (sổ máy chọn, hoặc null), `source` (16 ký tự đầu dấu vân dòng booking đang chờ ở sổ đó, hoặc null). Mã lý do:

| Mã | Nguồn | Ai làm |
| --- | --- | --- |
| `CONTAINER_REUSED_OR_CHANGED` | chiếu sổ (WAITING): sổ đã có container ở ngày khác, booking không có thêm dòng (DU-CHUYEN-01, từ 10/2026) | Xem trong sổ (máy coi là cùng chuyến; chuyến khác thật thì nhập tay) |
| `NO_BOOK` | hàng chờ biển: tên chủ hàng không ra sổ | Cần người |
| `COMMODITY_MISMATCH`, `COMMODITY_UNKNOWN`, `ROAD_BOOK` | hàng chờ biển (`book_match`) | Cần người |
| `ROAD_NO_TAB`, `ROAD_TAB_FAR`, `ROAD_AMBIGUOUS_TAB` | hàng chờ bộ (`skipped`) | Cần người: gán tên chủ hàng ở thẻ Khách; chọn sổ ở Sổ khách hoặc Việc cần làm ([`WEB-CHINH-01`](../docs/decisions/web-chinh-01.md), 25/11/2026) |
| `ROAD_EARLY` | hàng chờ bộ (`skipped`) | Xem trong sổ: trước 10/2026 máy không tự thêm, chủ sổ xem sót tiền hay booking ghi lặp ([`DU-CHUYEN-01`](../docs/decisions/du-chuyen-01.md) (3)); không nói "đã tính" vì chưa ai kết luận |
| `ROAD_NO_BOOK`, `ROAD_AMBIGUOUS_SOURCE` | hàng chờ bộ (`skipped`) | Cần người |
| `NEEDS_REVIEW` | chiếu sổ (CONFLICT) | Cần người |
| `DISMISSED` | chiếu sổ: người đã bấm "Đã xem, hết báo" ở Việc cần làm | Đã xem |
| `MONTH_LOCKED` | chiếu sổ: tháng khóa trước 10/2026 | Cần người: "Duyệt trong sổ" mở thẳng hàng có nút Duyệt |
| `NEXT_RUN` | chiếu sổ: NEW | Máy tự làm |
| `IN_BOOK_OTHER_DATE` | chiếu sổ không hiện dòng: sổ đã có chuyến | Xem trong sổ |
| `FUTURE`, `NOT_IN_SOURCE`, `SOURCE_INCOMPLETE` | ngày sau hôm nay; không còn trong bản chụp; dòng booking thiếu thông tin | Máy tự làm / Tự hết khi Sheet ghi |
| `UNKNOWN`, `NOT_CHECKED` | không đọc được nguồn hay sổ; quá 40 sổ | — |

Chiếu sổ dùng đúng `sheet_projection` / `road_projection` của tab Việc cần làm, mỗi sổ một lần.

**Link của từng dòng (23/12/2026).** Mỗi link tới thẳng chuyến của dòng, không tới đầu một trang chung; chuyến cần người đứng đầu danh sách.

| Dòng | Link | Tới đâu |
| --- | --- | --- |
| `MONTH_LOCKED` | Duyệt trong sổ | Sổ khách `?customer=&month=&nguon=<source>&mo=baocao`: tô đúng hàng chờ, nút Duyệt nằm ngay đó. Mọi login bấm được |
| Cần người, máy đã chọn sổ | Việc cần làm | `?so=<sổ>&nhom=new` hay `checks`: mở sẵn đúng sổ, đúng nhóm. Chỉ quản lý; người dùng thấy "quản lý xử lý" |
| Xem trong sổ | Mở sổ | Sổ khách `&cont=<số cont>&mo=baocao`: tô chuyến cùng số cont đã có, kể cả ở tháng khác, để người xem so |

`mo=baocao` làm thanh trên sổ có link "Về Báo cáo tháng" về đúng tháng, danh sách đang mở.

## Sau khi thôi Sheet sổ nợ: chỉ so booking với web (R2, từ 1/12/2026)

Trạng thái: người dùng đồng ý ngày 29/11/2026 (chat, qua phiên audit bàn giao): "bỏ cột Sheet ở Báo cáo tháng, chỉ so booking với web". Cách làm dưới đây là ĐỀ XUẤT của Claude ([R2 của spec gỡ mã](go-ma-theo-sheet-so-no.md)). Chỉ có hiệu lực khi có file công tắc `/etc/webdebit/debt-sheet-off` (runbook tắt máy, bước 6); trước đó trang như cũ.

**Bài toán.** Từ 1/12 không ai gõ Sheet sổ nợ, nên cột Sheet thành số chết. Thêm nữa, `booking-report.json` chỉ do phép kiểm Sheet ghi, chế độ `--booking-only` không ghi, nên trang sẽ hiện số cũ, rồi báo sai "tháng ngoài khoảng". Câu hỏi số 1 đổi thành: tháng này booking có bao nhiêu cont, web đã ghi bao nhiêu, thiếu mấy. Hành động chính giữ nguyên: mở danh sách "Booking có, web chưa có", mở khách, mở sổ. Không thêm khối, không đổi bố cục; chỉ bỏ cột và hàng Sheet, đổi chữ.

**Dữ liệu.**

- Job `tools/v7_booking_check.py`: lượt so sổ web với booking (`run_web_safely`, `DU-CHUYEN-01`, mỗi giờ, cả trước và sau 1/12) ghi thêm `booking-report-web.json` cạnh `booking-web.json`, cùng lượt đạt.
  - Cùng dạng `booking-report.json`, thêm `"compare": "web"`.
  - Mỗi dòng là một chuyến web (chuyến web hay dòng chuyến sổ gốc, kèm `customer_id` là mã sổ), hoặc một chuyến booking chưa có trên web (`thieu`).
  - Ghép bằng đúng luật của `evaluate_web`: cùng container, lệch không quá 3 ngày, một đối một; lệch 4–31 ngày là lệch ngày.
  - Không có "bản chép 0đ": chuyến web chưa giá vẫn là chuyến.
- API `GET /api/v7/report/month`: có file công tắc thì đọc `booking-report-web.json`, chưa có thì `booking-report.json` như cũ. `/missing` dùng cùng nguồn. Body thêm `compare: "web"`; `sheet` là null.
  - Dòng chuyến web ghép lại với chuyến web lúc mở trang theo chính ngày chuyến web.
  - Chuyến web không ghi ngày (dòng sổ gốc) mà lượt so đã khớp booking thì mang `web_khong_ngay`: đếm là web đã ghi, không phải "web chưa có"; không có ngày hay tiền trong bảng chuyến (sửa 23/12/2026, trước đó 204 chuyến như vậy bị báo thiếu, 169 ở tháng 7).
  - Chuyến web ghi sau lượt so là `chi_web`. Ở chế độ này nó là "chờ lượt so", không đếm vào `issues`.

**Trang** (chỉ khi `compare` là `web`):

| Chỗ | Hiện |
| --- | --- |
| Bảng tổng (Biển, Bộ, Tổng) | Booking có · Web đã ghi · Booking có, web chưa có (bấm mở danh sách như cũ). Bỏ "Sheet sổ nợ đã ghi", "Booking có, Sheet chưa ghi", "Sheet có, web chưa có" |
| Ghi chú dưới bảng tổng | "So booking với sổ web theo lượt máy lúc HH:MM dd/mm; web theo lúc mở trang." Giữ câu hai tab booking và câu số dư đầu kỳ; bỏ câu "chuyến mới thường lên Sheet chậm" |
| Bảng theo khách | Khách · Loại · Booking · Web · Cần xem. Bỏ cột Sheet và "Tiền trên Sheet" (từ 12/12/2026 thêm Phát sinh, [mục dưới](#tiền-theo-khách-bao-cao-thang-03)) |
| Danh sách cont | Container · Ngày chuyến · Booking · Web · Tình trạng (từ 12/12/2026 thêm Đơn giá, Phụ phí, Thành tiền) |
| Chip Cần xem | Web chưa có N (đỏ) · Booking không có N (đỏ) · Lệch ngày N · Không ngày N (vàng) · Chờ lượt so N (xám) |

Tình trạng một chuyến:

| Mã | Chữ | Màu |
| --- | --- | --- |
| `khop` | Khớp; chuyến web đã xóa sau lượt so thì "Web chưa có" | xanh; vàng |
| `lech_ngay` | Lệch ngày N ngày | vàng |
| `thieu` | Web chưa có; web vừa ghi sau lượt so thì "Khớp" | đỏ; xanh |
| `thieu`, `khop` kèm `cho_ngay` (booking đi từ ngày mai trở đi, web chưa có; 18/12/2026) | Chờ ngày dd/mm | xám |
| `khong_booking` | Booking không có | đỏ |
| `khong_ngay` | Web không ghi ngày | vàng |
| `ngoai` | Không thuộc biển/bộ | xám |
| `chi_web` | Web mới ghi, chờ lượt so | xám |

Câu báo trạng thái:

- `none`: "Chưa có kết quả so booking với sổ web. Máy chạy mỗi giờ từ 7 tới 22 giờ; bảng dưới chỉ có số web."
- `stale`: "Số so booking là của lượt HH:MM dd/mm, cũ hơn một giờ: lượt máy gần nhất chưa chạy xong hoặc bị lỗi."
- `outside`: giữ câu cũ (tháng trước khi có đủ hai bảng booking).

## Tiền theo khách (BAO-CAO-THANG-03)

Trạng thái: người dùng chốt ngày 12/12/2026 ([`BAO-CAO-THANG-03`](../docs/decisions/bao-cao-thang-03.md)). Chỉ ở báo cáo sổ web
(`compare: "web"`).

**Câu hỏi.** Tháng này mỗi khách đi bao nhiêu cont, ra bao nhiêu tiền; bung một khách thì thấy giá từng cont và biết tiền các cont
cộng lại ra số ở hàng khách thế nào. Đã thu, còn nợ không ở trang này (Tổng quan lọc tháng, có link ở ghi chú).

**Dữ liệu.**

- `get_trip_month(date)`: mỗi chuyến thêm `status` (chuyến web: `confirmed`/`pending_review`; dòng sổ gốc: null), `debt_month`,
  `unit_price_vnd`, `other_fee_vnd`, `amount_vnd` (chuỗi hoặc null). Chuyến web như dòng chuyến của `get_ledger` (giá bản mới nhất,
  `_trip_total` có VAT theo dòng, chỉ chuyến đã xác nhận); dòng sổ gốc như `_legacy_current` (`counted_vnd`; đơn giá trống và tiền
  tính 0 thì null). Migration `2026-12-12-v7-bao-cao-thang-gia.sql`, hoàn tác `.rollback.sql`.
- `GET /api/v7/report/month`: `web` của mỗi dòng mang thêm các trường trên. Khi `compare` là `web`, API đọc thêm
  `get_month_customers(tháng)` và gắn `charges_vnd` cho mỗi khách: sổ đang hoạt động không có trong danh sách tháng là `"0"`, chủ hàng
  chưa có sổ web là null.

**Trang.**

| Chỗ | Hiện |
| --- | --- |
| Ghi chú dưới bảng tổng | Thêm "Phát sinh: tiền chuyến, phụ phí, điều chỉnh của tháng, đơn vị đồng. Đã thu, còn nợ: Tổng quan tháng MM/YYYY" (link `/dashboard-v7.html?thang=`) |
| Bảng theo khách | Tiêu đề hai tầng: Khách · Loại · Số cont (Booking, Web) · Cần xem · Phát sinh (đ). Đủ đồng; 0 là "–", null là "—". Dòng khớp ghi chữ nhạt "Khớp". Cuối bảng "Cộng N khách" (cont, tiền của khách đang hiện) |
| Bung một khách | Container · Ngày chuyến · Booking · Web · Đơn giá · Phụ phí · Thành tiền · Tình trạng. Chưa giá: "Chưa có giá"; chờ kiểm: "Chờ kiểm"; phụ phí trống: "–"; cont web chưa có: "—" |
| Cuối bảng bung | "Cộng N cont" (cont có thành tiền và tháng nợ là tháng đang xem) · "Khoản khác: VAT, phí lẻ, điều chỉnh" (Phát sinh − tiền các cont, ẩn khi 0) · "Phát sinh tháng MM/YYYY" (đậm, đúng số ở hàng khách). Cont chưa giá/chờ kiểm, tính vào nợ tháng khác: số đếm cạnh dòng Cộng, "không cộng" |

Thành tiền của cont tính vào nợ tháng khác vẫn hiện, chữ nhạt, rê chuột thấy "Tính vào nợ tháng …".

## Hành vi và bất biến

- Chỉ đọc: không ghi DB, sổ hay Sheet. Không đổi luật tiền, luật ghép hay điều kiện máy ghi.
- NULL khác 0: tháng chưa có booking thì Booking/Sheet hiện "—", không hiện 0. Ô tiền trống hiện "—".
- VND nguyên: tiền là chuỗi, cộng bằng int ở API. UI chỉ định dạng (ARCH-03).
- Bản chép 0đ không đếm là chuyến. Dòng không ngày không đếm là chuyến nhưng tiền vẫn vào cột tiền.
- Chuyến trong số dư đầu kỳ không cộng lại.
- File báo cáo có tên tab khách và số tiền: mode 600, chỉ trên `hao`. Stdout và journal chỉ có số đếm.

## Tiêu chí nghiệm thu

- [x] `tests/test_v7_booking_check.py` (`MonthReportTests`): mọi trạng thái, tháng theo ngày booking, bản chép lệch 19 ngày, trước sổ chỉ đếm, file giữ khi lượt lỗi.
- [x] `tests/test_v7_month_report.py`: đếm theo khách và biển/bộ, ghép web lệch 2 ngày, tên sổ khác khoảng trắng, chuyến chỉ trên web, tháng ngoài khoảng, file cũ, route và tháng sai.
- [x] `tests/test_v7_fee_sql_sync.py`: hàm trong migration trùng file chuẩn. Hàm đọc nằm trong danh sách quyền (grants, schema, post-deploy check).
- [x] `preview/test-bao-cao-thang-model.js`, `preview/test-bao-cao-thang-browser.js`: bảng tổng, chip, bung cont, link mở sổ, lọc, đổi tháng, lỗi và Thử lại, menu tám mục lọt 1265×560, không cuộn ngang.
- [x] BAO-CAO-THANG-02: `tests/test_v7_month_report.py` (ghép mọi sổ cho chuyến Sheet chưa ghi, dòng Sheet đã ghi giữ sổ; lý do từng mã, nguồn hỏng ra `UNKNOWN`, mỗi sổ chiếu một lần; route), `tests/test_v7_road_queue.py` (`skipped`), test model và trình duyệt (hàng mới, bấm mới tải lý do, Thử lại, link sẵn trên địa chỉ).
- [x] `npm run check` xanh.
- [ ] Harness PostgreSQL (`tools/test_pg_v7_*.py`) trên CI.
- [ ] Trên `hao`: tháng 10/2026 ra cùng số với lần đối chiếu tay; tháng 11 có "Chưa lên Sheet".
- [ ] Người dùng tự đi hết trang trên `hao` và xác nhận.
- [ ] Trên `hao` sau triển khai: tháng 11/2026 hàng "Booking có, web chưa có" khớp lần đối chiếu tay 19/11 (13 chuyến, cùng lý do), trừ chuyến máy đã đưa vào sau đó.
- [x] R2 (thôi Sheet sổ nợ), test:
  - `tests/test_v7_booking_check.py`: báo cáo sổ web từ cùng lần ghép, không bản chép 0đ, dòng mang mã sổ, file riêng giữ khi lượt lỗi;
  - `tests/test_v7_month_report.py`: chọn file theo công tắc, chuyến lệch ngày ghép theo ngày web, chuyến web xóa sau lượt so, "chờ lượt so" không là cần xem, báo cáo Sheet không đổi;
  - `preview/test-bao-cao-thang-model.js`, `preview/test-bao-cao-thang-browser.js`: không cột hay chữ Sheet, bảng tổng ba hàng, chip, không cuộn ngang; ảnh render 1280×720 và 1265×560 (dữ liệu giả).
- [ ] R2 trên `hao` trước 1/12 (chỉ đếm): `booking-report-web.json` có sau lượt mỗi giờ đầu tiên; số chuyến booking tháng 11 bằng số trong `booking-report.json`.
- [ ] R2 trên `hao` sau khi tắt máy 1/12: Báo cáo tháng 12 có bảng tổng ba hàng, không cột Sheet.
- [x] BAO-CAO-THANG-03, test:
  - `tests/test_v7_month_report.py`: chuyến web mang giá, khách mang Phát sinh (sổ không có trong tháng là 0, chủ hàng chưa có sổ là
    null), DB chưa có giá chỉ ngày và nguồn, báo cáo Sheet không có tiền sổ web;
  - `tests/test_v7_fee_sql_sync.py`: `get_trip_month` của migration mới trùng file chuẩn;
  - harness `tools/test_pg_v7_backend_bao_cao_thang.py` (ca `BAO-CAO-THANG.03`, PostgreSQL 18.6): giá, trạng thái, tháng nợ của mọi
    chuyến web trùng dòng chuyến `get_ledger` (cả VAT theo dòng), chuyến chưa giá và chờ kiểm không có thành tiền, dòng sổ gốc như
    `_legacy_current`, không đổi version sổ;
  - `preview/test-bao-cao-thang-browser.js`: tiêu đề hai tầng, Phát sinh đủ đồng, dòng Cộng, bung đủ cột giá, chờ kiểm, phép cộng cuối
    bảng, cont tính vào nợ tháng khác không cộng, link Tổng quan.
- [x] BAO-CAO-THANG-03 trên `hao` (13/12/2026, [nhật ký](../docs/deploys/2026-12-13-bao-cao-thang-gia.md)): tháng 11 và 12/2026
  Phát sinh mọi khách bằng Tổng quan lọc tháng, 0 lệch; bung từng khách tháng 11, phép cộng ra đúng số ở hàng khách.
