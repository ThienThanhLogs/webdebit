# Debit note theo tháng công nợ

Trạng thái: ĐÃ CHỐT. Chọn theo tháng công nợ, xuất PDF và Excel: người dùng, 29/10/2026, [`DEBIT-NOTE-01`](../docs/decisions/debit-note-01.md). Bố cục và quy tắc theo mẫu Debit Note v3 sếp duyệt 30/10/2026: [`DEBIT-NOTE-02`](../docs/decisions/debit-note-02.md). Các điểm Claude chọn và điểm CÒN MỞ ghi trong hai file quyết định. Mẫu v4 một trang A4 ngang (10/11/2026, [`DEBIT-NOTE-03`](../docs/decisions/debit-note-03.md)): mục [Mẫu v4](#mẫu-v4-debit-note-03).

## Người dùng và luồng (bước 1, bắt buộc với frontend)

Người nhập (trên 40 tuổi, màn 1280×720) cuối tháng gửi khách debit note của một tháng: PDF là chứng từ chính thức, Excel để khách đối chiếu từng dòng.

1. Mở sổ khách, kéo tới tháng cần gửi, bấm **Debit note** ở dòng tiêu đề tháng.
2. Hộp mở ra. Bên trái là form thông tin chứng từ: số debit note (gợi ý `HTH-yymm-001`), ngày phát hành (mặc định hôm nay, giờ VN), số ngày thanh toán (mặc định 15), dịch vụ, số hóa đơn GTGT, bên phát hành (chọn HTH, NSX hoặc công ty khác; HTH điền sẵn từ cấu hình máy chủ), khách (tên hiển thị, tên pháp lý, địa chỉ, Attn), thông tin thanh toán, quy đổi USD (tỷ giá, nguồn, ngày lấy). Bên phải là danh sách **Chặn / Cảnh báo / Lưu ý** và bản xem trước đúng như bản in.
3. Lần đầu người lập điền phần còn thiếu; trình duyệt nhớ thông tin công ty (theo bên phát hành) và khách (theo sổ), lần sau điền sẵn.
4. Còn điểm **Chặn** thì hai nút là **In bản nháp** và **Excel bản nháp**: file có chữ DRAFT, tên file thêm `_DRAFT`. Hết chặn nhưng còn **Cảnh báo** thì người lập tích "Tôi đã xem các cảnh báo, phát hành bản chính thức" mới ra bản chính thức. Không còn gì thì ra bản chính thức ngay.
5. **In / Lưu PDF** mở hộp in trình duyệt (chọn "Lưu dưới dạng PDF"; tên file gợi ý theo tiêu đề). **Tải Excel** tải file đối chiếu.
6. **Đóng** (hoặc Esc) về lại sổ, con trỏ trở về nút vừa bấm.

Tháng không có chuyến thì không hiện nút. Chứng từ chỉ đọc sổ, không ghi DB; file ra theo sổ lúc bấm nút xuất ([Số và tên lúc xuất](#số-và-tên-lúc-xuất-debit-so-moi-01)).

## Đầu ra

- **PDF** (một file): trang 1 tóm tắt khổ A4 dọc, luôn vừa một trang (nhiều cảng đến thì tự thu nhỏ); các trang chi tiết container khổ A4 ngang, tiêu đề bảng lặp mỗi trang, dòng TOTAL không đứng một mình ở đầu trang. Lề trái/phải 0.45 in, trên 0.4, dưới 0.6; chân trang "<bên phát hành> · Debit Note | Page x of y". Bố cục từng khối theo mục Cấu trúc trang của đặc tả v3 (xem `DEBIT-NOTE-02`).
- **Excel đối chiếu** (một sheet `Statement`): phía trên số chứng từ, ngày, kỳ, bên phát hành, bên mua, tỷ giá; hàng tiêu đề cố định ở hàng 9 (đóng băng, lọc, lặp khi in); cột NO., CONTAINER NO., SHIPPER, DATE, FROM, TO, đủ 8 cột phí theo danh mục, TOTAL (VND); số thật, ngày thật định dạng `dd mmm yyyy` tiếng Anh, không gộp ô; dòng phí không gắn container sau các dòng container; USD chỉ ở dòng tổng.
- **Tên file**: `<số chứng từ>_<khách>_<yyyy-mm>.pdf/.xlsx`; "/" trong số chứng từ thành "-"; chữ không phải ASCII bỏ đi ("KHACH 三川" → "KHACH").

## Đối chiếu dữ liệu và code hiện có (bước 2, bắt buộc với frontend)

Dòng chứng từ lấy từ `GET /api/v7/ledger` trang sổ đã tải; tên khách, mặt hàng, phương thức lấy từ `GET /api/v7/customers` (đã có). Không cần API mới.

| Trường chứng từ | Chuyến web (`trips[]`) | Dòng sổ gốc (`legacy_rows[]`, `kind='trip'`) |
| --- | --- | --- |
| CONTAINER NO. | `container`, viết hoa, bỏ khoảng trắng | `current.container`, không có `current` thì `display.container` |
| B/L NO. | chưa có trên sổ: cột ẩn | như chuyến web |
| LINE, SHIPPER | `carrier`, `shipper` | `current.*` / `display.carrier`, `display.shipper` |
| LOADING DATE | `event_date` | `current.event_date` / `display.date` |
| LOADING PLACE, POD | `origin`, `destination`, chuẩn theo danh mục nơi/cảng, kèm tên tiếng Trung ([`DIA-DIEM-01`](../docs/decisions/dia-diem-01.md)) | `current.*` / `display.from`, `display.to` |
| UNIT PRICE 单价 | `unit_price_vnd`; `is_missing_price` → thiếu | `current.unit_price_vnd` / số trong `display.unit_price` |
| 7 loại phí còn lại và loại ngoài danh mục | `fee_lines` gom theo mã loại phí (bảng ánh xạ ở `DEBIT-NOTE-02`) | như chuyến web |
| AMOUNT | UNIT PRICE + phí của dòng; khác `amount_vnd` của sổ thì chặn | khác `current.counted_vnd` / `source_total_vnd` thì chặn |
| Dòng ADDITIONAL CHARGES | chuyến `is_fee_only`: mỗi khoản phí một dòng (loại, ngày, ghi chú, số tiền) | dòng không có số container, như chuyến web |

Lấy chuyến web `status='confirmed'`, chưa xóa; dòng sổ gốc chưa xóa. Tháng = tháng công nợ (`month`). Thứ tự theo dòng của file booking như Sổ khách ([`THU-TU-TAU-01`](../docs/decisions/thu-tu-tau-01.md)); chuyến booking không có thì theo ngày đóng hàng, cùng ngày giữ thứ tự sổ (sổ gốc trước, web sau). Thông tin cấp chứng từ (số, ngày, bên phát hành, khách, thanh toán, tỷ giá) không có trên sổ: người lập điền ở form.

Đặc tả v3 ghi dev đọc dữ liệu từ Sheet "Bộ lập bill". Ở web, nguồn là sổ khách V7 (đã đồng bộ từ Sheet qua luồng duyệt chuyến), như `DEBIT-NOTE-01`.

## Giao tiếp frontend–backend (bước 5, khi có)

Không có lệnh mới. Chứng từ dựng từ bản sổ trang đã tải (`ctx.snapshot`), danh mục phụ phí (`ctx.feeTypes`) và dòng khách (`SoKhachV7Api.customerRow`). Thông tin người lập điền chỉ lưu ở trình duyệt (`localStorage`), không gửi máy chủ.

## Nguồn quyết định

- [`DEBIT-NOTE-01`](../docs/decisions/debit-note-01.md): theo tháng công nợ, PDF + Excel, chỉ chuyến của tháng.
- [`DEBIT-NOTE-02`](../docs/decisions/debit-note-02.md): mẫu Debit Note v3 sếp duyệt (bố cục, danh mục phí, quy tắc tính, kiểm tra trước phát hành).
- [`PHU-PHI-01`](../docs/decisions/phu-phi-01.md) (2): chứng từ gửi khách hiện từng khoản phụ phí.
- [`DIA-DIEM-01`](../docs/decisions/dia-diem-01.md): tên tiếng Trung của nơi đóng hàng, cảng đến, cửa khẩu.

## Hành vi và bất biến

- VND nguyên (BigInt), mọi tổng tính ở model từ dòng chi tiết (ARCH-03), không số nào nhập tay. NULL không thành 0: thiếu giá thì ô trống, tổng trống ("—") và chặn bản chính thức.
- TOTAL DUE = tổng thành tiền container + tổng dòng phí không gắn container; Subtotal trang 1 phải bằng TOTAL DUE.
- Số container chỉ đếm dòng container; dòng phí không gắn container không đánh số.
- USD: chia tổng VND cho một tỷ giá một lần, làm tròn nửa lên 2 số lẻ; không quy đổi từng dòng.
- Hạn thanh toán = ngày phát hành + số ngày thanh toán. Ngày in "01 Dec 2025" ở mọi nơi; 0 in "–", số âm trong ngoặc đơn.
- Không cộng phiếu thu, nợ cũ, điều chỉnh cả tháng vào chứng từ (mẫu v3; mẫu v4 đưa điều chỉnh cả tháng vào bảng theo [`DEBIT-NOTE-06`](../docs/decisions/debit-note-06.md)).

## Module và kiểm

| Thao tác | Module | Kiểm |
| --- | --- | --- |
| Dòng chứng từ, tổng, tóm tắt cảng, USD, số bằng chữ, ISO 6346, kiểm tra trước phát hành | `preview/so-khach-v7-model.js` `debitNote`, `debitNoteChecks` | `test-so-khach-v7-model.js` (các trường hợp kiểm thử của đặc tả v3) |
| Bản in (HTML/CSS, thu nhỏ trang 1) | `preview/debit-note-print.js` | `test-debit-note-xlsx.js` |
| File Excel đối chiếu | `preview/debit-note-xlsx.js` | `test-debit-note-xlsx.js` (mở zip, CRC, XML) |
| Form, xem trước, in, tải, nhớ thông tin | `preview/so-khach-v7-debit-ui.js` | `test-so-khach-v7-debit-browser.js` |

## Tiêu chí nghiệm thu

- [x] `npm run check` xanh.
- [x] Các trường hợp kiểm thử của đặc tả v3: 409,500,000; 8,309,100,000 và tổng từng loại phí tháng 8; 320,196.53 / 322,683.50 USD; ba câu số bằng chữ; hạn 14 Nov 2026.
- [x] Hộp mở/đóng bằng bàn phím, Esc trả focus về nút; tải Excel ra file mở được; In dựng đủ dòng.
- [ ] Người dùng xuất một tháng của sổ thật trên `hao`, đối chiếu với bản v3 đã duyệt (CÒN MỞ).

## Mẫu v4 (DEBIT-NOTE-03)

Trạng thái: ĐÃ CHỐT 10/11/2026 ([`DEBIT-NOTE-03`](../docs/decisions/debit-note-03.md)), ĐÃ CODE; mặc định vẫn mẫu v3 tới khi team duyệt. Thiết kế: [`docs/debit-note-v4/SPEC.md`](../docs/debit-note-v4/SPEC.md) và trang mẫu `docs/debit-note-v4/reference/*.html` (CSS chép gần như nguyên văn).

### Luồng (hộp theo luồng D, người dùng chốt 12/11/2026)

Từ 24/12/2026 ([`DEBIT-THONG-TIN-IN-01`](../docs/decisions/debit-thong-tin-in-01.md)) các bước 3 và 5 dưới đây là bố cục **điện thoại** (tới 760px). Màn rộng: hộp giữa màn (rộng nhất 1400px, cao vừa nội dung), từ trên xuống là hàng đầu (Tháng, Kho, VAT, Kèm số dư, Xem bản in, PDF, Tải Excel), ba khối thông tin sẽ in (Đứng tên, Nhận tiền vào, Gửi cho; bấm khối thì ô gõ tìm thả ngay dưới), bảng gọn bỏ cột phí trống và dòng chân. Hàng đầu và ba khối không trôi khi cuộn; trong bảng, tên cột và dòng tổng đứng yên; Page Down, Page Up cuộn từ bất cứ nút nào. **Xem bản in** thay bảng gọn bằng đúng tờ sẽ xuất: một tờ liền trải hết bề ngang hộp, PAYMENT ngay dưới dòng tổng, chia trang A4 chỉ khi in ([`DEBIT-TREN-TO-01`](../docs/decisions/debit-tren-to-01.md)). Khung tờ luôn được dựng, kể cả khi đang ẩn: bề rộng cột của file Excel đo từ đó. Bảng gọn và ba khối chỉ để xem trên màn; Excel, PDF dựng riêng từ cùng một chứng từ.

Người dùng thật (chat 12/11/2026, thay giả định "cuối tháng làm cả loạt"): làm debit note **từng khách, rải rác** khi khách hỏi; công ty đứng tên, tài khoản nhận tiền và tên pháp lý khách **đổi theo từng lần**; xuất xong **gửi file Excel qua Zalo hoặc WeChat**. Thiết kế chọn trên canvas (trang "Debit note: hộp xuất", phương án D).

1. Bấm **Debit note** ở tiêu đề tháng như v3. Trang đọc `GET /api/v7/debit-note/config`: `template` là `v4` (hoặc địa chỉ trang có `?debit=v4`) thì mở hộp v4.
2. Đầu hộp: tên khách, một dòng tóm tắt (`N container · tổng đ`, thêm `· K chuyến chưa có giá` nếu có), ô **Tháng** (các tháng có nút Debit note trên sổ) để đổi tháng ngay trong hộp, nút ✕.
3. Cột trái, ba ô gõ tìm tên (bấm vào là thả cả danh sách, gõ là lọc, bỏ dấu khi so) lấy từ tab Thông tin cty (`GET /api/v7/company-info`), mở hộp là đã chọn sẵn như lần trước của sổ này (trình duyệt nhớ):
   - **Đứng tên**: công ty in ở đầu trang; dòng đầu "theo cấu hình" (công ty trong file cấu hình).
   - **Nhận tiền vào**: tài khoản; dòng chính là **tên chủ tài khoản**, dòng phụ ngân hàng · loại tiền · 4 số cuối; dòng đầu "theo cấu hình" hoặc "Chưa chọn" (in `[Account no.]`).
   - **Gửi cho**: công ty khách; in tên, địa chỉ, MST của công ty đó vào ô tên pháp lý ở BILL TO; "Chưa chọn" thì in `[Customer legal name & address]`.
   - Dưới mỗi ô là thông tin đầy đủ của lựa chọn để nhìn lại. Ô **In thêm ACCOUNT STATUS** (mặc định không tích, nhớ theo sổ).
4. Nút chính **Tải Excel**; trên điện thoại (dưới 760px) là **Gửi Excel**: trình duyệt hỗ trợ chia sẻ file thì mở khung chia sẻ của máy (chọn Zalo/WeChat), không thì tải về. Nút phụ **PDF** mở hộp in như trước.
5. Xuất xong: cột trái hiện tên file, lời nhắn hai thứ tiếng (Việt, Trung) với tháng, số container, tổng tiền, nút **Copy lời nhắn** và **Sửa lại**.
6. **Không có ô xác nhận, không chặn theo dữ liệu**: bảng có gì xuất nấy. Chuyến chưa có giá in ô Unit price và Amount trống; dòng Total cộng mọi ô đang in. Chỉ chặn khi không có chuyến, không đọc được cấu hình, hoặc phép kiểm cộng của chính chứng từ sai (lỗi code).
7. Bỏ khỏi hộp: số debit note và ngày phát hành (số theo gợi ý; từ 29/11/2026 theo [VAT-DEBIT-01](../docs/decisions/vat-debit-01.md) đuôi số là số cuối tên sổ, không có thì `001`, và ngày phát hành là ngày xuất theo giờ VN; hộp có thêm ô chọn VAT, từ 23/12/2026 có mức 8% và 10%), tên khách Latin/Trung (luôn lấy tên hiện tại của sổ), danh sách Chặn/Cảnh báo/Lưu ý.

### Số và tên lúc xuất (DEBIT-SO-MOI-01)

Hộp đang mở thì trang ngừng tự cập nhật, nên bấm Tải Excel, Gửi Excel hay PDF (cả hai mẫu) là đọc lại sổ, loại phụ phí và tên khách rồi mới dựng file. Người xuất vẫn bấm một lần.

| Lúc bấm | Kết quả |
| --- | --- |
| Sổ không đổi, hoặc chỉ đổi chỗ không in trên giấy | Ra file, không báo gì |
| Có số hay chữ sẽ in đã đổi | Hộp vẽ lại, file và lời nhắn theo bản mới, một dòng báo: "Sổ vừa đổi: tổng cũ → mới. File theo số mới." |
| Không đọc được sổ | Không ra file, nói lý do; bấm lại là thử lại |
| Ô vừa gõ còn đang lưu | Chờ lưu xong rồi mới đọc |
| Chỗ vừa sửa chưa rõ đã lưu chưa (mất mạng, còn chờ Thử lại) | Không ra file, nhắc bấm Thử lại ở đầu sổ |
| Chỗ vừa sửa bị máy chủ từ chối lúc hộp đang mở | Không ra file, nói chỗ nào và vì sao; bấm lần nữa thì file theo sổ |
| Bấm liền nhiều lần, hoặc đóng hộp lúc đang đọc | Một file, hoặc không file nào |
| Tháng bắt đầu hay kho đang chọn không còn chuyến | Không ra file, nói lý do |
| Mẫu v3 bản chính thức mà sổ mới sinh Chặn hay Cảnh báo khác | Không ra file, bỏ tích xác nhận, chờ xem lại |

Không đọc được riêng tên tàu, consignee hay thứ tự dòng từ file booking thì giữ bản đang có trong hộp.

BILL TO của mẫu v4 luôn là tên hiện tại của sổ, trình duyệt không nhớ tên nữa. Mẫu v3 có ô Tên hiển thị gõ được: chỉ nhớ khi người lập gõ khác tên sổ. Các lựa chọn khác vẫn nhớ như cũ.

### Nhiều tháng, một trang (DEBIT-NHIEU-THANG-01)

Ô **Gộp nhiều tháng** cạnh ô Tháng: "Chỉ tháng này" (mặc định, không nhớ), rồi các tháng cũ hơn, tháng cũ nhất còn nợ đứng đầu. Chọn thì hộp và file Excel thành bảng công nợ từ tháng đó tới tháng đang chọn; lý do và các điểm tự chọn ở [`DEBIT-NHIEU-THANG-01`](../docs/decisions/debit-nhieu-thang-01.md). "Xem bản in" là một tờ liền, PDF chia trang A4 ngang: phần tổng dài quá một trang cũng sang trang, không ngắt ngay sau dòng tên tháng.

| Trên file | Nguồn |
| --- | --- |
| Dòng container, cột phí, VAT của từng tháng | chứng từ một tháng của chính tháng đó, VAT theo sổ |
| Opening balance | `months[].prior_months_vnd` của tháng đầu, chỉ in khi khác 0 |
| Từng lần trả | `receipts[]`, `outgoing_offsets[]` chưa hủy theo ngày thu; dòng sổ gốc `kind='receipt'` theo tháng ghi sổ. Không in ghi chú phiếu |
| Outstanding balance | `months[].end_of_month_vnd` của tháng cuối |

Không cho tải khi: phép kiểm của một tháng sai; các lần trả của một tháng cộng lại khác `received_vnd`; nợ đầu + các tháng + điều chỉnh − đã trả khác còn nợ.

### Đối chiếu dữ liệu

| Trên chứng từ | Nguồn |
| --- | --- |
| Dòng container | như v3: chuyến web `confirmed` chưa xóa + dòng sổ gốc `kind='trip'` của tháng công nợ; xếp theo dòng của file booking (phần `ship_order` của GET sổ, [`THU-TU-TAU-01`](../docs/decisions/thu-tu-tau-01.md)), chuyến booking không có thì theo ngày đóng hàng rồi số container |
| Cột phí | `LUMP_SUM` (Unit price) + các cột riêng của sổ (`fee_columns`, theo thứ tự) + Khác (mọi loại còn lại); mã loại qua `dnFeeCode`, tên Anh/Trung và bề rộng ở `config.fees[mã]`; cột chỉ hiện khi có ô khác 0 trên cả chứng từ. Sổ có cột Cước tàu: giá tách thành DV hải quan, Nội địa, cước tàu là cột đối chiếu không cộng ([`DEBIT-NOTE-07`](../docs/decisions/debit-note-07.md)) |
| Amount của dòng | thành tiền của sổ (`amount_vnd`, `counted_vnd`, `source_total_vnd`); phép 1 so với Unit price + phí; chuyến chưa có giá thì trống và phép 1 bỏ qua dòng đó |
| Dòng điều chỉnh cả tháng | `adjustments[]` của tháng có `trip_id` và `legacy_row_id` trống: mỗi khoản một dòng `Additional charge · <ghi chú bỏ dấu>` cuối bảng, không ngày, số ở cột Other fees ([`DEBIT-NOTE-06`](../docs/decisions/debit-note-06.md)) |
| Total Amount | cộng mọi ô phí đang in (= cộng Amount khi không có dòng trống), gồm dòng điều chỉnh cả tháng |
| Vessel, ETD, ETA | phần `vessel` của GET sổ (`v7_consignee.vessel_projection`): file booking, đọc theo nhóm cùng tàu, chuyến ghép chắc; chỉ sổ trong `VESSEL_BOOKS`; thay cột Line và Shipper ([`DEBIT-NOTE-08`](../docs/decisions/debit-note-08.md)) |
| B/L no. | không có (sổ chưa có số B/L) |
| Opening balance | `months[].prior_months_vnd` của tháng |
| This debit note | Total Amount |
| Adjustments | `charges_vnd − Total`: phát sinh của tháng không lên bảng (như điều chỉnh của một chuyến; điều chỉnh cả tháng đã lên bảng từ [`DEBIT-NOTE-06`](../docs/decisions/debit-note-06.md)); dòng riêng, chỉ in khi khác 0 ([`DEBIT-NOTE-05`](../docs/decisions/debit-note-05.md)) |
| Payments received | `received_vnd`: thu + cấn trừ của tháng; ngày = phiếu thu/cấn trừ đi muộn nhất trong tháng |
| Outstanding balance | `months[].end_of_month_vnd` |
| Công ty, ngân hàng, tên phí | `GET /api/v7/debit-note/config` (`web/debit-note-config.default.json` + file `WEBDEBIT_DEBIT_NOTE_CONFIG` ngoài repo) |

### Module và kiểm

| Thao tác | Module | Kiểm |
| --- | --- | --- |
| Dựng chứng từ, 6 phép kiểm, HTML trang; chia trang (chung với nhiều tháng) | `preview/debit-note-v4.js`; `preview/debit-note-chia-trang.js` | `test-debit-note-v4.js` |
| Excel v4, bố cục theo PDF (hai khối cạnh nhau; tháng chỉ có Unit price thì tên khối thành hàng riêng; tên/địa chỉ dài tự ngắt hàng) | `preview/debit-note-v4-xlsx.js` | `test-debit-note-v4.js`; mở bằng Excel thật, xuất PDF xem không có ô `###` |
| PDF bằng Chromium headless (dữ liệu mẫu, `--repeat`, `--long`) | `tools/debit-note-v4-pdf.js` | `test-debit-note-v4-browser.js` |
| Cấu hình | `web/v7_debit_note_config.py`, route trong `web/v7_ledger_api.py` | `tests/test_v7_debit_note_config.py` |
| Ba khối thông tin sẽ in, bảng gọn, dòng chân của hộp màn rộng | `preview/debit-note-v4-bang.js` | `test-debit-note-v4-bang.js` |
| Nhiều tháng một trang: ghép tháng, từng lần trả, phép kiểm; file Excel; phần xem trong hộp | `preview/debit-note-nhieu-thang.js`, `preview/debit-note-nhieu-thang-xlsx.js`, `preview/debit-note-nhieu-thang-bang.js`; bản in `preview/debit-note-nhieu-thang-in.js` | `test-debit-note-nhieu-thang.js`, `test-so-khach-v7-debit-v4-browser.js` |
| Hộp v4, công tắc v3/v4 | `preview/so-khach-v7-debit-ui.js` | `test-so-khach-v7-debit-v4-browser.js` |
| Đọc lại sổ, tên khách lúc bấm xuất (cả v3) | `preview/so-khach-v7-debit-ui.js` `exportFresh` | `test-so-khach-v7-debit-so-moi-browser.js` |

### Tiêu chí nghiệm thu (SPEC mục 9)

- [x] `data/sample-14.json` 1 trang, Total 1,070,000,000, Outstanding 19,882,128,759; `sample-30.json` 20 + 10, trang 1 "Continued on next page"; `sample-8-an-cot.json` ẩn HC fee.
- [x] Chia trang 16 → 1, 17 → 14 + 3, 30 → 20 + 10, 60 → 20 + 23 + 17; khách tên/địa chỉ dài 15 container một trang.
- [x] PDF A4 ngang (841.9 × 595.0 pt như PDF chuẩn của gói), không trang trắng, font serif đã nhúng.
- [x] 6 phép kiểm chặn ca cố tình sai; phép sai thì không ra PDF.
- [x] Hộp mở sẵn mà người khác sửa giá, ghi phiếu hay đổi tên khách: file, bản in, lời nhắn theo sổ lúc bấm; không đọc được sổ thì không ra file (26/12/2026).
- [ ] Khung chia sẻ của điện thoại thật sau khi đọc lại sổ (CÒN MỞ; mới kiểm bằng khung giả).
- [ ] Hộp luồng D: khách quen mở hộp rồi bấm Tải Excel là xong; người dùng tự đi hết luồng trên `hao` (CÒN MỞ).
- [ ] So ảnh trên dữ liệu thật và team duyệt mẫu (CÒN MỞ); bật `"template": "v4"` trên `hao`.

Lệnh xuất thử: `node cong-no-web-handoff/tools/debit-note-v4-pdf.js docs/debit-note-v4/data/sample-14.json ra.pdf --png ra-trang`.

## Hoàn tác

Revert PR; không đụng dữ liệu. Thông tin đã nhớ ở trình duyệt nằm dưới khóa `debit-note:v3:*`, xóa được bằng xóa dữ liệu trang.
