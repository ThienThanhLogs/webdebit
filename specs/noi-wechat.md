# Trang Nối WeChat

Trạng thái: ĐÃ CHỐT hướng làm (người dùng, 16/12/2026, "Làm đi" cho đề xuất trang tự nối). Nguồn quyết định: [`WECHAT-BOT-01`](../docs/decisions/wechat-bot-01.md) mục 8. Kiến trúc bot: [bot-wechat.md](bot-wechat.md).

## Người dùng và luồng

**Trước 16/12/2026**, thêm một người phải làm tay trên máy chủ: tạo file xin mã, vẽ QR trong khoảng 2 phút trước khi hết hạn, đợi người đó quét, đọc mã người, sửa file cấu hình của root, khởi động lại bộ não. Người mới phải ngồi cạnh người làm.

**Người được nối** (nhân viên có login web, ngồi máy tính, điện thoại trong tay, làm một lần):

1. Mở `/noi-wechat.html` trên máy tính: bấm mục WeChat trên menu trái (từ 25/12/2026), hoặc từ link quản lý gửi. Web đã biết người đó là ai nên không phải khai gì.
2. Bấm Nối WeChat, quét mã bằng WeChat trên điện thoại, bấm xác nhận. Mã hết hạn thì trang tự đổi mã.
3. Trang báo Đã nối kèm ba câu hỏi mẫu. Người đó nhắn câu đầu tiên trong WeChat (bot không tự nhắn trước được).

**Quản lý**, cùng trang, khối Ai được dùng: gạt bật từng người, chép link trang gửi họ, thấy ai đã nối, ai mất kết nối, gạt tắt để gỡ. Người chưa được bật không lấy được mã.

Bị chặn khi: chưa được bật; kênh WeChat không chạy; quá 5 người quét cùng lúc; nick vừa quét đang nối với login khác.

## Hành vi và bất biến

- Login lấy từ danh tính API đã giải (ACCESS-01), không lấy từ thân yêu cầu. Mã QR chỉ trả cho login đã xin.
- Bot trả lời theo vai trò web của login đó, đọc lại mỗi câu (`tools.web_role`). Bỏ quyền ở trang Người dùng thì API từ chối login đó, nên bot cũng không đọc được sổ cho họ nữa.
- Một login giữ một WeChat nối từ web: nối nick khác thì nick cũ bị gỡ. Nick đang thuộc login khác thì từ chối, không đổi chủ.
- Tắt hay gỡ thì bộ não thôi trả lời ngay. Kênh đang tắt thì lệnh xóa bot được giữ lại và gửi khi kênh nối lại.
- Người trong file cấu hình trên máy chủ (`users.json`) là cố định, trang không tắt, không gỡ.
- File `noi.json` của bộ não hỏng: coi như chưa bật ai, chưa nối ai (người trong `users.json` vẫn dùng được).
- Bật, tắt, nối xong, gỡ đều vào nhật ký bộ não (`noi_bat`, `noi_tat`, `noi_xong`, `noi_go`), chỉ có login, không có mã WeChat.
- Mã QR vẽ ngay trên trang, không gửi chữ của nó cho dịch vụ nào. Kênh không ghi mã của lượt quét này ra đĩa.
- Không đụng DB, sổ tiền, quyền ghi. Hạn mức 1 USD/ngày giữ nguyên và chung cho mọi người.

## Giao tiếp

Kênh ↔ bộ não (khuôn ở `tools/zalo_bot/protocol.py`, kênh 0.4.0 khai `"noi": true` trong `hello`):

| Chiều | Dòng | Nghĩa |
| --- | --- | --- |
| bộ não → kênh | `login` `{ref}`, `login_cancel` `{ref}` | mở, bỏ một lượt quét |
| kênh → bộ não | `qr` `{ref, link}` | mã mới (mỗi lượt tối đa 3 mã, 8 phút) |
| kênh → bộ não | `qr_scanned` `{ref}` | đã quét, chờ xác nhận trên điện thoại |
| kênh → bộ não | `login_done` `{ref, ok, code, owner}` | xong; `owner` là mã người vừa quét |
| bộ não → kênh | `logout` `{owner}` | xóa bot của một người |
| kênh → bộ não | `accounts` `[{owner, state, code}]` | tình trạng từng bot |

API (`web/v7_noi_wechat.py`), nói chuyện với bộ não WeChat qua `/run/v7-wechat-web/web.sock`:

- `GET /api/v7/noi-wechat`, `POST /api/v7/noi-wechat` `{"viec": "bat_dau"|"thoi"|"go"}`: của chính người đang xem, mọi login.
- `GET /api/v7/admin/noi-wechat`, `POST` `{"ai", "bat"}`: ai được dùng, chỉ quản lý.

## Tiêu chí nghiệm thu

- [x] Test kênh: nối, thôi, hết hạn, quá số lượt, bộ não chạy lại giữa chừng, xóa bot (`tools/zalo_bot/kenh_wechat/test-kenh-wechat.js`).
- [x] Test bộ não: cả luồng từ bật quyền tới nhận tin đầu tiên, đổi nick, nick của người khác, tắt lúc đang quét, đĩa lỗi, file hỏng (`tests/test_zalo_bot_noi_wechat.py`).
- [x] Test API: quyền, khuôn trả lời, ghép danh sách (`tests/test_v7_noi_wechat.py`).
- [x] Bộ vẽ QR khớp từng ô với thư viện `qrcode` của Python (`preview/test-noi-wechat-qr.js`).
- [x] Test trình duyệt: luồng nối, lỗi, bàn phím, vai trò, khung 1265×560 (`preview/test-noi-wechat-browser.js`).
- [ ] Một người thật tự nối từ đầu tới cuối trên `hao` trước khi mở rộng.

CÒN MỞ: chỉ có điện thoại thì chưa quét được mã trên chính màn đó (lưu ảnh mã rồi quét từ album chưa thử); nâng hạn mức khi đông người.

## Ảnh chụp giao diện

```json
{
  "page": "trang.html",
  "viewports": [[1280, 560], [1265, 560]],
  "states": [
    {"name": "1-chua-noi", "note": "quản lý đã được bật, chưa nối", "steps": [{"waitFor": "#mine .primary"}, {"waitFor": "#people .nwx-row:nth-child(5)"}]},
    {"name": "2-quet-ma", "note": "mã đang chờ quét", "steps": [{"click": "#mine .primary"}, {"waitFor": "#mine svg.ma"}]},
    {"name": "3-tat-nguoi", "note": "hỏi lại khi tắt người đang nối", "steps": [{"click": "#people [data-ai=\"lan@example.com\"]"}, {"waitFor": "#people .hoi"}]}
  ]
}
```
