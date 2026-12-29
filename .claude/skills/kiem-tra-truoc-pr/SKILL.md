---
name: kiem-tra-truoc-pr
description: 'Kiểm tra bắt buộc trước khi commit hoặc mở PR trong repo webdebit: check, quét secrets, rà diff, đối chiếu phạm vi. Dùng khi người dùng nói "sẵn sàng PR", "kiểm trước commit" hoặc khi chuẩn bị mở PR.'
allowed-tools: Bash(npm run check), Bash(npm run check:may), Bash(node --test *), Bash(node scripts/check-secrets.js*), Bash(node scripts/ban-truoc-lam-sau.js*), Bash(node scripts/review-tien.js *), Bash(git status*), Bash(git diff*), Bash(git log*), Read, Grep, Glob
---

**Mục đích:** bảo đảm nhánh chỉ chứa phần nhiệm vụ, sạch secrets/dữ liệu thật và `npm run check:may` xanh.

**Phạm vi file:** chỉ đọc; không sửa, không stage.

**Các bước**
1. `node scripts/ban-truoc-lam-sau.js`: đọc lại mục tiêu đã ghi; diff làm đúng điều đó, không thiếu ý nào, không thừa việc khác ([`BAN-TRUOC-01`](../../../docs/decisions/ban-truoc-01.md)). `git status` và `git diff --stat`: mọi file đều thuộc nhiệm vụ; không có `captures/`, dump, `.env*`, export Sheet, ảnh khách.
2. `node scripts/check-secrets.js` (diff đã stage; thêm `--all` để quét mọi file đã theo dõi). Phải thoát 0.
3. Đồng bộ xong nhánh với `origin/main`; với bản sửa lỗi, chạy lại test đúng lỗi và chờ xanh. Sau đó chạy `npm run check:may` một lần ở nền trên bản cuối, chờ mã thoát 0; đã xanh mà chưa file nào đổi thì dùng luôn kết quả đó (bỏ bộ test trình duyệt đầy đủ, GitHub chạy; sửa màn nào thì thêm `node --test <file test trình duyệt của màn>`). Ghi rõ bước nào SKIP. Bộ đầy đủ kiểm bằng `ci-ok` sau khi push ([lý do](../../../docs/development.md#test-trình-duyệt-chạy-trên-github)).
4. Đọc diff: tên khách, số dư thật, Sheet ID, chi tiết SSH, quy tắc tiền khớp `AGENTS.md`.
5. Nếu đổi cấu trúc hoặc thành phần Harness: `MAP.md` đã cập nhật.
6. Xếp loại PR và ghi vào nội dung PR ([`DUYET-THEO-LOAI-01`](../../../docs/decisions/duyet-theo-loai-01.md)): việc mới thì mở PR nháp, chờ người dùng xem ở máy và đồng ý; sửa nhỏ thì ghi màn nào, trước → sau, merge rồi báo. `node scripts/review-tien.js <PR>` nói đụng tiền thì cần phiên riêng review, dù thuộc loại nào.

**Hoàn thành khi:** có báo cáo gồm lệnh đã chạy, kết quả thật, các SKIP và việc còn lại.

**Điều cấm:** commit, push, mở hay merge PR trong skill này (skill chỉ kiểm; quyền merge của phiên chính theo `CLAUDE.md`); sửa code để cho kiểm xanh nếu không nằm trong nhiệm vụ; in giá trị secret ra báo cáo.
