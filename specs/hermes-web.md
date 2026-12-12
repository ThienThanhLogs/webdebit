# Hermes web: bộ trả lời thứ hai của ô chat (HERMES-WEB-01)

Trạng thái: **ĐÃ CHỐT hướng** 5/12/2026 ([`HERMES-WEB-01`](../docs/decisions/hermes-web-01.md)): người dùng muốn "một hermes thứ 2, build riêng cho webdebit". Cách làm dưới đây là ĐỀ XUẤT của Claude. Ô chat, API và socket kênh web là của [`hoi-web.md`](hoi-web.md); công cụ, bộ kiểm số và hạn mức là của [`zalo-bot.md`](zalo-bot.md). Spec này chỉ thêm một bộ trả lời.

## Người dùng và luồng

- **Ai:** login có trong mục `hermes_web` của cấu hình bộ não trên `hao`. Đầu tiên chỉ chủ sổ; người khác vẫn được bộ trả lời cũ trả lời, không thấy gì khác.
- **Luồng:** y như [`hoi-web.md`](hoi-web.md#người-dùng-và-luồng): nút Hỏi đáp, gõ câu, Đang tra…, câu trả lời có dòng Sổ, Nguồn, nút Mở trang, Báo sai. Trang và API không đổi một dòng nào; chỉ chữ trả lời do Hermes viết thay bộ trả lời cũ.
- **Bị chặn:** như ô chat hiện có. Hermes web tắt hay không nối được: câu đó do bộ trả lời cũ trả lời, người hỏi không phải hỏi lại.

## Đầu ra

Người trong `hermes_web` hỏi trên web thì câu trả lời do Hermes web (container riêng trên `hao`, model Sonnet 5.5 qua khóa Anthropic của `hao`) soạn, mà số liệu vẫn qua đúng các cổng của bot: công cụ chỉ đọc theo login người hỏi, bộ kiểm số, hạn mức chung.

## Thành phần

```text
trình duyệt → API web (v7_hoi) → socket kênh web → bộ não (v7-zalo-bot)
                                                    │  login trong hermes_web?
                                                    ├─ không: model.Answerer (như cũ)
                                                    └─ có: hermes.HermesAnswerer
                                                          │ POST /v1/chat/completions (khóa API_SERVER_KEY)
                                                          ▼
                                     container hermes-web (mạng kín, IP cố định)
                                                          │ MCP stdio → so_bridge.py → /run/v7-hermes-web/so.sock
                                                          ▼
                                     bộ não: hermes_tools.Sessions (công cụ theo mã phiên, login người hỏi)
                                                          │ GET qua WebApi (uid chỉ đọc)
                                                          ▼
                                                       API web
```

| Thành phần | Ở đâu | Việc |
| --- | --- | --- |
| `tools/zalo_bot/hermes_tools.py` | bộ não | Mã phiên mỗi câu; bảng công cụ MCP (công cụ của bot, `tinh`, `dung_man`, `phieu_thu_nhap` và `mo_dung_cho` của trang Hỏi đáp, thêm tham số bắt buộc `phien`); socket MCP cho container. |
| `tools/zalo_bot/hermes.py` | bộ não | `HermesAnswerer.answer(...)` cùng khuôn `model.Answerer.answer`: mở phiên, gọi Hermes, tính tiền vào hạn mức, kiểm số, trả `Answer`. |
| `web.py`, `brain.py`, `config.py` | bộ não | Chọn bộ trả lời theo login; dựng Hermes khi đủ cấu hình; đọc `hermes_web`. |
| `scripts/hermes-web/` | `hao` | Compose container khóa, cấu hình Hermes, `SOUL.md`, kỹ năng `skills/<tên>/SKILL.md`, `boot.py` chép cấu hình và ghép kỹ năng vào SOUL trong volume rồi chạy gateway. |

## Giao tiếp

### Bộ não → Hermes web

`POST <url>/v1/chat/completions`, `Authorization: Bearer <API_SERVER_KEY>`, thân:

```json
{"model": "hermes-agent", "stream": true,
 "messages": [{"role": "system", "content": "<lời dặn của bot (model.SYSTEM) + phần Hermes>"},
              {"role": "user", "content": "Mã phiên: <16 hex>\n\nHôm nay: …\n\n<ngữ cảnh 10 lượt>\n\nCâu hỏi mới: …"}]}
```

- Lời dặn giữ nguyên chữ của bot (`model.SYSTEM`), cộng vài dòng cho Hermes: gọi công cụ sổ với `phien`, không có công cụ khác. Lời dặn không đổi giữa các câu để Hermes nhớ đệm được; mã phiên nằm ở lượt người dùng.
- Trả lời theo luồng SSE (từ 6/12/2026, để hiện phần nghĩ trong lúc chờ, [`hoi-web.md`](hoi-web.md#phần-nghĩ-hoi-man-01-mục-6)): header `X-Hermes-Session-Id` cho biết phiên của Hermes; các mẩu `delta.content` nối lại là bản nháp, nhưng chỉ phần sau sự kiện `hermes.tool.progress` cuối cùng (chữ Hermes viết trước khi gọi công cụ không vào câu trả lời, như `message.content` khi không theo luồng); `delta.reasoning_content` là bản tóm tắt phần nghĩ (có khi `agent.reasoning_effort` đặt trong `config.yaml`, đang là `high` như mức mặc định của Sonnet 5.5), gom thành đoạn gửi trang; chunk cuối có `usage` và `finish_reason`; khác `stop` mà không có chữ nháp thì coi như Hermes trả 502 khi không theo luồng (lượt đầu: bộ trả lời cũ trả lời thay), luồng đứt trước chunk cuối thì câu lỗi. Dòng giữ kết nối (`: keepalive`, 10 giây) bỏ qua; quá 90 giây tính từ đầu câu thì "tra lâu quá". Trả về JSON thường (không theo luồng) vẫn đọc được. Hermes web không bật plugin nào, nên không có hook `transform_llm_output` sửa câu cuối; bật plugin như vậy thì luồng ghi thêm bản sửa sau chữ đã gửi (Hermes v0.23.6, `_post_stream_transform`), phải xem lại cách lấy bản nháp.
- Tiền: sau mỗi lượt, `GET <url>/api/sessions/<id>` lấy `input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_write_tokens` (cộng dồn của phiên); bộ não cộng phần tăng vào `Budget` của bot theo giá Anthropic, ghi nhớ đệm theo giá 1 giờ (cao hơn) cho chắc. Không đọc được thì tính cả `prompt_tokens` theo giá đầu vào.
- Bản nháp qua `model.check_draft` (chỗ trống, kiểm số, nhiều sổ). Sai thì gửi thêm một lượt có bản nháp và lỗi, như bot; vẫn sai thì "chưa chắc".
- Nối không được (từ chối kết nối, không tới được) thì gọi bộ trả lời cũ cho câu đó, đếm `web_hermes_down`. Quá giờ (90 giây như bot) thì "tra lâu quá".
- Từ 11/12/2026 ([`ZALO-BOT-01`](../docs/decisions/zalo-bot-01.md#thử-tải-hermes--đã-chốt-11122026)): đã có 3 câu Hermes đang chạy (`hermes.BUSY_MAX`, chung cho web, Zalo và câu chấm) thì bộ trả lời cũ trả lời câu mới ngay, vấn đề `hermes_ban` trong nhật ký; không có bộ cũ thì vẫn hỏi Hermes. Từ 12/12/2026: câu Hermes quá giờ hay lỗi thì 180 giây sau đó bộ cũ trả lời mọi câu (`hermes.REST_SECONDS`, vấn đề `hermes_nghi`); mỗi lần đọc luồng chỉ chờ phần còn lại tới hạn 90 giây (`hermes._lines`), dòng giữ kết nối không kéo dài câu.

### Hermes web → bộ não (công cụ)

MCP qua `so_bridge.py` (dùng lại của HERMES-HAO-01) tới `/run/v7-hermes-web/so.sock`. Bộ não nghe socket này (thư mục `2750 v7zalobot:v7hermesweb`, socket 0660), container vào nhóm `v7hermesweb`.

- `tools/list`: mọi công cụ của bot (`tools.TOOLS`), `tinh` và `dung_man` (màn ở ngăn phải trang Hỏi đáp, [`hoi-web.md`](hoi-web.md#màn-bot-dựng-hoi-man-01-mục-4); phiên giữ màn cuối, gửi kèm câu `answered`) và `phieu_thu_nhap` (phiếu thu nháp, [`hoi-web.md`](hoi-web.md#phiếu-thu-nháp-hoi-lam-01-mục-1); phiên giữ câu hỏi để kiểm số người hỏi đã gõ và các phiếu, gửi kèm câu `answered`) và `mo_dung_cho` (nút mở đúng chỗ, [`hoi-web.md`](hoi-web.md#nút-mở-đúng-chỗ-hoi-lam-01-mục-4); phiên giữ bộ nút cuối, gửi kèm câu `answered`) và `man_co_san` (màn hay gặp, dưới đây), mỗi công cụ thêm `phien` (chuỗi, bắt buộc).
- `tools/call`: bỏ `phien` khỏi tham số, tìm phiên. Không có hay hết hạn: lỗi `phien_sai`. Có: chạy như `model.Answerer` (`model.run_tool`: tối đa 8 lần, `tinh` chỉ với số đã có, `BookGate` khi nhiều sổ khớp tên, công cụ quản lý chỉ cho vai trò admin), kết quả có `ma: tN`, lưu vào phiên để bộ kiểm số dùng. Lỗi của công cụ (`phien_sai`, `qua_so_lan_tra`, `chua_chon_so`, tham số sai, API báo lỗi) trả về như kết quả thường `{"loi", "goi_y"}`, không cờ `isError`: Hermes ngắt cả máy chủ `so` 60 giây cho mọi người khi 3 lỗi MCP liền nhau (sửa 7/12/2026 sau khi một câu chạm trần 8 lần tra làm ba câu sau không tra được).
- Phiên mở khi câu bắt đầu, đóng khi câu xong (cả khi lỗi); quá 120 giây tự hết.
- `man_co_san` (12/12/2026, `tools/zalo_bot/man_co_san.py`): công thức dựng màn hay gặp nằm trong code thay vì trong kỹ năng. Hermes chỉ chọn `mau` (tình hình một khách, vì sao nợ tháng đổi, so hai khách, nợ từng tháng của khách, nợ cuối các tháng của khách, rủi ro, tuổi nợ, khách nợ nhiều nhất, nợ theo mặt hàng, nợ cuối tháng cả công ty, thu nhiều tháng, thu từng ngày, hứa lỡ hẹn, danh sách khách) và tham số (`khach_id`, `khach_id_2`, `thang`, `cac_thang`, `chi_tiet`, bộ lọc danh sách). Bộ não tự gọi các công cụ đọc của mẫu qua `model.run_tool` (`BookGate`, chặn theo vai trò, trường ra ngoài qua `KEEP`; một lần gọi `man_co_san` tính một lần vào trần 8 lần, mỗi mẫu tra tối đa 6 lần); mỗi kết quả vẫn là một `tN` riêng ghi công cụ và tham số thật, nên bộ kiểm số, dòng Sổ/Nguồn, ghim màn và màn câu trước chạy như khi Hermes tự gọi; kết quả cùng công cụ, cùng tham số đã có trong phiên (tra trước sổ N) thì dùng lại. Rồi dựng màn bằng `man.build` (thử dạng đủ trước, thiếu dữ liệu thì dạng gọn hơn), giữ như `dung_man`, và trả `goi_y` có câu mẫu với chỗ trống `{tN.…}` đúng mã. Kênh chỉ chữ (Zalo): tra đủ, không dựng màn. Công cụ con lỗi: trả lỗi đó kèm các kết quả đã có, như lỗi thường. Trang Hỏi đáp ghi bước này là "Tra và dựng màn".

## Container `hermes-web`

- Ảnh Hermes cùng digest với Hermes Telegram; uid 10000, bỏ mọi capability, `no-new-privileges`, không gắn ổ đĩa ngoài `so_bridge.py`, cấu hình trong repo và thư mục socket.
- Trần bộ nhớ 1536 MB (12/12/2026, trước là 1 GB, [`ZALO-BOT-01`](../docs/decisions/zalo-bot-01.md#thử-tải-hermes--đã-chốt-11122026)): Hermes tự đặt mức giữ phiên bằng 65% trần (`memory.max` của cgroup), quá mức thì xóa 16 phiên cũ nhất.
- Mạng `hermes-web-internal` (kín, subnet cố định, Hermes có IP cố định để bộ não gọi), cổng ra chỉ cho `api.anthropic.com:443` (`EGRESS_ALLOW`, không bật chế độ công khai).
- Khóa trong `/etc/webdebit-hermes-web/hermes.env` (root 600, không vào repo): `ANTHROPIC_API_KEY` chép từ file môi trường của bộ não, `API_SERVER_KEY` mới. Bộ não đọc `WEBDEBIT_ZALO_BOT_HERMES_URL` và `WEBDEBIT_ZALO_BOT_HERMES_KEY` từ `/etc/webdebit-hermes-web/brain.env`.
- `boot.py`: chép `config.yaml` và ghi `SOUL.md` (SOUL của repo rồi mọi kỹ năng theo tên thư mục) vào volume mỗi lần khởi động rồi chạy `hermes gateway run`. Kỹ năng sai khuôn (thiếu phần đầu, tên lệch thư mục, thiếu mô tả) hay SOUL ghép từ 20.000 ký tự trở lên thì không ghi gì và container không chạy (bộ não về bộ trả lời cũ). Cấu hình: model Anthropic Sonnet 5.5, bộ công cụ của API server và CLI chỉ `mcp-so` (không có bộ `skills`), tắt trí nhớ, hồ sơ người dùng, đặt tên phiên và lượt tự rút kinh nghiệm sau mỗi câu, nhớ đệm 1 giờ, giờ VN.

## Kỹ năng

Mỗi kỹ năng là `scripts/hermes-web/skills/<tên>/SKILL.md`: phần đầu `name` (trùng tên thư mục, chữ thường nối gạch) và `description` (khi nào dùng), thân là lời dạy bằng tiếng Việt cho một loại câu: trả lời bằng công cụ nào, trường nào nghĩa là gì, chữ nào dùng với người hỏi, câu mẫu có chỗ trống. Không ghi tên khách, số tiền hay số container thật; chỗ trống trong câu mẫu phải là loại bộ kiểm số điền được (`verify.placeholder_kind`), câu nói chỗ trống nào "bị chặn" thì đúng là bị chặn.

- Lượt đầu gửi Hermes: `Mã phiên: …`, rồi `Vai trò người hỏi: quản lý|người dùng` (theo vai trò dò trên web, không phải theo file bot), rồi câu hỏi kèm ngữ cảnh. Dòng vai trò chỉ để chọn lời; công cụ quản lý vẫn chặn theo vai trò của phiên.
- Thêm hay sửa kỹ năng là PR sửa file trong `skills/`, rồi cài lại bản compose và `up -d` (runbook). Hermes không tự viết hay sửa kỹ năng.
- Kỹ năng không chép lại luật đã có trong `model.SYSTEM` (Hermes nhận cả hai) hay mô tả công cụ; màn hay gặp chỉ ghi tên mẫu `man_co_san`. Lời dặn ghép từ 19 998 còn 14 567 ký tự (12/12/2026).

## Hành vi và bất biến

- Chỉ đọc: công cụ chạy trong bộ não (uid `v7zalobot`, peer chỉ đọc của API). Container không có đường nào tới sổ ngoài socket công cụ, và công cụ chỉ chạy với mã phiên đang mở.
- Danh tính và vai trò của người hỏi do bộ não đặt vào phiên; Hermes không khai được login.
- Mọi số trong câu trả lời qua bộ kiểm số; dòng Sổ, Nguồn, Mở do bộ não thêm.
- Tiền Hermes tiêu tính vào hạn mức ngày chung (10 USD từ 7/12/2026, `ZALO-BOT-01` Q4), kiểm trước mỗi câu.
- Nhật ký bộ não ghi `"bo": "hermes"` cho câu do Hermes trả lời; bộ đếm `web_hermes`, `web_hermes_down`.
- Không có `hermes_web` hay thiếu URL/khóa: bộ não chạy y như trước.

## Tiêu chí nghiệm thu

- [ ] Unit Python: bảng công cụ có `phien` bắt buộc; mã sai/hết hạn bị từ chối; công cụ chạy bằng login và vai trò của phiên (user không gọi được công cụ quản lý); `tN` đánh số đúng; quá 8 lần bị chặn.
- [ ] Unit Python: `HermesAnswerer` với Hermes giả: điền chỗ trống và dòng chân; kiểm sai thì gửi lại một lần; tính tiền theo phần tăng của phiên; hết hạn mức không gọi Hermes; Hermes không nối được thì dùng bộ trả lời cũ; phiên luôn đóng.
- [ ] Unit Python: kênh web chọn Hermes chỉ cho login trong `hermes_web`; cấu hình `hermes_web` sai thì bộ não không chạy.
- [ ] Unit Python (Linux): khứ hồi MCP qua socket Unix thật của bộ não.
- [ ] Unit: compose khóa (không ổ đĩa lạ, không docker socket, mạng kín, cổng ra chỉ Anthropic), `boot.py` chép cấu hình.
- [ ] Unit: `boot.py` ghép mọi kỹ năng theo tên thư mục, bỏ dòng tiêu đề; kỹ năng sai khuôn hay SOUL quá dài thì không ghi file nào; mỗi kỹ năng trong repo đúng khuôn; chỗ trống trong câu mẫu bộ kiểm số điền được; cấu hình không có bộ `skills`, tắt lượt tự rút kinh nghiệm; dòng vai trò theo vai trò dò trên web.
- [x] Unit Python `test_zalo_bot_man_co_san.py` (12/12/2026): mỗi mẫu dựng màn sạch bằng một lần gọi, câu mẫu điền được, kết quả trong phiên khớp công cụ và tham số thật; dùng lại kết quả có sẵn; dạng gọn khi thiếu dữ liệu; kênh chỉ chữ không dựng màn; tham số sai, công cụ con lỗi trả như kết quả thường; ghim màn phát lại ra cùng màn.
- [ ] `npm run check` xanh.
- [ ] Trên `hao`: container chạy, chỉ có công cụ `mcp-so`; vài câu của chủ sổ trả lời đúng số với web; câu của login user không thấy công cụ quản lý; mạng ra ngoài ngoài Anthropic bị chặn.
- [ ] Người dùng tự hỏi thử rồi quyết mở cho mọi người.

## Hoàn tác

Bỏ mục `hermes_web` trong cấu hình bộ não rồi khởi động lại bộ não: mọi câu về bộ trả lời cũ. Gỡ hẳn: `docker compose -p hermes-web down`, xóa drop-in của bộ não, dòng tmpfiles `/run/v7-hermes-web`, revert PR.
