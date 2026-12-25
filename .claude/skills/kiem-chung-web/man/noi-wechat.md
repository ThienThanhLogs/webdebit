# Nối WeChat

Mỗi người tự nối WeChat của mình với bot hỏi sổ ([`WECHAT-BOT-01`](../../../../docs/decisions/wechat-bot-01.md) mục 8). Trang `noi-wechat.html`, test `test-noi-wechat-browser.js`, spec `specs/noi-wechat.md`.

## Có gì

- **WeChat của bạn**, mỗi lúc một trạng thái: chưa được bật, chưa nối (ba bước và nút Nối WeChat), đang chờ quét (mã QR), đã quét chờ xác nhận, đã nối (câu hỏi mẫu), mất kết nối.
- Mã hết hạn thì trang tự đổi mã; Thôi là bỏ lượt quét. Lượt hỏng nói rõ vì sao, ngay trên nút lấy mã mới.
- Đã nối: Nối WeChat khác (nick mới thay nick cũ), Gỡ (hỏi lại).
- **Ai được dùng**, chỉ quản lý thấy: gạt bật, tắt từng người; tắt người đang nối thì hỏi lại trên dòng. Người ghi Cố định nằm trong cấu hình máy chủ.
- Chép link trang này để gửi người mới; chân bảng ghi tiền hôm nay và trần ngày.

## Vào bằng đường nào

- Mục WeChat trên menu trái (sau Lịch sử), mọi người thấy; trên trang này mục đó sáng. Hoặc mở thẳng `/noi-wechat.html` từ link quản lý gửi.
- Trang Hỏi đáp (chỉ còn mở bằng địa chỉ) có dòng Hỏi qua WeChat ở chân thanh "Các cuộc hỏi".

## Ảnh chụp giao diện

```json
{
  "page": "noi-wechat.html",
  "viewports": [[1280, 560]],
  "states": [
    {"name": "1-chua-noi", "note": "quản lý đã được bật, chưa nối; bảng Ai được dùng ở dưới",
     "steps": [{"waitFor": "#mine .primary"}, {"waitFor": "#people [data-ai=\"tuan@example.com\"]"}]},
    {"name": "2-quet-ma", "note": "bấm Nối WeChat: mã QR hiện trong ô",
     "steps": [{"click": "#mine .primary"}, {"waitFor": "#mine svg.ma"}]},
    {"name": "3-bat-nguoi", "note": "gạt bật một người: gạt sang bật, không hỏi",
     "steps": [{"click": "#people [data-ai=\"tuan@example.com\"]"}, {"waitFor": "#people [data-ai=\"tuan@example.com\"][aria-checked=\"true\"]"}]},
    {"name": "4-tat-nguoi", "note": "tắt người đang nối: hỏi lại trên dòng, đứng sẵn ở Thôi",
     "steps": [{"click": "#people [data-ai=\"lan@example.com\"]"}, {"waitFor": "#people .hoi"}]}
  ]
}
```

## Chỗ hay lừa

- Mã trên bản thử là một câu chữ giả, quét ra không nối được gì. Bản thử tự chuyển sang "đã quét" sau khoảng 10 giây và "đã nối" sau 14 giây.
- Bản thử luôn là quản lý. Phần nhân viên chỉ thấy (không có bảng Ai được dùng) kiểm trong test trình duyệt.
- Đang quét thì trang hỏi máy chủ mỗi 2 giây; nối xong và đã có tin thì thôi hỏi. Muốn thấy trạng thái mới lúc đó phải tải lại trang.
- Nối thật phải có người cầm điện thoại: nick đang ghép bot khác có thể mất bot kia. Không tự tạo mã trên `hao` để thử.
