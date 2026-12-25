# Tra luật giao diện theo khối

Tìm khối đang sửa, đọc một dòng, rồi mở đúng quyết định được dẫn. Không cần đọc cả [sổ quyết định](decisions.md). Cách làm giao diện nói chung ở [Hướng dẫn UX/UI](ux-guidelines.md).

- Nguồn đúng là file quyết định. Dòng ở đây lệch file thì tin file, rồi sửa dòng này.
- Số trong ngoặc là số mục trong quyết định. "Đề xuất" là cách làm AI chọn, chưa phải luật. "Chờ chọn" là người dùng chưa quyết.
- Bảng Sổ khách đã đối chiếu với code ở `main` ngày 25/12/2026, sau khi bản một tờ lên web ([SO-KHACH-MOT-TO-01](decisions/so-khach-mot-to-01.md)). Sửa **web** thì theo cột "Web đang chạy".
- Cột "Chưa có trên web" là ý người dùng đã chốt cho bản thử mà web chưa làm, hoặc chỗ web còn lệch quyết định. Có ở cột này không có nghĩa là đã được giao làm.
- Khối không có ở đây: `grep -n "<từ khóa>" docs/decisions.md`.

## Sổ khách

| Khối | Web đang chạy | Chưa có trên web |
|---|---|---|
| Đầu sổ, số nợ | Một hàng: tên khách, mặt hàng, "Còn nợ hiện tại" 22px là số lớn nhất màn; còn chuyến chưa tính vào nợ thì có "tạm tính" cạnh nhãn; khách trả dư thì nhãn thành "Khách dư", số không mang dấu trừ ([SO-KHACH-MOT-TO-01](decisions/so-khach-mot-to-01.md) 2, [SO-GON-08](decisions/so-gon-08.md) 23, 29). Tiền dư trừ vào chuyến sau, không hoàn ([V7-CSM](decisions/v7-csm.md) 1) | |
| Dải tháng | Một tháng trên màn, dải tháng là chỗ chọn tháng duy nhất ([SO-GON-05](decisions/so-gon-05.md) 1). Nhóm theo năm, tháng trống mờ và không bấm ([THANH-THANG-01](decisions/thanh-thang-01.md)). Hình viên, chấm việc, phần hiện thêm ở cuối dải khi cuộn: [SO-KHACH-MOT-TO-01](decisions/so-khach-mot-to-01.md) 3 | |
| Tổng kết tháng | Cột trái của tờ: Nợ đầu tháng + Phát sinh − Đã thu = Nợ cuối tháng, không đảo thứ tự ([SK-PHASE-03](decisions/sk-phase-03.md) 6), số lấy nguyên từ máy chủ ([SO-GON-05](decisions/so-gon-05.md) 3). Nợ cuối tháng đứng chung hàng với thanh bảng chuyến và dính khi cuộn ([SO-KHACH-MOT-TO-01](decisions/so-khach-mot-to-01.md) 1) | |
| Danh sách phiếu thu | Cột phải của tờ, mỗi phiếu một dòng, luôn một cột; ba phiếu mới nhất rồi "Xem cả n phiếu"; "+ Ghi phiếu thu" ngay dưới phiếu cuối; Hình thức chỉ hiện khi tháng có hình thức khác "Thu tiền" ([SO-KHACH-MOT-TO-01](decisions/so-khach-mot-to-01.md) 4). Phiếu nằm ở tháng của ngày thu ([DA-THU-01](decisions/da-thu-01.md)). Sửa ngày, hình thức, ghi chú ngay tại ô, rời ô là lưu; ngày sang tháng khác thì dải ngay dưới danh sách hỏi trước, kèm số tiền, tiêu điểm ở "Giữ ngày cũ" ([PHIEU-ROI-O-01](decisions/phieu-roi-o-01.md) 1, 3). Bấm vào số tiền thì không mở gì: sửa số tiền ở hộp Sửa phiếu thu | |
| Sửa phiếu thu | Nút ⋯ của phiếu, "Chỉnh sửa": một hộp giữa màn cho mọi ô, kể cả số tiền và ảnh; phiếu giữ mã, mọi ô đi trong một lệnh; đổi số tiền hay ngày thì phân bổ lại theo nợ cũ trước ([SUA-PHIEU-01](decisions/sua-phieu-01.md)). Không có bước xem lại: dưới ô ghi "Trước: …", ngày sang tháng khác ghi thêm "phiếu sang T…", còn nợ trước → sau ngay trên nút Lưu. Số nghi thiếu đơn vị, phiếu nghi trùng, nơi khác vừa sửa đúng ô đó thì phải tích mới lưu. Esc, Thôi, ✕ bỏ chữ vừa gõ, không giữ nháp. Khoản cấn trừ hai sổ không sửa được số tiền: ⋯ của nó còn Đổi ngày, Thêm ghi chú, Thêm ảnh chứng từ, Hủy cấn trừ… | |
| Giấy nhớ của khách | Bên phải phiếu thu, của cả khách nên tháng nào cũng thấy, không vào phép tính và không ra debit note ([GHI-CHU-KHACH-01](decisions/ghi-chu-khach-01.md)) | Ở điện thoại, có tờ là bảng chuyến bị đẩy xuống, lệch mục 3 |
| Ghi phiếu thu, bước xem lại | Hộp giữa màn, hai bước chung một khung, nợ trước → sau ngay trên nút ghi, bấm đúp ở bước đầu không ghi ([SO-KHACH-MOT-TO-01](decisions/so-khach-mot-to-01.md) 8). Ngày thu để trống, cạnh ô có nút "Hôm nay"; quên ngày thì không sang bước xem lại (cùng file, sửa đổi 25/12/2026). Phiếu cùng số tiền trong 31 ngày thì phải tích "Vẫn ghi" ([PHIEU-TRUNG-01](decisions/phieu-trung-01.md)). Không rõ ngày thì chọn tháng ([PHIEU-WEB-01](decisions/phieu-web-01.md) 1). Cấn trừ chỉ là tên hình thức; lấy tiền dư của sổ khác thì vào ⋯ ([CAN-TRU-NHAN-01](decisions/can-tru-nhan-01.md)). Mở bước xem lại thì tiêu điểm vào câu tóm tắt, không vào nút Ghi ([DESIGN.md](../cong-no-web-handoff/preview/mockups/DESIGN.md) mẫu 3). Trần một nghìn tỷ ([SOAT-TIEN-01](decisions/soat-tien-01.md) 1) | |
| Vừa ghi xong | Băng nổi, tự tắt sau khoảng 12 giây, còn việc cho người thì ở lại ([SO-KHACH-MOT-TO-01](decisions/so-khach-mot-to-01.md), Chi tiết đi kèm). "Hủy phiếu vừa ghi" mở hộp hủy, lý do điền sẵn, người dùng tự bấm; không có "Hoàn tác" một chạm ([SO-GON-04](decisions/so-gon-04.md) 3) | |
| Hủy phiếu, xóa dòng | Nút ⋯ cuối dòng; hộp giữa màn có nợ trước → sau; "Thôi" đứng trước ([NUT-XOA-DONG-02](decisions/nut-xoa-dong-02.md)). Hủy phiếu bắt buộc lý do ([V7-SO](decisions/v7-so.md)) | Cách chọn nhiều dòng còn mở, web giữ ô tích ở cột STT ([SK-PHASE-00B](decisions/sk-phase-00b.md) 5) |
| Bảng chuyến | Mỗi chuyến một dòng 35px, Thành tiền ghim phải ([SO-GON-07](decisions/so-gon-07.md) 2, 3; [SO-GON-08](decisions/so-gon-08.md) 19). Đầu cột nền xanh đậm chữ trắng, thân bảng nền trắng, không tô màu nhóm cột; ngày ghi dd/mm; dòng tổng dính đáy màn, không có chữ "Cộng" ([SO-KHACH-MOT-TO-01](decisions/so-khach-mot-to-01.md) 7). Xếp theo dòng của file booking nên container cùng tàu đứng liền nhau, ngày có thể nhảy, không có vạch ngăn; sổ xe và tháng mà booking có chưa tới nửa số chuyến thì theo ngày ([THU-TU-TAU-01](decisions/thu-tu-tau-01.md) 1, 2, 4). STT đếm từ 1 ([XEP-NGAY-01](decisions/xep-ngay-01.md) 2). Cuộn ngang không lộ nửa con số ([SO-GON-08](decisions/so-gon-08.md) 31). Số dòng phải thấy: bảng bên dưới | |
| Cột phụ phí | Bộ cột chung cộng cột riêng của sổ ([COT-PHU-PHI-02](decisions/cot-phu-phi-02.md), [03](decisions/cot-phu-phi-03.md)). Tháng cũ ẩn cột trống; tháng hiện tại hiện đủ, bảng không vừa khung thì cột trống cũng tự ẩn ([SO-GON-07](decisions/so-gon-07.md), cập nhật 23/12). Thêm cột bằng dấu + cạnh chữ Khác trên hàng tên cột; cột vừa thêm luôn hiện dù còn trống ([COT-PHI-CANH-KHAC-01](decisions/cot-phi-canh-khac-01.md) 1, 4). Ẩn cột ở mọi sổ thì hỏi trước ([MENU-COT-01](decisions/menu-cot-01.md) 4). Số tiền khác 0, chỉ loại Giảm trừ nhận số âm; gõ sai thì báo tại ô ([PHU-PHI-01](decisions/phu-phi-01.md) 4). Cước tàu là khoản trừ ([COT-CUOC-TAU-01](decisions/cot-cuoc-tau-01.md)), Cước tàu trả hộ là khoản cộng ([CUOC-TAU-TRA-HO-01](decisions/cuoc-tau-tra-ho-01.md)), Consignee chỉ ở một sổ ([CONSIGNEE-01](decisions/consignee-01.md)) | |
| Chi tiết phụ phí | Hộp nhỏ cạnh ô Khác, không che dòng đang sửa; thêm loại mới ngay trong hộp ([KHUNG-PHU-PHI-01](decisions/khung-phu-phi-01.md)). Sửa số ở ô cột thì ghi chú của khoản còn nguyên ([GIU-GHI-CHU-PHI-01](decisions/giu-ghi-chu-phi-01.md)). Xóa nhiều khoản là một lệnh, tất cả hoặc không ([XOA-PHI-MOT-LENH-01](decisions/xoa-phi-mot-lenh-01.md)) | |
| Gõ tại ô | Enter, Tab, rời ô là lưu; Esc trả lại ([SO-GON-08](decisions/so-gon-08.md) 4). Ô cột phụ phí cũng vậy, riêng xóa trắng rồi rời ô thì hỏi trước ([PHI-ROI-O-01](decisions/phi-roi-o-01.md)). Sang cửa sổ hay tab khác không phải rời ô: chữ gõ dở ở lại, đóng tab thì trình duyệt hỏi ([PHIEU-ROI-O-01](decisions/phieu-roi-o-01.md) 2). Lỗi là khung nhỏ ngay dưới ô, riêng ô phụ phí thì đứng bên trái ô ([SO-KHACH-MOT-TO-01](decisions/so-khach-mot-to-01.md), Chi tiết đi kèm). Số tiền chỉ nhận chữ số, hoặc nhóm ba bằng một loại dấu; "12tr" hay dấu lẫn nhau thì báo lỗi, không đoán; giá ngoài 1 triệu tới 1 tỷ, kể cả 0, thì hỏi ngắn trong hộp nhỏ cạnh ô ("Sửa lại", "Vẫn ghi"), và chỉ bấm chuột hoặc phím → rồi Enter mới là đồng ý, gõ theo đà thì về "Sửa lại" ([GIA-DON-VI-01](decisions/gia-don-vi-01.md) 2). Ngày thuộc tháng khác thì hỏi trước khi chuyển chuyến. Giá booking chỉ là gợi ý ([GIA-BOOKING-01](decisions/gia-booking-01.md)) | Cột không đổi bề rộng khi đang nhập ([SK-PHASE-03](decisions/sk-phase-03.md) 8): web tính theo số dài nhất của tháng nên cột còn nới. Phụ phí quá nhỏ chưa bị hỏi lại ([PHI-ROI-O-01](decisions/phi-roi-o-01.md), giới hạn). Câu hỏi khi ngày chuyến sang tháng khác chưa chặn gõ theo đà: tiêu điểm ở nút Chuyển, Enter hai lần là chuyển ([PHIEU-ROI-O-01](decisions/phieu-roi-o-01.md), giới hạn). Ghi một lần cả giá và phụ phí booking sau bảng xem trước ([SK-PHASE-00](decisions/sk-phase-00.md) 1) |
| Ghi chú của ô | Chuột phải vào ô để thêm; ô có ghi chú mang góc xanh; không vào phép tính, không ra debit note ([GHI-CHU-CHUYEN-01](decisions/ghi-chu-chuyen-01.md)) | |
| Thanh bảng chuyến | Có gì và thứ tự: [SO-KHACH-MOT-TO-01](decisions/so-khach-mot-to-01.md) 5; không còn nút Đối soát, Chi tiết, Thêm cột phí. Nút phụ chỉ dùng hình, tên ở chú thích, cùng cỡ, đứng yên khi đổi trạng thái ([THANH-CHUYEN-01](decisions/thanh-chuyen-01.md) 1, 6) | Cỡ nút lệch: quyết định ghi 36px ở máy tính, web vẽ rộng 40px từ 23/12/2026 mà chưa có quyết định nào ghi đổi. Chờ chọn |
| Việc cần xử lý | Nút "Cần xử lý (n)" lọc bảng còn chuyến phải làm, thay mọi dải nhắc trên bảng ([SO-KHACH-MOT-TO-01](decisions/so-khach-mot-to-01.md) 6). Từng loại việc: duyệt chuyến Sheet ngay ở hàng ([DUYET-TAI-HANG-01](decisions/duyet-tai-hang-01.md)), phụ phí cần xem là dấu góc ở ô Khác ([PS-O-KHAC-01](decisions/ps-o-khac-01.md)), booking chưa vào sổ ở cuối bảng ([DONG-MO-BOOKING-01](decisions/dong-mo-booking-01.md)), "Tính 2 lần?" ([TINH-2-LAN-01](decisions/tinh-2-lan-01.md)), booking đã hủy hoặc đã xóa ([BOOKING-GACH-01](decisions/booking-gach-01.md), [MAY-XOA-CHUYEN-01](decisions/may-xoa-chuyen-01.md)). Ngày và số booking khác Sheet thì máy tự lấy, trừ vài ca còn hỏi ([THEO-BOOKING-01](decisions/theo-booking-01.md)) | |
| Công thức của ô | Bấm ô do máy tính ra thì thấy phép cộng ở giữa thanh bảng, chỉ hiện khi khớp số máy chủ ([CONG-THUC-O-01](decisions/cong-thuc-o-01.md)) | |
| Điều chỉnh cả tháng | Thêm bằng nút "Điều chỉnh…" ở dòng tổng ([SO-KHACH-MOT-TO-01](decisions/so-khach-mot-to-01.md) 7). Sửa, xóa ở nút ⋯ của dòng ([SUA-DC-THANG-01](decisions/sua-dc-thang-01.md), [XOA-DC-THANG-01](decisions/xoa-dc-thang-01.md)) | Xem số trước và sau khi thêm hay sửa ([SK-PHASE-00B](decisions/sk-phase-00b.md) 3): web gõ xong Enter là ghi |
| Bảng giá | Mỗi sổ một bảng ([BANG-GIA-01](decisions/bang-gia-01.md)). Mở ra để đọc, không có ô gõ: mỗi đợt một khối, mới nhất trước, giá khách và giá TT cạnh nhau, chỉ đợt đang dùng có màu; "Đổi giá" hoặc bấm vào một số mới tới màn gõ, xem lại rồi mới lưu ([BANG-GIA-07](decisions/bang-gia-07.md) 1, 3). Lưu bảng thì chuyến đang theo bảng đổi theo, giá gõ tay vẫn thắng ([BANG-GIA-02](decisions/bang-gia-02.md), [06](decisions/bang-gia-06.md)). Nơi đến không bắt buộc ([04](decisions/bang-gia-04.md)) | |
| VAT | Đặt theo từng tháng và từng khoản, 8% hoặc 10% ([VAT-SO-03](decisions/vat-so-03.md)). Hộp mở ở tháng đang xem và không có số tiền, người dùng bỏ ngày 23/12/2026 ([spec](../specs/v7-so-vat.md#tự-chọn-khoản-chịu-vat-vat-so-03)). Máy chủ tính, trình duyệt không tự tính ([VAT-SO-02](decisions/vat-so-02.md) 2). Bỏ VAT của riêng một chuyến: chuột phải ở ô VAT hoặc nút ⋯ của dòng, bấm là ghi, không hỏi lại; ô ghi "Không VAT"; dấu đi theo chuyến tới khi bấm "Tính lại VAT chuyến này" ([VAT-MOT-CHUYEN-01](decisions/vat-mot-chuyen-01.md)) | |
| Debit note | Màn rộng: hộp giữa màn; ba khối Đứng tên, Nhận tiền vào, Gửi cho hiện trọn chữ sẽ in và cũng là chỗ chọn, dưới là bảng gọn, "Xem bản in" mới hiện đúng tờ sẽ xuất ([DEBIT-THONG-TIN-IN-01](decisions/debit-thong-tin-in-01.md); điểm nào của [DEBIT-TREN-TO-01](decisions/debit-tren-to-01.md) còn hiệu lực thì đầu file đó ghi). Container cùng thứ tự với Sổ khách, cả bản in và Excel ([THU-TU-TAU-01](decisions/thu-tu-tau-01.md) 3). Điện thoại: [DIEN-THOAI-DEBIT-01](decisions/dien-thoai-debit-01.md). Còn chuyến chưa giá vẫn xuất được ([DEBIT-NOTE-03](decisions/debit-note-03.md)). Trường trống và file Excel: [DEBIT-NOTE-09](decisions/debit-note-09.md). VAT trên giấy: [VAT-DEBIT-01](decisions/vat-debit-01.md). Ô "Gộp nhiều tháng" cạnh ô Tháng: một file một trang gồm từng tháng, từng lần trả, còn nợ, rồi mọi container; số lệch sổ thì không cho tải; không có Kho, VAT tự chọn, Kèm số dư; mở hộp luôn là một tháng ([DEBIT-NHIEU-THANG-01](decisions/debit-nhieu-thang-01.md)) | Lời nhắn gửi khách nói "Tổng tạm tính", "Đã tính 8/10 container" khi còn chuyến chưa giá ([SK-PHASE-00](decisions/sk-phase-00.md) 2): web chỉ báo cho người lập, lời nhắn vẫn ghi "tổng", cả bản một tháng lẫn nhiều tháng |
| Khóa tháng | Người sửa được mọi tháng, không có ổ khóa; khóa chỉ chặn máy ([BO-KHOA-THANG-01](decisions/bo-khoa-thang-01.md)) | |
| Điện thoại | Bảng ba cột Số container (kèm tuyến), Ngày, Thành tiền; tình trạng nằm dưới số container; bấm dòng xem chi tiết; không sửa chuyến ([DIEN-THOAI-CHUYEN-01](decisions/dien-thoai-chuyen-01.md), [SO-KHACH-MOT-TO-01](decisions/so-khach-mot-to-01.md), Chi tiết đi kèm) | |

**Người dùng đã bỏ ngày 22 và 23/12/2026, đừng đưa lại:**

- Khối phiếu thu: bảng chia phiếu theo tháng, cột "Trừ nợ vào tháng", chữ trạng thái "đã thu" ở từng phiếu, ô gộp "Trước … Xem N phiếu", xếp phiếu thành nhiều cột, nút Ghi phiếu thu đặc màu navy ở đầu khối.
- Hộp ghi phiếu: Dán nhiều phiếu, Chia cho nhiều sổ ([PHIEU-WEB-01](decisions/phieu-web-01.md) 2, 3).
- Bảng chuyến: các dải thông báo trên bảng, chữ "Cộng", nút Đối soát / Chi tiết, câu "STT nhảy số theo sổ gốc".
- Chỗ khác: dòng "riêng kỳ này đến nay", số tiền trong hộp VAT.

**Bản thử có, web cố ý không lấy** ([SO-KHACH-MOT-TO-01](decisions/so-khach-mot-to-01.md)): số nợ 24px, đầu cột nền trung tính, Ngày thu điền sẵn hôm nay (web bỏ ngày 25/12/2026), hoàn tác một chạm sau khi sửa ô, xóa chuyến, đổi VAT hay duyệt booking.

### Số dòng chuyến phải thấy trọn

Mục tiêu người dùng đưa ra, đo ở sổ 80 chuyến: ngày 19/12/2026 cho lúc khối tháng đã gọn ([SK-PHASE-03](decisions/sk-phase-03.md) 9), ngày 22/12/2026 cho cả lúc mở và sau khi cuộn. Không đạt bằng cách thu chữ, thu vùng bấm hay che thông tin.

| Cỡ | Mục tiêu, cả hai lúc | Web, vừa mở, tháng tới hai phiếu thu | Web, vừa mở, tháng từ ba phiếu | Web, đã cuộn | Bản thử: vừa mở, đã cuộn |
|---|---|---|---|---|---|
| 1265×560 | 8 | 8 | **7, thiếu 1** | 10 | 8; 10 |
| 1280×800 | 13 | 14 | 13 | 17 | 14; 16 |
| 1440×900 | 16 | 17 | 16 | 20 | 17; 19 |
| 1920×1080 | 22 | 22 | **21, thiếu 1** | 25 | 22; 24 |
| 390×844 | 7 | 7 | 7 | 14 | 8; 13 |

Số của web đo ngày 23/12/2026, đo lại 24 và 25/12/2026 vẫn vậy, trên trang thật ở `main` với 84 chuyến giả, không tính băng báo dữ liệu giả. Ở 390×844, tháng có ghi chú của ô thì còn 6 dòng (thanh bảng thành hai hàng), thêm hai giấy nhớ của khách thì còn 3.

Dưới mục tiêu là BLOCKER. Chỉ người dùng nhận được mức thấp hơn, kèm ngày chốt; không lấy số của bản đang làm để đặt mức, vì như vậy bản nào cũng tự đạt.

- **Ngày 22/12/2026 người dùng chốt** ([SK-PHASE-04](decisions/sk-phase-04.md)): giữ nguyên mục tiêu 8 dòng ở 1265×560 và 22 dòng ở 1920×1080, không hạ ngưỡng, không sửa test để đạt xanh.
- **Cách đang dùng:** khối tháng và bảng chuyến là một tờ, Nợ cuối tháng đi chung hàng với thanh bảng. Người dùng duyệt bản thử ngày 23/12/2026 và bản này đã lên web.
- **Chỗ web thiếu một dòng** là giá của phiếu thu một cột: người dùng chọn một cột khi đã được báo bảng thấp hơn đúng một dòng ([SO-KHACH-MOT-TO-01](decisions/so-khach-mot-to-01.md), sửa đổi mục 4). Lúc đó chưa ai nói tới mục tiêu ở trên, nên mục tiêu giữ nguyên và `SAN_DA_CHOT` vẫn để trống. **Chờ chọn:** nhận 7 và 21 dòng cho các tháng này, hay tìm lại một dòng.
- Lệnh kiểm `so-dong-mo` đo bản thử, chưa đo web.
- **Hai cách đã dựng, không dùng:** phép tính nợ nằm ngang (cùng số dòng nhưng bỏ cách đặt trái phải đã chốt); đưa thanh bảng lên cùng hàng với dải tháng từ 1200px trở lên (thấy 8 và 22 dòng lúc vừa mở, đổi lại các nút của bảng đứng xa bảng và công thức mất tên khoản).

## Dùng ở mọi màn

| Việc | Luật |
|---|---|
| Ô tiền | `—` là chưa có số, `0` là bằng không; số âm dùng "−", không đổi màu; "+" chỉ cho khoản cộng thêm và khoản lệch ([CHUAN-GIAO-DIEN-01](decisions/chuan-giao-dien-01.md) 1). Sổ khách có ngoại lệ về chữ "đ" và khách dư (cập nhật 23/12 trong file đó) |
| Hộp thoại | Hộp nhập: Đóng và Esc giữ nháp, mở lại có "Nháp chưa ghi" và "Xóa nháp". Hộp hỏi: "Thôi" đứng trước và nhận tiêu điểm. Chữ "Hủy" chỉ dùng cho hủy phiếu, hủy dòng ([CHUAN-GIAO-DIEN-01](decisions/chuan-giao-dien-01.md) 5). Riêng hộp Sửa phiếu thu không giữ nháp ([SUA-PHIEU-01](decisions/sua-phieu-01.md)) |
| Hoàn tác một chạm | Không cho phiếu thu ([SO-GON-04](decisions/so-gon-04.md) 3) và điều chỉnh tháng ([SUA-DC-THANG-01](decisions/sua-dc-thang-01.md), [XOA-DC-THANG-01](decisions/xoa-dc-thang-01.md)). Ở Sổ khách chỉ có khi đổi cột phụ phí, dời chuyến sang tháng khác và gỡ giấy nhớ của khách; mở thêm chỗ khác là đề xuất |
| Bảng màn hẹp, điểm gãy | Hai mẫu bảng; 760, 1100, 1600 ([CHUAN-GIAO-DIEN-01](decisions/chuan-giao-dien-01.md) 2, 3) |
| Viên lọc, nhãn, độ đậm chữ | [CHUAN-GIAO-DIEN-01](decisions/chuan-giao-dien-01.md) 4, 6; riêng Sổ khách chỉ dùng hai mức đậm 400 và 600 |
| Menu | Mỗi mục một việc ngắn, nhóm theo phạm vi, hậu quả về tiền ở bước hỏi ([MENU-COT-01](decisions/menu-cot-01.md)) |
| Chọn cách hỏi trước khi ghi | Các mẫu tương tác của [DESIGN.md](../cong-no-web-handoff/preview/mockups/DESIGN.md) |
| Màu, bo góc | Tông chung, một vai một hình ([SO-GON-08](decisions/so-gon-08.md) 18, 22) |
| Ngày ghi sổ | Không sau hôm nay, tính theo giờ Việt Nam ([FUTURE-01](decisions/future-01.md)) |
| Ai thấy, ai sửa | [QUYEN-01](decisions/quyen-01.md), [QUYEN-02](decisions/quyen-02.md) |

## Màn khác

Có gì trên màn, vào bằng đường nào, chỗ hay lừa: [bản đồ từng màn](../.claude/skills/kiem-chung-web/man/README.md). Quyết định bắt đầu từ:

- Tổng quan: bố cục [DASH-10](decisions/dash-10.md) và [AUDIT-UX-1217](decisions/audit-ux-1217.md) 7, cách tính hạn trả [DASH-03](decisions/dash-03.md).
- Việc cần làm: [HANG-CHO-01](decisions/hang-cho-01.md) (phần còn hiệu lực ghi trong file).
- Trang khách: [BO-THE-KHACH-01](decisions/bo-the-khach-01.md). Bảng thu: [BANG-THU-01](decisions/bang-thu-01.md). Báo cáo tháng: [BAO-CAO-THANG-04](decisions/bao-cao-thang-04.md).
- WeChat (mục trên menu, trang nối bot): [WECHAT-BOT-01](decisions/wechat-bot-01.md) 9, 10. Hỏi đáp (không còn trên menu, mở bằng địa chỉ): [HOI-WEB-01](decisions/hoi-web-01.md), [HOI-MAN-01](decisions/hoi-man-01.md). Theo dõi việc: [THEO-DOI-01](decisions/theo-doi-01.md), [THEO-DOI-02](decisions/theo-doi-02.md).
- Đội xe: [CHI-PHI-XE-01](decisions/chi-phi-xe-01.md), [DOI-XE-CAU-TRUC-01](decisions/doi-xe-cau-truc-01.md). Thu chi: [SO-TIEN-01](decisions/so-tien-01.md).
- Thông tin cty: [THONG-TIN-CTY-01](decisions/thong-tin-cty-01.md). Lịch sử: [LICH-SU-GHI-SO-01](decisions/lich-su-ghi-so-01.md).
