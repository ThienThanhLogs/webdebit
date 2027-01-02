# 14 · Visual Design Benchmarking: Mercury, Stripe, Linear, Attio

Phase 02, ngày 19/12/2026. Đo xem bốn sản phẩm tạo cảm giác tinh tế bằng cách nào. Nối tiếp [12](../phase-01-so-khach/12-industry-benchmarking.md) và [13](../phase-01-so-khach/13-design-pattern-matrix.md); hướng kết hợp đã duyệt ở [SK-PHASE-01](../../docs/decisions/sk-phase-01.md). Đi cùng [15 · HTH Visual DNA](15-hth-visual-dna.md), [16 · Art Direction](16-art-direction.md) và [bản xem A/B/C](17-style-tiles.html).

Chưa sửa code, CSS hay dữ liệu của web. Số liệu của HTH trong tài liệu này đo trên bản thử dữ liệu giả.

| Nhãn | Nghĩa |
|---|---|
| **[Q]** Đo trực tiếp | Đọc style thật của trang đang chạy trong trình duyệt ẩn, màn 1920×1080 |
| **[Đ]** Tài liệu | Trang chính thức của hãng, đã đọc |
| **[Ư]** Ước lượng từ ảnh | Đếm điểm ảnh trên ảnh chụp chính hãng. Ảnh đã nén và có thể bị co, nên là số gần đúng |
| **[S]** Suy luận | Tôi rút ra, không nguồn nào nói thẳng |

## 1. Kết luận

1. **Mercury trông đắt tiền vì ít loại chữ đậm, không phải vì nhiều khoảng trống.** 92% chữ trên trang giao dịch cùng một độ đậm 400, không chữ nào tới 600. Ở Sổ khách, ngoài các dòng bảng, 67% chữ đậm từ 600 trở lên, nên không chữ nào nổi hơn chữ nào.
2. **Cả bốn dùng một họ xám.** Chữ, viền, nền của Mercury cùng một sắc xám ngả tím. HTH đặt chữ xám ấm trên nền xám lạnh.
3. **Đường kẻ của họ gần như không thấy.** Tương phản của kẻ dòng với nền trắng: Mercury 1,13, Attio 1,15. Kẻ dòng HTH 1,19 cũng nhẹ, nhưng viền thẻ 1,38 và viền nút 2,41.
4. **Màu chỉ có mặt khi có nghĩa.** Trang giao dịch Mercury có hai màu ngoài xám ở chữ: xanh cho tiền vào, hồng cho khoản hỏng. Bảng chuyến của HTH có ba màu nền đứng sẵn, trước khi có việc gì cần để ý.
5. **Dòng chữ rơi vào lưới 4px.** Dòng của Mercury cao 20, 24, 28, 36. HTH có 16 cặp cỡ chữ và chiều cao dòng, nhiều số lẻ như 20,3 và 14,95, vì lấy cỡ chữ nhân 1,45.

## 2. Đã xem tới đâu

| Sản phẩm | Đo trực tiếp | Đọc hoặc ước lượng | Không biết |
|---|---|---|---|
| **Mercury** | Bản demo chính thức: giao dịch, hóa đơn, tài khoản | – | Màn lọc không ra kết quả |
| **Stripe** | Hai khối nhúng thật: thanh toán, rút tiền | Tài liệu tùy biến giao diện, hướng dẫn kiểu dáng cho app | Trang quản trị đầy đủ: cần tài khoản |
| **Linear** | Không có số đo trực tiếp | Hai bài của đội thiết kế, một bản ghi thay đổi, tám ảnh chính hãng | Mọi giá trị chính xác: cần tài khoản |
| **Attio** | Không có số đo trực tiếp | Ba ảnh trong trang trợ giúp, tài liệu kiểu chữ cho app | Mọi giá trị chính xác: cần tài khoản |

Nguồn: [demo Mercury](https://demo.mercury.com/transactions) · Stripe [embedded appearance](https://docs.stripe.com/connect/embedded-appearance-options), [app style](https://docs.stripe.com/stripe-apps/style) · Linear [bài 2026](https://linear.app/now/behind-the-latest-design-refresh), [bài 2024](https://linear.app/now/how-we-redesigned-the-linear-ui), [ghi thay đổi](https://linear.app/changelog/2026-03-12-ui-refresh) · Attio [Typography](https://docs.attio.com/sdk/components/typography).

Tài liệu 12 ghi Mercury có 7 cỡ và 7 màu chữ. Lần này chờ bảng tải xong mới đo nên ra 9 cỡ và 8 màu. HTH ở tài liệu 12 ghi 13 màu chữ, một màu là của băng "Dữ liệu thử" trên bản thử; bỏ băng đó còn 12. Kết luận không đổi.

## 3. Mercury

| Mục | Giá trị | Nhãn |
|---|---|---|
| Typography | Arcadia Text cho chữ, Arcadia Display cho tiêu đề. Phông riêng của hãng | [Q] |
| Type scale | 15 (42% ký tự), 14, 12, 13, 16, 19, 28. Phần lẻ của tiền nhỏ hơn: 10,95 | [Q] |
| Font weight | 400 chiếm 92%, 480 chiếm 4%, 360 chiếm 4%, 380 cho tiêu đề. Không có 600 | [Q] |
| Line height | 24 cho chữ 15; 20 cho 12 đến 14; 28 cho 19; 36 cho 28 | [Q] |
| Letter spacing | Chữ 12px giãn +0,2px. Chữ 19px siết −0,57px, số 34px siết −1,02px, tức −3% | [Q] |
| Numeric typography | `tabular-nums`, căn phải, dấu trừ thật "−". Phần lẻ nhỏ hơn phần nguyên | [Q] |
| Color temperature | Xám lạnh ngả tím. Mực `#1e1e2a`, `#363644`, `#535461`, `#70707d` cùng một sắc | [Q] |
| Semantic colors | Xanh `#036e43` tiền vào, hồng `#b0175f` khoản hỏng, cam `#a44200` quá hạn, trên nền cùng màu pha 10% | [Q] |
| Contrast distribution | 62% chữ ở mức 7 đến 12, 19% trên 12, 19% ở 4,5 đến 7. Không có chữ dưới 4,5 | [Q] |
| Spacing scale | 2, 4, 6, 8, 12, 16, 24. Dùng nhiều nhất là 8 và 16 | [Q] |
| Spatial rhythm | Dòng 51px, trong đó chữ 24px và đệm trên dưới 8px | [Q] |
| Alignment grid | Tiêu đề, bộ lọc và cột đầu thẳng một mép trái. Cột tiền thẳng một mép phải | [Q] |
| Border treatment | Một nét 1px, màu trong suốt `#707095` ở 16%. Chỉ kẻ ngang, không kẻ dọc | [Q] |
| Surface treatment | Trang trắng, danh sách không khung. Menu trái `#fbfcfd`, lệch nền trắng rất ít | [Q] |
| Corner radius | 8 cho ô và nút, 4 cho nhãn nhỏ, bo tròn cho nút lọc, 12 cho thẻ lớn | [Q] |
| Iconography | Nét mảnh, khung 9 đến 14px, nhỏ hơn chữ đi kèm | [Q] |
| Component geometry | Nút 32px, nút nhỏ 24 và 20 | [Q] |
| Visual density | 14 dòng thấy trọn trong 1920×1080. Thoáng, để đọc chứ không để gõ | [Q] |
| Optical alignment | Đầu cột cao 40px nhưng chữ lệch xuống (đệm trên 10, dưới 6) để gần dữ liệu hơn | [Q] |
| Negative space | Dồn vào quanh con số lớn và giữa hai khối, không rải đều | [S] |
| Visual hierarchy | Cỡ chữ và độ đậm nhạt của xám làm thứ bậc. Không dùng chữ đậm, không dùng khung | [S] |
| Visual cohesion | Mọi đường kẻ và nền phụ là một màu xám pha trong suốt, nên đặt trên nền nào cũng hợp | [S] |
| Micro-interactions | Đổi màu 0,16 đến 0,2 giây, chậm dần. Mở khối 0,35 giây | [Q] |

**Vì sao tinh tế.** Ở trang tài khoản, số dư cỡ 34px có độ đậm 380, nhẹ hơn cả chữ thường. Nó nổi nhờ to và có chỗ trống, nên mắt thấy ngay mà không bị quát. Ngược lại, chữ phụ nhạt đi chứ không nhỏ đi nhiều, nên vẫn đọc được. Kẻ ngang chỉ đủ để mắt không nhảy dòng.

## 4. Stripe

Số [Q] là của hai khối nhúng, không phải trang quản trị đầy đủ.

| Mục | Giá trị | Nhãn |
|---|---|---|
| Typography | Phông hệ thống của máy, trên Windows là Segoe UI, giống HTH | [Q] |
| Type scale | 14 cho gần hết, 12 cho nhãn và đầu cột. Khối rút tiền thêm 16 và 24 | [Q] |
| Font weight | 400 chiếm 71%, 600 chiếm 25%, 700 chiếm 4% (đầu cột, số lớn) | [Q] |
| Line height | 20 cho chữ 14, 16 cho chữ 12, 32 cho chữ 24 | [Q] |
| Letter spacing | Không chỉnh | [Q] |
| Numeric typography | `tabular-nums` cho 85% chữ. Số tiền đậm 600, mã tiền tệ ngay sau để nhạt | [Q] |
| Color temperature | Xám trung tính: `#444444`, `#717171` | [Q] |
| Semantic colors | Nhãn xong: chữ `#05690d` trên nền `#cef6bb`, viền `#b4e1a2`. Nhãn thường: xám `#ebeef1` | [Q] |
| Contrast distribution | 66% ở mức 7 đến 12, 34% ở 4,5 đến 7. Không dùng mực gần đen | [Q] |
| Spacing scale | 2, 4, 6, 8, 12, 16. Tài liệu lấy bước 8px làm gốc để suy ra mọi khoảng cách | [Q] [Đ] |
| Spatial rhythm | Dòng 39px, gần bằng dòng 35px của HTH | [Q] |
| Alignment grid | Ngày và trạng thái bên trái, số tiền căn phải ở cột cuối | [Q] |
| Border treatment | 1px `#d7d7d7` ở ô nhập, `#eeeeee` giữa các dòng | [Q] |
| Surface treatment | Hướng dẫn cho app chỉ có hai loại nền: nền app và nền khối bên trong | [Đ] |
| Corner radius | 4 cho nút, nhãn, ô nhập. Tài liệu tách riêng bốn độ bo: nút, ô nhập, nhãn, lớp nổi | [Q] [Đ] |
| Iconography | Hướng dẫn: icon lấy màu của chữ bên cạnh, trừ khi cần nổi riêng | [Đ] |
| Component geometry | Nhãn cao 16px chữ cộng đệm 2px trên dưới. Nút rộng theo chữ | [Q] |
| Visual density | 10 dòng trong chừng 430px | [Q] |
| Optical alignment | Nhãn chữ 12 đứng cạnh số chữ 14 nên chữ phụ không tranh với số | [S] |
| Negative space | Ít. Khối nhúng phải vừa trong trang của người khác | [S] |
| Visual hierarchy | Tiền đậm nhất, trạng thái có màu, còn lại xám. Một câu: bao nhiêu, đã xong chưa | [S] |
| Visual cohesion | Hướng dẫn chỉ cho bốn kiểu chữ và sáu màu theo nghĩa. Đỏ dành cho việc khẩn, dùng dè sẻn | [Đ] |
| Micro-interactions | 0,15 đến 0,18 giây, chỉ đổi nền và viền | [Q] |

**Vì sao tinh tế.** Stripe cho thấy Segoe UI 14px và dòng 39px vẫn trông chuyên nghiệp. Khác biệt với HTH nằm ở kỷ luật: chữ đậm chỉ dành cho tiền và đầu cột, mỗi dòng đúng một nhãn màu.

## 5. Linear

Không có số đo trực tiếp. Giá trị [Ư] lấy từ ảnh trong hai bài viết của hãng.

| Mục | Giá trị | Nhãn |
|---|---|---|
| Typography | Inter Display cho tiêu đề, Inter cho phần còn lại | [Đ] |
| Type scale | Ít cỡ; tiêu đề và nội dung chênh nhau không nhiều | [Ư] |
| Font weight | Thấy hai mức: thường, và hơi đậm cho tên mục. Trị số không biết | [Ư] |
| Line height | Dòng menu cao chừng 2,3 lần cỡ chữ | [Ư] |
| Letter spacing | Không biết | – |
| Numeric typography | Mã việc màu `#5c5c5c`, nhạt hơn tên việc | [Ư] |
| Color temperature | Xám lạnh ngả xanh, năm 2026 chuyển sang xám ấm hơn và ít bão hòa hơn | [Đ] |
| Semantic colors | Trạng thái là một icon nhỏ có màu, không tô nền. Bỏ nền màu sau icon nhóm | [Đ] [Ư] |
| Contrast distribution | Menu: mục đang mở sáng, mục khác lùi hẳn. Tăng tương phản phần nội dung | [Đ] |
| Spacing scale | Không biết trị số | – |
| Spatial rhythm | Mọi dòng menu cách đều nhau trong ảnh đo được | [Ư] |
| Alignment grid | Bài 2024 kể đã căn lại nhãn, icon, nút theo cả chiều dọc lẫn chiều ngang; ảnh kèm có đường gióng | [Đ] |
| Border treatment | Bớt số đường kẻ, bo mềm đầu nét, giảm tương phản. Ở nền tối: từ 1,2 xuống 1,02 | [Đ] [Ư] |
| Surface treatment | Menu `#ededed`, nội dung `#fbfbfb`, hàng nhóm `#eeeff1`: ba nấc xám là đủ chia vùng | [Ư] |
| Corner radius | Tab bo tròn, gọn lại thay vì kéo hết bề ngang | [Đ] |
| Iconography | Vẽ lại toàn bộ, thu nhỏ và dùng ít đi | [Đ] |
| Component geometry | Tab rộng theo nội dung, có loại chỉ còn icon | [Đ] |
| Visual density | Dày. Bài viết nói thách thức là giữ lượng thông tin mà không làm người xem ngợp | [Đ] |
| Optical alignment | Bài viết nói phần căn chỉnh này không thấy ngay, dùng vài phút mới cảm nhận được | [Đ] |
| Negative space | Ít và đều. Chỗ trống dùng để tách nhóm, không để trang trí | [S] |
| Visual hierarchy | Phần đang làm việc sáng nhất. Menu, tab và đầu trang lùi lại | [Đ] |
| Visual cohesion | Giao diện sáng và tối sinh từ ba giá trị: màu nền, màu nhấn, độ tương phản; trước đó phải khai 98 biến cho mỗi giao diện | [Đ] |
| Micro-interactions | Không đo được | – |

**Vì sao tinh tế.** Linear viết thành nguyên tắc điều các sản phẩm khác làm ngầm: thành phần chỉ giúp định hướng thì không được tranh sự chú ý với phần đang làm. Cấu trúc để cảm thấy, không để nhìn thấy.

## 6. Attio

Không có số đo trực tiếp. Giá trị [Ư] lấy từ ảnh trợ giúp rộng 2458px, giả định chụp ở màn hình mật độ gấp đôi.

| Mục | Giá trị | Nhãn |
|---|---|---|
| Typography | Không chân, giống Inter. Chưa xác nhận được tên phông | [Ư] |
| Type scale | Chữ bảng chừng 14px. Bộ kiểu chữ cho app có sáu mức tiêu đề, ba kiểu nội dung, một chú thích | [Ư] [Đ] |
| Font weight | Thấy hai mức: thường và đậm vừa cho tên bản ghi | [Ư] |
| Line height | Không biết | – |
| Letter spacing | Không biết | – |
| Numeric typography | Số căn phải. Dòng đáy mỗi cột thêm được một phép tính, chữ mờ khi chưa dùng | [Ư] |
| Color temperature | Xám lạnh nhẹ: chữ `#242529`, phụ `#737373`, kẻ `#eeeff1` | [Ư] |
| Semantic colors | Nhãn nền nhạt, viền cùng màu đậm hơn một chút. Nhiều màu vì nhãn do người dùng đặt | [Ư] |
| Contrast distribution | Chữ chính 15,3; chữ phụ 4,7; chữ mờ chừng 3, dưới mức nên dùng | [Ư] |
| Spacing scale | Không biết trị số | – |
| Spatial rhythm | Dòng 36, đầu bảng 39, thanh công cụ 49, thanh trên 48 | [Ư] |
| Alignment grid | Mọi ô đệm trái như nhau nên chữ thẳng cột với đầu cột | [Ư] |
| Border treatment | Kẻ ngang và kẻ dọc cùng một màu `#eeeff1`, 1px. Tương phản 1,15 | [Ư] |
| Surface treatment | Trắng cả bảng, không dòng xen màu. Chỉ dòng đang chọn có nền | [Ư] |
| Corner radius | Nhãn chừng 6, nút chừng 8 | [Ư] |
| Iconography | Mỗi đầu cột một icon nhỏ báo kiểu dữ liệu | [Ư] |
| Component geometry | Đúng một nút nền màu, còn lại viền nhạt và bóng rất nhẹ | [Ư] |
| Visual density | 36px một dòng, gần bằng 35px của HTH | [Ư] |
| Optical alignment | Không đủ dữ liệu để kết luận | – |
| Negative space | Nằm ở các cột thưa dữ liệu, không ở lề | [S] |
| Visual hierarchy | Cột tên cố định bên trái, đậm hơn; các cột khác ngang nhau | [Ư] |
| Visual cohesion | Một màu kẻ duy nhất cho mọi đường, nên lưới đọc như một mặt phẳng | [S] |
| Micro-interactions | Không đo được | – |

**Vì sao tinh tế.** Attio giữ đủ lưới ô như bảng tính mà không nặng, vì kẻ dọc và kẻ ngang nhạt như nhau và rất nhạt. Đây là bằng chứng lưới kín vẫn có thể nhẹ.

## 7. Đặt cạnh HTH

| | Mercury [Q] | Stripe [Q] | Attio [Ư] | HTH [Q] |
|---|---|---|---|---|
| Cao dòng bảng | 51 | 39 | 36 | **35** |
| Chữ từ 600 trở lên, cả màn | 0% | 29% | không biết | 26% (bản dựng 16 chuyến) |
| Chữ từ 600 trở lên, ngoài các dòng bảng | 0% | không tách được | không biết | **67%** |
| Tương phản kẻ ngang với trắng | 1,13 | 1,16 | 1,15 | 1,19 |
| Tương phản viền đậm nhất hay dùng | 1,31 | 1,44 | không biết | **2,41** |
| Màu chữ khác nhau | 8 | 6 | không biết | **12** |

Kẻ dòng của HTH đã nhẹ ngang Mercury. Chỗ nặng là viền nút, chữ đậm và nền cột.

## 8. Mang về gì, không mang gì

| Mang về | Từ | Dùng ở |
|---|---|---|
| Một số lớn, nhẹ nét, có chỗ trống quanh nó | Mercury | Còn nợ hiện tại |
| Đơn vị tiền nhạt, số đậm | Stripe | Mọi số tổng |
| Menu lùi lại khi đã vào việc | Linear | Menu navy bên trái |
| Kẻ ngang và dọc cùng một màu rất nhạt | Attio | Bảng chuyến |
| Một họ xám cho chữ, viền, nền | Cả bốn | Cả bộ màu |

Không mang về:

- **Dòng 51px của Mercury.** Màn này để nhập 16 chuyến trở lên.
- **Chữ mờ tương phản 3 của Attio.** Người dùng chính trên 40 tuổi, giữ từ 4,5 trở lên.
- **Nút chỉ hiện khi rê chuột.** Đã bị người dùng HTH loại một lần.
- **Mặc định của AG Grid và SAP.** Chỉ học cách thao tác và cách báo lỗi, đúng như đã duyệt.
