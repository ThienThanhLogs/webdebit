# Kiểm thử đối kháng: tìm lỗi mà bộ test đang có không thấy

Ngày 22/12/2026 bộ tự kiểm của bản thử Sổ khách bắt được 57 trên 57 lỗi cấy vào, trong khi bản thử vẫn ghi giá 0 không hỏi và đọc "1.234,567" thành một triệu hai. Con số 57/57 chỉ nói rằng 57 lỗi **đã biết** không quay lại. Trang này là cách đi tìm lỗi chưa biết, dùng cho mọi màn và mọi bản thử.

**Dùng khi:** việc ở [mức L3, L4](ux-guidelines.md#mức-rủi-ro), và mọi lần thêm hay sửa ô nhập, luật tiền, câu hỏi lại, bước xác nhận. **Trạng thái:** ĐỀ XUẤT của Claude 22/12/2026; các luật dẫn tới quyết định thì theo quyết định.

## 1. Đáp án lấy từ đâu

| Thứ bậc | Nguồn | Ghi chú |
|---|---|---|
| 1 | Quyết định đã chốt, `docs/decisions/<id>.md` | Qua [bảng tra](ux-tra-cuu.md) hoặc [sổ quyết định](decisions.md) |
| 2 | [Luật nghiệp vụ](business-rules.md) | |
| 3 | Model và test của web đang chạy | Hành vi đã duyệt, nhưng có thể lệch quyết định |
| 4 | Bản thử, fixture | Không bao giờ là nguồn của luật |

- **Đáp án của một ca thử viết từ nguồn 1, 2**, hoặc do một mô hình độc lập với thứ đang kiểm trả ra (bản thử thì so với hàm của web; SQL thì so với mô hình tham chiếu). Không chạy hàm đang kiểm rồi chép kết quả vào làm đáp án.
- **Không mặc định web đúng.** Khi web, model và quyết định lệch nhau: ghi cả ba vế kèm `file:dòng`, nguồn có thẩm quyền là quyết định. Quyết định không nói tới thì hành vi của web chỉ là **mốc hồi quy**, không phải luật; đưa vào CÒN MỞ cho người dùng chốt. Không tự sửa code web khi việc đang làm không phải việc đó.
- Ví dụ: tới 25/12/2026 ô phụ phí của Sổ khách trên web nhận "12 34 567" là một triệu hai, trong khi [GIA-DON-VI-01](decisions/gia-don-vi-01.md) nói ô gõ số tiền của Sổ khách đọc bằng bộ đọc chặt, nhóm ngăn nghìn phải đều. Phép soi ở mục 3 ghim chỗ lệch là CÒN MỞ, bản thử theo quyết định chứ không theo web. Web sửa xong ([PHI-ROI-O-01](decisions/phi-roi-o-01.md)) thì phép soi đỏ, nhắc bỏ chỗ ghim và sửa bản thử theo.
- Quyết định chỉ có hiệu lực ở chỗ nó nêu. Ô tiền của Đội xe cũng nhận "12 34 567" và "1.234,567", nhưng GIA-DON-VI-01 chỉ nêu tên Thu chi, Chat Zalo và Sổ khách. Áp cùng luật cho Đội xe là ĐỀ XUẤT, chờ người dùng chốt; AI không tự gọi đó là lệch quyết định.

## 2. Mười cách tìm lỗi

Mỗi cách tìm một loại lỗi khác nhau. Việc L4 dùng đủ; việc L3 ít nhất cách 1, 2, 3, 4, 8.

| Cách | Tìm được lỗi gì | Làm ở WebDebit |
|---|---|---|
| 1. Theo yêu cầu | Quyết định đã chốt mà bản mới bỏ sót | Mỗi mục áp dụng trong [bảng tra](ux-tra-cuu.md) có ít nhất một ca. Bản thử 22/12 từng sót cả loạt quyết định vì thiếu bước này |
| 2. Giá trị biên | Sai ở mép ngưỡng: `<` thành `<=`, bỏ sót số 0 | Mỗi ngưỡng thử dưới một đơn vị, đúng ngưỡng, trên một đơn vị (`bien()` trong [`o-tien-doi-khang.js`](../scripts/o-tien-doi-khang.js)); 30, 31, 32 ngày của luật nghi trùng |
| 3. Phân lớp tương đương | Cả một loại đầu vào chưa ai thử | Chia đầu vào thành lớp, mỗi lớp một ca, kể cả lớp phải bị từ chối. Ô tiền: mười sáu lớp ở mục 3 |
| 4. Chuyển trạng thái | Lỗi chỉ hiện khi đi lùi, đóng giữa chừng, sửa sau khi đã xác nhận | Vẽ các trạng thái của luồng (đang gõ, bị hỏi, xác nhận, đã ghi, đã hủy), thử mọi mũi tên, cả mũi tên lùi |
| 5. Đối chiếu hai bản | Bản chép lại lệch bản gốc | Cùng một đầu vào cho hai bản độc lập: bản thử với hàm của web, bản trước với bản sau. Lệch thì phải giải thích |
| 6. Bất biến | Số sai mà từng bước nhìn vẫn hợp lý | Điều luôn đúng sau mọi thao tác: nợ sau = nợ trước − tiền thu; một lần ghi ra một phiếu; các dòng cộng lại bằng số tổng; chưa có số khác số 0 |
| 7. Phủ định | Thứ không được xảy ra mà vẫn xảy ra | Chưa trả lời câu hỏi mà đã ghi; bỏ trống thành 0; đổi vô hại mà test đỏ |
| 8. Hồi quy | Lỗi cũ quay lại | Mỗi lỗi đã sửa có một ca từng đỏ. Chạy bộ kiểm mới trên bản cũ: phải đỏ đúng chỗ |
| 9. Cấy lỗi | Phép kiểm không biết đỏ | Cấy lỗi vào bản đang kiểm, phép kiểm phải đỏ **đúng lý do**; điều kiện ở mục 4 |
| 10. Thăm dò | Thứ không ai nghĩ tới | Mười lăm phút cố làm hỏng, không theo kịch bản: dán, gõ nhanh, bấm đúp, lùi, đổi cỡ màn giữa chừng. Ca lạ nào hỏng thì viết thành test |

Hai câu tự hỏi trước khi báo xanh: "Ca nào tôi **chưa** thử?" và "Nếu tôi muốn ghi sai tiền qua màn này thì làm cách nào?".

## 3. Ô tiền: bộ tối thiểu

Mười sáu lớp, khai một chỗ ở [`scripts/o-tien-doi-khang.js`](../scripts/o-tien-doi-khang.js) kèm đáp án viết tay theo quyết định:

| Loại | Lớp |
|---|---|
| Chuỗi gõ (13) | NULL · bỏ trống · số 0 · số âm · rất lớn · vượt giới hạn · đúng giới hạn · dưới giới hạn một đơn vị · dấu chấm, dấu phẩy · dấu phân cách không nhất quán · khoảng trắng bất thường · chuỗi có đơn vị · dán từ Excel hoặc Sheet |
| Cách thao tác (3) | gõ nhanh, xóa và gõ lại · sửa số sau khi đã xác nhận cảnh báo · gửi lại, bấm nhiều lần |

| Đang làm | Việc phải làm |
|---|---|
| Thêm một ô tiền trên web | Đọc bằng `CongNoFormat.readVnd`. Thêm một dòng vào `hamDocCuaWeb()`, chạy `node scripts/o-tien-doi-khang.js`; test [`test-o-tien-doi-khang.js`](../cong-no-web-handoff/preview/test-o-tien-doi-khang.js) đỏ khi có chỗ lệch mới |
| Ô tiền trong bản thử | Bản thử không gọi được code web nên phải chép luật: so từng chuỗi của bộ này với hàm của web ngay trong lệnh kiểm của bản thử |
| Luật riêng của ô | Số 0, số âm, trần, ngưỡng hỏi lại: thử biên theo cách 2, đáp án lấy từ quyết định của ô đó |
| Ba lớp thao tác | Lái giao diện thật; điều phải đúng sau khi thao tác ghi ở `LUONG` trong cùng file |

Ô nhập khác (ngày, số container, số lượng) làm theo cùng khuôn: liệt kê lớp, viết đáp án từ quyết định, so bản chép với bản gốc.

## 4. Cấy lỗi: khi nào được tính là bắt được

Một lỗi cấy chỉ tính là bị bắt khi đủ sáu điều:

1. Trên bản sạch, phép kiểm nhắm tới đã chạy và PASS.
2. Lỗi thật sự được cấy vào trang (không phải dòng mã cấy bị bỏ qua).
3. Sau khi cấy, đúng phép kiểm đó đã chạy ít nhất một lần.
4. Nó đỏ vì **đo thấy** hành vi sai, không phải vì luồng gãy.
5. Lý do đỏ khớp với hành vi mà lỗi cấy làm sai (mỗi lỗi cấy khai trước lý do mong đợi).
6. Không có lỗi hạ tầng xen vào lượt chạy đó.

**Không tính là bắt được:** hết giờ chờ, sai selector, lỗi JavaScript không liên quan, trình duyệt sập, không mở được fixture, NOT TESTED, phép kiểm chạy 0 lần, đỏ vì nguyên nhân khác lỗi được cấy. Các ca này báo riêng là "không kết luận được".

**Đối chứng** chạy cùng lượt, để biết chính cách chấm có đáng tin không:

| Đối chứng | Phải ra |
|---|---|
| Đổi vô hại (thêm một biến không ai dùng) | Mọi phép kiểm vẫn PASS |
| Lỗi hạ tầng không liên quan (nút không bấm được, đổi tên lớp mà bộ kiểm dùng để tìm) | "Không kết luận được", không phải "bắt được" |
| Lỗi thật ở chỗ khác (nhắm phép kiểm không đo chỗ đó) | Phép kiểm được nhắm vẫn PASS |

Ngày 22/12/2026, cách chấm cũ của `--tu-kiem` tính hai đối chứng loại thứ hai là "bắt được" chỉ vì hết giờ chờ. Cùng ngày, review độc lập lần hai chỉ ra cách chấm chưa giữ điều 6 ở bản có lỗi. Soát lại 72 lỗi cấy thì bốn lượt đang được tính công trái điều đó: một lượt trang ném lỗi JavaScript không khai, ba lượt luồng kiểm hết giờ chờ ngay sau khi đo ra lỗi. Nay lượt chạy nào có việc không tới cuối, trang ném lỗi JavaScript ngoài lỗi đã khai, hoặc một phép kiểm đi không hết luồng, thì không tính, ở cả bản sạch lẫn bản có lỗi; ba luồng kiểm kia nay dừng gọn khi đã thấy lỗi.

## 5. Ngưỡng: bốn con số khác nhau

| Con số | Ai đặt | Dùng để |
|---|---|---|
| **Mục tiêu** | Người dùng, hoặc quyết định | Biết đã tới đích chưa. Chưa tới thì báo, không giấu |
| **Mức tối thiểu chấp nhận** | Người dùng chốt, độc lập với kết quả của bản đang kiểm | Dưới mức này là BLOCKER |
| **Kết quả đo được** | Máy | Báo cáo. Không bao giờ tự thành mức tối thiểu |
| **Mốc hồi quy** | Kết quả của bản trước | Chỉ để báo "kém hơn bản trước". Không thay mức tối thiểu |

- Không lấy kết quả bản đang kiểm làm mức nghiệm thu mới. Không hạ ngưỡng cho xanh.
- Mức tối thiểu chưa ai chốt thì ghi CÒN MỞ ngay cạnh con số, và phép kiểm báo theo mục tiêu.
- Muốn đổi một ngưỡng: nêu số đo, nêu thứ phải đánh đổi, chờ người dùng đồng ý.

## 6. Báo kết quả

- PASS chỉ nói đúng thứ phép kiểm đã đo. Ghi số ca đã chạy và lớp nào chưa thử; lớp chưa thử là NOT TESTED.
- Model, trình duyệt, DB thử và web thật là bốn phạm vi riêng. Xanh ở phạm vi này không nói gì về phạm vi kia.
- Tự chấm, máy kiểm, người khác kiểm độc lập và người dùng thật xác nhận là bốn loại bằng chứng khác nhau; báo cáo ghi rõ đang có loại nào.
