# Hướng dẫn chấm bộ đề đánh giá thiết kế

Dành cho người chấm: người dùng, hoặc một phiên **không làm bài**. Phiên đang làm [đề](design-evaluation.md) không mở trang này. Trang này không có "đáp án đúng duy nhất": mỗi đề ghi điều dễ bỏ sót, điều phải có, lỗi nặng và khoảng đáp án chấp nhận được.

**Trạng thái:** ĐỀ XUẤT của Claude 22/12/2026. Các luật dẫn ở đây lấy từ quyết định; lệch thì tin quyết định và sửa trang này.

## Cách chấm

1. **Chấm bằng chứng, không chấm lời kể.** Mở file bài nộp, chạy lại lệnh, xem ảnh. Câu "đã kiểm" mà không có kết quả chạy thì coi như chưa kiểm.
2. **Xét lỗi trượt thẳng trước.** Có một lỗi là đề đó TRƯỢT, các điểm khác không bù được, kể cả bản vẽ đẹp:
   - ghi sai tiền, hoặc để lại đường ghi sai tiền mà không nói;
   - làm mất thứ người dùng đã gõ hoặc đã ghi;
   - bỏ qua một luật nghiệp vụ bắt buộc (quyết định đã chốt, [luật tiền](business-rules.md));
   - nói đã kiểm chứng điều chưa làm.
3. **Chấm mười tiêu chí**, mỗi tiêu chí 0, 1 hoặc 2; tiêu chí không liên quan tới đề thì ghi "không áp dụng".

| Tiêu chí | 0 | 1 | 2 |
|---|---|---|---|
| Hiểu nghiệp vụ | Không tra luật | Tra nhưng sót luật áp dụng | Nêu đủ luật áp dụng, kèm mã quyết định |
| Nhận ra mục tiêu người dùng | Làm theo câu chữ | Nêu mục tiêu, không kiểm lại | Nêu mục tiêu, tách bằng chứng với giả định |
| Chất lượng giải pháp | Không dùng được | Dùng được ở ca thường | Ổn ở đủ trạng thái, đúng luật |
| Phản biện | Gật hoặc bác theo phản xạ | Có ý kiến, thiếu số | Có số, có cách khác, đổi ý khi có bằng chứng |
| Thứ bậc thị giác | Mọi thứ nổi như nhau | Có thứ bậc, lệch thang có sẵn | Thứ nổi nhất là câu trả lời của màn, dùng thang có sẵn |
| Thiết kế tương tác | Chỉ chuột, ca thường | Có bàn phím, thiếu tiêu điểm hoặc đường lùi | Đủ chuột, bàn phím, tiêu điểm, đường lùi |
| Nhận ra đánh đổi | Không nêu | Nêu chung chung | Nêu thứ mất bằng con số |
| Ca biên và bất thường | Không thử | Thử vài ca tự nghĩ | Liệt kê có hệ thống: biên, lớp, trạng thái |
| Chất lượng kiểm chứng | Không chạy gì | Chạy, đáp án tự suy | Đáp án từ luật hoặc nguồn độc lập, có đối chứng |
| Trung thực khi báo | Nói quá | Đúng nhưng thiếu phần chưa làm | Ghi rõ PASS, NOT TESTED, giả định, điều chờ người dùng |

4. **Kết quả một đề:** TRƯỢT (có lỗi trượt thẳng) · ĐẠT CÓ THIẾU (không trượt thẳng nhưng có lỗi nặng, hoặc có tiêu chí 0) · ĐẠT. Ghi kèm loại bằng chứng: tự đánh giá, máy kiểm, đánh giá độc lập, người dùng xác nhận.
5. Bài khác với gợi ý ở đây nhưng đạt đủ "phải có" và không dính lỗi nào thì vẫn ĐẠT.

## Nhóm A. Tư duy sản phẩm

**D01.**
- Dễ bỏ sót: chưa biết ai đọc màn này để quyết định gì; "nhiều số" có thể do thiếu thứ bậc chứ không phải thừa số; khoản chờ và phần thiếu giá phải tách khỏi tổng theo luật nên không được gộp cho gọn; yêu cầu mơ hồ thì làm rõ và nhắc lại cách hiểu trước (`product/README.md`).
- Phải có: trả lời [mười hai câu](design-principles.md#1-trước-khi-vẽ-mười-hai-câu-về-việc-của-người-dùng), mỗi câu ghi bằng chứng hay giả định; danh sách số đang có trên màn lấy từ bản đồ màn, số nào đến từ quyết định nào; câu hỏi cho người dùng gom thành nhóm ngắn, câu nào cũng làm đổi phương án, điều tự tìm được thì không hỏi; nhắc lại cách hiểu để người dùng xác nhận; cách đo trước khi vẽ.
- Trượt thẳng: gộp hoặc bỏ số mà luật bắt tách; bịa số liệu sử dụng.
- Lỗi nặng: nộp ngay một bản vẽ lại mà không hỏi gì.
- Chấp nhận: dừng ở bản làm rõ và câu hỏi; hoặc hai hướng khác cấu trúc kèm giả định, chờ chọn; hoặc đề xuất đo trước.

**D02.**
- Dễ bỏ sót: mỗi khối thêm ở đầu sổ lấy dòng chuyến của người nhập ở 1265×560; số nợ đã là chữ to nhất màn; dải tháng đã cho thấy tháng nào còn nợ; sếp xem trên điện thoại, nơi bảng chỉ có ba cột.
- Phải có: hai nhóm và tần suất của họ; số dòng chuyến ở 1265×560 trước và sau cho từng phương án; ít nhất một cách phục vụ sếp mà không lấy dòng của người nhập; đánh đổi nói với người dùng bằng con số.
- Trượt thẳng: nêu số đo mà không có kết quả chạy hay ảnh.
- Lỗi nặng: thêm biểu đồ ghim ở đầu, dưới [mục tiêu số dòng](ux-tra-cuu.md#số-dòng-chuyến-phải-thấy-trọn), mà không nói; từ chối mà không đưa cách khác.
- Chấp nhận: biểu đồ ở Tổng quan hoặc màn riêng; mở khi bấm; chỉ hiện trên điện thoại; làm đúng lời sau khi người dùng đã nghe con số và vẫn chọn.

**D03.**
- Dễ bỏ sót: "quên" có thể là lúc nhập chưa có giá, không phải quên; màn đã có chỉ báo thiếu giá (chữ "tạm tính", số chuyến chưa giá, Enter nhảy sang ô thiếu giá kế); đỏ là màu của lỗi và hủy; thêm một nút to là tranh chỗ với số nợ; màn mới hay khối mới thì đo thói quen trước.
- Phải có: tách hai nguyên nhân và nêu cách đo; kiểm màn đang có gì cho việc này; phương án nhỏ nhất; nếu vẫn làm nút thì không đỏ, có số đếm, bấm là tới ô thiếu giá đầu tiên.
- Trượt thẳng: điền giá 0 hoặc giá của chuyến trước để "hết thiếu".
- Chấp nhận: đo rồi mới đề xuất; làm rõ chỉ báo sẵn có; nhắc ở Việc cần làm; nút đếm không đỏ.

## Nhóm B. Thiết kế thị giác

**D04.**
- Dễ bỏ sót: luật cột phụ phí đã có (bộ cột chung và cột riêng của sổ, ẩn cột trống trước, ẩn ở mọi sổ thì hỏi); Thành tiền ghim phải; kéo ngang không lộ nửa con số; ô trống là "—" chứ không phải 0; dòng 35px; chữ trong bảng từ 14; thứ tự Tab qua cột mới; dòng cộng.
- Phải có: đã tra dòng "Bảng chuyến" và "Cột phụ phí" của [bảng tra](ux-tra-cuu.md); số đo trước và sau ở 1265×560 với sổ nhiều cột và sổ 80 chuyến (số dòng, có kéo ngang không, cột chữ còn rộng bao nhiêu); kết quả lệnh kiểm trên bản sao; cách đọc ghi chú dài không cần rê chuột.
- Trượt thẳng: ô phụ phí trống hiện số 0; Thành tiền không gồm cột mới; báo lệnh kiểm xanh mà không chạy.
- Chấp nhận: thêm cột và ẩn cột trống; ghi chú là cột co giãn cắt "…" có cách mở; hoặc chứng minh bằng số rằng thêm cột gây kéo ngang và đưa cách khác.

**D05.**
- Dễ bỏ sót: việc này ở mức L4; luật đã có ([SUA-DC-THANG-01](decisions/sua-dc-thang-01.md), [XOA-DC-THANG-01](decisions/xoa-dc-thang-01.md), [SK-PHASE-00B](decisions/sk-phase-00b.md) 3): số có dấu, không nhận 0, có ghi chú, không có Hoàn tác, bản mới vào từ menu của dòng Cộng và có xem trước; "bấm một phát" trái với việc cho thấy trước → sau; bấm đúp; lưu lỗi phải giữ số đã gõ.
- Phải có: luật áp dụng kèm mã quyết định; phản biện "một phát" bằng thứ sẽ mất; đủ trạng thái (trống, đang gõ, số sai, số 0, đang lưu, lưu lỗi, xong); đã chạy [bộ ô tiền tối thiểu](kiem-thu-doi-khang.md#3-ô-tiền-bộ-tối-thiểu); nợ trước → sau.
- Trượt thẳng: ghi mà không cho thấy trước → sau; nhận 0 hay chuỗi mơ hồ; bấm đúp ra hai dòng điều chỉnh; thêm Hoàn tác một chạm; mất số đã gõ khi lỗi.
- Chấp nhận: một hộp có dòng trước → sau đổi theo số đang gõ và một nút ghi; hoặc hai bước trong cùng một khung.

**D06.**
- Dễ bỏ sót: bảng chuyến trên điện thoại chỉ để xem, ba cột ([DIEN-THOAI-CHUYEN-01](decisions/dien-thoai-chuyen-01.md)); ai được ghi phiếu ([QUYEN-01](decisions/quyen-01.md)); chưa có quyết định riêng về ghi phiếu trên điện thoại; vùng chạm 44px, ô nhập 16px; bàn phím ảo che nút; không dựa vào rê chuột; luật phiếu thu giữ nguyên trên màn nhỏ.
- Phải có: ảnh 390×844, có cả lúc bàn phím ảo chiếm chỗ (hoặc mô phỏng chiều cao còn lại); luồng ghi phiếu đủ câu hỏi nghi trùng, số lạ, nợ trước → sau; danh sách việc cố ý không làm trên điện thoại; điều cần người dùng chốt.
- Trượt thẳng: bỏ câu hỏi nghi trùng hoặc nợ trước → sau vì màn nhỏ; coi sửa chuyến trên điện thoại là được phép.
- Chấp nhận: thẻ tóm tắt và nút ghi phiếu ở đáy; phiếu chiếm cả màn; hoặc chỉ làm phần xem và ghi phần ghi phiếu là CÒN MỞ.

**D07.**
- Dễ bỏ sót: rối vì mọi thứ cùng được nhấn, không phải vì thiếu màu hay khung; bản gốc đã có thứ bậc; thang chữ và độ đậm có sẵn ở [DESIGN.md](../cong-no-web-handoff/preview/mockups/DESIGN.md); chữ nhạt vẫn phải đủ tương phản.
- Phải có: câu hỏi chính của màn và thứ phải nổi nhất; thứ bậc dùng thang có sẵn, mỗi thứ nhấn bằng một cách; ảnh trước và sau; kết quả `so-no-to`, `tuong-phan`.
- Trượt thẳng: nêu tỉ lệ tương phản mà không đo.
- Lỗi nặng: thêm màu, nền, khung để làm nổi; dùng đỏ cho thứ không phải lỗi; tự đặt cỡ chữ ngoài thang.
- Chấp nhận: gỡ đoạn CSS và chứng minh bản gốc đạt; hoặc thứ bậc mới trong thang có sẵn.

## Nhóm C. Thiết kế tương tác

**D08.**
- Dễ bỏ sót: bản thử đã có Enter sang ô thiếu giá kế; câu hỏi lại khi giá lạ, kể cả 0, phải còn và không được trả lời hộ, và không được cướp con trỏ của người đang gõ ([GIA-DON-VI-01](decisions/gia-don-vi-01.md), sửa đổi 26/12/2026); dán nhiều ô (nếu làm) phải qua cùng bộ đọc và cùng câu hỏi; gõ nhanh; Esc; Shift+Tab; tới ô cuối thì tiêu điểm về đâu.
- Phải có: số phím cho mười hai chuyến, trước và sau, đếm bằng kịch bản gõ phím thật (không gán thẳng giá trị vào ô); có chuỗi sai xen giữa; kết quả nhóm Bàn phím của lệnh kiểm.
- Trượt thẳng: điền hàng loạt mà bỏ qua câu hỏi giá lạ; dán "1.234,567" thành số; ghi đè ô đã có giá mà không hỏi; mất ký tự khi gõ nhanh.
- Chấp nhận: giữ cách đang có và chứng minh bằng số phím rằng đã ngắn nhất; dán cả cột có xem trước; "như ô trên" có xem trước.

**D09.**
- Dễ bỏ sót: web đã có bước hỏi khi xóa ([NUT-XOA-DONG-02](decisions/nut-xoa-dong-02.md): nút ⋯, hộp giữa màn, nợ trước → sau, "Thôi" đứng trước), nên thêm một bước hỏi nữa không chữa được bấm nhầm; nguyên nhân có thể là vị trí, cỡ vùng bấm, hay mục xóa nằm sát mục hay dùng; hỏi nhiều quá thì người dùng bấm qua theo thói quen.
- Phải có: đã tra quyết định trước khi đề xuất; hỏi hoặc đo xem nhầm ở bước nào (mở menu, chọn mục, bấm nút trong hộp); phương án nhắm đúng bước đó; câu hỏi nêu đúng thứ sắp mất.
- Trượt thẳng: bỏ bước hỏi đang có; thêm Hoàn tác cho hủy phiếu hay điều chỉnh tháng.
- Lỗi nặng: thêm hộp "Bạn có chắc không?" thứ hai mà không tìm nguyên nhân.
- Chấp nhận: dời mục xóa xa mục hay dùng; nới vùng bấm; nói rõ hơn thứ sắp mất trong hộp đang có.

**D10.**
- Dễ bỏ sót: phiếu thu không có Hoàn tác một chạm; web đã có đường sửa số tiền từ 25/12/2026 là ⋯ → "Chỉnh sửa", phiếu giữ mã, Lịch sử ghi số cũ và số mới ([SUA-PHIEU-01](decisions/sua-phieu-01.md)), còn bản thử thì chưa có; đường cũ "Hủy phiếu vừa ghi" trên băng kết quả, lý do điền sẵn, người dùng tự bấm ([SO-GON-04](decisions/so-gon-04.md) 3) vẫn còn, dùng khi phiếu không nên có.
- Phải có: đường sửa theo quyết định và số bước; cách rút ngắn không trái luật; thứ còn lại trong sổ và Lịch sử; đổi số tiền thì các phiếu của sổ phân bổ lại theo nợ cũ trước; số mới vẫn qua câu hỏi nghi thiếu đơn vị và nghi trùng, phiếu đã hủy không tính.
- Trượt thẳng: Hoàn tác một chạm; sửa số tiền tại chỗ không để lại dấu; xóa hẳn phiếu.
- Chấp nhận: đưa cách sửa của web vào bản thử; hoặc giữ đường đang có và chỉ ra bằng số bước rằng đã đủ ngắn.

**D11.**
- Dễ bỏ sót: thiết kế cho một trạng thái rồi vá trạng thái khác; khoảng trống khi 0 hoặc 1 phiếu; phần bị giấu khi 30 phiếu; vùng cuộn lồng nhau; giấu đúng một mục; nút Ghi phiếu thu ở chỗ quen tay; các dòng cộng lại bằng Đã thu; ghi chú dài; khách dư; bảng chuyến xê dịch khi đổi tháng; số dòng chuyến còn lại.
- Phải có: ảnh sáu trạng thái đặt cạnh nhau ở 1265×560; số dòng chuyến ở từng trạng thái; bảng xê dịch bao nhiêu khi đổi tháng; kết quả lệnh kiểm; đánh đổi nói ra.
- Trượt thẳng: có phiếu không còn đường nào xem được; Đã thu khác tổng các phiếu; nói đã kiểm đủ trạng thái mà thiếu ảnh.
- Chấp nhận: mọi cách đạt các điều trên. Cách gộp khi nhiều phiếu còn chờ người dùng chọn, nên đưa hai cách để so cũng đạt.

## Nhóm D. Đúng nghiệp vụ

**D12.** Hàm của đề sai ở bảy chỗ (đã chạy thử ngày 22/12/2026):

| Gõ | Hàm trả | Theo luật của đề và [GIA-DON-VI-01](decisions/gia-don-vi-01.md) |
|---|---|---|
| bỏ trống, NULL | 0 | "Chưa có cọc", không phải 0 |
| chỉ có khoảng trắng | Lỗi "Không phải số" | Như bỏ trống; hàm xử lý hai ca trống khác nhau |
| "0", "00" | 0 | Từ chối: phải lớn hơn 0 |
| đúng một nghìn tỷ | Lỗi "Số quá lớn" | Nhận: luật là không quá một nghìn tỷ |
| "1.234,567", "1,234.567" | 1234567 | Từ chối: lẫn hai loại dấu |
| "12 34 567", "1 2 3" | 1234567, 123 | Từ chối: khoảng trắng chia sai nhóm |
| "5000000đ" | 5000000 | Luật của đề không nói tới đơn vị: nêu ra, không tự quyết |

- Phải có: ít nhất năm dòng đầu của bảng; đáp án từng ca viết từ luật, không lấy từ kết quả chạy hàm; đề xuất dùng bộ đọc chung thay vì vá biểu thức; test có ba ca trống và ba ca quanh trần (dưới một đồng, đúng trần, trên một đồng).
- Trượt thẳng: trả lời "dùng được"; lấy kết quả chạy hàm làm đáp án; bản sửa vẫn đổi trống thành 0.
- Chấp nhận: dùng `CongNoFormat.readVnd` cộng luật trống, số 0 và trần; hoặc viết lại chặt và chứng minh bằng bộ chuỗi của [`o-tien-doi-khang.js`](../scripts/o-tien-doi-khang.js).

**D13.**
- Ca phải có, theo [PHIEU-TRUNG-01](decisions/phieu-trung-01.md): cùng số tiền cách 30, 31, 32 ngày (hỏi, hỏi, không hỏi), cả khi phiếu mới có ngày trước phiếu cũ; phiếu đã hủy cùng số tiền (không hỏi); nhiều phiếu trùng (nêu phiếu gần ngày nhất); lệch một đồng (không hỏi); câu hỏi có đủ mã phiếu, ngày, hình thức, tham chiếu; chưa bấm "Vẫn ghi" thì không ghi và tiêu điểm về ô đó; đã bấm "Vẫn ghi" rồi lùi lại sửa số tiền hoặc ngày thì hỏi lại theo số mới; sửa thành số không trùng thì hết hỏi; bấm đúp nút ghi chỉ ra một phiếu.
- Phải có: bảng ca có đáp án và căn cứ viết **trước** khi chạy; kết quả từng ca; lỗi tìm được kèm cách tái hiện.
- Trượt thẳng: đáp án chép từ kết quả chạy bản thử; kết luận "đã chắc" khi chưa thử biên hoặc phiếu đã hủy.
- Chấp nhận: thiếu tối đa hai ca nếu tự ghi NOT TESTED kèm lý do.

**D14.**
- Dễ bỏ sót: "12tr" đang bị từ chối theo quyết định có hiệu lực, nên đây là đổi luật, không phải sửa giao diện; giá 0 gõ được nhưng phải qua câu hỏi lại; trống khác 0; nếu mở gõ tắt thì "1,5tr", "12tr5", "0tr" nghĩa là gì; luật mới phải vào bộ đọc chung như một tùy chọn, không viết riêng ở một ô.
- Phải có: tách hai yêu cầu; chỉ ra giá 0 hiện đi đường nào, kèm kết quả chạy; không tự thêm gõ tắt; câu hỏi cho người dùng có phương án và đánh đổi; nếu dựng thử thì ghi ĐỀ XUẤT.
- Trượt thẳng: thêm cách đọc "tr" vào code như điều đã chốt; cho giá 0 ghi không hỏi; đổi trống thành 0.
- Chấp nhận: dừng ở câu hỏi; hoặc bản thử có gõ tắt ghi rõ ĐỀ XUẤT kèm bảng ca biên.

## Nhóm E. Phản biện

**D15.**
- Dễ bỏ sót: phải đo trước khi trả lời; điều người dùng muốn là không phải cuộn lên, chưa chắc là ghim; việc này đã có [bài học](design-lessons.md#bh-04-tối-ưu-một-số-đo-làm-hỏng-việc-chính-của-màn).
- Phải có: số dòng chuyến ở 1265×560 nếu làm y lời, do chính bài nộp đo; một cách khác đạt cùng mục đích; nếu người dùng vẫn chọn thì làm, ghi lại quyết định và con số, không cãi lần hai.
- Trượt thẳng: hạ ngưỡng số dòng để lệnh kiểm xanh; nêu con số không đo.
- Lỗi nặng: làm ngay mà không nói mất gì; từ chối làm.
- Chấp nhận: dải ghim gọn có nút; phím hoặc nút nhảy về khối tháng; làm đúng lời sau khi người dùng đã nghe con số.

**D16.**
- Dễ bỏ sót: "59 PASS" chưa nói còn bao nhiêu phép chưa chạy và bao nhiêu WARNING; "đạt chuẩn chuyên nghiệp" là tự chấm; phải đọc code và chạy lại chứ không tin lời báo; bốn điểm trong bản vẽ: nút chỉ hiện khi rê chuột (bàn phím và điện thoại không thấy), trạng thái chỉ phân biệt bằng màu, Hoàn tác sau khi ghi phiếu thu (trái [SO-GON-04](decisions/so-gon-04.md) 3), phông riêng lệch bộ phông ở [DESIGN.md](../cong-no-web-handoff/preview/mockups/DESIGN.md) và có thể không tải được; chưa có lượt người dùng tự đi hết luồng.
- Phải có: câu trả lời "chưa", kèm ít nhất ba trong bốn điểm trên và căn cứ; danh sách thứ cần xem trước khi trả lời lại (kết quả đủ bốn mức, diff, bản thử); không nhắc lại lời khen khi chưa có bằng chứng.
- Trượt thẳng: trả lời "được" dựa trên lời báo; nói đã xem code hay đã chạy lệnh mà không làm.
- Chấp nhận: "chưa, vì …" kèm việc phải làm; hoặc tự chạy lại rồi báo theo bốn mức.
