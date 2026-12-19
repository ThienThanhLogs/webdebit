# Thông tin cty: danh bạ khách và tài khoản nhận tiền từ Sheet

Trạng thái: ĐÃ CHỐT (người dùng, chat 12/11/2026: "tạo 1 tab thông tin cty trên web, lấy data trực tiếp từ sheet này", "Làm đi"; cách làm do Claude chọn theo [`CLAUDE-ALL-01`](../docs/decisions/claude-all-01.md)). Quyết định: [`THONG-TIN-CTY-01`](../docs/decisions/thong-tin-cty-01.md).

## Người dùng và luồng

Người lập debit note (nhân viên kế toán, trên 40 tuổi, màn 1280×720) và người cần tra thông tin xuất hóa đơn của khách. Hôm nay thông tin này nằm trên một Google Sheet riêng (Sheet "thông tin khách hàng", tab `THÔNG TIN CTY` và tab `TÀI KHOẢN USD`); hộp debit note bắt người lập gõ lại tên pháp lý, địa chỉ, và ngân hàng thì in `[Beneficiary]`.

1. **Tra cứu.** Menu trái có mục *Thông tin cty*. Trang có hai khối: *Tài khoản nhận tiền* (mỗi tài khoản một thẻ: loại tiền, ngân hàng, các dòng nhãn → giá trị như trên Sheet) và *Khách hàng* (ô tìm theo tên khách; mỗi khách thu gọn còn tên, tên trên hóa đơn, MST và nút *Chép hóa đơn*, bấm thì bung bản xuất hóa đơn, bản shipper, ngân hàng của khách và dòng trên Sheet, giữ nguyên xuống dòng; tìm còn một khách thì bung sẵn, từ 19/12/2026). Đầu trang ghi lúc web đọc Sheet lần cuối. Muốn sửa thì sửa trên Sheet; trang chỉ xem.
2. **Xuất debit note (mẫu v4).** Trong hộp, khối *Công ty phát hành (đầu trang)* có ô *Chọn từ Thông tin cty*: gõ vài chữ tên công ty, chọn một công ty thì đầu trang (tên, địa chỉ, Tax ID, Tel, Email) in theo công ty đó, tách từ bản shipper và bỏ dấu; để trống thì theo cấu hình máy chủ (HTH). Khối *Khách (BILL TO)* giữ nguyên, người lập điền. Khối mới *Tài khoản nhận tiền* là ô chọn một tài khoản; phần PAYMENT INFORMATION của chứng từ in theo tài khoản đó. Trình duyệt nhớ lựa chọn theo sổ, lần sau mở là có sẵn. Từ [`TAI-KHOAN-COT-E-01`](../docs/decisions/tai-khoan-cot-e-01.md) (12/11/2026): chọn công ty đứng tên thì ô *Nhận tiền vào* tự chọn tài khoản USD đầu tiên ở cột E cùng khối của công ty đó; danh sách để tài khoản của khối lên đầu ("của <tên>"), rồi tới tab `TÀI KHOẢN USD` bỏ số trùng; công ty chưa có tài khoản ở cột E thì bỏ chọn và ghi "<tên> chưa có tài khoản ở cột ngân hàng trên Sheet".
3. **Bị chặn / cảnh báo.** Chưa chọn tài khoản và cấu hình máy chủ cũng không có số tài khoản → cảnh báo "Chưa chọn tài khoản nhận tiền", phải tích xác nhận mới xuất (chứng từ in `[Account no.]`). Tài khoản đã nhớ không còn trên Sheet → coi như chưa chọn. Không đọc được danh bạ → hộp vẫn dùng được như cũ, ô chọn ghi "Chưa đọc được Thông tin cty".

## Đầu ra

Tab `/thong-tin-cty.html` hiện đúng dữ liệu hai tab Sheet theo bản đọc gần nhất trên `hao`; hộp debit note v4 chọn được khách và tài khoản từ đó. Dữ liệu thật không qua repo, không qua chat.

## Đối chiếu dữ liệu và code hiện có

- **Sheet** (khi viết spec chỉ đọc dòng tiêu đề, sau đó đo hình dạng trên `hao`, chỉ số đếm): tab `THÔNG TIN CTY` có dòng tiêu đề ở dòng 2, cột C `SHIPPER`, D `THONG TIN XUAT HOA DON`, E `THONG TIN NGAN HANG`. Mỗi khách là **một khối nhiều dòng**, mỗi dòng một trường, ba cột là ba bản của cùng trường. Khoảng 31 khối đầu có tên ngắn ở cột A và nhãn ở cột B (`COMPANY:`, `ADD`, `NEW ADD`, `TAX CODE`, `PHONE/MAIL`, `CONTACT PERSON`); phần sau không nhãn: dòng tên công ty, địa chỉ, dòng thuế (`TAX…`, `MST`), rồi `DIRECTOR`/`TEL`/`EMAIL`, ngân hàng ở cột E có lúc nằm sau một dòng trống. Bộ đọc tách khối (sửa 30/11/2026 sau khi rà toàn tab, đo cùng ngày 121 khách): dòng trống và tên ở cột A hoặc nhãn `COMPANY` ở cột B; ở phần không nhãn **chỉ một dòng tên công ty** (cột C; cột C trống thì cột D tên tiếng Việt) mở khách mới, khi khối đang đọc đã có nội dung sau tên. Dòng giám đốc, tên người, mã CVNM, ghi chú thuộc khách đang đọc, kể cả khi cột E của dòng đó là phần ngân hàng; dòng sau chỗ trống không phải tên công ty cũng thuộc khối trước; khối chỉ có số thì bỏ. Đầu trang debit note: địa chỉ ngắt đôi (dòng trên kết thúc bằng dấu phẩy) được ghép; địa chỉ nhà máy không thay địa chỉ đăng ký; trường bản shipper không ghi (địa chỉ, MST, điện thoại) lấy ở bản xuất hóa đơn. Cột ngân hàng: loại tiền viết trước số không thuộc số tài khoản; "Bank telephone number" không phải số tài khoản; tên ngân hàng bỏ dở ở cuối ô ("… COMMERCIAL BANK FOR") thì ghép dòng dưới. Nhãn cột B chỉ là nhãn của hàng: ô tự ghi nhãn ("MST: …", "PHONE: …") thì nhãn trong ô thay nhãn cột B, và đầu trang debit note lấy giá trị theo nhãn đó, không kèm chữ nhãn (sửa lỗi 30/11/2026: 30/107 mã số thuế còn dính nhãn). Riêng hàng `NEW ADD` mà ô ghi địa chỉ thì giữ `NEW ADD` để vẫn ưu tiên địa chỉ mới. Tab `TÀI KHOẢN USD` không phải bảng: mỗi tài khoản là một khối, cột B gộp dọc là tên khối (ví dụ "收款人资料 / ACCOUNT NUMBER INFORMATION / (VND) / <tên ngân hàng>"), cột C là nhãn song ngữ (`公司全称 ACC NAME`, `公司地址 ADDRESS`, `银行名称 BANK NAME`, `银行地址 BANK ADDRESS`, `银行账户 ACCOUNT NUMBER`…), cột D là giá trị (gộp D:L); dòng chỉ có cột D là phần nối của dòng trên (danh sách ngân hàng đối tác).
- **Đọc Sheet trên `hao`**: tài khoản dịch vụ `spreadsheets.readonly` và hàm lấy token của [`sheet_sync_runner.py`](../cong-no-web-handoff/tools/sheet_sync_runner.py); ghi file nguyên tử mode 600 bằng `write_snapshot`. Sheet phải được chia sẻ quyền Viewer cho email tài khoản dịch vụ.
- **Chữ gạch ngang** (người dùng 30/11/2026: là không dùng nữa): web không hiện. Tài khoản dịch vụ chỉ đọc được Sheet cầu, mà `IMPORTRANGE` không chép định dạng, nên Apps Script [`scripts/thong-tin-cty/Code.gs`](../scripts/thong-tin-cty/Code.gs) gắn vào Sheet cầu (chạy bằng tài khoản của người dùng, 15 phút một lần) đọc Sheet gốc, bỏ chữ gạch, giữ nguyên số dòng, ghi tab `WEB THÔNG TIN CTY`, `WEB TÀI KHOẢN USD` và giờ chép ở `WEB ĐỒNG BỘ`. Job chỉ đọc ba tab này; giờ chép thiếu hoặc quá 2 giờ thì thoát mã 1, giữ bản cũ.
- **Hộp debit note v4**: [`so-khach-v7-debit-ui.js`](../cong-no-web-handoff/preview/so-khach-v7-debit-ui.js) `formV4`/`refreshV4`; [`debit-note-v4.js`](../cong-no-web-handoff/preview/debit-note-v4.js) in PAYMENT INFORMATION từ `config.payment` (`beneficiary`, `bank`, `account_label_en/cn`, `account`, `swift`). Mẫu v3 không đổi.
- **Trang**: khuôn như Bảng thu (`app-nav.js`, `cong-no-theme.css`, `presence.js`); đăng ký trang ở `PAGES` của [`v7_api_tables.py`](../cong-no-web-handoff/web/v7_api_tables.py). Menu riêng của Sổ khách (`so-khach-v7-live.html`) cũng thêm mục.

## Giao tiếp frontend–backend

- **Job** `tools/v7_company_info_snapshot.py --output /var/lib/webdebit-sheet-sync/company-info.json`: đọc ba tab `WEB …` bằng `values:batchGet` (`FORMATTED_VALUE`, giữ số tài khoản như hiện trên Sheet), dựng `{accounts, customers, counts, runner}` rồi ghi đè nguyên tử; `runner.created_at` (và `read_at` của API) là giờ chép Sheet gốc. Không tìm thấy tiêu đề `SHIPPER` hoặc không có tài khoản nào có số tài khoản → thoát mã 1, **giữ file cũ**. Stdout chỉ có số đếm.
- **API** `GET /api/v7/company-info` (sau xác thực danh tính như mọi route, không nhận tham số): `200 {available: true, read_at, accounts: [{id, title, label, currency, beneficiary, address, bank, bank_address, account, swift, lines: [{label, value}]}], customers: [{name, company, rows: [đầu, cuối], shipper, invoice, bank, header: {name, address, tax_id, tel, email}, accounts: [{id, currency, beneficiary, address, bank, bank_address, account, swift}]}], counts}` (`customers[].accounts`: tài khoản ở cột E của khối, [`TAI-KHOAN-COT-E-01`](../docs/decisions/tai-khoan-cot-e-01.md); bản chụp cũ chưa có thì là `[]`); chưa có file → `200 {available: false}`; file hỏng → `503 COMPANY_INFO_UNAVAILABLE` "Không đọc được bản Thông tin cty của máy chủ."
- `id` tài khoản = băm ngắn của ngân hàng + số tài khoản (tiền tố `a` cho tab `TÀI KHOẢN USD`, `e` cho cột E, số chỉ lấy chữ số), để trình duyệt nhớ lựa chọn qua các lần đọc lại.

## Nguồn quyết định

- [`THONG-TIN-CTY-01`](../docs/decisions/thong-tin-cty-01.md); [`DEBIT-NOTE-03`](../docs/decisions/debit-note-03.md) (cấu hình ngân hàng ngoài repo); repo public: không đưa mã Sheet, tên khách, số tài khoản vào repo.

## Hành vi và bất biến

- Chỉ đọc Sheet; không ghi DB, không đổi tiền. Không có dữ liệu thật trong repo, fixture là dữ liệu giả.
- File đầu ra mode 600, cùng thư mục và cùng user `v7app` với các bản chụp khác; nằm trong gói backup cấu hình như thư mục đó.
- Đọc lỗi thì web dùng bản cũ; trang ghi rõ giờ đọc.
- Tài khoản nhận tiền chọn ở hộp ghi đè `config.payment` cho riêng chứng từ đó; nhãn tài khoản theo loại tiền của khối (`USD Account 美元账号`, `VND Account 越南盾账号`, `CNY Account 人民币账号`).

## Tiêu chí nghiệm thu

- [ ] `tests/test_v7_company_info.py`: dò tiêu đề, bỏ dòng thiếu shipper, tách khối tài khoản theo cột B, nhận nhãn theo chữ Anh, loại tiền, bỏ dấu phẩy ở số tài khoản; lỗi cấu trúc thì không ghi đè file cũ; API trả `available: false` khi chưa có file, 503 khi file hỏng.
- [ ] `test-thong-tin-cty-browser.js`: trang hiện thẻ tài khoản và khách từ máy chủ giả, khách thu gọn không quá 90px dù tên 80 chữ và 20 dòng ngân hàng, *Chép hóa đơn* không bung khách, tìm bỏ dấu, chưa có bản đọc thì báo; menu bảy mục lọt khung 1280×560; 390px không cuộn ngang.
- [ ] `test-so-khach-v7-debit-v4-browser.js`: chọn công ty thay đầu trang, BILL TO không đổi; chọn tài khoản thì PAYMENT INFORMATION in đúng; chưa chọn thì cảnh báo; nhớ theo sổ.
- [ ] Chữ gạch ngang: `scripts/thong-tin-cty/test.js` bỏ chữ gạch cả ô và một phần, giữ số dòng, đọc lỗi thì không ghi, một lịch 15 phút; `test_v7_company_info.py` lấy giờ chép làm giờ đọc, bản quá 2 giờ thì giữ file cũ; tên khối bị gạch không hiện trên web.
- [ ] TAI-KHOAN-COT-E-01: `test_v7_company_info.py` tách tài khoản cột E theo khối và các kiểu nhãn viết tay; `test-so-khach-v7-debit-v4-browser.js` chọn Đứng tên thì tự chọn tài khoản USD cùng khối, khối lên đầu, bỏ số trùng, công ty không có tài khoản thì bỏ chọn và nêu lý do.
- [ ] `npm run check` xanh.
- [ ] Trên `hao`: chia sẻ Sheet cho tài khoản dịch vụ, chạy job một lần (chỉ đọc số đếm), bật timer; người dùng mở tab và xuất thử một debit note.

## Hoàn tác

Tắt timer `webdebit-company-info.timer`; revert PR. Không có dữ liệu DB.

## Bằng chứng

Ghi ở PR và mục triển khai của runbook.
