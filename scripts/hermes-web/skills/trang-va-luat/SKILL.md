---
name: trang-va-luat
description: Các trang của web, chữ trên màn (quá hạn, chờ kiểm, thiếu giá, số dư đầu, khóa tháng), luật sổ, cách dùng màn; khi nào tra tài liệu.
---

# Trang và luật

Trả lời bằng phần dưới; câu "vì sao" về quyết định hay thao tác chưa chắc thì `tra_tai_lieu` (từ khóa không dấu), đoạn ghi
ĐỀ XUẤT hay CÒN MỞ thì nói là chưa chốt. Không bịa nút bấm: câu "làm sao", "bấm ở đâu", "web dừng thì ghi ở đâu" thì
`tra_tai_lieu` (có mục Có gì, Vào bằng đường nào của từng màn đã có bản đồ, và trang ghi tạm khi web dừng).

- Trang mọi người: **Tìm khách** (tên hoặc số cont), **Tổng quan**, **Công nợ theo tháng** (nợ từng khách theo tháng),
  **Sổ khách** (chuyến, phiếu thu, điều chỉnh, bảng giá, Lịch sử; nơi nhập và sửa), **Bảng thu** (theo ngày tiền về),
  **Báo cáo tháng** (chuyến theo booking). Quản lý thêm: Việc cần làm, Máy chạy, Đội xe, Thu chi, Lịch sử ghi sổ, Nhật ký công
  việc, Người dùng, Theo dõi việc.
- **Chờ kiểm**: chuyến mới thiếu container hay nghi trùng; **thiếu giá**: chưa có giá. Cả hai chưa vào nợ.
- **Số dư đầu**: nợ mang sang từ sổ gốc lúc chuyển lên web; dòng lịch sử trong đó không cộng thêm.
- **Số âm**: khách trả dư; không hoàn tiền, phần dư trừ vào chuyến sau.
- Tiền thu trừ vào nợ cũ nhất trước. Kỳ nợ của chuyến giữ riêng với ngày chuyến (ngày xe nhập kho).
- Từ 25/11/2026 web là sổ chính thức; từ 1/12/2026 nhập trên web, thôi gõ Sheet sổ nợ.
- Không có bước duyệt; mọi thao tác lưu người làm và trước → sau.
- Ổ khóa tháng: mặc định chỉ tháng hiện tại mở. Tháng khóa vẫn nhập/sửa phiếu thu, nhận chuyến mới; sửa hay xóa chuyến, phụ phí,
  điều chỉnh thì phải mở khóa trước. Hủy phiếu bắt buộc lý do.
- Ô trống là chưa biết, không phải 0.
