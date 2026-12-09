# Tắt đường đẩy giấy bảo hiểm trên `msi` và task Windows (9/12/2026)

ĐÃ TRIỂN KHAI: trên `msi` lúc 20:43 giờ VN (13:43 UTC); task Windows `WebDebitInsuranceSync` trên `anhhao` tắt lúc 21:17 giờ VN (14:17 UTC).
Quyết định [`BAO-HIEM-ZALO-01`](../decisions/bao-hiem-zalo-01.md) (Q4, F2); danh sách job theo [`JOB-01`](../decisions/job-01.md).
Không đổi gì trên `hao`, không chạy `--apply` bằng tay, không ghi sổ.

- **Người cho chạy:** người dùng, chat ngày 9/12/2026, "Tắt đường MSI", trả lời câu hỏi cuối của
  [lần thử tắt task Windows](2026-12-09-thu-tat-task-windows-bao-hiem-zalo.md). Tắt task Windows theo lời giao trước đó qua phiên
  "Công việc còn tồn đọng": đủ (a) (b) (c) thì `Disable`, không xóa.
- **Lý do:** bộ xử lý `insurance` của agent trên `msi` cứ 15 phút đẩy đè snapshot trên `hao` bằng bản 37 dòng đứng từ 25/11/2026
  và xóa PDF mới. Bước nhập phải đọc lại giấy và giữ `job.lock` nhiều phút, nên bước ghi phí và task Windows bỏ lượt (chi tiết ở
  nhật ký lần thử).

## Các bước trên `msi` (13:43:42–13:44:17 UTC)

Một script PowerShell, chép vào thư mục tạm của `msi` rồi chạy bằng `powershell -File` (lệnh mã hóa dài quá giới hạn của cmd);
xóa file tạm sau khi chạy.

1. Sao lưu hai task bằng `Export-ScheduledTask` vào `D:\zalo-agent\backup\`:
   - `ZaloAgent-before-no-insurance-20261209.xml`: 4186 byte, SHA-256 đầu `8549CFB95AB0A2A8`;
   - `ZaloInsuranceSync-before-no-insurance-20261209.xml`: 3526 byte, SHA-256 đầu `5E04C0F21C1268C9`.
2. Bỏ `--insurance-target <đích>` khỏi tham số của task `ZaloAgent`. Chương trình, thư mục chạy và các cờ khác giữ nguyên; script so
   lại sau khi đổi.
3. Khởi động lại agent. Agent cũ có 6 tiến trình python (agent, tiến trình con OCR và WeChat): `Stop-ScheduledTask` còn để lại 1,
   `Stop-Process` dừng nốt. `Start-ScheduledTask` lúc 13:43:50 UTC: agent mới có 3 tiến trình, không tiến trình nào mang
   `--insurance-target`.
4. `Disable-ScheduledTask ZaloInsuranceSync` (lượt cuối 13:40:56 UTC, kết quả 0). Code và dữ liệu của task để nguyên.

## Kiểm sau khi tắt đường `msi` (chỉ đọc, 13:45–14:23 UTC)

- **Agent trên `msi`:** `status.json` chỉ còn ba bộ xử lý `bundle`, `money_images`, `wechat`, không lỗi. Lượt đẩy gói lên `hao`
  gần nhất 14:09 UTC; WeChat vẫn đăng nhập. Máy canh bỏ qua bộ xử lý không có trong `status.json`
  (`web/v7_machine.py`, vòng `ZALO_PROCESSORS`), nên thiếu `insurance` không sinh báo động.
- **Snapshot trên `hao`:** lượt đè cuối của `msi` lúc 13:41:06 UTC (37 dòng). Lượt đẩy của task Windows lúc 13:46 UTC đưa về 57
  dòng, 50 PDF, 31 dòng có booking. Các mốc đè cũ 13:56 và 14:11 UTC trôi qua không có gì ghi; thư mục PDF giữ 50 file.
- **Bước nhập** (5 phút): mỗi lượt 18/18 giấy trong hộp của `hao` đã biết, đọc lại 0, lỗi 0; không lượt nào còn giữ khóa nhiều phút.
- **Bước ghi phí:** lượt 14:00 và 14:15 UTC lấy được khóa, đọc 57 dòng, lỗi 0; không có giấy mới đủ điều kiện để ghi.
- **Task Windows:** lượt 13:46 UTC đẩy lại bản đủ; lượt 14:01 và 14:16 UTC thành công (57 dòng, nhận 28 PDF, lỗi 0).
- **Điều kiện (a) kiểm lại** bằng băm cặp container–booking (giá trị thật không rời PC): nhóm booking 7/7; hội thoại khác 1 tin, chưa
  có trên `hao` (đã biết). **(c):** lần ghé gần nhất 13:35 UTC, mở được nhóm, không `gap`.

## Tắt task Windows (14:17 UTC)

1. Lượt 14:16 UTC chạy xong lúc 14:16:58 UTC. Xuất task ra
   `D:\zalo-agent\backup\WebDebitInsuranceSync-before-disable-2-20261209.xml` (3878 byte, SHA-256 đầu `F01CC7C8758C8E84`); bản
   sao của lần thử trước vẫn còn.
2. 14:17:38 UTC: `Disable-ScheduledTask -TaskName WebDebitInsuranceSync`. Task từ `Ready` sang `Disabled`; không còn tiến trình
   `insurance_sync_job.py` nào.
3. Kiểm lúc 14:31:50 UTC: lượt 14:31 không chạy (lượt cuối vẫn 14:16:04 UTC). `hao` tự chạy tiếp: bước nhập 14:30 UTC 18/18
   giấy đã biết, lỗi 0; bước ghi 14:30 UTC đọc 57 dòng, lỗi 0; snapshot vẫn 57 dòng, 50 PDF; bản chép cho máy canh mới lúc
   14:31 UTC.

## Danh sách job

`insurance-sync-msi` (`ZaloInsuranceSync`) chuyển sang `off` kèm lý do: máy canh không báo task đang tắt, nhưng sẽ báo nếu có ai
bật lại (khi `msi` đã cài máy báo job). `insurance-sync-anhhao` giữ `retired`, sửa lý do. Bảng "Máy và việc" sinh lại bằng
`v7_jobs.py render`.

## Hoàn tác

- `msi`: `Register-ScheduledTask -TaskName ZaloAgent -Xml (Get-Content <file XML> -Raw) -Force`, rồi `Stop-ScheduledTask` và
  `Start-ScheduledTask ZaloAgent`; `Enable-ScheduledTask ZaloInsuranceSync`. Chỉ làm khi bộ dòng của `msi` đã mới lại, không thì
  `hao` lại bị đè như trước.
- `anhhao`: `Enable-ScheduledTask WebDebitInsuranceSync`.

## CÒN MỞ

- `hao` chỉ đọc nhóm booking. Tin booking ở hội thoại khác (1 tin từ lúc bộ đọc chạy) không vào `hao`: giấy của container đó không
  tự ghi phí, bị bỏ qua như ca không khớp.
- `msi` chưa cài máy báo job (task `Webdebit Job Report`), nên trạng thái `off` của `ZaloInsuranceSync` chưa được đối chiếu.
- Check healthchecks.io riêng cho nhóm bảo hiểm và nhóm máy PC: chờ người dùng tạo.
