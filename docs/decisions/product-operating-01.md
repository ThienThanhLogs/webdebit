# PRODUCT-OPERATING-01

[← Sổ quyết định](../decisions.md)

## Quyết định

22/12/2026, chủ dự án đồng ý triển khai mô hình tổ chức sản phẩm cho WebDebit sau audit ("ok trien khai"). Ưu tiên cải tiến cấu trúc có sẵn, áp dụng thử cho Sổ khách rồi đánh giá để mở rộng.

- [Product Operating Model](../../product/README.md) là hướng dẫn chung cho AI được giao việc: vấn đề và bằng chứng → giả thuyết → spec → triển khai → kiểm kết quả. Việc nhỏ sử dụng quy trình rút gọn hiện hành.
- [Chiến lược](../../product/strategy.md) tập hợp định hướng và chỉ số giai đoạn sau chuyển Sheet. Mục tiêu số mới cần baseline và quyết định cụ thể; chỉ số khớp Sheet của [UX-NEN-01](ux-nen-01.md) thuộc giai đoạn chuyển đổi theo [WEB-CHINH-01](web-chinh-01.md).
- Initiative là hồ sơ bài toán xuyên phiên, liên kết các spec/PR, giữ outcome và bằng chứng, bước kế tiếp. [PLAN](../../PLAN.md) giữ trọng tâm hiện tại, [roadmap](../roadmap.md) giữ lộ trình mốc, sổ quyết định giữ chính sách.
- Phân biệt code đã merge, bản đã release và outcome đã được kiểm chứng. Không vì PR xanh/merge mà đánh dấu initiative hoàn thành. Màn Theo dõi việc vẫn dùng để theo dõi thẻ/PR theo [THEO-DOI-01](theo-doi-01.md); việc đổi cách hiển thị trạng thái có phạm vi riêng.
- Mọi AI được chủ dự án giao việc đọc cùng context và quy trình; một phiên có thể lần lượt thực hiện các trách nhiệm sản phẩm/kỹ thuật. Quyết định này không tự khởi chạy agent khác, không cấp quyền ghi tiền hoặc triển khai ngoài quyền đã chốt.
- Thử trước trên [SK-001](../../product/initiatives/sk-001.md), ghi baseline và kết quả tác vụ của người dùng. Chỉ mở rộng mô hình sau khi có đánh giá hiệu quả; các hạng mục đang tạm dừng vẫn chờ giao riêng.

## Bổ sung cùng ngày: làm rõ yêu cầu trước triển khai

Chủ dự án đồng ý áp dụng Requirements Elicitation & Alignment cho cách làm việc với AI (chat: muốn AI xác định được ý định và hỏi kỹ trước khi làm; đồng ý triển khai). AI đọc hiện trạng, làm rõ mục tiêu/phạm vi/ràng buộc/tiêu chí thành công, hỏi kỹ phần mơ hồ có ảnh hưởng đáng kể, playback và thống nhất yêu cầu trước bước phụ thuộc. Yêu cầu đã rõ hoặc đã chốt tiếp tục theo phạm vi giao việc, không cần hỏi xác nhận lại. Quy trình chi tiết ở [Product Operating Model](../../product/README.md#làm-rõ-và-thống-nhất-yêu-cầu-requirements-elicitation--alignment); nội dung đã thống nhất ghi trong spec/initiative hiện hành.

## Hiệu lực

Từ 24/12/2026 vòng đời initiative còn năm bước theo [VIEC-KHONG-ROI-01](viec-khong-roi-01.md); câu nào ở trên nói released/validated thì đọc là lên web/có dùng.

ĐÃ CHỐT hướng tổ chức và phạm vi pilot, 22/12/2026. Đưa vào repo theo PR triển khai mô hình. Bộ chỉ số và tiêu chí đo giai đoạn tiếp theo là ĐỀ XUẤT tới khi đo và được chốt; chưa có kết quả pilot với người dùng. Quy tắc nghiệp vụ và quy trình kiểm/triển khai hiện hành tiếp tục áp dụng.
