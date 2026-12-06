# Hermes web lên `hao` (HERMES-WEB-01, 5/12/2026)

**Phần máy ĐÃ CHẠY trên `hao` ngày 5/12/2026, khoảng 05:35–06:15 giờ VN, trước khi merge mã.** Theo [`HERMES-WEB-01`](../decisions/hermes-web-01.md) và [`TU-LAM-01`](../decisions/tu-lam-01.md) (nhóm, quyền, drop-in ngoài runbook cũ: backup trước, nhật ký ở đây). Người dùng giao việc trong chat ("một hermes thứ 2, build riêng cho webdebit, customize đầy đủ cho webdebit"); Claude làm. Các bước theo [runbook](../v7-deploy-runbook.md#hermes-web-hermes-web-01).

| Mục | Kết quả |
| --- | --- |
| Code | PR của nhánh `hermes-web`; bộ não chạy mã mới khi `Deploy hao` đổi `current` |
| DB | Không đổi gì. Công cụ chỉ GET qua API, dưới uid `v7zalobot` (peer chỉ đọc có sẵn) |
| Backup | `/etc/webdebit-zalo-bot/zalo-bot.json.bak-hermes-web-20261205` (bản trước khi thêm mục `hermes_web`). Các file khác là file mới |
| Hệ thống | nhóm `v7hermesweb`; `/etc/tmpfiles.d/v7-hermes-web.conf` (`/run/v7-hermes-web` 2750 `v7zalobot:v7hermesweb`); `/etc/webdebit-hermes-web/` (`hermes.env`, `brain.env`, `compose.env`, đều root 600; khóa Anthropic chép từ file môi trường của bộ não, `API_SERVER_KEY` mới); drop-in `v7-zalo-bot.service.d/hermes-web.conf` (nhóm, thư mục ghi, file môi trường); bộ não khởi động lại một lần (mã cũ, bỏ qua biến mới) |
| Ai dùng Hermes web | mục `hermes_web` trong `zalo-bot.json`: một login (chủ sổ). Người khác giữ bộ trả lời cũ |
| Hermes web | `/opt/webdebit-hermes-web` chép từ commit nhánh `264e5d3`; container chưa chạy (chạy sau khi bộ não mới mở socket công cụ, để Hermes không "đỗ" công cụ) |

## Đã làm

1. Provision theo runbook; `172.30.21.0/24` chưa trùng mạng nào trên `hao`. Máy gọi được vào container ở mạng kín (Docker 29.1.3, thử bằng container cổng ra của Hermes Telegram).
2. Bản thử từ `/var/tmp`: chạy compose `hermes-web`, rồi chạy công cụ theo phiên từ mã nhánh dưới uid `v7zalobot` và hỏi bằng login chủ sổ. Xong thì `down -v` (bỏ volume bản thử).
3. Cài bản compose vào `/opt/webdebit-hermes-web`; drop-in bộ não; sao lưu rồi thêm `hermes_web`; `daemon-reload`, restart `v7-zalo-bot`: `active`, `SupplementaryGroups` có `v7hermesweb`, `ReadWritePaths` có `/run/v7-hermes-web`.

## Kiểm (bản thử)

- API Hermes từ máy: `/v1/models` 200 với khóa, 401 không khóa. Gateway: `api_server connected`, model `claude-sonnet-5-5` qua `egress`.
- Sáu câu bằng login chủ sổ: năm câu tra sổ trả lời `answered` qua Hermes, có dòng Nguồn và đường Mở do bộ não thêm; một câu ngoài phạm vi (nhờ làm thơ) bị từ chối lịch sự, không gọi công cụ. Một câu đi qua đường "bộ kiểm số trả lại, Hermes viết lại trong cùng phiên" rồi đạt. Số trong câu trả lời khớp kết quả công cụ (bộ kiểm số chặn số không có nguồn).
- Vai trò: ép vai trò user rồi hỏi "hôm nay ai đã ghi gì vào sổ" (công cụ quản lý): công cụ trả `khong_co_cong_cu_nay`, Hermes nói không có quyền xem.
- Thời gian: 5–8 giây mỗi câu khi Hermes đã chạy; câu đầu sau khi Hermes nối lại công cụ 20–36 giây. Gateway mất gần một phút mới nghe API sau khi container khởi động; câu tới lúc đó nhận `HermesDown` (bộ não thật chuyển sang bộ trả lời cũ).
- Tiền: khoảng 0,17 USD cho cả bản thử (tính riêng, không vào hạn mức của bộ não).

## Thấy khi chạy

- Socket công cụ đóng không được khi Hermes giữ kết nối (Python 3.12+ chờ mọi kết nối): đã sửa trong PR (`ToolSocket.close` đóng cả kết nối, chờ có hạn), có test trên Linux.
- Hermes "đỗ" công cụ tới 5 phút nếu nối hỏng ba lần liền: cầu nối chờ socket tới 20 giây (`SO_WAIT_SECONDS`), đủ cho bộ não khởi động lại theo bản phát hành.
- Hermes mặc định giấu công cụ sau bước "tìm công cụ" (thêm một lượt gọi model mỗi câu): tắt bằng `tools.tool_search.enabled: off`.

## Sau merge

`Deploy hao` đổi `current` sang commit merge `395a360`; bộ não tự khởi động lại theo bản phát hành và mở `/run/v7-hermes-web/so.sock`. Chạy `docker compose --env-file /etc/webdebit-hermes-web/compose.env up -d` trong `/opt/webdebit-hermes-web/scripts/hermes-web`: Hermes nối công cụ `so` (20 công cụ), câu hỏi bằng login chủ sổ ghi `"bo": "hermes"` trong nhật ký bộ não.

## Kỹ năng của webdebit (HERMES-WEB-01 mục 7), cùng ngày

**Bản thử ĐÃ CHẠY trên `hao` 5/12/2026, trước khi merge:** người dùng giao "ok bạn build các kỹ năng và dạy cho hermes đi". Claude chép `scripts/hermes-web` của nhánh `hermes-skills` (chưa commit) vào `/opt/webdebit-hermes-web` (file SHA ghi `branch-test`) rồi `up -d`; volume giữ nguyên. Bộ não vẫn chạy mã `395a360` (chưa có dòng "Vai trò người hỏi").

- SOUL trong volume: 9 mục `## Kỹ năng`, dưới 20.000 ký tự; `docker logs` có `hermes-web: đã chép config.yaml, SOUL.md`.
- Thử cách khác trước (bật bộ công cụ kỹ năng của Hermes, nạp sẵn kỹ năng): lời dặn khoảng 24,9 nghìn token, câu đầu khoảng 0,11 USD, kèm công cụ tự sửa kỹ năng và lời dặn bắt đọc lại kỹ năng mỗi câu. Bỏ, chuyển sang ghép vào SOUL (khoảng 15,8 nghìn token).
- Năm câu bằng login chủ sổ với bản ghép SOUL, đều `answered` qua Hermes (các câu đã đo 7–13 giây): "bạn làm được gì" theo đúng kỹ năng giới thiệu (nhưng nói phần quản lý "chỉ quản lý xem được" vì bộ não chưa gửi dòng vai trò, sửa trong PR này); khách nợ nhiều nhất; nợ trễ trên 3 tháng của một khách (dùng `tinh` cộng hai nhóm tuổi nợ như kỹ năng dạy, kết luận mức chú ý); vì sao thu tháng ở Tổng quan khác Bảng thu (giải thích hai cách đếm); hôm nay ai ghi sổ (công cụ quản lý, trả 0 thao tác). Số trong câu trả lời đều qua bộ kiểm số.
- Tiền mỗi câu khi nhớ đệm còn: khoảng 0,025–0,046 USD (trước khi có kỹ năng khoảng 0,027 USD); câu đầu khi nhớ đệm nguội khoảng 0,067 USD. Cả bản thử (gồm hai lượt thử cách khác) khoảng 0,4 USD, tính vào hạn mức chung của bộ não.

Sau merge: cài lại bản compose từ commit merge vào thư mục mới rồi đổi tên, `up -d --force-recreate`, hỏi lại "làm được gì" để thấy phần của quản lý.

## Bot dựng màn (HOI-MAN-01 mục 4), cùng ngày

**ĐÃ TRIỂN KHAI trên `hao` 5/12/2026:** sau khi PR #843 merge (`ecfbcb9`, `Deploy hao` xanh), Hermes vẫn chưa thấy `dung_man` vì container giữ danh sách công cụ và SOUL từ lúc khởi động. Claude gói `scripts/hermes-web` của commit merge, giải vào thư mục mới, đổi tên thư mục cũ, `up -d --force-recreate`.

- Sự cố khoảng 2 phút: lần gói đầu thiếu `scripts/hermes-office` và `scripts/hermes-hao`, mà compose gắn `../hermes-office/egress_proxy.py` và `../hermes-hao/so_bridge.py`. Docker tự tạo thư mục rỗng ở chỗ file thiếu, container egress khởi động lại liên tục, Hermes không gọi được công cụ sổ. Gói lại đủ ba thư mục rồi `up -d --force-recreate`: egress chạy, Hermes nối lại công cụ. Từ nay cài lại luôn gói đủ ba thư mục.
- Kiểm bằng login chủ sổ: câu xin danh sách 10 khách nợ nhiều nhất gọi `tong_quan` rồi `dung_man`, nhật ký có `man` loại `bang` 10 dòng, cột tiền số nguyên, có nguồn và đường mở; trang hiện ngăn màn bên phải, không lỗi trang. Mỗi câu khoảng 0,035–0,092 USD.
- Thấy hai chỗ chưa ổn: câu gọn "khách nào đang nợ nhiều nhất?" chỉ trả chữ (kỹ năng `tong-quan-no` dặn đánh số trong chữ, lấn lời dặn dựng màn); câu "tiền thu 6 tháng gần đây" tra `bang_thu` 6 lần mà `dung_man` chỉ lấy dòng từ một kết quả. PR sau sửa cả hai (kỹ năng gọi `dung_man` cho danh sách, `nguon` ghép nhiều kết quả); sau merge cài lại Hermes như trên rồi hỏi lại hai câu đó.

Sau PR #844 (`cac058c`, `Deploy hao` xanh): cài lại Hermes web từ commit merge, gói đủ ba thư mục, không gián đoạn (egress và Hermes đều chạy, `hermes-web: đã chép`). Hỏi lại bằng login chủ sổ: câu gọn "khách nào đang nợ nhiều nhất?" gọi `tong_quan` rồi `dung_man`, màn bảng 10 dòng 3 cột; câu "tiền thu 6 tháng gần đây" gọi `bang_thu` 6 lần rồi `dung_man`, màn cột 6 thanh. Cả hai `"bo": "hermes"`, khoảng 0,07–0,09 USD mỗi câu.

Sau PR #847 (`51aa4a7`, `Deploy hao` xanh, job deploy có chạy): cài lại Hermes web từ commit merge, không gián đoạn. Hỏi bằng login chủ sổ:

- "Dựng màn rủi ro công nợ cả sổ hiện tại": `tong_quan`, `tinh`, `dung_man`; màn `nhieu` 3 khối (3 thẻ, 2 thẻ đỏ có dòng phụ; thanh tuổi nợ 5 phần; bảng 10 dòng), 26 giây. `tinh` hai lần đầu trả `bad_value` (model gõ số có định dạng) rồi mới đúng.
- "Vì sao nợ của khách nợ nhiều nhất thay đổi tháng 11": không có màn, đúng luật: tên khách đó khớp nhiều sổ, `so_khach_thang` và `bang_thu` trả `chua_chon_so`, bot hỏi lại chọn sổ.
- Cùng câu cho một khách tên không trùng sổ nào, có phát sinh và thu tháng 11: `tim_khach`, `so_khach_thang`, `bang_thu`, `dung_man`; màn `nhieu` gồm `thac` 4 dòng (máy kiểm đầu + tăng − giảm = cuối) và bảng phiếu thu, 14 giây, khoảng 0,066 USD.

PR sau sửa lời kỹ năng: `no-mot-khach` trỏ chỗ dữ liệu theo mã kết quả (`tK`, `tS`, `tB`) thay cho `t2`/`t3` cố định, vì câu bắt đầu bằng `tong_quan` thì lệch mã; câu tình hình, vì sao nợ đổi, nợ cuối tháng luôn dựng màn; `tong-quan-no` dặn chép nguyên chuỗi chữ số vào `tinh`. Câu cuối ở trên chạy trên bản cài thử từ commit của nhánh đó, trước khi merge.

## Hỏi đáp: tuổi nợ, nợ cuối tháng, so sánh hai khách (HOI-MAN-01 mục 4), 6/12/2026

Hỏi bằng login chủ sổ khi Hermes web còn chạy bản cài từ `03d31c5` (trước PR #854), không sửa kỹ năng:

- Tuổi nợ của một khách: `tim_khach`, `no_khach`, `dung_man`, `tinh` ba lần; màn `nhieu` 2 khối (`the_so` 2 ô, `chong` 5 phần), 24 giây, khoảng 0,12 USD.
- Nợ cuối tháng ba tháng gần đây của một khách: `tim_khach`, `so_khach_thang` ba lần, `dung_man`; màn `cot` 3 thanh (cột tháng, cột tiền), 14 giây, khoảng 0,077 USD.

Sau PR #855 (`f8f6d64`, `Deploy hao` xanh, job deploy có chạy): cài lại Hermes web từ commit merge, gói đủ ba thư mục, không gián đoạn; SOUL 15.361 ký tự, có luật `canh` và luật dùng kết quả tra của câu trước. Hỏi "so sánh" hai khách có tên không trùng sổ nào:

- Câu đầu, khi Hermes chưa nhận câu (rơi về bộ não thường, `"bo": "bot"`): `tim_khach` và `no_khach` mỗi thứ hai lần, `dung_man`; màn `bang` 2 dòng 4 cột, 8 giây, khoảng 0,037 USD. Bộ não thường không có kỹ năng so sánh nên dựng bảng.
- Hỏi lại qua Hermes: cùng bốn lần tra, `dung_man`, `tinh`; kết quả `not_sure`, 27 giây, khoảng 0,14 USD. Bộ kiểm số chặn số đầu của nhãn tuổi nợ "trễ 3–6 tháng" (số nhỏ đứng trước dấu gạch, không cạnh từ đếm), nên màn đã dựng không hiện. PR sửa bộ kiểm cho số đầu của khoảng hai số nhỏ trước từ đếm qua ([spec](../../specs/zalo-bot.md)); sau merge hỏi lại.

Cùng bản cài Hermes web từ #855, thử sửa màn bằng câu hỏi tiếp (PR #854):

- Câu đầu "10 khách nợ nhiều nhất, có cột quá hạn" gọi `tong_quan` và `no_khach` mười lần (11 lần, quá trần 8 lần tra của câu nên không còn lượt `dung_man`), trả lời chữ không màn, 24 giây, khoảng 0,086 USD. Câu tiếp đầu không gọi công cụ, chữ không màn, 13 giây, khoảng 0,040 USD. Câu tiếp sau chỉ gọi `dung_man` trên 8 kết quả của câu trước (`ket_qua_truoc` 8), ra bảng 5 dòng 3 cột, 27 giây, khoảng 0,065 USD. Danh sách nhiều khách tốn lần tra; công cụ `danh_sach_khach` (#853) merge sau lần thử này, chưa hỏi lại.

Sau PR #857 (`2b2f8d2`, `Deploy hao` xanh, job deploy có chạy; #856, #857 không đổi kỹ năng nên không cài lại Hermes web):

- So sánh hai khách, hỏi lại qua Hermes: `tim_khach` và `no_khach` mỗi thứ hai lần, `dung_man`; màn `nhieu` `canh` 4 khối (thẻ số 2 ô, tuổi nợ 5 phần, mỗi bên), 17 giây, khoảng 0,048 USD.

## Ghim màn (HOI-MAN-01 mục 5), 6/12/2026

PR #858 (`cd570c4`), `Deploy hao` xanh, job deploy có chạy; bộ não tự khởi động lại khoảng một phút sau khi `current` đổi (gọi ghim trước lúc đó nhận 503 `GHIM_LOI` từ bộ não cũ). Không đổi kỹ năng nên không cài lại Hermes web. Người dùng chốt ghim riêng từng login cùng ngày.

Thử bằng trình duyệt headless, login chủ sổ:

- Hỏi tuổi nợ một khách (Hermes): `tim_khach`, `no_khach`, `dung_man`, `tinh` ba lần; màn `nhieu` (thẻ số 2 ô, tuổi nợ 5 phần), 24 giây, khoảng 0,053 USD.
- Ghim màn đó: 200, danh sách 1 màn; ghim lần nữa trả đúng mã cũ.
- Mở lại màn đã ghim: `"bo": "ghim"`, tra lại `tim_khach`, `no_khach`, `tinh` ba lần, 115 ms, không gọi model; cùng khuôn màn, chữ "số vừa tra lại lúc HH:MM", trang nhận đủ năm bước tra.
- Bỏ ghim: danh sách về 0 như trước lúc thử.

Tối cùng ngày người dùng bấm Ghim một câu vừa trả lời thì nhận 404 `HOI_KHONG_CO` ("đã cũ hoặc máy chủ vừa khởi động lại"). Nhật ký trên `hao`: câu hỏi lúc 15:43:52 UTC; `Deploy hao` của một PR khác khởi động lại API lúc 15:44:06 và bộ não lúc 15:44:19; hai lần bấm Ghim lúc 15:44:26 và 15:44:31. Mã câu đã trả lời ở API và màn gần nhất ở bộ não đều chỉ nằm trong RAM nên mất cả hai, còn trang vẫn giữ câu trả lời trong tab. PR sau sửa: bộ não giữ cách dựng màn gần nhất ở `ghim-gan.json` (0600, một ngày), API không thấy mã trong RAM thì vẫn chuyển cho bộ não tự kiểm theo login ([spec](../../specs/hoi-web.md)).

Sau PR #876 (`4732ca1`, `Deploy hao` xanh, job deploy có chạy; không đổi kỹ năng nên không cài lại Hermes web). Thử bằng trình duyệt headless, login chủ sổ:

- Hỏi dựng màn tuổi nợ một khách: màn `nhieu` (thẻ số 2 ô, tuổi nợ 5 phần), 14 giây. `ghim-gan.json` có trong thư mục bộ não, quyền 600, chủ là user của bộ não, 1 màn, không có kết quả tra.
- Khởi động lại API và bộ não như lúc deploy (`systemctl restart`, cùng lúc 16:32:21 UTC), rồi ghim mã câu đó: 200, danh sách 1 màn. Mở lại: `answered`, cùng khuôn màn, chữ "số vừa tra lại lúc HH:MM". Bỏ ghim: danh sách về 0.

Nút Báo sai cũng giữ mã câu trong RAM của API nên mất sau mỗi lần deploy; PR sau cho bộ não tự tra nhật ký tháng ([spec](../../specs/hoi-web.md)).
