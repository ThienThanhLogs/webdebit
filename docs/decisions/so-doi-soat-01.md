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

### Sửa đổi lượt hai 19/12/2026: nhãn nói lý do, xem xong vẫn ở Đối soát

Theo bản audit thứ hai (mục SK01, SK02, SK08, Q06) và bảng năm chỗ cần sửa mà người dùng đã đồng ý:

1. **Mỗi việc một nhãn, nhãn nói đúng việc.** "chưa giá", "thiếu cước"; phụ phí thì ghi lý do ("phí chưa tính", "lệch phí", "khác loại phí, tổng đúng", "chưa giá Health"…) thay cho "hỏi phí". Một chuyến hai việc thì hai nhãn.
2. **Xem phụ phí không đổi kiểu bảng.** Bấm nhãn phụ phí thì hộp trả lời mở ngay cạnh nhãn. Esc, nút đóng, bấm ra ngoài hay "Đến cont" đều giữ Đối soát, cùng dòng, cùng chỗ cuộn, tiêu điểm về nhãn. Thay câu "Bấm nhãn thì về Đủ cột" ở mục 1; riêng "chưa giá" và "thiếu cước" vẫn sang Chi tiết vì phải gõ số vào ô.
3. **Chữ bị cắt "…" đọc đủ không cần chuột.** Tuyến, Shipper, Hãng tàu, ghi chú phiếu: Tab tới thì hiện đủ chữ; màn cảm ứng chạm lần đầu để đọc, chạm lần nữa mới vào sửa. Số nằm một phần dưới cột ghim (bảng Chi tiết ở cửa sổ hẹp): Tab tới thì bảng tự cuộn cho thấy đủ số.
4. **Số 0 không mang dấu** ở Phát sinh, Khách trả của dải tháng: tháng khách chưa trả ghi `0`, không ghi `− 0`.
5. **Cửa sổ hẹp** (761–1100px): nhãn không đủ chỗ thì xuống dưới số chứ không cắt chữ, dòng đó cao thêm; bảng vẫn không kéo ngang.

Điện thoại: xem sửa đổi 19/12/2026 ở [DIEN-THOAI-CHUYEN-01](dien-thoai-chuyen-01.md).

## Ngày / nguồn

19/12/2026, chat. Người dùng gửi bản audit màn Sổ khách (đo ở 1920, 1280, 800, 390px), kết luận nên sửa riêng màn này ngay và khuyến nghị hai chế độ bảng.

Sửa đổi lượt hai: 19/12/2026, chat. Người dùng gửi bản audit tổng hợp, nhờ kiểm. Claude dựng lại từng mục trên dữ liệu giả, phần lớn đã xử lý ở [THANH-CHUYEN-01](thanh-chuyen-01.md), còn năm chỗ sai thật; người dùng xem bảng năm chỗ (bây giờ, nên là) rồi nhắn "sửa".

## Hiệu lực và giới hạn

**Cập nhật 23/12/2026:** hai kiểu xem và nhãn lý do cạnh Thành tiền (mục 1; lượt hai mục 1, 2, 5), phiếu thu thu gọn ở màn hẹp (mục 6), nút "Tháng này" cuối dải (mục 7) thay bởi [`SO-KHACH-MOT-TO-01`](so-khach-mot-to-01.md). Còn nợ hiện tại vẫn là số nổi nhất màn.

Phạm vi và hai kiểu bảng theo bản audit người dùng gửi. Bộ cột của Đối soát, mặc định theo khổ màn, chữ trên nhãn và vị trí thanh công thức là cách làm của Claude, người dùng chưa xem trước. Sửa đổi lượt hai: người dùng đồng ý năm chỗ và kết quả mong muốn; chữ của từng nhãn, chỗ đặt nhãn ở cửa sổ hẹp và cách chạm hai lần là của Claude.

Chỉ đổi cách hiện. Không đổi phép tính, số dư, phân bổ, API, DB hay quyền ghi. Cột ẩn chỉ có bề ngang 0: dữ liệu, chép vùng ô và lệnh sửa giữ nguyên.
