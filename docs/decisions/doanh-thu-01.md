# DOANH-THU-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Thêm trang **Doanh thu** để xem tình hình cả năm: một bảng như Excel, hàng × 12 tháng, thêm cột Cả năm và phần trăm. Chỉ xem.

1. Hàng xếp theo loại hàng, đường (biển, bộ) hoặc khách. Ô là doanh thu (triệu đồng) hoặc số cont. Bấm một hàng để tách tiếp: loại hàng tách theo đường; đường và khách tách theo loại hàng.
2. Ô càng nhiều càng đậm. Dòng cuối "Cont chưa có giá" cho biết doanh thu tháng nào còn thiếu.
3. **Doanh thu là số Phát sinh của tháng** trên web, gồm phụ phí và VAT, theo tháng nợ. Không phải tiền đã thu. Hàng Tổng bằng đúng Phát sinh của Tổng quan và Báo cáo tháng ở cùng thời điểm.
4. Tiền không gắn với cont nào (dòng thuế, phí, điều chỉnh cả tháng) nằm ở một hàng riêng, không chia vào loại hàng.
5. Chỉ quản lý mở được.

Định nghĩa và nguồn từng con số ở [spec](../../specs/doanh-thu-ca-nam.md).

6. Bổ sung 30/12/2026, sau khi dùng thử:
   - Tháng thiếu giá ghi rõ "thiếu giá" và không tô đậm nhạt; số cont chưa có giá đứng cạnh số cả năm.
   - Tổng và Cont chưa có giá ghim ở mép dưới bảng.
   - Trong tháng 1 mở sẵn năm vừa xong.
   - Chữ: "Doanh thu cả năm, gồm VAT"; hàng ở mục 4 tên là "Khoản không theo cont".
   - Điện thoại: Cả năm ngay sau tên, tên đủ chữ, chạm một lần thấy số, mở hàng thì bảng đứng yên.

## Ngày / nguồn

30/12/2026, người dùng, chat. Người dùng giao làm dashboard doanh thu theo một file Excel mẫu, nói mục đích là "Xem tình hình cả năm", xem hai bản phác dữ liệu giả (A: biểu đồ và khối; B: một bảng như Excel) rồi chọn "Bản B". Cùng ngày, xem ảnh Bây giờ / Nên là của bản đánh giá và chọn "Cả năm mục" (mục 6).

## Hiệu lực và giới hạn

ĐÃ CHỐT (người dùng): mục đích, bố cục bản B (mục 1, 2), cách hiện ở mục 6.

ĐỀ XUẤT của người làm, chờ người dùng xem bản chạy ở máy: mục 3 (đếm theo Phát sinh, giữ cả tiền ghi hai lần), mục 4, mục 5.

Chưa triển khai. Không đổi luật tiền, không migration, không ghi sổ.
