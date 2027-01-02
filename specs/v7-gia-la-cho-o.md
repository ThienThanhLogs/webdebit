# Sổ khách: đơn giá lạ chờ ở ô, không lấy con trỏ

<!-- du-lieu-gia: 72.000.000 74.000.000 75.000.000 7.100.000 71.000.000 73.000.000 76.000.000 77.000.000 78.000.000 8.000.000 80.000.000 88.000.000 800.000.000 -->

Trạng thái: ĐÃ CHỐT hướng làm (người dùng chọn bản A trong hai bản phác của thẻ v400, 26/12/2026). Đã có mã ở nhánh `claude/gia-la-cho-o`, chưa lên web: chờ một phiên riêng review và người dùng gõ thử. Điểm ghi *(tự chọn)* là ĐỀ XUẤT của Claude, người dùng xem cùng bản chạy được.

Initiative: [SK-001](../product/initiatives/sk-001.md). Quyết định: [`GIA-DON-VI-01`](../docs/decisions/gia-don-vi-01.md), phần sửa đổi 26/12/2026.

## Bài toán và bằng chứng

Người nhập gõ giá theo tờ giấy, mắt không ở trên màn; hai giá liền nhau cách nhau khoảng 2,6 giây (chốt tháng 11, SK-001). Đường chính là Enter đi xuống cột: từ 20/10 tới 26/12/2026, Lịch sử có 255 lần giá rồi giá chuyến kế, 54 lần phụ phí rồi phụ phí chuyến kế, 3 lần giá rồi phụ phí cùng chuyến (chỉ đếm, cách nhau tối đa 25 giây).

Ba chỗ hỏng dưới đây đều dựng lại được trên trang đang chạy (số bịa, Chromium, 26/12/2026; chạy lại sau khi PR 1193 vào `main` vẫn vậy).

**1. Câu hỏi lấy mất con trỏ.** Gõ liền sáu giá, mỗi giá một Enter, hai giá gõ thiếu số 0:

| Chuyến | Trên giấy | Gõ | Trang hôm nay | Bản đã chọn |
| --- | --- | --- | --- | --- |
| 1 | 72.000.000 | 72.000.000 | 72.000.000 | 72.000.000 |
| 2 | 80.000.000 | 800.000 | 75.000.000 | `800.000 ?`, chưa ghi |
| 3 | 74.000.000 | 74.000.000 | 7.100.000 | 74.000.000 |
| 4 | 75.000.000 | 75.000.000 | 76.000.000 | 75.000.000 |
| 5 | 71.000.000 | 7.100.000 | Thiếu giá | `7.100.000 ?`, chưa ghi |
| 6 | 76.000.000 | 76.000.000 | Thiếu giá | 76.000.000 |

Trang hôm nay để ba chuyến mang giá của chuyến khác, mất hẳn giá 74.000.000, không câu báo nào.

**2. Thiếu hay thừa một số 0 hầu như không bị hỏi.** Khoảng đang dùng là 1 triệu đến 1 tỷ đồng. Đo chỉ đọc trên web thật 26/12/2026, chỉ đếm, 10.052 giá có ngày của 239 sổ, thử làm sai từng giá:

| | Khoảng đang dùng | Thêm luật 5 lần |
| --- | --- | --- |
| Gõ thiếu một số 0 thì bị hỏi | 8,4% | 94,3% |
| Gõ thừa một số 0 thì bị hỏi | 1,9% | 97,7% |
| Gõ thiếu hai số 0 thì bị hỏi | 97,8% | 99,7% |
| Giá đúng mà vẫn bị hỏi | 3 giá | 6 giá |

**3. Gõ dư một giá sau chuyến cuối thì đè lên chuyến cuối.** Chuyến cuối vừa ghi 76.000.000, gõ thêm 77.000.000 rồi Enter: sổ còn 77.000.000, không câu báo.

Kết quả cần có: giá gõ sau một giá lạ vẫn vào đúng chuyến; giá lạ không vào nợ khi chưa ai xác nhận; gõ dư không đè giá nào.

## Yêu cầu đã thống nhất

- 24/12/2026, giữ nguyên (`GIA-DON-VI-01` (2)): một câu hỏi ngắn, hai nút; chỉ hành động cố ý là đồng ý; máy không đoán giá đúng.
- 26/12/2026: người dùng xem ảnh Bây giờ, A, B và trang gõ thử, rồi trả lời "Pass on all four" cho bốn thẻ cùng lúc, trong đó v400 là A: "The odd price waits in its cell, and the prices you type next go to the right trips".
- Điểm yếu của A đã nói trước khi chọn: số chờ chỉ ở trong tab đang mở, người khác không thấy, đóng tab thì mất (trình duyệt hỏi trước); xác nhận một giá tốn hai lần bấm; gõ sai dưới 5 lần không bị hỏi; sổ mới chỉ có khoảng cố định.
- Không chọn B (ghi luôn rồi đánh dấu để xem lại): giá sai nằm trong nợ tới khi có người trả lời, và phải thêm dữ liệu ở máy chủ.

## Người dùng và luồng

Người nhập sổ, trên máy tính, dồn vào lúc chốt tháng. Điện thoại không đổi: bảng chuyến ở đó chỉ xem.

1. Gõ giá rồi Enter, Tab hoặc bấm sang ô khác, như nay. Giá thường thì lưu như nay.
2. Giá lạ: ô hiện `800.000 ?` trên nền vàng, chưa gửi gì. Con trỏ đi tiếp y như vừa lưu. Không hộp nào mở ra.
3. Dòng tổng hiện nút "1 giá chưa ghi".
4. Người nhập quay lại ô đó, hoặc bấm nút đếm: câu hỏi mở cạnh ô, con trỏ đứng ở ô.
5. Sửa lại, hoặc "Vẫn ghi". Con trỏ về chỗ đang gõ dở; trang không chắc là chỗ nào thì dừng ở dòng tổng.

### Đứng ở ô giá chờ

| Thao tác | Kết quả |
| --- | --- |
| Con trỏ tới ô, bằng cách nào cũng vậy | Câu hỏi "Giá chỉ 800.000 đ?" (hoặc "Giá tới …") mở cạnh ô, con trỏ ở ô. Số không còn lạ thì câu là "Giá 71.000.000 đ chưa ghi." Ở dòng phí lẻ, câu là "Giá 88.000.000 đ?", dòng dưới "Dòng phí lẻ, không phải chuyến" *(tự chọn)*. Sổ đang có giá cho chuyến này thì thêm dòng "Sổ đang có 75.000.000 đ" *(tự chọn)*. Cú bấm chuột đầu tiên chỉ mở câu hỏi, chưa mở ô |
| Gõ chữ số | Câu hỏi đóng, ô mở, chữ số đó thay số chờ, như mọi ô giá |
| Enter, bấm ô lần nữa, hoặc "Sửa lại" | Câu hỏi đóng, ô mở để sửa, có sẵn số chờ |
| Bấm "Vẫn ghi", hoặc phím → rồi Enter hay phím cách liền sau đó | Ghi số chờ vào sổ, qua hàng đợi như giá gõ thường. Sau → mà nhấn phím khác thì con trỏ về ô và phím đó chạy như đang ở ô |
| Esc | Câu hỏi đóng, số vẫn chờ. Con trỏ về chỗ đang gõ dở, không chắc là ô nào thì tới ô dừng; ô này chính là chỗ đó thì đứng yên |
| Esc trong ô đang sửa | Bỏ chữ đang gõ, ô về số chờ |
| Delete, Backspace | Bỏ số chờ, ô về số của sổ ("Thiếu giá" hay giá cũ). Giá trong sổ không bị xóa |
| Đi chỗ khác | Câu hỏi đóng, số vẫn chờ |

Ô chờ đang mở để sửa mà Enter, Tab hay rời ô:

| Trong ô | Kết quả |
| --- | --- |
| Chưa gõ gì | Vẫn chờ, kể cả khi số không còn lạ |
| Để trống, hay gõ đúng bằng giá trong sổ | Bỏ số chờ, không gửi gì |
| Một giá thường | Ghi |
| Một giá lạ khác | Thành số chờ mới |

Chỉ hai việc ghi được giá: "Vẫn ghi", hoặc gõ một giá thường. Enter bao nhiêu lần cũng không ghi một số chờ.

### Con trỏ sau khi trả lời

Luật chỉ có một câu: **trả lời xong, con trỏ về đúng ô đang gõ dở, là ô mà số kế tiếp trên giấy phải vào; trang không chắc là ô nào thì tới ô dừng** (mục sau), số gõ ở đó chỉ được nêu ra ở dòng tổng, không vào chuyến nào. Trả lời là "Vẫn ghi", hoặc Enter ở ô chờ đang sửa; Esc ở câu hỏi cũng vậy. Tới giá chờ bằng cách nào cũng thế: chuột, nút đếm, ↑, ⇧Tab, hay sửa một giá ở trên rồi Enter xuống gặp nó.

Trang chỉ thấy phím và chuột, không thấy tờ giấy. Cùng một chuỗi phím có khi là hai việc: gõ lại một giá ở trên là sửa đúng một chỗ, hay là gõ lại cả cột từ đó. Đoán một trong hai thì có lúc các giá gõ sau vào nhầm chuyến, đè giá đã có, mà không ai hỏi. Nên trang nhớ mọi ô có thể: còn từ hai ô trở lên thì dừng, không đoán.

| Từ lúc rời chỗ gõ dở, người nhập đã làm gì | Trả lời xong, con trỏ tới |
| --- | --- |
| Không gõ số nào ở chỗ khác: xem hay mở một ô đã có số, sửa một ô chữ, gõ phụ phí trong khung ô Khác, đi bằng ↑, bấm ra ngoài bảng, trả lời giá chờ khác | Đúng ô đó |
| Rời ô lúc còn gõ dở một số (chuột, nút đếm, ⇧Tab) | Ô ngay sau số đó: số được ghi như nay, như vừa Enter |
| Enter hay ↓ ở chỗ gõ dở mà không gõ gì | Chuyến ngay dưới, đã có giá hay chưa: giấy không có chuyến vừa qua |
| Gõ theo hàng: giá, Tab, phụ phí | Giá của chuyến sau, không phải ô phụ phí của hàng dưới. Phụ phí chưa gõ thì là ô phụ phí ấy. Tab tới ô Khác thì hàng đó xong |
| Thêm một phụ phí ở hàng khác lúc cột giá còn dở, mà dưới hàng đó không còn chuyến trống nào, hay chuyến trống đầu tiên chính là chỗ gõ dở | Đúng ô đó |
| Sửa giá ngay trên chỗ gõ dở | Đúng ô đó: gõ lại một giá hay gõ lại từ đó thì cũng là ô ấy |
| Gõ hay dán liền từ ba số ở phía dưới chỗ gõ dở, xuống cột hay theo hàng, và ô kế tiếp còn trống. Bấm chuột sang hàng khác, không phải chuyến kế tiếp còn phải gõ giá, thì đếm lại | Ô kế tiếp đó: giấy đã sang đây |
| Gõ hết cột giá | Ô dừng |
| Gõ số ở chỗ khác trong các trường hợp còn lại: sửa một giá, lấp chuyến bỏ sót, vừa nhảy sang đoạn khác, thêm phụ phí mà dưới hàng đó còn chuyến trống khác | **Ô dừng.** Số kế tiếp là của ô ngay sau số vừa gõ, hay của chỗ gõ dở |
| Bấm vào một ô trống, hay đi mũi tên tới đó rồi bấm chuột đi, mà chưa gõ | **Ô dừng.** Sắp gõ ở đó, hay chỉ ghé |
| ↓ rồi ↑ lại; đi mũi tên ngang qua chỗ gõ dở rồi đi tiếp; ↓ từ chỗ đó xuống đúng một giá chờ | **Ô dừng.** Bỏ sót chuyến đó, hay chỉ đi ngang |
| Gõ theo hàng mà chuyến dưới đã có giá | **Ô dừng.** Giấy có chuyến đó hay không |
| Gõ ở hàng mà giấy có thể không có (mục dưới), hay gõ thêm ở ô dừng | **Ô dừng**, tới khi gõ liền ba số ở một chỗ |

Ở ô dừng, người nhập ngước lên, bấm vào đúng ô rồi gõ tiếp; số đã gõ vẫn còn ở dòng tổng. Dừng thì tốn một cú bấm, đoán sai thì một giá nằm nhầm chuyến tới lúc đối soát.

**Mấy giá chờ liền nhau.** Cột giá đã gõ hết thì trả lời xong con trỏ xuống giá chờ ngay dưới, trả lời một mạch hết dãy rồi về ô dừng: lúc đó số gõ tiếp chỉ có thể là lời sửa cho giá ngay dưới. Mấy giá như vậy thường cùng một cớ: giá đầu của sổ thiếu một số 0 thì các giá đúng sau nó đều phải chờ, gõ cả cột theo nghìn đồng cũng vậy. Cột còn dở thì tới ô dừng, vì số kế tiếp cũng có thể là giá của chuyến đang gõ dở; nút đếm ngay ở dòng tổng đưa tới giá chờ kế. Hiếm gặp: đo chỉ đọc 25/11 tới 24/12/2026, 182 giá do người gõ có 4 giá bị sửa lại trong 24 giờ mà lệch quá 3 lần, không lần nào hai giá liền nhau.

- Mỗi tháng là một tờ giấy, nhớ chỗ gõ dở riêng: đổi sang tháng khác xem hay gõ rồi quay lại thì chỗ cũ còn nguyên. Tháng chưa gõ gì thì trả lời xong xuống hàng dưới như mọi lần Enter. Nút đếm mở tháng khác thì trả lời xong về cả tháng bấm nút. Từng quên chỗ ngay cú bấm đầu ở tháng khác: số kế tiếp đè giá của chuyến dưới ô vừa trả lời (lượt kiểm riêng).
- Ô Khác và ô chữ không bao giờ là chỗ gõ dở: đứng ở đó gõ thẳng một số thì số không vào đâu.
- Đang gõ phụ phí mà một ô giá vẫn có thể là chỗ gõ dở thì trang không bao giờ bỏ ô giá đó: giá rơi vào ô phụ phí là ghi luôn, không ai hỏi, còn phụ phí rơi vào ô giá thì bị hỏi vì quá nhỏ.
- Dán một cột số là gõ liền từng ấy số. Dán theo số container thì không biết giấy tới đâu: chỗ gõ dở đứng yên, chính nó vừa được dán thì dời xuống ô kế dưới mà lượt dán không điền. Dán cột phụ phí lúc cột giá còn dở là việc ghé ngang: đứng yên.
- Giá vừa dán còn trên đường vào sổ (đang ghi, hay mất mạng chờ "Thử lại") tính là đã có giá: bấm vào đó chỉ là xem, đang lọc "Cần xử lý" thì Enter và ↓ đi qua. Lượt dán không gửi được vì lượt trước chưa rõ kết quả thì coi như chưa dán. Lượt dán dừng giữa chừng thì giấy vẫn đã qua các số đó: chỗ gõ dở ở dưới chúng, ô chưa ghi được hiện "Thiếu giá".
- Chỗ đó không còn, hay chính hàng con trỏ đang đứng vừa mất (người khác xóa chuyến, Sheet dời tháng), kể cả lúc đang mở câu hỏi của nó: tới ô dừng. Số gõ tiếp là của chuyến đó, nên không được vào chuyến khác; dòng tổng nêu số ấy.
- Sổ vẽ lại mà ô đang đứng thành chỉ đọc (sửa container hay ngày bị nghi trùng thì máy chủ trả chuyến về chờ kiểm), bảng thêm cột, hay bộ lọc vừa ẩn hàng đó: con trỏ ở lại ô đó, số gõ tiếp vào sổ hay được nêu ở dòng tổng. Nay con trỏ rơi khỏi bảng, số gõ tiếp mất, có lúc đè giá đã lưu của chuyến khác (thử 26/12/2026).
- Ô con trỏ tới hiện viền, trả lời bằng phím hay bằng chuột cũng vậy.
- Ở ô thường, Enter vẫn xuống hàng dưới như nay.

Vài chỗ trang vẫn chọn một cách hiểu *(tự chọn)*, vì dừng ở đó thì phiền gần như mọi lần mà hiểu nhầm thì hiếm:

| Trang hiểu là | Hiểu nhầm khi |
| --- | --- |
| Trả lời một giá chờ là việc của một ô | Gõ lại giá chờ đó rồi gõ lại luôn các giá dưới nó: các số sau vào chỗ gõ dở |
| Enter hay ↓ ở chỗ gõ dở mà không gõ gì: giấy không có chuyến đó | Chỉ đi xuống xem rồi quay lại giá chờ: số kế tiếp vào chuyến dưới |
| Gõ liền từ ba số ở một chỗ: giấy đã sang đó, các chỗ gõ dở ở trên nó, ở cột phụ phí khác và các ô mới chỉ bấm vào thì thôi không tính | Lấp hay sửa ba giá liền nhau ở dưới rồi định gõ tiếp ở chỗ cũ phía trên |
| Tab từ một giá vừa gõ: sắp gõ phụ phí của chuyến đó | Chuyến đó không có phụ phí mà để con trỏ ở ô phụ phí rồi đi trả lời: giá kế tiếp thành phụ phí |
| Thêm lẻ một phụ phí xong: số kế tiếp là giá của chuyến còn trống, không phải của một chuyến đã có giá | Đang gõ lại cả giá lẫn phụ phí của các chuyến đã có giá, và cột giá còn dở ở chỗ khác |
| Bấm vào ô đã có số mà không gõ gì: chỉ xem | Định gõ lại từ ô đó sau khi trả lời |
| Esc ở câu hỏi: để giá đó chờ, làm tiếp | Muốn gõ lại chính ô đó mà không nhìn màn: gõ thẳng, không cần Esc |
| Cột giá gõ hết rồi, trả lời giá trên trong dãy giá chờ: số gõ tiếp là lời sửa cho giá ngay dưới | Giấy còn dư một số: số đó thay số đang chờ ở dưới; câu hỏi của nó đang mở ngay cạnh |

### ↓ ↑ lúc đang gõ một số (ĐỀ XUẤT, thẻ v425, chờ người dùng gõ thử)

Trước đây ô tiền đang mở chỉ biết Enter, Tab, Esc: gõ 72.000.000, bấm ↓, gõ 73.000.000 thì hai số dính thành một. Ở ô giá thì số dính thành giá chờ, các giá sau lệch một chuyến; ở cột phụ phí thì ghi luôn, không ai hỏi (dựng lại 28/12/2026, số bịa).

Áp dụng cho ô Đơn giá (chuyến web, dòng sổ gốc) và mọi ô cột phụ phí riêng, kể cả Cước tàu, Nội địa. Ô chữ, ô ngày, khung ô Khác, phiếu thu, điều chỉnh tháng: mũi tên vẫn thuộc ô nhập.

| Đang gõ mà bấm ↓ hay ↑ | Kết quả |
| --- | --- |
| Một số thường | Ghi một lần như khi rời ô. ↓ đưa con trỏ tới đúng chỗ Enter đưa tới; ↑ lên ô cùng cột ở hàng trên |
| Một giá lạ | Chờ ở ô như khi Enter, con trỏ đi tiếp |
| Chưa gõ gì, kể cả giá booking gợi ý | Không ghi, con trỏ đi như trên. Khác Enter ở đúng chỗ này: Enter ghi giá booking gợi ý |
| Xóa trắng ô phụ phí | Khoản chờ xóa ở ô như khi rời ô ([`PHI-ROI-O-01`](../docs/decisions/phi-roi-o-01.md) (2)), con trỏ đi như trên. Khác Enter: Enter ở ô trắng xóa luôn |
| Số phụ phí làm Thành tiền của dòng sổ gốc tính lại | Số chờ ở ô như khi Enter ([`PHI-ROI-O-01`](../docs/decisions/phi-roi-o-01.md) (3)), chưa gửi gì, con trỏ đi như trên. ↑ ở hàng đầu thì ở lại ô, câu hỏi mở ngay |
| Chữ không đọc được | Ô còn mở kèm lý do, con trỏ không đi |
| ↓ ở hàng cuối, hay vừa gõ lại một giá chờ | Như Enter: cột giá hết chuyến thì tới ô dừng, cột phụ phí thì ra khỏi bảng, giá chờ thì về chỗ đang gõ dở. Giấy còn dư một số thì số đó không thay số nào |
| ↑ ở hàng đầu | Ghi rồi đứng lại ở ô đó, đã đóng. Giới hạn: gõ thêm một số ở đó thì số đó thay số vừa ghi |
| Đang gõ ở ô dừng, hay ở ô sổ không nhận số (chuyến chờ kiểm) | ↓ khép số lại rồi đi như Enter; ↑ khép số lại rồi đi như ↑ ở ô đó, hàng đầu thì đứng yên. Số được nêu ở dòng tổng, số gõ tiếp là số khác |
| Giữ phím | Chỉ đi tiếp, không ghi thêm. Từ ô đã đóng thì ↓ như nay: xuống một hàng, ở chuyến cuối đứng yên |
| Kèm Shift, Ctrl, Alt, hay bộ gõ đang ghép chữ | Như cũ, thuộc ô nhập |

### Hết chuyến, và chỗ sổ không nhận được số

- Enter ở ô Đơn giá của chuyến cuối đưa con trỏ xuống ô Đơn giá của dòng tổng, gọi là **ô dừng**. Số gõ ở đó không vào chuyến nào, không gửi đi. Enter, ↓, ↑, Tab hay rời ô thì dòng tổng ghi `Hết chuyến · chưa ghi 77.000.000`; Enter, ↓, ↑ và Tab ở lại ô dừng, gõ thêm số nữa thì hiện cả hai. ⇧Tab chỉ tới nút "giá chưa ghi", không có nút thì đứng yên; Tab hay ⇧Tab ở nút đó thì về ô dừng. Chữ số gõ trên một nút ở hàng chuyến hay dòng tổng quay về ô dừng; nút của một câu hỏi thì để yên. Quá ba số thì nêu ba số, còn lại đếm; rê chuột đọc đủ. Dán một cột số ở ô dừng cũng nêu như gõ; ảnh Excel chép kèm không sang phiếu thu (từng mở khung phiếu, con trỏ nhảy vào ô số tiền).
- Từng ⇧Tab tới được nút "Điều chỉnh…" (lượt kiểm riêng: một lần bấm; tự đo sau đó: còn lối hai lần qua nút đếm), Enter mở ô số của nó: giá gõ tiếp thành điều chỉnh cả tháng.
- Câu đó, và số đang gõ dở ở ô dừng, còn nguyên khi sổ vẽ lại, ô khác lưu xong, hay đổi tháng rồi quay lại. Số gõ ở ô dừng mà sau đó được ghi vào một chuyến, gõ tay hay dán, thì rời câu; số nêu kèm số dòng thì chính dòng đó phải nhận, người khác ghi cũng tính. Esc ở ô dừng thì câu hết. Rời trang lúc còn câu này thì trình duyệt hỏi, như với giá chờ.
- ↑ ở ô dừng về chuyến cuối. ↓ ở chuyến cuối đứng yên như nay. Còn số chưa ghi nêu ở ô dừng, hay trang dừng giữa cột, thì ↑ đứng yên tới khi Esc (đọc rồi bỏ); muốn tới chuyến nào thì bấm chuột vào ô đó. Lý do: người gõ nhìn giấy, ↑ rồi gõ lại số từng đè giá chuyến cuối (lượt kiểm riêng).
- Ba chỗ khác sổ cũng không nhận được số *(tự chọn)*: ô giá và ô phụ phí của chuyến chờ kiểm hay bị loại; phụ phí của dòng sổ gốc còn chờ giá (máy chủ chỉ nhận phụ phí khi dòng đã có giá); và chuyến người khác vừa xóa mà màn chưa kịp vẽ. Con trỏ vẫn đứng được ở đó; số gõ không gửi đi, dòng tổng ghi `Chưa ghi 300.000 (dòng 5)`, dòng phí lẻ thì `(dòng phí lẻ)`, phụ phí âm giữ dấu trừ. Máy chủ vừa từ chối giá của dòng sổ gốc đúng lúc đang gõ phụ phí cho nó, màn chưa kịp vẽ lại: cũng nêu đủ từng chữ số. Gõ xong thì con trỏ đi đâu: mục sau. Đang gõ dở một số ở đó thì sổ chờ gõ xong mới vẽ lại: ô thành nhận số giữa chừng là con số bị cắt đôi. Nay ở ô giá chỉ đọc, Enter không đi tiếp nên số đó và mọi giá gõ sau đều mất, không câu báo (thử 26/12/2026).
- Đang lọc "Cần xử lý" *(tự chọn)*: Enter tới chuyến chưa có giá kế tiếp ở dưới, kể cả chuyến chờ kiểm, hết thì tới ô dừng, không vòng lên đầu. Trên giấy, chuyến có giá chờ là chuyến đã gõ rồi: ↓ và Enter đi qua hàng chỉ còn hiện vì giá chờ, Enter ở cột giá đi qua mọi chuyến đã có giá hay đang chờ. Nay Enter vòng lên chuyến đã bỏ qua ở trên, nên số gõ dư rơi vào chuyến đó. Hàng có con trỏ, đang mở ghi chú hay khung phụ phí, hay là chỗ đang gõ dở, thì chưa bị ẩn (thẻ v412: nay gõ giá rồi Tab thì hàng biến mất, phụ phí gõ tiếp mất). Dòng tổng lúc lọc chỉ hiện ô dừng, câu "Hết chuyến" và nút đếm. Bộ lọc "Ghi chú" đi như bảng đủ, rồi tới ô dừng; bỏ ghi chú của hàng đang đứng thì hàng đó còn hiện tới khi con trỏ đi.
- Mỗi lần Esc đóng một thứ (`SO-KHACH-MOT-TO-01`): câu hỏi, câu "Hết chuyến", rồi mới tới bộ lọc.
- Cột phụ phí không cần ô dừng: Enter ở hàng cuối thì con trỏ rời bảng, số gõ dư không đè ô nào (thử 26/12/2026).

### Hàng mà tờ giấy có thể không có *(tự chọn)*

Tờ giấy có thể có, có thể không có chuyến chờ kiểm (nghi trùng), chuyến bị loại, chuyến người khác vừa xóa hay vừa duyệt mà màn chưa kịp vẽ. Dòng phí lẻ (không số container, chỉ có phụ phí) cũng vậy ở cột giá. Enter đưa con trỏ tới một hàng như thế rồi một số được gõ: trang không biết số đó là của hàng này hay của chuyến dưới. Đi tiếp như ô thường mà giấy không có hàng đó, hay nhảy qua mà giấy có, thì mọi giá sau lệch một chuyến, không ai báo. Dừng lại thì đúng cả hai trường hợp:

| Người nhập làm gì | Kết quả |
| --- | --- |
| Enter, Tab hay ↓ tới hàng đó, gõ một số, rồi lại Enter, Tab hay ↓ | Con trỏ tới ô dừng. Số đó không ghi; ở dòng phí lẻ thì giá chờ ở ô, có câu hỏi. Các số gõ tiếp nằm ở dòng tổng, `Chưa ghi 73.000.000 (dòng 3), 74.000.000`, không vào chuyến nào |
| Bấm vào một ô | Gõ tiếp như thường từ ô đó |
| Tới hàng đó rồi Enter nữa, không gõ gì | Đi qua |
| Tự bấm vào hàng đó, hay tới bằng ↑, ⇧Tab, nút đếm | Người nhập biết mình đang ở đâu: số vẫn không ghi hay vẫn chờ, nhưng con trỏ đi tiếp |
| Gõ phụ phí xuống cột, qua một dòng phí lẻ | Ghi như mọi dòng, con trỏ đi tiếp. Dòng phí lẻ của sổ gốc thì máy chủ không nhận khi chưa có giá: số đó được nêu ở dòng tổng |

Câu ở dòng tổng chỉ nói "Hết chuyến" khi hết chuyến thật: dừng giữa chừng rồi sang cửa sổ khác, hay tự bấm vào ô dừng, thì không nói. "Đã đủ giá tháng …" không tính chuyến chờ kiểm, vì chưa ai gõ giá cho nó được; vừa được duyệt mà còn thiếu giá thì tính ngay. Hôm nay hiếm: đo chỉ đọc 26/12/2026, 1.107 chuyến web không có hàng nào như vậy; sổ gốc có 35 dòng phí lẻ ở 23 sổ, mới nhất là tháng 9.

### Nút đếm

"n giá chưa ghi" ở dòng tổng, đếm cả sổ, bằng 0 thì ẩn. Bấm: con trỏ tới giá chờ đầu tiên của tháng đang xem, đang đứng ở một giá chờ thì tới giá kế tiếp; tháng này không có thì trang sang tháng có.

## Luật giá lạ

Một đơn giá là lạ khi có một trong hai điều:

1. Dưới 1 triệu hoặc trên 1 tỷ đồng, như nay.
2. Chuyến có ngày, sổ có ít nhất một **giá mốc**, và giá đang gõ bằng hay dưới 1/5 giá mốc thấp nhất, hoặc bằng hay trên 5 lần giá mốc cao nhất.

Giá mốc là đơn giá lớn hơn 0 của mọi dòng khác trong cùng sổ, có ngày từ 90 ngày trước tới đúng ngày của chuyến đang gõ: chuyến web đang được tính tiền và dòng sổ gốc chưa xóa. Không tính chuyến chờ kiểm, chuyến bị loại, phiếu thu. Giá và ngày lấy theo số đang có trong sổ sau khi sửa, không theo chữ gốc của Sheet. Giá vừa gõ mà lệnh còn đang gửi cũng là mốc. Số đang chờ, số trong khung xem lại chưa phải mốc. Giá đã "Vẫn ghi" là giá thường, là mốc.

- So bằng số nguyên, nhân chứ không chia.
- Chuyến chưa có ngày, hay sổ chưa có giá mốc: chỉ còn điều 1.
- Luật chạy lúc người dùng ghi ô. Sổ có thêm giá mốc thì số đang chờ vẫn chờ: máy không ghi hộ.
- Cửa sổ 90 ngày trước ngày chuyến bắt được nhiều lần thiếu số 0 nhất trong ba cách đã đo: 94,3%, so với 91,2% (90 ngày cả hai phía) và 87,7% (cả sổ).

## Nơi áp dụng

| Đường nhập giá | Giá lạ thì |
| --- | --- |
| Ô Đơn giá của chuyến web, của dòng sổ gốc | Chờ ở ô |
| Bấm gợi ý "booking … tr" rồi Enter | Chờ ở ô |
| Ô Đơn giá của dòng phí lẻ, chuyến web hay sổ gốc *(tự chọn)* | Giá nào cũng chờ ở ô: tờ giấy không có giá cho dòng này, nên giá gõ ở đó thường là của chuyến khác |
| Dán cột Đơn giá | Đánh dấu ở khung xem lại như nay, thêm lý do: "thấp hơn từ 5 lần so với giá khác của sổ: nghi thiếu số 0", "cao hơn từ 5 lần …: nghi thừa số 0". Câu đếm ở đầu khung nói được cả hai luật. Bấm "Ghi n giá" là đồng ý |
| Việc cần làm: một giá, giá theo tuyến | Câu "Kiểm lại đơn vị" ở bước xem lại như nay, cùng luật, xét từng chuyến theo ngày của nó. Giá theo tuyến thì nêu tối đa ba số container, nhiều hơn thì nêu số chuyến |
| Bảng giá và các nút của nó ("Điền giá theo bảng", "Áp lại giá mới"), phụ phí, Hoàn tác, máy điền giá, máy chủ | Không đổi, ngoài luật này |

## Khi sổ đổi lúc còn giá chờ

| Chuyện xảy ra | Số chờ |
| --- | --- |
| Sổ vẽ lại, tự cập nhật, lưu ô khác, đổi tháng, bật tắt lọc | Giữ nguyên. Câu hỏi đang mở thì mở lại ở đúng ô, con trỏ ở yên. Đang đứng ở "Vẫn ghi" mà câu hỏi đổi chữ (sổ vừa có giá khác) thì con trỏ về ô, Enter không ghi |
| Chuyến đổi phụ phí, ngày, nơi đi… | Giữ nguyên. "Vẫn ghi" gửi phụ phí đang có trong sổ lúc đó |
| Người khác, Bảng giá, máy hay Hoàn tác đổi giá của chuyến | Giữ nguyên, câu hỏi có dòng "Sổ đang có …". Giá mới đúng bằng số chờ thì bỏ, không báo |
| Chính người dùng gõ giá thường cho chuyến đó, hay dán cột giá rồi bấm Ghi và sổ có đúng giá dán: vừa ghi xong, xong nhờ "Thử lại", hay vốn đã đúng | Bỏ, không báo. Lượt dán dừng giữa chừng thì chuyến chưa ghi được vẫn giữ số chờ; lượt dán không có giá nào để ghi thì không có bước Ghi, số chờ còn nguyên. Số lạ gõ trong lúc lượt dán đang ghi là số mới hơn: vẫn chờ |
| Chuyến bị xóa, bị loại, hay không còn sửa được | Bỏ, và nói ở câu "Chưa lưu …" đang có, kèm số đã gõ |
| "Vẫn ghi" lúc trang đang ghi cột giá vừa dán | Nhận, xếp sau các giá đang ghi |
| "Vẫn ghi" mà trang không nhận lệnh (người khác vừa đổi đúng dòng đó, màn chưa vẽ số mới) | Vẫn chờ, kèm lý do |
| Máy chủ từ chối sau khi trang đã nhận lệnh | Như giá gõ thường: ô về số của sổ, câu "Chưa lưu …" kèm số đã gõ, dòng sổ gốc cũng vậy |
| Đóng tab, tải lại, sang khách khác | Trình duyệt hỏi trước. Vẫn đi thì số chờ mất |

Số chờ không khóa việc nào của sổ: tự cập nhật, "Làm mới", ghi phiếu thu, sửa ô khác chạy như thường. Câu hỏi giá đang mở không còn tính là đang bận.

## Chỗ khác của màn

- Thành tiền, tổng tháng, còn nợ theo số trong sổ, không cộng số chờ.
- Chuyến có giá chờ nằm trong "Cần xử lý", trong chấm của tháng và làm số nợ mang nhãn "tạm tính", kể cả khi chuyến đang có giá cũ. "Đã đủ giá tháng …" chỉ hiện khi không còn ô thiếu giá và không còn giá chờ.
- Debit note không chặn, theo [`DEBIT-NOTE-03`](../docs/decisions/debit-note-03.md) ("Bảng có gì xuất nấy"): file lấy số trong sổ. Cạnh câu "n chuyến chưa có giá" thêm "1 giá chưa ghi" *(tự chọn)*, vì người xuất vừa gõ số đó nên tưởng đã có trong file.
- Số chờ hiện đủ chữ số như giá đã ghi: cột Đơn giá rộng theo cả số chờ (bản phác cắt mất đuôi của 800.000.000), dài quá nữa thì rê chuột đọc đủ. Gợi ý của Bảng giá trong ô ẩn khi ô có số chờ.
- Câu hỏi mở bên phải ô, thiếu chỗ thì bên trái; không che ô giá nào, đi theo ô khi cuộn, ẩn khi ô ra khỏi khung bảng. Cửa sổ hẹp, hai bên đều thiếu chỗ: bên rộng hơn, hai nút xuống hàng dưới. Con trỏ sang ô đang khuất, hay → từ một ô đã trôi khỏi màn, thì trang tới đó ngay, không cuộn mượt: câu hỏi hiện liền và nút nhận được phím.
- Dòng tổng chật (sổ hiện hết cột phí, cửa sổ hẹp): bỏ chữ `Hết chuyến ·`, rồi nút đếm, rồi nêu ít số hơn (`chưa ghi 77.000.000 và 3 số khác`), sau cùng chỉ đếm (`chưa ghi 4 số`); chỉ có một số thì giữ số đó, bỏ `(dòng 3)`. Trang đo chữ thật chứ không theo mốc px: phông và cỡ chữ mỗi máy một khác, số dư có khi một, có khi hai ba. Bảng cuộn ngang thì phần này đứng ở đoạn còn thấy.
- Luật bấm của 24/12 giữ nguyên: bấm lại đúng chỗ vừa bấm không phải là đồng ý, con trỏ phải rời chỗ đó trước. Thêm: bấm đúp vào "Vẫn ghi" hay "Sửa lại" tính là một lần. Cú sau ở đúng chỗ đó (lệch tối đa 10px, trong 1,5 giây, chưa gõ phím nào) không rơi xuống ô nằm dưới hộp vừa đóng: ô đó là ô phụ phí của chuyến khác, giá gõ tiếp thành phụ phí mà không ai hỏi. Quá 1,5 giây thì cú bấm là của ô ở dưới.
- Ô còn trống có giá gợi ý của booking: gõ tay đúng số đó rồi Tab hay bấm chỗ khác thì vẫn ghi. Mở ra, không gõ, rồi rời đi thì không ghi (`GIA-BOOKING-01`). Nay gõ có dấu chấm rồi Tab thì mất, không câu báo.
- Chép ô chờ ra số của sổ (thiếu giá thì trống), câu báo chép thêm "còn n giá chưa ghi" *(tự chọn)*. Trình đọc màn hình đọc "Đơn giá 800.000, chưa ghi" rồi đọc câu hỏi.

## Giới hạn

- Giá đầu tiên của sổ chưa có mốc (208 trong 10.052 giá, 2%) mà gõ thiếu một số 0 thì không bị hỏi, và các giá đúng gõ sau đó trong tháng đều phải chờ, vì đang so với số sai. Sửa giá đầu rồi thì từng ô chờ vẫn cần "Vẫn ghi" hay gõ lại.
- Lượt dán đang ghi: giá chưa ghi xong chưa là mốc trong vài giây đó.
- Tắt nóng trình duyệt hay mất điện thì số chờ mất, không hỏi được.
- Người khác xóa chuyến duy nhất của tháng đang xem đúng lúc con trỏ ở đó: trang tự sang tháng khác, số gõ tiếp mất, như nay.
- Trang không biết tờ giấy có những chuyến nào. Người khác, hay máy theo Sheet booking, thêm, duyệt, xóa, đổi ngày một chuyến ở dưới con trỏ và màn đã vẽ lại thì các giá gõ sau lệch một chuyến, như nay: lỗi riêng, thẻ v417.
- Phụ phí dùng chung câu hỏi cạnh ô, nút đếm và luật con trỏ ở đây: xóa trắng (thẻ v416) và số làm Thành tiền của dòng sổ gốc tính lại (thẻ v458), xem [`PHI-ROI-O-01`](../docs/decisions/phi-roi-o-01.md) (2), (3). Hộp "Thành tiền sẽ đổi" chỉ còn ở khung Khác, thùng rác, phím Delete và thêm cho nhiều chuyến: ở đó hộp vẫn lấy con trỏ.
- Bấm "Thử lại", thu cửa sổ xuống cỡ điện thoại rồi mở lại, Esc để thôi lọc, hay dán một cột số lúc đang lọc "Cần xử lý": con trỏ không ở ô nào, phải bấm vào ô rồi mới gõ tiếp, như nay (cùng nhóm thẻ v405).
- Gõ theo hàng (giá, Tab, phụ phí, Enter) mà không nhìn màn, như nay: có cột phí riêng thì Enter xong con trỏ ở ô phụ phí của hàng dưới, không về ô giá như Excel; chỉ có cột Khác (103 trong 132 bảng tháng 10 tới 12/2026, đo chỉ đọc 27/12/2026) thì số gõ ở ô Khác mất, Enter mở khung phụ phí. Cả hai đều làm giá chuyến kế thành phụ phí, không ai hỏi. Hiếm: Lịch sử 20/10 đến 26/12/2026 có 3 lần gõ giá rồi phụ phí của cùng chuyến, so với 255 lần giá rồi giá chuyến kế. Lỗi riêng, thẻ v418. Sổ chỉ có cột Khác: người dùng đã chọn cách đúng ngày 30/12/2026 ([`NHAP-LIEU-01`](../docs/decisions/nhap-lieu-01.md) (8)), chưa có mã.
- Người khác mở cùng sổ thấy "Thiếu giá" hay giá cũ, không thấy số chờ. Thanh công thức cũng theo số của sổ.

## Đối chiếu dữ liệu và code hiện có

Mọi thứ cần cho luật đã có trong bản sổ trang đang giữ (`GET /api/v7/ledger`): giá, ngày, trạng thái chuyến, loại dòng, dòng đã xóa. Tên file trong `cong-no-web-handoff/preview/`.

| Phần | Hôm nay | Đổi |
| --- | --- | --- |
| Ô giá chuyến web, dòng sổ gốc | `so-khach-v7-edit-ui.js`: gặp `priceDoubt` thì gọi `askPrice` | Giữ số ở ô, đi tiếp bằng `goDown` |
| Luật giá | `priceDoubt`, `priceDoubtText`, `planPricePaste` ở `so-khach-v7-model.js`, file đang đúng mức trần | Hai hàm đầu sang file luật mới `so-khach-v7-gia-la.js`; `planPricePaste` gọi file đó |
| Câu hỏi | `so-khach-v7-hoi-gia.js`: `SoKhachV7AskPrice` lấy tiêu điểm | Câu hỏi mới không lấy tiêu điểm. Hàm `answers` giữ nguyên vì câu hỏi chuyển tháng của chuyến và của phiếu thu đang dùng |
| Giữ câu hỏi qua lần vẽ lại | `so-khach-v7-cau-hoi-mo.js` mang cả câu hỏi giá; `BUSY_OPEN` (`so-khach-v7-ui.js`) coi nó là đang bận | Bỏ phần giá ở cả hai: câu hỏi mở lại từ số chờ |
| Vẽ ô khi số chờ đổi | `paintWhenFree` (`so-khach-v7-ui.js`), chưa khai trong `ctx` | Đổi ô tại chỗ, phần còn lại vẽ qua `paintWhenFree`; khai thêm vào `ctx` |
| Hàng cuối, bộ lọc | `goDown` đứng lại; `nextPrice` vòng lên đầu, `viewAfterRender` ẩn hàng vừa đủ giá (`so-khach-v7-kieu-bang-ui.js`) | Tới ô dừng; giữ hàng có con trỏ |
| Việc còn lại của tháng | `todoList`, `openTrips` (`so-khach-v7-month-ui.js`), `MARKS` (`so-khach-v7-kieu-bang-ui.js`) | Thêm giá chờ |
| Rời trang, câu "Chưa lưu …" | `ctx.leaveChecks`, `api.lostCell` | Dùng lại |
| Dán cột giá | `pasteHtml` (`so-khach-v7-edit-ui.js`) | Thêm lý do của luật 5 lần |
| Việc cần làm | `viec-can-lam.js`, hai chỗ gọi `priceDoubt`, chỉ giữ giá chứ chưa giữ chuyến; trang nạp model riêng | Gọi luật chung theo từng chuyến; nạp thêm file luật |
| Debit note, chép ô | `so-khach-v7-debit-ui.js`: câu cảnh báo; `so-khach-v7-copy-ui.js`: `clean`, câu báo chép | Thêm số giá chưa ghi; ô chờ trả số của sổ |

## Giao tiếp frontend–backend

Không đổi API, SQL, quyền, schema. "Vẫn ghi" gửi đúng lệnh ghi giá đang có. Máy chủ vẫn không kiểm khoảng giá (`GIA-DON-VI-01` (4)).

## Nguồn quyết định

- [`GIA-DON-VI-01`](../docs/decisions/gia-don-vi-01.md): luật giá lạ, cách hỏi, phụ phí gửi kèm.
- [`SO-KHACH-MOT-TO-01`](../docs/decisions/so-khach-mot-to-01.md) (6): "Cần xử lý", gõ giá xong Enter sang chuyến kế tiếp; mỗi lần Esc đóng một thứ.
- [Ô giá như Sheet](v7-o-gia-nhu-sheet.md), [nhập kiểu Sheet](v7-nhap-kieu-sheet.md): gõ chữ số là mở ô, Enter lưu rồi xuống ô cùng cột hàng dưới. Giữ nguyên, cả ở cột phụ phí.
- [`HANG-DOI-GIU-SO-01`](../docs/decisions/hang-doi-giu-so-01.md), [`PHIEU-ROI-O-01`](../docs/decisions/phieu-roi-o-01.md): câu "Chưa lưu …", hỏi trước khi đóng tab. Số chờ là ngoại lệ của "Một cửa cho mọi lệnh": nó chưa phải lệnh, nên không nằm trong hàng đợi và không lệnh nào phải chờ nó.
- [`DEBIT-NOTE-03`](../docs/decisions/debit-note-03.md): không chặn xuất vì dữ liệu.
- [`NHAP-NHANH-01`](nhap-nhanh-01.md): giá gõ xong hiện ngay, ghi nền theo hàng đợi.

## Hành vi và bất biến

1. Giá lạ không bao giờ được gửi khi chưa có lời đồng ý ở đúng ô đó, trừ hai nơi có bước xem lại (dán cột, Việc cần làm).
2. Câu hỏi giá không bao giờ tự lấy tiêu điểm, câu hỏi chuyển tháng chỉ lấy khi ngày được lưu bằng Enter (điều 6): số gõ sau vào đúng ô con trỏ đang đứng. Hộp hỏi phụ phí và khung ghi chú tự mở lại thì chưa: xem Giới hạn.
3. Máy không tự ghi, không tự sửa, không tự đoán số chờ.
4. Số đã gõ ở cột Đơn giá không bao giờ mất im lặng: được ghi, đang chờ ở ô, nằm trong câu "Hết chuyến" hay "Chưa lưu …", hoặc chính người dùng bỏ hay thay. Rời trang thì trình duyệt hỏi trước.
5. VND nguyên. Số chờ không vào tổng nào, không vào file nào, không lệnh nào khác mang nó theo.
6. Câu hỏi chuyển tháng của chuyến và của phiếu thu giữ nguyên lời, nút và cách trả lời. Chỉ khác một điều (thẻ v411): rời ô ngày bằng Tab hay chuột thì câu hỏi hiện ra mà con trỏ ở yên chỗ vừa tới; Enter thì con trỏ tới Giữ ngày cũ như nay.

## Tiêu chí nghiệm thu

Unit cho luật giá:

- [x] Mốc ở ngày 0, 90, 91 và ngày sau; đúng 5 lần, và lệch 1 đồng so với 5 lần, cả hai phía.
- [x] Không có mốc; chuyến không ngày; giá 0, dòng đã xóa, chuyến chờ kiểm, chuyến bị loại, phiếu thu không là mốc; dòng sổ gốc theo giá và ngày đã sửa, giá đang gửi là mốc.

Unit cho luật con trỏ, viết thành một phần thuần tách khỏi màn:

- [x] Một người gõ giả chỉ nhìn giấy, không nhìn con trỏ: gõ, bỏ sót rồi lấp, sửa, gõ lại cả cột, thêm phụ phí, dán, quay lại bằng chuột, nút đếm, ↑, ⇧Tab, gõ dở, bấm ra ngoài bảng. Còn mấy số ở chỗ vừa rẽ sang, có quay về hay không, bỏ sót hay chỉ đi ngang thì gieo ngẫu nhiên. Trả lời xong thì con trỏ ở đúng ô của số kế tiếp trên giấy, hay ở ô dừng; cuối buổi không số nào nằm nhầm chuyến.
- [x] Người gõ giả thứ hai chỉ gõ thẳng xuống, bỏ sót, xem rồi trả lời: phải về đúng ô, chỉ tới ô dừng khi ngay dưới cũng là giá chờ. Không có test này thì một trang lúc nào cũng dừng vẫn xanh.
- [x] Làm sai từng chỗ của luật thì test đỏ.

Trình duyệt, máy chủ giả, ca nào cũng đếm lệnh gửi đi, gõ thêm một số sau cùng rồi đọc lại sổ (`test-so-khach-v7-gia-cho-browser.js` khi không ghi file khác):

- [x] Sáu giá ở bảng đầu trang ra đúng cột "Bản đã chọn", đúng bốn lệnh, không hộp nào mở.
- [x] Giá đầu gõ thiếu một số 0 nên năm giá sau phải chờ; sửa giá đầu rồi đi xuống cột, chỗ gõ lại, chỗ "Vẫn ghi": mỗi giá đúng chuyến của nó.
- [x] Giá lạ, Tab, hai phụ phí; quay lại bấm "Vẫn ghi"; gõ tiếp một số: số vào đúng ô phụ phí đang đứng, giá vừa ghi giữ nguyên. Bản phác hỏng ca này.
- [x] Gõ dư sau chuyến cuối, ở bảng đủ, khi lọc "Cần xử lý" mà phía trên còn chuyến bỏ trống, và khi lọc "Ghi chú": không lệnh nào gửi, dòng tổng nêu số đó, cả sau khi giá cuối lưu xong và sổ vẽ lại.
- [x] Mọi đường tới giá chờ (chuột, nút đếm, ↑, ⇧Tab, từ ngoài bảng, sang tháng khác), kể cả vừa lấp chuyến bỏ sót hay đang gõ dở một số (ở ô giá, ô dừng, chuyến chờ kiểm): trả lời xong, số kế tiếp vào đúng chuyến của nó, hay chỉ được nêu ra khi trang không chắc. Nút đếm bấm lúc đang gõ dở vẫn sang tháng khác ngay, trang không tự nhảy tháng về sau.
- [x] Chuyến đang đứng bị xóa hay dời tháng; chuyến đã xóa mà màn chưa vẽ; ô thành nhận số lúc đang gõ dở; Tab ở ô dừng: số gõ tiếp được nêu trọn, không vào chuyến khác.
- [x] → rồi phím cách là "Vẫn ghi", giữ phím cách thì không; nút hiện ra ngay dưới chuột vừa bấm thì bấm lại không phải là đồng ý; người khác ghi giá đúng lúc đang nhấn nút thì hỏi lại với giá mới.
- [x] Đang lọc: giá, Tab, hai phụ phí, Enter, rồi giá chuyến kế ở ô giá của nó: cả bốn số vào sổ (thẻ v412).
- [x] Ngày sang tháng khác, rời ô bằng chuột hay Tab rồi gõ tiếp: giá vào đúng ô vừa bấm, câu hỏi và ngày đã gõ còn nguyên, trả lời sau vẫn được (thẻ v411; `test-so-khach-v7-edit-browser.js` cho chuyến và dòng sổ gốc, `test-so-khach-v7-roi-o-doi-cua-so-browser.js` cho phiếu thu).
- [x] Enter, Tab, ↓ tới một chuyến chờ kiểm, bị loại, vừa bị xóa hay vừa được duyệt mà màn chưa vẽ ở giữa cột, bảng đủ và khi lọc "Cần xử lý", rồi gõ tiếp ba giá: không giá nào vào sổ, dòng tổng nêu đủ ba; bấm vào chuyến dưới gõ lại thì đúng chuyến. Tự bấm vào chuyến đó thì Enter đi tiếp.
- [x] Gõ ở chỗ sổ không nhận số: có dấu cách hay dấu chấm vẫn là một số và trang không cuộn đi; Backspace bỏ một chữ số, Esc bỏ cả số; đóng tab thì trình duyệt hỏi. Tự bấm vào ô dừng thì câu ở dòng tổng không nói "Hết chuyến".
- [x] Một giá chờ là một việc: viên tháng, nút "Cần xử lý" và nhãn "tạm tính" cùng kể đúng một chuyến, trả lời xong thì hết cả ba. Nút đếm bấm lúc cột giá vừa dán còn đang ghi: đi vòng qua các giá chờ, không tới chuyến đang ghi.
- [x] Dòng phí lẻ ở giữa cột, ở hàng cuối, của chuyến web và của sổ gốc: giá chờ ở ô, con trỏ dừng, "Vẫn ghi" mới ghi; phụ phí gõ xuống cột vẫn ghi.
- [x] Dòng sổ gốc giá lạ gõ kèm phụ phí: hai số phụ phí không ghi được nằm ở dòng tổng kèm số dòng, phụ phí của chuyến sau đúng chỗ.
- [x] Từng dòng của hai bảng ở "Đứng ở ô giá chờ" và bảng "Khi sổ đổi lúc còn giá chờ". Có ca hai tháng, ca lượt dán dừng giữa chừng, ca "Vẫn ghi" mà trang chưa nhận.
- [x] Phím → rồi chữ số; → rồi sổ vẽ lại rồi Enter; Enter nhiều lần liền; xóa trắng rồi Tab; Esc khi đang lọc: không lần nào ghi hay bỏ nhầm.
- [x] Bấm hai lần ở "Vẫn ghi" hay "Sửa lại" (đứng yên, nhích vài px, hay chậm 0,7 giây) rồi gõ tiếp: tính một lần, giá gõ tiếp vào đúng chuyến, không thành phụ phí. Trước khi sửa, cú thứ hai mở ô phụ phí nằm dưới hộp và các giá gõ tiếp được ghi thành phụ phí (lượt kiểm riêng thấy). Bấm đúp ô chờ, bấm đúp nút đếm, bấm vào chữ của câu hỏi, nhấn một nút rồi kéo chuột ra ngoài mới nhả: không ghi. Gõ giá lạ rồi bấm thẳng sang ô giá khác và gõ liền: số vào ô vừa bấm.
- [x] Phụ phí gõ trước khi "Vẫn ghi": lệnh giá mang phụ phí mới.
- [x] Đang gõ giá mà mất mạng lúc ghi cột giá vừa dán: con trỏ ở yên, các giá gõ tiếp đúng chuyến, bấm "Thử lại" thì vào sổ hết. Nay trang kéo con trỏ tới nút "Thử lại", số đang gõ bị cắt đôi (phiên review thấy).
- [x] Máy bận nên phím tới trước các việc hẹn giờ: mở một ô giá rồi rời đi (trả lời giá chờ, bấm ô khác, Tab), quay lại gõ thì con số vào đủ. Nay ô nhập cũ chưa kịp đóng nuốt chữ số đầu (78.000.000 thành 8.000.000) hay cả số, không câu báo; người gõ ngẫu nhiên trên trang thật thấy.
- [x] ↓ và ↑ lúc đang gõ: ba số liền nhau ở ô phụ phí, Đơn giá chuyến web, Đơn giá dòng sổ gốc, mỗi số đúng hàng và một lệnh; gõ dư sau hàng cuối, hàng đầu, giá lạ, giá booking chưa gõ, xóa trắng, giữ phím, gõ ở ô dừng hay chuyến chờ kiểm; gõ bằng ↓ và bằng Enter cho cùng kết quả khi trả lời, gõ lại hay chỉ xem một giá chờ và khi gõ dư, cả lúc đang lọc (`test-so-khach-v7-mui-ten-browser.js`).
- [x] Sổ vẽ lại lúc con trỏ đứng ở ô có số hay chữ đang bị cắt (số dài hơn cột, cột ghim che một phần, cửa sổ vừa đổi cỡ): con trỏ và câu hỏi ở lại đúng ô. Nay con trỏ rơi khỏi bảng, số gõ tiếp mất; có lúc nhảy sang ô giá của chuyến khác, số gõ tiếp đè giá đang có mà không ai hỏi. Một test đỏ trên GitHub làm lộ ra.
- [x] Enter ở một giá trên đưa tới giá chờ, rồi Esc, "Vẫn ghi" hay gõ lại: chỉ mở giá trên ra xem thì con trỏ về chỗ đang gõ dở; đã sửa nó thì tới ô dừng. Trước khi sửa, hai giá gõ tiếp vào nhầm chuyến và đè một giá đã lưu (lượt kiểm riêng thấy).
- [x] Bỏ sót, lấp lại, thêm phụ phí, gõ lại một giá, ⇧Tab từ ô còn mở, đang lọc: 13 chuỗi phím do phiên review dò ra, mỗi chuỗi từng cho một giá vào nhầm chuyến, đè giá đã lưu hay thành phụ phí. Nay số gõ tiếp vào đúng chuyến hay chỉ được nêu ra.
- [x] Mấy giá chờ liền nhau (giá đầu thiếu một số 0, hay gõ cả cột theo nghìn đồng), bảng đủ hay đang lọc "Cần xử lý", bằng phím hay chuột: cột đã gõ hết thì trả lời một mạch từ trên xuống, giá nào đúng chuyến nấy; còn dở thì tới ô dừng, nút đếm đưa tới giá kế, hết giá chờ thì về chỗ gõ dở.
- [x] Gõ theo hàng: giá, Tab, một hay hai phụ phí, Enter, rồi quay lại sửa hay ghi giá vừa gõ: giá gõ tiếp vào ô giá chuyến kế. Trước khi sửa, giá đó thành phụ phí của chuyến khác, không ai hỏi (lượt kiểm riêng thấy). Trả lời bằng chuột thì ô con trỏ về tới cũng hiện viền.
- [x] Ghé ô Khác (gõ phụ phí trong khung hay không), xem hay sửa một ô chữ, rồi trả lời giá chờ ở trên: con trỏ về ô của số kế tiếp trên giấy, số gõ tiếp vào đúng đó. Trước khi sửa, giá kế tiếp mất và giá sau nữa thành phụ phí (tự thấy ở lượt kiểm cuối).
- [x] Một giá đang chờ ở trên, dán cột giá xuống dưới, quay lại trả lời hay Esc: con trỏ về ngay dưới các số vừa dán. Trước khi sửa, giá gõ tiếp đè lên giá vừa dán mà không ai hỏi. Bản đang chạy hỏi ngay lúc gõ nên không có ca này.
- [x] Dán rồi quay lại trả lời một giá chờ ở trên, khi: dán theo số container trùng chỗ đang gõ dở; cột dán dư dòng trống; giá vừa dán còn đang ghi, hay mất mạng chờ "Thử lại", mà lấp chuyến ngay trên nó hoặc đang lọc "Cần xử lý"; lượt dán không gửi được vì lượt trước chưa rõ kết quả. Giá gõ tiếp không đè số nào.
- [x] Câu ở dòng tổng chỉ bớt đúng số đã vào sổ: số gõ sau lúc dán mà bằng một giá đang dán thì vẫn được nêu; phụ phí nêu kèm số dòng chỉ hết khi chính khoản đó vào sổ. "Đã đủ giá tháng …" chưa hiện khi còn một giá chờ, kể cả ở chuyến đã có giá cũ.
- [x] Sổ vẽ lại đúng lúc con trỏ ở một ô, và ô đó vừa thành chỉ đọc (kể cả đang mở câu hỏi, hay ở cột phụ phí), hàng vừa bị lọc ẩn (bỏ ghi chú khi lọc "Ghi chú"; giá ghi xong lúc ghi chú hay khung phụ phí còn mở khi lọc "Cần xử lý"), bảng vừa thêm cột Shipper: số gõ tiếp vào đúng chuyến hay được nêu, không số nào mất.
- [x] Dán cột giá hay cột phụ phí: số chờ có từ trước và số đang nêu ở dòng tổng hết đúng lúc sổ có số dán, kể cả rớt mạng rồi "Thử lại", giá dán bằng giá đang có, hay người khác ghi đúng số đó vào đúng dòng đó.
- [x] Dòng sổ gốc: máy chủ từ chối giá đúng lúc đang gõ hai phụ phí thì cả hai được nêu đủ chữ số, câu "Chưa lưu …" kèm giá đã gõ. Gõ tay đúng giá gợi ý của booking rồi Tab: vẫn ghi.
- [x] Giữ phím Enter từ ô trên rồi → sang "Vẫn ghi": không ghi. Gõ dư bốn số ở cửa sổ 1024px: dòng tổng vẫn nói còn mấy số.
- [x] Từng đường ở bảng "Nơi áp dụng" (`test-so-khach-v7-dan-gia-browser.js`, `test-viec-can-lam-gia-tuyen-browser.js`); Debit note có câu "1 giá chưa ghi", vẫn xuất được, file mang số trong sổ (`test-so-khach-v7-debit-v4-browser.js`).
- [x] Số chờ 800.000.000 đọc đủ ở 1265px và 1280px, kể cả sổ hiện đủ cột phí. Câu hỏi không che ô giá nào ở hàng đầu, hàng cuối, khi cuộn ở 1265×560. Cửa sổ 800px, bảng cuộn ngang ở mọi mức: câu hỏi nằm trọn, số gõ dư đọc trọn.
- [x] Chỉ bằng phím đi hết luồng; trình đọc màn hình; tương phản từ 4,5:1; điện thoại không đổi.
- [x] Test nói luật cũ đổi theo luật mới, không bỏ ca nào: `test-so-khach-v7-nhap-nhanh-browser.js`, `test-so-khach-v7-tra-loi-giu-o-browser.js`, `test-so-khach-v7-xoa-khi-dang-hoi-browser.js`, `test-so-khach-v7-roi-o-doi-cua-so-browser.js`, `test-so-khach-v7-fee-browser.js`, `test-so-khach-v7-edit-browser.js`, `test-so-khach-v7-model.js`. Hai file gõ giá nhỏ hơn mốc của dữ liệu giả từ 5 lần thì đổi số gõ: `test-so-khach-v7-sua-phieu-hop-browser.js`, `test-so-khach-v7-doi-soat-browser.js`.
- [ ] `npm run check:may` và `ci-ok` xanh; bộ quét bố cục không có dòng mới.

Trước và sau khi lên web:

- [ ] Một phiên riêng review diff (đổi cách lưu giá).
- [ ] Người dùng gõ thử bản chạy ở máy, xem cả các điểm *(tự chọn)*, và đồng ý.
- [ ] Kiểm lại 2027-02-22: đếm trong Lịch sử (chỉ đọc), từ ngày lên web tới hết đợt chốt tháng 1, số giá ghi lệch từ 5 lần so với giá mốc và số giá như vậy bị sửa lại sau đó; hỏi người nhập có lần nào mất giá chờ vì đóng tab. Giá đúng bị hỏi quá 1 trong 500 giá thì xem lại mức 5 lần.

## Thứ tự làm và phạm vi file

1. PR 1193 (Esc khi đang chờ chuyển ngày) và PR 1198 (Debit note đọc lại sổ lúc xuất) đã vào `main` 26/12/2026, nhánh đã gộp. PR 1194 (dán bảng nhiều cột) chỉ đụng Bảng giá, là chỗ luật này không áp dụng, nên không phải chờ.
2. Dời khối "Xem / Hoàn tác" khỏi `so-khach-v7-edit-ui.js` sang file riêng, không đổi hành vi: file này đang đúng mức trần 600 dòng.
3. Luật giá lạ: một file thuần có unit test; Sổ khách, dán cột và Việc cần làm cùng gọi. Khai ở danh sách gói, `viec-can-lam.html`, `types/globals.d.ts`.
4. Luật con trỏ: một file thuần, test bằng một người gõ giả chỉ nhìn giấy.
5. Giá chờ, câu hỏi, ô dừng, nút đếm: một phần mới của trang, khai trong hợp đồng `so-khach-v7-ctx.js` và danh sách gói.
6. Hai lỗi con trỏ gần đó, mỗi lỗi một commit riêng: câu hỏi đổi tháng lấy con trỏ (thẻ v411), bộ lọc ẩn hàng đang gõ (thẻ v412).
7. Câu nhắc của Debit note.

Cùng PR: bản đồ màn `man/so-khach-v7-live.md` và `man/viec-can-lam.md`, bảng file ở `docs/development.md`, mẫu 1 và 2 ở `preview/mockups/DESIGN.md`, chỗ nhắc câu hỏi giá và "Một cửa cho mọi lệnh" ở `HANG-DOI-GIU-SO-01`, `PHIEU-ROI-O-01`. Không đổi máy chủ, SQL, dữ liệu.

## Hoàn tác

Revert PR. Không có dữ liệu, API hay schema phải trả lại; giá đã "Vẫn ghi" là giá thường trong sổ.

## Bằng chứng

- Bản phác, số bịa, 26/12/2026: 15 ca gõ đạt ở bản A. Thử thêm thì hỏng hai ca, đã thành tiêu chí ở trên: trả lời sau khi gõ bằng Tab, và số chờ dài bị cắt.
- Luật con trỏ, 26/12/2026. Cách viết đầu ("về đúng ô vừa rời") qua 600 nghìn buổi gõ ngẫu nhiên mà vẫn sai: người gõ giả lúc đó nhìn con trỏ rồi mới gõ, còn người thật nhìn giấy. Phiên review riêng cho người gõ giả chỉ nhìn giấy thì hỏng 28 trong 120 buổi, giá gõ sau đè lên giá đã có mà không ai hỏi. Luật đang dùng: 1,3 triệu buổi chỉ nhìn giấy, không buổi nào lệch chuyến, dừng 241 nghìn lần ở hàng mà giấy có thể không có; thử bỏ 40 chỗ của luật, chỗ nào test cũng đỏ.
- Hàng mà giấy có thể không có, 26/12/2026: phiên review thấy giá sau lệch một chuyến sau một chuyến bị loại, và giá gõ dư thành đơn giá của dòng phí lẻ (nay cũng vậy, không câu báo). Cách nhảy qua của phiên đó sai khi giấy có dòng ấy, nên trang dừng lại.
- Trang thật, máy chủ giả trả lời lúc nhanh lúc chậm, người gõ giả của phiên review: 140 buổi, một nửa đang lọc "Cần xử lý", không số nào lạc hay mất im lặng. Thử bỏ từng chốt chặn ở trang (29 chỗ), chỗ nào test cũng đỏ.
- Máy bận: chạy lại 196 test của tám file gõ số với mọi việc hẹn giờ ngắn tới muộn 0,3 giây, đạt hết; trước khi sửa thì ba test đỏ, cùng một nguyên nhân. Thêm 36 buổi gõ ngẫu nhiên, một nửa với hẹn giờ tới muộn, và 106 buổi gõ ở hai tháng (bấm tháng, nút đếm, bộ lọc, bấm ra ngoài lúc đang gõ dở; có buổi người khác sửa sổ cùng lúc): không số nào lạc hay mất im lặng, trang không tự nhảy tháng.
- Con trỏ sau khi sổ vẽ lại, 26/12/2026: đứng lần lượt ở 103 chỗ trong bảng, ở ba cỡ cửa sổ, người khác đổi đúng dòng đó hay đổi cỡ cửa sổ. Bản đang chạy lạc ở 14 chỗ, một chỗ sang ô giá của chuyến khác; bản sửa không chỗ nào. Người gõ ngẫu nhiên cũ không thấy vì hiếm khi đứng ở ô đang bị cắt; cho cửa sổ hẹp, cuộn ngang, đổi cỡ liên tục thì bản trước khi sửa lạc ở 4 trong 19 buổi, bản sửa không buổi nào trong 62.
- Bốn lượt kiểm riêng, 26/12/2026, không lượt nào thấy kết luận của lượt khác: đọc mã, gõ theo giấy trên trang với máy chủ giả, so với các lỗi đã sửa, thử quanh màn. Lỗi nào báo ra cũng phải được một lượt khác tự dựng lại rồi mới nhận. Nặng nhất: Esc ở câu hỏi vừa được Enter đưa tới thì các giá gõ sau vào nhầm chuyến; và một lỗi bản đang chạy cũng có, lọc "Ghi chú" rồi bỏ ghi chú của hàng đang đứng thì hai giá gõ tiếp mất, giá thứ ba đè giá đã lưu. Mỗi lỗi có test đỏ trước khi sửa.
- Dán rồi quay lại giá chờ, 27/12/2026: người gõ giả cũ không biết bấm Esc, dán hay lọc nên không thấy. Cho nó biết, và cho người gõ theo giấy trên trang dán rồi trả lời luôn, thì thấy thêm: sửa một giá ở trên, Enter tới giá chờ, trả lời xong con trỏ xuống hàng dưới, giá gõ tiếp thay số ở đó. Gốc là một ngoại lệ của luật ("tới bằng Enter thì xuống hàng dưới"), nên bỏ. Người gõ giả không báo vì đáp án của nó chép cùng ngoại lệ ấy: nay đáp án chỉ dựa vào tờ giấy.
- Ba lượt kiểm riêng nữa, 27/12/2026 (gõ theo giấy, tìm chỗ hỏng của trang, đọc mã), chỗ nào báo ra cũng được một lượt khác tự dựng lại: bấm đúp "Sửa lại" thì các giá gõ tiếp thành phụ phí; gõ hai phụ phí liền nhau lúc cột giá còn dở, hay gõ theo hàng rồi quay lại sửa giá, thì giá kế tiếp vào ô phụ phí; gõ lại một giá chờ mà Enter vừa đưa tới thì giá sau đè giá đã lưu; dán theo số container, hay gõ tiếp lúc lượt dán còn đang ghi, thì giá kế tiếp lệch chuyến. Đáp án của người gõ giả sai cùng chỗ ở ca gõ theo hàng: sửa theo cách tờ giấy được viết thì 3.378 trong 20 nghìn buổi đỏ ở luật cũ, luật mới không buổi nào trong 1,2 triệu.
- Dãy giá chờ liền nhau: bỏ hẳn ngoại lệ trên thì lượt kiểm riêng sửa hai giá chờ liền nhau thấy giá thứ hai gõ lại vào nhầm chuyến, không ai hỏi. Số đo ở mục "Con trỏ sau khi trả lời" cho thấy một dãy gần như luôn do một cớ, nên đưa lại đúng một phần: chỉ khi hàng ngay dưới cũng là giá chờ. Còn nhầm khi người gõ bỏ dở dãy mà không nhìn màn; lúc đó câu hỏi của giá kế đang mở ngay cạnh.
- Luật con trỏ ở bản e3c14474, 27/12/2026: 1,2 triệu buổi chỉ nhìn giấy, 968 nghìn lần dán, không buổi nào lệch chuyến. Làm sai từng chỗ của luật (136 chỗ), chỗ nào test cũng đỏ; lượt đầu có 11 chỗ không đỏ, tám chỗ là điều kiện thừa nên bỏ, ba chỗ thêm test. Trên trang với máy chủ giả: 166 buổi (dán, Esc, lọc, hai tháng, cửa sổ hẹp, người khác sửa sổ cùng lúc). Bốn buổi có số lạc: một do khung ghi chú tự mở lại (thẻ v416), một do thu cửa sổ xuống cỡ điện thoại (thẻ v405), hai do người gõ giả bỏ qua câu "Chưa lưu …", "Chưa ghi …" rồi gõ tiếp.
- Người gõ theo giấy trên trang, 27/12/2026, nay biết trả lời cả câu hỏi kế tiếp đang hiện. 72 buổi đầu bắt được một lỗi: chuyến chờ kiểm vừa được duyệt mà màn chưa vẽ lại, số gõ ở đó không vào sổ nhưng con trỏ vẫn đi tiếp, giá sau lệch một chuyến; nay dừng như ở chuyến chờ kiểm. Bản cuối, 214 buổi (nhiều giá lạ, dán, cửa sổ hẹp, sổ đọc lại hỏng, người khác sửa sổ cùng lúc): ba buổi có số lạc, đều đã biết. Hai do chuyến ở dưới con trỏ vừa bị xóa hay vừa được duyệt (thẻ v417), một do bấm lần hai làm ô mở sẵn số cũ rồi gõ chen vào, như nay, có câu "Chưa lưu …".
- Ô Khác và ô chữ, 27/12/2026. Người gõ giả của mọi lượt trên chỉ gặp sổ có cột phụ phí riêng, còn trên web thật 103 trong 132 bảng của tháng 10 đến 12/2026 chỉ có cột Khác (đo chỉ đọc). Cho nó gặp cả hai loại, biết ô Khác phải mở khung, biết sửa ô chữ, thì 2.853 trong 20 nghìn buổi đỏ ở luật cũ; luật mới không buổi nào trong 2,4 triệu. Làm sai từng chỗ của luật (141 chỗ), chỗ nào test cũng đỏ.
- So từng phím trên trang, 27/12/2026: chính người gõ giả đó gõ trên trang với máy chủ giả, sau mỗi bước so chỗ con trỏ đứng, cuối buổi so cả sổ. 244 buổi, khoảng 9.700 bước, không bước nào lệch, ở sổ chỉ có cột Khác, sổ hai cột phí, Cước tàu và Nội địa, VAT, hai shipper, consignee, dòng sổ gốc, dòng phí lẻ, cửa sổ 1280, và khi người khác sửa sổ giữa hai ô. Bản e3c14474 lệch ở 7 trong 38 buổi. Đang lọc "Cần xử lý" thì 6 trong 55 buổi khác mô hình: năm buổi vì trang chỉ ẩn hàng vừa xong ở lần vẽ kế, một buổi vì ⇧Tab bỏ qua ô giá của chuyến chờ kiểm.
- Mã của trang, 27/12/2026: làm sai từng chỗ (158 chỗ), chỗ nào cũng có test đỏ. Lượt đầu, với 146 chỗ, 44 chỗ không test nào đỏ: bốn điều kiện thừa thì bỏ, một chỗ đổi mà hành vi y nguyên, còn lại thêm test.
- Phiên review riêng, 27/12/2026, gõ thử trên trang bằng người gõ giả của nó: giá vào nhầm chuyến khi bỏ qua một hàng đã có giá rồi mới trả lời, khi ⇧Tab qua các ô trống, khi đang lọc "Cần xử lý" mà hai giá chờ không liền nhau trong sổ, và sau khi xem một ô tháng khác (số kế đè giá đã lưu, có ca vào chuyến tháng khác); ở ô dừng, ⇧Tab tới nút "Điều chỉnh…" biến giá thành điều chỉnh cả tháng, chữ số sau Tab mất, ↑ đè giá chuyến cuối; dán ở ô dừng mở khung phiếu thu, giá gõ tiếp thành số tiền phiếu. Gốc của chuỗi đầu: luật chọn sẵn một ô khi có hai ô có thể, nay nhớ mọi ô có thể và còn từ hai thì dừng. Người gõ giả cũ không thấy vì đáp án chép cùng giả định với luật: người gõ mới gieo ý định riêng. Mỗi lỗi có test đỏ trước khi sửa.
- Bản cuối sau phiên review, 27/12/2026. Người gõ giả gieo ý định riêng: 12 triệu buổi gõ tự do và 1,8 triệu buổi gõ đơn giản (không gõ lung tung, đòi con trỏ đúng ô), không buổi nào lệch chuyến; trả lời xong thì người gõ đơn giản tới ô dừng ở 4,2% số lần, người gõ tự do ở 50%. Nó còn thấy một đường nữa: số đếm "ba số liền" theo sang hàng khác khi bấm chuột nhảy xa tới chỗ đang nhớ; nay đếm lại, làm sai điều kiện đó thì test đỏ. Cấy 656 lỗi vào luật: 621 lỗi có test đỏ; 35 chỗ còn lại phần lớn đổi `null` thành `undefined`, mười chỗ đáng ngờ đem chạy chuỗi gõ ngẫu nhiên không thấy khác, riêng phần nhớ chỗ theo tháng cấy bốn lỗi thì test trình duyệt đỏ cả.
- Test trình duyệt của Sổ khách, 27/12/2026: 40 file, 1.050 ca đạt, một ca đỏ khi máy bận (không do việc này, ghi ở thẻ v416). Dưới phông của GitHub, hẹn giờ tới muộn, hai bước rời và máy chậm: thêm một ca dán đỏ khoảng một nửa số lượt, bản web hôm nay cũng vậy (thẻ v427).
- Người gõ theo giấy trên trang, bản cuối, 27/12/2026: 195 buổi (nhiều giá lạ, dán, cửa sổ hẹp, sổ đọc lại hỏng, người khác sửa sổ cùng lúc). Ba buổi có số lạc, đều đã biết và không do việc này: bấm lần hai làm ô mở sẵn số cũ rồi gõ chen vào (như nay, có câu "Chưa lưu …"), khung ghi chú tự mở lại sau khi bị từ chối (thẻ v416), chuyến vừa bị người khác xóa (thẻ v417).
- So từng phím trên trang, bản cuối, 27/12/2026: 241 buổi, 9.469 bước; 239 buổi khớp từng phím và đúng sổ. Hai buổi lệch: một do bài chạy lại cho ↑ đi ở chỗ trang giữ (sửa bài thì khớp), một do cú bấm đầu lúc trang vừa tải rơi vào nhãn "Thiếu giá" rồi con trỏ không vào ô nào (bản web hôm nay cũng vậy, 1 trong 30 lần; bấm lại là được). Trang giữ ↑ ở ô dừng, luật thuần không biết điều đó, nên 96 lần ↑ ở đó bỏ khỏi bài này; việc giữ có test trình duyệt riêng.
- Luật giá: đo chỉ đọc trên web thật, chỉ in số đếm. Lúc đo có 1.104 chuyến web, đều đang được tính tiền; không ô giá nào chỉ đọc; 277 dòng sổ gốc chưa có giá.
- Mã sản phẩm, 26/12/2026: mỗi dòng ở trên có test trình duyệt, viết cho đỏ ở mã cũ trước rồi mới sửa; màn được lái ở bản thử theo `man/so-khach-v7-live.md` (các trạng thái 17b, 18 đến 24) và xem từng ảnh.
- Chưa chạy với người nhập thật.

## Câu hỏi mở

- Không có câu nào phải trả lời trước khi viết mã.
