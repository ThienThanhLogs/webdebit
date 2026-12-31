# Nhập một phí Bảo hiểm theo giấy (30/12/2026)

**ĐÃ GHI trên sổ thật khoảng 18:35 giờ VN ngày 30/12/2026, ĐÃ KIỂM CHỨNG.** Người dùng xem chuyến trên sổ, xác nhận đúng chuyến rồi giao "nhập bảo hiểm thôi". Khoản Health + KĐ của chuyến đó để trống theo lời người dùng.

| Mục | Kết quả |
| --- | --- |
| Vì sao máy không tự ghi | Số vận đơn trên giấy khác booking của chuyến một chữ số cuối; luật ghi phí đòi khớp booking ([BAO-HIEM-ZALO-01](../decisions/bao-hiem-zalo-01.md)) |
| Phạm vi | Sổ 238, 1 chuyến, thêm 1 khoản Bảo hiểm bằng tổng có VAT trên giấy (đã mở PDF đối chiếu) |
| Backup trước | Lượt sao lưu theo giờ 11:34 UTC, kết quả success |
| Cách ghi | Lệnh `sokhach.add_trip_fees`, người làm `claude`, khóa chống lặp theo số giấy; chạy thử rồi ROLLBACK trước, sau đó mới ghi |

## Đối soát sau ghi

- Phiên bản sổ tăng 1; tổng chuyến và còn nợ của sổ tăng đúng bằng số giấy.
- Không sổ nào khác đổi. Đọc lại trên web thật thấy khoản mới.

CÒN MỞ: người dùng so số vận đơn trên giấy với bill thật. Từ cùng ngày, chuyến như vậy được nhắc ở Việc cần làm ([BAO-THIEU-PHI-01](../decisions/bao-thieu-phi-01.md)).

Cách quay lại: xóa khoản Bảo hiểm đó ở Sổ khách (có Lịch sử), tổng chuyến và còn nợ trở về như trước.
