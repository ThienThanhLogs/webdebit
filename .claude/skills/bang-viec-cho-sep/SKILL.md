---
name: bang-viec-cho-sep
description: Gõ thẻ lên màn Theo dõi việc cho sếp (THEO-DOI-01) bằng tools/the_viec.py trong repo webdebit. Dùng khi nhận việc đáng kể (tính năng, sửa lỗi người dùng thấy), khi mở PR, khi việc chờ người dùng/sếp chọn, khi dừng giữa chừng, và trước khi báo xong việc đổi giao diện (ảnh Trước/Sau, bản bấm thử).
---

**Mục đích:** sếp theo dõi việc trên màn Theo dõi việc mà không đọc PR. Quyết định gốc: [`THEO-DOI-01`](../../../docs/decisions/theo-doi-01.md).

**Phạm vi file:** chỉ gọi `python cong-no-web-handoff/tools/the_viec.py` (gọi API của `hao` từ PC) và `node cong-no-web-handoff/preview/ban-thu.js`; ảnh và bản thử để ngoài repo, không commit.

**Các bước**
1. **Thấy lỗi tiền mà chưa sửa ngay:** gõ thẻ ngay, chưa cần PR: `the_viec.py them "Lỗi tiền: <người dùng thấy gì>" --mang <khu> --cot sap`. Tên bắt đầu đúng `Lỗi tiền` thì máy soi việc rơi xếp lên đầu ([`VIEC-KHONG-ROI-01`](../../../docs/decisions/viec-khong-roi-01.md)). **Nhận việc đáng kể:** `the_viec.py them "<tên việc bằng lời thường>" --mang <khu> --cot dang --mo-ta "<người dùng thấy gì khác, một câu>"`. Khu là một trong `so-khach`, `bao-cao`, `doi-xe`, `quan-tri`, `he-thong` ([`THEO-DOI-02`](../../../docs/decisions/theo-doi-02.md) điểm 8); thẻ có PR đã đo thì máy tự đổi theo file code. Xem mã việc bằng `the_viec.py xem`.
2. **Mở PR:** `the_viec.py pr <mã việc> <số PR>`: thẻ tự chạy theo PR, merge là sang Đã lên web. PR chưa gắn việc nào thì máy tự thêm thẻ (tên do Claude viết lại); gắn PR vào việc của mình thì thẻ máy thêm tự bỏ. Chi tiết kỹ thuật máy lấy từ nội dung PR, nên viết PR có phần kỹ thuật đủ.
3. **Chờ người dùng hoặc sếp chọn:** `the_viec.py chuyen <mã> quyet` rồi `the_viec.py sua <mã> --ghi-chu "<cần chọn gì>"`. **Dừng giữa chừng:** `the_viec.py chuyen <mã> dung`.
4. **Việc đổi giao diện, trước khi báo xong:** dựng bản thử và chụp ảnh bằng dữ liệu giả (sẵn ở `preview/ban-thu-du-lieu/` hoặc tự viết):
   - Trước: `node cong-no-web-handoff/preview/ban-thu.js --trang <trang>.html --du-lieu <dữ liệu giả> --tu origin/main --anh truoc.png`
   - Sau: cùng lệnh, bỏ `--tu`, thêm `--ra ban-thu.html --anh sau.png`; `--bam "<selector>"` để mở đúng chỗ.
   - Gắn vào thẻ: `the_viec.py tep <mã> --truoc truoc.png --sau sau.png --ban-thu ban-thu.html`. Sửa nhỏ lên web không chờ duyệt ([`DUYET-THEO-LOAI-01`](../../../docs/decisions/duyet-theo-loai-01.md)) nên cặp ảnh này là chỗ duy nhất người dùng thấy mà nói bỏ: gắn trước khi merge.
5. **Việc đã lên:** `the_viec.py sua <mã> --trang <trang>.html` (không gạch đầu: Git Bash đổi `/…` thành đường Windows).

Với việc thuộc initiative, liên kết mã và hồ sơ initiative vào phần mô tả/chi tiết kỹ thuật của PR. Cột Đã lên web hiện suy từ merge; kiểm lượt triển khai và ai dùng riêng theo [Product Operating Model](../../../product/README.md).

**Hoàn thành khi:** thẻ của việc có mô tả, gắn PR, và (nếu đổi giao diện) có ảnh Trước/Sau cùng bản thử.

**Điều cấm:** chụp sổ thật (ảnh và bản thử chỉ dữ liệu giả); ghi tên khách, số tiền, số container lên thẻ; để lỗi thẻ chặn việc chính — thiếu `WEBDEBIT_WEB_URL` hoặc không tới được máy chủ thì báo một dòng rồi làm tiếp.
