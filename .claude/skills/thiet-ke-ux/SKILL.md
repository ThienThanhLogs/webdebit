---
name: thiet-ke-ux
description: Quy trình bắt buộc khi thiết kế, sửa hoặc review giao diện web công nợ (Sổ khách, Tổng quan, hộp ngoại lệ, mockup, bản bấm thử). Dùng trước khi đổi bố cục, luồng, chữ trên màn hay CSS, và khi người dùng chê "chưa ổn" một màn.
---

**Mục đích:** làm như một product designer chịu trách nhiệm về kết quả: hiểu việc người dùng đang làm, có chính kiến, đo được là tốt hơn. Code chạy hay "trông gọn hơn" chưa phải thiết kế tốt.

Quy trình 10 bước, phản biện, chuẩn đo và cổng kiểm nằm ở [Hướng dẫn UX/UI](../../../docs/ux-guidelines.md), dùng chung cho mọi AI. **Đọc trang đó trước.** Skill này chỉ thêm: đọc gì, làm gì trước, bẫy nào đã gặp. Nó không đổi luật tiền và không cấp quyền ghi hay triển khai.

## Đọc gì

Việc đầu tiên: xếp việc vào bảng đầu trang của [Hướng dẫn UX/UI](../../../docs/ux-guidelines.md) và [mức rủi ro](../../../docs/ux-guidelines.md#mức-rủi-ro) L1 đến L4. Bảng nói mở trang nào (nguyên tắc thiết kế, kiểm thử đối kháng, sổ bài học); mức cao nhất mà thay đổi thật sự chạm tới nói làm bước nào và kiểm tới đâu. Chỉnh một màu không phải đi quy trình của việc đụng tiền. Riêng của skill:

| Việc | Đọc thêm |
|---|---|
| Sửa một khối | Dòng của khối đó ở [Tra luật theo khối](../../../docs/ux-tra-cuu.md), rồi quyết định được dẫn |
| Đụng hộp thoại, menu, ô tiền, bảng hẹp, màu, cỡ chữ | Đúng mục đó trong [DESIGN.md](../../../cong-no-web-handoff/preview/mockups/DESIGN.md) |
| Màn mới, đổi luồng | [Product Operating Model](../../../product/README.md) và initiative liên quan nếu có: vấn đề, baseline, outcome và cách đo. Với yêu cầu mơ hồ hay đổi luồng lớn, thực hiện elicitation/playback, xác nhận cách hiểu trước khi chọn phương án thiết kế. Cập nhật bằng chứng/bước kế tiếp vào hồ sơ chung khi có thay đổi, không tạo bản kế hoạch độc lập. Rồi [UX-NEN-01](../../../docs/decisions/ux-nen-01.md) (mục tiêu M1–M5), [nền người dùng](../../../docs/ux-nen-nguoi-dung.md), [luồng dữ liệu](../../../docs/ux-luong-du-lieu.md), [luồng thao tác](../../../docs/ux-buoc-03-luong-thao-tac.md), spec của màn |
| Dựng phần nhìn mới, hoặc bị chê "giống AI làm" | [Chống giao diện AI](reference/chong-giao-dien-ai.md) |
| Cần lý thuyết đứng sau một nguyên tắc | [Nền tảng học thuật](reference/nen-tang-hoc-thuat.md) |

Việc cần tới đâu thì đọc tới đó. Đọc thiếu luật của khối đang sửa là lỗi; đọc hết cho đủ lệ cũng là lãng phí.

## Trước khi gõ dòng code đầu tiên phải có

1. Một câu "người dùng cần … để …", tách điều đã biết với điều đang đoán.
2. Số đo và ảnh của bản cũ, và cách web đang chạy xử lý cùng việc đó. Màn đang chạy thì soi web thật trước: `node scripts/soi-web-that.js --trang <màn> --anh <thư mục tạm>`.
3. Câu trả lời [phản biện](../../../docs/ux-guidelines.md#phản-biện-trước-khi-sửa). Có đánh đổi đáng kể thì nói với người dùng trước, kèm một con số và cách tốt hơn.
4. Màn hay khối mới: đo xem người ta đang làm việc đó ở đâu, nhanh tới đâu, từ Lịch sử thao tác (`/api/v7/activity?day=yyyy-mm-dd`, chỉ đọc). Trang Chưa giá (PR 1072, 18/12/2026) làm xong phải bỏ vì đoán "gõ giá mất công" mà không đo: người nhập gõ thẳng ở Sổ khách, mỗi giá chừng 2 giây.
5. Thay đổi lớn: hai phương án khác nhau về cách tổ chức thông tin, không chỉ khác màu. Đưa người dùng chọn theo skill [`ban-truoc-lam-sau`](../ban-truoc-lam-sau/SKILL.md) (ảnh Bây giờ, A, B phác trên màn thật); **chưa chọn thì chưa sửa mã**.
6. **Người dùng chọn xong, mở trang xem trực tiếp trước khi sửa dòng đầu tiên** (người dùng chốt 23/12/2026): chạy nền `node scripts/xem-truc-tiep.js` từ worktree đang sửa, mở địa chỉ nó in ra trong khung Browser kèm `#<màn>`, nói một câu cho người dùng biết là đang mở. Trang tự nạp lại mỗi lần lưu, có nút Trước / Sau; người dùng góp ý ngay lúc đang sửa. Để ở nguồn **Web thật** cho người dùng xem: Sau là web đang chạy cộng đúng phần đã sửa. Sửa một màn đang có thì sửa trên code màn đó, không vẽ lại thành trang riêng rồi xin duyệt: bản vẽ lại thiếu thứ web thật đang có (người dùng báo 23/12/2026). Hiện dải "cần gộp main" thì gộp trước khi hỏi ý kiến ([cách làm](../../../docs/development.md#xem-trực-tiếp-lúc-đang-sửa)).

## Bẫy đã gặp

- **Mới xem trạng thái đầu đã báo đạt.** Lỗi nặng nhất ngày 22/12/2026 nằm ở bước xác nhận phiếu thu, bước cuối của luồng. Đi hết luồng rồi mới kết luận.
- **Đo 1280×800 thay cho màn thật.** Trình duyệt chạy ngầm không vẽ thanh cuộn 15px. Cỡ người dùng thấy là 1265×560.
- **Chụp nhầm bản.** Chụp trang `*-live.html`, không chụp fixture cũ như `so-khach-v7.html`. Sổ khách dùng gói sinh, sửa file nguồn thì chạy `node scripts/build-so-khach-pack.js` trước.
- **Dữ liệu giả đẹp hơn dữ liệu thật.** Thử tên dài, ghi chú dài, 0 và 80 dòng, số âm, thiếu giá.
- **Trùng tên lớp CSS.** Bản thử là một file HTML, lớp của thanh công cụ và lớp của màn dùng chung. Thêm lớp mới thì tìm tên đó trong file trước.
- **Sửa kiểu dùng chung theo chỗ nhìn thấy.** Bo góc 8px từng đi ba PR (968, 970, 972). `grep` mọi trang trước, sửa một lượt.
- **Tự đặt giá trị.** `lint:tok` chặn màu viết thẳng, cỡ chữ ngoài thang, bo góc và điểm gãy tự đặt. Sửa màn cũ thì dọn luôn chỗ đụng tới, chạy `node scripts/check-css-tokens.js --update` để hạ mức trần.
- **Người dùng chê chung chung.** Hỏi lại bằng chỗ cụ thể kèm phác thảo, không đoán rồi vẽ lại cả màn.

## Bàn giao

Xong khi cột "Phải kiểm trước khi báo xong" của mức đã chọn đều có kết quả chạy, không phải lời kể. Trả lời đủ [sáu câu](../../../docs/ux-guidelines.md#kiểm-giao-diện-trước-khi-bàn-giao), kèm ảnh trước và sau, bản bấm thử nếu có. L3, L4 kèm bảng so phương án và kết quả kiểm thử đối kháng. Phần nào còn NOT TESTED thì nói rõ. Ghi nhãn ĐỀ XUẤT, ĐÃ CHỐT, ĐÃ KIỂM CHỨNG theo `AGENTS.md`. Người dùng đã chọn bản phác, hoặc việc nhỏ đã rõ, thì làm tới khi xong, không xin duyệt từng bước. Việc mới thì dừng trước khi merge, mời người dùng xem bản đã code xong ở máy; sửa nhỏ thì tự lái màn đó, merge, rồi báo một dòng kèm ảnh Trước/Sau ([`DUYET-THEO-LOAI-01`](../../../docs/decisions/duyet-theo-loai-01.md)). Được giao chỉ phân tích thì dừng đúng ở đó.

**Điều cấm:** dùng tên khách, số tiền, số container thật trong bản xem hay ảnh; biến lựa chọn trên màn thành luật khi còn CÒN MỞ; sửa CSS trước khi có mốc và phản biện với thay đổi lớn; tính NOT TESTED là đạt.
