# THANH-CHUYEN-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Thanh "Chuyến trong tháng" của Sổ khách chỉ dùng nút hình, càng tối giản càng tốt. Spec: [`specs/v7-thanh-bang-chuyen.md`](../../specs/v7-thanh-bang-chuyen.md).

1. **Nút trên thanh chỉ là hình, không chữ.** Tên và trạng thái hiện ở chú thích khi rê chuột hoặc Tab tới, và ở tên đọc cho trình đọc màn hình.
2. **Ba nhóm, mỗi nhóm một chỗ cố định:**
   - Cách xem, sát tên bảng: Đối soát | Chi tiết, con mắt hiện hay ẩn cột phí trống.
   - Cài đặt của sổ: thêm cột phí, bảng giá, VAT 8% (nền xanh là tháng đang xem có tính VAT).
   - Việc làm, sau vạch mờ: làm mới từ Sheet, debit note.
3. **"Đủ cột" đổi tên thành "Chi tiết"**, vì kiểu này vẫn có thể đang ẩn cột phí trống.
4. **Công thức của ô đang chọn nằm giữa thanh**, không còn hàng riêng dưới thanh. Chưa chọn ô thì chỗ đó trống, không có câu gợi ý. Cửa sổ từ 1100px trở xuống không đủ chỗ ở giữa thì công thức thả xuống, đè lên tiêu đề cột trong lúc đang chọn.
5. **Tên bảng ghi "Chuyến trong tháng · 17"**, bỏ chữ "chuyến" lặp lại. Điện thoại ghi đủ "17 chuyến" vì số đứng riêng một dòng.
6. **Nút cùng một cỡ:** 36px ở máy tính, 40px ở máy tính bảng và điện thoại. Đổi kiểu xem, ẩn cột, chọn ô hay đang lấy từ Sheet thì nút và bảng đứng yên.
7. **Màn rộng: cột Tuyến rồi Shipper hiện đủ chữ trước**, chỗ còn dư mới để tên cột phí nằm một dòng.

## Ngày / nguồn

19/12/2026, chat. Người dùng gửi bản audit riêng của thanh này (đo ở 1920, 1280px và điện thoại), rồi chốt hướng: "mình thích chỉ dùng icon/asset thôi cho hiệu quả nha. Kiểu càng tối giản càng tốt".

## Hiệu lực và giới hạn

**Cập nhật 23/12/2026:** thứ tự nhóm nút (mục 2), hai nút Đối soát và Chi tiết, tên bảng (mục 5) thay bởi [`SO-KHACH-MOT-TO-01`](so-khach-mot-to-01.md); nút chỉ có hình, cùng cỡ và đứng yên thì giữ.

**Cập nhật 25/12/2026:** thêm cột phí rời thanh này, sang dấu + cạnh chữ Khác ([COT-PHI-CANH-KHAC-01](cot-phi-canh-khac-01.md)).

Mục 1 người dùng chốt. Mục 2–7 là cách làm của Claude theo bản audit và câu trên; người dùng chưa xem trước.

Thay các chi tiết cũ:
- [SO-DOI-SOAT-01](so-doi-soat-01.md): tên "Đủ cột", hàng công thức riêng, câu "Nút có chữ dễ thấy hơn" ở phần không làm.
- [SO-GON-08](so-gon-08.md): chữ trên hai nút cột phí (mục 3, 14, 21), chữ trạng thái trên nút VAT (mục 26), thứ tự chia chỗ dư của gói 3.
- [SO-GON-07](so-gon-07.md): chữ "Ẩn n / Hiện n cột phí trống" nay ở chú thích của nút con mắt.

Bản audit đề nghị nút có chữ và nhãn trạng thái; chỗ nào khác câu người dùng chốt thì theo người dùng. Chỉ áp cho thanh này, không áp cho nút ở chỗ khác ("+ Ghi phiếu thu", nút trong hộp, menu).

Chỉ đổi cách hiện. Không đổi phép tính, số dư, phân bổ, API, DB hay quyền ghi.
