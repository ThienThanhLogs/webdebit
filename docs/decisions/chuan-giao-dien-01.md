# CHUAN-GIAO-DIEN-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Mọi màn của web dùng chung một bộ thành phần giao diện và một bộ quy ước; màn không tự dựng bản riêng. Chỉ đổi cách hiện và cách thoát hộp; không đổi API, DB, tiền hay quyền.

1. **Ô tiền một kiểu.** Chưa có số là `—`, không phải 0; số 0 là `0`; số âm dùng dấu trừ `−` đứng sát số và không đổi màu; khoản chưa tính (số máy đề xuất, chưa vào tổng) hiện thẳng trong ô bằng chữ nhạt, không có `+`; dấu `+` chỉ cho khoản cộng thêm và khoản lệch. Trong bảng đầu cột ghi "(đ)" một lần, số đứng một mình kèm " đ". Mọi ô tiền thẳng một mép phải. Một hàm chung: `CongNoFormat.money` / `moneyHtml`, tính bằng BigInt, đủ từng đồng, không có tùy chọn để màn chọn kiểu riêng.
2. **Bảng trên màn hẹp chỉ có hai mẫu.** Mẫu 1: bảng cuộn trong khung của nó, ghim cột đầu (ma trận, bảng phải so nhiều cột số, và mọi bảng ở 761–1100px). Mẫu 2: từ 760px trở xuống mỗi dòng thành một khối, tên bên trái, số chính bên phải. Trang không bao giờ cuộn ngang; mỗi bảng nhiều nhất một thanh cuộn ngang, nằm trong bảng. Đầu cột ghim khi cuộn dọc: bảng vừa khung thì ghim theo trang, bảng rộng hơn khung thì khung cuộn cả hai chiều và cao không quá khung nhìn.
3. **Một bộ điểm gãy:** 760 và 1100 (điện thoại tới 760px, máy tính bảng 761–1100px, máy tính từ 1101px), thêm bậc màn rộng từ 1600px. Máy chặn: `lint:tok` đếm điểm gãy ngoài bộ, mức trần từng file chỉ được hạ.
4. **Viên lọc, nhãn trạng thái, số đếm** mỗi thứ một lớp chung (`cn-chip`, `cn-tag`, `cn-count`). Viên đang lọc có ✕ để bỏ. Nhãn luôn có chữ.
5. **Hộp thoại ba loại, mỗi thao tác một nghĩa.** Hộp xem: Đóng, Esc, bấm nền đều đóng. Hộp nhập: Đóng và Esc cất hộp nhưng giữ chữ đã gõ làm nháp, mở lại có dòng "Nháp chưa ghi" kèm "Xóa nháp"; bấm nền không làm gì; hộp nhập bắt buộc có khóa nháp. Hộp hỏi: nút "Thôi" đứng trước nút làm việc và nhận tiêu điểm, Esc là Thôi, bấm nền không làm gì. Chữ "Hủy" không làm nút thoát hộp, chỉ dùng cho hủy phiếu, hủy dòng. Đang gửi lệnh thì hộp không đóng được.
6. **Độ đậm chữ mỗi mức một việc:** 400 thân chữ và ô bảng; 600 nhãn, nút, đầu cột; 700 tiêu đề và dòng cộng; 800 chỉ số lớn nhất của màn. Trong bảng chỉ đầu cột, dòng cộng và nhiều nhất một cột kết quả được đậm.

Quy ước đầy đủ: [`mockups/DESIGN.md`](../../cong-no-web-handoff/preview/mockups/DESIGN.md#thành-phần-chuẩn). Kiểm kê hiện trạng kèm `file:dòng`, việc của từng màn và cách chia đợt 2: [spec](../../specs/chuan-hoa-giao-dien.md).

### Bốn mục từng là ĐỀ XUẤT

Bản đầu của quyết định để bốn mục chờ chọn. Cả bốn đã xong, quyết định không còn mục ĐỀ XUẤT nào.

- **(a) Số âm ở ma trận Nợ tháng: ĐÃ CHỐT** (người dùng, 18/12/2026, chat với phiên điều phối). Bỏ ngoặc kiểu kế toán, dùng dấu trừ như mọi màn.
- **(b) Ô bằng 0: ĐÃ CHỐT** (người dùng, 18/12/2026, chat với phiên điều phối). Ma trận Nợ tháng, bảng khách của Tổng quan và ô Còn nợ của Sổ khách bỏ gạch, hiện `0` nhạt; gạch chỉ còn một nghĩa là chưa có số.
- **(c) Bậc màn rộng 1600px:** cách làm của Claude. Mốc thứ ba cho bố cục hai cột của Sổ khách (đang gãy ở 1877px) và lưới rộng của Tổng quan (đang 1640px); hai màn về mốc này trong đợt 2, luật máy đã nhận sẵn mốc 1600.
- **(d) Giữ nháp khi Đóng hộp nhập:** cách làm của Claude. Khung phiếu thu của Sổ khách đã sửa cùng hướng trong đợt kiểm thử 18/12/2026 (giữ nháp, báo nháp, nút "Xóa nháp"); hộp nhập dùng khung chung bắt buộc có khóa nháp, thiếu thì không mở.

Câu hỏi đặt cho người dùng ở (a) và (b): Nợ tháng đang ghi số âm trong ngoặc, và ba chỗ trên hiện số 0 bằng gạch; đổi sang dấu trừ và `0` nhạt để gạch chỉ còn nghĩa "chưa có số", hay giữ kiểu Excel kế toán. Nguyên văn trả lời: "Đổi sang dấu trừ và 0".

Vì không còn màn nào giữ kiểu cũ, `CongNoFormat.money` và `moneyHtml` không có tùy chọn ngoặc cho số âm hay gạch cho số 0: ba màn trên đổi luôn trong đợt 2.

## Ngày / nguồn

18/12/2026, chat. Người dùng xem bản chấm UX/UI của người ngoài (6,5/10) và chốt phạm vi, nguyên văn: "cải thiện lại hết". Quy ước chi tiết ở trên do Claude đề xuất sau khi kiểm kê 23 màn trên `main` (27 mốc `@media` khác nhau; hơn 100 tên lớp cho viên, nhãn, số đếm; hơn 15 hàm định dạng tiền; hơn 10 màn tự dựng hộp thoại; 578 trên 680 khai báo độ đậm là 600 trở lên).

Cùng ngày, trong chat với phiên điều phối, người dùng chốt hai mục (a) và (b), nguyên văn: "Đổi sang dấu trừ và 0".

19/12/2026, chat. Người ngoài nghiệm thu thấy bảng khách Tổng quan khi lọc tháng còn ghi "dư 15 triệu" trong ô Nợ đầu tháng và Còn nợ cuối tháng. Claude đề xuất đổi sang dấu trừ theo quy ước 1, không thêm ngoại lệ, kèm sửa các lỗi màn hẹp còn lại; người dùng giao: "Làm PR đó". Chữ "dư" chỉ còn trong câu tổng và chú thích. Cùng PR: cột Số container ghim trái ở mọi sổ có bảng chuyến rộng hơn khung (quy ước 2), trước chỉ ở sổ có cột Cước tàu; ngăn màn của Hỏi đáp phủ cột chat tới 1100px và không tự mở ở cỡ đó.

## Hiệu lực và giới hạn

**Cập nhật 23/12/2026:** Sổ khách có hai ngoại lệ theo [`SO-KHACH-MOT-TO-01`](so-khach-mot-to-01.md): chữ "đ" chỉ đứng sau Còn nợ hiện tại và khách dư ghi bằng chữ (quy ước 1); chỉ dùng hai mức đậm 400 và 600 (quy ước 6).

Phạm vi ĐÃ CHỐT (người dùng, 18/12/2026). Hai mục (a), (b) ĐÃ CHỐT (người dùng, 18/12/2026). Quy ước 1–6 cùng hai mục (c), (d) là cách làm của Claude.

Đợt 1 (PR dựng nền): thành phần chung, trang mẫu, luật máy chặn điểm gãy và tài liệu; **chưa màn nào đổi**. Trang mẫu `thanh-phan-mau.html` không có trên web, chỉ mở từ ổ đĩa. Đợt 2 áp cho từng nhóm màn theo bảng trong spec; triển khai tự động khi merge qua `Deploy hao`.

Debit note gửi khách nằm ngoài cả (a) và (b): chứng từ giữ nhóm phẩy, số âm trong ngoặc và gạch cho số 0 bằng hàm riêng (`debit-note-v4.js`, `debit-note-print.js`, `debit-note-v4-xlsx.js`); đợt 2 không đổi các hàm đó sang `CongNoFormat.money`.

Không đổi: debit note gửi khách (dạng chứng từ riêng), Theo dõi việc và Nhật ký công việc giữ kiểu GitHub của mình, cách Sổ khách sửa thẳng tại ô (không phải hộp thoại).
