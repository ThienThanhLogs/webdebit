# Máy canh bắt đầu canh bot WeChat trên `hao` (CANH-BAO-01, 23/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` 23/12/2026:** hai bước chuẩn bị lúc 06:11–06:34, merge PR #1107 lúc 07:03 (`0b6633c5`). **ĐÃ KIỂM CHỨNG trên `hao`** cùng buổi sáng: email thử
của cả hai check, và dừng thử thật từng dịch vụ của bot. Người dùng duyệt ba lần trong chat: hai bước chuẩn bị ("Approve both steps"), merge ("approve"), dừng thử
("Run it now"). Làm theo [runbook](../v7-deploy-runbook.md#bot-wechat-bổ-sung-23122026). Không đổi DB, tiền, quyền file nào của bot; không bật thêm nhật ký. Giờ dưới đây là giờ VN.

## Chuẩn bị trước khi merge

| Lúc | Việc | Kết quả |
| --- | --- | --- |
| 06:10 | Đọc trước khi ghi | bot, kênh, API `active`; máy canh `"ok": true`, `"checks": 6`; không phiên nào khác đang ghi `hao` |
| 06:11 | Đặt drop-in `bot-wechat.conf` (root, 644), `daemon-reload`, chạy một lượt máy canh thật ngay trước và ngay sau | hai lượt cùng một dòng: `"ok": true`, `"checks": 6`; `Result=success`, không có lỗi 226 |
| 06:12 | Đọc file trạng thái bằng `systemd-run` dưới `v7app`, có `ProtectSystem=strict`, `ProtectHome=true` và cùng dòng `BindReadOnlyPaths` | đọc được bản mới (22 giây tuổi); lượt sau 40 giây thấy bản mới hơn (2 giây tuổi). Ghi file và mở thư mục của bot đều bị chặn |
| 06:13–06:14 | Claude tạo hai check trên healthchecks.io trong Chrome của người dùng, đọc lại trên trang | `webdebit bot WeChat` 15 phút, chờ 20 phút; `webdebit bot WeChat trong ngày` 15 phút, chờ 45 phút; cả hai bật email, chưa nhận ping nào |
| 06:33–06:34 | Người dùng dán hai link vào script trên `hao` (Claude không gõ link). Script chặn link sai dạng, đảo chỗ hay trùng nhóm khác | `alert.env` thêm đúng hai dòng, các dòng khác không đổi, vẫn `root:v7app` 640; lượt máy canh sau đó `"ok": true`, `"checks": 6` |

Tới lúc này `"checks"` vẫn 6 là đúng: mã đang chạy chưa biết hai nhóm mới. Cố ý không ping thử hai check trước khi merge: ping đầu tiên bắt đầu đếm giờ, mà mã đang chạy
không ping tiếp thì 35 phút sau có email quá hạn nhầm.

`Deploy hao` của một PR khác (`0d74098e`) chạy xen giữa; lượt máy canh 06:34 chạy trên bản đó và vẫn sạch.

## Merge và thử email

| Lúc | Việc | Kết quả |
| --- | --- | --- |
| 07:03 | Merge qua hàng merge; `Deploy hao` xanh | `current` trỏ `0b6633c5`, nội dung khớp nhánh đã duyệt |
| 07:05 | Một lượt máy canh thật | `"checks": 8`, không có câu "Bot WeChat"; lượt mất 26 giây |
| 07:05:17 | `--test-fail wechat`, rồi `--test-fail wechatdem` | hai email DOWN tới hộp thư lúc 07:05:20, không quá 3 giây |
| 07:17 | Lượt theo lịch | hai email UP, tới lúc 07:17:20 và 07:17:22 |

## Dừng thử

Script chạy trên `hao` dưới một unit riêng (không phụ thuộc SSH), có hẹn giờ tự bật lại sau 5 phút nếu script hỏng. Dừng ngay trước lượt theo lịch để bot nghỉ ngắn. Bộ đếm câu hỏi của bot trống cả trước và sau khi thử.

| | Kênh `v7-wechat-kenh` | Bộ não `v7-wechat-bot` |
| --- | --- | --- |
| Dừng lúc | 07:45:48 | 08:00:46 |
| Câu máy canh báo | "kênh đã dừng hoặc bị tắt (v7-wechat-kenh): không nhận, không gửi được tin." | "bộ não đã dừng (v7-wechat-bot): không câu hỏi nào được trả lời." |
| Email DOWN tới | 07:47:17, sau 89 giây | 08:02:22, sau 96 giây |
| Bật lại | 07:47:18, nghỉ 90 giây; kênh `online` lúc 07:47:37 | 08:02:24, nghỉ 98 giây |
| Email UP tới | 07:48:46, lượt chạy tay | 08:17:18, lượt theo lịch |

Chỉ check đứng máy đổi trạng thái. Check trong ngày và check Zalo không có email nào trong lúc dừng thử. Sau thử: bốn dịch vụ `active`, kênh `online`, nhịp tim mới.

Hai con số 89 và 96 giây không phải thời gian chậm nhất, vì đã canh giờ dừng ngay trước lượt theo lịch. Unit dừng hẳn vào lúc bất kỳ thì chậm nhất khoảng 16 phút.
Treo hay mất kết nối thì chậm nhất 31 tới 34 phút: con số này tính ra và diễn tập trên WSL, chưa thử trên `hao`.

Gmail gộp các email cùng tiêu đề vào một luồng, nên email DOWN mới nằm dưới các email DOWN cũ, tách khỏi luồng UP.

## Backup

- Drop-in cũ và `systemctl cat` của unit: `/srv/v7-luu-tay/20261222T231119Z-bot-wechat-dropin`.
- `alert.env` trước khi thêm: `/srv/v7-luu-tay/20261222T233401Z-bot-wechat-link`.

## Hoàn tác

Theo thứ tự quay lại ở [runbook](../v7-deploy-runbook.md#bot-wechat-bổ-sung-23122026): Pause hai check, quay mã, rồi mới xóa drop-in và hai dòng link.

## CÒN MỞ

- Mục tiêu 20 phút trước đợt thử rộng vẫn là đề xuất ([`CANH-BAO-01`](../decisions/canh-bao-01.md#bổ-sung-23122026-bot-wechat-hỏi-đáp)).
- Check `webdebit mọi job` đỏ từ 07:02 vì job "Báo tin sếp" trên `anhhao` lỗi 2 lượt liền. Có từ trước khi merge, không thuộc việc này, chưa tìm nguyên nhân.
