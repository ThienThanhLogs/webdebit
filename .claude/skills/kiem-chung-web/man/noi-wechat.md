# Bot WeChat

Mỗi người tự nối WeChat của mình với bot hỏi sổ ([`WECHAT-BOT-01`](../../../../docs/decisions/wechat-bot-01.md) mục 8 và 10). Trang `noi-wechat.html`, test `test-noi-wechat-browser.js`, spec `specs/noi-wechat.md`. Ai được dùng nằm ở trang Người dùng (`nguoi-dung.html`, cột Bot WeChat, `nguoi-dung-wechat.js`, test `test-nguoi-dung-browser.js`).

## Có gì

- Một thẻ giữa trang, mỗi lúc một bước, thanh ba bước ở đầu thẻ: **Quét mã** (nút Bắt đầu, rồi mã QR và đường vào máy quét của WeChat), **Xác nhận** (bấm trên điện thoại), **Nhắn thử** (câu mẫu; bot không tự nhắn trước được).
- Mã hết hạn thì trang tự đổi mã; Thôi là bỏ lượt quét. Lượt hỏng nói rõ vì sao, ngay trên nút làm lại.
- Nối xong và bot đã nhận câu đầu: hết thanh bước, còn "Đã nối WeChat", giờ tin gần nhất, ba câu hỏi mẫu, Đổi WeChat (nick mới thay nick cũ), Gỡ (hỏi lại).
- Màn riêng cho: chưa được bật (quản lý có nút sang trang Người dùng, nhân viên được chỉ nhờ quản lý), WeChat đã ngắt bot, bot mất kết nối, kênh không chạy.

## Vào bằng đường nào

- Mục WeChat trên menu trái (sau Lịch sử), mọi người thấy; trên trang này mục đó sáng. Hoặc mở thẳng `/noi-wechat.html` từ link quản lý gửi.
- Trang Hỏi đáp (chỉ còn mở bằng địa chỉ) có dòng Hỏi qua WeChat ở chân thanh "Các cuộc hỏi".

## Ảnh chụp giao diện

```json
{
  "page": "noi-wechat.html",
  "viewports": [[1280, 560]],
  "states": [
    {"name": "1-chua-noi", "note": "đã được bật, chưa nối: một nút Bắt đầu",
     "steps": [{"waitFor": "#mine .primary"}]},
    {"name": "2-quet-ma", "note": "bấm Bắt đầu: mã QR hiện trong ô",
     "steps": [{"waitFor": "#mine .primary"}, {"click": "#mine .primary"}, {"waitFor": "#mine svg.ma"}]},
    {"name": "3-nhan-thu", "note": "quét và xác nhận xong: nhắn câu đầu",
     "steps": [{"waitFor": "#mine .primary"}, {"click": "#mine .primary"}, {"waitFor": "#mine svg.ma"}, {"click": "#mine .nwx-qr"}, {"waitFor": "#mine .nwx-icon"}, {"click": "#mine .nwx-icon"}, {"waitFor": "#mine .nwx-chat .bot"}]},
    {"name": "4-da-noi", "note": "bot đã nhận câu đầu: trạng thái và câu mẫu",
     "steps": [{"waitFor": "#mine .primary"}, {"click": "#mine .primary"}, {"waitFor": "#mine svg.ma"}, {"click": "#mine .nwx-qr"}, {"waitFor": "#mine .nwx-icon"}, {"click": "#mine .nwx-icon"}, {"waitFor": "#mine .nwx-chat .bot"}, {"click": "#mine .nwx-chat"}, {"waitFor": "#mine .nwx-icon.ok"}]}
  ]
}
```

## Chỗ hay lừa

- Mã trên bản thử là một câu chữ giả, quét ra không nối được gì. Bản thử tự sang Xác nhận sau khoảng 10 giây, Nhắn thử sau 14 giây, Đã nối sau khoảng 25 giây; bấm vào mã, hình điện thoại hay khung chat mẫu thì sang bước kế ngay (chỉ bản thử có).
- Bản thử luôn là quản lý. Màn "chưa được bật" của nhân viên kiểm trong test trình duyệt.
- Đang quét thì trang hỏi máy chủ mỗi 2 giây, ở bước Nhắn thử mỗi 4 giây; bot nhận câu đầu rồi thì thôi hỏi. Muốn thấy trạng thái mới lúc đó phải tải lại trang.
- Nối thật phải có người cầm điện thoại: nick đang ghép bot khác có thể mất bot kia. Không tự tạo mã trên `hao` để thử.
