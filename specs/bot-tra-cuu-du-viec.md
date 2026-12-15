# Bot tra đúng chuyến và điều kiện

Người dùng giao ngày 7/12/2026: ưu tiên trả lời đúng và đủ bốn nhóm tra cứu.
Phạm vi triển khai: công cụ chỉ đọc, API đọc và lời dặn của hai bộ não bot/Hermes.
Không ghi giao dịch, không đổi số dư, không tự kết luận trùng nợ, không gửi chữ ghi chú tự do.

| Thao tác | Đường thực hiện | Kiểm chấp nhận |
| --- | --- | --- |
| Từ Việc cần làm hỏi chuyến nào, vì sao | `chi_tiet_viec` → ledger mọi tháng → `lookup.task_rows` | Đúng ID, ngày, tháng và mã lý do; pending không lẫn thiếu giá; dòng phí lẻ không thành thiếu giá; phân trang rõ |
| Cont ở nhiều khách, không biết trước số | `container_trung` → `/api/v7/containers/duplicates` → `find_duplicate_containers` | Ít nhất hai khách khác nhau; web và sổ gốc theo bản sửa mới nhất; bỏ xóa, loại, sổ lưu trữ; phân trang sau nhóm |
| Tên gần đúng, viết tắt, dấu nối | `tim_khach` → `chon_so.find` (gợi ý gần giống: `lookup.name_match`) → `BookGate` | Bỏ dấu/ký tự nối, tìm alias, tên trên booking và chữ đầu; chỉ trả lời thẳng khi chắc đúng một sổ ([luật](zalo-bot.md)), gợi ý gần đúng dù một kết quả vẫn phải chọn; số tháng không phải mã sổ |
| Trên/từ ba tháng; hai tháng vừa rồi | `danh_sach_khach` và `khoang_thoi_gian` | `>` khác `>=`; trễ nợ theo tháng đến hạn của Tổng quan; hai tháng lịch đã kết thúc, ghi ngày đầu/cuối; test qua năm, tháng nhuận, múi giờ VN |

Quy ước “hai tháng vừa rồi” là hai tháng lịch đã kết thúc, phải nói rõ trong câu trả lời.
Nếu người hỏi muốn khoảng lùi từ hôm nay thì hỏi rõ hoặc dùng ngày cụ thể họ đưa.
Tuổi chuyến, lâu chưa trả và trễ nợ là các điều kiện khác nhau; chưa rõ thì không tự chọn.
Không suy nguyên nhân từ số lượng việc. Lý do thiếu hay không thuộc mã máy phải nói chưa rõ.

Kiểm: unittest với API giả, bộ kiểm số và gate chọn khách; harness PostgreSQL hiện có
`test_pg_v7_backend_tim_cont.py` và grants; `npm run check`; review diff tích hợp.
Harness chỉ qua bộ điều phối kiểm ngoài; không chạy Docker trực tiếp.
Thiếu harness hoặc dữ liệu API thật phải ghi là chưa kiểm chứng, không coi fixture là live.

## Tổng nợ cuối tháng cả công ty (TONG-NO-THANG-01)

Người dùng chốt 8/12/2026 ([quyết định](../docs/decisions/tong-no-thang-01.md)). Hỏi thử trên `hao` cùng ngày: bot từ chối câu
"tổng nợ cuối mỗi tháng" vì web không có chuỗi số đó.

| Thao tác | Đường thực hiện | Kiểm chấp nhận |
| --- | --- | --- |
| Tổng nợ cuối từng tháng, nợ tăng hay giảm, vẽ biểu đồ theo tháng | `no_cuoi_thang` → `/api/v7/month-end-totals` → `get_month_end_totals` | Mỗi tháng bằng tổng thanh tháng `get_ledger` của mọi sổ đang hoạt động (cả tháng sổ không có dòng); nợ = sổ > 0 và số khách, trả dư = sổ < 0; đầu tháng + phát sinh − đã thu = cuối tháng, tháng sau mở bằng số tháng trước đóng; tháng hiện tại bằng thẻ Tổng nợ khi không có tháng sau; khoảng ≤ 36 tháng, không quá tháng hiện tại; chỉ đọc |

Đầu ra mỗi tháng: `no_cuoi_thang_vnd`, `so_khach_con_no`, `tra_du_vnd` (số dương từ 16/12/2026), `so_khach_tra_du`, `so_du_rong_vnd`,
`so_du_dau_thang_vnd`, `phat_sinh_vnd`, `da_thu_vnd`. Khoảng sai báo `thang_chua_toi` hoặc `khoang_thang_sai_toi_da_36` trước khi
gọi API. Kiểm: harness `TONG-NO-THANG.01` (`test_pg_v7_backend_tong_no_thang.py`, so mọi sổ với `get_ledger`, hiệu trước/sau của
hai sổ giả), route và công cụ với API giả (`test_v7_tim_cont_khach_thang.py`, `test_zalo_bot_lookup.py`).

Trạng thái: đã triển khai trên hao ngày 7/12/2026 qua PR #893;
[kiểm chứng và giới hạn](../docs/deploys/2026-12-07-tra-cuu-bang-bieu-debit-kho.md).
Migration chỉ thêm hàm đọc, không đổi dữ liệu. Không được kết luận kết quả toàn sổ khi API lỗi hoặc còn trang chưa đọc.
