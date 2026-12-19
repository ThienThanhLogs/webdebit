# GOT-HINH-THUC-01

[← Sổ quyết định](../decisions.md)

## Quyết định

**Trạng thái: ĐỀ XUẤT.** Chưa merge, chưa triển khai; chờ người dùng xem ảnh Trước/Sau.

Gọt hình thức màn Sổ khách, giữ bố cục, màu navy, mật độ dòng và mọi luồng đang quen. Không đổi công thức, dữ liệu, API hay quyền.

1. **Nền trắng là bình thường.** Nền vàng nhạt chỉ ở đúng ô hay dòng đang cần người gõ hoặc chọn. Ba màu nhóm cột (xanh, vàng, lục) còn ở hàng tiêu đề, thân bảng và dòng Cộng không tô theo nhóm.
2. **Một kiểu nhãn trạng thái.** Chữ 13px độ đậm 600, một dòng, không viên, không viền. Vàng nâu là đụng tới tiền hay tháng nợ, xanh là chỉ đổi thông tin, xám là để biết. Gạch chân là bấm được.
3. **Nhãn ở một chỗ cố định:** dưới số container (Chi tiết, điện thoại) hoặc ở cột "Cần xử lý" sát trước Thành tiền (Đối soát). Nhờ vậy mọi dòng chuyến cao 35px.
4. **Thành tiền chỉ chứa số.** Hai ngoại lệ: ô của chuyến chờ kiểm hay đã loại ở Chi tiết ghi chữ thay số; dòng chưa vào sổ có nút Duyệt ở đó vì chưa có số nào.
5. **Số chưa trừ cước tàu ghi "tạm" trước số**, chữ thường màu vàng nâu, ở cả hai kiểu xem. Dòng Phát sinh đầu tháng đếm "2 thiếu cước", bấm là tới ô Cước tàu. Đối soát đang tính VAT thì tiêu đề Thành tiền ghi "gồm VAT".
6. **Dòng điều chỉnh là dòng thường**, không nền hồng. "+ Điều chỉnh cả tháng" có dòng riêng ngay trên dòng Cộng; dòng Cộng chỉ còn số.
7. **Bề ngang cột theo chữ thật:** cột phí thu theo số tiền của tháng, phần dư về Tuyến rồi Shipper. Bảng vẫn phải cuộn ngang ở màn rộng thì Tuyến và Hãng tàu đọc đủ trước.

## Ngày / nguồn

19/12/2026. Người dùng giao bản yêu cầu "Visual Design Refinement & UI Polish" với 11 mục phải đánh giá (V01–V11) và dặn chưa merge, chưa deploy tới khi có review hình ảnh. Bảy mục trên là cách làm của Claude.

## Hiệu lực và giới hạn

Nếu được duyệt thì thay các chi tiết cũ:

- [SO-GON-08](so-gon-08.md): màu nhóm cột ở thân bảng và dòng Cộng (chốt giữ 9/12/2026, nay chỉ giữ ở tiêu đề); nút "+ Điều chỉnh cả tháng" trong dòng Cộng (mục 8, 14); nền cả dòng và câu "Tiền không đổi" ở dòng khác Sheet (mục 26).
- [SO-GON-06](so-gon-06.md) (2): dải "chờ duyệt" nền vàng, nay nền trắng như các việc khác.
- [SO-DOI-SOAT-01](so-doi-soat-01.md): nhãn cạnh Thành tiền, nay ở cột "Cần xử lý".
- [DIEN-THOAI-CHUYEN-01](dien-thoai-chuyen-01.md): nhãn thay chỗ số tiền, nay dưới số container.

Đánh đổi đã biết:

- Sổ nhiều cột phí ở màn 1920 thấy 6 cột phí thay vì 8 trước khi cuộn ngang, đổi lại Tuyến và Hãng tàu đọc đủ.
- Sổ có bảng giá ở màn 1440 thấy đủ cột Khác mà không phải cuộn ngang, đổi lại Tuyến ngắn hơn.
- Nhãn ngắn hơn câu cũ ("Khác ngày" thay "KHÁC: ngày · Xem"); câu đầy đủ ở chú thích và khung đối chiếu.

Không đổi: thanh công cụ vẫn chỉ dùng hình ([THANH-CHUYEN-01](thanh-chuyen-01.md)); dấu góc cam của ô có phụ phí cần xem ([PS-O-KHAC-01](ps-o-khac-01.md)).
