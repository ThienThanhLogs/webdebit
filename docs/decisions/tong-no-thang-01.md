# TONG-NO-THANG-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Bot Hỏi đáp trả lời được **tổng nợ cả công ty cuối từng tháng**. Người dùng chốt ngày 8/12/2026 ("Làm"), sau khi hỏi thử trên
`hao` cho thấy bot phải từ chối câu "tổng nợ cuối mỗi tháng": web không lưu và không tính chuỗi số đó ở đâu cả. Tổng quan chỉ có
tổng nợ hôm nay; Công nợ theo tháng là phần nợ phát sinh của từng tháng còn chưa thu, không phải số dư cuối tháng.

Claude chọn cách làm (ĐỀ XUẤT, trong phạm vi trên):

- Một hàm SQL chỉ đọc `sokhach.get_month_end_totals(date,date)` tính mỗi tháng trong khoảng (mặc định 12 tháng tới tháng hiện
  tại, giờ VN; tối đa 36 tháng; không quá tháng hiện tại).
- Số cuối tháng của từng sổ đúng phép thanh tháng Sổ khách (`get_ledger`, [`KHACH-THANG-02`](khach-thang-02.md)): tổng còn nợ
  hôm nay của sổ trừ (phát sinh − đã thu) của các tháng sau. Sổ không có dòng ở một tháng mang số cuối của tháng gần nhất trước đó.
  Tập sổ là mọi sổ đang hoạt động, như Tổng quan.
- Cộng các sổ theo luật thẻ Tổng nợ của Tổng quan: **nợ cuối tháng** chỉ cộng sổ còn nợ (> 0), kèm số khách; **khách trả dư**
  (sổ < 0) tách riêng; **số dư ròng** là hai phần cộng lại. Thêm phát sinh, đã thu của tháng (như `get_month_customers`) và số
  dư đầu tháng = số dư ròng − phát sinh + đã thu, để mỗi tháng tự khớp và tháng sau mở bằng số tháng trước đóng.
- Tháng hiện tại chưa hết: số là đến hôm nay; khi không sổ nào có dòng của tháng sau, nợ cuối tháng hiện tại bằng thẻ Tổng nợ.
- Đọc qua `GET /api/v7/month-end-totals?from=&to=` (mọi login, như Tổng quan) và công cụ bot `no_cuoi_thang` (cả bộ cũ và
  Hermes web). Không thêm màn hay khối mới trên web.

## Phạm vi

Chỉ đọc: không ghi, không đổi số dư, không đổi luật tiền hay phân bổ. Migration
`2026-12-08-v7-tong-no-cuoi-thang.sql` chỉ thêm một hàm, không tăng `schema_level`. Spec và kiểm chấp nhận ở
[spec tra cứu của bot](../../specs/bot-tra-cuu-du-viec.md#tổng-nợ-cuối-tháng-cả-công-ty-tong-no-thang-01).

**ĐÃ TRIỂN KHAI trên `hao` 8/12/2026** (release `7d4cb37e`, nhật ký [`deploys/2026-12-08-tong-no-thang.md`](../deploys/2026-12-08-tong-no-thang.md)): migration áp không dừng API, dấu vân tiền trước/sau trùng, checker OK, bot vẽ được biểu đồ nợ cuối tháng. CÒN MỞ: người dùng chưa tự hỏi trên web.
