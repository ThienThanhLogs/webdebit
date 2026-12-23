# Chiến lược và chỉ số sản phẩm

Cập nhật 22/12/2026. Định hướng dưới đây dựa trên mục tiêu đã chốt trong [UX-NEN-01](../docs/decisions/ux-nen-01.md), [WEB-CHINH-01](../docs/decisions/web-chinh-01.md) và [SPEC](../SPEC.md). Bộ chỉ số vận hành mới là ĐỀ XUẤT để đo và lựa chọn mục tiêu tiếp theo; không tự đặt cam kết số khi chưa có đường cơ sở.

## Định hướng

WebDebit là sổ công nợ phải thu chính thức của HTH. Mục tiêu giai đoạn sau chuyển Sheet là làm cho công việc trên sổ chính xác, hiệu quả, dễ theo dõi và xử lý ngoại lệ. Giá trị số một là ghi đúng tiền. Dữ liệu nghiệp vụ lấy từ nguồn gốc đã xác định (booking, chứng từ, xác nhận của người có quyền); không lấy Sheet sổ nợ làm chuẩn mới.

Người dùng chính gồm người nhập công nợ, người theo dõi/đòi nợ và quản lý. Với mỗi initiative, xác định riêng tác vụ và người chịu ảnh hưởng; dữ liệu của từng vai trò cần được kiểm bằng quan sát hiện tại.

## Chỉ số và cách đo

| Outcome | Chỉ số đề xuất | Nguồn và cách đo | Đường cơ sở |
| --- | --- | --- | --- |
| Sổ đủ và chính xác | Số chuyến thiếu/trùng theo booking, sai khách; phát hiện bất biến tiền | Kiểm booking và lưới an toàn, đếm ngoại lệ chưa xử lý, theo từng ngày nghiệp vụ | Đo lại từ nguồn hiện hành; xem [vận hành](../docs/van-hanh.md) |
| Ghi tiền đáng tin | Tỷ lệ phiếu hủy/sửa do nhầm; số tiền sai phát hiện sau ghi | Lịch sử có người làm, phân loại nguyên nhân có kiểm chứng; không coi mọi sửa/hủy là lỗi | Chưa đo theo nguyên nhân trong giai đoạn mới |
| Nhập liệu hiệu quả | Thời gian thực hiện tác vụ gõ/dán giá, phụ phí, phiếu thu; tỷ lệ tự hoàn thành | Quan sát tác vụ ở máy người nhập; lịch sử thao tác dùng để bổ trợ, không suy thời gian nhập từ khoảng trống trong mọi ca | Đo trong [SK-001](initiatives/sk-001.md) |
| Ngoại lệ được xử lý kịp thời | Số chuyến thiếu giá/chờ kiểm và tuổi tồn đọng; thời gian từ phát hiện tới xử lý | Hàng chờ và lịch sử; tách ngoại lệ mở mới khỏi tồn cũ | Chưa lập đường cơ sở |
| Hệ thống đáng tin cậy | Job thành công đúng hạn, thời gian gián đoạn, khả năng phục hồi | Máy chạy, healthchecks, nhật ký và diễn tập sao lưu | Đọc báo cáo vận hành theo ngày kiểm |
| Theo dõi công nợ hiệu quả | Thời gian kiểm được khách cần đòi và tình trạng nợ, tỷ lệ hoàn thành tác vụ | Thử tác vụ với quản lý/đòi nợ, kiểm kết quả với sổ | Chưa đo theo cùng kịch bản |

Khi đo ghi ngày, cửa sổ đo, đơn vị, mẫu số nếu có tỷ lệ, môi trường và giới hạn. Báo cáo chỉ lưu số tổng hợp đã lọc. Chỉ đặt target có căn cứ sau khi đã có baseline và xác định mức cải thiện cần thiết. Các nguyên tắc và ngưỡng nghiệp vụ đã chốt tiếp tục áp dụng theo quyết định gốc.

## Ưu tiên giai đoạn

1. Giữ chính xác và ổn định sổ chính thức.
2. Kiểm chứng hiệu quả các luồng phổ biến, bắt đầu từ Sổ khách, rồi lựa chọn cải tiến có bằng chứng.
3. Đo giá trị trước khi quyết định mở rộng các mảng tự động hóa hay nghiệp vụ mới.

Mục tiêu này không đưa các việc đang tạm dừng vào phạm vi làm lại. Xem [roadmap](../docs/roadmap.md) và [PLAN](../PLAN.md) về trọng tâm và các quyết định còn mở.
