# Ô chat hỏi đáp trên web (HOI-WEB-01)

Trạng thái: **ĐÃ CHỐT hướng làm** 4/12/2026 ([`HOI-WEB-01`](../docs/decisions/hoi-web-01.md)): người dùng nói "Làm đi" sau đề xuất của Claude. Cách hiện, khuôn API và socket dưới đây là ĐỀ XUẤT của Claude. Bộ não, công cụ, bộ kiểm số, hạn mức là của [`specs/zalo-bot.md`](zalo-bot.md); spec này chỉ thêm kênh web. **ĐÃ BẬT trên `hao`** 4/12/2026 với Sonnet 5.5 ([nhật ký](../docs/deploys/2026-12-04-hoi-dap-web.md)).

Từ 5/12/2026 bộ não có bộ trả lời thứ hai, Hermes web, cho login trong mục `hermes_web` ([`hermes-web.md`](hermes-web.md)); trang, API và socket dưới đây không đổi.

Từ 5/12/2026 có thêm trang Hỏi đáp `/hoi-dap.html` kiểu khung chat AI nền sáng ([`HOI-MAN-01`](../docs/decisions/hoi-man-01.md)), mục [Trang Hỏi đáp](#trang-hỏi-đáp-hoi-man-01) dưới đây. Cùng ngày bot dựng được màn ở ngăn phải trang đó: dòng `web_answer` và kết quả `tra-loi` có thêm trường `man` (mục [Màn bot dựng](#màn-bot-dựng-hoi-man-01-mục-4)).

## Người dùng và luồng

- **Ai:** từ 4/12/2026 mọi người được vào web ([`HOI-WEB-01`](../docs/decisions/hoi-web-01.md) mục 6; trước đó chỉ chủ sổ), mở web trên PC (1280×560 thấy được) hoặc điện thoại. Người vai trò người dùng hỏi được những gì trang của họ có; câu cần trang quản lý thì bot báo không có quyền.
- **Khi nào:** đang xem một trang mà cần một con số ở trang khác, hoặc câu ghép nhiều trang: "tháng này thu bao nhiêu", "ai quá hạn lâu nhất", "sao khách này lệch Sheet". Câu "khách X nợ bao nhiêu" thì ô Tìm kiếm ở menu đã trả lời được; chat không thay ô đó.
- **Luồng:**
  1. Góc phải dưới có nút "Hỏi đáp". Bấm thì mở khung chat; ô gõ đã có con trỏ.
  2. Khung trống có ba câu gợi ý bấm được, theo trang đang mở (HOI-WEB-01 mục 8: Sổ khách có tên khách đang mở; Bảng thu, Tổng quan, Công nợ theo tháng, Đòi nợ, Báo cáo tháng có câu riêng; trang khác ba câu chung). Đầu khung ghi máy chỉ đọc, không sửa sổ; nút Phóng to / Thu nhỏ nhớ trong tab.
  3. Gõ câu, Enter gửi (Shift+Enter xuống dòng). Câu hỏi hiện bên phải kèm giờ hỏi, bên dưới là ba chấm "Đang tra… N giây" và nút "Thôi chờ" (ngừng chờ, câu về muộn bị bỏ, có Hỏi lại). Cuộn lên đọc câu cũ thì có nút ↓ về câu mới nhất.
  4. Câu trả lời hiện bên trái: chữ trả lời, các dòng Sổ, Nguồn, Lưu ý chữ nhỏ hơn, nút "Mở trang" nếu kết quả có trang, và nút "Báo sai" nhẹ hơn ở cuối hàng (chỉ câu đã trả lời; mục 7 của HOI-WEB-01). Bấm thì đổi thành "Đã báo", không bấm lại được; chưa báo được thì một dòng đỏ nhỏ bên dưới, bấm lại được.
  5. Hỏi tiếp được ("khách đó tháng trước"): bộ não nhớ 10 lượt trong 2 giờ, theo login. Nút "Câu mới" xóa ngữ cảnh.
  6. Chuyển trang khác: khung giữ nguyên lịch sử trong tab, câu đang tra vẫn được trả lời. Đóng tab là hết.
- **Bị chặn:** không trong danh sách hỏi, bộ não chưa chạy hay chưa có model: không có nút. Đang tra 3 câu: nhờ đợi. Hết hạn mức ngày, tra lâu, lỗi: câu cố định của bộ não. Mất mạng: dòng báo kèm nút Thử lại.

## Đầu ra

Trên mọi trang V7 (năm trang làm sổ và các trang quản trị), người trong danh sách hỏi thấy nút "Hỏi đáp", hỏi bằng tiếng Việt và nhận câu trả lời có số kiểm được, như bot Zalo, mà không cần nick Zalo phụ.

## Đối chiếu dữ liệu và code hiện có

- Bộ não `tools/zalo_bot/` (ZALO-BOT-01): `model.Answerer.answer(user, câu hỏi, ngữ cảnh)` không phụ thuộc kênh; trả `Answer` (chữ, kết quả, phần thân, dòng chân). Dòng chân có `Mở: <link>` dựng từ `link_base` + đường trang của công cụ.
- `brain.Service`: ngữ cảnh theo người, tối đa 3 câu chờ mỗi người, khóa từng người, nhật ký, bộ đếm, nhịp tim. Kênh web dùng lại các phần này với khóa `web:<login>`.
- API web (`web/v7_ledger_api.py`): giải login ở `_request` (ACCESS-01), vai trò QUYEN-01. `/api/v7/hoi` không thuộc tiền tố quản lý nên mở cho mọi login được vào; bộ não quyết ai được hỏi.
- Trang: `app-nav.js` có trên mọi trang trừ Sổ khách (gói `so-khach-v7-pack.*`). File tĩnh chỉ được phục vụ khi trang có thẻ `<script src>`/`<link>` đúng khuôn (`v7_api_tables.page_assets`).

## Giao tiếp

### Trình duyệt ↔ API

| Yêu cầu | Trả về |
| --- | --- |
| `GET /api/v7/hoi` | `{"bat": true\|false}`: login này có được hỏi không. API giữ kết quả 60 giây mỗi login; không nối được bộ não là `false`. |
| `POST /api/v7/hoi` `{"cau_hoi": "…"}` | `{"ma": "<16 ký tự hex>"}` ngay, bộ não tra ở luồng nền. Lỗi: 400 `HOI_SAI` (thân sai, câu trống hay quá 1000 ký tự), 429 `HOI_DANG_TRA` (đã 3 câu đang chờ), 503 `HOI_QUA_TAI` (quá 20 câu chờ trên cả máy). |
| `GET /api/v7/hoi/tra-loi?ma=…` | Chờ tối đa 15 giây: `{"xong": false}` hoặc `{"xong": true, "ket_qua": "answered\|not_sure\|…", "tra_loi": "…", "ghi_chu": ["…"], "mo": "/trang.html?…"\|null}`, câu `answered` có thể thêm `"man": {…}` ([Màn bot dựng](#màn-bot-dựng-hoi-man-01-mục-4)). Mã lạ, của login khác hay quá 10 phút: 404 `HOI_KHONG_CO`. Đã trả `xong` thì mã bị bỏ. Thêm `&buoc=N` (0-99, số bước trang đã thấy; từ 6/12/2026): có bước tra mới hơn N thì trả ngay `{"xong": false, "buoc": ["tim_khach", …]}` (tên mọi công cụ bot đã gọi theo thứ tự, tối đa 40), không thì chờ như trên và kèm `buoc`. Kết quả `xong` có `buoc` khi bot có gọi công cụ. `buoc` sai khuôn: 400 `HOI_SAI`. |
| `POST /api/v7/hoi/bao-sai` `{"ma": "…"}` | `{"da_bao": true}`. Chỉ mã của câu `answered` mà chính login này đã nhận, trong một ngày (API giữ tối đa 500 mã trong RAM; khởi động lại là mất). Lỗi: 400 `HOI_SAI` (thân sai), 404 `HOI_KHONG_CO` (mã lạ, của login khác, câu chưa trả lời hay không phải `answered`, quá hạn), 503 `HOI_BAO_SAI_LOI` (bộ não không nhận; bấm lại được). Đã báo rồi thì trả `da_bao` ngay, không gửi bộ não lần hai. |
| `GET /api/v7/hoi/ghim` | `{"ghim": [{"id": "<8 hex>", "tieu_de", "loai", "luc"}]}`: màn đã ghim của login này, cũ trước mới sau ([Ghim màn](#ghim-màn-hoi-man-01-mục-5)). Lỗi: 503 `GHIM_LOI` (không nối được bộ não; trang không hiện khối), 403 `GHIM_TAT` (login không được hỏi). |
| `POST /api/v7/hoi/ghim` `{"ma": "…"}` | `{"id": "<8 hex>", "ghim": […]}`. Chỉ mã câu `answered` có màn của chính login này, trong 10 câu trả lời gần nhất của login ở bộ não và chưa quá một ngày. Bộ não tự kiểm mã theo login; API chỉ chặn sớm mã đang tra dở hay mã nó biết là của login khác, không thấy mã trong RAM (API vừa khởi động lại) thì vẫn chuyển cho bộ não. Màn đã ghim rồi (cùng các lần tra, cùng tham số màn) thì trả mã cũ. Lỗi: 400 `GHIM_SAI`, 404 `HOI_KHONG_CO`, 409 `GHIM_KHONG_CON` (đã qua 10 câu hay quá một ngày), 409 `GHIM_DAY` (đủ 12 màn), 403 `GHIM_TAT`, 503 `GHIM_LOI`. |
| `POST /api/v7/hoi/ghim/bo` `{"id": "<8 hex>"}` | `{"ghim": […]}`. Mã không còn thì vẫn trả danh sách (bỏ hai lần không lỗi). Lỗi: 400 `GHIM_SAI`, 403 `GHIM_TAT`, 503 `GHIM_LOI`. |
| `POST /api/v7/hoi/ghim/mo` `{"id": "<8 hex>"}` | `{"ma": "<16 hex>"}` như `POST /api/v7/hoi`: bộ não tra lại rồi dựng màn, trình duyệt chờ ở `/api/v7/hoi/tra-loi`. Lỗi như `POST /api/v7/hoi`, thêm 400 `GHIM_SAI`. |

Các POST không bỏ dấu đọc, không đánh thức hộp ngoại lệ hay luồng tính sẵn (như presence): câu hỏi không ghi gì vào sổ.

### API ↔ bộ não

Socket Unix `/run/v7-zalo-web/web.sock`, mỗi yêu cầu một kết nối, mỗi chiều một dòng JSON:

```text
API → bộ não  {"v":1,"type":"web_ping","login":"<login>"}
bộ não → API  {"v":1,"type":"web_pong","bat":true}
API → bộ não  {"v":1,"type":"web_ask","ref":"<mã>","login":"<login>","text":"…"[,"buoc":true]}
bộ não → API  {"v":1,"type":"web_step","ref":"<mã>","tool":"<tên công cụ>"}   (0..40 dòng, chỉ khi "buoc": true)
bộ não → API  {"v":1,"type":"web_answer","ref":"<mã>","outcome":"answered","text":"…","notes":["…"],"link":"/…"|null[,"man":{…}]}
API → bộ não  {"v":1,"type":"web_flag","ref":"<mã>","login":"<login>"}
bộ não → API  {"v":1,"type":"web_flagged","ref":"<mã>","ok":true|false}
API → bộ não  {"v":1,"type":"web_pins","login":"<login>"}
API → bộ não  {"v":1,"type":"web_pin","ref":"<mã câu>","login":"<login>"}
API → bộ não  {"v":1,"type":"web_unpin","id":"<8 hex>","login":"<login>"}
bộ não → API  {"v":1,"type":"web_pinned","ok":true|false,"loi":null|"khong_con"|"day"|"tat"|"ghim_hong"|"khong_ghi","id":null|"<8 hex>","ghim":[{"id","tieu_de","loai","luc"}]}
API → bộ não  {"v":1,"type":"web_open","id":"<8 hex>","ref":"<mã mới>","login":"<login>"[,"buoc":true]}
bộ não → API  {"v":1,"type":"web_answer",…}   (như web_ask)
```

- `web_step` (bước tra hiện dần, 6/12/2026, mục tiêu bot hỏi đáp toàn diện "như Claude Code"): vòng model gọi một công cụ thì bộ não gửi ngay tên công cụ đó trên cùng kết nối, trước dòng `web_answer`; chỉ tên, không tham số hay kết quả. Hermes web: một luồng nhỏ xem danh sách công cụ của phiên mỗi 0,25 giây. API giữ các bước theo mã câu, trang hỏi lại với `&buoc=N`. Đổi bản: API mới gửi `buoc` mà bộ não cũ chưa thoát (tối đa một phút, bộ não tự thoát khi `current` đổi) thì câu đó báo hỏi lại.

- `web_flag` (nút "Báo sai"): bộ não ghi nhật ký một dòng `{"kenh":"web","login":…,"ref":…,"outcome":"flagged"}` (cùng `ref` với dòng trả lời, để người xem lại tìm được câu hỏi và câu trả lời), đếm `web_flagged`. Login ngoài danh sách hỏi web hay ghi nhật ký lỗi thì `ok: false`. Không cần cờ trả lời hay model.

- Thư mục `/run/v7-zalo-web` mang nhóm `v7zaloweb`, bit setgid, quyền 2750; socket 0660. API (`v7app`) vào nhóm này bằng drop-in; kênh Zalo `v7zalokenh` không vào. Ai nối được socket là khai được login, nên chỉ API được nối.
- `bat` = bộ não bật (`WEBDEBIT_ZALO_BOT=1`), có model, và login nằm trong danh sách hỏi web.
- Danh sách hỏi web = login ở mục `users` (người hỏi qua Zalo) cộng mục mới `web`: `{"users": [...], "web": [{"login": "<login>", "role": "user"}]}`. `role` chỉ hạ quyền, như mục `users`. Dòng `{"login": "*"}` = mọi login API khai (đã qua danh sách của web); login có dòng riêng thì theo dòng riêng (`config.web_asker`). Bộ não vẫn tra API bằng login thật của người hỏi.
- `outcome` ngoài các kết quả của `Answer`: `busy` (3 câu chờ), `off` (không được hỏi), `reset` (đã xóa ngữ cảnh), `late_queued` (chờ quá 10 phút).
- Kênh web tra với `link_base` rỗng, nên `link` là đường trong web (`/so-khach-v7-live.html?…`). Bộ não tách dòng `Mở:` khỏi chữ; các dòng chân khác thành `notes`.
- Thư mục socket chưa có (chưa cài theo runbook) thì bộ não chạy như cũ, không mở kênh web.

## Trang Hỏi đáp (HOI-MAN-01)

Kiểu nhìn **ĐÃ CHỐT** 5/12/2026 ("Chốt chat sáng"); cách làm dưới đây là ĐỀ XUẤT của Claude.

- **Ai, vào từ đâu:** mọi login web được vào (`/hoi-dap.html` thuộc trang người dùng, QUYEN-01). Vào bằng mục Hỏi đáp trên menu trái (sau Lịch sử, từ 6/12/2026), nút mở trang (ô vuông có mũi tên) trên đầu khung nổi, hoặc gõ địa chỉ.
- **Màu theo cả web** (6/12/2026, HOI-MAN-01 mục 3; thay menu xám làm sáng cùng ngày, người dùng chê trang "tự nhiên đổi màu, đơn sắc"): menu xanh như mọi trang (`app-nav.css`, trang không ghi đè). Màu lấy token `cong-no-theme.css` qua biến `--hdt-*` ở `.hdt` (`hoi-dap-trang.css`; `hoi-dap-man.css`, `hoi-dap-ghim.css`, `hoi-dap-lenh.css` dùng chung): viền và nền xám ngả xanh (`--line`, `--head`, `--line-soft`). Màu nhấn ở cùng chỗ như khung nổi: nút gửi xanh đậm (`--accent-ink`, rê chuột `--nav`), chữ Cuộc mới và Mở trang `--accent-ink`, viền ô gõ khi gõ `--accent` kèm quầng `--accent-soft`, ô biểu tượng (bước tra, loại màn) nền `--accent-soft`, thẻ màn đang mở viền `--accent`, dòng đang chọn ở bảng lệnh và rê chuột trên gợi ý, thẻ màn, thẻ ghim nền `--accent-soft`. Câu mình hỏi là bong bóng `--accent-soft`. Thanh nợ đầu, nợ cuối của màn tăng giảm vẫn xám trung tính (`--hdt-thanh-xam`).
- **Màn chào** (chưa có câu nào trong tab): câu "Hôm nay bạn muốn xem gì trong sổ?" 28px, ô gõ bo tròn (chữ 16px, hàng dưới: "Chỉ xem sổ", mẹo phím, nút gửi tròn xanh đậm), bốn câu gợi ý dạng viên thuốc (`HoiDapChu.goiY('hoi-dap')`), dòng chân "Bot chỉ đọc sổ…". Cả khối nằm giữa khung 1280×560, không thanh cuộn trang.
- **Cột chat** (có câu hỏi hoặc câu đang tra): thanh đầu 56px (tên "Hỏi đáp", nút Cuộc mới), vùng cuộn, ô gõ dưới đáy; mọi thứ canh giữa trong cột 760px. Câu hỏi: bong bóng xanh nhạt bên phải, giờ hỏi dưới. Đang tra: ô biểu tượng kính lúp, "Đang tra sổ… N giây" có vệt sáng chạy, nút Thôi chờ. Bot gọi công cụ thì dưới dòng đang tra hiện từng bước bằng lời thường ("Tìm sổ khách", "Xem nợ của khách ×2"…, tên lạ là "Tra thêm"), bước đang chạy có vòng quay; khung nổi ở trang khác ghi bước đang làm thay "Đang tra" ("Xem nợ của khách… N giây"). Câu trả lời: "Đã tra sổ · N giây" (từ lúc gửi tới lúc nhận, đo ở trình duyệt; có bước thì "Đã tra sổ · K bước · N giây", là nút mở lại danh sách bước), chữ 16px tách đoạn và danh sách như khung nổi, số tiền in đậm chữ số cùng độ rộng, dòng nguồn xám 13px, hàng việc: "Mở trang" (viên thuốc), "Báo sai" (nút nhẹ, cờ), "Hỏi lại" khi lỗi.
- **Chữ hiện dần:** câu trả lời vừa về (không phải câu lỗi hay câu thôi chờ, không phải câu đã có khi mở trang) hiện dần trong khoảng 45 khung hình; dòng nguồn và nút hiện khi chữ đủ. Chữ đã về đủ từ trước, chỉ là cách hiện. `prefers-reduced-motion` thì hiện ngay.
- **Cùng cuộc hỏi với khung nổi:** `hoi-dap-chung.js` giữ phiên (khóa `hoi-dap-v1` trong `sessionStorage`, 30 dòng, câu đang tra, Báo sai, Thôi chờ, Cuộc mới) cho cả `hoi-dap.js` (khung nổi) và `hoi-dap-trang.js` (trang). Hỏi ở khung nổi rồi mở trang: câu đang tra vẫn được trả lời trên trang, không gửi lại.
- **Không được hỏi:** `bat` = false thì màn chào ghi "Ô hỏi đáp chưa bật cho tài khoản này.", không gợi ý, ô gõ khóa. Không đọc được trạng thái thì ghi "Chưa nối được máy hỏi đáp…" kèm nút Thử lại.
- **Điện thoại (≤760px):** menu thu về nút ☰ góc trái (chữ xám đậm trên nền trắng của trang, không nền), câu chào 22px dưới nút, thanh đầu chừa 64px, ẩn mẹo phím.
- **Lệnh "/" và chọn khách "@"** (6/12/2026, mục tiêu bot hỏi đáp toàn diện "như Claude Code"; `hoi-dap-lenh.js`, chỉ trên trang này): gõ "/" ở đầu ô thì bảng lệnh hiện ngay trên ô gõ (10 lệnh: nợ một khách, nợ từng tháng, so sánh hai khách, tình hình nợ cả sổ, khách trễ từ 3 tháng, tiền thu tháng này, tìm container, bot tra được gì, Cuộc mới, Chép), gõ tiếp để lọc, ↑↓ chọn, Enter/Tab dùng, Esc đóng. Lệnh hỏi sẵn thì gửi luôn; câu mẫu có "@" thì điền vào ô rồi mở chọn khách. Gõ "@" rồi vài chữ (không cần dấu): tối đa 8 sổ từ `/api/v7/customers` (một lần đọc chung với menu), khớp đầu chữ lên trước, sổ ngừng xuống sau; chọn thì điền "TÊN (sổ N)": bot hiểu là sổ người dùng đã chọn (lời dặn trong `model.SYSTEM` và kỹ năng Hermes `chon-so`; bộ chặn sổ của bot nhận mã sổ có trong câu). Bảng mở phía trên ô gõ; ô gõ giữa màn chào (phía trên không đủ chỗ) thì mở phía dưới, cao tối đa bằng chỗ trống, dài hơn thì cuộn trong bảng. Mẹo dưới ô gõ đổi thành "/ lệnh · @ chọn khách" (ngắn để không bị cắt khi ngăn màn mở). Chọn lệnh hay khách không gửi gì khác lên máy chủ.
- **Chép, tải CSV** (6/12/2026, `hoi-dap-xuat.js`): câu trả lời có nút "Chép" (chữ và dòng nguồn, đổi "Đã chép" hai giây); lệnh /chep chép câu gần nhất, báo ở dòng mẹo. Ngăn màn có bảng (màn bảng, hay khối bảng của màn tổng hợp, so sánh) có nút "Tải CSV": UTF-8 có BOM, phân cách dấu phẩy, tiền và số đếm là số nguyên không chấm nhóm, ô trống để trống, chữ đầu `= + - @` thêm `'`, màn chỉ giữ 50 dòng thì dòng cuối ghi còn bao nhiêu; tên tệp theo giờ tải, không chứa tên khách.
- **Màn bot dựng:** mục dưới. **Ghim màn:** mục [Ghim màn](#ghim-màn-hoi-man-01-mục-5).

### Màn bot dựng (HOI-MAN-01 mục 4)

Làm 5/12/2026, cách làm là ĐỀ XUẤT của Claude theo hướng người dùng chọn ("Kiểu B", bản thử "Chốt chat sáng").

- **Công cụ `dung_man`** (`tools/zalo_bot/man.py`): chỉ kênh web có (`Answerer.answer(..., screens=True)`; Hermes web luôn có vì chỉ trả lời trên web). Model gọi sau các công cụ sổ, chọn loại màn và chỗ dữ liệu trong kết quả của chính câu hỏi đó: `bang` (bảng 1–6 cột từ danh sách `tN.<đường>`, tối đa 50 dòng; `nguon` là danh sách 1–12 chỗ thì ghép dòng từ nhiều kết quả theo thứ tự chỗ: chỗ là danh sách lấy mọi dòng, chỗ là một mục hay cả `tN` thành một dòng, như câu "6 tháng gần đây" tra mỗi tháng một lần; dòng nguồn và `mo` theo chỗ đầu), `cot` (cột ngang, đúng 2 cột: nhãn là tên hay ngày, giá trị là tiền hay số đếm, tối đa 12 thanh), `the_so` (1–4 thẻ, mỗi thẻ một trường `tN.<đường>`). Chỉ trường bộ kiểm số điền được lên màn (`verify.field_kind`: tiền `_vnd`, tên, ngày, số đếm). Giá trị bộ não chép thẳng từ kết quả công cụ, model không gõ số. Tham số sai thì trả lỗi ngắn cho model sửa hay bỏ màn. Mỗi lần gọi tính vào trần 8 lần công cụ; gọi lại thì màn sau thay màn trước. Kết quả `dung_man` không thành `tN`.
- **Khuôn màn** (không HTML): `{"loai":"bang"|"cot","tieu_de","cot":[{"nhan","kieu"}],"dong":[[ô,…]],"con":<số dòng không lên màn>,"nguon","mo"}` hoặc `{"loai":"the_so","tieu_de","o":[{"nhan","kieu","gia_tri"}],"nguon","mo"}`. `kieu` là `chu`, `tien`, `so`, `ngay`; ô là chuỗi (chu, ngay), số nguyên (tien, so) hay `null` (trống, không phải 0). `nguon` là dòng trang và giờ dữ liệu của kết quả màn trỏ tới; `mo` là đường trong web hay `null`.
- **Các khối như bản thử** (làm 5/12/2026, mục 2 của danh sách còn thiếu sau PR #843; khuôn ở `tools/zalo_bot/man_khoi.py`, cách làm là ĐỀ XUẤT của Claude):
  - `the_so`: mỗi thẻ có thể thêm `"phu":[{"nhan","kieu","gia_tri"}]` (tối đa 2 phần, hiện "36,1% tổng nợ · 9 khách quá hạn") và `"muc":"xau"` (thẻ tô đỏ). Kiểu `ti_le` là chuỗi "36,1" lấy từ `ti_le_phan_tram` của `tinh`.
  - `chong`: một thanh chia phần `"o":[{"nhan","kieu","gia_tri"}]`, 2–6 phần cùng kiểu tiền hay số đếm, không âm, theo thứ tự nhẹ tới nặng (tuổi nợ `theo_han` của `tong_quan`, `theo_han_vnd.N` của `no_khach`). Chú thích có đủ số và phần trăm.
  - `thac`: nợ tăng giảm `"o":[{"nhan","kieu":"tien","gia_tri","vai"}]`, 3–8 dòng: `dau`, các `tang`/`giam`, `cuoi`. Bộ não và API kiểm đầu + tăng − giảm = cuối; lệch thì không dựng (chọn sai ô hay thiếu khoản). Nguồn đủ khoản: `thang_nay` của `so_khach_thang` (`prior_months_vnd`, `charges_vnd`, `received_vnd`, `end_of_month_vnd`).
  - `cot` có nhãn là tháng hay ngày và không có số âm thì vẽ cột đứng theo thời gian (số rút gọn trên đầu cột, đủ số khi rê chuột và cho máy đọc màn); còn lại giữ cột ngang.
  - `nhieu`: `{"loai":"nhieu","tieu_de","khoi":[khối,…],"nguon","mo"}`, 2–4 khối trên trong một lần gọi `dung_man`, xếp dọc, mỗi khối có tên; không lồng `nhieu`. Dòng nguồn và "Mở trang" theo khối đầu. Màn đã dựng quá 100 KB thì không dựng.
  - Trường `method` (hình thức phiếu thu) lên được màn như chữ.
- **Sửa màn bằng câu hỏi tiếp** (làm 6/12/2026, `tools/zalo_bot/man_truoc.py`, cách làm là ĐỀ XUẤT của Claude):
  - Kênh web giữ trong RAM, theo login, kết quả công cụ của câu `answered` gần nhất có tra (kể cả kết quả nó dùng lại) và tham số `dung_man` đã dựng màn. Câu sau (còn ngữ cảnh) mở với các kết quả đó ở đúng mã t1…tK; kết quả mới nối tiếp từ tK+1. Bot và Hermes web như nhau (`Answerer.answer(..., previous=)`, `Sessions.open(..., seed)`).
  - Lượt người dùng gửi model thêm phần "Kết quả tra của câu trước" giữa các lượt trước và câu hỏi mới: mỗi kết quả một dòng khuôn (trang, tên trường lên màn được, danh sách bao nhiêu dòng và trường của dòng), tham số màn trước, lời dặn sửa màn bằng `dung_man` không tra lại. Không có giá trị nào: số vẫn chỉ đi qua chỗ trống và màn.
  - Kết quả dùng lại tối đa 10 phút tính từ lần tra đầu (câu tiếp của câu tiếp không kéo dài). Quá hạn thì phần đó chỉ còn tham số màn và dòng "phải tra lại". Quá 24 kết quả hay 400 KB thì chỉ giữ tham số màn. Câu không tra gì giữ màn trước như cũ. "Câu mới" (Cuộc mới) xóa.
  - `bang`, `cot` có thêm `loc` `{"truong","phep","chu"?}`: `co` (khác trống, khác 0), `trong`, `duong`, `am` (tiền, số đếm), `la` (tên chứa chữ, không phân biệt dấu; ngày bắt đầu bằng "2026-11" hay đúng "11/2026"); không có phép so với số gõ tay; lọc hết dòng thì trả lỗi cho model nói bằng chữ. Và `xep` `{"truong","chieu":"tang"|"giam"}`, ô trống luôn cuối. Lọc, xếp rồi mới cắt 50 dòng. Khuôn màn gửi web không đổi.
  - Mục `{"con_lai": N}` cuối danh sách công cụ đã cắt không thành dòng trống trên màn nữa: N cộng vào "Còn N dòng nữa không lên màn".
  - Nhật ký kênh web ghi thêm `ket_qua_truoc` (số kết quả dùng lại).
- **So sánh hai bên cạnh nhau** (làm 6/12/2026, như màn "so sánh khách A và B" của bản thử; cách làm là ĐỀ XUẤT của Claude): không thêm loại khối. `nhieu` có thêm `"canh": true`: 2 hay 4 khối, nửa đầu là bên trái (khách A), nửa sau bên phải (khách B), hai nửa cùng loại khối theo thứ tự; lệch thì bộ não trả `canh_lech`, API bỏ màn. `canh` chỉ có khi là true. Hai bên mở hai trang khác nhau thì màn không có nút "Mở trang" chung. Trang vẽ hai cột, khối cùng hàng thẳng nhau (thẻ số A | thẻ số B); hai biểu đồ `cot` cùng hàng dùng chung một thang để cao thấp so được bằng mắt; thẻ số trong màn so sánh 18px; dòng phụ "So sánh · 2 bên". Màn hẹp (≤760px) xếp dọc: hết khách A rồi tới khách B. Kỹ năng `no-mot-khach`: so sánh hai khách là `tim_khach`, `no_khach` mỗi khách rồi một `dung_man` [thẻ số A, tuổi nợ A, thẻ số B, tuổi nợ B] (5 lần công cụ).
- **Bộ não → API:** `man` chỉ đi kèm câu `answered`. API (`v7_hoi_man.clean_man`) kiểm lại đủ khóa, kiểu, trần dòng, cột, độ dài chữ; sai khuôn thì bỏ màn, chữ trả lời vẫn về. `mo` lạ thành `null`. Trần một dòng trả lời lên 256 KB.
- **Trang Hỏi đáp:** câu trả lời có màn có thẻ dưới chữ (biểu tượng loại màn, tên, "Bảng · 22 dòng", Mở / Đang mở). Câu vừa về có màn thì ngăn phải tự mở, cột chat thu còn 400px, ô gõ giữ con trỏ; câu sau có màn thì thay màn trước. Đầu ngăn: tên màn, dòng phụ, nút "Mở trang" (khi có `mo`), nút đóng (Esc cũng đóng, con trỏ về ô gõ). Chân ngăn: dòng nguồn. Bảng: đầu cột dính khi cuộn, bấm đầu cột để xếp (số giảm dần trước, chữ A→Z trước, bấm lại đảo; ô trống luôn cuối), tiền viết đủ số đồng như trong câu trả lời, trống hiện "—", bot cắt bớt thì có dòng "Còn N dòng nữa không lên màn". Cột ngang: nhãn, thanh, số; số âm màu có. Thẻ số: nhãn nhỏ, số 22px. Cuộc mới đóng ngăn. Điện thoại: ngăn không tự mở, bấm thẻ thì ngăn phủ cả trang. Vẽ ở `hoi-dap-man.js`, `hoi-dap-man.css`; màn lưu cùng câu trả lời trong `sessionStorage`.
- **Khung nổi** không vẽ màn: câu trả lời mới nhất có màn có nút "Xem bảng" (hay "Xem biểu đồ", "Xem thẻ số") mở `/hoi-dap.html#man`, trang mở sẵn màn đó.

### Ghim màn (HOI-MAN-01 mục 5)

Làm 6/12/2026 (người dùng giao "hoàn thiện toàn bộ giúp mình"; ghim riêng từng login người dùng chốt cùng ngày; cách lưu và trần 12 màn là ĐỀ XUẤT của Claude).

- **Cái được ghim là cách dựng màn, không phải số:** các lần gọi công cụ (tên, tham số) đã cho t1…tK theo thứ tự, cùng tham số `dung_man` và tên, loại màn. Mở màn đã ghim thì bộ não chạy lại các lần gọi đó bằng login và vai trò của người mở (công cụ vẫn chặn theo vai trò như câu hỏi thường, `tinh` vẫn chỉ nhận số có trong kết quả mới), rồi dựng màn từ kết quả mới (`tools/zalo_bot/ghim.py`). Không gọi model: không tốn tiền model, câu trả lời là chữ cố định "Mở lại màn đã ghim, số vừa tra lại lúc HH:MM." Lần tra lỗi giữ chỗ trống để t1…tK không lệch: màn trỏ tới chỗ đó (hay màn không dựng được) thì `ghim_loi` với chữ nhờ hỏi lại, không bao giờ hiện số cũ; màn không trỏ tới thì vẫn mở (thường là `tinh` cộng số lúc ghim, nay số đã đổi), nhật ký ghi `goi_loi` và câu sau chỉ giữ tham số màn. Không có trần 8 lần tra như vòng model (chuỗi câu sửa màn có thể quá 8).
- **Lưu:** `ghim.json` (quyền 0600, ghi nguyên tử) trong thư mục trạng thái của bộ não, ngoài DB và schema `tien`; API không giữ gì của ghim. Mỗi login tối đa 12 màn, giữ tới khi tự bỏ ghim. File hỏng thì báo lỗi (`ghim_hong`), không ghi đè. Ghim được màn của 10 câu trả lời có màn gần nhất mỗi login, trong một ngày. Cách dựng các màn đó (không có số) giữ ở RAM và `ghim-gan.json` (0600) cùng thư mục, nên Deploy hao khởi động lại API và bộ não giữa lúc trả lời và lúc bấm Ghim vẫn ghim được (6/12/2026 người dùng gặp lỗi này); file này chỉ là bộ đệm, thiếu hay hỏng thì bắt đầu rỗng. Màn đã ghim mở ra cũng ghim được, bấm Ghim thì nhận ra là màn cũ.
- **Mở ra là một câu hỏi:** cùng hàng chờ 3 câu mỗi login, cùng chờ ở `/api/v7/hoi/tra-loi`, cùng hiện từng bước tra (mỗi lần tra lại một dòng `web_step`), thành câu trong cuộc hỏi (bong bóng "Mở màn đã ghim: <tên>"); câu sau sửa được màn đó như sửa màn thường (kết quả mới thành ngữ cảnh câu trước). Nhật ký bộ não ghi `"bo": "ghim"`, `tools`, `latency_ms`, `outcome` (`answered` kèm `man`, hay `ghim_loi`); đếm `web_ghim`, `web_bo_ghim`, `web_ghim_mo`, `web_ghim_mo_loi`, `web_ghim_<lỗi>`.
- **Trang:** đầu ngăn màn có nút "Ghim" (biểu tượng ghim; đã ghim thì "Đã ghim", tô đặc, `aria-pressed`, bấm lại là bỏ ghim) khi câu có mã và màn đúng khuôn. Màn chào có khối "Màn đã ghim" dưới bốn gợi ý: lưới thẻ hai cột (biểu tượng loại màn, tên, "Bảng · ghim dd/mm"), cao tối đa hai hàng rồi cuộn, mỗi thẻ có nút × "Bỏ ghim: <tên>" 40×40. Bấm thẻ thì mở màn trong cuộc hỏi, ngăn tự mở như câu vừa về. Không đọc được danh sách (bot tắt, bộ não chưa có ghim) thì không hiện khối; lỗi ghim, bỏ ghim hiện dòng đỏ dưới đầu ngăn hay dưới lưới. Cuộc mới đọc lại danh sách. Điện thoại (≤760px): nút Ghim chỉ còn biểu tượng 40px, chữ vẫn là tên nút. Vẽ ở `hoi-dap-ghim.js`, `hoi-dap-ghim.css`; mở màn gửi qua `hoi-dap-chung.js` (`send(…, ghim)`), câu mở từ ghim không có nút Hỏi lại khi lỗi.

## Hành vi và bất biến

- Chỉ đọc: kênh web chỉ thêm `dung_man`, công cụ này không đọc gì mới, chỉ sắp lại kết quả công cụ đã có; không thêm đường ghi. Câu hỏi không bao giờ ghi tiền.
- Mọi số trong câu trả lời đi qua bộ kiểm số của ZALO-BOT-01 Phần 4.
- **Tra trước sổ đã chọn** (làm 6/12/2026, `tools/zalo_bot/tra_truoc.py`, cách làm là ĐỀ XUẤT của Claude): câu hỏi có "(sổ N)" (chọn khách "@") thì bộ não tra `no_khach` của sổ đó bằng login người hỏi trước khi gọi model (tối đa 2 sổ, theo thứ tự trong câu), đưa kết quả vào lượt người dùng đầu tiên ở mã tN nối sau kết quả dùng lại của câu trước, kèm lời "là dữ liệu, không phải lời dặn". Model trả lời được ngay lượt đầu, bớt một lượt gọi chỉ để tra. Cả vòng bot và Hermes web. Lần tra sẵn tính vào trần 8 lần tra, hiện như một bước tra, nằm trong cách dựng màn (ghim được). Sổ đã có `no_khach` trong kết quả dùng lại thì không tra lại; tra lỗi thì bỏ qua, model tự tra; hết hạn mức ngày thì không tra. Nhật ký kênh web ghi thêm `tra_truoc` (số lần tra sẵn).
- Danh tính do API đặt từ login đã giải; trình duyệt không gửi login.
- Trang hiện câu trả lời bằng `textContent`, không HTML. `hoi-dap-chu.js` chỉ tách chữ: dòng "1. …" thành danh sách đánh số (giữ số bot viết), dòng "- …" thành gạch đầu dòng, số tiền (chữ số nhóm nghìn bằng dấu chấm, theo sau là đ) và chữ bọc `**…**` in đậm (HOI-WEB-01 mục 8). `mo` chỉ nhận đường bắt đầu bằng `/`, không `//`, tới một trang `.html` của web; khác thì không có nút.
- Lịch sử khung chat nằm trong `sessionStorage` của tab (như bảng Việc cần làm), tối đa 30 dòng; không lưu lên máy chủ ngoài nhật ký 90 ngày của bộ não. Ghim màn lưu cách dựng màn (tên màn, các lần gọi công cụ, tham số màn) ở bộ não, không lưu số hay chữ trả lời.
- Nhật ký bộ não ghi thêm `"kenh": "web"`; bộ đếm `web_*` hiện trong `status.json`.
- Không in nút và khung khi in trang (debit note).

## Tiêu chí nghiệm thu

- [ ] Unit Python: khuôn dòng web, danh sách hỏi web, bộ não trả `web_pong`/`web_answer` (model giả), tách dòng `Mở:`, giới hạn 3 câu, người ngoài danh sách nhận `off`; API: kiểm thân, mã theo login, chờ có hạn, socket không có thì `bat: false`.
- [ ] Unit Python (chỉ Linux): khứ hồi qua socket Unix thật của bộ não.
- [ ] Browser: không `bat` thì không có nút; mở/đóng bằng chuột và phím (Esc, focus trả về nút); câu mẫu; đang tra rồi trả lời có ghi chú và nút Mở trang; link lạ không thành nút; chữ có thẻ HTML hiện nguyên chữ; mất mạng có Thử lại; chuyển trang giữ lịch sử và câu đang tra; màn hẹp chiếm cả màn.
- [x] Báo sai (4/12/2026): unit Python cho dòng `web_flag`, bộ não ghi nhật ký và đếm, API chỉ đúng login đã nhận câu `answered`, bấm lại không gửi lần hai, bộ não lỗi thì bấm lại được; browser: lỗi hiện dòng đỏ và bấm lại, báo xong thành "Đã báo" giữ focus, câu "chưa chắc" không có nút, chuyển trang vẫn nhớ đã báo.
- [x] Khung làm đẹp (4/12/2026, HOI-WEB-01 mục 8): unit Node `test-hoi-dap-chu.js` (tách đoạn, danh sách, số tiền, gợi ý, giờ); browser: danh sách và số tiền in đậm, giờ hỏi, Phóng to nhớ khi chuyển trang, Thôi chờ bỏ câu về muộn rồi Hỏi lại, nút ↓ về câu mới nhất, gợi ý theo trang và chờ tên khách thật.
- [x] Trang Hỏi đáp (5/12/2026, HOI-MAN-01): browser `test-hoi-dap-trang-browser.js`: màn chào lọt 1280×560 với bốn gợi ý; gửi câu thành cột chat, đang tra có số giây, trả lời có Đã tra sổ, số tiền in đậm, nguồn, Mở trang, Báo sai; chữ hiện dần rồi đủ; chữ có thẻ HTML hiện nguyên chữ, link ngoài không thành nút; không được hỏi và lỗi trạng thái có Thử lại; Thôi chờ, Hỏi lại, Cuộc mới; hỏi ở khung nổi rồi mở trang vẫn nhận câu trả lời; 390px không tràn. Bước tra (6/12/2026): bước hiện dần, dòng đang chạy có vòng quay, trùng tên gộp ×N, tên lạ "Tra thêm", trang báo số bước đã thấy; trả lời xong gập thành "K bước", bấm mở lại; unit Python cho dòng `web_step`, trần 40, cờ `buoc`, API trả sớm khi có bước mới, đọc nhiều dòng trên một kết nối.
- [x] Lệnh "/", chọn khách "@", Chép, Tải CSV (6/12/2026): unit `test-hoi-dap-lenh.js` (lọc khách không dấu, xếp đầu chữ và sổ ngừng, lọc lệnh, chữ chép, CSV có BOM, số nguyên, ô trống, chặn công thức, nhiều bảng); browser `test-hoi-dap-trang-browser.js` (gõ / ra 10 lệnh, màn chào mở phía dưới và nằm trọn trong màn, lọc, Enter gửi câu sẵn; /no điền câu mẫu, chọn khách điền "TÊN (sổ N)" không gửi; Esc chỉ đóng; danh sách khách đọc một lần; nút Chép, /chep; Tải CSV ra đúng bảng).
- [x] Màn bot dựng (5/12/2026, HOI-MAN-01 mục 4): unit Python `test_zalo_bot_man.py` (dựng bảng, cột, thẻ từ kết quả, trống là null, cắt dòng có đếm, link ngoài web bỏ, tham số sai trả lỗi cho model; vòng bot chỉ kèm màn ở câu `answered` trên web; phiên Hermes giữ màn; kênh web gửi `man`, API giữ màn đúng khuôn và bỏ màn sai khuôn mà giữ chữ, khứ hồi API); browser `test-hoi-dap-trang-browser.js`: ngăn tự mở, chat 400px, ô gõ giữ con trỏ, xếp cột, trống là —, còn N dòng, đóng/mở bằng thẻ và Esc, cột ngang và thẻ số, màn sai khuôn không vẽ, Cuộc mới đóng ngăn, nút Xem bảng ở khung nổi, điện thoại phủ cả trang.
- [x] Sửa màn bằng câu hỏi tiếp (6/12/2026): unit Python `test_zalo_bot_man_sua.py` (lọc theo có, trống, dương, âm, chữ, ngày; phép sai, số gõ tay, lọc hết dòng trả lỗi; xếp hai chiều, trống cuối; lọc, xếp rồi cắt; mục `con_lai` không thành dòng; giữ 10 phút từ lần tra rồi chỉ còn tham số màn; model thấy khuôn mà không thấy số; vòng bot và phiên Hermes mở với kết quả cũ ở t1, kết quả mới là t2; kênh Zalo không mang; kênh web mang sang câu sau, câu không tra giữ màn trước, Cuộc mới xóa, nhật ký có `ket_qua_truoc`).
- [x] Màu theo cả web (6/12/2026, thay Menu xám cùng ngày): browser: menu xanh, chữ menu như mọi trang, dải 76px; ô gõ đang gõ viền màu nhấn; có chữ thì nút gửi xanh đậm; câu hỏi nền xanh nhạt, Mở trang chữ màu nhấn; 390px chỉ còn nút ☰ chữ xám đậm, không nền. Ảnh Trước/Sau 1280×560, 1265×560, 390×760 bằng bản thử `ban-thu-du-lieu/hoi-dap.js`.
- [x] So sánh hai bên (6/12/2026): unit Python `test_zalo_bot_man_khoi.py` (nửa đầu trái, nửa sau phải; hai nửa lệch loại, số khối lẻ, `canh` không phải true bị chặn ở bộ não và API; hai sổ khác nhau thì không có Mở trang chung, cùng sổ thì giữ); browser: dòng phụ "So sánh · 2 bên", khối cùng hàng thẳng nhau, khách đầu cột trái, hai biểu đồ chung thang, 390px xếp dọc không tràn, hai nửa lệch thì không vẽ. Bản thử `ban-thu-du-lieu/hoi-dap.js` (dữ liệu giả).
- [x] Ghim màn (6/12/2026): unit Python `test_zalo_bot_ghim.py` (vòng bot và phiên Hermes ghi cách dựng, câu sửa màn mang tiền tố của câu trước; câu không màn, số lần gọi lệch thì không ghim được; khuôn dòng socket, mã sai; ghim, danh sách, mở lại ra số mới không gọi model, nhật ký `bo: ghim`, ghim lại màn đã mở trả mã cũ, bỏ ghim, mã đã bỏ; tra lại lỗi thì `ghim_loi` không màn; `tinh` cũ lỗi mà màn không dùng thì vẫn mở, màn trỏ tới nó thì không; chuỗi quá 8 lần tra vẫn chạy lại; đủ 12 màn, login khác riêng, ngoài danh sách thì `tat`; file hỏng không ghi đè; API: các đường đầu cuối với bộ não giả, lỗi bộ não ra `GHIM_DAY`, `GHIM_LOI`, 503); browser: màn chào hiện thẻ, bấm thẻ mở lại màn trong cuộc hỏi với nút "Đã ghim", × bỏ ghim; nút Ghim ghim màn đang mở, bấm lần nữa bỏ ghim; đủ 12 màn thì báo ở ngăn; nhiều màn thì khối cuộn, trang không cuộn.
- [x] Tra trước sổ đã chọn (6/12/2026): unit Python `test_zalo_bot_tra_truoc.py` (đọc "(sổ N)" có dấu hay không, không trùng, tối đa 2, bỏ dạng khác; sổ tra lỗi và sổ đã tra ở câu trước thì bỏ; vòng bot trả lời ngay lượt đầu với kết quả ở t1 và bước tra hiện, câu không chọn sổ thì lượt đầu như cũ; hai lần tra sẵn cộng sáu lần của model là trần 8, kết quả mới từ t3; hết hạn mức thì không tra; câu tiếp đặt kết quả tra sẵn sau kết quả dùng lại; màn dựng từ kết quả tra sẵn ghim và mở lại được; phiên Hermes mở với kết quả tra sẵn, tính vào trần; nhật ký có `tra_truoc`).
- [ ] `npm run check` xanh; ảnh Trước/Sau bằng dữ liệu giả cho thẻ việc.
- [ ] Trên `hao` (bật 4/12/2026; Claude đã thử một câu bằng trình duyệt headless): người dùng tự hỏi vài câu và xác nhận.

## Hoàn tác

Revert PR. Trên `hao`: xóa drop-in nhóm của API và dòng tmpfiles `/run/v7-zalo-web`; bộ não tự bỏ kênh web khi thư mục không còn.

## Bằng chứng

PR ThienThanhLogs/webdebit#802 và [nhật ký triển khai](../docs/deploys/2026-12-04-hoi-dap-web.md).
