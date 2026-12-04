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
| `tools/zalo_bot/hermes_tools.py` | bộ não | Mã phiên mỗi câu; bảng công cụ MCP (công cụ của bot và `tinh`, thêm tham số bắt buộc `phien`); socket MCP cho container. |
| `tools/zalo_bot/hermes.py` | bộ não | `HermesAnswerer.answer(...)` cùng khuôn `model.Answerer.answer`: mở phiên, gọi Hermes, tính tiền vào hạn mức, kiểm số, trả `Answer`. |
| `web.py`, `brain.py`, `config.py` | bộ não | Chọn bộ trả lời theo login; dựng Hermes khi đủ cấu hình; đọc `hermes_web`. |
| `scripts/hermes-web/` | `hao` | Compose container khóa, cấu hình Hermes, `SOUL.md`, `boot.py` chép cấu hình từ repo vào volume rồi chạy gateway. |

## Giao tiếp

### Bộ não → Hermes web

`POST <url>/v1/chat/completions`, `Authorization: Bearer <API_SERVER_KEY>`, thân:

```json
{"model": "hermes-agent", "stream": false,
 "messages": [{"role": "system", "content": "<lời dặn của bot (model.SYSTEM) + phần Hermes>"},
              {"role": "user", "content": "Mã phiên: <16 hex>\n\nHôm nay: …\n\n<ngữ cảnh 10 lượt>\n\nCâu hỏi mới: …"}]}
```

- Lời dặn giữ nguyên chữ của bot (`model.SYSTEM`), cộng vài dòng cho Hermes: gọi công cụ sổ với `phien`, không có công cụ khác. Lời dặn không đổi giữa các câu để Hermes nhớ đệm được; mã phiên nằm ở lượt người dùng.
- Trả lời: `choices[0].message.content` là bản nháp; header `X-Hermes-Session-Id` cho biết phiên của Hermes.
- Tiền: sau mỗi lượt, `GET <url>/api/sessions/<id>` lấy `input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_write_tokens` (cộng dồn của phiên); bộ não cộng phần tăng vào `Budget` của bot theo giá Anthropic, ghi nhớ đệm theo giá 1 giờ (cao hơn) cho chắc. Không đọc được thì tính cả `prompt_tokens` theo giá đầu vào.
- Bản nháp qua `model.check_draft` (chỗ trống, kiểm số, nhiều sổ). Sai thì gửi thêm một lượt có bản nháp và lỗi, như bot; vẫn sai thì "chưa chắc".
- Nối không được (từ chối kết nối, không tới được) thì gọi bộ trả lời cũ cho câu đó, đếm `web_hermes_down`. Quá giờ (90 giây như bot) thì "tra lâu quá".

### Hermes web → bộ não (công cụ)

MCP qua `so_bridge.py` (dùng lại của HERMES-HAO-01) tới `/run/v7-hermes-web/so.sock`. Bộ não nghe socket này (thư mục `2750 v7zalobot:v7hermesweb`, socket 0660), container vào nhóm `v7hermesweb`.

- `tools/list`: mọi công cụ của bot (`tools.TOOLS`) và `tinh`, mỗi công cụ thêm `phien` (chuỗi, bắt buộc).
- `tools/call`: bỏ `phien` khỏi tham số, tìm phiên. Không có hay hết hạn: lỗi `phien_sai`. Có: chạy như `model.Answerer` (`model.run_tool`: tối đa 8 lần, `tinh` chỉ với số đã có, `BookGate` khi nhiều sổ khớp tên, công cụ quản lý chỉ cho vai trò admin), kết quả có `ma: tN`, lưu vào phiên để bộ kiểm số dùng.
- Phiên mở khi câu bắt đầu, đóng khi câu xong (cả khi lỗi); quá 120 giây tự hết.

## Container `hermes-web`

- Ảnh Hermes cùng digest với Hermes Telegram; uid 10000, bỏ mọi capability, `no-new-privileges`, không gắn ổ đĩa ngoài `so_bridge.py`, cấu hình trong repo và thư mục socket.
- Mạng `hermes-web-internal` (kín, subnet cố định, Hermes có IP cố định để bộ não gọi), cổng ra chỉ cho `api.anthropic.com:443` (`EGRESS_ALLOW`, không bật chế độ công khai).
- Khóa trong `/etc/webdebit-hermes-web/hermes.env` (root 600, không vào repo): `ANTHROPIC_API_KEY` chép từ file môi trường của bộ não, `API_SERVER_KEY` mới. Bộ não đọc `WEBDEBIT_ZALO_BOT_HERMES_URL` và `WEBDEBIT_ZALO_BOT_HERMES_KEY` từ `/etc/webdebit-hermes-web/brain.env`.
- `boot.py`: chép `config.yaml`, `SOUL.md` từ repo vào volume mỗi lần khởi động rồi chạy `hermes gateway run`. Cấu hình: model Anthropic Sonnet 5.5, bộ công cụ của API server chỉ `mcp-so`, tắt trí nhớ và hồ sơ người dùng, giờ VN.

## Hành vi và bất biến

- Chỉ đọc: công cụ chạy trong bộ não (uid `v7zalobot`, peer chỉ đọc của API). Container không có đường nào tới sổ ngoài socket công cụ, và công cụ chỉ chạy với mã phiên đang mở.
- Danh tính và vai trò của người hỏi do bộ não đặt vào phiên; Hermes không khai được login.
- Mọi số trong câu trả lời qua bộ kiểm số; dòng Sổ, Nguồn, Mở do bộ não thêm.
- Tiền Hermes tiêu tính vào hạn mức 3 USD/ngày chung, kiểm trước mỗi câu.
- Nhật ký bộ não ghi `"bo": "hermes"` cho câu do Hermes trả lời; bộ đếm `web_hermes`, `web_hermes_down`.
- Không có `hermes_web` hay thiếu URL/khóa: bộ não chạy y như trước.

## Tiêu chí nghiệm thu

- [ ] Unit Python: bảng công cụ có `phien` bắt buộc; mã sai/hết hạn bị từ chối; công cụ chạy bằng login và vai trò của phiên (user không gọi được công cụ quản lý); `tN` đánh số đúng; quá 8 lần bị chặn.
- [ ] Unit Python: `HermesAnswerer` với Hermes giả: điền chỗ trống và dòng chân; kiểm sai thì gửi lại một lần; tính tiền theo phần tăng của phiên; hết hạn mức không gọi Hermes; Hermes không nối được thì dùng bộ trả lời cũ; phiên luôn đóng.
- [ ] Unit Python: kênh web chọn Hermes chỉ cho login trong `hermes_web`; cấu hình `hermes_web` sai thì bộ não không chạy.
- [ ] Unit Python (Linux): khứ hồi MCP qua socket Unix thật của bộ não.
- [ ] Unit: compose khóa (không ổ đĩa lạ, không docker socket, mạng kín, cổng ra chỉ Anthropic), `boot.py` chép cấu hình.
- [ ] `npm run check` xanh.
- [ ] Trên `hao`: container chạy, chỉ có công cụ `mcp-so`; vài câu của chủ sổ trả lời đúng số với web; câu của login user không thấy công cụ quản lý; mạng ra ngoài ngoài Anthropic bị chặn.
- [ ] Người dùng tự hỏi thử rồi quyết mở cho mọi người.

## Hoàn tác

Bỏ mục `hermes_web` trong cấu hình bộ não rồi khởi động lại bộ não: mọi câu về bộ trả lời cũ. Gỡ hẳn: `docker compose -p hermes-web down`, xóa drop-in của bộ não, dòng tmpfiles `/run/v7-hermes-web`, revert PR.
