# Bot Zalo

Tình trạng bot Zalo và các cuộc trò chuyện đi qua bot, nhắn qua nick Zalo của bot (nick làm việc), bật/tắt bot từng nhóm Zalo ([`ZALO-BOT-01`](../../../../docs/decisions/zalo-bot-01.md), [spec](../../../../specs/bot-zalo-trang.md)). Chỉ quản lý thấy. Trang `bot-zalo.html`, test `test-bot-zalo-browser.js`.

## Có gì

- Dải tình trạng trên đầu: kênh Zalo (chấm xanh khi chạy; vàng khi đang nối, chờ quét QR, hay vẫn nối mà không có tin mới dù đã tự đăng nhập lại; đỏ khi cần quét QR, bị đá, mất kết nối), bản kênh, tự trả lời Bật/Tắt, số tin hôm nay, tiền model hôm nay trên trần ngày.
- Danh sách cuộc bên trái: mỗi người và mỗi nhóm trong danh sách của bot một dòng, cuộc có tin mới lên đầu; cuộc chưa có tin ghi "chưa có tin".
- Bấm một cuộc: tin theo ngày, cũ trên mới dưới; tin người nhắn bên trái (tên Zalo), câu bot trả lời bên phải nền xanh, tin quản lý gửi từ web bên phải nền xanh lá có tên ngắn người gửi.
- Tin ảnh: ảnh nhỏ 200×200 trong khung tin (tải khi cuộn tới), chú thích ở dưới; bấm ảnh thì xem lớn, Esc hay bấm ra ngoài hay nút Đóng để đóng. Ảnh hết hạn hiện "[ảnh đã quá hạn]", kênh tải lỗi hiện "[ảnh không tải được]", tin ảnh cũ trước khi có lưu ảnh hiện "[ảnh]". Bộ não lưu ảnh trên `hao` 90 ngày, chỉ của người và nhóm trong danh sách.
- Ô nhắn dưới cuộc đang mở: Gửi hoặc Ctrl+Enter; gửi xong tin hiện trong cuộc, ô trống. Chữ gõ dở giữ riêng từng cuộc.
- Kênh không chạy: vẫn xem tin, nút Gửi khóa, dòng dưới ô báo lý do. Bộ não không chạy: chỉ còn hộp báo lỗi, nút Đọc lại.
- Trang tự đọc lại mỗi 8 giây khi tab đang mở; nút Đọc lại ở góc phải thanh đầu trang.
- Tab **Nhóm Zalo** cạnh tab Trò chuyện: mọi nhóm nick đang ở (tên, số thành viên, nhãn "Bot bật"), nhóm bot bật lên đầu, ô tìm
  không phân biệt dấu. Bấm một nhóm: khung phải cho biết bot có trả lời không, ai bật lúc nào, lịch sử bật/tắt. Nhóm chưa bật: cảnh báo
  ai trong nhóm cũng hỏi được công nợ, ô gõ đúng tên nhóm, nút Bật chỉ mở khi gõ trùng. Nhóm đã bật: nút Tắt. Nhóm trong file cấu hình
  máy chủ: không có nút. Bật xong nhóm hiện trong tab Trò chuyện.
- Tab **Cần xem** (số câu chưa xử lý có ngay trên nhãn khi mở trang): câu bot trả lời hỏng hoặc không chắc 14 ngày gần đây ở Zalo, WeChat
  và trang Hỏi đáp, xếp theo ngày, mới trước; mỗi câu ghi cổng và lý do. Câu đã xử lý xếp cuối, kèm ghi chú (số PR). Bấm một câu: khung
  phải hiện câu hỏi, câu bot trả lời, tin ngay sau đó. Chỉ xem, không có nút.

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
               {"fill": ["#text", "Tin thử của bản đồ"]}, {"click": "#send"}, {"waitFor": ".bz-msg.web:has-text(\"Tin thử của bản đồ\")"}]},
    {"name": "4-nhom-zalo", "note": "tab Nhóm Zalo: gõ đúng tên rồi bật một nhóm, lịch sử có dòng mới",
     "steps": [{"waitFor": "#chats .bz-conv >> nth=0"}, {"click": "#tab-nhom"}, {"waitFor": "#groups .bz-conv >> nth=2"},
               {"click": "#groups .bz-conv:has-text(\"Đội xe nội bộ\")"}, {"fill": ["#g-typed", "Đội xe nội bộ"]},
               {"click": "#g-on"}, {"waitFor": "#g-body .bz-hist li:has-text(\"Đội xe nội bộ\")"}]},
    {"name": "6-can-xem", "note": "tab Cần xem: câu hỏng theo ngày, mở câu đầu",
     "steps": [{"waitFor": "#chats .bz-conv >> nth=0"}, {"click": "#tab-hong"}, {"click": "#bad .bz-conv >> nth=0"}, {"waitFor": "#b-body .bz-msg >> nth=2"}]},
    {"name": "5-anh", "note": "chat riêng có ảnh: ảnh nhỏ hiện, bấm xem lớn",
     "steps": [{"click": "#chats .bz-conv[data-id=\"a1a1a1a1a1a1a1a1\"]"}, {"waitFor": "#messages .bz-pic img"},
               {"click": "#messages .bz-pic"}, {"waitFor": "#pic-viewer[open] img"}]}
  ]
}
```

## Chỗ hay lừa

- Bản thử không có Zalo: "gửi" chỉ thêm tin vào dữ liệu giả trong RAM. Tin tới điện thoại thật chỉ kiểm được trên `hao` (tiêu chí của spec).
- Ảnh trong bản thử là hình tự vẽ (SVG); trên `hao` ảnh là ảnh thật của người nhắn, có thể là chuyển khoản có số tài khoản: không chụp màn cuộc có ảnh trên `hao` để chia sẻ.
- Trang chỉ có tin đi qua bot từ lúc bộ não có hộp thư; tin cũ trong Zalo không có. Cuộc trống không phải lỗi.
- Tên nhóm do kênh hỏi Zalo khi kênh vào trạng thái chạy; vừa nâng kênh hay bộ não vừa chạy lại thì nhóm có thể hiện "Nhóm …1234" tới lúc kênh báo chạy.
- Giờ trên dải và trong cuộc theo giờ Việt Nam của máy chạy lệnh; "Hôm nay", "Hôm qua" theo ngày đó.
- Tab Nhóm Zalo cần kênh 0.4.0; kênh cũ thì tab báo chưa lấy được danh sách. Danh sách lấy từ Zalo, cũ hơn 5 phút mới hỏi lại: nick
  vừa vào nhóm mới có thể chưa hiện ngay. Trên `hao` danh sách có tên nhóm khách thật: không chụp ảnh tab này trên `hao`.
- Tab Cần xem tính lại mỗi lần đọc (mở trang, mở tab, mỗi phút). Câu trên trang Hỏi đáp chỉ hiện của chính người xem; lệnh
  `zalo_bot.cau_hong` trên `hao` thấy đủ. Danh sách trống không có nghĩa là bot không sai: câu sai mà không ai chê thì không gom được.
  Trên `hao` tab này có tên khách thật: không chụp.
- Gõ tên phải trùng từng chữ (có dấu, hoa thường); bỏ khoảng trắng hai đầu.
