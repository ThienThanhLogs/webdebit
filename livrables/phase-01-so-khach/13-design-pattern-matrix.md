# 13 · Design Pattern Matrix: Sổ khách

Phase 01, ngày 19/12/2026. Rút từ [12 · Industry Benchmarking](12-industry-benchmarking.md). Mã `02a` là số hình; nhãn **[Q] [Đ] [S]** như ở tài liệu 12. Chưa thiết kế giao diện, chưa sửa code.

## 1. Kết luận

1. **28 pattern được xét: học 17, học một phần 4, thử trước 1, không học 6.**
2. **Sáu pattern trả lời thẳng các câu đã chốt:** cột xếp hạng (Q4), xem lại trước khi ghi (Q11), cửa vào việc hiếm (Q8), đếm riêng từng loại việc (Q16), số trước và sau trong hộp (Q17), cột là trục riêng (Q18).
3. **Một pattern mới đáng thêm vào danh sách:** tổng của vùng ô đang chọn, như Excel. Chưa ai yêu cầu, nên ghi là đề xuất.
4. **Q19 chưa quyết.** Mục 4 có kịch bản thử với người nhập.
5. **Về Art Direction,** khuyến nghị lai hai hướng: phần đọc theo "sổ cái tĩnh", phần gõ theo "bảng tính chuyên nghiệp" ([mục 5](#5-cơ-sở-chọn-art-direction)).

## 2. Cách đọc

| Cột | Nghĩa |
|---|---|
| **Applicability** | Cao: cùng bài toán, dùng được với luật tiền và thiết bị của HTH. Vừa: phải sửa lại mới dùng được. Thấp: khác bài toán |
| **Recommendation** | **Học** · **Một phần** · **Thử trước** · **Không học** |

Cột Trade-off và Applicability là suy luận của tôi **[S]**, trừ chỗ ghi khác.

## 3. Ma trận

### Đầu sổ và số nợ

| # | HTH problem | Reference product | Design pattern | Why it works | Trade-off | Applicability | Recommendation |
|---|---|---|---|---|---|:-:|---|
| P1 | Mở sổ phải biết ngay còn nợ bao nhiêu | Mercury `18a` [Q], Xero `01a` [Đ] | Một số lớn nhất màn, nhãn nhỏ đi kèm | Mắt có đúng một điểm tới trước | Các số khác phải chịu nhỏ đi | Cao | **Học.** Chỉ "Còn nợ hiện tại" ở bậc lớn nhất |
| P2 | Số nợ và nơi sinh ra nợ cách xa nhau | Xero `01a` [Đ] | Bấm số tổng thì tới đúng phần chưa trả | Câu trả lời cũng là lối vào | Người dùng có thể không biết số bấm được | Vừa | **Một phần.** Bấm "Còn nợ hiện tại" thì tới kỳ cũ nhất còn nợ. Chưa hỏi PO |
| P3 | Bảng giá, VAT, làm mới chiếm chỗ của việc hằng ngày (Q8) | Stripe `01b` [Đ], Mercury `09a` [Q] | Một cửa cho việc hiếm, cạnh tên đối tượng | Vị trí nói rõ lệnh này thuộc về ai | Thêm một lần bấm | Cao | **Học.** Bảng giá, VAT vào ⋯ của sổ. Làm mới booking ở cấp cả web |
| P4 | VAT phải nhận ra được khi đã vào menu (Q8) | Carbon [Đ] | Trạng thái bình thường thì chữ thường, khác thường mới có nhãn | Nhãn giữ được trọng lượng | Phải định nghĩa "khác thường" | Cao | **Học.** 8/259 sổ có VAT: chỉ các sổ đó hiện chữ "VAT" |
| P5 | Đầu sổ ăn chiều cao khi đã cuộn xuống bảng | SAP `01c` [Q] | Đầu trang co lại, còn tên và nút | Vẫn biết đang ở khách nào | Trang nhảy lúc co nếu làm vụng | Vừa | **Một phần.** Giữ tên và số nợ khi cuộn; phần dính không cao quá một dòng |
| P6 | Phép cộng của tháng lẫn vào phần khác | Mercury `02a` [Q] | Ba số xếp ngang | Đọc một lượt, ít tốn cao | Mất dạng phép tính | Thấp | **Không học.** Người dùng đã loại dải ngang ngày 16/12 |
| P7 | "Nợ đầu tháng 0" nặng bằng số có tiền | Mercury `02c` [Q] | Số bằng 0 thì nhạt | Vẫn đủ phép tính mà mắt lướt qua | Nhạt quá thì không đọc được | Cao | **Học.** Giữ đủ bốn dòng, số 0 dùng màu chữ phụ |

### Bảng chuyến và cột

| # | HTH problem | Reference product | Design pattern | Why it works | Trade-off | Applicability | Recommendation |
|---|---|---|---|---|---|:-:|---|
| P8 | 36/36 sổ kéo ngang ở laptop (Q4) | SAP `08a` [Q] | Mỗi cột có mức quan trọng, hẹp thì lùi từ thấp lên | Máy tự lo, cột chính không mất | Hai máy thấy hai bộ cột | Cao | **Học.** Cột trống lùi trước; cột có tiền và Thành tiền không tự ẩn |
| P9 | Không biết mình đang thiếu cột nào | Airtable [Đ], SAP `08d` [Q] | Nút ghi số cột đang ẩn | Không giấu trong im lặng | Thêm một dòng chữ | Cao | **Học.** "Đang ẩn 7 cột trống", bấm là mở |
| P10 | Bật tắt cột lẫn với kiểu xem (Q18) | Attio `08b`, Ramp `08c` [Đ] | Một danh sách cột riêng: tích, xếp, Reset, cột khóa mờ | Học một lần, dùng cho mọi cột | Danh sách dài khi nhiều cột | Cao | **Học.** Tách khỏi Đối soát và Chi tiết |
| P11 | Cài đặt cột nặng nề | SAP `08d` [Q] | Hộp bốn tab: cột, xếp, lọc, nhóm | Đủ cho bảng trăm cột | Học lâu, phải bấm OK | Thấp | **Không học.** Bảng có 16 cột |
| P12 | Thanh nút 44px, dòng nợ 38px, dòng chuyến 35px | Carbon `06b` [Đ] | Tiêu đề, thanh nút, dòng cùng một cỡ | Bảng nhìn liền một khối | Nút nhỏ đi trên máy tính | Cao | **Học.** Điện thoại vẫn giữ nút 44px |
| P13 | Muốn thoáng hay muốn dày | Airtable [Đ] | Người dùng chọn một trong bốn chiều cao dòng | Ai cũng vừa ý | Thêm nút, mỗi người một hình | Thấp | **Không học.** 35px đã dày hơn Mercury (50) và AG Grid (42) |
| P14 | Cộng thử vài dòng phải chép sang Excel | AG Grid `16b` [Q] | Chọn vùng ô thì đáy bảng ghi tổng, số ô | Trả lời ngay tại chỗ, đúng thói quen Excel | Một hàng ở đáy, chỉ hiện khi chọn | Cao | **Học, đề xuất mới.** Sổ khách đã cho chọn vùng ô để chép |

### Nhập và sửa

| # | HTH problem | Reference product | Design pattern | Why it works | Trade-off | Applicability | Recommendation |
|---|---|---|---|---|---|:-:|---|
| P15 | Gõ nhầm giá chỉ biết sau khi ghi | AG Grid `07a` [Q] | Ô báo lỗi lúc tay còn ở ô | Sửa ngay, không phải tìm lại | Báo sớm quá thì phiền khi đang gõ dở | Cao | **Học.** Báo khi rời ô, giữ chữ đã gõ |
| P16 | Nhận giá cả booking là từng ô một (Q1) | AG Grid `07b` [Q] | Gom nhiều thay đổi, ghi hoặc bỏ một lần | Có đường lùi trước khi vào sổ | Sinh trạng thái "đã gõ, chưa ghi" | Vừa | **Một phần.** Chỉ trong bảng xem lại của Q1, không áp cho cả bảng chuyến |
| P17 | Điều chỉnh cả tháng bấm Enter là ghi (Q17) | Stripe `14a` [Đ] | Số trước và số sau trong hộp, đổi theo lúc gõ | Sai dấu là thấy ngay | Chờ máy chủ tính thử | Cao | **Học.** "Còn nợ cuối T12: 80 → 78 triệu" |
| P18 | Nút "Lưu", "OK" không nói làm gì | Stripe `14a` [Đ] | Nút gọi tên hậu quả | Đọc nút là đủ | Nút dài hơn | Cao | **Học.** "Ghi điều chỉnh −2 triệu" |

### Phiếu thu

| # | HTH problem | Reference product | Design pattern | Why it works | Trade-off | Applicability | Recommendation |
|---|---|---|---|---|---|:-:|---|
| P19 | Không biết tiền trừ vào kỳ nào cho tới khi đã ghi (Q11) | QuickBooks [Đ] | Bảng "trừ vào khoản nào, bao nhiêu", phần dư gọi tên riêng | Thấy tiền đi đâu trước khi ghi | Thêm một bước | Cao | **Học phần xem.** Dùng trong hộp Xem lại |
| P20 | Cho người dùng tự chọn kỳ để trừ | QuickBooks [Đ] | Tích từng hóa đơn rồi chỉnh số | Linh hoạt | Trái luật nợ cũ trước của HTH | Thấp | **Không học** |
| P21 | Khối phiếu trống vẫn chiếm chỗ, 26/36 sổ | Carbon `17b` [Đ] | Chỗ trống nói việc làm tiếp, chỗ nhỏ thì chỉ chữ | Biết là trống thật, có lối đi | Câu dài thì lại thành chỗ phải đọc | Cao | **Học.** Còn một nút "+ Ghi phiếu thu" |

### Việc cần xử lý và trạng thái

| # | HTH problem | Reference product | Design pattern | Why it works | Trade-off | Applicability | Recommendation |
|---|---|---|---|---|---|:-:|---|
| P22 | Năm chỗ báo việc, hai chỗ đếm khác nhau (Q16) | Ramp `11b` [Đ] | Đếm riêng từng loại, tách việc chờ người khác | Đọc là biết phải làm gì | Nhiều loại thì nhiều chữ | Cao | **Học.** "8 chuyến chưa có giá · 2 phụ phí cần xem" |
| P23 | Một con số gộp | Mercury, số "11" ở menu [Q] | Một số cho mọi việc | Rất gọn | Không nói việc gì, cộng khác đơn vị | Thấp | **Không học** |
| P24 | Biết có việc mà phải tự tìm dòng | SAP `11c` [Q] | Bấm việc thì nhảy tới đúng ô | Không phải dò bảng 220 dòng | Phải giữ chỗ khi bảng vẽ lại | Cao | **Học** |
| P25 | Nhãn nhiều kiểu, nhiều màu | SAP `12a` [Q], Carbon [Đ] | Hình và chữ đi cùng màu; không có việc thì không nhãn | Không phụ thuộc màu | Phải bỏ bớt nhãn quen mắt | Cao | **Học.** Bỏ màu trước, thêm hình sau |

### Thao tác

| # | HTH problem | Reference product | Design pattern | Why it works | Trade-off | Applicability | Recommendation |
|---|---|---|---|---|---|:-:|---|
| P26 | Chọn nhiều dòng: 301 ô tích đứng sẵn (Q19) | Mercury `09a`, AG Grid `09b` [Q], Linear `09c` [Đ] | Ba cách chọn dòng | Xem mục 4 | Xem mục 4 | Chưa rõ | **Thử trước** |
| P27 | Thanh việc hiện ra làm bảng nhảy | Carbon `09d`, Mercury `09a` [Q] | Thanh việc hiện vào chỗ có sẵn hoặc nổi ở đáy | Con trỏ vẫn ở đúng dòng | Nổi ở đáy thì che dòng cuối | Cao | **Một phần.** Thay chỗ thanh bảng như Carbon; phải giữ lối quay lại |
| P28 | Thao tác dòng ẩn tới khi rê chuột | Linear `09c` [Đ] | Chỉ hiện khi rê | Màn rất sạch | Điện thoại không có, khó tự tìm | Thấp | **Không học** cho ⋯: đã loại ngày 3/12 |

## 4. Q19: ba cách chọn dòng

**Hôm nay** bảng có hai kiểu chọn cùng lúc: ô tích ở cột STT để xóa hoặc thêm phụ phí, và kéo chuột qua các ô để chép sang Excel. Chọn cách nào cũng phải giữ được cả hai việc.

| | A · Ô tích thường trực | B · Bấm số STT | C · Ô tích theo ngữ cảnh |
|---|---|---|---|
| Ai đang dùng | Mercury `09a`, Carbon `09d` [Q], Airtable [Đ] | AG Grid `09b` [Q], Excel | Linear `09c` [Đ] |
| Cách chọn | Tích từng dòng | Bấm số; Shift+bấm chọn dải; Ctrl+bấm chọn rời | Bấm "Chọn nhiều dòng" trong ⋯, hoặc rê vào STT, thì ô tích mới hiện |
| Tự phát hiện được không | Có, nhìn là biết | Người quen Excel thì có; người khác thì không **[S]** | Chỉ khi có lối vào bằng chữ |
| Ô đứng sẵn ở sổ 220 chuyến | 220 | 0 | 0 |
| Chọn 20 dòng liền nhau | 20 lần bấm, trừ khi thêm Shift | 2 lần bấm | 1 lần vào chế độ, rồi như A |
| Chọn 3 dòng rời | 3 lần bấm | 3 lần bấm và phải giữ Ctrl | 1 + 3 lần bấm |
| Điện thoại | Được, vùng chạm nhỏ | Không có Shift, Ctrl | Được, hợp nhất |
| Dễ nhầm ở đâu | Tích nhầm khi định bấm vào dòng | Tưởng là chọn để chép, hóa ra thanh xóa hiện ra | Quên thoát chế độ chọn |
| Đổi so với hôm nay | Không | Nhiều | Vừa |

Ba ghi chú trước khi thử:

- **B chỉ an toàn nếu bấm số cũng chép được.** Trong AG Grid, bấm số là chọn cả dòng như một vùng ô. Nếu ở HTH bấm số chỉ để xóa thì trái thói quen Excel.
- **C không dùng kiểu rê chuột của Linear làm lối duy nhất.** Người dùng đã loại "chỉ hiện khi rê chuột" cho thùng rác. C phải có lối vào bằng chữ.
- **A và B ghép được:** số STT bấm được, ô tích hiện ở những dòng đã chọn. Chỉ thử ghép nếu A và B mỗi cách thắng ở một việc.

### Kịch bản thử với người nhập

Bản bấm thử với dữ liệu giả, một sổ 40 chuyến. Mỗi người làm cả ba cách, đổi thứ tự giữa người này và người khác để không cách nào được lợi vì làm sau.

| Việc | Đo |
|---|---|
| 1. "Xóa ba chuyến này", chỉ vào ba dòng rời, không hướng dẫn gì | Giây tới lần chọn đúng đầu tiên. Có tự tìm ra không |
| 2. "Thêm phí nâng cho 12 chuyến liền nhau" | Số lần bấm, số giây |
| 3. "Chép 5 dòng sang Excel" | Có bị vướng vào thanh xóa không |
| 4. Đang chọn thì đổi ý, sửa giá một dòng khác | Có biết cách bỏ chọn không |
| 5. Làm lại việc 1 trên điện thoại | Bấm trượt mấy lần |

**Cách quyết.** Loại cách nào có người không tự làm được việc 1, hoặc chọn nhầm dòng để xóa mà không nhận ra. Trong các cách còn lại, chọn cách nhanh hơn ở việc 2 và 3. Nếu ngang nhau, giữ A vì không ai phải học lại.

**Giới hạn.** Đội nhập liệu ít người, nên kết quả dùng để loại cách hỏng, không đủ để nói cách nào nhanh hơn bao nhiêu phần trăm.

## 5. Cơ sở chọn Art Direction

Ba hướng rút từ các sản phẩm đã xem. Đây là hướng nhìn, chưa phải bản vẽ.

| | A · Sổ cái tĩnh | B · Bảng tính chuyên nghiệp | C · Bàn điều hành |
|---|---|---|---|
| Lấy từ | Mercury, Stripe | AG Grid, Airtable, Attio | SAP, Ramp |
| Cảm giác | Yên, ít màu, một số lớn | Lưới rõ, dày, theo phím | Hàng chờ việc, số đếm, trạng thái |
| Tách nhóm bằng | Khoảng cách và chữ | Đường kẻ mảnh | Khung, tab, nhãn |
| Đọc số nợ | **Mạnh nhất** | Số nợ chìm vào lưới | Số đếm việc lấn số tiền |
| Nhập giá cả buổi | Thoáng quá: Mercury hiện 4 dòng ở 1265×560 dù màn đó chỉ để đọc | **Mạnh nhất** | Phải qua nhiều màn |
| Thấy việc còn lại | Yếu | Vừa | **Mạnh nhất** |
| Rủi ro ở HTH | Mất dòng trên laptop | Lạnh và đều, khó thấy đâu là chính | Thêm lớp, trái mục tiêu tối giản |

**Khuyến nghị: A cho phần đọc, B cho phần gõ.** Đầu sổ và khối tháng yên như một trang sổ cái, bảng chuyến làm việc như một bảng tính. Từ C chỉ lấy một thứ: bấm vào việc thì tới đúng ô (P24).

Ví dụ với một sổ 8 chuyến: mắt gặp "Còn nợ 80 triệu" trước, rồi bốn dòng phép cộng cùng một cỡ chữ, rồi tới lưới 35px không màu. Màu chỉ xuất hiện ở "2 chuyến chưa có giá".

**Giữ nguyên dù chọn hướng nào:** tông màu chung của cả web, dòng chuyến 35px, bốn dòng của phép cộng, ⋯ luôn hiện, cột Thành tiền luôn thấy, dải tháng đứng sẵn, một nút đặc màu duy nhất.

### Câu phải trả lời khi bắt đầu Art Direction

| Câu | Vì sao cần |
|---|---|
| Chọn A, B, C hay bản lai | Quyết mọi thứ còn lại |
| Còn bao nhiêu màu chữ | Hôm nay 13, Mercury 7. Mỗi màu còn lại phải có một nghĩa |
| Nhóm tách bằng kẻ hay bằng khoảng cách | Kẻ tiết kiệm chiều cao, khoảng cách yên hơn |
| Số nợ lớn tới đâu | Lớn quá thì ăn vào chiều cao của bảng trên laptop |

## 6. Việc còn lại

- **Q19** chờ bản bấm thử và buổi thử với người nhập.
- **P2** (bấm số nợ) và **P14** (tổng vùng chọn) là đề xuất mới, chưa có trong quyết định nào.
- Nhận xét về Linear, Attio, Airtable, Ramp, Xero, QuickBooks dựa trên tài liệu của hãng. Nếu một pattern trong đó thành phần chính của thiết kế thì nên xem bản thật trước.
