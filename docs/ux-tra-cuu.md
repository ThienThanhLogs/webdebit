# Tra luật giao diện theo khối

Tìm khối đang sửa, đọc một dòng, rồi mở đúng quyết định được dẫn. Không cần đọc cả [sổ quyết định](decisions.md). Cách làm giao diện nói chung ở [Hướng dẫn UX/UI](ux-guidelines.md).

- Nguồn đúng là file quyết định. Dòng ở đây lệch file thì tin file, rồi sửa dòng này.
- Số trong ngoặc là số mục trong quyết định. "Đề xuất" là cách làm AI chọn, chưa phải luật. "Chờ chọn" là người dùng chưa quyết.
- Sửa **web** thì theo cột "Web đang chạy". Cột "Bản mới" là hướng đã chốt cho bản thử, chưa code; tới lúc triển khai mới thay cột kia.
- Khối không có ở đây: `grep -n "<từ khóa>" docs/decisions.md`.

## Sổ khách

| Khối | Web đang chạy | Bản mới (chưa code) |
|---|---|---|
| Đầu sổ, số nợ | "Còn nợ hiện tại" cạnh tên khách, số nổi nhất màn ([SO-GON-08](decisions/so-gon-08.md) 26, 29). Mặt hàng ở dòng nhỏ dưới tên (23). Khách dư hiện số âm và trừ vào chuyến sau, không hoàn tiền ([V7-CSM](decisions/v7-csm.md) 1) | Số nợ 24px ở mọi cỡ màn ([SK-PHASE-03](decisions/sk-phase-03.md) 4). Còn chuyến thiếu giá thì có chữ "tạm tính" cạnh số ([SK-PHASE-02](decisions/sk-phase-02.md)) |
| Dải tháng | Một tháng trên màn, dải tháng là chỗ chọn tháng duy nhất ([SO-GON-05](decisions/so-gon-05.md)). Nhóm theo năm, tháng trống mờ và không bấm ([THANH-THANG-01](decisions/thanh-thang-01.md)) | Tháng đang xem có nền nhẹ ([SK-PHASE-04](decisions/sk-phase-04.md) 8). Không đủ chỗ thì dải trượt ngang, tháng đang xem luôn thấy đủ (ĐỀ XUẤT, 23/12) |
| Tổng kết tháng | Nợ đầu tháng + Phát sinh − Đã thu = Còn nợ cuối tháng, số lấy nguyên từ máy chủ ([SO-GON-05](decisions/so-gon-05.md) 3). Mỗi số tiền của tháng hiện một lần ([SO-GON-03](decisions/so-gon-03.md)) | Không đảo thứ tự phép cộng ([SK-PHASE-03](decisions/sk-phase-03.md) 6). Bốn dòng, dừng ở Nợ cuối tháng ([SK-PHASE-04](decisions/sk-phase-04.md), 22/12) |
| Danh sách phiếu thu | Khối riêng ở đầu tháng, luôn hiện ([SO-GON-06](decisions/so-gon-06.md) 1, [SO-GON-08](decisions/so-gon-08.md) 6). Ghi chú một dòng, dài thì "…" (25). Tháng trống nói ngay ở tiêu đề (28) | Cột Hình thức chỉ hiện khi có hai hình thức ([SK-PHASE-00B](decisions/sk-phase-00b.md) 6). Ghi phiếu thu nằm dưới danh sách, danh sách dài thêm thì nút xuống theo. Thứ tự ngày, hình thức, số tiền, ghi chú như web; xếp một tới ba cột, đọc hết cột trái rồi sang cột phải; nhiều phiếu thì hiện các phiếu mới nhất và nút "Xem cả N phiếu" cạnh Ghi phiếu thu. Đừng đưa lại ô gộp "Trước … Xem N phiếu", người dùng chê khó hiểu (ĐỀ XUẤT, [SK-PHASE-04](decisions/sk-phase-04.md), 23/12) |
| Ghi phiếu thu, bước xem lại | Nợ trước → sau, thêm câu "khách dư" khi có ([SO-GON-04](decisions/so-gon-04.md) 5). Phiếu cùng số tiền trong 31 ngày: nói mã, ngày, hình thức, tham chiếu của phiếu đã có, phải bấm "Vẫn ghi" ([PHIEU-TRUNG-01](decisions/phieu-trung-01.md)). Mở bước này thì tiêu điểm vào câu tóm tắt, không vào nút Ghi ([DESIGN.md](../cong-no-web-handoff/preview/mockups/DESIGN.md) mẫu 3). Trần một nghìn tỷ ([SOAT-TIEN-01](decisions/soat-tien-01.md) 1). Không rõ ngày, chia nhiều sổ, dán nhiều phiếu ([PHIEU-WEB-01](decisions/phieu-web-01.md)) | Như web. Không có bảng phân bổ nợ theo tháng ([SK-PHASE-04](decisions/sk-phase-04.md), 22/12; thay [SK-PHASE-00](decisions/sk-phase-00.md) 5) |
| Vừa ghi xong | Băng kết quả thấy trọn ở mọi cỡ màn, có "Hủy phiếu vừa ghi": mở hộp hủy, lý do điền sẵn, người dùng tự bấm. Không có "Hoàn tác" một chạm ([SO-GON-04](decisions/so-gon-04.md) 3) | Như web |
| Hủy phiếu, xóa dòng | Nút ⋯ cuối dòng; hộp giữa màn có nợ trước → sau; "Thôi" đứng trước ([NUT-XOA-DONG-02](decisions/nut-xoa-dong-02.md)). Hủy phiếu bắt buộc lý do ([V7-SO](decisions/v7-so.md)) | Như web. Cách chọn nhiều dòng còn mở ([SK-PHASE-00B](decisions/sk-phase-00b.md) 5) |
| Bảng chuyến | Mỗi chuyến một dòng, Thành tiền ghim phải ([SO-GON-07](decisions/so-gon-07.md) 2, 3). Dòng 35px, giữ STT, tháng một chuyến vẫn có dòng cộng, cuộn ngang không lộ nửa con số ([SO-GON-08](decisions/so-gon-08.md) 19, 15, 8, 31) | Đầu bảng nền trung tính, không tô hết thân cột ([SK-PHASE-04](decisions/sk-phase-04.md) 5, 8). Chọn dòng không làm bảng dịch, dòng Cộng đứng lại (9). Số dòng phải thấy: bảng bên dưới |
| Cột phụ phí | Bộ cột chung cộng cột riêng của sổ ([COT-PHU-PHI-02](decisions/cot-phu-phi-02.md), [03](decisions/cot-phu-phi-03.md)). Tháng hiện tại hiện đủ, tháng cũ ẩn cột trống ([SO-GON-07](decisions/so-gon-07.md) sửa đổi). Ẩn cột ở mọi sổ thì hỏi trước ([MENU-COT-01](decisions/menu-cot-01.md) 4). Số tiền khác 0, chỉ loại Giảm trừ nhận số âm; gõ sai thì báo tại ô ([PHU-PHI-01](decisions/phu-phi-01.md) 4). Cước tàu là khoản trừ ([COT-CUOC-TAU-01](decisions/cot-cuoc-tau-01.md)), Cước tàu trả hộ không chịu VAT ([CUOC-TAU-TRA-HO-01](decisions/cuoc-tau-tra-ho-01.md)), Consignee chỉ ở một sổ ([CONSIGNEE-01](decisions/consignee-01.md)) | Thiếu chỗ thì ẩn cột trống trước, không đổi bố cục khi đang gõ ([SK-PHASE-00](decisions/sk-phase-00.md) 4) |
| Gõ tại ô | Enter, Tab, rời ô là lưu; Esc trả lại ([SO-GON-08](decisions/so-gon-08.md) 4). Số tiền chỉ nhận chữ số, hoặc nhóm ba bằng một loại dấu; "12tr" hay dấu lẫn nhau thì báo lỗi, không đoán; giá ngoài 1 triệu tới 1 tỷ, kể cả 0, thì hỏi lại ([GIA-DON-VI-01](decisions/gia-don-vi-01.md)). Ngày thuộc tháng khác thì hỏi trước khi chuyển chuyến. Giá booking chỉ là gợi ý ([GIA-BOOKING-01](decisions/gia-booking-01.md)) | Cột không đổi bề rộng khi đang nhập ([SK-PHASE-03](decisions/sk-phase-03.md) 8). Ô phụ phí cũng báo lỗi khi gõ "12 34 567"; web còn nhận, lệch GIA-DON-VI-01. Ghi một lần cả giá và phụ phí booking sau bảng xem trước ([SK-PHASE-00](decisions/sk-phase-00.md) 1) |
| Thanh bảng chuyến | Chỉ dùng hình, tên ở chú thích, nút 36px ([THANH-CHUYEN-01](decisions/thanh-chuyen-01.md)) | Bảng giá, VAT, Debit note là ba nút hình bấm thẳng, không chui vào menu; bỏ nút Đối soát / Chi tiết ([SK-PHASE-04](decisions/sk-phase-04.md), 22/12; thay [SK-PHASE-00B](decisions/sk-phase-00b.md) 1, 4) |
| Việc cần xử lý | Duyệt chuyến Sheet ngay ở hàng ([DUYET-TAI-HANG-01](decisions/duyet-tai-hang-01.md)). Phụ phí cần xem là dấu góc ở ô Khác ([PS-O-KHAC-01](decisions/ps-o-khac-01.md)). Chuyến booking chưa vào sổ là dòng mờ cuối bảng ([DONG-MO-BOOKING-01](decisions/dong-mo-booking-01.md)) | Việc đụng tiền trước, không cộng hai loại việc thành một số ([SK-PHASE-00B](decisions/sk-phase-00b.md) 2) |
| Công thức của ô | Bấm ô do máy tính ra thì thấy phép cộng, chỉ hiện khi khớp số máy chủ ([CONG-THUC-O-01](decisions/cong-thuc-o-01.md)) | Như web |
| Điều chỉnh cả tháng | Sửa, xóa ở nút ⋯ của dòng ([SUA-DC-THANG-01](decisions/sua-dc-thang-01.md), [XOA-DC-THANG-01](decisions/xoa-dc-thang-01.md)) | Vào menu của dòng Cộng, có xem trước ([SK-PHASE-00B](decisions/sk-phase-00b.md) 3) |
| Bảng giá | Mỗi sổ một bảng ([BANG-GIA-01](decisions/bang-gia-01.md)). Lưu bảng thì chuyến đang theo bảng đổi theo, giá gõ tay vẫn thắng ([BANG-GIA-02](decisions/bang-gia-02.md), [06](decisions/bang-gia-06.md)). Nơi đến không bắt buộc ([04](decisions/bang-gia-04.md)) | Như web |
| VAT | Theo từng sổ, 8%. Máy chủ tính, trình duyệt không tự tính; hộp VAT nói trước → sau của từng tháng bị đổi ([VAT-SO-01](decisions/vat-so-01.md), [02](decisions/vat-so-02.md) 3) | Hộp mở đúng tháng đang xem ([SK-PHASE-00](decisions/sk-phase-00.md)) |
| Debit note | Còn chuyến chưa giá vẫn xuất được ([DEBIT-NOTE-03](decisions/debit-note-03.md)). VAT trên giấy: [VAT-DEBIT-01](decisions/vat-debit-01.md) | Nói "Tổng tạm tính", "Đã tính 8/10 container" ([SK-PHASE-00](decisions/sk-phase-00.md) 2) |
| Khóa tháng | Người sửa được mọi tháng, không có ổ khóa; khóa chỉ chặn máy ([BO-KHOA-THANG-01](decisions/bo-khoa-thang-01.md)) | Như web |
| Điện thoại | Bảng ba cột Ngày, Container, Thành tiền; bấm dòng xem chi tiết; không sửa chuyến ([DIEN-THOAI-CHUYEN-01](decisions/dien-thoai-chuyen-01.md)) | Như web |

**Người dùng đã bỏ ở bản mới ngày 22/12/2026, đừng đưa lại:** bảng chia phiếu theo tháng và "trừ nợ vào tháng"; chữ trạng thái "đã thu" ở từng phiếu; dòng "riêng kỳ này đến nay"; các dải thông báo trên bảng; chữ "Cộng"; nút Đối soát / Chi tiết; nút Ghi phiếu thu đặc màu navy ở đầu khối phiếu.

### Số dòng chuyến phải thấy trọn

Mục tiêu người dùng đưa ra, đo ở sổ 80 chuyến: ngày 19/12/2026 cho lúc khối tháng đã gọn ([SK-PHASE-03](decisions/sk-phase-03.md) 9), ngày 22/12/2026 cho cả lúc mở và sau khi cuộn. Không đạt bằng cách thu chữ, thu vùng bấm hay che thông tin.

| Cỡ | Mục tiêu, cả hai lúc | Bản thử 22/12: vừa mở, đã cuộn | Bản thử 23/12: vừa mở, đã cuộn |
|---|---|---|---|
| 1265×560 | 8 | **7, thiếu 1**; 10 | 8; 10 |
| 1280×800 | 13 | 13; 16 | 14; 16 |
| 1440×900 | 16 | 16; 19 | 17; 19 |
| 1920×1080 | 22 | **21, thiếu 1**; 24 | 22; 24 |
| 390×844 | 7 | 7; 12 | 8; 13 |

Dưới mục tiêu là BLOCKER. Chỉ người dùng nhận được mức thấp hơn, kèm ngày chốt; không lấy số của bản đang làm để đặt mức, vì như vậy bản nào cũng tự đạt.

Người dùng chốt ngày 22/12/2026 ([SK-PHASE-04](decisions/sk-phase-04.md)): giữ nguyên mục tiêu 8 dòng ở 1265×560 và 22 dòng ở 1920×1080; không hạ ngưỡng, không sửa test để đạt xanh; chưa đổi bố cục để ép thêm một dòng; chấp nhận để BLOCKER tồn tại tạm thời trên PR nháp. Ngày 23/12/2026 người dùng giao tìm cách ở cấp bố cục; bản thử đã đủ dòng ở cả năm cỡ nên lệnh kiểm hết BLOCKER `so-dong-mo`, `SAN_DA_CHOT` vẫn để trống.

Cách đang dùng ở bản thử (ĐỀ XUẤT 23/12, chờ người dùng xem): khối tháng và bảng chuyến là một tờ, dòng Nợ cuối tháng đi chung hàng với thanh bảng, phiếu thu xếp nhiều cột; tám khu vẫn đủ ([SK-PHASE-04](decisions/sk-phase-04.md), 23/12). Hai cách khác đã dựng, không dùng: phép tính nợ nằm ngang (cùng số dòng nhưng bỏ cách đặt trái phải đã chốt), và cách dưới đây:

- **Đưa thanh bảng lên cùng hàng với dải tháng, từ 1200px trở lên** (ĐỀ XUẤT). Đã dựng bản bấm thử và chạy đủ lệnh kiểm: hết BLOCKER, 8 và 22 dòng lúc vừa mở, 11 và 25 khi cuộn; hẹp hơn 1200px thì không đủ chỗ nên giữ như cũ. Đổi lại: lúc vừa mở, nút Cần xử lý và bốn nút hình cách bảng một khối; số chuyến xuống dòng Cộng; ở 1265px công thức thành tiền chỉ còn số, mất tên khoản; đang báo lỗi hay đang tích chuyến thì Đã thu và nút Ghi phiếu thu trên dải tháng tạm ẩn.

Không thu dòng phiếu xuống dưới 32px ([SO-GON-08](decisions/so-gon-08.md) 25).

## Dùng ở mọi màn

| Việc | Luật |
|---|---|
| Ô tiền | `—` là chưa có số, `0` là bằng không; số âm dùng "−", không đổi màu; "+" chỉ cho khoản cộng thêm và khoản lệch ([CHUAN-GIAO-DIEN-01](decisions/chuan-giao-dien-01.md) 1) |
| Hộp thoại | Hộp nhập: Đóng và Esc giữ nháp, mở lại có "Nháp chưa ghi" và "Xóa nháp". Hộp hỏi: "Thôi" đứng trước và nhận tiêu điểm. Chữ "Hủy" chỉ dùng cho hủy phiếu, hủy dòng ([CHUAN-GIAO-DIEN-01](decisions/chuan-giao-dien-01.md) 5) |
| Hoàn tác một chạm | Không cho phiếu thu ([SO-GON-04](decisions/so-gon-04.md) 3) và điều chỉnh tháng ([SUA-DC-THANG-01](decisions/sua-dc-thang-01.md), [XOA-DC-THANG-01](decisions/xoa-dc-thang-01.md)). Web hiện chỉ có ở dời cột và dời chuyến sang tháng khác; mở thêm chỗ khác là đề xuất |
| Bảng màn hẹp, điểm gãy | Hai mẫu bảng; 760, 1100, 1600 ([CHUAN-GIAO-DIEN-01](decisions/chuan-giao-dien-01.md) 2, 3) |
| Viên lọc, nhãn, độ đậm chữ | [CHUAN-GIAO-DIEN-01](decisions/chuan-giao-dien-01.md) 4, 6 |
| Menu | Mỗi mục một việc ngắn, nhóm theo phạm vi, hậu quả về tiền ở bước hỏi ([MENU-COT-01](decisions/menu-cot-01.md)) |
| Chọn cách hỏi trước khi ghi | Bảy mẫu tương tác của [DESIGN.md](../cong-no-web-handoff/preview/mockups/DESIGN.md) |
| Màu, bo góc | Tông chung, một vai một hình ([SO-GON-08](decisions/so-gon-08.md) 18, 22) |
| Ngày ghi sổ | Không sau hôm nay, tính theo giờ Việt Nam ([FUTURE-01](decisions/future-01.md)) |
| Ai thấy, ai sửa | [QUYEN-01](decisions/quyen-01.md), [QUYEN-02](decisions/quyen-02.md) |

## Màn khác

Có gì trên màn, vào bằng đường nào, chỗ hay lừa: [bản đồ từng màn](../.claude/skills/kiem-chung-web/man/README.md). Quyết định bắt đầu từ:

- Tổng quan: bố cục [DASH-10](decisions/dash-10.md) và [AUDIT-UX-1217](decisions/audit-ux-1217.md) 7, cách tính hạn trả [DASH-03](decisions/dash-03.md).
- Việc cần làm: [HANG-CHO-01](decisions/hang-cho-01.md) (phần còn hiệu lực ghi trong file).
- Trang khách: [BO-THE-KHACH-01](decisions/bo-the-khach-01.md). Bảng thu: [BANG-THU-01](decisions/bang-thu-01.md). Báo cáo tháng: [BAO-CAO-THANG-01](decisions/bao-cao-thang-01.md).
- Hỏi đáp: [HOI-WEB-01](decisions/hoi-web-01.md), [HOI-MAN-01](decisions/hoi-man-01.md). Theo dõi việc: [THEO-DOI-01](decisions/theo-doi-01.md), [THEO-DOI-02](decisions/theo-doi-02.md).
- Đội xe: [CHI-PHI-XE-01](decisions/chi-phi-xe-01.md), [DOI-XE-CAU-TRUC-01](decisions/doi-xe-cau-truc-01.md). Thu chi: [SO-TIEN-01](decisions/so-tien-01.md).
- Thông tin cty: [THONG-TIN-CTY-01](decisions/thong-tin-cty-01.md). Lịch sử: [LICH-SU-GHI-SO-01](decisions/lich-su-ghi-so-01.md).
