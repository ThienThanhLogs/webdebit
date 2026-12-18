# SO-DOI-SOAT-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Sửa màn Sổ khách theo bản audit UX 19/12/2026: sắp lại cách đọc số và kiểm chuyến, giữ bố cục đang quen. Spec: [`specs/v7-so-khach-doi-soat.md`](../../specs/v7-so-khach-doi-soat.md).

1. **Hai kiểu xem bảng chuyến**, nút `Đối soát | Đủ cột` trên thanh bảng chuyến.
   - Đối soát: STT, Số container, Hãng tàu, (Shipper, Consignee khi đủ chỗ), Ngày chuyến, Tuyến, Thành tiền. Ẩn giá, phụ phí, VAT.
   - Chuyến còn việc có nhãn cạnh Thành tiền: "chưa giá", "hỏi phí", "thiếu cước". Bấm nhãn thì về Đủ cột, đứng đúng ô phải làm.
   - Máy tính mở ở Đủ cột, máy tính bảng (761–1100px) mở ở Đối soát. Đã bấm thì mọi tháng theo lựa chọn đó tới khi tải lại trang; không nhớ theo trình duyệt, như nút cột phí trống ([SO-GON-07](so-gon-07.md)).
2. **Số nổi nhất là "Còn nợ hiện tại"** ở đầu sổ: 22px, đậm nhất. "Còn nợ cuối T…" của tháng đang xem 18px. Thay mức 22px của số cuối tháng ở [SO-GON-08](so-gon-08.md) (gói 6); mọi khổ màn giống nhau.
3. **Thanh công thức** đứng cố định ngay trên tiêu đề cột, ghi tên và số từng khoản. Thay khung nổi dưới ô của [CONG-THUC-O-01](cong-thuc-o-01.md), khung đó che dòng dưới và chỉ phân biệt khoản bằng màu.
4. **Ghi phiếu thu:** ngày trả thuộc tháng khác tháng đang xem thì ngay dưới ô ngày ghi "Phiếu vào T12/2026, đang xem T5/2026". Phiếu vẫn vào tháng của ngày trả như cũ, không chặn.
5. **Hộp phụ phí** mở ra thì tiêu điểm ở chính hộp, không ở nút "Tính khách…" ([PS-O-KHAC-01](ps-o-khac-01.md)). Enter hay phím cách gõ theo đà không bấm nút nào; Tab tới nút đầu.
6. **Phiếu thu thu gọn sẵn** ở màn tới 1100px, còn số phiếu và nút "+ Ghi phiếu thu"; tổng tiền ở dòng Khách trả ngay trên. Mở từ liên kết tới một phiếu hay vừa ghi phiếu thì danh sách tự mở. Máy tính luôn mở.
7. **Nút "Tháng này"** cuối dải tháng khi đang xem tháng khác.

Không làm theo audit: gom nút trên thanh chuyến vào một menu. Nút có chữ dễ thấy hơn với người đang dùng; kiểu Đối soát đã bớt hai nút cột phí.

**Sửa đổi cùng ngày** bởi [THANH-CHUYEN-01](thanh-chuyen-01.md): nút trên thanh chỉ còn hình, "Đủ cột" đổi tên thành "Chi tiết", công thức (mục 3) nằm giữa thanh thay cho hàng riêng. Phần trên giữ nguyên chữ lúc chốt.

## Ngày / nguồn

19/12/2026, chat. Người dùng gửi bản audit màn Sổ khách (đo ở 1920, 1280, 800, 390px), kết luận nên sửa riêng màn này ngay và khuyến nghị hai chế độ bảng.

## Hiệu lực và giới hạn

Phạm vi và hai kiểu bảng theo bản audit người dùng gửi. Bộ cột của Đối soát, mặc định theo khổ màn, chữ trên nhãn và vị trí thanh công thức là cách làm của Claude, người dùng chưa xem trước.

Chỉ đổi cách hiện. Không đổi phép tính, số dư, phân bổ, API, DB hay quyền ghi. Cột ẩn chỉ có bề ngang 0: dữ liệu, chép vùng ô và lệnh sửa giữ nguyên.
