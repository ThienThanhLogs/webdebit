# CANH-SHEET-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt ngày 2/12/2026: **Sheet lên web gần thời gian thực bằng cách hỏi Google giờ sửa file** (cách B), không để Sheet
tự báo cho web (cách C).

Cách làm do Claude đặt (ĐỀ XUẤT, trong phạm vi câu đã chốt):

1. **Máy canh Sheet** `tools/v7_sheet_watch.py` trên `hao` (service `webdebit-sheet-watch`, chạy liên tục) hỏi Drive API giờ sửa
   của CHAU_HAO và file booking 30 giây một lần. Máy chỉ đọc thông tin file (scope `drive.metadata.readonly`), không đọc nội dung.
2. **File đổi thì đợi file đứng yên 60 giây rồi mới đọc**, để không đọc dòng đang gõ dở. Gõ liền tay không nghỉ đủ 60 giây thì
   đọc sau 5 phút.
3. **Đọc bằng đúng đường của nút "Làm mới"** ([spec](../../specs/v7-sheet-refresh.md)): máy ghi file tín hiệu, unit `.path` chạy
   các runner chỉ đọc. Không thêm đường ghi tiền: máy tự dán chuyến và ghi phụ phí PS chạy như cũ, theo bản chụp mới hơn.
4. **Lịch 15 phút giữ nguyên làm lưới đỡ.** Máy canh lớn ([`CANH-BAO-01`](canh-bao-01.md)) báo khi máy canh Sheet quá 10 phút không
   hỏi được Google.

Trễ dự kiến từ lúc sửa xong tới lúc lên web: khoảng 1,5–3 phút. Gồm 60 giây đứng yên, nhịp hỏi 30 giây, lượt đọc khoảng 22 giây
(đo trên `hao` 2/12/2026) và nhịp nền dán chuyến của API mỗi phút.

Sửa 3/12/2026: con số trên bỏ sót 90 giây hộp việc chờ bản chụp đứng yên, lượt nền và nhịp 60 giây của trang; thực tế ước 3–6
phút. [`SO-DOI-TUC-THI-01`](so-doi-tuc-thi-01.md) rút 90 giây xuống 15 giây cho lượt đọc theo tín hiệu, nhịp nền xuống 5 giây và
cho trang tải lại ngay khi máy dán xong: còn khoảng 1,5–2,5 phút. Đo trên `hao` cùng ngày: 2,3–2,7 phút, vì hộp việc đọc lại cả
253 sổ mất khoảng 35 giây trước khi dán ([số đo](so-doi-tuc-thi-01.md#số-đo-trên-hao-3122026)).

**Vì sao không dùng cách C** (Apps Script bắt sự kiện sửa ô rồi gọi về web):

- Chỉ nhanh hơn B khoảng 30 giây, vì lượt đọc và nhịp dán chuyến cách nào cũng phải qua.
- Không gắn được script vào file booking của đối tác, nguồn chuyến chính từ 2/12/2026.
- Sự kiện sửa ô không bắt thay đổi do công thức, IMPORTRANGE hay ghi qua API.
- Phải mở một cổng của `hao` ra Internet; hiện `hao` chỉ nằm trong Tailscale.

Cách A (rút lịch 15 phút xuống 1–2 phút) đọc lại toàn bộ Sheet mỗi lượt dù không ai sửa, nên không chọn.

## Ngày / nguồn

2/12/2026, chat. Người dùng hỏi có cách sync từ Sheet real time không. Claude nêu ba cách A, B, C, đề xuất B và hỏi "Bạn cho phép
làm cách B ngoài đóng băng không?". Người dùng hỏi so sánh B và C, rồi trả lời "LÀM b". Trước khi viết mã, Claude kiểm trên `hao`:
Drive API của dự án Google đã bật, tài khoản dịch vụ đọc được giờ sửa của cả hai file.

## Hiệu lực và giới hạn

ĐÃ CHỐT 2/12/2026 (cách B), là ngoại lệ của [`DONG-BANG-01`](dong-bang-01.md). Unit cài tay theo
[runbook](../v7-deploy-runbook.md#máy-canh-sheet--đọc-sheet-ngay-khi-file-nguồn-đổi-canh-sheet-01). Không đổi DB, quyền ghi hay
quy tắc tiền.

ĐÃ TRIỂN KHAI trên `hao` 3/12/2026 (release `475afcf`, [nhật ký](../deploys/2026-12-03-may-canh-sheet.md)). ĐÃ KIỂM CHỨNG bằng
một lượt giả đổi mốc: máy phát tín hiệu, runner chạy ngoài lịch, bản chụp mới sau 14 giây. Chưa có lượt người sửa thật.

Giới hạn:

- Gõ liền tay thì sau 5 phút máy vẫn đọc giữa chừng. Lịch 15 phút vốn cũng đọc giữa chừng được.
- Tín hiệu đến lúc runner đang chạy thì systemd gộp vào lượt đó. Sửa trong lúc ấy chờ lần sửa sau hoặc lượt 15 phút.

CÒN MỞ:

- Chưa đo Google mất bao lâu từ lúc gõ tới lúc giờ sửa đổi. Đo bằng một lần sửa thử có ghi giờ, so với `lag_seconds` trong journal,
  rồi chỉnh 60 giây hay 30 giây nếu cần.
