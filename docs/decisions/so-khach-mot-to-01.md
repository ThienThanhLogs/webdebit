# SO-KHACH-MOT-TO-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Màn Sổ khách trên web theo bản bấm thử người dùng đã duyệt (PR 1101, bản 28). Spec: [`specs/so-khach-mot-to.md`](../../specs/so-khach-mot-to.md).

1. **Một tờ, không còn hai thẻ.** Số nợ tháng ở cột trái, phiếu thu của tháng ở cột phải, bảng chuyến ngay dưới. "Nợ cuối tháng" nằm cùng hàng với thanh bảng chuyến và dính theo khi cuộn; cửa sổ tới 1100px thì là dòng thứ tư của cột trái.
2. **Đầu sổ một hàng:** tên khách, mặt hàng, còn nợ hiện tại. Tên dài quá chỗ thì xuống dòng, không cắt. Còn chuyến chưa tính vào nợ thì ghi "tạm tính" cạnh nhãn. Khách trả dư thì nhãn đổi thành "Khách dư", "Dư cuối tháng", số không mang dấu trừ.
3. **Dải tháng** là các viên bấm; tháng còn việc có chấm (năm đang thu gọn thì chấm ở nút năm), tháng hiện tại ghi "tháng này" ngay trong viên. Cuộn xuống khỏi khối phiếu thu thì cuối dải hiện "Đã thu … · n phiếu" và "Ghi phiếu thu".
4. **Phiếu thu** mỗi phiếu một dòng: ngày, hình thức (khi tháng có hình thức khác "Thu tiền"), số tiền, ghi chú, ảnh chứng từ, ⋯. Luôn một cột để số tiền thẳng hàng; hiện ba phiếu mới nhất, còn lại sau "Xem cả n phiếu" (sửa đổi 23/12/2026, cuối trang). Bỏ cột "Trừ nợ vào tháng"; phần trừ nợ từng tháng xem ở lời nhắc của số tiền. "+ Ghi phiếu thu" nằm ngay dưới phiếu cuối.
5. **Thanh bảng chuyến:** số chuyến, "Cần xử lý (n)", Bảng giá, VAT, Debit note, cột phí, Làm mới. Bỏ hai nút Đối soát và Chi tiết.
6. **"Cần xử lý (n)"** lọc bảng còn các chuyến thiếu giá, thiếu cước tàu, chờ kiểm, phụ phí cần xem, khác Sheet, có thể tính hai lần ([TINH-2-LAN-01](tinh-2-lan-01.md)) và chuyến chờ vào sổ; con trỏ đứng ở ô đầu tiên phải làm, gõ giá xong Enter sang chuyến kế tiếp. Các dải nhắc nói lại những việc này ở trên bảng thì bỏ.
7. **Bảng chuyến:** tiêu đề cột nền đậm chữ trắng, thân bảng nền trắng, bỏ ba màu nhóm cột; ngày ghi dd/mm vì tháng đã nói năm; chuyến chưa có giá mang nhãn "Thiếu giá". Dòng tổng dính đáy màn, không chữ "Cộng", nút "Điều chỉnh…".
8. **Hộp ghi phiếu thu** ở giữa màn, số tiền là ô to nhất, bước xem lại đứng cùng khung và ghi nợ trước, nợ sau ngay trên nút ghi. Bấm đúp ở bước đầu không làm ghi phiếu.

### Chi tiết đi kèm

**Mỗi chuyến đúng một dòng** (35px, điện thoại 44px). Chữ từng đứng thành dòng thứ hai, thứ ba dưới số nay đứng tại chỗ:

- Thiếu giá mà booking có ghi giá: nhãn "booking 45 tr" thay chữ "Thiếu giá", bấm là điền vào ô, người bấm Enter mới ghi.
- Khác Sheet: khung quanh đúng ô ghi khác. Vàng nâu là cần chọn, xanh nhạt là chỉ đổi thông tin; rê chuột đọc được cả hai bên, bấm mở khung so sánh, khung đó có nút "Đóng" và đóng được bằng Esc.
- Booking đã hủy hay đã xóa chuyến: nhãn tím đầu ô Tuyến, bấm mở menu Giữ chuyến, Xóa chuyến ([`BOOKING-GACH-01`](booking-gach-01.md)).
- Chuyến chờ vào sổ ghi lý do ở phần cột tiền ("Sheet chưa ghi mặt hàng", "Chờ tab Sheet", "Chưa vào sổ"…), nút "Duyệt" hay "Xem" ở cột Thành tiền.
- Thiếu chỗ thì tuyến, tên shipper bị cắt "…", rê chuột hay Tab tới là đọc đủ, kể cả ở chuyến chờ vào sổ. Số container không bị cắt: cột rộng theo mã rộng nhất của tháng (mã gõ kèm ghi chú dài thì vẫn "…").

**Phiếu thu:** kẹp giấy chỉ hiện ở phiếu đã có ảnh, thêm ảnh ở ⋯; hộp hỏi hủy cấn trừ mở ngay dưới danh sách phiếu, nút xác nhận màu đỏ; phiếu trừ đúng nợ tháng của nó thì không có lời nhắc. Phiếu sổ gốc có ngày khác tháng đang xem ghi "kỳ ghi sổ T9" (không vẽ năm, như ngày), ngày có thể đảo thì hỏi "có thể là 01/10?". Câu hỏi đứng đầu dòng, rồi ghi chú, rồi nhãn kỳ; thiếu chỗ thì cắt ở cuối dòng, không chữ nào lấn sang nút ⋯. Điện thoại: ghi chú được hai dòng, dài hơn thì chạm để đọc; bấm chỗ nào trong ô ghi chú cũng trúng.

**Phụ phí cần xem:** đang lọc thì cạnh nút có câu "n cont có phụ phí cần xem" và "Đến cont tiếp"; từ hai cont thì chính câu đó mở danh sách (nút "Xem danh sách" cũ). Cửa sổ hẹp thì câu rút ngắn, các nút hình không bị cắt; đang xem công thức của một ô thì công thức lấy chỗ của câu.

**Thao tác:** lỗi của một ô là khung nhỏ ngay dưới ô; mỗi lần Esc đóng đúng một thứ; "Đến cont tiếp" sang tháng khác vẫn giữ bộ lọc; đổi tháng bằng dải tháng thì bộ lọc tắt; mở sổ từ link có tháng thì trang đứng ở đầu, dải việc của cả sổ không bị cuộn khuất.

**Hộp ghi phiếu:** thứ tự Số tiền, Hình thức, Ngày thu (để trống, cạnh ô có nút "Hôm nay"; sửa đổi 25/12/2026, cuối trang), Ghi chú, Chứng từ. Hộp nhỏ và ít chữ (người dùng chốt 23/12/2026: hộp 560×464 to, "there are so many text here, so condense"): máy tính rộng 440px, cao 368px ở màn 1265×560, nút và ô vẫn 40px. Bước nhập không có cột nhãn, tên ô là gợi ý trong ô; Đóng, thêm ảnh (kẹp giấy cạnh Ghi chú) và Thao tác khác (⋯) chỉ dùng hình, có tên khi rê chuột và cho máy đọc màn hình. Nút "Xóa nháp" chỉ hiện khi mở lại nháp hoặc phiếu điền sẵn. Bước xem lại gọi tên từng ô, bỏ dòng Ghi chú, Chứng từ khi trống. Ảnh chứng từ xem cạnh hộp trong lúc gõ, điện thoại chạm để mở. Đóng hộp khi đang gửi thì lệnh vẫn chạy và không kéo người dùng quay lại; mạng chậm thì nút ghi "Đang ghi…". Băng "Đã ghi phiếu…" nổi trên trang, tự tắt sau khoảng 12 giây, vẫn có "Hủy phiếu vừa ghi"; còn việc cho người (ảnh chưa lưu được, ghi chú hay ảnh trùng phiếu khác) thì băng ở lại tới khi bấm Đóng. Nháp, cảnh báo trùng, cảnh báo số lạ, "Không rõ ngày" giữ như cũ.

**Điện thoại:** cột Số container (kèm tuyến) · Ngày · Thành tiền; tình trạng ("Thiếu giá", "Chờ kiểm", "Đã loại", "Chờ duyệt", "Khác Sheet", "Chưa vào sổ") nằm dưới số container; phiếu thu mỗi phiếu một dòng, ⋯ là lối vào mọi việc của phiếu. Các khối tràn hai mép màn, chữ cách mép 16px; bấm tên khách mở ô tìm ngay dưới tên. Lúc chưa mở sổ (danh sách khách, đang đọc, đọc lỗi) chữ đứng sau nút ☰, không nằm dưới nút.

### Thay các phần sau của quyết định trước

Phần không kể tên giữ nguyên.

- [SO-GON-08](so-gon-08.md) (và hai thẻ rời nhau của [SO-GON-06](so-gon-06.md) mục 1): mục 2 (ba màu nhóm cột), mục 8 (chữ của dòng tổng và "+ Điều chỉnh cả tháng"), mục 21 (nút phụ không khung: ⋯ ở đầu sổ và "Điều chỉnh…" nay có khung; dấu + − đứng thành cột riêng), mục 24, 25, 28, 30 (tiêu đề, cột và cách xếp khối phiếu thu), mục 29 (số cuối tháng 16px đậm thay 18px; còn nợ hiện tại vẫn 22px, lớn nhất màn), gói 3 và gói 8 (bề rộng cột: nay theo nội dung). Tên gọi "Ghi chú", "Thêm ảnh chứng từ" và chữ thường của hình thức thu ở mục 30 giữ nguyên. Câu hỏi về ngày có thể đảo nay là "có thể là …?" thay "ngày có thể là …?"; web vẫn chỉ hỏi, không tự đổi.
- [SO-GON-07](so-gon-07.md): cột phí trống tự ẩn khi hiện đủ thì bảng không vừa khung; bấm nút cột phí trống để hiện lại. Bảng vừa khung thì tháng hiện tại vẫn hiện đủ cột.
- [SO-DOI-SOAT-01](so-doi-soat-01.md) mục 1 và sửa đổi lượt hai mục 1, 2, 5: hai kiểu xem và nhãn lý do cạnh Thành tiền, thay bằng dấu tại ô và nút lọc; mục 6: thu gọn phiếu thu ở màn hẹp; mục 7: nút "Tháng này" cuối dải.
- [THANH-CHUYEN-01](thanh-chuyen-01.md) mục 2, 5: thứ tự nhóm nút, tên bảng còn "17 chuyến". Nút chỉ có hình, cùng cỡ, đứng yên khi đổi trạng thái thì giữ.
- [DA-THU-01](da-thu-01.md): chỗ hiện phần trừ nợ từng tháng; phiếu vẫn nằm ở tháng của ngày thu.
- [THANH-THANG-01](thanh-thang-01.md): hình dáng viên tháng; nhóm theo năm, tháng trống mờ giữ nguyên.
- [CHUAN-GIAO-DIEN-01](chuan-giao-dien-01.md) quy ước 1: ở Sổ khách chữ "đ" chỉ đứng sau Còn nợ hiện tại, khách dư ghi bằng chữ; quy ước 6: Sổ khách chỉ dùng hai mức đậm 400 và 600.
- [NUT-XOA-DONG-02](nut-xoa-dong-02.md) mục 3: số trong hộp hỏi xóa, hủy gọi tên như ở sổ ("Đã thu", "Nợ cuối tháng"); sửa đổi 19/12/2026: "Thêm ảnh chứng từ" trở lại ⋯ của phiếu chưa có ảnh.
- [PS-O-KHAC-01](ps-o-khac-01.md) mục 5: câu đếm thay nút "Xem danh sách" và chỉ hiện khi đang lọc; danh sách, cách trả lời giữ nguyên.
- [GIA-BOOKING-01](gia-booking-01.md): chỗ đứng của gợi ý giá ở Sổ khách. Người bấm ghi, máy không tự ghi: không đổi.
- [DONG-MO-BOOKING-01](dong-mo-booking-01.md): chuyến booking chưa vào sổ nay tính vào "Cần xử lý" và chấm của tháng, hiện cả trên điện thoại.
- [DUYET-TAI-HANG-01](duyet-tai-hang-01.md) mục 3, [MAY-XOA-CHUYEN-01](may-xoa-chuyen-01.md): hai dải "n chuyến mới từ Sheet chờ duyệt" và "Sheet không còn dòng" ở đầu sổ, thay bằng nút "Cần xử lý". Nút Duyệt ở hàng của chuyến; Giữ, Xóa của chuyến booking đã bỏ mở từ nhãn ở hàng đó.
- [CHUYEN-KHONG-HOI-01](chuyen-khong-hoi-01.md) mục 2: câu "Không cần làm gì" nay ở lời nhắc của dòng "Chờ tab Sheet".
- [DIEN-THOAI-CHUYEN-01](dien-thoai-chuyen-01.md) mục 1, 7: thứ tự cột và cách xếp phiếu thu.

## Ngày / nguồn

23/12/2026, chat. Người dùng giao nâng chất lượng thiết kế Sổ khách trên bản thử dữ liệu giả, tự bấm xem, góp ý khối phiếu thu ("mình thấy diễn giải gây khó hiểu cho người dùng") rồi nói "Đã rõ", sau đó: "thấy cũng ok rồi. có thể code và đưa lên web thật dc ko?".

**Sửa đổi 23/12/2026, mục 4 (phiếu thu một cột).** Người dùng gửi ảnh một tháng ba phiếu, phiếu thứ ba nằm tách sang cột bên phải: "instead of spreading, put it in 1 column only and add expand or narrow". Claude đưa bản phác kèm cái giá: tháng từ ba phiếu trở lên, bảng chuyến thấp hơn đúng một dòng. Người dùng: "Build the column". Đếm chỉ đọc trên `hao` cùng ngày: trong 794 lượt khách–tháng có phiếu, 690 có một hoặc hai phiếu, 45 có ba, 59 có hơn ba. Bản cũ xếp hai, ba cột để bảng chuyến đứng yên ở mọi tháng. Phần này chờ người dùng xem ở máy rồi mới merge ([GIAO-DIEN-CHO-DUYET-01](giao-dien-cho-duyet-01.md)).

**Sửa đổi 25/12/2026, Ngày thu để trống.** Thay câu "Ngày thu (điền sẵn hôm nay)" chốt 23/12/2026. Phiếu mới mở ra thì ô Ngày thu trống, cạnh ô có nút "Hôm nay" điền bằng một cú bấm; quên ngày thì không sang bước xem lại. Phiếu soạn sẵn từ Hỏi đáp, Thu chi giữ ngày đã đọc được. Lý do: đếm chỉ đọc 46 phiếu gõ tay từ 25/11 tới 22/12/2026, 23 phiếu mang ngày khác ngày gõ, 17 phiếu thuộc tháng trước; điền sẵn hôm nay mà quên sửa thì phiếu vào sai ngày, sai tháng. Người dùng chốt 25/12/2026 sau khi xem bản phác Bây giờ / Nên là: "Go ahead".

- [ ] Kiểm lại 2027-01-08: đếm trong Lịch sử thao tác số phiếu thu gõ tay, bao nhiêu phiếu mang ngày khác ngày gõ, bao nhiêu phiếu bị hủy rồi ghi lại vì sai ngày; gần như mọi phiếu đều là hôm nay thì xét lại việc điền sẵn.

**Sửa đổi 26/12/2026, mục 6 (con trỏ khi đang lọc).** Gõ giá xong Enter đi xuống chuyến kế tiếp còn việc; hết chuyến phía dưới thì con trỏ dừng ở ô Đơn giá của dòng tổng, không vòng lên chuyến phía trên. Hàng con trỏ đang đứng chưa bị ẩn dù đã đủ giá, nên gõ tiếp được phụ phí của nó. Người dùng chọn cách để giá lạ chờ ở ô; hai điểm này đi kèm, do Claude đề xuất: [GIA-DON-VI-01](gia-don-vi-01.md).

Chỗ trống bên phải phiếu thu dành cho giấy nhớ của khách: [GHI-CHU-KHACH-01](ghi-chu-khach-01.md).

## Hiệu lực và giới hạn

ĐÃ CHỐT cho màn Sổ khách. Tám mục ở trên theo bản người dùng đã bấm; menu trái, nền trang và màu nút chính giữ màu chung của web. "Chi tiết đi kèm" là cách làm của Claude để ghép vào những thứ bản thử không có hoặc chỉ có một phần (chuyến khác Sheet, chuyến chờ vào sổ, giá booking, thêm cột phí, khoản thu sổ gốc, phiếu đã hủy, người đang cùng mở).

Không đổi phép tính, số dư, phân bổ, API, DB hay quyền ghi. Các ý của bản thử không có trên web (hoàn tác một chạm sau khi sửa ô, xóa chuyến, đổi VAT, duyệt booking) không đưa vào.
