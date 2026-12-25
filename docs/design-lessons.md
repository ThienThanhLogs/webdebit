# Sổ bài học thiết kế và kiểm chứng

Mỗi bài là một **loại** sai có thể lặp lại ở màn khác, kèm cách chặn. Đây không phải nhật ký chat và không ghi mọi lần sửa nhỏ. Nguyên tắc rút ra nằm ở [nguyên tắc thiết kế](design-principles.md); cách tìm lỗi ở [kiểm thử đối kháng](kiem-thu-doi-khang.md).

## Cách giữ sổ

**Thêm một bài khi** gặp một trong các việc: sai tiền hoặc mất thứ người dùng đã gõ; một lỗi lặp lại lần thứ hai; lỗi lọt qua bộ kiểm đang có; hiểu sai yêu cầu từ đầu; lỗi có thể lặp ở nhiều thành phần; góp ý của người dùng đáng thành nguyên tắc chung. Không thêm bài cho lỗi gõ nhầm, lỗi chỉ có ở một chỗ và đã có test.

**Chặn theo thứ tự này**, chỉ xuống bậc dưới khi bậc trên không làm được:

1. Bỏ nguyên nhân ở kiến trúc hoặc thành phần (không còn chỗ để sai).
2. Dùng chung một hàm, một nguồn luật.
3. Test tự động.
4. Luật kiểm trong lệnh check.
5. Cuối cùng mới là lời dặn cho AI. Không viết thêm lời dặn để che một lỗi sửa được bằng code.

**Dọn sổ:** trước khi thêm, tìm bài cùng nguyên nhân và ghi thêm vào đó thay vì mở bài mới. Bài nào đã chặn đủ bằng bậc 1 đến 4 thì rút còn ba dòng (triệu chứng, nguyên nhân, nơi chặn) và chuyển trạng thái ĐÃ MÃ HÓA. Bài không còn đúng thì ghi LỖI THỜI kèm lý do, giữ nguyên mã để link cũ không gãy. Trạng thái: ĐANG MỞ (chưa có máy chặn) · CHẶN MỘT PHẦN · ĐÃ MÃ HÓA · LỖI THỜI.

| Mã | Một câu | Trạng thái |
|---|---|---|
| [BH-01](#bh-01-chép-lại-luật-đọc-tiền-thay-vì-dùng-nguồn-chuẩn) | Chép lại luật đọc tiền thay vì dùng nguồn chuẩn | CHẶN MỘT PHẦN |
| [BH-02](#bh-02-đáp-án-lấy-từ-chính-thứ-đang-kiểm) | Đáp án lấy từ chính thứ đang kiểm | CHẶN MỘT PHẦN |
| [BH-03](#bh-03-bản-làm-lại-bỏ-sót-quyết-định-đã-chốt) | Bản làm lại bỏ sót quyết định đã chốt | CHẶN MỘT PHẦN |
| [BH-04](#bh-04-tối-ưu-một-số-đo-làm-hỏng-việc-chính-của-màn) | Tối ưu một số đo, làm hỏng việc chính của màn | CHẶN MỘT PHẦN |
| [BH-05](#bh-05-vá-theo-từng-lời-chê-không-xét-lại-giả-định) | Vá theo từng lời chê, không xét lại giả định | ĐANG MỞ |
| [BH-06](#bh-06-báo-xong-khi-bằng-chứng-còn-yếu) | Báo xong khi bằng chứng còn yếu | CHẶN MỘT PHẦN |
| [BH-07](#bh-07-tên-lớp-css-dùng-chung-kéo-lệch-khối-khác) | Tên lớp CSS dùng chung kéo lệch khối khác | CHẶN MỘT PHẦN |

## BH-01. Chép lại luật đọc tiền thay vì dùng nguồn chuẩn

- **Phát hiện:** 22/12/2026, review độc lập của Codex; tái hiện bằng bàn phím thật cùng ngày. **Phạm vi:** bản thử Sổ khách; soi tiếp thì thấy ô phụ phí của web cũng lệch, và ô tiền Đội xe đọc lỏng cùng kiểu.
- **Tình huống:** dựng bản thử một file HTML, không gọi được code web, nên viết lại bộ đọc số tiền.
- **Triệu chứng:** "1.234,567" và "12 34 567" vào sổ thành một triệu hai; giá 0 ghi luôn không hỏi; gõ tắt "12tr" được nhận dù web từ chối.
- **Nguyên nhân:** bản chép tự bỏ khoảng trắng và nhận lẫn chấm với phẩy; điều kiện hỏi lại viết `v && …` nên số 0 lọt. Không có phép nào so bản chép với bản gốc.
- **Nguyên tắc bị vi phạm:** [P8](design-principles.md#3-phán-đoán-thiết-kế) không đoán số; [GIA-DON-VI-01](decisions/gia-don-vi-01.md).
- **Chặn bằng:** bậc 2 khi được (code web gọi `CongNoFormat.readVnd`); bản thử thì bậc 3: so từng chuỗi với hàm của web trong lệnh kiểm của bản thử. Bộ chuỗi dùng chung và đáp án theo quyết định: [`scripts/o-tien-doi-khang.js`](../scripts/o-tien-doi-khang.js), [`test-o-tien-doi-khang.js`](../cong-no-web-handoff/preview/test-o-tien-doi-khang.js).
- **Màn khác có nguy cơ:** ô phụ phí Sổ khách từng lệch GIA-DON-VI-01 (`parseFeeInput` nhận "12 34 567"), web sửa ngày 25/12/2026 ([PHI-ROI-O-01](decisions/phi-roi-o-01.md)); ô tiền Đội xe (`docTien` nhận "1.234,567") đọc lỏng cùng kiểu, nhưng quyết định đó không nêu tên Đội xe nên đây là ĐỀ XUẤT áp cùng luật; test ghim Đội xe là CÒN MỞ; Bảng giá chưa có câu hỏi lại theo khoảng giá; mọi bản thử có ô nhập.
- **Còn thiếu:** người dùng quyết có áp luật đó cho Đội xe không, và có cho gõ tắt "tr", "k" không.

## BH-02. Đáp án lấy từ chính thứ đang kiểm

- **Phát hiện:** 22/12/2026. **Phạm vi:** cổng kiểm giao diện, mọi bộ test do chính người viết code viết.
- **Triệu chứng:** 57 trên 57 lỗi cấy bị bắt mà còn bốn lỗi nghiệp vụ; phép kiểm giá chỉ thử 38.500, không thử 0; ngưỡng chặn số dòng ở hai cỡ màn bằng đúng số bản thử đạt được.
- **Nguyên nhân:** ca thử và ngưỡng do cùng người, cùng lúc, nhìn vào cùng bản đang làm mà đặt ra, nên có chung điểm mù. Lỗi cấy lấy từ danh sách lỗi đã biết nên chỉ chứng minh lỗi cũ không quay lại.
- **Chặn bằng:** đáp án viết từ quyết định hoặc mô hình độc lập; biên và lớp tương đương liệt kê có hệ thống; tách mục tiêu, mức tối thiểu, kết quả đo, mốc hồi quy ([kiểm thử đối kháng](kiem-thu-doi-khang.md) mục 1, 2, 5).
- **Màn khác có nguy cơ:** mọi màn có ngưỡng do AI tự đặt (ghi "ĐỀ XUẤT" trong [Hướng dẫn UX/UI](ux-guidelines.md)); test model viết sau code.
- **Còn thiếu:** cách đạt mục tiêu ở hai cỡ màn còn thiếu một dòng lúc vừa mở. Người dùng chốt 22/12/2026: giữ mục tiêu, không hạ ngưỡng, chưa đổi bố cục ([bảng tra](ux-tra-cuu.md#số-dòng-chuyến-phải-thấy-trọn)).

## BH-03. Bản làm lại bỏ sót quyết định đã chốt

- **Phát hiện:** 22/12/2026. **Phạm vi:** bản thử Sổ khách Phase 04; mọi lần làm lại một màn.
- **Triệu chứng:** bản thử gọn hơn nhưng thiếu cả loạt điều đã chốt: không hỏi khi nghi trùng phiếu, bước xác nhận mất nợ trước, phiếu vừa ghi bỏ được không cần lý do, phụ phí gõ sai bị bỏ lặng lẽ ([danh sách](decisions/sk-phase-04.md#phản-hồi-bản-3-ngày-22122026)). Sau khi sửa vẫn sót mã phiếu trong câu nghi trùng ([PHIEU-TRUNG-01](decisions/phieu-trung-01.md)).
- **Nguyên nhân:** vẽ lại từ hình dung về màn, không đi từ danh sách luật của từng khối; tối giản mà không hỏi "ai nhìn thứ này để quyết định gì".
- **Nguyên tắc bị vi phạm:** [P3](design-principles.md#3-phán-đoán-thiết-kế), [P7](design-principles.md#3-phán-đoán-thiết-kế).
- **Chặn bằng:** [bảng tra theo khối](ux-tra-cuu.md) đọc trước khi vẽ và thử từng luật trước khi bàn giao; mỗi luật có phép kiểm trong cổng kiểm (nhóm Ghi tiền); danh sách "không được bỏ khi tối giản".
- **Màn khác có nguy cơ:** Tổng quan, Việc cần làm, Bảng thu khi làm lại; màn chưa có dòng trong bảng tra.

## BH-04. Tối ưu một số đo, làm hỏng việc chính của màn

- **Phát hiện:** 22/12/2026. **Phạm vi:** bố cục Sổ khách.
- **Triệu chứng:** ghim cả khối tháng để "không mất ngữ cảnh" thì ở 1265×560 chỉ còn 3 dòng chuyến; cố định chiều cao danh sách phiếu để bảng đứng yên thì tháng ít phiếu để trống; phép đo khoảng cách và thẳng mép đều đạt trong khi màn không làm việc được.
- **Nguyên nhân:** mỗi lần sửa nhắm một điều tốt (ngữ cảnh, ổn định, gọn) mà không ghi điều bị mất; chưa có số đo cho việc chính của màn nên máy chỉ đo thứ dễ đo.
- **Nguyên tắc bị vi phạm:** [P1, P2](design-principles.md#3-phán-đoán-thiết-kế); mục 2 "không khoe một số đo".
- **Chặn bằng:** phép kiểm `so-dong-mo`, `so-dong-cuon`, `vung-ghim`, `khoang-trong`; bảng so phương án trên cùng tiêu chí.
- **Màn khác có nguy cơ:** màn có bảng làm việc và khối tóm tắt phía trên (Việc cần làm, Bảng thu, Đội xe). Các màn này chưa có phép đo số dòng.

## BH-05. Vá theo từng lời chê, không xét lại giả định

- **Phát hiện:** 22/12/2026. **Phạm vi:** cách làm việc với phản hồi.
- **Triệu chứng:** khối phiếu thu đổi sáu cách trình bày trong một ngày (phương án A, phương án B, hướng 1, cuộn riêng, nút mở, dòng gộp); hộp phiếu thu nhảy chỗ giữa bước nhập và bước xác nhận; khoảng cách khác nhau giữa các trạng thái.
- **Nguyên nhân:** mỗi vòng chữa đúng lời vừa nghe, giữ nguyên cấu trúc; từng trạng thái, từng bước được sửa riêng nên lệch nhau.
- **Chặn bằng:** hiện chỉ có bậc 5: [dấu hiệu dừng vá](design-principles.md#6-khi-nào-dừng-vá), [P4, P10](design-principles.md#3-phán-đoán-thiết-kế). Máy đỡ được một phần qua `hop-dung-yen`, `bang-dung-yen`, `ngoai-pham-vi`.
- **Màn khác có nguy cơ:** mọi màn đang qua nhiều vòng góp ý.

## BH-06. Báo xong khi bằng chứng còn yếu

- **Phát hiện:** 22/12/2026. **Phạm vi:** bàn giao giao diện, và chính bộ tự kiểm.
- **Triệu chứng:** năm lần báo "đạt" mà không lần nào mở tới bước xác nhận, nơi ghi chú đã văng ra ngoài hộp; chỉ thử sổ bình thường, chỉ dùng chuột; bộ tự kiểm tính một lượt hết giờ chờ là "bắt được lỗi", rồi sau khi sửa vẫn tính công bốn lượt có lỗi thực thi: một lượt trang ném lỗi JavaScript không khai, ba lượt hết giờ chờ ngay sau khi đo ra lỗi (review độc lập lần hai).
- **Nguyên nhân:** lời báo không gắn với thứ đã thật sự chạy; công cụ kiểm chưa từng bị kiểm lại bằng đối chứng.
- **Chặn bằng:** bốn mức kết quả và sáu câu trước khi báo xong ([Hướng dẫn UX/UI](ux-guidelines.md#kiểm-giao-diện-trước-khi-bàn-giao)); 16 loại sổ giả và nhóm Bàn phím của cổng kiểm; điều kiện tính "bắt được" và đối chứng ([kiểm thử đối kháng](kiem-thu-doi-khang.md#4-cấy-lỗi-khi-nào-được-tính-là-bắt-được)).
- **Màn khác có nguy cơ:** màn chưa có lệnh kiểm riêng, đang dựa vào xem ảnh.

## BH-07. Tên lớp CSS dùng chung kéo lệch khối khác

- **Phát hiện:** 22/12/2026. **Phạm vi:** bản thử một file; CSS dùng chung của web.
- **Triệu chứng:** luật `.note` viết cho khối khác đẩy ghi chú phiếu thu ra ngoài hộp xác nhận.
- **Nguyên nhân:** tên lớp ngắn, không gắn với khối; sửa một chỗ không biết chỗ khác cũng dùng tên đó.
- **Chặn bằng:** phép kiểm `trong-hop` và `ngoai-pham-vi` bắt hậu quả; bước 6 của quy trình (`grep` trước khi đổi kiểu dùng chung). Bậc 1 chưa làm: đặt tên lớp có tiền tố của khối.
- **Màn khác có nguy cơ:** mọi bản thử một file; các tên chung như `.note`, `.row`, `.card` trong CSS của web.
