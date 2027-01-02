# SK-PHASE-04

[← Sổ quyết định](../decisions.md)

## Quyết định

Sau khi tự bấm thử L1, L2, L3 và L4, người dùng **bỏ lựa chọn lấy L4 làm nền** và quay về **bố cục Sổ khách đang chạy**. Việc còn lại là nâng phần nhìn và chi tiết từng thành phần. **Chưa triển khai code.**

1. **Giữ tám khu của bố cục gốc, đúng thứ tự:** menu trái, đầu sổ, cảnh báo, dải năm tháng, tổng kết tháng bên trái, phiếu thu bên phải, bảng chuyến, dòng Cộng. Được chỉnh tỷ lệ, chiều cao, khoảng cách, cách gập mở và màn hẹp. **Bố cục A đã duyệt làm nền chính thức.**
2. **Không mặc định đưa tổng kết và phiếu thu xuống chân sổ.** Không biến cả màn thành bảng tính.
3. **Kế thừa có chọn lọc:** màu theo nghĩa, cột trống ẩn khi thiếu chỗ, số tạm tính, mở chi tiết khi cần, giữ chỗ đang đứng, bảng chia phiếu theo tháng (không hiện thường trực), thanh bảng gọn, thao tác bàn phím.
4. **Giữ hướng nhìn D và thông số mốc:** navy, nền sáng, Segoe UI, dòng 35px, số nợ 24px, tiền đầy đủ và căn phải. Được đổi thông số nếu có bằng chứng thị giác.
5. **Không thêm thẻ số, không tô màu hết thân cột, không biến mọi nút thành hình hay thành nút có viền.**
6. **Không có chế độ Tập trung.**
7. Mâu thuẫn với quyết định bố cục trước đây thì theo quyết định này.
8. **Phần nhìn lấy lại từ hướng B của Phase 02:** nền xám nhạt, khối trắng, viền mảnh, bo nhỏ, cảnh báo nền vàng nhạt, đầu bảng có nền trung tính, kẻ ngang và dọc rất mảnh, tháng đang xem có nền nhẹ, dòng chọn xanh nhạt, tách rõ tổng kết, phiếu thu và bảng chuyến. Lấy đúng giá trị CSS của B, không đoán.
9. **Giữ của Phase 04:** nợ tạm tính, phân biệt số 0 với chưa có giá, đi tới đúng ô có vấn đề, phân bổ phiếu theo tháng, không dịch bảng khi chọn dòng, dòng Cộng đứng lại, thanh bảng đúng phạm vi, menu cột phụ phí gọn, xem trước khi ghi tiền.
10. **Không lấy số khung viền làm thước đo** thiết kế tốt hơn. Nhãn cảnh báo bấm được không được trông như chữ thường.
11. **Bố cục và cấu trúc của bản 3 đã duyệt.** Màu thì chưa: bản 3 còn trắng quá, các vùng và nhóm cột khó phân biệt, đầu cột nhạt. Người dùng tự chọn màu bằng trang chỉnh màu; không đổi phông, khoảng cách, bo góc hay bố cục để làm đẹp cho một bộ màu.

## Ngày / nguồn

- 19/12/2026, chat: "Lấy layout production ban đầu làm nền tảng chính. Kế thừa có chọn lọc những cải tiến tốt từ các phase trước.", kèm đề bài Phase 04 (mục 1–7).
- 20/12/2026, chat: "Duyệt layout A làm nền tảng chính thức." và "chưa duyệt hoàn toàn visual design" (mục 1, 6, 8–10).
- 20/12/2026, đề bài Phase 04C: "Đã duyệt bố cục và cấu trúc giao diện bản 3 Phase 04. Tuy nhiên, khi xem thực tế, tôi thấy giao diện vẫn hơi trắng xóa" (mục 11).

## Hiệu lực và giới hạn

ĐÃ CHỐT mười một điểm trên. CHƯA CODE, CHƯA TRIỂN KHAI: không sửa web đang chạy, công thức tiền, quyền hay token dùng chung; không merge.

Thay [SK-PHASE-03](sk-phase-03.md) mục 1 (khung của L1), mục 2 (chân sổ gập mở) và mục 9 (số chuyến tối thiểu, đặt cho L4). Thay ba ý của [SK-PHASE-02](sk-phase-02.md): cảnh báo không khung vàng, dải tháng gạch chân, ít đường kẻ dọc. Các mục còn lại của hai quyết định đó vẫn dùng.

CHỜ CHỌN MÀU: trang chỉnh màu ở [`28`](../../livrables/phase-04c-so-khach/28-color-playground.html), đối chiếu với token web ở [`29`](../../livrables/phase-04c-so-khach/29-color-token-mapping.md). Bản 3 gốc ở [`25`](../../livrables/phase-04-so-khach/25-original-refined-comparison.html), từng thành phần ở [`26`](../../livrables/phase-04-so-khach/26-component-detailing.html), cách làm ở [`27`](../../livrables/phase-04-so-khach/27-visual-design-decisions.md).

CÒN MỞ: cách chọn nhiều dòng (Q19). Bấm một lần để gõ thì giữ như web hôm nay cho tới khi có người nhập dùng thử.

## Phản hồi bản 3 ngày 22/12/2026

Người dùng yêu cầu bỏ nút chọn Đối soát / Chi tiết và đưa Bảng giá, VAT, Debit note thành nút nhìn thấy trực tiếp. Đã cập nhật bản thử Phase 04C: bảng dùng kiểu Chi tiết, ba nút có biểu tượng trên thanh bảng chuyến. Nút Ghi phiếu thu chuyển về mép phải đầu khối phiếu, có dấu cộng và viền nhẹ; cách trình bày này chờ người dùng xem lại. Chưa triển khai web.

Người dùng tiếp tục bỏ phần Chia theo tháng và Trừ nợ vào tháng trong khối phiếu thu. Bản thử hiển thị danh sách phiếu theo ngày, số tiền, ghi chú, chứng từ và thao tác; phép phân bổ vẫn dùng để tính nợ.

Người dùng phản hồi khoảng cách giữa nội dung phiếu và nút chứng từ/thao tác ở mép phải làm mắt phải lia xa. Bản thử thu chiều rộng danh sách theo nội dung, đặt các nút cạnh ghi chú và căn nút Ghi phiếu thu ngay phía trên nhóm thao tác.

Bản thử phương án A (chờ phản hồi): thu khối tổng kết và phiếu thu theo chiều rộng nội dung, phần dư bên phải là nền trang.

Người dùng chưa hài lòng phương án A do bố cục hụt. Bản thử hiện chuyển sang phương án B: khối tháng đủ chiều ngang, phiếu thu gọn ở giữa, Bảng giá, VAT, Debit note ở vùng công cụ bên phải. Màn hẹp tiếp tục dùng thanh bảng chuyến. Chờ phản hồi.

Người dùng không chọn B. ĐỀ XUẤT bản tiếp theo: bảng phiếu thu đầy đủ chiều rộng, chia cột rõ theo dữ liệu; chứng từ và menu đứng gần số tiền, ghi chú là cột co giãn; nút Ghi phiếu thu ở đầu bảng; công cụ sổ quay về thanh bảng chuyến. Tham chiếu mẫu bảng giao dịch Stripe, Mercury và Carbon đã khảo sát ở Phase 01. Chờ người dùng xem lại.

22/12/2026, người dùng chọn hướng 1 cho bản thử. Mỗi phiếu một dòng, ngày và số tiền thẳng cột, ghi chú rồi chứng từ và menu. Ghi phiếu thu ở cuối danh sách. Đề xuất hiện 2 hoặc 3 phiếu mới nhất tùy chiều cao và cho mở các phiếu trước. Chờ xem lại.

22/12/2026, bản thử theo yêu cầu người dùng. Đầu sổ giữ trạng thái tạm tính. Dấu chấm trên tháng cho xem lý do khi rê chuột. Cần xử lý lọc theo dòng của tháng đang xem, kể cả booking cần xử lý. Tổng kết vẫn tính cả tháng, dòng Cộng ẩn khi lọc. Enter sau khi điền giá thiếu chuyển đến ô thiếu giá tiếp theo trong tháng. Chờ người dùng đánh giá.

22/12/2026, người dùng yêu cầu căn phiếu thu từ đầu khối và bỏ dòng trạng thái riêng của kỳ đến nay trên bản thử. Tổng kết hiển thị bốn dòng, kết thúc ở Nợ cuối tháng.

22/12/2026, người dùng giao xử lý khoảng trống giữa danh sách phiếu thu và nút Ghi phiếu thu khi có ít phiếu. ĐỀ XUẤT trên bản thử: danh sách cao theo số phiếu, tối đa 3 dòng (2 dòng trên màn thấp và điện thoại), nhiều hơn thì cuộn riêng và dừng tròn dòng; nút luôn ngay dưới phiếu cuối, tháng trống và tháng một phiếu có nút ở cùng chỗ. Đổi lại, ở 1280×800 bảng chuyến xê dịch 40px khi chuyển giữa tháng có tối đa 2 phiếu và tháng có từ 3 phiếu; ở 1265×560 đứng yên. ĐÃ KIỂM CHỨNG trên bản thử ở 390×844, 800×900, 1280×800, 1265×560, 1440×900. Chờ người dùng đánh giá.

22/12/2026, người dùng hỏi "hay là nên làm cái thu mở ko?" sau khi xem bản cuộn riêng. ĐỀ XUẤT trên bản thử, thay cho cuộn riêng khi chưa mở: hiện 3 phiếu mới nhất (2 trên màn thấp và điện thoại); có nhiều hơn thì cạnh Ghi phiếu thu có nút "Xem cả N phiếu", mở rồi thành "Thu gọn". Mở thì đẩy bảng chuyến xuống nhưng bảng luôn còn tên cột, ít nhất một dòng và dòng Cộng; hết chỗ mới cuộn riêng. Đổi tháng thì thu gọn lại. Ghi phiếu có ngày cũ hơn các phiếu đang hiện thì tự mở để thấy phiếu vừa ghi. ĐÃ KIỂM CHỨNG trên bản thử ở năm khổ. Chờ người dùng đánh giá.

22/12/2026, người dùng yêu cầu tìm phương án chuyên nghiệp hơn. ĐỀ XUẤT trên bản thử: kiểu "dòng gộp". Tháng có tối đa 4 phiếu (3 trên màn thấp và điện thoại) hiện đủ. Nhiều hơn thì dòng đầu gộp các phiếu trước, ghi số phiếu và tổng tiền, bên dưới là các phiếu mới nhất; các dòng cộng lại bằng Đã thu. Bấm dòng gộp để mở tại chỗ, dòng đó đứng yên và thành "Thu gọn". Căn cứ: tránh vùng cuộn lồng nhau, không bao giờ giấu đúng một mục ([Baymard, vùng cuộn](https://baymard.com/blog/inline-scroll-areas), [Baymard, rút gọn danh sách](https://baymard.com/blog/truncation-design)); nút hiện thêm thay cho cuộn ([Carbon](https://v10.carbondesignsystem.com/patterns/overflow-content/)); ghi số mục đang ẩn ([Vercel](https://vercel.com/design/show-more)). Số đo Phase 00: 57/789 tháng có hơn 3 phiếu. Ô chọn "Phiếu: dòng gộp / nút cuối" trên thanh bản thử để so hai kiểu. ĐÃ KIỂM CHỨNG trên bản thử ở năm khổ. Chờ người dùng chọn.

22/12/2026, ghi bù yêu cầu người dùng nói trong chat khi sửa bản thử mà nhật ký chưa có: không ghi chữ "đã thu" ở từng phiếu; bỏ các dải thông báo trên bảng; bỏ chữ "Cộng" ở dòng cộng; nút Ghi phiếu thu không tô đặc navy ở đầu khối phiếu; bước xác nhận không có bảng phân bổ nợ; cuộn bảng thì vẫn thấy được thông tin của tháng; giữ tông nền trắng.

22/12/2026, người dùng xem kết quả soát giao diện, giao sửa các lỗi nặng của bản thử và đưa mục tiêu số dòng chuyến cho cả lúc mở và sau khi cuộn ([bảng tra](../ux-tra-cuu.md#số-dòng-chuyến-phải-thấy-trọn)). Đã sửa trên bản thử, chưa đụng web:

- **Trả về đúng quyết định đã có, bản thử từng bỏ sót:** hỏi khi nghi ghi trùng ([PHIEU-TRUNG-01](phieu-trung-01.md)) và khi số tiền phiếu lạ ([PHIEU-WEB-01](phieu-web-01.md)); bước xác nhận có nợ trước → sau trên một dòng và phiếu vừa ghi chỉ bỏ được qua hộp hủy có lý do ([SO-GON-04](so-gon-04.md) 5, 3); điều chỉnh tháng không có Hoàn tác ([SUA-DC-THANG-01](sua-dc-thang-01.md), [XOA-DC-THANG-01](xoa-dc-thang-01.md)); giá ngoài 1 triệu tới 1 tỷ thì hỏi tại ô ([GIA-DON-VI-01](gia-don-vi-01.md)); phụ phí gõ sai, thiếu số hay số âm thì báo tại ô, không bỏ lặng lẽ ([PHU-PHI-01](phu-phi-01.md) 4); hộp VAT nói từng tháng đổi bao nhiêu ([VAT-SO-02](vat-so-02.md) 3); kéo ngang dở dang thì ghi "…" thay nửa con số ([SO-GON-08](so-gon-08.md) 31); số nợ 24px cả ở màn thấp ([SK-PHASE-03](sk-phase-03.md) 4); mở lại phiếu gõ dở có chữ "Nháp chưa ghi" ([CHUAN-GIAO-DIEN-01](chuan-giao-dien-01.md) 5).
- **ĐỀ XUẤT, thay cách ghim cả khối tháng:** cuộn bảng thì tổng kết và danh sách phiếu trôi đi; tên khách, số nợ và dải tháng đứng lại; dải tháng hiện thêm Đã thu, số phiếu và nút Ghi phiếu thu. Ghim cả khối thì ở 1265×560 còn thấy 3 dòng chuyến, cách này thấy 10. Đổi lại, muốn xem từng phiếu phải bấm Đã thu hoặc cuộn lên.
- **ĐỀ XUẤT:** cột tiền giữ một chỗ khi đổi tháng; hộp phiếu thu đứng yên khi báo lỗi và khi sang bước xác nhận; Tab đi hết bảng theo hai chiều, Esc ra khỏi bảng ngay; hủy phiếu, xóa chuyến, hoàn tác hay duyệt booking xong thì tiêu điểm còn ở gần chỗ vừa làm.
- **ĐỀ XUẤT, khác web đang chạy:** nút Hoàn tác một chạm sau khi sửa ô, xóa chuyến, đổi VAT, phụ phí, duyệt booking, xử lý khác Sheet. Web hiện chỉ có ở dời cột và dời chuyến sang tháng khác. Không duyệt thì bỏ khi đưa lên web.

ĐÃ KIỂM CHỨNG trên bản thử, sổ giả, sáu cỡ màn, bằng `npm run check:ui:so-khach`. CHƯA CÓ: trạng thái đang tải, lưu lỗi, mất mạng, không có quyền; lượt thử với người nhập. Chờ người dùng xem lại.

22/12/2026, người dùng gửi bản soát độc lập: chưa nên merge, bản thử còn ghi sai tiền ở ô Đơn giá mà lệnh kiểm vẫn xanh. Đã sửa trên bản thử, chưa đụng web:

- **Trả về đúng web, bản thử từng làm khác:** cách đọc số tiền (gõ "1.234,567" hay "12tr" ở ô nào cũng báo lỗi, không đoán) và giá 0 phải hỏi, cả hai theo [GIA-DON-VI-01](gia-don-vi-01.md); ô phụ phí chỉ nhận số dương ([PHU-PHI-01](phu-phi-01.md) 4); Consignee chỉ xem ([CONSIGNEE-01](consignee-01.md)); và những điều web đang làm mà chưa có quyết định riêng: ngày chuyến không sau hôm nay, đổi ngày sang tháng khác thì hỏi trước khi chuyển chuyến, ô số container gõ được và nhận cả biển số, Hãng tàu không để trống; cảnh báo nghi trùng có mã phiếu ([PHIEU-TRUNG-01](phieu-trung-01.md)); bấm Sửa lại thì phải xác nhận lại từ đầu.
- **Chặt hơn web, theo [GIA-DON-VI-01](gia-don-vi-01.md):** gõ "12 34 567" vào ô phụ phí thì báo lỗi. Web hiện đọc thành một triệu hai, vì `parseFeeInput` bỏ hết khoảng trắng trước khi đọc. Sửa web là việc riêng, chưa giao. *Cập nhật 25/12/2026: web đã sửa và từ chối mọi khoảng trắng giữa số, kể cả "1 234 567" ([PHI-ROI-O-01](phi-roi-o-01.md)); bản thử theo web.*
- **Lỗi riêng của bản thử:** xóa chuyến đang bị báo nghi trùng rồi bấm Xem thì trang gãy.
- **Khác web, ĐỀ XUẤT giữ:** câu hỏi chuyển tháng đặt tiêu điểm ở "Giữ ngày cũ" (web đặt ở "Chuyển"), theo [CHUAN-GIAO-DIEN-01](chuan-giao-dien-01.md) 5; gõ ngày không cần năm; gõ thẳng vào ô Khác đang trống.
- **CÒN MỞ:** số dòng chuyến lúc vừa mở ở 1265×560 (7, mục tiêu 8) và 1920×1080 (21, mục tiêu 22): đạt mục tiêu bằng cách nào. Cách đã dựng thử ở [bảng tra](../ux-tra-cuu.md#số-dòng-chuyến-phải-thấy-trọn). Lệnh kiểm để đỏ ở đúng chỗ này.

**Số dòng lúc vừa mở, người dùng chốt 22/12/2026 (chat).** Phạm vi: bản thử và lệnh kiểm trên PR nháp 1101, chưa đụng web đang chạy. Giữ nguyên mục tiêu 8 dòng ở 1265×560 và 22 dòng ở 1920×1080. Không hạ ngưỡng, không sửa test để đạt xanh. Chưa đổi bố cục để ép thêm một dòng. Chấp nhận để BLOCKER `so-dong-mo` tồn tại tạm thời trên PR nháp; `SAN_DA_CHOT` của lệnh kiểm vì vậy để trống.

**23/12/2026, người dùng giao nâng cấp tổng thể chất lượng bản thử (chat):** tự xem và tự tìm chỗ yếu, thử ít nhất hai hướng khác cấu trúc, đạt mục tiêu số dòng bằng bố cục mà không hạ ngưỡng. Phạm vi: trang [`28`](../../livrables/phase-04c-so-khach/28-color-playground.html), dữ liệu giả, chưa đụng web. Tám khu ở mục 1 giữ nguyên thứ tự và cách đặt trái phải. Các ý dưới đây ĐÃ CHỐT trên bản thử cùng ngày (lời người dùng ở cuối mục này):

- **Khối tháng và bảng chuyến thành một tờ**, khi đủ chỗ cho hai cột phiếu (từ khoảng 1180px): dòng Nợ cuối tháng đi chung hàng với thanh bảng nên lúc vừa mở thấy thêm một dòng chuyến, chữ và vùng bấm giữ nguyên; cuộn sâu thì số này vẫn đứng ở thanh bảng. Hẹp hơn thì vẫn là hai khối. Hướng kia đã dựng, đo cùng dữ liệu: phép tính nợ nằm ngang thành bốn ô, phiếu thu một hàng bên dưới. Số dòng bằng nhau (8, 14, 17, 22), nhưng bỏ cách đặt trái phải đã chốt, số không còn thẳng cột để cộng, và ở 1265px chỉ thấy hai phiếu. Không chọn.
- **Phiếu thu, mỗi dòng một phiếu thật**, thứ tự như web đang chạy: ngày, hình thức, số tiền, ghi chú. Xếp một tới ba cột, đọc hết cột trái rồi sang cột phải, cũ trước mới sau. Nhiều hơn chỗ chứa thì hiện các phiếu mới nhất, cạnh Ghi phiếu thu có nút "Xem cả N phiếu", mọi cỡ màn một kiểu; điện thoại hiện sẵn hai phiếu. Tháng có phiếu khác "Thu tiền" thì dòng nào cũng ghi hình thức, kể cả khi cả tháng chỉ có một phiếu Cấn trừ ([SK-PHASE-00B](sk-phase-00b.md) 6). Chưa có ghi chú thì để trống, "Thêm ghi chú…" ở menu ⋯ ([NUT-XOA-DONG-02](nut-xoa-dong-02.md)). Bỏ chữ "ảnh" cạnh số ảnh chứng từ; tên đầy đủ còn ở chú thích.
  - Bản đưa xem trước đó cùng ngày đọc từ trái sang phải, viết hình thức liền ghi chú và gộp phiếu cũ vào ô "Trước", tổng tiền, "Xem N phiếu". Người dùng xem ảnh rồi nói (chat, 23/12/2026): "mình thấy diễn giải gây khó hiểu cho người dùng". Đã thay bằng cách ở trên; đổi lại không còn thấy tổng tiền của các phiếu đang ẩn. Người dùng xem bản sửa và trả lời "Đã rõ" (chat, 23/12/2026): ĐÃ CHỐT cách trình bày khối phiếu thu trên bản thử.
- **Hộp phiếu thu:** hai bước chung một khung, một cột nhãn, số tiền đứng một chỗ; nợ trước → sau ghim ngay trên nút Ghi. Trả về đúng [PHIEU-WEB-01](phieu-web-01.md) 1: "Không rõ ngày" thì chọn tháng và ghi "(ngày tượng trưng)". Bấm đúp nút Xem lại phiếu không còn ghi thẳng: ở bản trước, 390×844, cả sáu cách bấm đúp đều ghi một phiếu chưa ai xem.
- **Bảng chuyến:** bấm Cần xử lý thì con trỏ đứng sẵn ở ô đầu tiên phải làm, gõ giá được ngay; cả bảng là một chặng Tab, vào rồi đi bằng mũi tên. Gõ sai thì câu báo nằm ngay dưới ô; đang hỏi lại giá thì ô hiện số vừa gõ; mở ô để sửa thì chữ không nhảy.
- **Màn hẹp:** từ 760px trở xuống là bản điện thoại, như web đang chạy (trước là 520px; ở khoảng 521–690px số tiền phiếu thu và nút ⋯ bị cắt). Cuộn bảng thì thanh bảng đứng lại, tên ba cột trôi đi; hộp mở từ mép dưới; dải nhiều tháng trượt ngang, tháng đang xem luôn thấy đủ, có thanh cuộn mảnh cho người dùng chuột.
- **Cùng một kiểu:** hình 14, 16, 20px theo vai trò; băng "Đã ghi" nằm trên dòng cộng, không che dòng chuyến; hộp nhỏ mở sát nút vừa bấm; chú thích nút hình tách khỏi nền đầu bảng.

ĐÃ KIỂM CHỨNG trên bản thử, sổ giả, sáu cỡ màn, so với commit `de040540`: `npm run check:ui:so-khach` không còn BLOCKER; một WARNING là các nhãn bỏ có chủ ý ở trên. Ngưỡng giữ nguyên. Phép đo khoảng trống trên nút Ghi phiếu thu nay lấy phiếu nằm thấp nhất trên màn thay cho phiếu cuối trong DOM, vì danh sách đọc theo cột; đo lại hai bản trước ra cùng số cũ và lỗi cấy vẫn bị bắt. Hai lỗi cấy trong `scripts/kiem-ui/so-khach-cay-loi.js` cập nhật theo cấu trúc mới: lỗi "hộp nhảy chỗ" bỏ thêm chiều cao giữ sẵn thì mới làm hộp nhảy được; lỗi "khối rộng hơn màn" nhận thêm tên khối `div.ms`. Bộ tự thử bắt đủ lỗi cấy trên cả bản trước lẫn bản này.

Đổi lại: ở 1265px, tháng có từ ba phiếu thì ghi chú dài bị cắt "…" sớm hơn (bấm vào để đọc đủ); điện thoại cuộn xuống thì không còn thấy tên ba cột; tháng có một, hai phiếu thì nửa phải còn chỗ trống, không lấp bằng thứ khác. CHƯA CÓ: người nhập dùng thử, điện thoại thật, trình đọc màn hình, trạng thái đang tải và lỗi mạng.

**23/12/2026, người dùng xem lại cả bản thử và giao đưa lên web (chat):** "thấy cũng ok rồi. có thể code và đưa lên web thật dc ko?". ĐÃ CHỐT bố cục và cách trình bày của bản thử ngày 23/12, gồm một tờ cho khối tháng và bảng chuyến, hộp phiếu thu giữ một khung ở hai bước, bấm Cần xử lý thì con trỏ đứng ở ô phải làm, bản điện thoại. Code theo từng đợt, mỗi đợt một PR riêng tách từ `main`, không đổi công thức tiền.

CÒN MỞ khi code: bộ màu. Bản thử dùng bộ trắng và navy, web đang dùng bộ màu chung của mọi trang; lời trên không nói riêng về màu nên không tự đổi màu một trang. Các điểm ghi "khác web" ở mục 22/12 (Hoàn tác một chạm sau khi sửa ô, xóa chuyến, đổi VAT, phụ phí, duyệt booking, xử lý khác Sheet) cũng chưa có lời riêng, nên giữ như web đang chạy.
