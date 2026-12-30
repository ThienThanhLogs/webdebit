# BAO-CAO-THANG-04

[← Sổ quyết định](../decisions.md)

> Bố cục đã thay từ 30/12/2026 bằng [`DOI-CHIEU-01`](doi-chieu-01.md). Giữ lại để tra.

## Quyết định

Báo cáo tháng chỉ còn hai việc: xem web có thiếu chuyến nào của booking không, và tháng này có khách nào, chuyến nào, giá bao nhiêu. Trang là **một tờ**: mỗi dòng một chuyến, gom theo khách, đọc từ trên xuống như Excel. Vẫn chỉ xem.

1. **Một bảng duy nhất.** Cột: STT · Khách · Ngày · Container · Số booking · Đơn giá · Phụ phí · Thành tiền. Khách xếp theo tên, chuyến xếp theo ngày. Bỏ bảng tổng Biển/Bộ, cột Loại, Số cont, Cần xem, các viên trạng thái và phần "Cách tính".
2. **STT đánh số khách**, để biết tháng đó có bao nhiêu khách. Thu gọn hết vẫn thấy STT. Lọc hay tìm thì khách giữ STT của mình. Chuyến không đánh số.
3. **Thu gọn, mở ra.** Bấm tên khách để thu hoặc mở các chuyến của khách đó; nút "Thu gọn hết" / "Mở hết" cho cả tờ. Khách đang thu chỉ còn STT và tên, không kèm số chuyến hay số tiền.
4. **Chuyến web chưa có** nằm ngay dưới khách của nó, nền đỏ nhạt, chữ "Web chưa có". Nút "Web thiếu N" lọc riêng các chuyến này và ghi vì sao máy chưa đưa vào sổ. Không thiếu chuyến nào thì chỗ đó ghi "Web đủ chuyến". Chuyến chưa tới ngày không tính là thiếu.
5. **Chưa giá** là "—", không tô màu: giá thường nhập cuối tháng nên giữa tháng trống là bình thường. Nút "Chưa giá N" lọc riêng.
6. **Dòng Cộng** của mỗi khách bằng đúng tổng các dòng phía trên. Phần phát sinh không nằm ở chuyến nào có một dòng riêng "VAT, phí lẻ, khoản khác"; chuyến không ghi ngày và chuyến ngày tháng khác tính vào tháng này có dòng và giá riêng, không gộp vào đó. Chuyến tính vào nợ tháng khác hiện chữ nhạt, ghi tháng nợ, không cộng.
7. **Sửa giá ở Sổ khách**, không sửa ở đây: khách đang mở có link "Mở sổ".

## Ngày / nguồn

23/12/2026, người dùng, chat. Bắt đầu từ lời "when i try to resolve a case, it takes me around the globe but still cant solve", rồi chốt lại việc của trang: "it need to have 2 function: crosscheck whether we are missing any trip on sheet; show what customer we have this month, which trip, price".

Claude dựng bản danh sách xổ xuống rồi bản hai cột; người dùng chê cả hai. Claude đưa hai mẫu bấm thử khác nhau về cách sắp xếp (dữ liệu giả): A từng khách một, B một tờ. Người dùng: "mẫu B nhưng cần có STT và narrow expand được". Claude hiểu nhầm STT là số chuyến trong từng khách; người dùng sửa: "stt của khách í, để biết tháng đó bao nhiêu khách chứ", rồi chọn "Number the customers" trong ba cách được đưa ra.

## Hiệu lực và giới hạn

ĐÃ CHỐT (người dùng): hai việc của trang, một tờ, STT đánh số khách, thu gọn và mở ra. Mẫu B đã xem có sẵn: ba nút lọc, ô tìm, dòng đỏ, dòng Cộng.

Đề xuất của Claude, người dùng xem bản đã code ở máy và đồng ý cho lên web ("ok", 23/12/2026): mở trang thì mọi khách đang mở; lý do hiện khi lọc "Web thiếu" (nút "Xem" ở dòng "Chưa vào sổ" của Sổ khách dẫn tới đây để đọc lý do); dòng "VAT, phí lẻ, khoản khác".

- Thay bố cục của [`BAO-CAO-THANG-01`](bao-cao-thang-01.md), chỗ hiện danh sách của [`BAO-CAO-THANG-02`](bao-cao-thang-02.md) và mục 1, 2, 5 của [`BAO-CAO-THANG-03`](bao-cao-thang-03.md). Còn nguyên: tháng theo ngày chuyến, cách ghép booking với web, mã lý do, số Phát sinh, phép cộng bằng đúng Phát sinh.
- Chuyến web không có trong booking, lệch ngày, chờ lượt so: vẫn nằm trong tờ như mọi chuyến web, không còn nhãn riêng ở trang này.
- Chuyến web không ghi ngày mà đã khớp booking là chuyến web có, không phải thiếu (trước đó bị báo nhầm, nhiều nhất ở tháng 7/2026). Dòng đó ghi ngày của booking và giá của chuyến trong sổ.
- Không đổi luật tiền, dữ liệu hay điều kiện máy ghi. Không có migration.

Spec: [`specs/v7-bao-cao-thang.md`](../../specs/v7-bao-cao-thang.md). Initiative: [BCT-001](../../product/initiatives/bct-001.md).
