# Bot Zalo

Tình trạng bot Zalo và các cuộc trò chuyện đi qua bot, nhắn qua nick phụ của bot ([`ZALO-BOT-01`](../../../../docs/decisions/zalo-bot-01.md), [spec](../../../../specs/bot-zalo-trang.md)). Chỉ quản lý thấy. Trang `bot-zalo.html`, test `test-bot-zalo-browser.js`.

## Có gì

- Dải tình trạng trên đầu: kênh Zalo (chấm xanh khi chạy; vàng khi đang nối hay chờ quét QR; đỏ khi cần quét QR, bị đá, mất kết nối), bản kênh, tự trả lời Bật/Tắt, số tin hôm nay, tiền model hôm nay trên trần ngày.
- Danh sách cuộc bên trái: mỗi người và mỗi nhóm trong danh sách của bot một dòng, cuộc có tin mới lên đầu; cuộc chưa có tin ghi "chưa có tin".
- Bấm một cuộc: tin theo ngày, cũ trên mới dưới; tin người nhắn bên trái (tên Zalo), câu bot trả lời bên phải nền xanh, tin quản lý gửi từ web bên phải nền xanh lá có tên ngắn người gửi.
- Ô nhắn dưới cuộc đang mở: Gửi hoặc Ctrl+Enter; gửi xong tin hiện trong cuộc, ô trống. Chữ gõ dở giữ riêng từng cuộc.
- Kênh không chạy: vẫn xem tin, nút Gửi khóa, dòng dưới ô báo lý do. Bộ não không chạy: chỉ còn hộp báo lỗi, nút Đọc lại.
- Trang tự đọc lại mỗi 8 giây khi tab đang mở; nút Đọc lại ở góc phải thanh đầu trang.

## Vào bằng đường nào

- Menu trái, nhóm Quản trị, thẻ Bot Zalo trên dải thẻ Quản trị; hoặc mở thẳng `/bot-zalo.html`.
- Mở thẳng một cuộc: `/bot-zalo.html#<mã cuộc 16 hex>` (trang ghi mã vào địa chỉ khi bấm cuộc).
- Điện thoại: danh sách trước, bấm cuộc thì sang cuộc, nút ← về danh sách.

## Ảnh chụp giao diện

```json
{
  "page": "bot-zalo.html",
  "viewports": [[1280, 560]],
  "states": [
    {"name": "1-tong-quan", "note": "mở trang: dải tình trạng và danh sách cuộc",
     "steps": [{"waitFor": "#chats .bz-conv >> nth=0"}]},
    {"name": "2-mo-nhom", "note": "mở nhóm: tin người nhắn, câu bot, tin gửi từ web",
     "steps": [{"click": "#chats .bz-conv[data-id=\"b2b2b2b2b2b2b2b2\"]"}, {"waitFor": "#messages .bz-msg.web"}]},
    {"name": "3-gui", "note": "gõ rồi gửi: tin mới hiện cuối cuộc, ô trống",
     "steps": [{"click": "#chats .bz-conv[data-id=\"a1a1a1a1a1a1a1a1\"]"}, {"waitFor": "#messages .bz-msg >> nth=0"},
               {"fill": ["#text", "Tin thử của bản đồ"]}, {"click": "#send"}, {"waitFor": ".bz-msg.web:has-text(\"Tin thử của bản đồ\")"}]}
  ]
}
```

## Chỗ hay lừa

- Bản thử không có Zalo: "gửi" chỉ thêm tin vào dữ liệu giả trong RAM. Tin tới điện thoại thật chỉ kiểm được trên `hao` (tiêu chí của spec).
- Trang chỉ có tin đi qua bot từ lúc bộ não có hộp thư; tin cũ trong Zalo không có. Cuộc trống không phải lỗi.
- Tên nhóm do kênh hỏi Zalo khi kênh vào trạng thái chạy; vừa nâng kênh hay bộ não vừa chạy lại thì nhóm có thể hiện "Nhóm …1234" tới lúc kênh báo chạy.
- Giờ trên dải và trong cuộc theo giờ Việt Nam của máy chạy lệnh; "Hôm nay", "Hôm qua" theo ngày đó.
