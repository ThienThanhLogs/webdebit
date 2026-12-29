# Đối soát nguồn PS · giai đoạn 1

Người kiểm tra mở Việc cần làm → Đối soát phụ phí, chọn tháng nguồn, lọc khoản chưa ghép, xem lỗi, tên cột và địa chỉ ô, mở sổ đúng tháng chuyến. Bảng chỉ đọc, không thay đổi nguồn lập bill, quyết định duyệt hay số dư. Mỗi dòng thuộc một trạng thái, cờ không cộng tiền. Số tiền là số ô hợp lệ từ nguồn, kể cả khoản không tính khách. Không cộng số dòng của nhiều tháng vào một tháng công nợ.

## Nguồn và vận hành

Sau khi bộ đọc PS ghi ps.json, v7_ps_origin đọc CAU_HINH và PS_DATA, rồi đọc trực tiếp các tab phí theo ba sơ đồ. Cần quyền đọc file PS gốc cho tài khoản đang đọc Sheet. Hai file ps.audit.json và ps.audit-status.json cùng thư mục, cùng cơ chế ghi nguyên tử, không đưa vào Git. Khi lỗi giữ bản trước, hiển thị thời điểm và lỗi. Không dùng hai bản khác dấu nội dung PS. Dữ liệu nguồn và bảng tổng hợp có thể lệch trong lúc công thức tính lại, hãy kiểm tra lại sau lượt thành công kế tiếp.

GET /api/v7/ps/audit?status dùng cho tiêu đề, không đọc DB. Mở bảng mới đọc các sổ ứng viên theo tên và mặt hàng, dùng GET /api/v7/ps/audit?month=2026-12. Tải lại đọc lại bản có sẵn, không gọi Google trực tiếp. Trạng thái đã khớp là đối chiếu theo luật PS, không phải bằng chứng ai duyệt. Chưa có dòng nhận diện duy nhất thì xác minh tại nguồn. Cờ thiếu giá không phát sinh tiền.

## Nghiệm thu

Kiểm mẫu thiếu cont nhưng có tiền, nhiều khoản gộp, nhiều sổ, cờ văn bản, tháng sổ khác tháng nguồn, dữ liệu lỗi, nguồn cũ. So tổng từng trạng thái với tổng các ô hợp lệ. Kiểm cả khi chưa có file, cùng chuyến có nhiều cảnh báo và liên kết sổ. Nếu cần lùi, dùng quy trình lùi release hiện hành, không cần migration.
