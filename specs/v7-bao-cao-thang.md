# Báo cáo tháng: tháng này có khách nào, chuyến nào, giá bao nhiêu, và web có thiếu chuyến không

> Từ 23/12/2026 trang là một tờ, mỗi chuyến một dòng ([`BAO-CAO-THANG-04`](../docs/decisions/bao-cao-thang-04.md)). Phần dữ liệu và API bên dưới còn nguyên; bố cục cũ (bảng tổng, chip Cần xem, bung khách) chỉ còn trong các quyết định 01 tới 03.

Trạng thái: ĐÃ CHỐT (người dùng, 16/11/2026, [`BAO-CAO-THANG-01`](../docs/decisions/bao-cao-thang-01.md)): bố cục, cột Web, tháng theo ngày chuyến, bản chép 0đ. Thêm 19/11/2026 ([`BAO-CAO-THANG-02`](../docs/decisions/bao-cao-thang-02.md)): hàng "Booking có, web chưa có" và lý do máy giữ, chỗ hiện do người dùng chốt. Thêm 29/11/2026: từ khi thôi Sheet sổ nợ, bỏ cột Sheet, chỉ so booking với web (người dùng đồng ý; mục [Sau khi thôi Sheet sổ nợ](#sau-khi-thôi-sheet-sổ-nợ-chỉ-so-booking-với-web-r2-từ-1122026)). Cách làm là ĐỀ XUẤT của Claude.

## Người dùng và luồng (bước 1, bắt buộc với frontend)

Người mở: chủ sổ, sếp (trên 40 tuổi, Chrome thấy khoảng 1280×560). Chỉ xem, không ghi. Gắn với chỉ số M2 của [`UX-NEN-01`](../docs/decisions/ux-nen-01.md): mỗi container của booking có đúng một chuyến. Vấn đề, bằng chứng và cách đo: [BCT-001](../product/initiatives/bct-001.md).

Hai câu hỏi mang tới (người dùng chốt 23/12/2026):

1. Web có thiếu chuyến nào của booking không?
2. Tháng này có khách nào, chuyến nào, giá bao nhiêu?

Luồng:

1. Mở mục **Báo cáo** ở menu trái. Mặc định là tháng hiện tại, mọi khách đang mở.
2. Nhìn thứ nhất: hàng nút "Tất cả chuyến N", "Web thiếu N" (số trên nền đỏ), "Chưa giá N". Không thiếu chuyến nào thì chỗ nút thiếu ghi "Web đủ chuyến".
3. Nhìn thứ hai: tờ. Cột STT · Khách · Ngày · Container · Số booking · Đơn giá · Phụ phí · Thành tiền. Khách theo tên, STT đánh số khách; chuyến theo ngày. Cuộn qua khách nhiều chuyến thì STT và tên khách vẫn ở ngay dưới tiêu đề.
4. Bấm tên khách để thu hoặc mở; "Thu gọn hết" / "Mở hết" cho cả tờ. Khách đang thu chỉ còn STT và tên.
5. Bấm "Web thiếu": chỉ còn chuyến web chưa có, ba cột tiền đổi thành "Vì sao web chưa có" kèm link tới chỗ xử lý. Trang đọc `/missing` lúc này, mỗi tháng một lần. Nút "Xem" ở dòng "Chưa vào sổ" của Sổ khách vào thẳng đây (`?month=&webchua=1`).
6. Sửa giá: "Mở sổ" ở khách đang mở, tới đúng sổ, đúng tháng ở Sổ khách.
7. Đổi tháng bằng ‹ › hoặc ô chọn. Tháng, nút lọc, "Thu gọn hết" nằm trên địa chỉ; chữ đang tìm và khách thu lẻ là tên khách nên chỉ giữ trong lịch sử của tab.

Từng dòng hiện gì:

| Dòng của máy chủ | Trên tờ |
| --- | --- |
| Chuyến web có ngày trong tháng | Đơn giá, phụ phí, thành tiền. Chưa có giá: "—", không tô màu. Phụ phí trống để trống |
| `web.status` là `pending_review` | "Chờ kiểm" ở Thành tiền |
| `web.debt_month` là tháng khác | Tiền chữ nhạt, ghi "nợ tháng MM/YYYY", không cộng |
| `khop`, `thieu` mà không có `web`, không `web_khong_ngay`, không `cho_ngay` | Nền đỏ nhạt, "Web chưa có" |
| `web_khong_ngay` | Ngày của booking, giá của chuyến không ghi ngày cùng container trong `khac_ngay`. Không đọc được giá thì "Web không ghi ngày, xem giá trong sổ" |
| Chuyến còn lại trong `khac_ngay` | Một dòng riêng có giá: ngày của chuyến (28/10 ở tờ tháng 11), không ghi ngày thì "—" và nằm cuối |
| `cho_ngay`, chuyến web ngoài tháng không tính vào nợ tháng này | Không lên tờ |
| Khách có Phát sinh mà không có chuyến | Có tên, dòng "VAT, phí lẻ, khoản khác" và Cộng |

Cuối mỗi khách: "Cộng" bằng Phát sinh tháng của sổ và bằng đúng các dòng phía trên. Phát sinh hơn hoặc kém tiền các chuyến thì có dòng "VAT, phí lẻ, khoản khác" ở giữa: VAT, dòng chỉ có phí, điều chỉnh, và phần tổng tháng của sổ gốc lớn hơn các dòng của nó. Tiền của nguyên một chuyến không bao giờ nằm ở dòng này. Khách một chuyến không có dòng Cộng (chuyến đó là tổng); đang lọc mà không thấy đủ chuyến thì cũng không có.

Chỗ xử lý của một chuyến web chưa có (`actionOf`):

| Lý do | Link |
| --- | --- |
| `NO_BOOK`, `ROAD_NO_TAB` | Trang Khách, để gán tên chủ hàng. Người dùng không phải quản lý thấy "Quản lý gán ở trang Khách" |
| Cần người, máy đã chọn sổ | Việc cần làm `?so=<sổ>&nhom=new` hay `checks`. Người dùng thấy "Quản lý xử lý" |
| `MONTH_LOCKED`, xem trong sổ | "Mở sổ có chuyến này" khi máy chọn sổ khác sổ của nhóm; cùng sổ thì đã có "Mở sổ" ở tên khách |
| Máy tự làm, chưa đọc được | Không có link |

Màn hẹp: 761–1100px bảng cuộn ngang trong khung, STT và Khách đứng yên. Tới 760px mỗi chuyến là một khối dưới tên khách.

Không có điều kiện bị chặn vì trang không ghi gì.

## Đầu ra

- Trang `/bao-cao-thang.html`, mục thứ năm của menu trái.
- Đọc `GET /api/v7/report/month?month=YYYY-MM`.
- Lúc làm (16/11/2026), tháng 10/2026 trên `hao` cho cùng số với file Excel đối chiếu đã gửi người dùng: booking 463, Sheet 460–461, thiếu 2–3, tùy Sheet sửa thêm.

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

`GET /api/v7/report/month/missing[?month=YYYY-MM]` (BAO-CAO-THANG-02), cùng kiểm tháng như trên. Trả `month`, `state`, `checked_at`, `now`, `rows[]`: mỗi chuyến booking chưa có chuyến web, gồm `name` (sổ trong báo cáo), `owner` (chủ hàng trên booking), `book_id`, `cont`, `family`, `date`, `ref`, `status`, `reason` (mã), `machine_book` (sổ máy chọn, hoặc null). Mã lý do:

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
| `MONTH_LOCKED` | chiếu sổ: tháng khóa trước 10/2026 | Cần người: nút Duyệt nằm ở hàng chờ của sổ |
| `NEXT_RUN` | chiếu sổ: NEW | Máy tự làm |
| `NOT_IN_QUEUE` | Không tìm thấy dòng phù hợp trong hàng chờ. Chưa đủ căn cứ kết luận chuyến lệch ngày | Xem trong sổ |
| `FUTURE`, `NOT_IN_SOURCE`, `SOURCE_INCOMPLETE` | ngày sau hôm nay; không còn trong bản chụp; dòng booking thiếu thông tin | Máy tự làm / Tự hết khi Sheet ghi |
| `UNKNOWN`, `NOT_CHECKED` | không đọc được nguồn hay sổ; quá 40 sổ | — |

Chiếu sổ dùng đúng `sheet_projection` / `road_projection` của tab Việc cần làm, mỗi sổ một lần.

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

**Trang:** xem [luồng](#người-dùng-và-luồng-bước-1-bắt-buộc-với-frontend). Bảng tổng, chip Cần xem và cột Tình trạng của đợt này bỏ ngày 23/12/2026; máy chủ vẫn trả `totals`, `issues` và các số đếm vì bot Hỏi đáp đọc.

Câu báo trạng thái:

- `none`: "Chưa có kết quả so với booking nên chưa biết web thiếu chuyến nào. Máy so mỗi giờ, từ 7 tới 22 giờ."
- `stale`: "So với booking lúc HH:MM dd/mm, lượt máy sau đó chưa chạy xong hoặc bị lỗi."
- `outside`: "Tháng này trước khi có đủ bảng booking (từ 12/2025) nên không kiểm được chuyến thiếu."

Chưa so được (`none`, `outside`) thì không ghi "Web đủ chuyến".

## Tiền theo khách (BAO-CAO-THANG-03)

Trạng thái: người dùng chốt ngày 12/12/2026 ([`BAO-CAO-THANG-03`](../docs/decisions/bao-cao-thang-03.md)). Chỉ ở báo cáo sổ web
(`compare: "web"`).

**Câu hỏi.** Tháng này mỗi khách đi bao nhiêu cont, ra bao nhiêu tiền; bung một khách thì thấy giá từng cont và biết tiền các cont
cộng lại ra số ở hàng khách thế nào. Đã thu, còn nợ không ở trang này (xem Tổng quan lọc tháng).

**Dữ liệu.**

- `get_trip_month(date)`: mỗi chuyến thêm `status` (chuyến web: `confirmed`/`pending_review`; dòng sổ gốc: null), `debt_month`,
  `unit_price_vnd`, `other_fee_vnd`, `amount_vnd` (chuỗi hoặc null). Chuyến web như dòng chuyến của `get_ledger` (giá bản mới nhất,
  `_trip_total` có VAT theo dòng, chỉ chuyến đã xác nhận); dòng sổ gốc như `_legacy_current` (`counted_vnd`; đơn giá trống và tiền
  tính 0 thì null). Migration `2026-12-12-v7-bao-cao-thang-gia.sql`, hoàn tác `.rollback.sql`.
- `GET /api/v7/report/month`: `web` của mỗi dòng mang thêm các trường trên. Khi `compare` là `web`, API đọc thêm
  `get_month_customers(tháng)` và gắn `charges_vnd` cho mỗi khách: sổ đang hoạt động không có trong danh sách tháng là `"0"`, chủ hàng
  chưa có sổ web là null.
- `khac_ngay` (BAO-CAO-THANG-04): `get_trip_month` tìm theo ngày chuyến nên bỏ chuyến không ghi ngày và chuyến ngày tháng khác, dù tiền của chúng nằm
  trong Phát sinh. Khách nào Phát sinh khác tổng tiền các dòng, hoặc có dòng `web_khong_ngay`, thì API đọc `get_ledger` của sổ đó (bộ nhớ đọc) và gửi
  các chuyến ấy: `{cont, date, status, debt_month, unit_price_vnd, other_fee_vnd, amount_vnd}`. Dòng chỉ có phí không phải chuyến. Dòng `web_khong_ngay`
  mà chuyến tính vào nợ tháng khác thì chuyến đó cũng được gửi, trang hiện giá kèm tháng nợ và không cộng. Không có migration.

**Trang:** xem [luồng](#người-dùng-và-luồng-bước-1-bắt-buộc-với-frontend). Bảng theo khách có cột Phát sinh và bảng bung của đợt này thay bằng tờ ngày 23/12/2026; Phát sinh nay là dòng Cộng của khách.

## Hành vi và bất biến

- Chỉ đọc: không ghi DB, sổ hay Sheet. Không đổi luật tiền, luật ghép hay điều kiện máy ghi.
- NULL khác 0: chuyến chưa có giá hiện "—", không hiện 0 và không cộng thành 0.
- VND nguyên: tiền là chuỗi, cộng bằng int ở API và BigInt ở `bao-cao-thang-model.js`; file `-ui.js` chỉ vẽ (ARCH-03).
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
- [x] BAO-CAO-THANG-04, test:
  - `preview/test-bao-cao-thang-model.js`: loại dòng, STT của khách, chưa giá khác 0 đồng, Cộng bằng các dòng phía trên, lọc và tìm, chỗ xử lý từng lý do;
  - `preview/test-bao-cao-thang-browser.js`: cột, thu và mở giữ sau khi tải lại, lý do đọc một lần, địa chỉ cũ `webchua=1`, quyền người dùng, ô tìm không bị thay lúc gõ, đổi tháng nhanh, các câu báo, khách nhiều chuyến, ba cỡ màn;
  - `tests/test_v7_month_report.py`: chuyến web không ghi ngày mà khớp booking là web đã có; chuyến đã bấm "Đã xem, hết báo" không bị hỏi lại.
- [x] BAO-CAO-THANG-04 trên số thật, chỉ đọc, chỉ đếm (23/12/2026, bản sửa chạy ở máy): 13 tháng từ 12/2025 tới 12/2026, số chuyến web, số chuyến thiếu và tổng Phát sinh trên tờ bằng số của máy chủ; 0 khách có dòng Cộng lệch.
- [x] Dòng "VAT, phí lẻ, khoản khác" không chứa tiền nguyên chuyến (review PR 1129, 23/12/2026). Dữ liệu thật 13 tháng, chỉ đọc, chỉ đếm: 292 chuyến trước đó chỉ nằm trong dòng gộp hoặc ghi "xem giá trong sổ" nay có dòng và giá riêng; 0 dòng còn chữ "xem giá trong sổ"; 0 khách cộng sai; 0 chuyến hiện hai lần; mỗi tháng tải dưới 2,5 giây.
- [x] Người dùng xem bản đã code ở máy và đồng ý, 23/12/2026 ([`GIAO-DIEN-CHO-DUYET-01`](../docs/decisions/giao-dien-cho-duyet-01.md)).
- [ ] BAO-CAO-THANG-04 trên `hao` sau triển khai: tháng hiện tại và tháng trước ra cùng số đếm như trên.
