# PLAN — hiện tại (cập nhật 29/11/2026; đoạn đầu sửa 4/12/2026)

Mục tiêu gần nhất: **từ 1/12/2026 web là nơi nhập duy nhất của sổ nợ** ([`WEB-CHINH-01`](docs/decisions/web-chinh-01.md)).
Web đã là sổ chính thức từ 25/11/2026. Tới hết 30/11 người nhập vẫn gõ Sheet, máy chép theo nhưng chỉ *thêm* cái web chưa có,
không đè cái web đã có. Cái gì chạy ở đâu, ai biết khi nó dừng: [van-hanh.md](docs/van-hanh.md). Lộ trình theo mốc:
[roadmap](docs/roadmap.md).

Câu chốt 29/11/2026 "từ tối 29/11 không còn dùng Claude" không còn đúng: từ 1/12 người dùng lại giao việc cho Claude (P4 và
các PR sau đó). Tắt máy theo Sheet sổ nợ đã chạy xong 1/12/2026 ([nhật ký](docs/deploys/2026-12-01-tat-may-theo-sheet.md)).
Đóng băng tính năng mới ([`DONG-BANG-01`](docs/decisions/dong-bang-01.md)) đã bỏ ngày 3/12/2026.

Mỗi dòng ghi trạng thái kèm ngày của chính nó; dòng nào ngày cũ thì kiểm lại trước khi dựa vào. Bản 23/11/2026 (web chạy theo
Sheet, chờ xét cuối tháng) xem lịch sử Git.

## Trước và trong ngày 1/12

| # | Việc | Ai | Trạng thái 28/11 | Bằng chứng cần |
| --- | --- | --- | --- | --- |
| P1 | Người nhập đi thử từng đường nhập trên `hao` bằng login của mình | Người nhập, chủ sổ ở cạnh | CHƯA: bảng kết quả của [bài làm thử](docs/bai-thu-nhap-web.md) còn trống. Lịch sử 7 ngày tới 28/11: 14/208 dòng do người, cùng 1 login; danh sách cho phép có 3 login | Bảng kết quả điền đủ; Lịch sử ra đúng tên từng người |
| P2 | Đối soát cuối tháng 11, lượt so Sheet cuối cùng còn giá trị | Máy mỗi giờ; chủ sổ đọc kết quả | 1/12: lượt cuối 22:05 ngày 30/11 có 237 sổ khớp, 9 lệch tổng, 7 chỉ có trên web, 1 chỉ có trên Sheet; file đã chép. Chủ sổ chưa rà | `reconcile.json` của lượt cuối 30/11 chép vào thư mục bằng chứng (bước 1 của runbook ở P4) |
| P3 | Giữ tháng 11 mở ở sổ còn chuyến chưa giá, khóa lại sau 15/12 | Máy: timer `webdebit-giu-mo-thang`, `webdebit-khoa-lai-thang` | Lịch đặt 25/11, cả hai timer đang bật (kiểm 28/11); lượt ghi đầu 23:30 ngày 30/11 ([nhật ký](docs/deploys/2026-11-25-giu-mo-thang-11.md)) | Dòng Lịch sử người làm `giu-mo-thang` |
| P4 | Tắt máy theo Sheet sổ nợ, giữ máy theo booking | Codex (người dùng giao) hoặc người biết dòng lệnh, từ PC có `ssh hao` và `sudo` | 1/12: ĐÃ CHẠY trên `hao` (Claude, người dùng cho chạy bước 1–6), bước 7 đạt lúc 07:16 ([nhật ký](docs/deploys/2026-12-01-tat-may-theo-sheet.md)). Từng lệnh, kiểm và cách lùi: [file cho ngày 1/12](docs/tat-may-theo-sheet-ngay-1-12.md). Đã diễn tập trên bản sao 29/11, tổng nợ không đổi ([nhật ký](docs/deploys/2026-11-29-dien-tap-duong-nhap-tien.md)) | Nhật ký trong `docs/deploys/`; bước 7 của file đạt |
| P5 | Khóa Sheet sổ nợ, chỉ cho xem | Chủ sổ | CÒN MỞ, đề xuất làm cùng ngày 1/12 | Quyền chia sẻ của file |
| P6 | Chỗ ghi tạm khi `hao` sập giữa ngày | Chủ sổ chọn cách và viết thành trang | CHƯA có quy trình (E2 của [checklist chuyển hẳn](docs/chuyen-han-checklist.md)). Ngày 28/11 `hao` tắt từ 04:48 tới 13:38 sau một lần mất điện | Quy trình một trang |

Sếp hay ai khác muốn tự xem web thì cần thêm login vào danh sách cho phép ([`ACCESS-01`](docs/decisions/access-01.md)).

## Bàn giao vận hành

| Việc | Trạng thái 28/11 |
| --- | --- |
| Người quản trị thứ hai cho tổ chức GitHub, tailnet Tailscale, healthchecks.io; email cảnh báo tới hơn một người | CHƯA. Tổ chức GitHub có 1 thành viên, cũng là admin. Tailnet và healthchecks.io dùng tài khoản của chủ dự án; mọi email cảnh báo tới một hộp thư. Chưa kiểm danh sách quản trị tailnet |
| Bản khóa age thứ hai (USB hoặc giấy) và ít nhất một PC kéo bản sao ở lại công ty | Không có bằng chứng trong repo ([runbook O6](docs/v7-deploy-runbook.md#o6-theo-dõi-và-rollback)) |
| Nguồn điện cho `hao` (laptop không pin, một ổ HDD) | CHƯA |
| Các tài khoản dịch vụ khác cần người giữ: Cloudflare (DNS cổng 8445), Google Cloud (tài khoản dịch vụ đọc Sheet), key Anthropic của trang Nhật ký | Chưa kê ai giữ |

## Sau 1/12, không chặn

- Máy Zalo (`msi`): mở lại Zalo (29/11 máy canh báo chưa mở hơn 40 giờ); cập nhật agent lên bản có Pillow 13 bằng `cong-no-web-handoff/tools/zalo_agent_release.ps1`, chạy trên chính `msi`.
- Gỡ mã và giao diện theo Sheet sổ nợ sau khi tắt máy, không bắt buộc: chép giá, chép phiếu, đối soát so Sheet, [`KIEM-TONG-01`](docs/decisions/kiem-tong-01.md), audit chuyển hẳn. Từng đợt ở [spec](specs/go-ma-theo-sheet-so-no.md), sớm nhất 4/12.
- Người dùng tự đi hết luồng trên `hao`: xuất debit note đối chiếu mẫu ([`DEBIT-NOTE-02`](docs/decisions/debit-note-02.md)), xóa một dòng điều chỉnh ([`XOA-DC-THANG-01`](docs/decisions/xoa-dc-thang-01.md)), kết luận CHỜ KIỂM, cấn trừ hai sổ.
- 17 tháng cũ đang mở ở 9 sổ (đo 28/11): khóa lại.
- Khách còn mở của [`SONG-SONG-03`](docs/decisions/song-song-03.md) mục (2): chủ nghiệp vụ xác định số phải thu.
- Đã dừng trong thời đóng băng (bỏ 3/12/2026), chờ người dùng giao lại từng việc:
  - sổ tiền ([`SO-TIEN-01`](docs/decisions/so-tien-01.md)): P0-a ở hai PR nháp ThienThanhLogs/webdebit#639, ThienThanhLogs/webdebit#649, chưa chạy trên `hao`;
  - thu chi tự sinh: bản bấm thử ThienThanhLogs/webdebit#632;
  - Đội xe đợt 3 (dầu, sửa chữa, định phí, lãi lỗ): chưa làm, câu hỏi mở trong [spec](specs/chi-phi-xe-01.md);
  - bot Zalo hỏi đáp ([`ZALO-BOT-01`](docs/decisions/zalo-bot-01.md)): mã đã merge, chưa cài trên `hao`; báo thu chi qua Telegram ([`TELEGRAM-01`](docs/decisions/telegram-01.md)): code xong, cờ tắt;
  - đổi tên sổ khách trên web: chưa có hàm hay màn nào, lần đổi duy nhất (sổ 123, 24/11) làm tay bằng SQL theo
    [nhật ký](docs/deploys/2026-11-24-lien-ket-khach.md); người dùng 29/11/2026 chọn để sau khi bỏ đóng băng. Lúc làm, giữ các luật
    tên sổ của [`KHACH-WEB-01`](docs/decisions/khach-web-01.md) (`INVALID_BOOK_NAME`, `BOOK_EXISTS`), ghi Lịch sử trước → sau và kiểm
    cái gì còn dùng tên sổ làm khóa sau khi gỡ mã theo Sheet. Trước đó, cần đổi gấp thì Claude đổi tay như lần 24/11.
- Mã cũ thời V6/M1 trong repo đã gỡ 28/11/2026 cùng ba job CI của nó. Còn giữ `pg_ledger_schema.sql` (đã ghi đầu file là lịch sử): diễn tập triển khai V7 (`rehearse_v7_deploy.py`) dựng DB cũ giả từ nó. Trên `hao` còn DB cũ `webdebit_ledger`, `webdebit_pilot_system`, role của chúng và hai trang xem cũ trong `/opt` (đã tắt từ 18/11): giữ nguyên, chưa quyết gỡ. `webdebit_export_connector.py` **không** phải mã cũ: máy chụp Sheet trên `hao` (15 phút một lần) nạp nó.
- Mục chưa đạt khác của [checklist chuyển hẳn](docs/chuyen-han-checklist.md): hai người cùng sửa một sổ, tốc độ khi dán nhiều chuyến, dựng lại trên máy thật.

Cập nhật bảng khi trạng thái đổi.
