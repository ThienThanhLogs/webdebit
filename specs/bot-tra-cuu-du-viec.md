# Bot tra đúng chuyến và điều kiện

Người dùng giao ngày 7/12/2026: ưu tiên trả lời đúng và đủ bốn nhóm tra cứu.
Phạm vi triển khai: công cụ chỉ đọc, API đọc và lời dặn của hai bộ não bot/Hermes.
Không ghi giao dịch, không đổi số dư, không tự kết luận trùng nợ, không gửi chữ ghi chú tự do.

| Thao tác | Đường thực hiện | Kiểm chấp nhận |
| --- | --- | --- |
| Từ Việc cần làm hỏi chuyến nào, vì sao | `chi_tiet_viec` → ledger mọi tháng → `lookup.task_rows` | Đúng ID, ngày, tháng và mã lý do; pending không lẫn thiếu giá; dòng phí lẻ không thành thiếu giá; phân trang rõ |
| Cont ở nhiều khách, không biết trước số | `container_trung` → `/api/v7/containers/duplicates` → `find_duplicate_containers` | Ít nhất hai khách khác nhau; web và sổ gốc theo bản sửa mới nhất; bỏ xóa, loại, sổ lưu trữ; phân trang sau nhóm |
| Tên gần đúng, viết tắt, dấu nối | `tim_khach` → `lookup.name_match` → `BookGate` | Bỏ dấu/ký tự nối, tìm alias và chữ đầu; gợi ý gần đúng dù một kết quả vẫn phải chọn; số tháng không phải mã sổ |
| Trên/từ ba tháng; hai tháng vừa rồi | `danh_sach_khach` và `khoang_thoi_gian` | `>` khác `>=`; trễ nợ theo tháng đến hạn của Tổng quan; hai tháng lịch đã kết thúc, ghi ngày đầu/cuối; test qua năm, tháng nhuận, múi giờ VN |

Quy ước “hai tháng vừa rồi” là hai tháng lịch đã kết thúc, phải nói rõ trong câu trả lời.
Nếu người hỏi muốn khoảng lùi từ hôm nay thì hỏi rõ hoặc dùng ngày cụ thể họ đưa.
Tuổi chuyến, lâu chưa trả và trễ nợ là các điều kiện khác nhau; chưa rõ thì không tự chọn.
Không suy nguyên nhân từ số lượng việc. Lý do thiếu hay không thuộc mã máy phải nói chưa rõ.

Kiểm: unittest với API giả, bộ kiểm số và gate chọn khách; harness PostgreSQL hiện có
`test_pg_v7_backend_tim_cont.py` và grants; `npm run check`; review diff tích hợp.
Harness chỉ qua bộ điều phối kiểm ngoài; không chạy Docker trực tiếp.
Thiếu harness hoặc dữ liệu API thật phải ghi là chưa kiểm chứng, không coi fixture là live.

Trạng thái: đã triển khai trên hao ngày 7/12/2026 qua PR #893;
[kiểm chứng và giới hạn](../docs/deploys/2026-12-07-tra-cuu-bang-bieu-debit-kho.md).
Migration chỉ thêm hàm đọc, không đổi dữ liệu. Không được kết luận kết quả toàn sổ khi API lỗi hoặc còn trang chưa đọc.
