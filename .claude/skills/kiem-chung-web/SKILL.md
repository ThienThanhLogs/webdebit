---
name: kiem-chung-web
description: Lái giao diện thật của web công nợ như người dùng để chứng minh một màn chạy đúng (bản thử dữ liệu giả, kịch bản theo bản đồ tính năng từng màn). Dùng sau khi sửa một màn, khi cần bằng chứng một luồng còn chạy, khi nhận báo lỗi mơ hồ về một màn, hoặc khi rà cả web sau thay đổi rộng.
---

**Mục đích:** có một cách cố định để mở web, đi đúng đường người dùng đi và để lại bằng chứng, thay cho việc mỗi phiên tự viết một script Playwright khác nhau. Bản đồ tính năng ở [`man/`](man/README.md) là trí nhớ về từng màn: có gì, vào bằng đường nào, lái thế nào, chỗ nào hay lừa.

Skill này trả lời "tính năng có chạy đúng không". Nó không thay [`kiem-chung-truoc-khi-bao-xong`](../kiem-chung-truoc-khi-bao-xong/SKILL.md) (cổng bằng chứng cho mọi câu báo trạng thái), không thay [`thiet-ke-ux`](../thiet-ke-ux/SKILL.md) và [cổng kiểm giao diện](../../../docs/ux-guidelines.md#kiểm-giao-diện-trước-khi-bàn-giao) (đánh giá thiết kế, so với bản trước) và không chứng minh tiền tính đúng trên PostgreSQL.

**Phạm vi file:** chạy lệnh và đọc; chỉ sửa file trong `man/` khi bản đồ lệch với màn. Ảnh, bản thử và báo cáo để ngoài repo.

## Chọn đường lái

| Cần chứng minh | Đường | Ghi chú |
| --- | --- | --- |
| Một màn hiện đúng, bấm và gõ chạy đúng | **Bản thử** (mặc định, các bước bên dưới) | Giao diện thật, dữ liệu giả trong RAM, không ra mạng |
| Thao tác bản thử không lái được: kéo thả, máy chủ từ chối, mất mạng, quyền người dùng thường | Test trình duyệt của màn: `node --test cong-no-web-handoff/preview/test-<màn>-browser.js` | Máy chủ giả trong test trả được lỗi và đếm được lệnh gửi đi |
| Bản thử Sổ khách trong `livrables/`, không phải web | `npm run check:ui:so-khach` | [Cách dùng](../../../docs/development.md#kiểm-giao-diện-sổ-khách). Kết quả chỉ nói về bản thử |
| Số gõ trên Sổ khách nằm lại trong DB: phụ phí, đơn giá, phiếu thu | `node scripts/thu-ghi-staging.js`, trước khi merge thêm `--ban-sua` | Trang thật, API thật, DB bản sao trên bản thử (staging); [cách làm](../../../docs/development.md#gõ-thử-trên-bản-thử-staging) |
| Tiền, phân bổ, khóa tháng, SQL, migration | Harness `tools/test_pg_*.py` hoặc diễn tập trên bản sao | [Khi nào chạy harness](../../../docs/development.md#khi-nào-chạy-harness-postgresql-ở-máy), [diễn tập giờ giả](../../../docs/so-tay-bao-tri.md#diễn-tập-trên-bản-sao-với-giờ-giả) |

Bản thử không có máy chủ: nó chứng minh giao diện gửi đúng lệnh và vẽ đúng câu trả lời giả, không chứng minh máy chủ nhận lệnh đó. Thay đổi đụng đường ghi tiền thì bản thử chỉ là một nửa bằng chứng.

## Các bước (đường bản thử)

1. **Kiểm sống:** `node scripts/kiem-chung-web.js --kiem-song`. Lệnh chỉ đọc: Chromium của Playwright đã cài, mỗi file bản đồ đủ bốn mục, có trang và có dữ liệu giả. Chạy trước lần lái đầu và mỗi khi kết quả lạ.
2. **Chọn màn:** đọc [`man/README.md`](man/README.md), mở file của màn bị thay đổi đụng tới. Thay đổi đi qua nhiều màn thì lái từng màn. Màn chưa có bản đồ: xem mục "Thêm một màn" trong README đó.
3. **Lái:** `node scripts/kiem-chung-web.js <màn> --ra <thư mục tạm của phiên>`. Lệnh dựng bản thử từ trang trong worktree đang đứng, đi hết kịch bản trong mục `## Ảnh chụp giao diện` của file bản đồ, mỗi trạng thái một trang mới. Thoát 1 khi có bước không chạy được hoặc trang lỗi JS.
4. **Thêm trạng thái của thay đổi:** kịch bản có sẵn chỉ là đường nền. Thay đổi thêm hay sửa thao tác nào thì thêm trạng thái cho thao tác đó vào file bản đồ (cùng PR), gồm cả đường bỏ ngang, đường lỗi và trạng thái trống nếu thay đổi chạm tới. Bước cuối của mỗi trạng thái là `waitFor` một thứ chỉ hiện khi thao tác đã thành.
5. **Đọc bằng chứng:** mở từng ảnh trong `<thư mục>/bang-chung/<màn>/`. Lệnh thoát 0 chỉ nói kịch bản đi hết; đúng hay sai phải nhìn ảnh. Dòng "N phát hiện" và `checks.md` là số đo giao diện (cỡ chữ, tương phản, vùng bấm, bố cục: rớt dòng, bị cắt, lệch mép, thẻ lồng thẻ, chia cột) của `ui-capture.js`, phần lớn có sẵn từ trước: không phải lỗi của kịch bản, chỉ cần đọc khi thay đổi đụng bố cục hay chữ (khi đó [so với bản trước](../../../docs/development.md#chụp-trước-và-sau-của-một-trang)).
6. **Dọn:** lệnh không để lại tiến trình nào. Thư mục bằng chứng giữ tới khi báo xong; không commit.

## Chuẩn bằng chứng

- Đi đường người dùng đi: bấm nút, gõ ô, phím tắt. Không gọi hàm nội bộ của trang để tới trạng thái cần chụp.
- Ảnh "mở ra được" không phải bằng chứng. Mỗi trạng thái phải có cả thao tác lẫn kết quả nhìn thấy sau thao tác (dòng mới, câu báo, số đổi).
- Lái bản của worktree đang sửa. Bằng chứng chạy trên bản cũ hay checkout khác không tính.
- Sổ khách dùng gói sinh `so-khach-v7-pack.js`/`.css`: sửa file nguồn của Sổ khách thì chạy `node scripts/build-so-khach-pack.js` trước khi lái, không thì đang lái gói cũ.
- Đường không tới được trong bản thử (cần máy chủ, cần quyền khác, cần kéo thả): nói rõ đường nào, vì sao, và chạy đường gần nhất còn lại theo bảng "Chọn đường lái".
- Kịch bản không đi được vì dữ liệu giả thiếu: thêm dữ liệu giả (chỉ dữ liệu bịa) hoặc báo hỏng. Không nới kịch bản cho nó xanh.

## Giữ bản đồ đúng

- Sửa một màn thì sửa file bản đồ của màn đó trong cùng PR: selector đổi, thêm đường vào, thêm chỗ hay lừa mới gặp.
- Kịch bản đỏ sau một thay đổi giao diện có hai khả năng: bản đồ cũ (sửa bản đồ) hoặc màn hỏng (sửa màn). Không sửa bản đồ để che một màn hỏng.
- Bẫy của một màn ghi vào mục `## Chỗ hay lừa` của màn đó, không ghi vào memory của phiên.
- Bản đồ màn cũng là nguồn trạng thái của bộ quét bố cục cả web (`scripts/quet-bo-cuc.js`, [cách làm](../../../docs/development.md#quét-bố-cục-cả-web)): lái màn ở 390, 800, 1280px và đếm trang cuộn ngang, khối bị cắt, nút ngoài khung... so với mức trần. Đổi tên một trạng thái có trong `THEM_TRANG_THAI` của script đó thì sửa danh sách ở script (test đỏ nếu quên); sửa bố cục màn thì chạy `node scripts/quet-bo-cuc.js --trang <màn>` để thấy số lỗi giảm, rồi `--update` (không có `--trang`) hạ mức trần cùng PR.
- `scripts/test-kiem-chung-web.js` (trong `npm run check`) chặn file bản đồ thiếu mục, kịch bản không đọc được, thiếu trang, thiếu dữ liệu giả hoặc chưa có trong README.
- Mỗi đêm job `Bản đồ tính năng` của workflow `Flaky nightly` lái mọi màn (`node scripts/kiem-chung-web.js --tat-ca --ra <thư mục>`); màn nào đỏ thì job đỏ và GitHub gửi email. Nhờ vậy bản đồ lệch với màn được biết trong một ngày, không đợi tới lần lái sau. Cách đọc: [Job đêm](../../../docs/development.md#job-đêm-tìm-test-chập-chờn).

**Hoàn thành khi:** báo cáo nêu màn đã lái, lệnh đã chạy và mã thoát, trạng thái nào đã xem ảnh, đường nào không tới được và đã thay bằng gì.

**Điều cấm:** lái sổ thật trên `hao` bằng skill này; đưa tên khách, số tiền, số container thật vào dữ liệu giả, bản đồ hay ảnh; commit ảnh và bản thử; báo "đã kiểm" khi mới chạy lệnh mà chưa xem ảnh.

Cấu trúc (lệnh lái cố định cộng bản đồ tính năng mỗi màn một file) phỏng theo [verification-skill-example](https://github.com/poteto/verification-skill-example) của Lauren Tan.
