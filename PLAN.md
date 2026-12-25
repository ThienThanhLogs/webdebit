# PLAN — trọng tâm hiện tại

## Trọng tâm từ 22/12/2026

- [PRODUCT-OPERATING-01](docs/decisions/product-operating-01.md): áp dụng thử [Product Operating Model](product/README.md) vào [SK-001 · Hiệu quả sử dụng Sổ khách](product/initiatives/sk-001.md); initiative giữ bằng chứng, trạng thái và bước tiếp theo.
- Kiểm mục tiêu và đo baseline của người nhập trước khi tiếp tục các thay đổi lớn. Các PR thiết kế hiện có được liên kết trong initiative; không suy trạng thái release từ merge.
- Sau pilot đánh giá kết quả và cải thiện quy trình (gồm cách màn Theo dõi việc phản ánh merge/release/validation theo phạm vi riêng), rồi mới mở rộng sang mảng khác.
- Các việc nghiệp vụ tạm dừng vẫn chờ giao riêng theo AGENTS. Mốc chuyển Sheet và bàn giao bên dưới giữ làm hồ sơ có ngày.

## Hồ sơ chuyển Sheet (cập nhật 29/11/2026; đoạn đầu và bảng P1–P6 sửa 4/12/2026)

Mục tiêu của giai đoạn chuyển đổi: **từ 1/12/2026 web là nơi nhập duy nhất của sổ nợ** ([`WEB-CHINH-01`](docs/decisions/web-chinh-01.md)).
Web đã là sổ chính thức từ 25/11/2026. Tới hết 30/11 người nhập vẫn gõ Sheet, máy chép theo nhưng chỉ *thêm* cái web chưa có,
không đè cái web đã có. Cái gì chạy ở đâu, ai biết khi nó dừng: [van-hanh.md](docs/van-hanh.md). Lộ trình theo mốc:
[roadmap](docs/roadmap.md).

Câu chốt 29/11/2026 "từ tối 29/11 không còn dùng Claude" không còn đúng: từ 1/12 người dùng lại giao việc cho Claude (P4 và
các PR sau đó). Tắt máy theo Sheet sổ nợ đã chạy xong 1/12/2026 ([nhật ký](docs/deploys/2026-12-01-tat-may-theo-sheet.md)).
Đóng băng tính năng mới ([`DONG-BANG-01`](docs/decisions/dong-bang-01.md)) đã bỏ ngày 3/12/2026.

Mỗi dòng ghi trạng thái kèm ngày của chính nó; dòng nào ngày cũ thì kiểm lại trước khi dựa vào. Bản 23/11/2026 (web chạy theo
Sheet, chờ xét cuối tháng) xem lịch sử Git.

## Trước và trong ngày 1/12

Kiểm 4/12/2026 khoảng 07:10 giờ VN, chỉ đọc: Lịch sử trên DB của `hao`, timer, journal API, log sửa Sheet, quyền chia sẻ của
file Sheet sổ nợ. Không ghi tên người, tên khách hay số tiền vào đây.

| # | Việc | Ai | Trạng thái 4/12 | Bằng chứng cần |
| --- | --- | --- | --- | --- |
| P1 | Người nhập đi thử từng đường nhập trên `hao` bằng login của mình | Người nhập, chủ sổ ở cạnh | ĐANG DÙNG THẬT, chưa có bảng kết quả. Lịch sử từ 1/12 tới sáng 4/12: một login khác chủ dự án ghi 70 dòng (1–3/12) trên 15 sổ, đúng tên mình, gồm gõ giá (43), phụ phí, phiếu thu, ảnh phiếu, hủy phiếu, mở/khóa tháng, sửa dòng sổ gốc; chủ dự án ghi 49 dòng. Journal API: 4 login đã mở web từ 1/12, 2 login có ghi. Bảng kết quả của [bài làm thử](docs/bai-thu-nhap-web.md) vẫn trống, nên chưa biết người nhập vướng chỗ nào | Bảng kết quả điền đủ, hoặc người nhập nói chỗ vướng |
| P2 | Đối soát cuối tháng 11 | Chủ dự án | XONG 10/12/2026: người dùng chốt người nhập đã chuyển sang web từ 1/12, web là số đúng, không đối chiếu hay sửa theo Sheet nữa. Rà cùng ngày, chỉ đọc (bảng chi tiết có tên khách và số tiền ở thư mục bằng chứng audit trên `hao`): phần lớn mục lệch có lời giải (web đi trước, VAT ghi khác cách, chuyến đã chuyển sổ, khác chữ ô container, tab đặt tên khác); 9 sổ còn khác Sheet (64, 82, 104, 108, 114, 153, 232, 239, 252), giữ số web. Đợt 2 gỡ mã Sheet hết chờ mục này | [Kết luận rà](docs/deploys/2026-12-10-audit-chuyen-han-thang-11.md) |
| P3 | Giữ tháng 11 mở ở sổ còn chuyến chưa giá, khóa lại sau 15/12 | Máy: timer `webdebit-giu-mo-thang`, `webdebit-khoa-lai-thang` | ĐANG CHẠY. Hai timer bật. Lượt 23:30 ngày 30/11 mở tháng 11 ở 24 sổ còn chuyến chưa giá (24 dòng Lịch sử `giu-mo-thang`); các lượt sau không phải ghi, không lỗi. Số sổ còn chuyến chưa giá: 22 (1/12), 20 (2/12), 14 (3/12). Lượt khóa lại chạy 00:30 ngày 16/12 ([nhật ký](docs/deploys/2026-11-25-giu-mo-thang-11.md)) | Journal và Lịch sử của lượt khóa lại 16/12 |
| P4 | Tắt máy theo Sheet sổ nợ, giữ máy theo booking | Claude, người dùng cho chạy | XONG 1/12, bước 7 đạt lúc 07:16 ([nhật ký](docs/deploys/2026-12-01-tat-may-theo-sheet.md)). Kiểm lại 4/12: từ 1/12 người làm `may-theo-sheet` chỉ thêm chuyến theo booking (41 dòng `paste`) và hai lần lấy chữ nơi đi theo booking lúc 22:33 ngày 1/12 (`sheet_conflict_resolved`, cờ `text` giữ ở bước 3, bản chụp là CONT_NGUON); không `price_edit`, không `receipt`. Phép kiểm ở bước 7 đếm cả `sheet_conflict_resolved` nên nay sẽ báo nhầm | Nhật ký trong `docs/deploys/` |
| P5 | Khóa Sheet sổ nợ, chỉ cho xem | Chủ file Sheet hoặc chủ sổ | CHƯA, và Sheet vẫn đang được gõ. Quyền chia sẻ như cũ: chủ file là login người nhập, thêm một người quyền sửa, còn lại xem. Log sửa Sheet 1–3/12: 476 lần sửa trên 30 tab (gồm TONG và một tab bản sao), lần cuối 20:57 ngày 3/12; log không gồm lần sửa qua API. Máy đã thôi chép, nên gì chỉ gõ trên Sheet thì web không có. Chủ file không tự hạ mình thành người xem được: muốn khóa phải chuyển chủ file hoặc bảo vệ các tab | Không ai còn quyền sửa, hoặc các tab được bảo vệ; log sửa Sheet không còn dòng mới |
| P6 | Chỗ ghi tạm khi `hao` sập giữa ngày | Người dùng ghim link sổ tạm trong nhóm chat | XONG phần chuẩn bị 4/12 ([`GHI-TAM-01`](docs/decisions/ghi-tam-01.md), [ghi tạm khi web dừng](docs/ghi-tam-khi-web-dung.md)): file sổ tạm đã lập và chia sẻ quyền sửa cho người nhập; E2 của [checklist chuyển hẳn](docs/chuyen-han-checklist.md) ĐẠT. Không diễn tập (người dùng bỏ 4/12), quy trình chưa chạy thật. Còn: ghim link trong nhóm chat. `hao` chạy liền từ 06:38 ngày 28/11, sau lần mất điện cùng ngày | Người dùng báo đã ghim link |

Sếp hay ai khác muốn tự xem web thì cần thêm login vào danh sách cho phép ([`ACCESS-01`](docs/decisions/access-01.md)).

## Bàn giao vận hành

| Việc | Trạng thái 28/11 |
| --- | --- |
| Người quản trị thứ hai cho tổ chức GitHub, tailnet Tailscale, healthchecks.io; email cảnh báo tới hơn một người | CHƯA. Tổ chức GitHub có 1 thành viên, cũng là admin. Tailnet và healthchecks.io dùng tài khoản của chủ dự án; mọi email cảnh báo tới một hộp thư. Chưa kiểm danh sách quản trị tailnet |
| Bản khóa age thứ hai (USB hoặc giấy) và ít nhất một PC kéo bản sao ở lại công ty | Không có bằng chứng trong repo ([runbook O6](docs/v7-deploy-runbook.md#o6-theo-dõi-và-rollback)) |
| Nguồn điện cho `hao` (laptop không pin, một ổ HDD) | CHƯA |
| Các tài khoản dịch vụ khác cần người giữ: Cloudflare (DNS cổng 8445), Google Cloud (tài khoản dịch vụ đọc Sheet), key Anthropic của trang Nhật ký | Chưa kê ai giữ |

## Sau 1/12, không chặn

- Pillow 13.1.0 (dự kiến 2/1/2027) vá lỗi `ImageMath` mà Dependabot đang báo; mã của mình không dùng tới phần này. Merge PR nâng bản chỉ đổi file ghim, còn phải cài tay ở ba nơi: venv bot Zalo trên `hao` ([cách cài](docs/v7-deploy-runbook.md)), `agent-venv` và `ocr2-venv` trên PC `anhhao` ([lần trước](docs/deploys/2026-12-25-zalo-agent-pillow-13.md)). `zalo_agent_release.ps1` không cài gói Python.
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
