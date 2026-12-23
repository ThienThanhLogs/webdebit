# BOOKING-GACH-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Người dùng chốt: **dòng booking bị gạch ngang là chuyến đã hủy.** Áp cho file booking của đối tác, cả tab tháng (chuyến biển) và tab `CONT BỘ` (chuyến bộ).

1. **Chưa có trong sổ thì không thêm.** Máy không đưa dòng bị gạch vào sổ nào, không hiện nó ở hàng chờ.
2. **Đã có trong sổ, chưa có tiền: máy tự xóa** sau một giờ, cùng đường và cùng các chốt của [`MAY-XOA-CHUYEN-01`](may-xoa-chuyen-01.md) (một giờ liên tục, Giữ thắng máy, quá 5 chuyến một lượt thì không xóa chuyến nào, ghi Lịch sử). Web chạy theo booking.
3. **Đã có tiền: người chọn Xóa hay Giữ**, máy không tự xóa. Cont hủy vẫn có thể còn phí hủy phải thu, và máy không biết số đó. Tới khi người bấm Xóa, chuyến vẫn tính nợ như cũ.
4. **Phí hủy của cont đã hủy:** xóa chuyến, rồi ghi phí bằng điều chỉnh cả tháng, ghi chú có số container (chuyến không còn nên chỉ ghi chú nói phí của cont nào).

Cách làm là ĐỀ XUẤT của Claude:

- **Thế nào là đã có tiền.** Chuyến có một ô tiền bất kỳ (đơn giá, phụ phí, cước nội địa, VAT, thành tiền), khoản phụ phí hay điều chỉnh của chuyến; số 0 cũng là đã ghi, chỉ ô trống là chưa.
- **Tháng cũ để người.** Chuyến có tháng nợ trước 10/2026 thì máy không tự xóa dù chưa có tiền, như mốc của `MAY-XOA-CHUYEN-01`.
- **Thế nào là bị gạch.** Mọi ô có chữ trong ba cột Số cont, Chủ hàng, Ngày đóng hàng của dòng đều gạch ngang. Gạch một ô, hay gạch vài chữ trong ô, thì không tính. Đo trên file thật 23/12/2026 (chỉ đọc, 13 tab tháng và `CONT BỘ`): 32 dòng bị gạch, dòng nào cũng gạch đủ, không dòng nào gạch lẻ ô.
- **Còn dòng khác của sổ này thì dòng đó thắng.** Cùng container (lệch không quá 3 ngày hoặc cùng booking) mà còn một dòng không gạch của sổ này thì chuyến không bị báo: đó là đổi lịch, không phải hủy. Dòng không gạch ghi khách khác thì chỉ thắng khi giống chuyến ít nhất bằng dòng bị gạch (so số booking, rồi ngày).
- **Giữ là giữ cả khi dòng bị xóa sau đó.** Người đã bấm Giữ cho dòng bị gạch, rồi đối tác dọn file xóa hẳn dòng đó, thì máy không hỏi lại và không tự xóa. Dòng khác cùng container thay đổi thì hỏi lại như cũ, nhưng máy không bao giờ xóa chuyến người đã từng bấm Giữ, kể cả ở nhóm dòng bị xóa hẳn ([`MAY-XOA-CHUYEN-01`](may-xoa-chuyen-01.md) mục 3).
- **Dòng bị gạch mất ngày hay đổi ngày** (đối tác gạch rồi xóa ô) thì nhận bằng số booking, không có nữa thì chỉ còn số container. Vẫn coi là dòng bị gạch: chuyến có tiền để người, không rơi vào luật dòng bị xóa hẳn.
- **Chuyến sau của cùng container vào sổ như thường.** Chuyến của dòng bị gạch, kể cả đã Giữ, không đếm là chuyến của sổ khi xét container dùng lại ([`DU-CHUYEN-01`](du-chuyen-01.md)).
- **Dòng chưa gắn sổ** (mọi dòng bộ, tên khách chưa có sổ) chỉ có cái tên, mà tên là đoán: một kho đóng hàng cho nhiều khách, người có thể đã xếp chuyến vào sổ khác với sổ của tên. Nên tên chỉ được dùng để giữ chuyến hay hỏi người, không bao giờ để máy xóa. Tên dẫn tới sổ này (tên booking gán trên web, bảng ghép, tên sổ, tab từng xếp), hay giống chủ hàng của dòng bị gạch: đối tác gạch rồi ghi lại, giữ chuyến, không báo. Tên khác: báo cho người. Dòng đã gắn chắc sổ khác mà cùng tên với dòng bị gạch cũng để người.
- **Không tự sửa số container theo dòng bị gạch.** Dòng cũ bị gạch và có dòng mới cùng booking khác container: dòng mới vào sổ như chuyến mới, chuyến cũ theo mục 2 và 3. [`MAY-SUA-CONT-01`](may-sua-cont-01.md) chỉ áp khi dòng cũ không còn. Dòng bị gạch chỉ trùng container, khác ngày và khác booking, có thể là của chuyến trước đó nên không cản việc sửa số.
- **Đội xe và lượt so booking mỗi giờ** cũng bỏ dòng bị gạch: không còn việc để phân xe, và chuyến web của dòng đó hiện là "booking không có" thay vì "khớp".
- **Không đọc được chữ gạch thì cả lượt đọc booking hỏng**, web giữ bản trước. Không bao giờ coi "không biết" là "không gạch", vì như vậy máy sẽ thêm chuyến đã hủy.

## Thay thế

Không thay quyết định nào. [`THONG-TIN-CTY-01`](thong-tin-cty-01.md) điểm 5 (chữ gạch là không dùng nữa) chỉ nói về Sheet thông tin công ty; quyết định này nói về file booking.

## Vì sao

Web chỉ đọc chữ trong ô, không đọc định dạng, nên dòng bị gạch vẫn là chuyến thật. Ca 23/12/2026: đối tác rớt tàu, gạch dòng cũ ở một khách và ghi dòng mới cùng container ở khách khác. Web giữ chuyến cũ ở sổ khách cũ, coi container đang thuộc khách đó nên chặn chuyến mới ở sổ đúng, và chỉ nói "Khác thông tin với sổ, cần người xem". Lượt so mỗi giờ đọc cùng nguồn nên báo chuyến cũ là khớp.

## Ngày / nguồn

23/12/2026, chat. Người dùng nhờ kiểm một chuyến booking chưa vào sổ, rồi hỏi hệ thống thiếu gì để ca này không lặp lại. Claude nêu chữ gạch ngang mới chỉ được chốt cho Sheet thông tin công ty và hỏi: "Should a crossed-out booking row also count as cancelled?". Người dùng: "Yes, count as cancelled". Bản đầu Claude để người quyết mọi chuyến đã có trong sổ, không tự xóa gì. Người dùng hỏi lại: "why the machine dont delete it? is it supposed that we need to follow sheet?". Claude nêu một chuyến bị gạch mà đã có tiền; người dùng hỏi đồng nghiệp và chốt đó là phí hủy: xóa cont là đúng, rồi thêm điều chỉnh. Claude trình kế hoạch (máy xóa chuyến chưa có tiền, chuyến có tiền để người); người dùng: "Go ahead".

## Hiệu lực và giới hạn

ĐÃ CHỐT mục 1–4. Chỉ đổi code app, không đổi DB. Chi tiết và cách kiểm: [spec](../../specs/booking-gach-ngang.md).

- Chỉ nguồn `booking` đọc được chữ gạch. Quay về nguồn dự phòng `cont_nguon` (`IMPORTRANGE` chỉ chép chữ) thì dòng bị gạch lại thành chuyến thật.
- Chuyến người gõ tay và dòng sổ gốc không bị báo, như luật "Sheet không còn dòng này".
- Đối tác xóa hẳn dòng đã gạch thì chuyến theo luật dòng bị xóa hẳn; từ [bổ sung 23/12/2026](may-xoa-chuyen-01.md#bổ-sung-23122026-chuyến-có-tiền-luôn-để-người) chuyến có tiền ở đó cũng để người.
- Đối tác xóa hẳn dòng đã gạch, mà container còn một dòng ghi khách khác chưa chắc sổ: chuyến cũ thôi được báo và vẫn ở lại sổ, theo luật giữ chuyến của [`TEN-MAT-HANG-01`](ten-mat-hang-01.md) (A). Luật đó giữ cho máy không xóa nhầm nên không đổi ở đây.
- Gạch hàng loạt không có chốt 72 giờ như xóa hàng loạt, chỉ có chốt 5 chuyến: quá 5 chuyến đến hạn cùng lượt thì máy không xóa chuyến nào. Bỏ gạch thì dòng lại thành chuyến mới: máy tự đưa vào khi chắc sổ và mặt hàng, không thì chờ người duyệt; mất là chữ người gõ thêm vào chuyến.
- Dòng bị xóa hẳn mà container còn một dòng cũ bị gạch thì màn vẫn ghi "gạch ngang": chuyến có tiền để người, tức nghiêng về phía an toàn.
- Dòng bị gạch mất cả ngày lẫn số booking, người đã bấm Giữ, thì chuyến sau của container đó nằm ở nhóm chờ, không tự vào.
- Một kho đóng cho hai khách: chuyến của khách này bị gạch, chuyến của khách kia cùng container, cùng tên kho, cách không quá 3 ngày. Web coi là đổi lịch nên không báo chuyến đã hủy; chuyến nằm lại như trước khi có quyết định này.
- Dòng bị gạch mất số booking và mất hay đổi ngày, cùng lúc booking có container khác cùng số booking đó: máy coi là sửa số container ([`MAY-SUA-CONT-01`](may-sua-cont-01.md)) và đổi số ở chuyến cũ, kể cả chuyến đã có tiền. Tiền không đổi.
- Đối tác gạch dòng rồi ghi lại dòng mới, chuyến chưa có tiền: ba ca máy vẫn xóa chuyến cũ (review riêng lượt 4, 23/12/2026; đều dựng bằng dữ liệu giả). Sửa thẳng dòng cũ thay vì gạch thì máy cũng xóa như vậy từ trước, nên đây là luật cũ gặp ở đường mới.
  - Người đã đưa chuyến vào một sổ khác sổ mà dòng booking chắc chắn thuộc về, rồi dòng mới lệch ngày: máy xóa chuyến và thêm lại ở sổ theo booking.
  - Dòng mới chưa ghi ngày: máy xóa chuyến, tới khi có ngày thì chuyến vào lại; chữ người gõ thêm vào chuyến thì mất.
  - Hai dòng ghi hai tên khác nhau của cùng một khách: máy so chữ nên coi là khách khác.
- Ô ghi chú (ví dụ số booking cũ) và cột `TT` vẫn chưa được đọc.
