<!-- du-lieu-gia: 1.254.860.000 165.200.000 MAUU1000101 -->
# 16 · Art Direction: ba hướng A, B, C cho Sổ khách

Phase 02, ngày 19/12/2026. Mô tả ba ngôn ngữ thị giác, thử phông, thử cao dòng và nhận xét theo tám tiêu chí. Xem cùng [bản bấm được A/B/C](17-style-tiles.html). Căn cứ: [14](14-visual-design-benchmarking.md) và [15](15-hth-visual-dna.md).

**Đã chọn bản lai D** ngày 19/12/2026 ([SK-PHASE-02](../../docs/decisions/sk-phase-02.md)). Nội dung dưới giữ nguyên như lúc trình. Chưa đổi token, CSS hay bố cục của web.

## 1. Năm thuộc tính, nói bằng việc nhìn thấy được

| Thuộc tính | Trên Sổ khách nghĩa là | Kiểm bằng |
|---|---|---|
| **Precise** | Số thẳng một mép phải tới từng điểm ảnh, kể cả khi có dấu trừ hay chữ "đ" | Đo mép phải cột tiền |
| **Calm** | Màn không có việc gì thì không có màu nào gọi | Đếm màu khi sổ đủ giá, đủ cước |
| **Refined** | Ít loại chữ đậm, một họ xám, nét mảnh | Đếm độ đậm, màu chữ, kiểu viền |
| **Efficient** | Không mất chuyến nào trên màn 1280 so với hiện tại, gõ như cũ | Đếm chuyến thấy trọn |
| **Trustworthy** | Số nào cũng đọc được nghĩa: thiếu, chờ xem, bằng 0 nhìn khác nhau | Hỏi người nhập |

## 2. So sánh công bằng

Bốn bản (A, B, C và Hiện tại) vẽ từ **cùng một đoạn mã**. Giống nhau: khách, 16 chuyến, hai phiếu thu, thứ tự khối, cột, nút, chữ trên màn, dòng 35px, khổ màn. Chỉ khác: phông, màu, độ đậm, viền, khoảng đệm, bo góc, cách thể hiện trạng thái.

Bản "Hiện tại" dựng lại bằng token đang chạy nhưng theo cấu trúc đã chốt ở Phase 00 và 00B. Nó là mốc so màu và chữ, không phải ảnh chụp web thật.

## 3. Ba hướng

### A · Financial Minimalism

Mượn Mercury và Stripe. **Một con số lớn, mọi thứ khác lùi lại.**

- Nền trắng, không khung thẻ. Khối tách nhau bằng chỗ trống và một kẻ ngang mờ.
- Số nợ 28px nhưng chỉ đậm 500. Không chữ nào tới 600.
- Navy `#16324f` là màu nhấn duy nhất: menu và nút Ghi phiếu thu.
- Cột mô tả (hãng tàu, shipper, tuyến) chữ xám; cột tiền chữ đậm mực. Mắt đi thẳng tới tiền.
- Việc cần để ý là chữ cam kèm một chấm. Không tô nền.

### B · Precision Workspace

Mượn Linear và Attio. **Ô nào việc nấy, mép nào cũng thẳng.**

- Nền xám rất nhạt, khối trắng viền 1px, không bóng.
- Lưới kẻ ngang và dọc cùng màu `#eceff3`, gần như không thấy nhưng giữ mắt đúng cột.
- Khoảng cách chặt, nút 32px, bo 6px, icon nhỏ hơn.
- Thiếu giá, thiếu cước là nhãn nhỏ có viền nằm trong ô.
- Menu navy lùi lại: chữ mờ hơn A và C.

### C · Refined Enterprise

Giữ gần nhất web đang chạy. **Vẫn là HTH, bớt ồn.**

- Segoe UI, nền xám, thẻ trắng, tab tháng dính thẻ như hiện tại.
- Ba nhóm cột còn màu nhưng chỉ ở đầu cột, nhạt hơn. Thân bảng trắng, số một màu mực.
- Chữ đậm 700 chỉ còn ở số nợ và dòng Cộng.
- Mực và xám chuyển sang cùng sắc với navy.
- Ô thiếu giữ nền vàng, nhạt hơn. Phụ phí chờ xem giữ góc tam giác.

### Trị số

| | Hiện tại | A | B | C |
|---|---|---|---|---|
| Phông | Segoe UI | Inter | Inter | Segoe UI |
| Độ đậm dùng | 400, 600, 700, 800 | 400, 450, 500, 520 | 400, 450, 500, 600 | 400, 600, 700 |
| Chữ từ 600 trở lên, ngoài dòng bảng | 57% | 0% | 16% | 47% |
| Số nợ | 22px, 800 | 28px, 500 | 22px, 600 | 22px, 700 |
| Nền trang | `#e9ecf0` | `#ffffff` | `#f6f7f9` | `#edf0f4` |
| Mực chính, phụ, mờ | `#1a1a19` `#52514e` `#64625c` | `#16202d` `#4b5767` `#667181` | `#1c222b` `#545e6b` `#69737f` | `#17212e` `#4c5867` `#616c7a` |
| Màu chữ khác nhau | 12 | 7 | 9 | 10 |
| Màu nền khác nhau | 15 | 5 | 12 | 12 |
| Kẻ bảng | Ngang | Ngang, mờ nhất | Ngang và dọc | Ngang, vạch chia nhóm cột |
| Bo góc nút, thẻ | 8, 10 | 8, không thẻ | 6, 8 | 8, 8 |
| Tương phản chữ thấp nhất | 4,85 | 4,95 | 4,82 | 5,34 |

Số đếm lấy trên bản xem ở 1920×1080, 16 chuyến. C giảm màu và giảm mức đậm nhất, nhưng tỉ lệ chữ đậm vẫn gần bản hiện tại vì đầu cột, nhãn và nút còn ở mức 600.

## 4. Thử phông

Cùng dữ liệu, cùng cỡ. Số đo do trình duyệt đo ở 14px.

| | Segoe UI | Inter | IBM Plex Sans |
|---|---|---|---|
| Rộng của 1.254.860.000 | 84,6px | 102,1px (+21%) | 95,4px (+13%) |
| Rộng của MAUU1000101 | 93,4px | 106,4px (+14%) | 98,0px (+5%) |
| Rộng của "Kho lạnh Ngã Bảy, Đắk Lắk" | 165,2px | 177,6px (+8%) | 165,9px |
| Chữ số rộng bằng nhau | Có | Có, phải bật | Có sẵn |
| Dấu tiếng Việt chồng (ẫ, ỗ, ữ) | Đủ | Đủ | Đủ |
| Dấu trừ thật "−" | Đủ | Đủ | Đủ |
| Chữ Hán | Rơi về phông máy | Rơi về phông máy | Rơi về phông máy |
| Có mức đậm 500 | Không | Có | Có |
| Tải thêm | 0 | Chừng 88 KB, một lần | Chừng 59 KB, một lần |

Điều rút ra:

- **Inter đẹp hơn ở số lớn, tốn chỗ hơn ở bảng.** Ở màn 1280, cột Shipper và Tuyến bị cắt sớm hơn Segoe UI. Số tiền, ngày và số container không bị cắt ở cả ba phông.
- **Plex là điểm giữa:** chữ tiếng Việt rộng như Segoe UI, số rộng hơn 13%. Nét có cá tính, hợp giọng kỹ thuật.
- **Segoe UI không có mức 500.** Trình duyệt hiện 500 thành 400. Muốn kiểu "đậm vừa" của A và B thì phải đổi phông.
- **Chữ cùng cỡ trông to hơn một chút ở Inter và Plex** (chữ x cao 52% so với 50%).

Thử trên bản xem: mục **Phông chữ**, hoặc đổi phông ngay trên màn lớn bằng ô Phông.

## 5. Thử cao dòng

Số chuyến thấy trọn. Bản hiện tại dòng 35px: 11 chuyến ở 1280×800, 4 chuyến ở 1265×560.

| Màn 1280×800 | 32px | 35px | 36px | 40px |
|---|---|---|---|---|
| Hiện tại | 12 | 11 | 11 | 10 |
| A | 10 | 10 | 9 | 8 |
| B | 12 | 12 | 11 | 10 |
| C | 11 | 11 | 10 | 9 |

| Màn 1265×560 | 32px | 35px | 36px | 40px |
|---|---|---|---|---|
| Hiện tại | 5 | 4 | 4 | 4 |
| A | 3 | 3 | 3 | 2 |
| B | 5 | 5 | 5 | 4 |
| C | 4 | 4 | 4 | 3 |

- **32px** thêm nhiều nhất một chuyến. Nhãn của B gần chạm kẻ dòng.
- **36px** vào đúng lưới 4px, mất nhiều nhất một chuyến ở 1280×800 và không mất chuyến nào ở 1265×560.
- **40px** dễ bấm hơn, mất một đến hai chuyến ở 1280×800.
- Ở 1920×1080 cả 16 chuyến vẫn thấy trọn với dòng 35px ở mọi hướng.

Chỗ quyết định số chuyến là **chiều cao phần trên bảng**, không phải cao dòng. Ở 1280×800, bảng bắt đầu ở 446px với A và 380px với B.

Đây là thử nghiệm. Token 35px chưa đổi.

## 6. Nhận xét theo tám tiêu chí

Nhận xét của người thiết kế, có số thì lấy số đo. Chưa thử với người nhập. Không cộng điểm.

| Tiêu chí | A | B | C |
|---|---|---|---|
| **Perceived quality** | Gần phần mềm tài chính cao cấp nhất. Sổ ít chuyến thì trông trống | Chính xác, gọn. Dễ giống công cụ công nghệ nói chung | Gọn hơn hiện tại thấy rõ. Bước nhảy nhỏ nhất |
| **Readability** | Mắt tới tiền trước. Cột chữ nhạt hơn, người tìm theo shipper sẽ thấy | Mọi cột cùng mực, kẻ dọc giúp dò số | Phông quen, đầu cột đậm, số thoáng nhất ở 1280 |
| **Visual hierarchy** | Rõ nhất: 28px so với 14px | Phẳng hơn, các khối ngang hàng | Số nợ navy đậm; khối nào cũng có khung |
| **Information density** | Ít hơn hiện tại 1 chuyến | Nhiều hơn hiện tại 1 chuyến | Bằng hiện tại |
| **Financial clarity** | Phép cộng thoáng. Không còn màu nhóm cột, phải đọc tên cột | Ô thiếu là nhãn, dễ thấy trong lưới. Không còn màu nhóm cột | Nhìn màu đầu cột là biết nhóm. Ô thiếu dễ thấy nhất |
| **Brand consistency** | Còn navy; bỏ thẻ, tab và màu cột | Còn navy; bỏ tab và màu cột | Nhận ra ngay là web cũ |
| **Long-session comfort** | Ít nét, ít màu. Cả màn trắng nên sáng | Nhiều nét nhất. Nền dịu | Nền dịu, không phải làm quen lại |
| **Implementation complexity** | Cao | Cao | Thấp |

Dùng cả ngày và đọc rõ là hai cột yếu chứng cứ nhất: cần người nhập ngồi thử mới biết.

### Làm thật thì phải đụng gì

| Việc | A | B | C |
|---|---|---|---|
| Đổi giá trị biến màu | Có | Có | Có |
| Thêm phông vào web, sửa chính sách bảo mật ở phần máy chủ | Có | Có | Không |
| Đổi khung thẻ ở các trang khác để đồng bộ | Nhiều | Vừa | Ít |
| Thay [SO-GON-08](../../docs/decisions/so-gon-08.md) mục 2 (ba nhóm màu cột) | Bỏ | Bỏ | Đổi sắc độ |
| Thay [CHUAN-GIAO-DIEN-01](../../docs/decisions/chuan-giao-dien-01.md) mục 6 (bốn mức đậm, không dùng 500) | Có | Có | Chỉ bỏ 800 |
| Chụp lại ảnh mẫu, sửa test đo màu và chữ | Nhiều | Nhiều | Vừa |

Màu và phông là của cả web, không của riêng Sổ khách. Chọn hướng nào thì các trang khác đi theo hướng đó.

## 7. Đánh đổi chính

- **A đổi một chuyến lấy sự yên tĩnh.** Hợp nếu màn này được mở để xem nợ và nói chuyện với khách nhiều hơn để gõ.
- **B đổi sự quen mắt lấy chỗ.** Hợp nếu phần lớn thời gian là nhập và dò số theo cột.
- **C đổi mức "lột xác" lấy sự an toàn.** Hợp nếu muốn lên web sớm và không bắt ai làm quen lại.

## 8. Có thể lai

Ba hướng dùng chung cấu trúc nên ghép được. Những mảnh ghép không chọi nhau:

| Mảnh | Lấy từ | Đặt vào | Được gì |
|---|---|---|---|
| Phần trên bảng: số nợ lớn nhẹ nét, phép cộng không khung | A | B hoặc C | Thứ bậc rõ, bảng vẫn chặt |
| Lưới kẻ ngang dọc rất nhạt | B | C | Dò cột dễ hơn mà không thêm màu |
| Đầu cột ba nhóm màu nhạt | C | A hoặc B | Giữ cách nhìn nhóm cột quen thuộc |
| Một sắc xám cùng navy | Cả ba | – | Nên có ở hướng nào cũng được |

Khó ghép: phông Inter với ô vàng của C (hai giọng khác nhau), và chữ mô tả nhạt của A với lưới dọc của B (cột nhạt lại bị đóng khung).

## 9. Cần Product Owner chọn

1. Chọn A, B, C, hoặc một bản lai ở mục 8.
2. Nếu chọn A hoặc B: đồng ý thêm phông cho cả web.
3. Nếu chọn A hoặc B: đồng ý bỏ ba nhóm màu cột.

Cao dòng để lại tới khi chọn xong hướng.

## 10. Đã kiểm và chưa kiểm

| Đã kiểm trên bản xem | Kết quả |
|---|---|
| Số tiền, ngày, số container ở 1920×1080, 1280×800, 1265×560, 390×844; bốn bản, bốn cách chọn phông | Không ô nào bị cắt |
| Cuộn ngang cả màn | Không có |
| Tương phản chữ | Từ 4,82 trở lên |
| Sửa ô, Enter, Tab, Esc, menu, ngăn xem lại phiếu | Chạy; dòng Cộng và số nợ đổi theo |

Chưa kiểm: người nhập thật dùng thử, màn in, các trang khác của web, tên khách rất dài, sổ trên 60 chuyến.
