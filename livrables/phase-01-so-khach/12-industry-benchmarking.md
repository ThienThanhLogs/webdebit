# 12 · Industry Benchmarking: Sổ khách

Phase 01, ngày 19/12/2026. Xem 11 sản phẩm giải các bài toán giống Sổ khách như thế nào. Đi cùng [13 · Design Pattern Matrix](13-design-pattern-matrix.md) và một bảng hình tham khảo. Nối tiếp [Phase 00B](../phase-00-so-khach/11-simplification-proposal.md) và sáu quyết định ở [SK-PHASE-00B](../../docs/decisions/sk-phase-00b.md).

Chưa sửa code, CSS hay dữ liệu. Chưa thiết kế giao diện. Không có dữ liệu thật của HTH được gửi ra ngoài; mọi số tiền trong ví dụ là giả.

| Nhãn | Nghĩa |
|---|---|
| **[Q]** Quan sát trực tiếp | Tôi mở và bấm thử sản phẩm hoặc ví dụ đang chạy, bằng trình duyệt chạy ẩn |
| **[Đ]** Tài liệu đã đọc | Trang trợ giúp hoặc hướng dẫn thiết kế chính thức. Ảnh trong đó do chính hãng chụp |
| **[S]** Suy luận | Tôi rút ra, không có nguồn nào nói thẳng như vậy |

Mã như `02a` là số hình trên bảng hình. Nguồn của cả 42 hình ở [mục 8](#8-nguồn-của-từng-hình).

## 1. Kết luận

1. **HTH không kém về độ dày dữ liệu.** Dòng chuyến cao 35px. Mercury 50px, ví dụ tài chính của AG Grid 42px, mức mặc định của Carbon 40px. Bóp dòng thêm nữa không phải hướng đi.
2. **Chỗ HTH khác các sản phẩm gọn là số màu.** Trên màn 1920 cả hai cùng có 7 cỡ chữ, nhưng HTH dùng 12 màu chữ, Mercury 7 (đo lại ở [14](../phase-02-so-khach/14-visual-design-benchmarking.md#2-đã-xem-tới-đâu)). Ở Mercury màu chỉ xuất hiện khi có nghĩa: tiền vào, quá hạn, hỏng.
3. **Ba trục luôn tách nhau:** đang xem cái gì, hiện những cột nào, làm gì với dữ liệu. Không sản phẩm nào trong nhóm trộn chúng vào một nút. Điều này ủng hộ lựa chọn ở Q18.
4. **Số trước và số sau nằm ngay trong hộp, đổi theo lúc gõ.** Stripe làm đúng như vậy khi sửa số dư của khách. Đây là mẫu sát nhất cho Q17 và Q11.
5. **Việc chờ được đếm riêng từng loại.** Ramp còn tách "chờ tôi" khỏi "chờ người khác". Đây là mẫu cho Q16.
6. **Chọn nhiều dòng thì không có câu trả lời chung.** Ô tích thường trực, bấm số dòng và ô tích hiện khi cần đều có sản phẩm lớn dùng. Phải thử với người nhập mới biết, đúng như Q19 đã chốt.

Ba hướng nhìn rút ra để chọn Art Direction nằm ở [13 mục 5](13-design-pattern-matrix.md#5-cơ-sở-chọn-art-direction).

## 2. Đã xem tới đâu

| Sản phẩm | Quan sát trực tiếp | Tài liệu đã đọc | Không làm được |
|---|---|---|---|
| **Mercury** | Demo chính thức, dữ liệu giả: giao dịch, hóa đơn, chi trả, việc chờ, tài khoản, ở 1920, 1440, 1265 và 390px | Hai bài giới thiệu trang giao dịch | Không thấy màn lọc không ra kết quả |
| **Stripe** | Bốn khối thật trong trang tài liệu: thanh toán, chi tiết, rút tiền, số dư | Trang khách, sổ điều chỉnh số dư, hướng dẫn thiết kế app | Dashboard đầy đủ cần tài khoản |
| **AG Grid** | Chín ví dụ: số dòng, sửa loạt, kiểm lỗi, tổng vùng chọn, ghim cột, bảng trống, tài chính | Mười một trang tài liệu | – |
| **SAP** | Bảy ví dụ UI5 đang chạy | Chỉ đọc tóm tắt tìm kiếm của hướng dẫn Fiori | Trang hướng dẫn Fiori từ chối truy cập, tôi không tìm cách vượt |
| **IBM Carbon** | Ba ví dụ bảng và một ví dụ thông báo trong Storybook | Bảng, thông báo, trạng thái, màn trống, chữ, thao tác chung | – |
| **Linear** | Không | Tạo và chọn việc, cách hiện, hàng chờ xử lý, hộp thư | Cần tài khoản |
| **Attio** | Không | Bảng, trang một đối tượng | Cần tài khoản |
| **Airtable** | Không | Bảng lưới, thao tác dòng, thao tác cột | Cần tài khoản |
| **Ramp** | Không | Chi trả, duyệt giao dịch, kế toán, bộ lọc | Cần tài khoản |
| **Xero** | Không | Ba bài blog sản phẩm về trang khách và hạn mức nợ | Cần tài khoản. Ảnh từ 2018 đến 2023, bản hiện nay có thể khác |
| **QuickBooks** | Không | Bài trợ giúp ghi tiền khách trả | Bản dùng thử hiện màn kiểm người máy, tôi dừng lại. Không có ảnh |

Như vậy năm sản phẩm được mở và bấm thử, sáu chỉ đọc tài liệu. Nhận xét về thao tác của sáu sản phẩm sau dựa trên lời hãng kể, chưa kiểm được.

## 3. Mười tám nhóm

### 01 · Đầu trang tài khoản khách

- **Vấn đề.** Mở sổ ra phải biết ngay đang ở khách nào, nợ bao nhiêu, và cửa vào việc hiếm ở đâu.
- **Đã xem.** Xero `01a` [Đ]: tên, liên hệ, rồi "Invoices owed to you". Bấm số nợ thì danh sách lọc còn hóa đơn chưa trả. Stripe `01b` [Đ]: trái là khách, phải là tiền; mọi lệnh cho khách gom vào một nút. SAP `01c` [Q]: cuộn xuống thì phần mô tả thu lại, còn tên và nút.
- **Ưu.** Số nợ vừa là câu trả lời vừa là lối vào chi tiết. Mô tả không chiếm chỗ khi đã cuộn.
- **Đánh đổi.** Đầu trang cao ở lúc mới mở. Stripe chia hai cột nên bảng thanh toán hẹp.
- **Áp vào HTH.** Giữ tên, mặt hàng, "Còn nợ hiện tại". Menu ⋯ nhận Bảng giá và cấu hình VAT (Q8). Đáng cân nhắc: bấm số nợ thì tới kỳ cũ nhất còn nợ.
- **Không học.** Chia hai cột: bảng chuyến cần hết bề ngang. Khối thông tin liên hệ: người nhập không dùng tới ở màn này.

### 02 · Tóm tắt tài chính

- **Vấn đề.** Bốn con số của tháng phải đọc được như một phép cộng.
- **Đã xem.** Mercury `02a` [Q]: ba số một hàng, nhãn nhỏ, số lớn, không khung, thu gọn được. Mercury `02b` [Q]: tiền đi kèm số hóa đơn, chỉ "Overdue" có màu. `02c` [Q]: số bằng 0 chuyển xám.
- **Ưu.** Mắt tới số trước, nhãn sau. Số 0 vẫn có mặt mà không tranh chỗ.
- **Đánh đổi.** Xếp ngang tiết kiệm chiều cao nhưng mất dạng phép tính. Viết gọn "$39K" nhanh đọc mà không đối chiếu được.
- **Áp vào HTH.** Học cách làm nhẹ số 0 và cách ghi tiền kèm số lượng có đơn vị.
- **Không học.** Xếp bốn số thành dải ngang: người dùng đã xem và loại ngày 16/12 ([SO-GON-08](../../docs/decisions/so-gon-08.md) mục 24). Không viết gọn tiền: kế toán cần đúng từng đồng.

### 03 · Đổi kỳ

- **Vấn đề.** Người nhập đi lại giữa các tháng, và cần biết tháng nào còn việc.
- **Đã xem.** Mercury `03a` [Q]: lưới 12 tháng nằm sau nút Filters, khoảng đang chọn tô liền. Xero [Đ]: lọc theo ngày.
- **Ưu.** Lưới tháng chọn nhanh hơn gõ ngày.
- **Đánh đổi.** Phải mở ra mới thấy. Không nói tháng nào có việc.
- **Áp vào HTH.** Dải tháng hiện có đã hơn: đứng sẵn, có số việc, một lần bấm. Trong những màn tôi xem được, không sản phẩm nào có thứ tương đương. Giữ.
- **Không học.** Đưa kỳ vào bộ lọc. Ở HTH kỳ là khung của cả sổ, không phải một điều kiện lọc.

### 04 · Lịch sử giao dịch

- **Vấn đề.** Dò nhanh từng dòng, và khi cần thì biết ai đã đổi ô này.
- **Đã xem.** Stripe `04a` [Q]: bốn cột, còn lại nằm trong chi tiết. Attio `04b` [Đ]: chuột phải vào một ô để xem lịch sử của riêng ô đó.
- **Ưu.** Ít cột thì dò nhanh. Lịch sử theo ô trả lời đúng câu đang hỏi.
- **Đánh đổi.** Bốn cột chỉ hợp để đọc. Lịch sử ô nằm sau chuột phải, khó tự tìm ra.
- **Áp vào HTH.** Kiểu Đối soát đã theo tinh thần của Stripe. Lịch sử theo dòng là phần còn mở từ [NUT-XOA-DONG-02](../../docs/decisions/nut-xoa-dong-02.md); Attio cho thấy nó gọn trong một khung nhỏ.
- **Không học.** Bỏ các cột khỏi kiểu Chi tiết: người nhập gõ ngay tại đó.

### 05 · Khoản khách trả

- **Vấn đề.** Một lần trả có thể trừ nhiều kỳ. Người ghi phải biết trước khi bấm Ghi.
- **Đã xem.** QuickBooks [Đ, [bài trợ giúp](https://quickbooks.intuit.com/learn-support/en-us/help-article/invoicing/record-invoice-payments-quickbooks-online/L4ZadDW7F_US_en_US)]: gõ số nhận được, chọn hóa đơn, cột PAYMENT hiện số trừ vào từng hóa đơn, phần dư thành khoản để dành. Stripe `05a` [Q]: số tiền, một nút chính, rồi cặp nhãn và giá trị. Stripe `05b` [Đ]: mỗi lần đổi số dư là một dòng có số dư sau đó.
- **Ưu.** Thấy tiền đi đâu trước khi ghi. Phần dư được gọi tên.
- **Đánh đổi.** Chọn tay từng hóa đơn chậm và dễ lệch.
- **Áp vào HTH.** Lấy bảng "trừ vào đâu, bao nhiêu" cho bước Xem lại (Q11), chỉ để xem: "T9 · 1,2 triệu, T10 · 1,3 triệu". Trả dư thì nói rõ còn dư bao nhiêu.
- **Không học.** Cho chọn kỳ bằng tay. Luật của HTH là nợ cũ trước, máy tự trừ.

### 06 · Bảng dữ liệu dày

- **Vấn đề.** 4 tới 220 chuyến một tháng, 16 cột, cửa sổ thấp.
- **Đã xem.** AG Grid `06a` [Q]: ghim cột đầu và cột tổng. Carbon `06b` [Đ]: năm cỡ dòng 24, 32, 40, 48, 64px; tiêu đề cột, thanh nút và dòng phải cùng cỡ. Airtable [Đ]: bốn chiều cao, mặc định là mức thấp nhất.
- **Ưu.** Hai đầu đứng yên nên cuộn ngang không lạc dòng. Cùng cỡ thì bảng nhìn liền một khối.
- **Đánh đổi.** Càng nhiều cột ghim thì phần cuộn càng hẹp.
- **Áp vào HTH.** Giữ 35px và cột Thành tiền ghim phải. Học luật cùng cỡ: hôm nay thanh nút 44px, dòng số nợ 38px, dòng chuyến 35px.
- **Không học.** Cho người dùng tự chọn chiều cao dòng. Thêm một nút cho một việc chưa ai hỏi.

### 07 · Sửa tại ô

- **Vấn đề.** Ghi giá là việc nhiều nhất: 140 lần trong 19 ngày.
- **Đã xem.** AG Grid `07a` [Q]: gõ 150 vào ô chỉ nhận tới 100 thì viền đỏ ngay. Enter hoặc gõ thẳng để vào ô, Tab sang ô kế, Esc bỏ [Đ]. `07b` [Q]: gom nhiều ô sửa rồi ghi hoặc bỏ cả loạt. Attio [Đ]: kéo chọn nhiều ô rồi dán.
- **Ưu.** Lỗi hiện lúc tay còn ở ô. Sửa loạt có đường lùi.
- **Đánh đổi.** Sửa loạt sinh ra trạng thái "đã gõ, chưa ghi", dễ quên.
- **Áp vào HTH.** Phím và cách vào ô đã giống bảng tính. Dùng ý gom loạt cho bảng xem lại giá và phụ phí booking (Q1), trong một hộp có đầu có cuối.
- **Không học.** Cho cả bảng vào chế độ chờ ghi. Với tiền nợ, ô đã hiện số mới thì số đó phải đã ghi.

### 08 · Quản lý cột

- **Vấn đề.** Bảy cột phí trống làm 36/36 sổ phải kéo ngang ở laptop.
- **Đã xem.** SAP `08a` [Q]: mỗi cột có mức quan trọng; hẹp thì cột kém quan trọng lùi trước, có thể ẩn hẳn. Attio `08b` [Đ]: một danh sách cột, cuối là thêm cột. Ramp `08c` [Đ]: cột khóa thì mờ, có Reset. Airtable [Đ]: nút ẩn cột tự đổi chữ thành số cột đang ẩn. SAP `08d` [Q]: hộp bốn tab, phải bấm OK.
- **Ưu.** Máy tự lo khi hẹp, người dùng vẫn nắm quyền. Con số trên nút cho biết mình đang không thấy đủ.
- **Đánh đổi.** Hai máy rộng hẹp khác nhau thấy hai bộ cột. Attio [Đ] lưu cột theo view chung nên ai cũng thấy theo.
- **Áp vào HTH.** Đây là mẫu cho Q4 và Q18. Cột nào có tiền, và cột Thành tiền, không bao giờ tự ẩn. Cột trống lùi trước. Màn nói "đang ẩn 7 cột trống" kèm chỗ bấm mở.
- **Không học.** Xếp cột ẩn xuống dưới từng dòng như SAP trên máy tính: dòng cao gấp nhiều lần. Hộp bốn tab cho một bảng 16 cột.

### 09 · Chọn nhiều dòng

- **Vấn đề.** 301 ô tích đứng sẵn ở 36 sổ, trong khi làm nhiều dòng một lúc là việc hiếm.
- **Đã xem.** Mercury `09a` [Q]: ô tích thường trực, thanh việc nổi ở đáy. AG Grid `09b` [Q]: bấm số dòng, giữ Shift chọn dải. Linear `09c` [Đ]: ô tích hiện khi rê vào mép trái, hoặc bấm phím X. Carbon `09d` [Q]: thanh việc đè đúng chỗ thanh công cụ, cùng chiều cao.
- **Ưu và đánh đổi.** Ở bảng so sánh ba cách, [13 mục 4](13-design-pattern-matrix.md#4-q19-ba-cách-chọn-dòng).
- **Áp vào HTH.** Chưa quyết cách chọn. Phần học được ngay là thanh việc: hiện mà không đẩy bảng, và nói "Đã chọn 3 dòng · cộng 12 triệu" như đang có.
- **Không học.** Phím tắt một chữ như X. Người nhập quen Excel sẽ gõ chữ đó vào ô.

### 10 · Thao tác theo ngữ cảnh

- **Vấn đề.** Mỗi dòng có vài việc hiếm, trong đó có việc xóa.
- **Đã xem.** Airtable `10a` [Đ]: chuột phải trên dòng đã chọn. Linear [Đ]: cùng một bộ việc mở bằng chuột phải, thanh ở đáy hoặc bảng lệnh. Mercury `09a` [Q]: việc thường dùng đứng ngoài, còn lại vào ⋯.
- **Ưu.** Không tốn chỗ. Người thạo làm nhanh.
- **Đánh đổi.** Chuột phải không tự lộ ra, và điện thoại không có.
- **Áp vào HTH.** Giữ ⋯ luôn hiện ở cuối dòng. Chuột phải có thể thêm làm đường tắt cho đúng những việc trong ⋯, không chứa việc riêng.
- **Không học.** Ẩn ⋯ tới khi rê chuột: người dùng đã loại ngày 3/12.

### 11 · Việc ngoại lệ

- **Vấn đề.** Chưa giá, phụ phí lệch, chuyến chờ duyệt đang báo ở năm chỗ và đếm khác nhau.
- **Đã xem.** Mercury `11a` [Q]: mỗi việc một câu có số tiền và ngày. Ramp `11b` [Đ]: đếm riêng từng loại, việc chờ người khác đứng riêng và không vào hộp việc của người duyệt. SAP `11c` [Q]: nút ghi số lỗi, bấm một dòng thì nhảy tới ô. Linear [Đ]: xử lý từng việc bằng một phím, xong thì biến khỏi hàng chờ.
- **Ưu.** Biết phải làm gì mà không cần hiểu mã trạng thái. Việc không phải của mình không gây nhiễu.
- **Đánh đổi.** Danh sách việc dài thì thành một màn nữa phải mở.
- **Áp vào HTH.** Đây là mẫu cho Q16: "8 chuyến chưa có giá · 2 phụ phí cần xem", việc đụng tiền đứng trước, bấm thì tới dòng đầu tiên. Chuyến đang chờ nguồn khác không tính vào việc.
- **Không học.** Cộng mọi loại thành một số như "11" ở menu của Mercury. Với HTH, 8 chuyến và 2 khoản phí không phải 10 thứ giống nhau.

### 12 · Trạng thái và phản hồi

- **Vấn đề.** Nhãn trạng thái nhiều kiểu, nhiều màu; có nhãn báo việc không cần làm.
- **Đã xem.** SAP `12a` [Q]: hình, chữ, màu cùng lúc. Carbon [Đ]: chỉ dùng nhãn khi cần hành động, còn lại viết chữ thường; quá năm sáu nhãn một màn là nhiều. Xero `12b` [Đ]: câu cảnh báo có số đang nợ và số vượt, không chặn việc. Carbon [Đ]: thông báo tự tắt dùng cho tin ngắn; điều quan trọng thì đứng yên cạnh nội dung.
- **Ưu.** Người không phân biệt được màu vẫn đọc được. Ít nhãn thì nhãn còn lại có trọng lượng.
- **Đánh đổi.** Thêm hình thì thêm bề ngang cho mỗi dòng.
- **Áp vào HTH.** Một nhãn cho một việc phải làm. Trạng thái bình thường thì không nhãn. Câu cảnh báo tiền phải có số, như "Đã tính 8/10 cont".
- **Không học.** Nhãn "Awaiting payment" trên mọi dòng của Xero `01a`: dòng nào cũng có thì không dòng nào nổi.

### 13 · Thanh công cụ

- **Vấn đề.** Thanh bảng chuyến có 8 nút hình, trộn kiểu xem, cột, cài đặt và lệnh của cả web.
- **Đã xem.** Mercury `13a` [Q]: trái là lọc, phải là cách hiện và xuất; mỗi đầu một loại việc. Attio `13c` [Đ]: đúng một nút có nền màu. SAP `13b` [Q]: mỗi nút có mức ưu tiên, hết chỗ thì nút ưu tiên thấp vào ⋯ trước.
- **Ưu.** Vị trí nói được loại việc. Màn hẹp không làm mất nút chính.
- **Đánh đổi.** Nút lúc ở ngoài, lúc trong ⋯ thì tay không nhớ được chỗ.
- **Áp vào HTH.** Trái: Đối soát, Chi tiết. Phải: Debit note. Bảng giá, VAT đã về menu sổ theo Q8. Công thức vẫn nằm giữa.
- **Không học.** Tự giấu nút theo bề rộng trên máy tính. Còn ba nút thì không cần.

### 14 · Xem trước giao dịch tiền

- **Vấn đề.** "+ Điều chỉnh cả tháng" bấm Enter là ghi, không cho thấy nợ sau đó.
- **Đã xem.** Stripe `14a` [Đ]: "Starting balance" và "New balance" đứng đầu hộp, nút ghi đúng việc sẽ làm. Mercury `14b` [Q]: trang duyệt chi chỉ có số tiền, trả cho ai, từ đâu, ngày nào.
- **Ưu.** Sai dấu cộng trừ là thấy ngay, không cần đọc hướng dẫn.
- **Đánh đổi.** Thêm một bước với việc nhỏ.
- **Áp vào HTH.** Đây là mẫu cho Q17: "Còn nợ cuối T12: 80 → 78 triệu". HTH đã có máy chủ tính thử cho việc xóa, nên số sau là số thật chứ không phải số ước.
- **Không học.** Cả trang riêng cho một khoản điều chỉnh. Một hộp là đủ.

### 15 · Khổ màn

- **Vấn đề.** Cùng một sổ mở ở laptop, màn lớn và điện thoại.
- **Đã xem.** Mercury `15a` [Q]: ở 390px cột tiền nằm ngoài màn. SAP `08a` [Q]: hẹp thì tên và giá luôn ở lại. AG Grid [Đ]: chia lại bề rộng cột cho vừa khung.
- **Ưu.** Quyết trước cột nào không được mất thì khổ nào cũng trả lời được câu hỏi chính.
- **Đánh đổi.** Phải xếp hạng từng cột, và giữ hạng đó khi thêm cột mới.
- **Áp vào HTH.** Điện thoại của HTH giữ được Thành tiền, hơn Mercury ở điểm này. Dùng cùng một bảng xếp hạng cột cho cả máy tính và điện thoại.
- **Không học.** Thanh lọc cuộn ngang trên điện thoại như Mercury: nút cuối không ai thấy.

### 16 · Chữ và số

- **Vấn đề.** Số tiền Việt dài 9 tới 10 chữ số, phải so được theo cột.
- **Đã xem.** Mercury `16a` [Q]: căn phải, số âm có dấu trừ, khoản hỏng gạch ngang và có nhãn, ô trống ghi "—". Stripe `04a` [Q]: số đậm, đơn vị tiền nhạt. AG Grid `16b` [Q]: chọn vùng ô thì đáy bảng ghi tổng, số ô, lớn nhất, nhỏ nhất. Attio [Đ]: mỗi cột thêm được một phép tính ở đáy.
- **Ưu.** Cột số thẳng hàng thì mắt so độ dài trước khi đọc. Tổng vùng chọn thay cho máy tính tay.
- **Đánh đổi.** Thêm một thanh ở đáy tốn một hàng.
- **Áp vào HTH.** Đã có chữ số đều nhau và căn phải. Tổng của vùng đang chọn đáng học nhất trong nhóm: Sổ khách đã cho kéo chọn ô để chép sang Excel; có tổng ngay tại chỗ thì có thể bớt một lần chuyển **[S]**.
- **Không học.** Thu nhỏ phần lẻ: tiền Việt không có phần lẻ. Tô xanh mọi khoản tiền vào: ở sổ nợ gần như dòng nào cũng là tiền phải thu.

### 17 · Trạng thái trống

- **Vấn đề.** 26/36 sổ tháng này chưa có phiếu thu, mà khối phiếu vẫn chiếm chỗ và nói "chưa có phiếu" cạnh dòng "Khách trả 0".
- **Đã xem.** AG Grid `17a` [Q]: giữ tiêu đề cột, một câu giữa bảng. Carbon `17b` [Đ]: nói việc làm tiếp theo; chỗ nhỏ thì chỉ dùng chữ, không hình.
- **Ưu.** Biết là trống thật chứ không phải lỗi. Có lối làm tiếp.
- **Đánh đổi.** Câu dài thì chính chỗ trống lại thành chỗ phải đọc.
- **Áp vào HTH.** Khối phiếu trống rút còn nút "+ Ghi phiếu thu". Phân biệt ba loại trống: chưa có, đang tải, không đọc được.
- **Không học.** Hình minh họa. Màn làm việc mở nhiều lần một ngày không cần tranh.

### 18 · Thứ bậc thị giác và bố cục

- **Vấn đề.** Mọi phần của màn nặng ngang nhau, nên người dùng thấy "nhiều thứ" dù từng thứ đều đúng.
- **Đã xem.** Mercury `18a` [Q]: một số lớn, còn lại chữ nhỏ; danh sách không khung. Mercury `18b` [Q]: hộp giới thiệu đè lên dữ liệu. AG Grid `18c` [Q]: nền xanh, chữ đỏ, mũi tên, biểu đồ trên cùng một dòng.
- **Ưu.** Tách nhóm bằng khoảng cách và một đường kẻ mảnh thì nhìn ra cấu trúc mà không thấy khung.
- **Đánh đổi.** Thoáng thì tốn chiều cao; Mercury chỉ hiện 4 dòng ở 1265×560, bằng HTH.
- **Áp vào HTH.** Ba bậc là đủ: số nợ, dữ liệu, phần còn lại. Bớt màu trước, rồi bớt khung, cuối cùng mới tới khoảng cách.
- **Không học.** Độ thoáng của Mercury cho bảng chuyến. Màn đó để đọc, màn này để nhập.

## 4. Nguyên tắc nên học

| # | Nguyên tắc | Thấy ở | Dùng cho |
|---|---|---|---|
| 1 | **Màu là tín hiệu.** Chỉ dùng khi có việc phải làm hoặc tiền đổi chiều | Mercury, Carbon | Cả màn |
| 2 | **Một số lớn nhất.** Câu hỏi chính của màn có đúng một câu trả lời nổi | Mercury, Xero | Còn nợ hiện tại |
| 3 | **Trước và sau, trong cùng một hộp** | Stripe | Q11, Q17 |
| 4 | **Ba trục riêng:** xem gì, cột nào, làm gì | Mercury, Attio, Ramp | Q8, Q18 |
| 5 | **Xếp hạng cột trước khi thiếu chỗ.** Cột tiền không bao giờ tự ẩn | SAP | Q4 |
| 6 | **Nói rõ đang giấu gì.** Nút ghi số cột đang ẩn | Airtable | Q4 |
| 7 | **Đếm theo đơn vị của việc.** Tách việc của mình với việc chờ người khác | Ramp | Q16 |
| 8 | **Việc xong thì biến mất.** Không để nhãn "không cần làm gì" | Linear, Carbon | Q16, Q14 |
| 9 | **Không làm bảng nhảy.** Thanh việc hiện vào chỗ có sẵn | Carbon, Mercury | Thanh chọn dòng, vùng việc |
| 10 | **Lỗi nằm ở ô gây ra lỗi,** và danh sách lỗi dẫn về đúng ô | AG Grid, SAP | Nhập giá, vùng việc |

## 5. Anti-pattern cần tránh

| # | Đừng làm | Thấy ở | Vì sao hại ở HTH |
|---|---|---|---|
| 1 | Hộp giới thiệu đè lên dữ liệu | Mercury `18b` | Người nhập đang dò số, mất dòng là phải dò lại |
| 2 | Cột tiền khuất ở màn hẹp | Mercury `15a` | Mất đúng thứ người ta mở màn để xem |
| 3 | Màu ở mọi con số | AG Grid `18c` | Không còn màu nào để báo số sai |
| 4 | Nhãn trạng thái ở mọi dòng | Xero `01a` | Nhãn thành nền, việc thật bị lẫn |
| 5 | Một số đếm gộp nhiều loại | Mercury, số ở menu | Không biết phải làm gì, và số không cộng được |
| 6 | Thao tác chỉ hiện khi rê chuột | Linear `09c` | Điện thoại không có. Người dùng HTH đã loại một lần |
| 7 | Phím tắt một chữ cái | Linear | Trùng với gõ dữ liệu vào ô |
| 8 | Hộp cài đặt nhiều tab cho việc nhỏ | SAP `08d` | Đổi một cột mà phải học một hộp |
| 9 | Viết gọn tiền kiểu "39K" | Mercury `02b` | Không đối chiếu được |
| 10 | Hình minh họa ở chỗ trống nhỏ | Carbon cũng khuyên tránh | Tốn chiều cao ở màn đang thiếu chiều cao |

## 6. Chỗ HTH đang làm tốt hơn

Để giai đoạn thiết kế không đổi nhầm thứ đang chạy tốt.

| Chỗ | HTH | Sản phẩm tham khảo |
|---|---|---|
| Đổi kỳ | Dải tháng đứng sẵn, có số việc | Nằm sau bộ lọc |
| Độ dày | 35px một dòng | Mercury 50px, AG Grid 42px, Carbon mặc định 40px |
| Điện thoại | Thành tiền luôn thấy | Mercury mất cột tiền |
| Trước và sau khi xóa, hủy | Máy chủ tính thử số thật, từng tháng | Chỉ thấy ở Stripe, cho một số dư |
| Phân bổ tiền khách trả | Máy tự trừ nợ cũ trước | QuickBooks để người dùng chọn hóa đơn |
| Công thức | Bấm số thì thấy từng khoản | Không thấy ở màn nào tôi xem |

## 7. Giới hạn

- Sáu sản phẩm chỉ đọc tài liệu. Hãng thường kể mặt tốt, nên phần đánh đổi của nhóm này là **[S]**.
- Không có số đo nào cho biết cách của họ giúp người dùng nhanh hơn bao nhiêu. Đây là mẫu để thử, không phải bằng chứng.
- Số màu và cỡ chữ đếm chữ đang thấy trên một màn 1920, gồm cả menu. Số của HTH là trung vị 36 sổ, số của Mercury là một trang demo. Dùng để thấy khoảng cách, không dùng làm chỉ tiêu.
- Mọi ảnh chụp ngày 19/12/2026 hoặc lấy từ tài liệu cùng ngày. Sản phẩm có thể đổi.
- Ảnh là của các hãng, chỉ dùng để nghiên cứu nội bộ. Repo này công khai nên **không chứa ảnh**, chỉ ghi nguồn; bảng hình nằm ngoài repo.

## 8. Nguồn của từng hình

Cột "Cách tới" chỉ có ở hình quan sát trực tiếp.

| Hình | Sản phẩm | Loại | Thấy gì | Nguồn | Cách tới |
|---|---|:-:|---|---|---|
| `01a` | Xero | Đ | Trang một khách | [blog.xero.com](https://blog.xero.com/us/news-events/changes-coming-contact-overview-page/) |  |
| `01b` | Stripe | Đ | Trang một khách | [support.stripe.com](https://support.stripe.com/questions/manage-a-customer-s-information-and-payments) |  |
| `01c` | SAP | Q | Đầu trang lúc đầu và sau khi cuộn | [ui5.sap.com](https://ui5.sap.com/#/entity/sap.uxap.ObjectPageLayout) | Ví dụ ObjectPageHeaderContentPriorities, cuộn xuống |
| `02a` | Mercury | Q | Ba số của tháng | [demo.mercury.com](https://demo.mercury.com/transactions) | Mở trang |
| `02b` | Mercury | Q | Số tiền kèm số hóa đơn | [demo.mercury.com](https://demo.mercury.com/invoicing) | Mở trang |
| `02c` | Mercury | Q | Ô bằng 0 được làm mờ | [demo.mercury.com](https://demo.mercury.com/bill-pay) | Mở trang |
| `03a` | Mercury | Q | Chọn kỳ bằng lưới tháng | [demo.mercury.com](https://demo.mercury.com/transactions) | Bấm Filters, mục Date |
| `04a` | Stripe | Q | Danh sách thanh toán bốn cột | [docs.stripe.com](https://docs.stripe.com/connect/supported-embedded-components/payments) | Khối Payments trong trang |
| `04b` | Attio | Đ | Lịch sử của một ô | [attio.com](https://attio.com/help/reference/managing-your-data/views/create-and-manage-table-views) |  |
| `05a` | Stripe | Q | Chi tiết một khoản tiền | [docs.stripe.com](https://docs.stripe.com/connect/supported-embedded-components/payment-details) | Khối Payment details trong trang |
| `05b` | Stripe | Đ | Sổ điều chỉnh số dư | [docs.stripe.com](https://docs.stripe.com/billing/customer/balance) |  |
| `06a` | AG Grid | Q | Ghim cột đầu và cột tổng | [ag-grid.com](https://www.ag-grid.com/javascript-data-grid/column-pinning/) | Ví dụ đầu trang |
| `06b` | IBM Carbon | Đ | Năm chiều cao dòng | [carbondesignsystem.com](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines) |  |
| `07a` | AG Grid | Q | Gõ số ngoài khoảng cho phép | [ag-grid.com](https://www.ag-grid.com/javascript-data-grid/cell-editing-validation/) | Ví dụ kiểm lỗi theo ô, gõ 150 vào cột Age |
| `07b` | AG Grid | Q | Sửa nhiều ô rồi ghi một lần | [ag-grid.com](https://www.ag-grid.com/javascript-data-grid/cell-editing-batch/) | Ví dụ dùng API |
| `08a` | SAP | Q | Cột tự lùi theo mức quan trọng | [ui5.sap.com](https://ui5.sap.com/#/entity/sap.m.Table/sample/sap.m.sample.TableAutoPopin) | Kéo thanh cho hẹp; chọn ẩn mức Low |
| `08b` | Attio | Đ | Một chỗ quản lý cột | [attio.com](https://attio.com/help/reference/managing-your-data/views/create-and-manage-table-views) |  |
| `08c` | Ramp | Đ | Danh sách cột có ô tích | [support.ramp.com](https://support.ramp.com/managing-bills-and-payments-on-bill-pay/) |  |
| `08d` | SAP | Q | Bộ cài đặt đầy đủ | [ui5.sap.com](https://ui5.sap.com/#/entity/sap.ui.comp.smarttable.SmartTable) | Ví dụ bảng thông minh, bấm bánh răng |
| `09a` | Mercury | Q | Ô tích thường trực, thanh việc nổi ở đáy | [demo.mercury.com](https://demo.mercury.com/transactions) | Tích hai dòng |
| `09b` | AG Grid | Q | Bấm số dòng như Excel | [ag-grid.com](https://www.ag-grid.com/javascript-data-grid/row-numbers/) | Ví dụ Cell Selection, bấm số 2, Shift bấm số 5 |
| `09c` | Linear | Đ | Ô tích hiện khi cần | [linear.app](https://linear.app/docs/creating-issues) |  |
| `09d` | IBM Carbon | Q | Thanh việc thay chỗ thanh công cụ | [react.carbondesignsystem.com](https://react.carbondesignsystem.com/?path=/story/components-datatable-batch-actions--default) | Tích hai dòng |
| `10a` | Airtable | Đ | Chuột phải trên các dòng đã chọn | [support.airtable.com](https://support.airtable.com/articles/4087973664-adding-duplicating-and-deleting-airtable-records) |  |
| `11a` | Mercury | Q | Mỗi việc một câu | [demo.mercury.com](https://demo.mercury.com/tasks) | Mở trang |
| `11b` | Ramp | Đ | Đếm riêng từng loại việc | [support.ramp.com](https://support.ramp.com/reviewing-transactions-from-ramp-cards/) |  |
| `11c` | SAP | Q | Danh sách lỗi dẫn tới đúng ô | [ui5.sap.com](https://ui5.sap.com/#/entity/sap.m.MessagePopover) | Ví dụ Message Handling, xóa ô Name, bấm Save |
| `12a` | SAP | Q | Trạng thái bằng hình, chữ và màu | [ui5.sap.com](https://ui5.sap.com/#/entity/sap.m.ObjectStatus) | Ví dụ đầu |
| `12b` | Xero | Đ | Câu cảnh báo có số | [blog.xero.com](https://blog.xero.com/us/news-events/manage-cash-flow-with-customer-credit-limits/) |  |
| `13a` | Mercury | Q | Thanh công cụ chia hai đầu | [demo.mercury.com](https://demo.mercury.com/transactions) | Mở trang |
| `13b` | SAP | Q | Nút có mức ưu tiên | [ui5.sap.com](https://ui5.sap.com/#/entity/sap.m.OverflowToolbar) | Ví dụ đầu, kéo thanh cho hẹp |
| `13c` | Attio | Đ | Ba nhóm, một nút đậm | [attio.com](https://attio.com/help/reference/managing-your-data/views/create-and-manage-table-views) |  |
| `14a` | Stripe | Đ | Số trước và số sau ngay trong hộp | [docs.stripe.com](https://docs.stripe.com/billing/customer/balance) |  |
| `14b` | Mercury | Q | Trang duyệt trước khi chi | [demo.mercury.com](https://demo.mercury.com/tasks) | Bấm việc "$1,042.95 payment to Jason Green" |
| `15a` | Mercury | Q | Điện thoại: mất cột tiền | [demo.mercury.com](https://demo.mercury.com/transactions) | Cửa sổ 390px |
| `16a` | Mercury | Q | Cột tiền căn phải | [demo.mercury.com](https://demo.mercury.com/transactions) | Mở trang |
| `16b` | AG Grid | Q | Tổng của vùng đang chọn | [ag-grid.com](https://www.ag-grid.com/javascript-data-grid/status-bar/) | Ví dụ đơn giản, kéo chọn bốn ô Age |
| `17a` | AG Grid | Q | Bảng trống giữ tiêu đề cột | [ag-grid.com](https://www.ag-grid.com/javascript-data-grid/overlays/) | Ví dụ không có dòng |
| `17b` | IBM Carbon | Đ | Câu trống chỉ ra việc làm tiếp | [carbondesignsystem.com](https://www.carbondesignsystem.com/building-blocks/core/patterns/empty-states) |  |
| `18a` | Mercury | Q | Một số lớn, phần còn lại nhỏ | [demo.mercury.com](https://demo.mercury.com/accounts) | Bấm tài khoản Ops / Payroll |
| `18b` | Mercury | Q | Hộp giới thiệu che dữ liệu | [demo.mercury.com](https://demo.mercury.com/transactions) | Mở trang |
| `18c` | AG Grid | Q | Màu ở mọi con số | [ag-grid.com](https://www.ag-grid.com/example-finance/) | Mở trang |
