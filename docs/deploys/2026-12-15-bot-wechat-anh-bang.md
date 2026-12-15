# Cài Pillow cho ảnh bảng của bot WeChat trên `hao` (WECHAT-BOT-01, 15/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` lúc 22:45 giờ VN ngày 15/12/2026, trước khi merge mã dùng tới nó.** Người dùng giao trong chat ("Làm đi") sau khi Claude đề xuất ảnh bảng. Theo [`WECHAT-BOT-01`](../decisions/wechat-bot-01.md) mục 7 và [`TU-LAM-01`](../decisions/tu-lam-01.md). Không đụng DB, API hay sổ.

| Mục | Kết quả |
| --- | --- |
| Đổi | `pillow` 13.0.0 vào `/opt/webdebit-zalo-bot/venv`, khóa hash như `zalo_bot/requirements.txt`, không kèm gói phụ thuộc |
| Backup | danh sách gói trước khi cài: `/srv/backups/zalo-bot-venv-20261215-1545.txt` (tên file theo giờ UTC), 16 gói |
| So trước và sau | chỉ thêm `pillow`; `anthropic` giữ 2.14.0 |
| Dịch vụ | không khởi động lại; `v7-zalo-bot`, `v7-zalo-kenh`, `v7-wechat-bot`, `v7-wechat-kenh` vẫn `active` |
| Phiên khác | không có phiên nào đang chạy để xin lượt ghi |

Venv chậm hơn file khóa: repo đã ghim `anthropic` 2.20.0 mà `hao` còn 2.14.0. Vì vậy chỉ cài riêng Pillow, không cài cả file.

## Kiểm

| Kiểm | Kết quả |
| --- | --- |
| Phông | `fonts-noto-core` và `fonts-noto-cjk` có sẵn, không cài thêm; ảnh mẫu dữ liệu giả vẽ trên `hao` đủ dấu tiếng Việt và chữ Hán |
| Ảnh theo màn Tổng quan | 7 loại danh sách vẽ trên `hao` bằng dữ liệu giả, khoảng 1 giây một ảnh, 135–260 KB; 30 khách tên dài 847 KB |
| Hỏi thật bằng mã của nhánh, trong thư mục tạm | lượt cuối 8/8 câu đúng loại: 6 câu danh sách có ảnh, 2 câu một con số chỉ có chữ; danh sách trễ xếp giảm dần |
| Tải ảnh giả lên CDN của WeChat | xin chỗ 200, tải lên 200, có mã ảnh; lệnh gửi tin bị chặn trong script nên không ai nhận |
| Ảnh tới điện thoại người hỏi | CHƯA KIỂM lúc ghi nhật ký này: cần mã đã merge và một câu hỏi thật từ người dùng |

## Hoàn tác

`/opt/webdebit-zalo-bot/venv/bin/pip uninstall pillow` rồi `systemctl restart v7-wechat-bot`: bot trở về trả lời bằng chữ.
