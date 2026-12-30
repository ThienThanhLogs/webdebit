# DOANH-THU-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Thêm trang **Doanh thu** để xem tình hình cả năm: một bảng như Excel, hàng × 12 tháng, thêm cột Cả năm và phần trăm. Chỉ xem.

1. Hàng xếp theo loại hàng, đường (biển, bộ) hoặc khách. Ô là doanh thu (triệu đồng) hoặc số cont. Bấm một hàng để tách tiếp: loại hàng tách theo đường; đường và khách tách theo loại hàng.
2. Ô càng nhiều càng đậm. Dòng cuối "Cont chưa có giá" cho biết doanh thu tháng nào còn thiếu.
3. **Doanh thu là số Phát sinh của tháng** trên web, gồm phụ phí và VAT, theo tháng nợ. Không phải tiền đã thu. Hàng Tổng bằng đúng Phát sinh của Tổng quan và Báo cáo tháng ở cùng thời điểm, cộng thêm Phát sinh của sổ đã lưu trữ (hai trang kia bỏ sổ lưu trữ; đó vẫn là doanh thu của năm). Chuyến bị ghi hai lần trong sổ thì đếm một cont nhưng cộng cả hai số tiền, vì sổ của khách đang tính như vậy và máy không biết dòng thứ hai là gõ nhầm hay khoản thu thêm; muốn bớt thì xóa dòng thừa trong sổ.
4. Tiền không gắn với cont nào (dòng thuế, phí, điều chỉnh cả tháng) nằm ở một hàng riêng, không chia vào loại hàng.
5. Chỉ quản lý mở được.

Định nghĩa và nguồn từng con số ở [spec](../../specs/doanh-thu-ca-nam.md).

6. Bổ sung 30/12/2026, sau khi dùng thử:
   - Tháng thiếu giá ghi rõ "thiếu giá" và không tô đậm nhạt; số cont chưa có giá đứng cạnh số cả năm.
   - Tổng và Cont chưa có giá ghim ở mép dưới bảng.
   - Trong tháng 1 mở sẵn năm vừa xong.
   - Chữ: "Doanh thu cả năm, gồm VAT"; hàng ở mục 4 tên là "Khoản không theo cont".
   - Điện thoại: Cả năm ngay sau tên, tên đủ chữ, chạm một lần thấy số, mở hàng thì bảng đứng yên.

7. Nút ↻ tính lại số ngay (30/12/2026): trước đó nút chỉ tải lại số của lượt mỗi giờ gần nhất. Bấm thì máy chủ chạy đúng lượt đó, khoảng một phút; trong lúc chờ bảng cũ vẫn xem được, xong thì tự hiện số mới. Nhiều người cùng bấm thì chung lượt kế tiếp; bấm giữa lúc đang tính thì máy tính thêm một vòng nữa rồi mới báo xong, vì giá vừa nhập có thể chưa vào vòng đang chạy. Không tính được thì giữ số cũ kèm giờ. Không đổi cách tính, lịch mỗi giờ hay quyền.

## Ngày / nguồn

30/12/2026, người dùng, chat. Người dùng giao làm dashboard doanh thu theo một file Excel mẫu, nói mục đích là "Xem tình hình cả năm", xem hai bản phác dữ liệu giả (A: biểu đồ và khối; B: một bảng như Excel) rồi chọn "Bản B". Cùng ngày, xem ảnh Bây giờ / Nên là của bản đánh giá và chọn "Cả năm mục" (mục 6), nhận địa chỉ bản chạy ở máy rồi nói "Ổn, mở PR". Với chuyến ghi hai lần, xem ví dụ số bịa của hai cách (A: cộng cả hai như sổ; B: chỉ tính một lần) và chọn "A". Sau lượt review độc lập, xem bảng Bây giờ / Nên là của ba điểm (đếm theo biển số xe, chỗ xếp tiền của chuyến ghi hai dòng, một sổ lỗi không dừng lượt so booking) và chọn "Sửa trước".

Mục 7: cùng ngày, người dùng hỏi màn này có theo thời gian thực không, được giải thích vì sao tính mỗi giờ, rồi nói "ừa làm nút tính ngay đi". Xem bảng các trạng thái của nút, thời gian chờ, phần cài trên máy chủ và trả lời "Đồng ý, làm đi".

## Hiệu lực và giới hạn

ĐÃ CHỐT (người dùng): mục đích, bố cục bản B (mục 1, 2), tính theo Phát sinh và giữ cả tiền ghi hai lần (mục 3), cách hiện ở mục 6, nút tính lại ở mục 7.

ĐỀ XUẤT của người làm, có trong bản người dùng đã đồng ý mở PR nhưng chưa hỏi riêng: mục 4 (hàng riêng cho khoản không theo cont), mục 5 (chỉ quản lý).

Mục 1–6 đã lên web 30/12/2026 (ThienThanhLogs/webdebit#1229). Mục 7 cần thêm unit `.path` trên máy chủ ([runbook](../v7-deploy-runbook.md#nút-tính-lại-ở-trang-doanh-thu--cài-unit-path-doanh-thu-01-mục-7)); chưa cài thì nút chỉ tải lại số đang có. Không đổi luật tiền, không migration, không ghi sổ.
