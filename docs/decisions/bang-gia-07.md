# BANG-GIA-07

[← Sổ quyết định](../decisions.md)

## Quyết định

Khung **Bảng giá** mở ra là **một bảng để đọc, nhóm theo đợt giá**: mỗi đợt một khối, trong khối là giá khách và giá TT cạnh nhau; các đợt **cạnh nhau cho dễ so**, mới nhất trước. Muốn đổi mới bấm, và chỗ gõ là màn riêng. Thay phần bố cục của [`BANG-GIA-05`](bang-gia-05.md); ma trận nơi đi × đợt giá, bước xem lại trước khi lưu và dải "nơi đi ngoài bảng" giữ nguyên.

1. **Mở ra để đọc**, không có ô gõ. **Chỉ đợt đang dùng có màu**: đầu khối xanh đậm, số đậm và to hơn, cột giá TT nền xanh rõ. Đợt cũ xám hẳn, chữ nhạt; đợt sắp dùng đầu vàng, chữ thường. Mỗi khối kẻ ô như Excel. Hai loại giá đổi khác ngày nhau thì bảng cắt ở cả hai ngày, nên khối nào cũng hiện đủ hai giá đang có hiệu lực lúc đó. Nơi chưa có giá đang dùng ghi "Chưa có". Hàng cuối "So với trước" nói tăng, giảm bao nhiêu hay đổi mấy nơi.
2. **Hai dòng chú thích** trên bảng nói ai trả giá nào: giá khách là mọi shipper, giá TT là riêng các tên được tích.
3. **Một nút chính "Đổi giá"**: chọn ngày, gõ giá mới cạnh giá đang dùng, xem lại, lưu. Mặc định chỉ hiện giá TT; giá khách bật bằng một ô tích, không bật thì giá khách đang dùng chạy tiếp. **Bước xem lại liệt kê mọi giá bắt đầu, đổi hay dừng**, kể cả loại giá màn gõ không hiện. Bấm vào một số là sửa đúng số đó, bấm đầu khối là sửa cả đợt.
4. **Ai tính giá TT** là một màn riêng, mỗi shipper một ô tích.
5. **Lỗi, câu hỏi, câu báo ở chân khung**, để hàng đang gõ không bị đẩy.
6. **Cột Nơi đến chỉ hiện ở sổ có dùng** ([`BANG-GIA-04`](bang-gia-04.md) giữ nguyên).

Không đổi luật tiền, API hay DB: `GET/POST /api/v7/price-table` giữ nguyên, giá trống vẫn khác 0.

## Ngày / nguồn

24/12/2026, chat. Người dùng gửi ảnh khung đang chạy: "i think this is not user friendly and bad UX UI for user". Thứ tự chốt:

- Chọn các đợt cạnh nhau: "I need periods side by side for easier to compare".
- Bản làm đầu tiên (mọi ô đều là ô gõ, danh sách shipper đứng bên phải) bị chê: "this is so hard for new user to understand, keep it simple and simple to config too"; bản phác sau đó: "the design is bad, hard to read, hard to distingush". Sáu bản phác A–F không chọn.
- Xem G (một bảng, hai khối màu) và H (hai bảng rời, Claude đề xuất) rồi chọn **G**: "One table".
- Xem bản G đã code xong (khối theo loại giá, trong khối là các đợt) thì đổi cách nhóm: "cái này bị khó xem í, nên nhóm lại theo period chứ sao tách ra vậy". Từ đây khối là đợt giá.
- Xem bản nhóm theo đợt thì chê tiếp: "desgin hiện tại khó phân biệt quá". Xem hai bản phác trên màn thật, A (giữ bố cục, tương phản mạnh) và B (mỗi đợt một cột, mỗi nơi hai dòng Khách và TT), rồi chọn **A**: "Strong contrast (A)".
- Phiên review tìm ra giá khách có thể bị dừng, sống lại hay mất mà màn không nói (hai loại giá bắt đầu khác ngày; mọi đợt đã hết hạn; vừa dán từ Sheet). Xem nguyên nhân gốc và cách sửa rồi đồng ý: "OK, fix it".

Đo trước khi phác (Lịch sử trên web, chỉ đọc, chỉ đếm, 29/10–24/12/2026): 14 lần lưu bảng giá, 5 sổ, một người; lần nào cũng là cả một đợt mới, không lần nào chỉ sửa một giá. Mỗi sổ 1–3 đợt, 4–14 nơi đi, một sổ dùng Nơi đến, bốn sổ có giá TT.

## Hiệu lực và giới hạn

Mục 1–5 người dùng ĐÃ CHỐT qua bản bấm thử G, cách nhóm theo đợt chốt sau khi xem bản G đã code, màu và độ đậm chốt qua bản phác A. Claude tự chọn, đổi lại được: nút "+ Cột nơi đến" chỉ hiện sau khi thêm nơi đi; "Xóa đợt này" đi thẳng tới bước xem lại; hai đợt liền ngày giá y hệt vẫn là hai khối; mặc định hiện ba đợt gần nhất (màn hẹp hai đợt), cũ hơn thì bấm mới hiện; gõ đúng ngày bắt đầu của đợt đang dùng thì sửa chính đợt đó. Cách làm chi tiết ở [spec](../../specs/v7-bang-gia-ma-tran.md). Lên web khi người dùng xem bản đã code xong ở máy và đồng ý ([`GIAO-DIEN-CHO-DUYET-01`](giao-dien-cho-duyet-01.md)).

Không làm ô "Giá TT = giá khách + N": người dùng đã bỏ "Cộng đều +N" ngày 13/11/2026 (`BANG-GIA-05`).

**Cập nhật 26/12/2026:** dán vùng Sheet và dán nhiều ô bỏ theo [`BO-DAN-BANG-GIA-01`](bo-dan-bang-gia-01.md); phần còn lại giữ nguyên.

- [ ] Kiểm lại 2027-01-14: đếm trong Lịch sử số lần lưu bảng giá (`price_table_edit`), số sổ và số người từ ngày lên web, và nút "+ Cột nơi đến" có thêm sổ nào dùng không; không ai dùng thì đề xuất bỏ.
