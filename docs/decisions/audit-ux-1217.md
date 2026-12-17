# AUDIT-UX-1217

[← Sổ quyết định](../decisions.md)

## Quyết định

Năm việc P1 của bản audit "UX, UI và luồng" ngày 17/12/2026, thêm menu điện thoại thấy trong lúc làm. Chỉ đổi cách tìm, cách mở và cách hiện; không đổi API, DB, tiền hay quyền.

1. **Tìm khách ra đúng người cần trước.** Ô Tìm kiếm ở menu và ô đổi khách ở Sổ khách xếp cùng một cách: đúng tên, bắt đầu bằng chữ gõ, đầu một từ, nằm giữa tên, đúng mặt hàng, cuối cùng là đủ mọi từ ở tên cộng mặt hàng. Cùng hạng thì tên ngắn hơn trước. Chữ Hán không còn khớp mọi khách.
2. **Đang lọc ở Tổng quan rồi sang Nợ tháng thì vẫn đúng các khách đó.** Địa chỉ mang `ds=<mã khách>` và `nhom=<tên bộ lọc>`. Nợ tháng hiện tên bộ lọc thành một viên có ✕ để bỏ.
3. **F5 ở Sổ khách vẫn ở tháng đang xem.** Đổi tháng thì `month` ghi vào địa chỉ; tham số mở đúng một chuyến thì bỏ.
4. **Điện thoại:** tiền có đơn vị, nhãn bám lề trái và số bám lề phải, khung chi tiết ghi tiền trước rồi tới thông tin chuyến, ô trống không chiếm dòng. Cont có phụ phí cần xem: nút "Xem" mở lần lượt từng cont ("Cần xem 1/3"); trả lời vẫn làm trên máy tính ([`DIEN-THOAI-CHUYEN-01`](dien-thoai-chuyen-01.md) ý 3).
5. **Bỏ khung chat nổi Hỏi đáp ở mọi trang.** Hỏi đáp chỉ vào từ mục trên menu trái. Cuộc hỏi trong tab vẫn giữ khi sang trang khác rồi quay lại. Thay [`SO-GON-08`](so-gon-08.md) mục 9, [`HOI-WEB-01`](hoi-web-01.md) mục 8 (khung nổi, Phóng to, gợi ý theo trang), [`HOI-MAN-01`](hoi-man-01.md) mục 2 và phần khung nổi của [`HOI-LAM-01`](hoi-lam-01.md).
6. **Menu điện thoại một kiểu cho mọi trang, kể cả Sổ khách.** Tìm kiếm đứng đầu và kết quả hiện ngay dưới nó; phần trang bên cạnh tối đi, bấm vào đó là đóng. Trước đó Tìm kiếm nằm cuối menu nên kết quả rơi ra ngoài màn.
7. **Tổng quan trên điện thoại sắp lại.** Mỗi thẻ là nhãn bên trái, số bên phải: Còn phải thu chia Trong hạn và Quá hạn, nhóm hạn trả nằm ngay dưới; Thu tháng hai dòng; Mặt hàng ba cột; Khách ba cột. Đỏ chỉ cho tiền quá hạn. Đang lọc gì nói một chỗ: dải viên có ✕ ghim trên cùng, thay nhãn phạm vi lặp ở từng khối. Lọc theo tháng thì tên khách một dòng, ba số của tháng ở dòng dưới. Bỏ khỏi màn hẹp: nút ‹ › tháng, giờ cập nhật, thước thu tháng, số khách của từng mặt hàng, số tiền trên chip. Màn rộng không đổi.
8. **Ô Khác của Sổ khách hiện thẳng số chưa tính khách**, chữ nhạt ([`PS-O-KHAC-01`](ps-o-khac-01.md), sửa đổi lượt hai 17/12/2026).
9. **Hai màn ở cửa sổ hẹp** (người dùng: "Sửa cả hai"). Tổng quan: từ 701 tới 1099px khối mặt hàng xếp một cột, tên mặt hàng luôn đủ chữ. Báo cáo tháng từ 900px trở xuống không cuộn ngang: mỗi khách, mỗi chuyến là một khối, tiền ở mép phải; chuyến khớp booking đứng một dòng, chuyến lệch mới hiện ngày booking và ngày web; các câu giải thích thu vào "Cách tính". Từ 1200px không đổi.
10. **Các mục P2 của bản audit (18/12/2026), phần không đổi bố cục:**
    - Báo cáo tháng: chuyến booking chưa tới ngày đi (từ ngày mai) là "Chờ ngày", không báo đỏ ([`BAO-CAO-THANG-03`](bao-cao-thang-03.md)); mở một khách thì chuyến cần xem đứng đầu.
    - Tổng quan: thẻ Thu tháng là hai thanh Đã thu và Phát sinh cùng một thang tiền, bỏ vạch ngày; viên số ghi rõ "chưa giá", "trả thừa"; Khách mới tách khỏi ba nhóm rủi ro; dòng tổng ghi tiền quá hạn một lần; nút "?" hiện cách xếp nhóm bằng chạm hay bàn phím; cột đang xếp có mũi tên.
    - Nợ tháng: từ 761 tới 1100px cột Mọi năm ghim ở mép phải, mở ra ở các tháng gần nhất.
    - Bảng thu: bấm một dòng thì Sổ khách mở đúng phiếu đó và tô nền (`?phieu=`), kể cả hai phiếu cùng ngày cùng tiền.
    - Ghi phiếu thu để trống ngày: báo "Nhập ngày trả", không báo sai dạng.
    - Thu chi: "Chờ vào sổ" và "Quá 3 ngày" là hai bộ lọc; máy Zalo im thì chỉ một cảnh báo.
    - Lịch sử: tìm theo sổ, số cont, việc; việc cùng loại của máy gom lại sau 3 dòng.
    - Hỏi đáp: tên cuộc hỏi dài hiện hai dòng.

Chữ trên màn: nhãn ngắn thay cho câu, số cùng mép phải, không dòng nào rớt chữ ở 360–414px và 1265px. Người đang xem trên điện thoại: tối đa ba ảnh tròn cùng hàng với ô bên cạnh, còn lại ghi "+2".

## Ngày / nguồn

17/12/2026, chat. Người dùng gửi file audit, chọn xem trên canvas trước ("ok sửa lên canvas cho mình xem trước"). Bản vẽ qua ba lượt theo góp ý: bớt chữ; câu chữ tự nhiên hơn, thẳng lề, không rớt dòng; rồi menu. Người dùng chốt menu: "Đúng kiểu này". Xem bản bấm thử, người dùng chê Tổng quan điện thoại "lộn xộn điên, ai mà dùng dc nhỉ" (mục 7) và muốn số đề xuất ở ô Khác "hiện số trực tiếp lên nhưng làm mờ" (mục 8). Sau khi lên web, Claude báo hai lỗi có từ trước ở cửa sổ hẹp, người dùng trả lời "Sửa cả hai" (mục 9). Danh sách màn đã sửa và test ở [spec](../../specs/audit-ux-2026-12-17.md#đợt-2-năm-việc-p1-của-bản-audit-thứ-ba).

## Hiệu lực và giới hạn

ĐÃ CHỐT mục 6. Mục 8 ĐÃ CHỐT ý, mục 7 là cách Claude sắp theo lời chê. Mục 1–9 ĐÃ TRIỂN KHAI trên `hao` 17/12/2026 (mục 1–8 người dùng: "Đưa lên web"; cách sắp mục 9 là của Claude). Mục 10 ĐÃ CODE, người dùng giao "xử lý các việc đang chờ", cách làm là của Claude; trạng thái triển khai ghi theo lượt `Deploy hao`.

CÒN MỞ: ở Tổng quan đưa bảng Khách cần đòi trước lên trên khối mặt hàng, chờ người dùng xem bản vẽ ([`DASH-07`](dash-07.md), [`DASH-09`](dash-09.md) từng giữ thứ tự hiện nay). Ẩn cột phí trống ở Sổ khách (SK-04 của audit) không làm vì trái quyết định cũ của người dùng.

Lọc Tổng quan theo tháng thì sổ đã trả hết không có ở Nợ tháng (trang đó chỉ liệt kê sổ còn số dư), nên số khách hai bên có thể lệch.
