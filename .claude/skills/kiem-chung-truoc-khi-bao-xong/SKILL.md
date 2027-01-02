---
name: kiem-chung-truoc-khi-bao-xong
description: Có bằng chứng mới chạy rồi mới báo xong, đã sửa, đã xanh hay đã triển khai trong repo webdebit. Dùng ngay trước khi nói việc đã xong, trước commit, mở/merge PR, báo Deploy hao, hoặc khi nhận báo cáo "thành công" của subagent hay phiên khác.
---

**Mục đích:** mọi câu báo trạng thái dựa trên output đã chạy đúng trên bản đang báo, không dựa vào bản cũ hơn hay cảm giác "chắc ổn".

**Phạm vi file:** chỉ chạy lệnh kiểm và đọc; không sửa.

**Các bước (cổng trước mỗi câu báo trạng thái)**
1. Xác định lệnh nào chứng minh câu định nói (bảng dưới).
2. Chạy đủ lệnh đó một lần, trên bản cuối. Kết quả dùng được cho mọi câu báo sau tới khi có file đổi (sửa, gộp `main`, sinh lại file); đã xanh mà chưa file nào đổi thì không chạy lại. Đang sửa dở thì chỉ chạy test của phần vừa sửa. Kết quả nằm ngoài nhánh (`ci-ok`, `Deploy hao`, web thật) thì xem lại lúc báo. Lỗi đụng tiền, migration, lỗi khó tái hiện: kiểm thêm tới khi đủ chắc.
3. Đọc hết output: mã thoát, số test hỏng, các bước SKIP.
4. Output khớp thì báo kèm bằng chứng; không khớp thì báo trạng thái thật kèm bằng chứng.

| Câu định nói | Bằng chứng cần | Chưa đủ |
| --- | --- | --- |
| Test/check xanh | `npm run check:may` thoát 0 ở máy (ghi rõ bước SKIP) và `ci-ok` xanh trên PR cho bộ test trình duyệt đầy đủ | Lần chạy trước khi file đổi, `npm run lint`, chạy một file test, chỉ một trong hai |
| Sạch secrets | `node scripts/check-secrets.js` thoát 0 | Đã đọc lướt diff |
| Đã sửa lỗi | Test hồi quy đỏ khi bỏ bản sửa, xanh khi có; đúng triệu chứng ban đầu đã hết ở nơi nó xảy ra, lỗi trên web là web thật sau `Deploy hao` ([`SUA-LOI-01`](../../../docs/decisions/sua-loi-01.md)) | Code đã đổi, "chắc đúng"; chỉ hết ở bản thử; đã merge |
| SQL/migration đúng | Harness `tools/test_pg_*.py` ở máy khi sửa SQL, schema, đường ghi tiền | Chỉ unittest |
| Giao diện đúng | [Lệnh kiểm](../../../docs/ux-guidelines.md#kiểm-giao-diện-trước-khi-bàn-giao) của loại giao diện đó hết BLOCKER, đã đi hết luồng và mở ảnh ở 1265×560, 390×844, đã trả lời sáu câu | Test DOM xanh; chỉ xem trạng thái đầu; một cỡ màn; tính NOT TESTED là đạt |
| PR merge được | Mọi check bắt buộc trên GitHub xanh (`gh pr checks`), và `node scripts/review-tien.js <PR>` thoát 0 | CI local xanh; `ci-ok` xanh mà mã tiền chưa có phiên riêng review (hàng đợi sẽ chặn) |
| Đã triển khai `hao` | Job `Deploy hao` xanh; với migration: `v7_post_deploy_check.sql` và đối soát tổng khách | Đã merge |
| Subagent/phiên khác xong | Tự xem diff, nhánh hoặc file nó để lại | Báo cáo "thành công" của nó |
| Đạt yêu cầu | Đọc lại spec/tiêu chí, tick từng mục | Test xanh |

**Dấu hiệu phải dừng:** dùng chữ "chắc", "có lẽ", "hình như"; nói "xong rồi" trước khi chạy kiểm; sắp commit/push/PR mà chưa kiểm; tin báo cáo của agent khác.

**Hoàn thành khi:** câu báo trạng thái gắn với lệnh đã chạy và kết quả thật, dùng đúng nhãn `AGENTS.md`: ĐỀ XUẤT, ĐÃ CHỐT, ĐÃ TRIỂN KHAI (môi trường), ĐÃ KIỂM CHỨNG (bằng chứng), CÒN MỞ.

**Điều cấm:** báo xanh khi có bước đỏ hay SKIP mà không nói; gọi một phần kiểm là kiểm đủ; báo ĐÃ TRIỂN KHAI chỉ vì đã merge.

Phỏng theo skill `verification-before-completion` của [obra/superpowers](https://github.com/obra/superpowers) (MIT, © Jesse Vincent).
