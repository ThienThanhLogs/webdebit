# Sổ khách

Sổ công nợ của một khách: chuyến theo tháng, phiếu thu, nợ cuối tháng. Màn chính của web. Trang `so-khach-v7-live.html` nạp gói sinh `so-khach-v7-pack.js`/`.css`; test là các file `test-so-khach-v7-*-browser.js`. Ghi giá, phiếu thu từ Sheet sổ nợ và Bảng chi tiết gỡ 11/12/2026 ([spec gỡ mã theo Sheet](../../../../specs/go-ma-theo-sheet-so-no.md)).

## Có gì

- Chọn khách: ô tìm theo tên khách, mặt hàng hoặc số cont (đúng tên trước, rồi đầu tên, đầu từ, giữa tên); dòng đếm dưới ô nói cả số container tìm thấy ("Tìm thấy 1 container" khi chỉ khớp số cont, "đang tìm số cont" khi chờ máy chủ); nút đổi khách trên tiêu đề, dòng nhỏ dưới tên là mặt hàng của sổ (chưa gán hay sầu riêng thiếu cảng/bộ thì chữ nâu).
- Trang khách chỉ có Sổ, không có thanh thẻ (BO-THE-KHACH-01); link cũ còn `the=` vẫn mở Sổ.
- Đầu sổ một hàng (SO-KHACH-MOT-TO-01): tên khách (viết đủ, dài quá chỗ thì xuống dòng), mặt hàng, "Còn nợ hiện tại" là số to nhất màn (22px, nợ cuối tháng 16px đậm), "tạm tính" cạnh nhãn khi còn chuyến chưa tính vào nợ, khách trả dư thì nhãn là "Khách dư" và số không có dấu trừ. Menu ⋯ (`.page-more`) còn "Lịch sử sổ này" và ẩn, hiện con trỏ, đóng khi bấm Esc, bấm ra ngoài hay đổi tháng.
- Câu báo thiếu đơn giá (mở từ Tổng quan, Việc cần làm: `?loc=thieu-gia`): nói cho tháng đang xem, nêu tháng khác còn và có nút mở; đếm cả dòng sổ gốc. "Đến dòng tiếp" đi qua các tháng.
- Bảng chuyến xếp theo ngày, dòng sổ gốc và chuyến web chung một danh sách, STT đếm từ 1 (XEP-NGAY-01): sửa ngày thì dòng về đúng chỗ, con trỏ xuống dòng kế. Phí lẻ ghi "–". "Đến dòng tiếp" đi theo đúng thứ tự này.
- Phụ phí phát sinh ở ô Khác (PS-O-KHAC-01): dấu tam giác cam ở góc ô (`.ps-mark`), số trong ô là số sổ đang tính; sổ chưa có số thì số của bảng chi phí hiện chữ nhạt, không nằm trong dòng tổng; rê chuột hiện câu ngắn, bấm ô mở hộp trả lời, tiêu điểm ở chính hộp (nút chính mở Chi tiết phụ phí, nút kia chỉ ghi Lịch sử). Đang bấm "Cần xử lý" thì thanh chuyến có câu "n cont có phụ phí cần xem" (từ hai cont thì bấm chính câu đó, `.ps-list-open`, mở danh sách trả lời từng dòng; cửa sổ hẹp thì câu rút "…") và "Đến cont tiếp" (sang cả tháng khác, vẫn giữ bộ lọc); đã trả lời Không tính khách thì ô ghi "không tính". Test trình duyệt: `test-so-khach-v7-ps-browser.js`.
- Khác Sheet: khung (`.sheet-diff`) quanh đúng ô ghi khác, vàng nâu khi cần chọn, xanh nhạt khi chỉ đổi thông tin; rê chuột đọc cả hai bên và "Tiền không đổi", bấm hay Enter mở khung so sánh `.sheet-detail` ngay dưới dòng, "Đóng" hoặc Esc đóng và trả tiêu điểm về khung. Test: `test-so-khach-v7-doi-soat-browser.js`, `test-so-khach-v7-sheet-browser.js`.
- Booking đã bỏ (`.sheet-removed`): hàng ngay dưới chuyến ghi "Sheet không còn dòng này · Máy tự xóa sau khoảng 1 giờ" hoặc "Booking gạch ngang dòng này" (BOOKING-GACH-01) kèm "Máy tự xóa sau khoảng 1 giờ" (chưa có tiền), "Có tiền nên máy không tự xóa" hoặc "Máy không tự xóa" (tháng cũ), hai nút Xóa trên web và Giữ. Test: `test-so-khach-v7-sheet-browser.js`.
- Dải tháng theo năm, mỗi tháng một viên bấm; viên đang xem có khung, tháng hiện tại có chữ "tháng này", tháng không dữ liệu là chữ mờ, tháng còn việc có chấm (`.chip-work`), chú thích của viên đếm từng loại việc; năm đang thu gọn thì chấm ở nút năm. Cuộn qua khối phiếu thu thì cuối dải hiện "Đã thu … · n phiếu" và nút ghi phiếu (`.recap`).
- Bảng chuyến của tháng: mỗi chuyến đúng một dòng 35px (`test-so-khach-v7-mot-dong-browser.js`); sửa tại ô số cont, hãng tàu, ngày chuyến, nơi đi, nơi đến, đơn giá; ngày hiện dd/mm, năm vẫn nằm trong ô; ô phụ phí mở chi tiết từng khoản; nút việc với từng chuyến; ô chọn nhiều chuyến. Thiếu giá là nhãn "Thiếu giá" trong ô Đơn giá, booking có giá thì nhãn "booking 45 tr" (bấm là điền vào ô, Enter mới ghi). Chuyến chờ vào sổ nằm cuối bảng dưới dòng "n chuyến chờ vào sổ", lý do ở phần cột tiền. Dòng "Điều chỉnh cả tháng" cùng kiểu số với chuyến; dòng đang rê, đang tích và vùng ô đang chọn giữ một kiểu cả ở cột ghim (`test-so-khach-v7-kieu-o-browser.js`).
- Cột Consignee (CONSIGNEE-01) chỉ ở sổ có mã trong `CONSIGNEE_BOOKS` (`web/v7_consignee.py`): ngay sau Shipper, chỉ xem, chữ lấy từ cột CONSIGNEE của file booking cho chuyến web ghép chắc; sổ gốc và dòng Sheet để trống. Debit note v4 của sổ đó cũng có cột này. Test trình duyệt: `test-so-khach-v7-consignee-browser.js`.
- Cột Cước tàu (COT-CUOC-TAU-01) chỉ ở sổ đã thêm nó bằng nút Thêm cột phí: đứng cố định ngay sau cột giá, cột giá lúc này tên "Giá trọn gói", rồi tới DV hải quan (máy tính, chỉ xem) và Nội địa (gõ được, không đổi nợ), các cột sau cộng VAT ra Thành tiền. Gõ Cước tàu số dương, máy ghi số âm; chuyến có giá mà thiếu cước tàu thì ô ghi "chưa nhập", Thành tiền chữ cam. Sổ này ẩn cột chung trống cả ở tháng hiện tại, bỏ cột Shipper khi tháng đang xem chỉ một shipper, ở khung 1265 chưa cuộn đã thấy trọn ô Cước tàu, cuộn ngang thì Số container đứng yên. Dòng sổ gốc cũng gõ được Nội địa. Cột Cước tàu trả hộ (CUOC-TAU-TRA-HO-01: công ty trả thay khách rồi thu lại) cộng vào Thành tiền, không chịu VAT, và ẩn khi tháng không có container nào được trả hộ. Debit note của sổ này (DEBIT-NOTE-07) in DV hải quan, Nội địa như mọi cột cộng vào tổng, chỉ cước tàu chữ xám không cộng, không có bảy cột phí trống; tiêu đề hộp nhắc số chuyến chưa nhập cước tàu. Sổ có mã trong `VESSEL_BOOKS` (`web/v7_consignee.py`, DEBIT-NOTE-08): debit note có Vessel, ETD, ETA từ file booking thay Line và Shipper, mỗi container một dòng, tiêu đề hộp nhắc số chuyến chưa đủ tên tàu, ETD, ETA. Test trình duyệt: `test-so-khach-v7-cuoc-tau-browser.js`.
- Thanh bảng chuyến (`.trip-toolbar`, dính khi cuộn): "Nợ cuối tháng n" (cửa sổ tới 1100px thì là dòng cuối của khối số nợ), "n chuyến", "Cần xử lý (n)", chỗ của công thức, rồi các nút hình: Bảng giá, VAT (nền xanh là đang tính), Debit note, vạch, cột phí trống (`.fee-cols-toggle`, `aria-pressed`, số nhỏ ở góc là số cột trống đang ẩn), Thêm cột phí, Làm mới từ Sheet. Nút hình tìm bằng `aria-label`, chú thích `data-tip` hiện ở `#tip` khi rê chuột. Đổi trạng thái nào nút và bảng cũng đứng yên. Điện thoại còn Bảng giá, Debit note, Làm mới.
- Xóa phụ phí bằng phím (XOA-PHI-MOT-LENH-01): đứng ở ô phụ phí hay chọn vùng rồi Delete, một hộp hỏi cho cả lần; đồng ý thì mọi khoản mất ngay trong một lệnh (`/api/v7/trips/fees/void-many`, tất cả hoặc không, sổ vẽ lại một lần). Lịch sử của sổ một dòng "N khoản ở M chuyến, tổng …"; quá năm chuyến thì "Xem M chuyến" (`.cn-rest`) mở danh sách đủ từng khoản. Test: `test-so-khach-v7-fee-browser.js`.
- Menu (MENU-COT-01, `.cn-menu`, mục `.cn-menu-item[data-act]`): bấm tên cột phí, nút Thêm cột phí, hay ⋯ của dòng. Cột chung: nhãn "Áp dụng cho mọi sổ", Dời sang trái, Dời sang phải, "Ẩn cột…"; cột riêng (tên gạch chân đứt): nhãn "Chỉ sổ này", "Bỏ cột…", rồi Dùng cho mọi sổ. Mục có "…" mở hộp hỏi `.cn-dialog` nói số tiền sang cột Khác, tiêu điểm ở Thôi; mục khác đổi ngay, có Hoàn tác. "Cước tàu…" trong Thêm cột phí cũng hỏi. Quản lý có thêm "Quản lý loại phụ phí". Menu đi theo nút khi cuộn, đóng khi nút bị che hay đổi cỡ màn. Test trình duyệt: `test-cong-no-menu-browser.js`, `test-so-khach-v7-fee-browser.js`.
- "Cần xử lý (n)" (`.todo-filter`, SO-KHACH-MOT-TO-01): bấm thì bảng chỉ còn chuyến thiếu giá, thiếu cước tàu, chờ kiểm, phụ phí cần xem, khác Sheet, booking đã bỏ, chờ vào sổ; tiêu điểm ở ô đầu tiên phải làm; gõ giá rồi Enter thì sang chuyến thiếu giá kế tiếp, hết thì báo "Đã đủ giá tháng n". Bấm lại, Esc hay đổi tháng là về đủ bảng. Tháng không còn việc thì không có nút. Test: `test-so-khach-v7-kieu-bang-browser.js`.
- Ghi chú của từng ô (GHI-CHU-CHUYEN-01): bấm chuột phải vào ô bất kỳ của chuyến (trừ STT) ra menu `[data-act="note"]` ("Thêm ghi chú", "Sửa ghi chú"), `[data-act="note-clear"]`; Shift+F2 ở ô đang đứng cũng mở khung `.note-box`. Ô có ghi chú có góc xanh (`td.has-note`), rê chuột hay Tab tới thì đọc người ghi, ngày, nội dung; cột đang ẩn thì hiện ở ô Khác hoặc Số container kèm tên cột. Trong khung: Enter ghi, Shift+Enter xuống dòng, Esc bỏ, bấm ra ngoài thì ghi, Xóa để bỏ ghi chú. "Ghi chú (n)" (`.note-filter`) lọc như Cần xử lý, mỗi lúc một bộ lọc. Điện thoại chỉ đọc: góc xanh ở hàng, chữ ở khung chi tiết. Bản đọc sổ không có `cell_notes` thì không hiện gì, chuột phải ra menu trình duyệt.
- Công thức của ô (CONG-THUC-O-01): bấm ô Thành tiền, VAT 8% hay DV hải quan của một chuyến thì giữa thanh bảng chuyến hiện "ƒx" với tên và số từng khoản (cửa sổ từ 1100px trở xuống: thả xuống, đè tiêu đề cột; công thức dài quá hai dòng thì bỏ tên ô đang chọn), ô nguồn cùng hàng viền cùng màu với số; mũi tên lên xuống đổi theo ô, Esc đóng; đang lọc "Cần xử lý" thì công thức lấy chỗ của câu phụ phí; dòng sổ gốc có Thành tiền ghi riêng thì hiện "Số ghi sẵn, không cộng từ các ô". Điện thoại không có, dùng khung chi tiết chuyến.
- Dòng tổng của bảng chuyến (`.trip-foot`) dính đáy màn, không có chữ "Cộng": nút "Điều chỉnh…" bên trái (điều chỉnh cả tháng), tổng từng cột tiền thẳng cột, "tạm tính" khi còn chuyến chưa tính. Điện thoại không có nút. Đang lọc thì dòng này ẩn.
- Ghi phiếu thu: hộp giữa màn, thứ tự Số tiền, Hình thức, Ngày thu (điền sẵn hôm nay), Ghi chú kèm nút kẹp giấy thêm ảnh; ô không có nhãn nhìn thấy, tên ô nằm ở gợi ý trong ô; "Xem lại" rồi mới "Ghi phiếu", bước xem lại có Còn nợ trước → sau ngay trên nút. Bấm đúp ở bước đầu không ghi. Ngày thu khác tháng đang xem thì dưới ô ngày ghi "Phiếu vào T…, đang xem T…". Đóng khung khi đã gõ thì nháp còn, mở lại có dòng "Nháp chưa ghi" và nút "Xóa nháp" (xóa cả ảnh đã chọn; đang gõ lần đầu thì chưa hiện); tải lại trang thì mất nháp (`test-so-khach-v7-entry-browser.js`). Ghi xong có băng nổi "Đã ghi phiếu…" kèm nút "Hủy phiếu vừa ghi", tự tắt sau khoảng 12 giây (rê chuột vào thì đứng lại); có ảnh chưa lưu được, hay ghi chú, ảnh trùng phiếu khác thì băng ở lại tới khi bấm Đóng. ⋯ (Thao tác khác) ở chân hộp chỉ có "Cấn trừ từ sổ khác…". Chọn hình thức Cấn trừ thì ghi như phiếu thường, không hỏi sổ; mục menu đó mới hiện ô Lấy từ sổ và hộp xác nhận hai sổ (`test-so-khach-v7-offset-browser.js`).
- Bảng rộng hơn khung (SO-GON-08 mục 31): chưa cuộn thì mép cột Thành tiền ghim trùng mép một cột; cuộn dở thì số bị che một phần hiện "…", cuộn tới đủ ô thì số hiện lại; Tab tới ô nào thì bảng tự cuộn cho thấy đủ ô đó. Không được thấy nửa con số. Test trình duyệt `test-so-khach-v7-cot-ghim-browser.js`.
- Phiếu thu của tháng (`.pay-block`) ở bên phải bốn số nợ, không có tiêu đề nhìn thấy: mỗi phiếu một dòng gồm ngày, hình thức (chỉ khi tháng có hình thức khác "Thu tiền"), số tiền, ghi chú, kẹp giấy (chỉ phiếu đã có ảnh), ⋯. Luôn một cột, ba phiếu mới nhất (điện thoại hai), còn lại sau "Xem cả n phiếu"; "+ Ghi phiếu thu" ngay dưới phiếu cuối; tháng từ ba phiếu trở lên bảng chuyến thấp hơn đúng một dòng. Bấm ô ngày, hình thức, ghi chú để sửa; ghi chú dài cắt "…", rê chuột, Tab tới hoặc chạm thấy đủ. Số tiền gạch chân chấm là phiếu trừ nợ tháng khác hay nhiều tháng: rê chuột hoặc Tab tới đọc được từng phần. ⋯ có "Đổi hình thức", "Thêm ghi chú", "Thêm ảnh chứng từ", "Hủy phiếu…". Phiếu cấn trừ có đường sang sổ bên kia ở cột Ghi chú; phiếu sổ gốc có ngày khác tháng ghi "kỳ ghi sổ T…", ngày nghi đảo thì có câu hỏi, web không tự đổi; khoản đã sửa ngày (NGAY-THU-GOC-01, chưa có nút trên màn) hiện ngày mới, hết câu hỏi, rê chuột ô ngày thấy sổ gốc ghi gì. "n phiếu đã hủy" mở danh sách phiếu đã hủy. Tháng chưa có phiếu ghi "Tháng n chưa có phiếu thu".
- Giấy nhớ của khách (GHI-CHU-KHACH-01, `.pin-board`) ở bên phải phiếu thu: các tờ xanh nhạt, tháng nào cũng thấy, mới nhất trước; "+" thêm, bấm một tờ để sửa hay gỡ (có Hoàn tác), "còn n" mở hết. Enter ghi, Esc bỏ, bấm ra ngoài là ghi. Khung gõ nhận một ảnh (dán, kéo thả, nút hình), bấm ảnh thì xem lớn; trên tờ là ảnh nhỏ cạnh chữ. Khối cao cố định nên bảng chuyến không dời. Điện thoại chưa có tờ thì không hiện.
- Tháng cũ sửa được mọi ô như tháng này, không có ổ khóa hay câu hỏi mở khóa (BO-KHOA-THANG-01); khác một chỗ: tháng cũ ẩn cột phụ phí trống, tháng hiện tại chỉ ẩn khi bảng không vừa khung; nút cột phí trống hiện lại, bấm rồi thì tháng nào cũng theo tới khi tải lại trang. Dữ liệu giả để tháng trước ở trạng thái khóa với máy để kiểm đúng chỗ này.
- Theo tháng: debit note, điều chỉnh cả tháng (thêm; ⋯ của dòng: sửa số/ghi chú, xóa).
- Lịch sử của sổ và ai đang xem.
- Ô tiền theo `CHUAN-GIAO-DIEN-01`: chưa có số là `—`, số âm `−` (chép sang Excel vẫn ra "-"), Còn nợ bằng 0 hiện `0` chữ nhạt (đầu sổ, cuối tháng); Phát sinh, Đã thu bằng 0 không có dấu `+`, `−`; chữ "đ" chỉ đứng sau Còn nợ hiện tại. Khoản lệch, khoản điều chỉnh có `+`; khoản chưa tính ở ô Khác nhạt, không `+`.
- Hộp thoại theo ba loại: hộp hỏi (xóa/hủy dòng, hỏi lại phụ phí, xác nhận cấn trừ) bấm nền không làm gì, Esc là Thôi, xác nhận cấn trừ đặt tiêu điểm ở "Thôi"; hộp nhập (bảng giá, VAT 8%) bấm nền không làm gì; VAT Đóng hay Esc giữ lựa chọn chưa lưu, mở lại có "Nháp chưa ghi" và "Xóa nháp"; hộp xem (debit note, khung chi tiết điện thoại) bấm nền là Đóng. Test: `test-so-khach-v7-vat-browser.js` (nháp VAT), `test-so-khach-v7-edit-browser.js` (hộp hỏi xóa dòng), `test-so-khach-v7-offset-browser.js`, `test-so-khach-v7-phone-browser.js`.

- Điện thoại (tới 760px): bảng chuyến ba cột Số container (kèm tuyến) · Ngày · Thành tiền, bấm hàng mở khung chi tiết, chỉ để xem; nút "Đóng" có chữ, Esc và bấm phần tối cũng đóng. Tình trạng của dòng (Thiếu giá, Chờ kiểm, Đã loại, Chờ duyệt, Khác Sheet, Chưa vào sổ) là nhãn `.ph-tag` dưới số container; việc khác là chữ nhỏ ở đúng chỗ đó ("chưa trừ cước tàu", "phí chưa tính"…), khung chi tiết mỗi việc một dòng cam dưới Thành tiền. "Cần xử lý" lọc như máy tính, bấm dòng "n cont có phụ phí cần xem" mở lần lượt từng cont, ô đếm ghi "Cần xem 1/3". Test: `test-so-khach-v7-phone-browser.js`, `test-so-khach-v7-ps-browser.js`.
- Menu điện thoại (mọi trang): ☰ mở menu, Tìm kiếm đứng đầu, kết quả ngay dưới; bấm phần tối bên cạnh là đóng.

## Vào bằng đường nào

- Menu trái, mục Sổ khách, rồi chọn khách; hoặc `/so-khach-v7-live.html?customer=<mã sổ>`.
- Từ trang khác có link sang sổ: Tổng quan, Công nợ theo tháng, Bảng thu, Báo cáo tháng, Lịch sử ghi sổ (Mở sổ), Khách, Máy chạy.
- Ghi phiếu thu: nút "+ Ghi phiếu thu" dưới phiếu cuối của tháng đang xem; đã cuộn qua khối đó thì bấm "+ Ghi phiếu thu" ở cuối dải tháng (`.recap-open`). Khung cũng tự mở, điền sẵn ngày, số tiền, ghi chú khi tới từ Thu chi (PHIEU-WEB-01 mục 4) hay từ nút "Mở sổ để ghi" của phiếu thu nháp ở Hỏi đáp (HOI-LAM-01 mục 1; dòng ghi chú "Điền sẵn từ Hỏi đáp (bot soạn, chưa ghi)…"; phiếu không có ngày thì ô ngày trống): địa chỉ có `&ghi-phieu=1`, nháp ở `sessionStorage` dùng một lần, sống 15 phút, chỉ cho đúng sổ. Chưa gửi lệnh nào: người tự bấm Xem lại, Ghi. Có trong test trình duyệt (`test-so-khach-v7-phieu-dien-san-browser.js`), kịch bản chụp không dựng được nháp.
- Từ "Mở trong sổ" ở Việc cần làm: địa chỉ thêm `&mo=ps|booking|viec`; sổ tô đúng chuyến, mở luôn hộp phụ phí hoặc khung đối chiếu booking, có "Về Việc cần làm". Việc vừa xong hay chuyến không còn thì thanh đó nói rõ.
- Từ nút mở đúng chỗ của Hỏi đáp (HOI-LAM-01 mục 4): địa chỉ có `&month=` và `&chuyen=<mã>%2C<mã>` (tối đa 20 mã chuyến web) hay `&cont=<số>`. Sổ mở đúng tháng, dải lọc trên bảng ghi "N chuyến Hỏi đáp chỉ tới", các chuyến đó tô; nút bỏ lọc xóa `chuyen` khỏi địa chỉ. Chuyến đã xóa hết thì dải báo "Sổ này không còn chuyến Hỏi đáp chỉ tới". Có trong test trình duyệt (`test-so-khach-v7-tim-cont-browser.js`).
- Sửa một ô: bấm vào ô. Việc khác với chuyến: nút cuối dòng.
- Đổi tháng: bấm ô tháng trên dải tháng; tháng ghi vào địa chỉ nên F5 vẫn ở tháng đó. Đầu tháng còn thấy thì trang đứng yên; đang cuộn giữa tháng thì cuộn về đầu tháng mới.

## Ảnh chụp giao diện

```json
{
  "page": "so-khach-v7-live.html",
  "viewports": [[1280, 560]],
  "states": [
    {"name": "1-mo-so", "note": "mở sổ giả: tháng hiện tại có chín chuyến, chuyến nào cũng có phụ phí",
     "steps": [{"waitFor": ".entry-open"}, {"waitFor": ".trip-list tr[data-row=\"trip-3\"]"}]},
    {"name": "2-thang-truoc", "note": "bấm viên tháng trước: thấy các chuyến của tháng đó",
     "steps": [{"click": "a.month-chip:not(.on)"}, {"waitFor": ".trip-list tr[data-row=\"trip-1\"]"},
               {"waitFor": ".trip-list tr[data-row=\"trip-2\"]"}]},
    {"name": "3-phieu-thu-xem-lai", "note": "ghi phiếu thu tới bước Xem lại: thấy còn nợ trước và sau ngay trên nút",
     "steps": [{"click": ".entry-open"}, {"fill": [".receipt-amount", "2500000"]}, {"click": ".entry-next"}, {"waitFor": ".receipt-save"}]},
    {"name": "4-ghi-phieu-thu", "note": "ghi phiếu xong: băng báo đã ghi, phiếu vào danh sách phiếu của tháng",
     "steps": [{"click": ".entry-open"}, {"fill": [".receipt-amount", "2500000"]}, {"click": ".entry-next"},
               {"click": ".receipt-save"}, {"waitFor": ".saved-strip:has-text(\"Đã ghi phiếu PH-06\")"}, {"waitFor": ".pay-list"}]},
    {"name": "5-can-xu-ly", "note": "tháng trước, bấm Cần xử lý: còn chuyến có phụ phí cần xem và chuyến thiếu giá, dòng tổng ẩn",
     "steps": [{"click": "a.month-chip:not(.on)"}, {"click": ".todo-filter"}, {"waitFor": ".trip-card.is-todo tr[data-row=\"trip-4\"]"}]},
    {"name": "6-dien-gia", "note": "gõ giá cho chuyến thiếu giá rồi Enter: báo đã đủ giá của tháng",
     "steps": [{"click": "a.month-chip:not(.on)"}, {"click": ".todo-filter"}, {"click": "tr[data-row=\"trip-4\"] td.unit-price"},
               {"fill": ["tr[data-row=\"trip-4\"] td.unit-price input", "14000000"]}, {"press": "Enter"}, {"waitFor": "text=Đã đủ giá tháng"}]},
    {"name": "7-hoi-phi", "note": "tháng trước, bấm dấu góc ô Khác: hộp trả lời mở ngay dưới ô",
     "steps": [{"click": "a.month-chip:not(.on)"}, {"click": "tr[data-row=\"trip-2\"] .ps-mark"}, {"waitFor": ".ps-pop:visible"}]},
    {"name": "8-hoi-phi-dong", "note": "Esc đóng hộp: tiêu điểm về ô Khác của chuyến",
     "steps": [{"click": "a.month-chip:not(.on)"}, {"click": "tr[data-row=\"trip-2\"] .ps-mark"}, {"waitFor": ".ps-pop:visible"},
               {"press": "Escape"}, {"waitFor": "tr[data-row=\"trip-2\"] td.fee-other:focus-within, tr[data-row=\"trip-2\"] td.fee-other:focus"}]},
    {"name": "9-xoa-phi-hoi", "note": "chọn cả cột Khác rồi Delete: một hộp hỏi, ghi số khoản, tổng và từng chuyến",
     "steps": [{"click": "tr[data-row=\"trip-11\"] td.fee-other"}, {"press": "Escape"}, {"focus": "tr[data-row=\"trip-11\"] td.fee-other"},
               {"press": "Shift+ArrowDown"}, {"press": "Shift+ArrowDown"}, {"press": "Shift+ArrowDown"}, {"press": "Shift+ArrowDown"},
               {"press": "Shift+ArrowDown"}, {"press": "Shift+ArrowDown"}, {"press": "Shift+ArrowDown"}, {"press": "Delete"},
               {"waitFor": ".fee-confirm:has-text(\"Xóa 8 khoản\")"}]},
    {"name": "10-xoa-phi-lich-su", "note": "xóa tám khoản: Lịch sử một dòng, mở ra thấy đủ tám chuyến",
     "steps": [{"click": "tr[data-row=\"trip-11\"] td.fee-other"}, {"press": "Escape"}, {"focus": "tr[data-row=\"trip-11\"] td.fee-other"},
               {"press": "Shift+ArrowDown"}, {"press": "Shift+ArrowDown"}, {"press": "Shift+ArrowDown"}, {"press": "Shift+ArrowDown"},
               {"press": "Shift+ArrowDown"}, {"press": "Shift+ArrowDown"}, {"press": "Shift+ArrowDown"}, {"press": "Delete"},
               {"click": ".fee-confirm button:has-text(\"Xóa 8 khoản\")"}, {"waitFor": "tr[data-row=\"trip-18\"] td.fee-other:not(:has(.fee-sum))"},
               {"click": ".page-more > summary"}, {"click": ".history-toggle"}, {"click": "#history-panel .cn-rest > summary"},
               {"waitFor": "#history-panel .cn-rest li >> nth=7"}]},
    {"name": "11-xem-ca-phieu", "note": "tháng trước năm phiếu thu: bấm Xem cả 5 phiếu, đủ năm phiếu đứng một cột",
     "steps": [{"click": "a.month-chip:not(.on)"}, {"click": ".pay-fold:has-text(\"Xem cả 5 phiếu\")"}, {"waitFor": ".pay-kept .pay-row:first-child"}]},
    {"name": "12-giay-nho", "note": "thêm một giấy nhớ của khách: tờ mới đứng đầu, tờ dư gom vào nút còn 1",
     "steps": [{"click": ".pin-add"}, {"fill": [".pin-box textarea", "Hỏi lại giá tuyến mới"]}, {"click": ".pin-save"},
               {"waitFor": ".pin-board .pin-note:has-text(\"Hỏi lại giá tuyến mới\")"}, {"waitFor": ".pin-more"}]},
    {"name": "13-anh-giay-nho", "note": "mở tờ có ảnh rồi xem ảnh lớn",
     "steps": [{"click": ".pin-note:has(.pin-thumb)"}, {"click": ".pin-photo-open"}, {"waitFor": ".pin-view.is-tall"}]}
  ]
}
```

## Chỗ hay lừa

- Bộ lọc "Cần xử lý" ẩn dòng bằng CSS: dòng ẩn vẫn còn trong DOM, đếm dòng đang thấy bằng `offsetHeight` hay `:visible`. Chuyến vừa làm xong rời danh sách ở lần vẽ kế tiếp.
- Khung ghi chú `.note-box` nằm ngoài `#app`: tìm từ `page`, không tìm trong `#app`. `.is-todo`, `.todo-row` nghĩa là "đang lọc", "hàng được hiện", dùng cho cả hai bộ lọc.
- Chữ "tháng này" của viên tháng do CSS vẽ (`::after`), `innerText` chỉ có "T12"; ô ngày có cả năm trong `textContent` dù chỉ thấy dd/mm.
- Đổi bề rộng cửa sổ qua 760, 1100 hay 1600px thì sổ vẽ lại sau một nhịp: đo xong phải chờ, đừng đo ngay sau khi đổi cỡ.
- Sửa file nguồn của Sổ khách mà chưa chạy `node scripts/build-so-khach-pack.js` thì bản thử vẫn lái gói cũ.
- Bản thử chỉ có lệnh ghi phiếu thu, sửa đơn giá và xóa phụ phí; mọi lệnh sửa khác (thêm phụ phí, điều chỉnh) trả câu "Bản thử không có dữ liệu cho mục này." Kiểm các lệnh đó bằng test trình duyệt của việc tương ứng.
- Phiếu thu trong bản thử trừ nợ đúng tháng của ngày thu, không phân bổ theo nợ cũ trước như máy chủ. Đừng lấy số nợ sau khi ghi phiếu ở bản thử làm bằng chứng cho luật phân bổ; luật đó kiểm bằng harness PostgreSQL.
- Tháng trong dữ liệu giả là tháng trước và tháng hiện tại theo ngày chạy lệnh; chỉ tới ô tháng bằng `.month-chip:not(.on)`, không ghi cứng tháng.
- Chrome thật có thanh cuộn dọc 15px mà trình duyệt không giao diện không vẽ: đổi bố cục bảng thì đo thêm ở khung rộng 1265.
- Nút hình trên thanh chuyến và ⋯ của dòng, của phiếu không có khung khi đứng yên: tìm bằng `aria-label`, đừng chờ thấy khung. Bề rộng cột chia theo chữ và số của tháng đang xem (`so-khach-v7-chia-cot.js`), phông trên CI (DejaVu) rộng hơn Segoe UI nên đừng ghi cứng số px.
- Trang tự cập nhật mỗi 60 giây và có luồng "ai đang xem". Trong bản thử luồng "ai đang xem" bị làm câm, còn lượt tự cập nhật chỉ đọc lại dữ liệu giả.
