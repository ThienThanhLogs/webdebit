# Sổ khách

Sổ công nợ của một khách: chuyến theo tháng, phiếu thu, nợ cuối tháng. Màn chính của web. Trang `so-khach-v7-live.html` nạp gói sinh `so-khach-v7-pack.js`/`.css`; test là các file `test-so-khach-v7-*-browser.js`. Ghi giá, phiếu thu từ Sheet sổ nợ và Bảng chi tiết gỡ 11/12/2026 ([spec gỡ mã theo Sheet](../../../../specs/go-ma-theo-sheet-so-no.md)).

## Có gì

- Chọn khách: ô tìm theo tên khách, mặt hàng hoặc số cont (đúng tên trước, rồi đầu tên, đầu từ, giữa tên); dòng đếm dưới ô nói cả số container tìm thấy ("Tìm thấy 1 container" khi chỉ khớp số cont, "đang tìm số cont" khi chờ máy chủ); nút đổi khách trên tiêu đề, dòng nhỏ dưới tên là mặt hàng của sổ (chưa gán hay sầu riêng thiếu cảng/bộ thì chữ nâu).
- Trang khách chỉ có Sổ, không có thanh thẻ (BO-THE-KHACH-01); link cũ còn `the=` vẫn mở Sổ.
- Đầu trang: "Còn nợ hiện tại" của cả sổ cạnh tên khách, là số to nhất màn (22px, số cuối tháng 18px); menu ⋯ chỉ còn "Lịch sử sổ này" và ẩn, hiện con trỏ, đóng khi bấm Esc, bấm ra ngoài hay đổi tháng (SO-GON-08 mục 26). Khối tháng ghi "Còn nợ cuối T…".
- Câu báo thiếu đơn giá (`?loc=thieu-gia` hoặc bấm "n chưa giá"): nói cho tháng đang xem, nêu tháng khác còn và có nút mở; đếm cả dòng sổ gốc. "Đến dòng tiếp" đi qua các tháng.
- Phụ phí phát sinh ở ô Khác (PS-O-KHAC-01): dấu tam giác cam ở góc ô, số trong ô là số sổ đang tính; sổ chưa có số thì số của bảng chi phí hiện chữ nhạt, không nằm trong dòng Cộng; rê chuột hiện câu ngắn, bấm ô mở hộp trả lời, tiêu điểm ở chính hộp (nút chính mở Chi tiết phụ phí, nút kia chỉ ghi Lịch sử); "Xem danh sách" trên thanh việc trả lời từng dòng trong một bảng (điện thoại: mỗi dòng một thẻ, câu hỏi một dòng riêng, hai nút ở dưới); đã trả lời Không tính khách thì ô ghi "không tính". Test trình duyệt: `test-so-khach-v7-ps-browser.js`.
- Khác Sheet: nhãn dưới số container (Đối soát: cột Cần xử lý) chính là nút mở khung đối chiếu: "Booking đổi", "Tuyến đổi" chữ xanh khi chỉ đổi thông tin (câu "tiền không đổi" ở chú thích), "Khác ngày", "Khác số cont" chữ vàng nâu khi cần chọn và đúng ô đang khác có nền vàng, không tô cả dòng. Khung có nút "Đóng" (`.sheet-detail-close`), đóng xong tiêu điểm về nhãn. Điện thoại ghi cùng chữ dưới số container (`.ph-khac`). Test trình duyệt của ba mục trên: `test-so-khach-v7-doi-soat-browser.js`.
- Dải tháng theo năm; tháng đang xem là thẻ trắng nối với khối bên dưới, tháng khác chỉ là chữ (rê chuột hiện thẻ), tháng không dữ liệu là chữ mờ.
- Bảng chuyến của tháng: sửa tại ô số cont, hãng tàu, ngày chuyến, nơi đi, nơi đến, đơn giá; ô phụ phí mở chi tiết từng khoản; nút việc với từng chuyến; ô chọn nhiều chuyến.
- Cột Consignee (CONSIGNEE-01) chỉ ở sổ có mã trong `CONSIGNEE_BOOKS` (`web/v7_consignee.py`): ngay sau Shipper, chỉ xem, chữ lấy từ cột CONSIGNEE của file booking cho chuyến web ghép chắc; sổ gốc và dòng Sheet để trống. Debit note v4 của sổ đó cũng có cột này. Test trình duyệt: `test-so-khach-v7-consignee-browser.js`.
- Cột Cước tàu (COT-CUOC-TAU-01) chỉ ở sổ đã thêm nó bằng nút Thêm cột phí: đứng cố định ngay sau cột giá, cột giá lúc này tên "Giá trọn gói", hai cột cùng nền xanh chữ nhạt, rồi tới DV hải quan (máy tính, chỉ xem) và Nội địa (gõ được, không đổi nợ); các cột nền vàng cộng VAT ra Thành tiền. Gõ Cước tàu số dương, máy ghi số âm; chuyến có giá mà thiếu cước tàu thì ô ghi "chưa nhập", Thành tiền chữ cam. Sổ này ẩn cột chung trống cả ở tháng hiện tại, bỏ cột Shipper khi tháng đang xem chỉ một shipper, ở khung 1265 chưa cuộn đã thấy trọn ô Cước tàu, cuộn ngang thì Số container đứng yên. Dòng sổ gốc cũng gõ được Nội địa. Cột Cước tàu trả hộ (CUOC-TAU-TRA-HO-01: công ty trả thay khách rồi thu lại) cộng vào Thành tiền, không chịu VAT, và ẩn khi tháng không có container nào được trả hộ. Debit note của sổ này (DEBIT-NOTE-07) in DV hải quan, Nội địa như mọi cột cộng vào tổng, chỉ cước tàu chữ xám không cộng, không có bảy cột phí trống; tiêu đề hộp nhắc số chuyến chưa nhập cước tàu. Sổ có mã trong `VESSEL_BOOKS` (`web/v7_consignee.py`, DEBIT-NOTE-08): debit note có Vessel, ETD, ETA từ file booking thay Line và Shipper, mỗi container một dòng, tiêu đề hộp nhắc số chuyến chưa đủ tên tàu, ETD, ETA. Test trình duyệt: `test-so-khach-v7-cuoc-tau-browser.js`.
- Thanh "Chuyến trong tháng · N" (THANH-CHUYEN-01): nút nào cũng chỉ là hình, tìm bằng `aria-label`, chú thích `data-tip` hiện ở `#tip` khi rê chuột. Từ trái sang: Đối soát | Chi tiết, con mắt ("Hiện N cột phí trống", `aria-pressed`), chỗ của công thức, Thêm cột phí, Bảng giá, VAT (nền xanh là đang tính), vạch, Làm mới từ Sheet, Debit note. Đổi trạng thái nào nút và bảng cũng đứng yên. Điện thoại còn Bảng giá, Làm mới, Debit note.
- Hai kiểu bảng chuyến (SO-DOI-SOAT-01): nút "Đối soát" còn container, hãng tàu, ngày, tuyến, Thành tiền; "Chi tiết" là bảng có giá, phụ phí, VAT. Máy tính mở Chi tiết, cửa sổ 761–1100px mở Đối soát, điện thoại không có nút. Ở Đối soát mỗi việc còn thiếu của chuyến là một nhãn ở cột "Cần xử lý" sát trước Thành tiền (GOT-HINH-THUC-01), cột Thành tiền chỉ còn con số: "chưa giá", "thiếu cước" bấm là về Chi tiết đúng ô; phụ phí ghi lý do ("phí chưa tính", "khác loại phí, tổng đúng"…), bấm là hộp trả lời mở ngay đó, đóng hộp vẫn ở Đối soát và tiêu điểm về nhãn. Cửa sổ tới 1100px: danh sách phiếu thu gọn sẵn, bấm "4 phiếu ▾" để mở. Xem tháng khác thì cuối dải tháng có nút "Tháng này". Test: `test-so-khach-v7-kieu-bang-browser.js`.
- Kiểu ô và dòng: tích một dòng thì cả dòng một nền, kể cả ở cột ghim; dòng "Điều chỉnh cả tháng" có số cùng kiểu và thẳng cột với tiền chuyến, luôn thấy khi bảng cuộn ngang; điện thoại thì dòng đó không có ô tích, ⋯ đứng trước số. Nhãn là chữ, không viên; nhãn bấm được có gạch chân, nhãn chỉ để đọc thì không. Mọi dòng chuyến cao 35px dù có nhãn hay không. Chuyến chưa trừ cước tàu: Thành tiền ghi "tạm" trước số, chữ thường màu vàng nâu; dòng Phát sinh đầu tháng có "2 thiếu cước", bấm là tới ô Cước tàu. Test: `test-so-khach-v7-kieu-o-browser.js`, `test-so-khach-v7-kieu-bang-browser.js`.
- Công thức của ô (CONG-THUC-O-01): bấm ô Thành tiền, VAT 8% hay DV hải quan của một chuyến thì giữa thanh bảng chuyến hiện "ƒx" với tên và số từng khoản (cửa sổ từ 1100px trở xuống: thả xuống, đè tiêu đề cột), ô nguồn cùng hàng viền cùng màu với số; mũi tên lên xuống đổi theo ô, Esc đóng; dòng sổ gốc có Thành tiền ghi riêng thì hiện "Số ghi sẵn, không cộng từ các ô". Điện thoại không có, dùng khung chi tiết chuyến.
- Dòng cộng cuối bảng chuyến: chữ "Cộng" sát tổng từng cột tiền, không chứa nút; "+ Điều chỉnh cả tháng" ở dòng riêng ngay trên (điện thoại: "Cộng tháng", không có nút). Tháng một chuyến vẫn có dòng này.
- Ghi phiếu thu: ngày trả, hình thức, số tiền, ghi chú, ảnh chuyển khoản; bước Xem lại rồi mới Ghi phiếu. Ngày trả khác tháng đang xem thì dưới ô ngày ghi "Phiếu vào T…, đang xem T…". Đóng khung khi đã gõ thì nháp còn, mở lại có dòng "Nháp chưa ghi" và nút "Xóa nháp" (xóa cả ảnh đã chọn); tải lại trang thì mất nháp (`test-so-khach-v7-entry-browser.js`). Ghi xong trang cuộn tới băng "Đã ghi phiếu…": thấy trọn câu và nút "Hủy phiếu vừa ghi" ở mọi cỡ màn. Còn có chia cho nhiều sổ và dán nhiều phiếu.
- Bảng rộng hơn khung (SO-GON-08 mục 31): chưa cuộn thì mép cột Thành tiền ghim trùng mép một cột; cuộn dở thì số bị che một phần hiện "…", cuộn tới đủ ô thì số hiện lại; Tab tới ô nào thì bảng tự cuộn cho thấy đủ ô đó. Không được thấy nửa con số. Test trình duyệt `test-so-khach-v7-cot-ghim-browser.js`.
- Khối "Khách trả trong tháng" (SO-GON-08 mục 25): nút "+ Ghi phiếu thu" ngay sau tiêu đề; mỗi phiếu một dòng dưới tiêu đề Ngày thu, Hình thức, Số tiền, Ghi chú, Trừ nợ vào tháng. Hình thức hiện viết thường ("Thu tiền"), giá trị lưu vẫn viết hoa. Bấm ô ngày, hình thức, ghi chú để sửa; ghi chú dài cắt "…", rê chuột, Tab tới hoặc chạm thấy đủ; cuối dòng có kẹp giấy (lối duy nhất tới ảnh chứng từ) rồi ⋯ cho việc khác ("Thêm ghi chú", "Hủy phiếu…"). Phiếu cấn trừ có đường sang sổ bên kia ở cột Ghi chú; phiếu sổ gốc có ngày khác tháng ghi "kỳ ghi sổ T…", ngày nghi đảo thì có câu hỏi, web không tự đổi; khoản đã sửa ngày (NGAY-THU-GOC-01, chưa có nút trên màn) hiện ngày mới, hết câu hỏi, rê chuột ô ngày thấy sổ gốc ghi gì. Cửa sổ 800–1100px (kiểm thử 18/12/2026): khối không còn bề ngang tối thiểu 760px, ghi chú co lại nên thấy đủ cột trừ nợ, kẹp giấy và ⋯ không cần kéo ngang; hẹp hơn mà vẫn không vừa thì khung phiếu tự cuộn ngang. Điện thoại: mỗi phiếu hai ba dòng chữ, không có tiêu đề cột, ghi chú hiện đủ. Tháng chưa có phiếu: tiêu đề ghi "· chưa có phiếu", dưới chỉ còn dòng phiếu đã hủy nếu có.
- Tháng cũ sửa được mọi ô như tháng này, không có ổ khóa hay câu hỏi mở khóa (BO-KHOA-THANG-01); khác một chỗ: tháng cũ ẩn cột phụ phí trống, có nút con mắt "Hiện N cột phí trống"; bấm rồi thì tháng nào cũng theo tới khi tải lại trang. Dữ liệu giả để tháng trước ở trạng thái khóa với máy để kiểm đúng chỗ này.
- Theo tháng: debit note, điều chỉnh cả tháng (thêm; ⋯ của dòng: sửa số/ghi chú, xóa).
- Trên bảng chuyến (cửa sổ hẹp thì cả nút xuống dòng, không bẻ chữ trong nút): thêm cột phí, bảng giá, VAT (chữ trên nút nói tháng đang xem có tính VAT không), làm mới.
- Lịch sử của sổ và ai đang xem.
- Ô tiền theo `CHUAN-GIAO-DIEN-01`: chưa có số là `—`, số âm `−` (chép sang Excel vẫn ra "-"), Còn nợ bằng 0 hiện `0` chữ nhạt (đầu sổ, cuối tháng); Phát sinh, Khách trả bằng 0 ở dải tháng không có dấu `+`, `−`. Khoản lệch, khoản điều chỉnh có `+`; khoản chưa tính ở ô Khác nhạt, không `+`.
- Hộp thoại theo ba loại: hộp hỏi (xóa/hủy dòng, hỏi lại phụ phí, xác nhận cấn trừ) bấm nền không làm gì, Esc là Thôi, xác nhận cấn trừ đặt tiêu điểm ở "Thôi"; hộp nhập (bảng giá, VAT 8%) bấm nền không làm gì; VAT Đóng hay Esc giữ lựa chọn chưa lưu, mở lại có "Nháp chưa ghi" và "Xóa nháp"; hộp xem (debit note, khung chi tiết điện thoại) bấm nền là Đóng. Test: `test-so-khach-v7-vat-browser.js` (nháp VAT), `test-so-khach-v7-edit-browser.js` (hộp hỏi xóa dòng), `test-so-khach-v7-offset-browser.js`, `test-so-khach-v7-phone-browser.js`.

- Điện thoại (tới 760px): bảng chuyến ba cột, bấm hàng mở khung chi tiết, chỉ để xem; nút "Đóng" có chữ, Esc và bấm phần tối cũng đóng. Mọi trạng thái của hàng (Chưa có giá, Chờ duyệt, Khác ngày, Chưa trừ cước tàu, Phí chưa tính…) là chữ nhỏ dưới số container (`.ph-why`), cột Thành tiền chỉ có số hoặc "—", khung chi tiết mỗi việc một dòng cam dưới Thành tiền. Có cont cần xem phụ phí thì nút "Xem" mở lần lượt từng cont, ô đếm ghi "Cần xem 1/3". Test: `test-so-khach-v7-phone-browser.js`, `test-so-khach-v7-ps-browser.js`.
- Menu điện thoại (mọi trang): ☰ mở menu, Tìm kiếm đứng đầu, kết quả ngay dưới; bấm phần tối bên cạnh là đóng.

## Vào bằng đường nào

- Menu trái, mục Sổ khách, rồi chọn khách; hoặc `/so-khach-v7-live.html?customer=<mã sổ>`.
- Từ trang khác có link sang sổ: Tổng quan, Công nợ theo tháng, Bảng thu, Báo cáo tháng, Lịch sử ghi sổ (Mở sổ), Khách, Máy chạy.
- Ghi phiếu thu: nút "+ Ghi phiếu thu" trong khối "Khách trả trong tháng" của tháng đang xem. Khung cũng tự mở, điền sẵn ngày, số tiền, ghi chú khi tới từ Thu chi (PHIEU-WEB-01 mục 4) hay từ nút "Mở sổ để ghi" của phiếu thu nháp ở Hỏi đáp (HOI-LAM-01 mục 1; dòng ghi chú "Điền sẵn từ Hỏi đáp (bot soạn, chưa ghi)…"; phiếu không có ngày thì ô ngày trống): địa chỉ có `&ghi-phieu=1`, nháp ở `sessionStorage` dùng một lần, sống 15 phút, chỉ cho đúng sổ. Chưa gửi lệnh nào: người tự bấm Xem lại, Ghi. Có trong test trình duyệt (`test-so-khach-v7-paste-receipts-browser.js`), kịch bản chụp không dựng được nháp.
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
    {"name": "1-mo-so", "note": "mở sổ giả: tháng hiện tại có một chuyến",
     "steps": [{"waitFor": ".entry-open"}, {"waitFor": ".trip-list tr[data-row=\"trip-3\"]"}]},
    {"name": "2-thang-truoc", "note": "bấm ô tháng trước: thấy hai chuyến của tháng đó",
     "steps": [{"click": "a.month-chip:not(.on)"}, {"waitFor": ".trip-list tr[data-row=\"trip-1\"]"},
               {"waitFor": ".trip-list tr[data-row=\"trip-2\"]"}]},
    {"name": "3-phieu-thu-xem-lai", "note": "ghi phiếu thu tới bước Xem lại: thấy tổng còn nợ trước và sau",
     "steps": [{"click": ".entry-open"}, {"click": ".entry-today"}, {"fill": [".receipt-amount", "2500000"]}, {"click": ".entry-next"},
               {"waitFor": ".receipt-save"}]},
    {"name": "4-ghi-phieu-thu", "note": "ghi phiếu xong: dải báo đã ghi, phiếu vào Khách trả trong tháng",
     "steps": [{"click": ".entry-open"}, {"click": ".entry-today"}, {"fill": [".receipt-amount", "2500000"]}, {"click": ".entry-next"},
               {"click": ".receipt-save"}, {"waitFor": ".saved-strip:has-text(\"Đã ghi phiếu PH-03\")"}, {"waitFor": ".pay-list"}]},
    {"name": "5-doi-soat-hoi-phi", "note": "tháng trước, kiểu Đối soát: nhãn nói lý do cạnh Thành tiền, bấm nhãn thì hộp trả lời mở ngay đó",
     "steps": [{"click": "a.month-chip:not(.on)"}, {"click": "[data-recon=\"true\"]"}, {"click": ".trip-todo[data-ps-row]"}, {"waitFor": ".ps-pop:visible"}]},
    {"name": "6-doi-soat-dong-hop", "note": "Esc đóng hộp: vẫn Đối soát, tiêu điểm về nhãn",
     "steps": [{"click": "a.month-chip:not(.on)"}, {"click": "[data-recon=\"true\"]"}, {"click": ".trip-todo[data-ps-row]"}, {"waitFor": ".ps-pop:visible"},
               {"press": "Escape"}, {"waitFor": ".is-recon .trip-todo[data-ps-row]:focus"}]}
  ]
}
```

## Chỗ hay lừa

- Nhãn việc `.trip-todo` chỉ có ở Đối soát; ở Chi tiết và trong lúc tìm dòng theo phụ phí thì tìm `.ps-mark` (dấu góc ô Khác). Cả hai mang cùng `data-ps-row`.
- Sửa file nguồn của Sổ khách mà chưa chạy `node scripts/build-so-khach-pack.js` thì bản thử vẫn lái gói cũ.
- Bản thử chỉ có lệnh ghi phiếu thu và sửa đơn giá; mọi lệnh sửa khác (phụ phí, điều chỉnh) trả câu "Bản thử không có dữ liệu cho mục này." Kiểm các lệnh đó bằng test trình duyệt của việc tương ứng.
- Phiếu thu trong bản thử trừ nợ đúng tháng của ngày thu, không phân bổ theo nợ cũ trước như máy chủ. Đừng lấy số nợ sau khi ghi phiếu ở bản thử làm bằng chứng cho luật phân bổ; luật đó kiểm bằng harness PostgreSQL.
- Tháng trong dữ liệu giả là tháng trước và tháng hiện tại theo ngày chạy lệnh; chỉ tới ô tháng bằng `.month-chip:not(.on)`, không ghi cứng tháng.
- Chrome thật có thanh cuộn dọc 15px mà trình duyệt không giao diện không vẽ: đổi bố cục bảng thì đo thêm ở khung rộng 1265.
- Nút phụ (biểu tượng trên thanh chuyến, ⋯ của trang/dòng/phiếu, "+ Điều chỉnh cả tháng") không có khung khi đứng yên, rê chuột hoặc Tab tới mới hiện (SO-GON-08 gói 8): tìm nút bằng chữ hoặc `aria-label`, đừng chờ thấy khung. Cột Đơn giá rộng 116px; sổ có bảng giá ít nhất 136px, đo chữ số hàng chục triệu kèm "≠ bảng" theo phông thật (DejaVu trên CI rộng hơn).
- Trang tự cập nhật mỗi 60 giây và có luồng "ai đang xem". Trong bản thử luồng "ai đang xem" bị làm câm, còn lượt tự cập nhật chỉ đọc lại dữ liệu giả.
