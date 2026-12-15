# Vá WeChat của Hermes Telegram và tạo lại container trên `hao` (HERMES-HAO-01, 15/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` lúc 15:28–15:35 giờ VN ngày 15/12/2026, ĐÃ KIỂM CHỨNG phần nêu ở bảng kiểm.** Người dùng giao trong chat
("Có, vá ngay") sau khi Claude nêu nguyên nhân và việc Hermes sẽ ngắt vài phút. Theo [`HERMES-HAO-01`](../decisions/hermes-hao-01.md) và
[`TU-LAM-01`](../decisions/tu-lam-01.md). Không đụng DB, API hay sổ.

| Mục | Kết quả |
| --- | --- |
| Code | `scripts/hermes-hao/patch_weixin_poll.py` ở commit `67d1aa8b` của nhánh, SHA-256 `65e044c6e31e93fb…` trùng giữa repo và `hao`; chạy trước khi merge |
| Đổi | một dòng trong `/opt/data/plugins/weixin/adapter.py` (plugin 2.0.0); hai container `hermes-telegram` tạo lại từ `compose.yaml` đang cài, cùng digest image |
| Backup | `/srv/backups/hermes-telegram-20261215-truoc-va-wechat/` (root 0700): cả volume lúc Hermes đã tắt, và `/opt/webdebit-hermes`; đọc lại khớp |
| Phiên điều phối | Không còn phiên điều phối đang chạy để xin lượt ghi; lượt `Deploy hao` trước đó đã xong |

## Nguyên nhân 524

- `ilinkai.wechat.com` đứng sau TencentEdgeOne. Plugin xin chờ 35 giây, cổng cắt ở khoảng 15 giây và trả 524 (trong log, hai lỗi liền nhau
  cách khoảng 17 giây, gồm 2 giây nghỉ). Khoảng 3.200 dòng lỗi mỗi ngày từ 5/12, và cứ ba lượt thì nghỉ 30 giây.
- Phiên đăng nhập không hỏng: gọi bằng token giả thì nhận ngay `errcode -14`, còn token thật được giữ chờ. Người dùng nhắn thử lúc 15:21 thì
  tin tới và Hermes trả lời, trước khi vá.
- Bản plugin 2.0.2 vẫn giữ dòng này.

## Container mất dấu

`docker exec` vào hai container báo `task ... not found`; thư mục chạy của chúng trong containerd không còn, chưa rõ vì sao (container khác
cũ hơn vẫn bình thường). `docker compose stop` báo "Stopped" nhưng sáu tiến trình cũ vẫn sống, không còn mạng. `sudo kill` không nằm trong
danh sách không mật khẩu, nên dừng bằng `systemctl stop docker-<id>.scope` cho đúng hai container, kiểm không còn tiến trình nào rồi mới dựng
lại. Còn sót hai tiến trình `containerd-shim` rỗng của hai container cũ.

## Kiểm

| Kiểm | Kết quả |
| --- | --- |
| Test tái hiện 524 | đỏ khi chưa vá, xanh khi vá (`test_hermes_hao_scripts.py`) |
| Vá thử trên bản sao adapter thật | đúng một dòng đổi; chạy lần hai không đổi gì |
| Sau khi dựng lại | một tiến trình gateway; `docker exec` chạy được, uid 10000; Telegram và WeChat `connected`; công cụ `so` đăng ký 27 công cụ; cổng ra không có `DENY` |
| 524 sau khi dựng lại | 0 dòng trong 8 phút đầu (15:35–15:43), không lỗi hay cảnh báo WeChat nào; nhịp cũ là khoảng 18 dòng |
| Tra sổ qua WeChat | hai lượt của người dùng lúc 15:27 gọi `tim_khach` và `no_khach`, không lỗi (trước khi vá) |

## Hoàn tác

Chép lại `adapter.py` từ bản sao lưu (hoặc `hermes plugins update weixin`), rồi `up -d --force-recreate`. Hỏng dữ liệu thì dừng hai container và
giải nén `volume.tar.gz` vào volume.

## CÒN MỞ

- Chưa có tin WeChat nào của người dùng sau khi vá.
- Hai tiến trình `containerd-shim` sót lại không giữ gì, hết khi `hao` khởi động lại; chưa rõ vì sao containerd mất dấu hai container.
- Plugin có bản 2.0.2, chưa cập nhật; cập nhật thì vá lại theo runbook.
