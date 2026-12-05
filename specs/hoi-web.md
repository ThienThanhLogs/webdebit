# Ô chat hỏi đáp trên web (HOI-WEB-01)

Trạng thái: **ĐÃ CHỐT hướng làm** 4/12/2026 ([`HOI-WEB-01`](../docs/decisions/hoi-web-01.md)): người dùng nói "Làm đi" sau đề xuất của Claude. Cách hiện, khuôn API và socket dưới đây là ĐỀ XUẤT của Claude. Bộ não, công cụ, bộ kiểm số, hạn mức là của [`specs/zalo-bot.md`](zalo-bot.md); spec này chỉ thêm kênh web. **ĐÃ BẬT trên `hao`** 4/12/2026 với Sonnet 5.5 ([nhật ký](../docs/deploys/2026-12-04-hoi-dap-web.md)).

Từ 5/12/2026 bộ não có bộ trả lời thứ hai, Hermes web, cho login trong mục `hermes_web` ([`hermes-web.md`](hermes-web.md)); trang, API và socket dưới đây không đổi.

Từ 5/12/2026 có thêm trang Hỏi đáp `/hoi-dap.html` kiểu khung chat AI nền sáng ([`HOI-MAN-01`](../docs/decisions/hoi-man-01.md)), mục [Trang Hỏi đáp](#trang-hỏi-đáp-hoi-man-01) dưới đây; API và socket không đổi.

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
| `GET /api/v7/hoi/tra-loi?ma=…` | Chờ tối đa 15 giây: `{"xong": false}` hoặc `{"xong": true, "ket_qua": "answered\|not_sure\|…", "tra_loi": "…", "ghi_chu": ["…"], "mo": "/trang.html?…"\|null}`. Mã lạ, của login khác hay quá 10 phút: 404 `HOI_KHONG_CO`. Đã trả `xong` thì mã bị bỏ. |
| `POST /api/v7/hoi/bao-sai` `{"ma": "…"}` | `{"da_bao": true}`. Chỉ mã của câu `answered` mà chính login này đã nhận, trong một ngày (API giữ tối đa 500 mã trong RAM; khởi động lại là mất). Lỗi: 400 `HOI_SAI` (thân sai), 404 `HOI_KHONG_CO` (mã lạ, của login khác, câu chưa trả lời hay không phải `answered`, quá hạn), 503 `HOI_BAO_SAI_LOI` (bộ não không nhận; bấm lại được). Đã báo rồi thì trả `da_bao` ngay, không gửi bộ não lần hai. |

Hai POST không bỏ dấu đọc, không đánh thức hộp ngoại lệ hay luồng tính sẵn (như presence): câu hỏi không ghi gì vào sổ.

### API ↔ bộ não

Socket Unix `/run/v7-zalo-web/web.sock`, mỗi yêu cầu một kết nối, mỗi chiều một dòng JSON:

```text
API → bộ não  {"v":1,"type":"web_ping","login":"<login>"}
bộ não → API  {"v":1,"type":"web_pong","bat":true}
API → bộ não  {"v":1,"type":"web_ask","ref":"<mã>","login":"<login>","text":"…"}
bộ não → API  {"v":1,"type":"web_answer","ref":"<mã>","outcome":"answered","text":"…","notes":["…"],"link":"/…"|null}
API → bộ não  {"v":1,"type":"web_flag","ref":"<mã>","login":"<login>"}
bộ não → API  {"v":1,"type":"web_flagged","ref":"<mã>","ok":true|false}
```

- `web_flag` (nút "Báo sai"): bộ não ghi nhật ký một dòng `{"kenh":"web","login":…,"ref":…,"outcome":"flagged"}` (cùng `ref` với dòng trả lời, để người xem lại tìm được câu hỏi và câu trả lời), đếm `web_flagged`. Login ngoài danh sách hỏi web hay ghi nhật ký lỗi thì `ok: false`. Không cần cờ trả lời hay model.

- Thư mục `/run/v7-zalo-web` mang nhóm `v7zaloweb`, bit setgid, quyền 2750; socket 0660. API (`v7app`) vào nhóm này bằng drop-in; kênh Zalo `v7zalokenh` không vào. Ai nối được socket là khai được login, nên chỉ API được nối.
- `bat` = bộ não bật (`WEBDEBIT_ZALO_BOT=1`), có model, và login nằm trong danh sách hỏi web.
- Danh sách hỏi web = login ở mục `users` (người hỏi qua Zalo) cộng mục mới `web`: `{"users": [...], "web": [{"login": "<login>", "role": "user"}]}`. `role` chỉ hạ quyền, như mục `users`. Dòng `{"login": "*"}` = mọi login API khai (đã qua danh sách của web); login có dòng riêng thì theo dòng riêng (`config.web_asker`). Bộ não vẫn tra API bằng login thật của người hỏi.
- `outcome` ngoài các kết quả của `Answer`: `busy` (3 câu chờ), `off` (không được hỏi), `reset` (đã xóa ngữ cảnh), `late_queued` (chờ quá 10 phút).
- Kênh web tra với `link_base` rỗng, nên `link` là đường trong web (`/so-khach-v7-live.html?…`). Bộ não tách dòng `Mở:` khỏi chữ; các dòng chân khác thành `notes`.
- Thư mục socket chưa có (chưa cài theo runbook) thì bộ não chạy như cũ, không mở kênh web.

## Trang Hỏi đáp (HOI-MAN-01)

Kiểu nhìn **ĐÃ CHỐT** 5/12/2026 ("Chốt chat sáng"); cách làm dưới đây là ĐỀ XUẤT của Claude.

- **Ai, vào từ đâu:** mọi login web được vào (`/hoi-dap.html` thuộc trang người dùng, QUYEN-01). Không có mục menu vì bảy mục đã chạm đáy khung 560px; vào bằng nút mở trang (ô vuông có mũi tên) trên đầu khung nổi, hoặc gõ địa chỉ.
- **Màn chào** (chưa có câu nào trong tab): câu "Hôm nay bạn muốn xem gì trong sổ?" 28px, ô gõ bo tròn (chữ 16px, hàng dưới: "Chỉ xem sổ", mẹo phím, nút gửi tròn đen), bốn câu gợi ý dạng viên thuốc (`HoiDapChu.goiY('hoi-dap')`), dòng chân "Bot chỉ đọc sổ…". Cả khối nằm giữa khung 1280×560, không thanh cuộn trang.
- **Cột chat** (có câu hỏi hoặc câu đang tra): thanh đầu 56px (tên "Hỏi đáp", nút Cuộc mới), vùng cuộn, ô gõ dưới đáy; mọi thứ canh giữa trong cột 760px. Câu hỏi: bong bóng xám bên phải, giờ hỏi dưới. Đang tra: ô biểu tượng kính lúp, "Đang tra sổ… N giây" có vệt sáng chạy, nút Thôi chờ. Câu trả lời: "Đã tra sổ · N giây" (từ lúc gửi tới lúc nhận, đo ở trình duyệt), chữ 16px tách đoạn và danh sách như khung nổi, số tiền in đậm chữ số cùng độ rộng, dòng nguồn xám 13px, hàng việc: "Mở trang" (viên thuốc), "Báo sai" (nút nhẹ, cờ), "Hỏi lại" khi lỗi.
- **Chữ hiện dần:** câu trả lời vừa về (không phải câu lỗi hay câu thôi chờ, không phải câu đã có khi mở trang) hiện dần trong khoảng 45 khung hình; dòng nguồn và nút hiện khi chữ đủ. Chữ đã về đủ từ trước, chỉ là cách hiện. `prefers-reduced-motion` thì hiện ngay.
- **Cùng cuộc hỏi với khung nổi:** `hoi-dap-chung.js` giữ phiên (khóa `hoi-dap-v1` trong `sessionStorage`, 30 dòng, câu đang tra, Báo sai, Thôi chờ, Cuộc mới) cho cả `hoi-dap.js` (khung nổi) và `hoi-dap-trang.js` (trang). Hỏi ở khung nổi rồi mở trang: câu đang tra vẫn được trả lời trên trang, không gửi lại.
- **Không được hỏi:** `bat` = false thì màn chào ghi "Ô hỏi đáp chưa bật cho tài khoản này.", không gợi ý, ô gõ khóa. Không đọc được trạng thái thì ghi "Chưa nối được máy hỏi đáp…" kèm nút Thử lại.
- **Điện thoại (≤760px):** menu thu về nút ☰ góc trái (màu chữ đậm vì trang nền trắng), câu chào 22px dưới nút, thanh đầu chừa 64px, ẩn mẹo phím.
- **Giai đoạn 2 (chưa làm), bot dựng màn:** câu trả lời kèm một màn ở ngăn phải (bảng, thẻ số, cột), cột chat thu còn 400px. Model chọn loại màn, danh sách `tN.<đường>` và cột trong kết quả công cụ; bộ não dựng màn từ kết quả công cụ (số không qua tay model), gửi kèm `web_answer`; API kiểm khuôn rồi trả trường `man`; trang vẽ bằng `textContent`. Ghim màn CÒN MỞ.

## Hành vi và bất biến

- Chỉ đọc: kênh web không thêm công cụ, không thêm đường ghi. Câu hỏi không bao giờ ghi tiền.
- Mọi số trong câu trả lời đi qua bộ kiểm số của ZALO-BOT-01 Phần 4.
- Danh tính do API đặt từ login đã giải; trình duyệt không gửi login.
- Trang hiện câu trả lời bằng `textContent`, không HTML. `hoi-dap-chu.js` chỉ tách chữ: dòng "1. …" thành danh sách đánh số (giữ số bot viết), dòng "- …" thành gạch đầu dòng, số tiền (chữ số nhóm nghìn bằng dấu chấm, theo sau là đ) và chữ bọc `**…**` in đậm (HOI-WEB-01 mục 8). `mo` chỉ nhận đường bắt đầu bằng `/`, không `//`, tới một trang `.html` của web; khác thì không có nút.
- Lịch sử khung chat nằm trong `sessionStorage` của tab (như bảng Việc cần làm), tối đa 30 dòng; không lưu lên máy chủ ngoài nhật ký 90 ngày của bộ não.
- Nhật ký bộ não ghi thêm `"kenh": "web"`; bộ đếm `web_*` hiện trong `status.json`.
- Không in nút và khung khi in trang (debit note).

## Tiêu chí nghiệm thu

- [ ] Unit Python: khuôn dòng web, danh sách hỏi web, bộ não trả `web_pong`/`web_answer` (model giả), tách dòng `Mở:`, giới hạn 3 câu, người ngoài danh sách nhận `off`; API: kiểm thân, mã theo login, chờ có hạn, socket không có thì `bat: false`.
- [ ] Unit Python (chỉ Linux): khứ hồi qua socket Unix thật của bộ não.
- [ ] Browser: không `bat` thì không có nút; mở/đóng bằng chuột và phím (Esc, focus trả về nút); câu mẫu; đang tra rồi trả lời có ghi chú và nút Mở trang; link lạ không thành nút; chữ có thẻ HTML hiện nguyên chữ; mất mạng có Thử lại; chuyển trang giữ lịch sử và câu đang tra; màn hẹp chiếm cả màn.
- [x] Báo sai (4/12/2026): unit Python cho dòng `web_flag`, bộ não ghi nhật ký và đếm, API chỉ đúng login đã nhận câu `answered`, bấm lại không gửi lần hai, bộ não lỗi thì bấm lại được; browser: lỗi hiện dòng đỏ và bấm lại, báo xong thành "Đã báo" giữ focus, câu "chưa chắc" không có nút, chuyển trang vẫn nhớ đã báo.
- [x] Khung làm đẹp (4/12/2026, HOI-WEB-01 mục 8): unit Node `test-hoi-dap-chu.js` (tách đoạn, danh sách, số tiền, gợi ý, giờ); browser: danh sách và số tiền in đậm, giờ hỏi, Phóng to nhớ khi chuyển trang, Thôi chờ bỏ câu về muộn rồi Hỏi lại, nút ↓ về câu mới nhất, gợi ý theo trang và chờ tên khách thật.
- [x] Trang Hỏi đáp (5/12/2026, HOI-MAN-01): browser `test-hoi-dap-trang-browser.js`: màn chào lọt 1280×560 với bốn gợi ý; gửi câu thành cột chat, đang tra có số giây, trả lời có Đã tra sổ, số tiền in đậm, nguồn, Mở trang, Báo sai; chữ hiện dần rồi đủ; chữ có thẻ HTML hiện nguyên chữ, link ngoài không thành nút; không được hỏi và lỗi trạng thái có Thử lại; Thôi chờ, Hỏi lại, Cuộc mới; hỏi ở khung nổi rồi mở trang vẫn nhận câu trả lời; 390px không tràn.
- [ ] `npm run check` xanh; ảnh Trước/Sau bằng dữ liệu giả cho thẻ việc.
- [ ] Trên `hao` (bật 4/12/2026; Claude đã thử một câu bằng trình duyệt headless): người dùng tự hỏi vài câu và xác nhận.

## Hoàn tác

Revert PR. Trên `hao`: xóa drop-in nhóm của API và dòng tmpfiles `/run/v7-zalo-web`; bộ não tự bỏ kênh web khi thư mục không còn.

## Bằng chứng

PR ThienThanhLogs/webdebit#802 và [nhật ký triển khai](../docs/deploys/2026-12-04-hoi-dap-web.md).
