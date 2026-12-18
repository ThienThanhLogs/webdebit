# CHUAN-GIAO-DIEN-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Mọi màn của web dùng chung một bộ thành phần giao diện và một bộ quy ước; màn không tự dựng bản riêng. Chỉ đổi cách hiện và cách thoát hộp; không đổi API, DB, tiền hay quyền.

1. **Ô tiền một kiểu.** Chưa có số là `—`, không phải 0; số 0 là `0`; số âm dùng dấu trừ `−` đứng sát số và không đổi màu; khoản chưa tính (số máy đề xuất, chưa vào tổng) hiện thẳng trong ô bằng chữ nhạt, không có `+`; dấu `+` chỉ cho khoản cộng thêm và khoản lệch. Trong bảng đầu cột ghi "(đ)" một lần, số đứng một mình kèm " đ". Mọi ô tiền thẳng một mép phải. Một hàm chung: `CongNoFormat.money` / `moneyHtml`, tính bằng BigInt, đủ từng đồng.
2. **Bảng trên màn hẹp chỉ có hai mẫu.** Mẫu 1: bảng cuộn trong khung của nó, ghim cột đầu (ma trận, bảng phải so nhiều cột số, và mọi bảng ở 761–1100px). Mẫu 2: từ 760px trở xuống mỗi dòng thành một khối, tên bên trái, số chính bên phải. Trang không bao giờ cuộn ngang; mỗi bảng nhiều nhất một thanh cuộn ngang, nằm trong bảng.
3. **Một bộ điểm gãy:** 760 và 1100 (điện thoại tới 760px, máy tính bảng 761–1100px, máy tính từ 1101px). Máy chặn: `lint:tok` đếm điểm gãy ngoài bộ, mức trần từng file chỉ được hạ.
4. **Viên lọc, nhãn trạng thái, số đếm** mỗi thứ một lớp chung (`cn-chip`, `cn-tag`, `cn-count`). Viên đang lọc có ✕ để bỏ. Nhãn luôn có chữ.
5. **Hộp thoại ba loại, mỗi thao tác một nghĩa.** Hộp xem: Đóng, Esc, bấm nền đều đóng. Hộp nhập: Đóng và Esc cất hộp nhưng giữ chữ đã gõ làm nháp, mở lại có dòng "Nháp chưa ghi" kèm "Xóa nháp"; bấm nền không làm gì. Hộp hỏi: nút "Thôi" đứng trước nút làm việc và nhận tiêu điểm, Esc là Thôi, bấm nền không làm gì. Chữ "Hủy" không làm nút thoát hộp, chỉ dùng cho hủy phiếu, hủy dòng. Đang gửi lệnh thì hộp không đóng được.
6. **Độ đậm chữ mỗi mức một việc:** 400 thân chữ và ô bảng; 600 nhãn, nút, đầu cột; 700 tiêu đề và dòng cộng; 800 chỉ số lớn nhất của màn. Trong bảng chỉ đầu cột, dòng cộng và nhiều nhất một cột kết quả được đậm.

Quy ước đầy đủ: [`mockups/DESIGN.md`](../../cong-no-web-handoff/preview/mockups/DESIGN.md#thành-phần-chuẩn). Kiểm kê hiện trạng kèm `file:dòng`, việc của từng màn và cách chia đợt 2: [spec](../../specs/chuan-hoa-giao-dien.md).

### ĐỀ XUẤT, chờ người dùng chọn

- **(a) Số âm ở ma trận Nợ tháng:** đang ghi trong ngoặc theo kiểu kế toán; đề xuất đổi sang dấu trừ như mọi màn. Chưa chọn thì màn đó giữ ngoặc.
- **(b) Ô bằng 0:** ma trận Nợ tháng, bảng khách của Tổng quan và ô Còn nợ của Sổ khách đang hiện gạch; đề xuất đổi sang `0` nhạt, để gạch chỉ còn một nghĩa là chưa có số. Chưa chọn thì ba chỗ đó giữ gạch.
- **(c) Bậc màn rộng 1600px:** thêm mốc thứ ba cho bố cục hai cột của Sổ khách (đang gãy ở 1877px) và lưới rộng của Tổng quan (đang 1640px). Chưa chọn thì hai màn giữ mốc cũ, tính vào mức trần; luật máy đã nhận sẵn mốc 1600.
- **(d) Giữ nháp khi Đóng hộp nhập:** đã theo hướng giữ nháp, không còn chờ chọn. Khung phiếu thu của Sổ khách đang được sửa cùng hướng trong đợt kiểm thử 18/12/2026 (giữ nháp, báo nháp, nút "Xóa nháp"); hộp nhập dùng khung chung bắt buộc có khóa nháp, thiếu thì không mở. Không ưng thì đổi bằng quyết định mới.

## Ngày / nguồn

18/12/2026, chat. Người dùng xem bản chấm UX/UI của người ngoài (6,5/10) và chốt phạm vi, nguyên văn: "cải thiện lại hết". Quy ước chi tiết ở trên do Claude đề xuất sau khi kiểm kê 23 màn trên `main` (27 mốc `@media` khác nhau; hơn 100 tên lớp cho viên, nhãn, số đếm; hơn 15 hàm định dạng tiền; hơn 10 màn tự dựng hộp thoại; 577 trên 679 khai báo độ đậm là 600 trở lên).

## Hiệu lực và giới hạn

Phạm vi ĐÃ CHỐT (người dùng, 18/12/2026). Quy ước 1–6 là cách làm của Claude; bốn mục (a)–(d) là ĐỀ XUẤT.

Đợt 1 (PR dựng nền): thành phần chung, trang mẫu, luật máy chặn điểm gãy và tài liệu; **chưa màn nào đổi**. Trang mẫu `thanh-phan-mau.html` không có trên web, chỉ mở từ ổ đĩa. Đợt 2 áp cho từng nhóm màn theo bảng trong spec; triển khai tự động khi merge qua `Deploy hao`.

Không đổi: debit note gửi khách (dạng chứng từ riêng), Theo dõi việc và Nhật ký công việc giữ kiểu GitHub của mình, cách Sổ khách sửa thẳng tại ô (không phải hộp thoại).
