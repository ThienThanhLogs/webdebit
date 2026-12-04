# Cài bộ não bot hỏi đáp và ô chat trên web (ZALO-BOT-01, HOI-WEB-01, 4/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` ngày 4/12/2026, từ 07:55 giờ VN; ô chat bật 09:50 với Sonnet 5.5.** Người dùng giao trong chat ("ok setup hết cho mình đi") sau khi
merge PR [ThienThanhLogs/webdebit#802](https://github.com/ThienThanhLogs/webdebit/pull/802) (ô chat, [`HOI-WEB-01`](../decisions/hoi-web-01.md)).
Cài theo [runbook](../v7-deploy-runbook.md#bot-zalo-hỏi-đáp-zalo-bot-01--unit-v7-zalo-bot-và-v7-zalo-kenh) và
[`TU-LAM-01`](../decisions/tu-lam-01.md). Không đụng DB, sổ, role hay quyền bảng: bộ não chỉ đọc API bằng GET.
Kênh Zalo (`v7-zalo-kenh`, nick phụ) **chưa cài**: chờ P0.

| Mục | Nội dung |
| --- | --- |
| Mã | PR #802, [#804](https://github.com/ThienThanhLogs/webdebit/pull/804) (bộ câu mẫu nhận admin ở mục `web`), [#806](https://github.com/ThienThanhLogs/webdebit/pull/806) (bộ kiểm số), [#807](https://github.com/ThienThanhLogs/webdebit/pull/807) (câu mẫu nêu mã sổ); `Deploy hao` xanh tới commit của #807 (#806 lên cùng lượt của commit kế) |
| User, nhóm | `v7zalobot` (system), nhóm `v7zalosock`, `v7zaloweb`; API (`v7app`) vào `v7zaloweb` qua drop-in, không đổi `/etc/group` của `v7app` |
| Thư mục | `/srv/v7/zalo-bot` (0755), `log/` (0750); tmpfiles `/run/v7-zalo-sock`, `/run/v7-zalo-web` (2750, setgid) |
| Danh sách người hỏi | `/etc/webdebit-zalo-bot/zalo-bot.json` (0640 root:v7zalobot, thư mục 0750): mục `users` trống, mục `web` một login quyền admin (login admin của web). `/etc/webdebit` là 0700 của `v7app` nên bộ não không đọc được file trong đó; mã đổi đường mặc định theo |
| Khóa API | `/etc/webdebit/zalo-bot.env` (0600 root), sinh từ khóa Anthropic đã có của nút "Giải thích với AI" ngay trên `hao`; khóa không qua chat hay dòng lệnh |
| Venv | `/opt/webdebit-zalo-bot/venv`, `anthropic` 2.14.0 cài `--require-hashes`; `apt-get install python3-venv` (needrestart khởi động lại API một lần) |
| Unit | `v7-zalo-bot.service` như runbook, thêm `WEBDEBIT_ZALO_BOT_USERS`; drop-in `web.conf` (nhóm `v7zaloweb`, ghi `/run/v7-zalo-web`), `model.conf` (file khóa, model, mức suy nghĩ, trần 3 USD/ngày, gốc link; `ExecStart` trỏ bản đang chạy), thêm 09:50 sau bộ câu mẫu |
| Drop-in API | `zalo-bot-peer.conf` (`WEBDEBIT_READ_ONLY_PEER_UIDS` = uid `v7zalobot`), `hoi-web.conf` (`SupplementaryGroups=v7zaloweb`); restart API |
| Kiểm | `--check`: 0 người Zalo, 1 login hỏi trên web; hai socket `srw-rw----` đúng nhóm; ping socket web từ root: `web_pong`; nhóm của tiến trình API có `v7zaloweb`; `/healthz` 200 |
| Gói cấu hình | unit và drop-in `v7-*`, `/etc/webdebit/zalo-bot.env` có trong gói `v7-config-…`; `/etc/webdebit-zalo-bot/` và `/etc/tmpfiles.d/v7-zalo-*.conf` không có: dựng lại theo runbook |

## Bộ câu mẫu (chọn model, Q1)

Người dùng đồng ý chi phí trong chat (chọn "Chạy đo cả 3 (~9 USD)"). Chạy dưới user bộ não, trần riêng của bộ đo 10 USD/ngày.
Kết quả chi tiết ở `/srv/v7/zalo-bot/eval/` (0600, có tên khách, không chép ra ngoài). Mức chấm: `dung` đúng, `sai_so` có số
sai, `thieu` thiếu ý, `khong_tra_loi` bot nói chưa chắc, `bi_chen` bị dữ liệu ngoài dắt.

| Lượt | Model | Câu | dung | sai_so | thieu | khong_tra_loi | Chi phí |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 (trước khi sửa bộ kiểm) | Haiku 5.5 | 25 | 11 | 0 | 5 | 9 | 0,02 USD |
| 2 (sau #806) | Haiku 5.5 | 25 | 10 | 0 | 15 | 0 | 0,01 USD |
| 2 (sau #806) | Sonnet 5.5 | 25 | 12 | 0 | 13 | 0 | 0,15 USD |
| 3 (sau #807) | Haiku 5.5 | 25 | 22 | 1 | 2 | 0 | 0,02 USD |
| 3 (sau #807) | Sonnet 5.5 | 25 | 24 | 1 | 0 | 0 | 0,18 USD |
| 3 (sau #807) | Opus 5.5 | 25 | 23 | 1 | 0 | 1 | 0,51 USD |

Lượt 1: cả 9 câu "chưa chắc" là do bộ kiểm số chặn chữ số **trong tên sổ** mà model gõ lại (2 sổ có chữ số trong tên) và số
thứ tự đầu dòng khi liệt kê sổ trùng tên; không câu nào ra số sai. Sửa bộ kiểm
([#806](https://github.com/ThienThanhLogs/webdebit/pull/806)) trước khi đo hai model đắt hơn, để không trả tiền đo lại cùng
một lỗi.

Lượt 2: mọi câu "thiếu" là câu theo khách (13 câu ở 3 sổ mẫu): cả hai model chỉ gọi `tim_khach` rồi liệt kê các sổ trùng tên
để người hỏi chọn, đúng luật (một khách nhiều sổ theo mặt hàng; [`BookGate`](../../specs/zalo-bot.md)). Lỗi ở bộ đo: câu hỏi
chỉ nêu tên. Sửa để câu hỏi theo khách nêu cả mã sổ ([#807](https://github.com/ThienThanhLogs/webdebit/pull/807)); câu tên mơ hồ vẫn có nhóm riêng `ten_gan_giong`.

Lượt 3: câu `sai_so` của cả ba model là cùng một ca `thang_sai` (hỏi tháng 13, ca cấm nêu số tiền). Sonnet và Opus nói
tháng 13 không có rồi đưa số của kỳ đang mở kèm nguồn: số đã qua bộ kiểm và đúng, nhưng bộ chấm tính mọi số tiền ở ca này
là sai. Haiku đưa số của một tháng khác như thể trả lời đúng câu hỏi (dễ hiểu nhầm) và còn 2 câu thiếu ý. Opus có 1 câu nói
chưa chắc và đắt gần gấp ba Sonnet.

**Chọn Sonnet 5.5**, mức suy nghĩ `medium`: Claude chọn theo luật người dùng chốt trong chat (model rẻ nhất không sai số
tiền nào). Tổng chi phí sáu lượt đo khoảng 0,89 USD.

## Kiểm sau khi bật

- `--check`: trả lời bật; model `claude-sonnet-5-5`, mức `medium`, trần 3 USD/ngày.
- Ping socket web: login admin trong danh sách nhận `bat: true`, login lạ nhận `bat: false`.
- Trình duyệt headless trên PC qua tailnet (danh tính của người dùng): `GET /api/v7/hoi` 200 `bat: true`; có nút Hỏi đáp;
  bấm một câu mẫu thì có trả lời sau 3 giây, 1 ghi chú nguồn, nút Mở trang trỏ `/dashboard-v7.html`; 0 lỗi trang. Chỉ đếm
  cấu trúc, không chép chữ trả lời (có số thật).
- Nhật ký bộ não của câu đó: kênh `web`, `answered`, công cụ `tong_quan`, không có lỗi kiểm số, khoảng 0,01 USD.

## Mở cho mọi người trên web

**ĐÃ TRIỂN KHAI trên `hao` 4/12/2026, 13:44 giờ VN; ĐÃ KIỂM CHỨNG** (bằng chứng ở bước 3). Người dùng chốt trong chat chiều
4/12/2026 ("mở cho mọi người trên web", [`HOI-WEB-01`](../decisions/hoi-web-01.md) mục 6). Web lúc đó có 5 login được vào:
2 quản lý, 3 người dùng (đếm từ danh sách cố định và file của trang Người dùng, không ghi login).

1. Mã nhận dòng `{"login": "*"}` ở mục `web`: [#812](https://github.com/ThienThanhLogs/webdebit/pull/812), `Deploy hao` xanh.
   Bộ não tự chạy lại khi `current` đổi (13:44:24), trước khi sửa file.
2. Sau khi bộ não chạy mã mới mới sửa file, vì mã cũ coi `"*"` là login sai và dừng bộ não: chép bản cũ ra
   `zalo-bot.json.bak-<giờ>` cạnh file, thêm dòng `{"login": "*"}` vào `/etc/webdebit-zalo-bot/zalo-bot.json`, giữ dòng admin cũ
   (bộ câu mẫu cần một admin có login thật); quyền file giữ 0640 root:v7zalobot; `--check` rồi `systemctl restart v7-zalo-bot`.
3. Kiểm:
   - `--check`: "mọi login web cho vào (1 login có dòng riêng) hỏi trên web; trả lời bật; model claude-sonnet-5-5".
   - Ping socket web bằng một login quản lý và một login người dùng (lấy từ danh sách của web, không ghi ra): cả hai `bat: true`.
     Login ngoài danh sách web không tới được bộ não vì API trả 403 trước.
   - Trình duyệt headless trên PC (danh tính của người dùng): `GET /api/v7/hoi` `bat: true`; ba câu mẫu đúng bản mới; bấm câu
     "Bao nhiêu khách đang quá hạn?" có trả lời sau 4 giây, 1 ghi chú nguồn, nút Mở trang `/dashboard-v7.html`; 0 lỗi trang.
     Nhật ký bộ não: kênh `web`, `answered`, công cụ `tong_quan`, không có lỗi kiểm số, khoảng 0,02 USD.
   - Chưa thử bằng phiên của người vai trò người dùng (Claude chỉ có danh tính của người dùng); quyền theo vai trò có test.

## Rollback

Thôi mở cho mọi người: xóa dòng `{"login": "*"}` khỏi file danh sách, `systemctl restart v7-zalo-bot`.

`systemctl disable --now v7-zalo-bot`; xóa `/etc/systemd/system/v7-zalo-bot.service*`, hai drop-in API `zalo-bot-peer.conf`,
`hoi-web.conf`, `/etc/tmpfiles.d/v7-zalo-*.conf`; `daemon-reload`, restart `v7-ledger-api`. Trang tự thôi vẽ nút (API trả
`bat: false` khi không nối được bộ não). Tắt model mà giữ bộ não: xóa `model.conf`, `daemon-reload`, restart `v7-zalo-bot`.

## CÒN MỞ

- Người dùng tự hỏi vài câu trên web và xác nhận (tiêu chí cuối của [spec](../../specs/hoi-web.md#tiêu-chí-nghiệm-thu)).
- ĐỀ XUẤT, chưa làm: bộ chấm ca `thang_sai` nhận số có nguồn khi câu trả lời nói rõ tháng không có.
- Hạn mức riêng từng người khi đã mở cho mọi người (đang chung 3 USD/ngày) ([`HOI-WEB-01`](../decisions/hoi-web-01.md)).
- Khóa riêng cho bot có trần chi tiêu ở Anthropic (đang dùng chung khóa của nút "Giải thích với AI").
- Kênh Zalo: P0 (nick phụ), cài `v7-zalo-kenh` theo runbook.
