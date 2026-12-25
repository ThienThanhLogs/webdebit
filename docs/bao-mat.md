# Bảo mật: giữ cái gì, trước ai

ĐỀ XUẤT 25/12/2026, chờ chủ sổ đọc và chốt. Trang này gom các quyết định đã có, không đặt luật mới; lệch nhau thì tin file quyết định.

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
| Phiên AI làm nhầm | Xóa hay ghi sai dữ liệu | Sao lưu trước khi ghi, đối soát sau khi nạp ([`TU-LAM-01`](decisions/tu-lam-01.md)); bản sửa lỗi tiền chờ người xem và phiên khác review ([`SUA-LOI-01`](decisions/sua-loi-01.md)) |
| Máy hỏng hay mất | Mất sổ | Bản sao mã hóa ngoài máy ([`WAL-PITR-01`](decisions/wal-pitr-01.md)), [dựng lại máy](rebuild-hao.md), [ghi tạm](ghi-tam-khi-web-dung.md) |

## Không được phá khi sửa mã

- Quyền chặn ở máy chủ. Ẩn nút không phải là chặn.
- Web ghi tiền qua hàm của DB, không có quyền ghi thẳng vào bảng.
- Lịch sử chỉ thêm, không sửa, không xóa.
- Bot không có công cụ ghi. Thêm một đường máy tự ghi tiền thì cần quyết định riêng.
- Không mở trang, cổng hay webhook ra internet khi chưa có quyết định.
- AI không gõ, đọc hay in khóa. Chủ sổ tự dán khóa vào máy.

## Đã chấp nhận, đừng tự "sửa"

- **Không có người duyệt thứ hai cho việc nhập sổ.** Ai được vào thì sửa được mọi tháng; bù lại mọi lần sửa có trong Lịch sử ([`V6`](decisions/v6.md), [`BO-KHOA-THANG-01`](decisions/bo-khoa-thang-01.md)).
- **Merge là tự lên web,** không có người bấm duyệt ([hao-auto-deploy](hao-auto-deploy.md)). Đổi giao diện và sửa lỗi tiền vẫn chờ người.
- **Claude tự làm việc trên máy chủ** trong rào chắn của [`TU-LAM-01`](decisions/tu-lam-01.md).
- **Hỏi đáp đi qua bên thứ ba.** Anthropic nhận câu hỏi và phần sổ cần để trả lời, có tên khách và số tiền; Zalo và WeChat giữ tin hỏi đáp; Gemini nhận tin của nhóm nội bộ và ảnh tiền mà máy đọc không chắc ([`ZALO-BOT-01`](decisions/zalo-bot-01.md), [`WECHAT-BOT-01`](decisions/wechat-bot-01.md), [`ANH-GEMINI-01`](decisions/anh-gemini-01.md)).
- **Ai ở trong nhóm Zalo đã bật bot thì đọc được sổ** theo quyền của nhóm. Chủ sổ giữ ai được vào nhóm.
- **Kênh Zalo dùng thư viện không chính thức.** Nick có thể bị khóa; hỏng thì mất đường hỏi qua Zalo, không mất sổ.

## Khi review bảo mật

Xếp lỗi theo thứ tự ở mục "Giữ cái gì". Mỗi lỗi nói rõ ai làm được, từ đâu, mất gì; không chỉ ra được đường vào thì ghi là gợi ý, không phải lỗi. Đổi một trong các điều đã chấp nhận thì hỏi chủ sổ trước, rồi sửa trang này cùng PR.
