# Bảo mật: giữ cái gì, trước ai

ĐÃ CHỐT 25/12/2026: chủ sổ đọc bản đã soát và đồng ý sáu điều ở mục "Đã chấp nhận" (chat). Trang này gom các quyết định đã có, không đặt luật mới; lệch nhau thì tin file quyết định.

Đọc trước khi sửa đăng nhập, quyền, bot, đường ghi tiền, triển khai, hoặc khi được giao review bảo mật. Repo public: không ghi ở đây địa chỉ, cấu hình máy hay lỗ hổng chưa vá. Thấy lỗ hổng thì báo chủ sổ trong chat, không mở issue hay PR mô tả nó.

## Ai dùng, chạy ở đâu

- Web nội bộ của một công ty, chạy trên một máy (`hao`) trong mạng riêng Tailscale. Không có trang công khai, không có đăng ký.
- Vào được khi login Tailscale có trong danh sách ([`ACCESS-01`](decisions/access-01.md)). Có hai vai, quản lý và nhân viên ([`QUYEN-01`](decisions/quyen-01.md)); vai chỉ chia màn, cả hai đều ghi được sổ.

## Giữ cái gì, theo thứ tự

1. **Số tiền đúng:** không khoản nào bị thêm, sửa hay mất mà không có dấu vết.
2. **Dữ liệu khách:** tên, công nợ, chuyến, chứng từ, tin chat.
3. **Khóa và mật khẩu:** Tailscale, GitHub, Google, API AI, sao lưu.
4. **Sổ còn dùng được** khi máy hỏng.

## Rủi ro đến từ đâu, đang chặn bằng gì

| Từ đâu | Chuyện xấu | Đang chặn bằng |
| --- | --- | --- |
| Người trong mạng riêng nhưng không có quyền | Đọc hay ghi sổ | Danh sách login, máy chủ kiểm từng yêu cầu; thiếu danh sách thì API không khởi động |
| Trang web khác mở cùng trình duyệt | Gửi lệnh ghi thay người dùng | Máy chủ chỉ nhận lệnh gửi từ chính trang của web |
| Chữ và file do người ngoài viết: tin Zalo, WeChat, tên khách, ảnh, ô Sheet | Lừa bot làm theo; ghi sai tiền | Chữ là dữ liệu, không phải lệnh. Bot chỉ đọc, API từ chối lệnh ghi của bot. Máy tự ghi từ booking, phụ phí, giấy bảo hiểm phải qua luật khớp của quyết định riêng và ghi tên máy vào Lịch sử |
| Repo public | Lộ dữ liệu khách hay khóa | Chỉ dùng dữ liệu giả; `check-secrets.js` trước commit; GitHub chặn push có khóa |
| Mã hỏng hay thư viện bị cài mã xấu | Lên web thật | `main` chỉ nhận PR có `ci-ok` xanh; thư viện và action khóa bản; bản thử chạy trước máy thật |
| Phiên AI làm nhầm | Xóa hay ghi sai dữ liệu | Sao lưu trước khi ghi, đối soát sau khi nạp ([`TU-LAM-01`](decisions/tu-lam-01.md)); PR đổi mã tiền phải được phiên khác review, GitHub chặn khi thiếu ([`DUYET-THEO-LOAI-01`](decisions/duyet-theo-loai-01.md)); một bản sao lưu bị khóa 35 ngày, máy chủ không xóa được ([`BAN-SAO-KHOA-01`](decisions/ban-sao-khoa-01.md)) |
| Máy hỏng hay mất | Mất sổ | Bản sao mã hóa ngoài máy ([`WAL-PITR-01`](decisions/wal-pitr-01.md), [`BAN-SAO-KHOA-01`](decisions/ban-sao-khoa-01.md)), [dựng lại máy](rebuild-hao.md), [ghi tạm](ghi-tam-khi-web-dung.md) |

## Không được phá khi sửa mã

- Quyền chặn ở máy chủ. Ẩn nút không phải là chặn.
- Web ghi tiền qua hàm của DB, không có quyền ghi thẳng vào bảng.
- Lịch sử chỉ thêm, không sửa, không xóa.
- Bot không có công cụ ghi. Thêm một đường máy tự ghi tiền thì cần quyết định riêng.
- Không mở trang, cổng hay webhook ra internet khi chưa có quyết định.
- AI không gõ, đọc hay in khóa. Chủ sổ tự dán khóa vào máy.

## Đã chấp nhận, đừng tự "sửa"

- **Không có người duyệt thứ hai cho việc nhập sổ.** Ai được vào thì sửa được mọi tháng; bù lại mọi lần sửa có trong Lịch sử ([`V6`](decisions/v6.md), [`BO-KHOA-THANG-01`](decisions/bo-khoa-thang-01.md)).
- **Merge là tự lên web,** không có người bấm duyệt ([hao-auto-deploy](hao-auto-deploy.md)). Đổi giao diện và sửa lỗi tiền chờ người theo quy tắc, máy không chặn. Bản nâng nhỏ của thư viện tự merge khi `ci-ok` xanh, không ai xem ([`MERGE-QUEUE-01`](decisions/merge-queue-01.md)).
- **Claude tự làm việc trên máy chủ, kể cả ghi sổ.** Rào chắn ở [`TU-LAM-01`](decisions/tu-lam-01.md) là quy tắc phải theo, không phải khóa kỹ thuật: bỏ bước sao lưu hay đối soát thì không có gì khác chặn lại.
- **Hỏi đáp đi qua bên thứ ba.** Anthropic nhận câu hỏi và phần sổ cần để trả lời, có tên khách và số tiền; ảnh người dùng gửi cho bot đọc cũng sang Anthropic. Zalo và WeChat giữ tin hỏi đáp. Gemini nhận tin của nhóm nội bộ đã bật bot. Gửi ảnh tiền của nhóm Zalo sang Gemini đã được duyệt nhưng đang tắt (25/12/2026) ([`ZALO-BOT-01`](decisions/zalo-bot-01.md), [`HOI-MAN-01`](decisions/hoi-man-01.md), [`WECHAT-BOT-01`](decisions/wechat-bot-01.md), [`ANH-GEMINI-01`](decisions/anh-gemini-01.md)).
- **Ai ở trong nhóm Zalo đã bật bot thì hỏi được sổ với quyền quản lý,** kể cả người không có login web. Chỉ bật nhóm nội bộ, không bao giờ bật nhóm có khách; chủ sổ giữ ai được vào nhóm.
- **Kênh Zalo dùng thư viện không chính thức, chạy bằng nick làm việc.** Nick bị khóa thì mất đường hỏi bot, mất liên lạc với khách qua nick đó và dừng việc tự ghi phí bảo hiểm; sổ không mất.

## Khi review bảo mật

Xếp lỗi theo thứ tự ở mục "Giữ cái gì". Mỗi lỗi nói rõ ai làm được, từ đâu, mất gì; không chỉ ra được đường vào thì ghi là gợi ý, không phải lỗi. Đổi một trong các điều đã chấp nhận thì hỏi chủ sổ trước, rồi sửa trang này cùng PR.

- [ ] Kiểm lại 2027-01-25: sáu điều đã chấp nhận còn đúng không (login, nhóm Zalo đang bật bot, dữ liệu gửi ra ngoài, nick của kênh Zalo); đếm số PR về quyền, bot hay triển khai có dùng trang này. Không ai dùng thì gộp vào `docs/van-hanh.md`.
