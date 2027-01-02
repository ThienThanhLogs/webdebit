# HANG-DOI-GIU-SO-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Sổ khách, sáu luật cho hàng đợi ghi nền ([`NHAP-NHANH-01`](../../specs/nhap-nhanh-01.md)):

1. **Câu "Chưa lưu …" ở lại** tới khi người dùng bấm ×, hoặc gõ lại đúng ô đó và lưu được. Ô khác lưu được, lệnh khác ghi xong thì câu vẫn còn;
   tin có nút Hoàn tác thay nó thì tin đó tắt là nó hiện lại. Câu "Ghi được 1/3 giá rồi dừng …" của lượt dán cũng vậy. Phí
   ở cột riêng bị từ chối mà ghi được cùng loại phí cho chuyến đó bằng khung phụ phí thì cũng là lưu được.
2. **Máy chủ bận thì không bỏ số nào.** Web tự gửi lại đúng lệnh đó, cùng khóa, tối đa hai lần (chờ 1 giây rồi 3 giây). Vẫn bận thì đầu sổ hiện
   Thử lại, mọi số vừa gõ còn nguyên trên màn và chờ sau nút đó.
3. **Gõ được trong lúc một lệnh khác đang ghi** (giá vừa dán, điều chỉnh cả tháng, phiếu thu, cấn trừ…). Số hiện ngay, gửi sau khi lệnh kia có kết
   quả. Lệnh kia chưa rõ kết quả thì các số này chờ sau Thử lại, đúng thứ tự.
4. **Không gửi lệnh trên sổ người dùng chưa xem.** Bấm một lệnh lúc ô trước còn đang lưu, ô đó bị từ chối và người khác đã đổi sổ, thì lệnh không gửi.
   Màn ghi "Lệnh vừa bấm chưa ghi vì sổ vừa đổi. Xem lại số mới rồi bấm lại."; giá vừa dán thì "… Dán lại để xem theo số mới."
   **Bị thay một phần 1/1/2027** bởi [`NHAP-LIEU-01`](nhap-lieu-01.md) (12): số gõ vào ô thì chỉ ô xung đột dừng, ô độc lập lưu tiếp. Lệnh tác động cả sổ giữ
   nguyên luật này. Web đổi khi chặng 3 lên; trước đó vẫn chạy như trên.
5. **Câu "Chưa lưu …" nêu tên từng ô còn chưa lưu**, kèm số tiền đã gõ, kể cả ô bị bỏ theo một ô bị từ chối. Quá ba ô thì nêu ba ô, còn lại đếm.
   Ô nào lưu được thì chỉ tên ô đó rời câu.
6. **Kết quả của một lệnh không bao giờ đóng, xóa hay dời con trỏ khỏi ô đang gõ dở**, dù là lệnh nào. Dòng hỏi của chính lệnh đó tự đóng; cả sổ vẽ
   lại khi người dùng rời ô.

Cách làm do Claude đặt, trong phạm vi câu đã chốt:

- **Ô bị từ chối vì lý do khác mà không ai đổi sổ thì lệnh đang chờ vẫn gửi.** Mọi số khác trên màn vẫn đúng như lúc bấm, chỉ ô bị từ chối quay về số
  cũ, và câu "Chưa lưu …" của nó ở lại. Dừng cả ở đây thì một ghi chú sai chính tả cũng chặn phiếu thu. "Không ai đổi" xét bằng phiên bản sổ đọc
  lại, không bằng mã lỗi. Riêng chuyển tháng của phiếu giữ luật chặt hơn của [`PHIEU-ROI-O-01`](phieu-roi-o-01.md): lý do nào cũng dừng.
- **Chỉ `DB_BUSY` được tự gửi lại.** Máy chủ trả câu đó trước khi chạy psql nên chắc chắn chưa ghi. `DB_UNAVAILABLE`, lỗi 500, mất mạng thì có thể đã
  chạm DB, nên không tự gửi lại. Lệnh đã mất mạng một lần mà Thử lại gặp máy chủ bận thì vẫn là "chưa rõ", giữ khóa cũ, để không ghi hai lần.
- Lệnh giá mang theo phụ phí của chuyến ([`GIA-DON-VI-01`](gia-don-vi-01.md) (5)). Gõ giá lúc khoản phụ phí của chính chuyến đó còn đang ghi thì số
  phụ phí gửi kèm lấy từ sổ lúc gửi, không phải lúc gõ. Sổ không đọc lại được thì gửi với phiên bản cũ để máy chủ từ chối, không ghi đè.
- **Mỗi ô chờ tự nói nó còn gửi được không**, chỉ từ hai điều nó nhớ lúc gõ: bản sổ lúc đó và lệnh nó đứng sau. Sau mỗi lần sổ có thể đã đọc lại, ô
  chỉ gửi khi: sổ đang giữ đúng là phiên bản lúc gõ; hoặc dòng của ô còn y như lúc gõ; hoặc sổ chỉ đổi vì chính lệnh nó đứng sau (lệnh đó đã lưu và
  sổ đang giữ đúng là bản lệnh đó để lại). Ô khác báo "Chưa lưu …". Không so với bản màn đang giữ: khung khác đọc lại sổ giữa chừng thì bản đó đã có
  số của người khác. Bỏ một ô thì bỏ luôn các ô gõ sau của cùng dòng, vì ô đầu đứng che số mới trên màn.
  Đã biết một ô đã lưu từ trước thì không vẽ số cũ của ô đó đè lên số người khác ghi sau, kể cả khi sổ không đọc lại được.
- **Một cửa cho mọi lệnh không phải ô đang gõ** (`notReady`, `whenReady` trong `so-khach-v7-api.js`): không lệnh nào bắt đầu lúc lệnh khác đang gửi, đang
  đọc lại sổ, chưa rõ kết quả, hay còn ô đã gõ mà chưa gửi. Lúc đó màn có số chưa lưu, lệnh mang số của màn đi (giá kèm phụ phí) là ghi luôn số ấy.
  Lệnh vốn chờ thì chờ rồi xét lại; còn vướng thì từ chối, báo "Thao tác trước còn đang lưu. Chờ xong rồi bấm lại."
  Câu từ chối đó và hai câu ở luật 4 chỉ nằm ở một chỗ báo, kết quả của lệnh trước tới sau là đè mất. Nên lệnh bị trả lại mà mang ngày vừa chọn (chuyển
  ngày, Hoàn tác chuyển tháng) hay số vừa dán thì ngày, số đó vào câu "Chưa lưu …" (luật 1, 5), kèm lý do và việc phải làm; máy không tự gửi lại
  ([`NHAP-LIEU-01`](nhap-lieu-01.md) chặng 1, thẻ v445, v446, v447; có mã 30/12/2026, chưa merge). Ô đó đã được gõ lại trong lúc lệnh chờ thì giữ số gõ sau.
  Nút gửi lệnh thẳng (Tách phụ phí
  PS, Giữ chuyến, Duyệt và chọn số ở Sheet, bảng giá) hỏi cùng cửa đó. Hộp Xóa chuyến mở lúc còn lệnh chưa rõ kết quả thì nhắc Thử lại, không tính trước.
  Đơn giá lạ đang chờ ở ô ([`GIA-DON-VI-01`](gia-don-vi-01.md) sửa đổi 26/12/2026) là ngoại lệ: chưa phải lệnh, không ô nào hay lệnh nào phải chờ nó.
- Luật 3 chỉ cho số đang gõ. Nút xóa dòng, xóa khoản phí, bỏ VAT một chuyến ([`VAT-MOT-CHUYEN-01`](vat-mot-chuyen-01.md), câu người dùng đã duyệt) thì
  khi lệnh kia chưa rõ kết quả vẫn báo Thử lại trước: từ chối không mất số nào, còn nhận thì dòng biến mất như đã xóa xong.
- Ô còn chờ sau Thử lại không được trông như đã lưu: đầu sổ thêm "Chờ sau lệnh này, chưa lưu: …", nêu tên từng ô.
- Đóng trang hay bấm link lúc còn ô chờ thì hỏi như khi đang lưu.
- Luật 6 đặt ở một chỗ, `renderSnapshot` trong `so-khach-v7-ui.js`: đang gõ dở thì mọi lượt vẽ sổ đều hoãn, nơi gọi không phải tự nhớ. Số gõ dở ở chỗ sổ
  không nhận (dòng tổng, chuyến chờ kiểm) cũng tính: ô thành nhận số giữa chừng là con số bị cắt đôi (từ 26/12/2026).
- Trong lúc hoãn vẽ mà sổ đọc về có dòng người khác vừa đổi, thì ô gõ trên dòng đó không gửi: màn hiện số mới, câu "Chưa lưu …" giữ số đã gõ.
- Lệnh đã mất trả lời một lần thì chỉ câu do sổ quyết định mới kết thúc được nó: đã lưu, hoặc từ chối nghiệp vụ (409, 422). Sổ không truy cập được,
  lỗi 500, hết giờ thì vẫn "chưa rõ", giữ khóa cũ, bấm Thử lại tiếp được. Áp cho phụ phí, phiếu thu, giá, giá dán, cấn trừ (người dùng xem nguyên
  nhân và chốt sửa 25/12/2026, [`SUA-LOI-01`](sua-loi-01.md)).
- Câu hỏi "Chuyển sang tháng…" còn mở thì sổ vẫn vẽ số mới, câu hỏi và chữ đã gõ dời theo; không để người dùng đọc số nợ cũ mà không
  biết. Dòng đang hỏi bị người khác xóa hay chuyển đi thì câu hỏi đóng, câu "Chưa lưu ngày …" giữ chữ đã gõ và nói dòng này không còn trong bảng,
  không bảo nhập lại vào ô đã mất. Đơn giá lạ đang chờ ở ô cũng qua được lượt vẽ, câu hỏi của nó mở lại với số mới của sổ; dòng không còn sửa được
  thì câu "Chưa lưu đơn giá …" giữ số đã gõ (từ 26/12/2026).
  Bấm Chuyển rồi thì ô ngày đang chờ máy chủ cũng dời theo như vậy, tới khi có kết quả: mất ô thì màn hiện ngày cũ như chưa bấm gì, còn lệnh vẫn đi. Thôi giữa chừng thì ô ngày của phiếu
  hiện ngày đang có trong sổ, không phải ngày lúc mở ô: người khác có thể vừa đổi, sửa tiếp trên ngày cũ là ghi đè ngày của họ.
- Chuyển chuyến sang tháng khác và Hoàn tác cũng theo luật "người khác vừa đổi thì từ chối, hiện cả hai số". Phiếu thu thì hộp Sửa phiếu tự hỏi
  "Vẫn lưu đè" ([`SUA-PHIEU-01`](sua-phieu-01.md)), hàng đợi không chặn thêm.
- Nút Hoàn tác chuyển tháng mang tên dòng và tháng cũ của nó, không mang số thứ tự. Sổ hoãn vẽ lúc đang gõ dở thì nút cũ còn trên màn trong khi danh
  sách dòng vừa chuyển đã đổi: theo số thứ tự thì Hoàn tác chuyến này lại đưa chuyến khác về (thẻ v394, sửa 26/12/2026). Dòng đã đổi ngày thêm lần
  nữa thì nút không làm gì và nói ra.
- Nút và khung khác Sheet cũng vậy: mang tên dòng trong sổ và dòng Sheet, không mang số thứ tự (thẻ v398, sửa 26/12/2026). Trước đó một người làm một
  mình cũng gặp: xử lý xong chuyến trên rồi gõ giá ô khác, bấm Lấy Sheet ở khung chuyến dưới thì ngày của chuyến kế nó bị đổi. Khung nhớ chữ
  đang hiện; lúc bấm chọn mà Sheet đã ghi khác đi, hoặc dòng đã hết khác, thì không gửi gì, câu báo nói tên chuyến. Còn hở: đồng nghiệp vừa đổi chữ
  bên Web lúc khung đang mở thì lựa chọn có khi vẫn đi (đúng chuyến), vì lượt đọc ngay sau khi lưu không kèm danh sách khác Sheet mới.
- Chuyến vừa đổi ngày sang tháng khác mà người dùng đang gõ ô khác thì màn không nhảy sang tháng kia; dòng mờ ở tháng cũ có nút Xem.

## Lý do

Đều là chỗ làm mất số hoặc ghi nhầm mà người gõ không biết: câu "Chưa lưu" bị ô sau xóa mất; máy chủ bận một nhịp là bỏ cả dãy giá; ô bị chặn vẫn mở
nên hai số gõ liền nhau dính thành một số; lệnh đồng ý trên số cũ tự ghi trên số mới; khoản phí ghi xong là ô
giá đang gõ dở đóng lại, phần gõ nốt rơi ra ngoài; câu "Chưa lưu" nói tên chuyến đã lưu mà không nói tên chuyến còn thiếu.

## Ngày / nguồn

25/12/2026. Tái hiện trên máy chủ giả với dữ liệu bịa. Người dùng xem nguyên nhân gốc và đồng ý sửa (phiên điều phối chuyển lời, không phải nguyên văn);
chọn "người khác vừa đổi thì từ chối và hiện cả hai số, không ghi đè lặng lẽ". Luật 5 và 6 thêm cùng ngày, sau khi một phiên riêng review bản đầu và tìm ra hai lỗi đó.
Hai gạch đầu dòng "Mỗi ô chờ tự nói" và "Một cửa" thay hai biến dùng chung, sau lượt review thứ tư: cùng một câu hỏi mà mỗi nơi trả lời một kiểu thì cứ
vá một thứ tự là hở thứ tự khác.

## Hiệu lực và giới hạn

Hướng sửa ĐÃ CHỐT 25/12/2026, các gạch đầu dòng ở trên là ĐỀ XUẤT của Claude. Chỉ merge sau khi phiên riêng review ([`SUA-LOI-01`](sua-loi-01.md)) và
người dùng xem ở máy rồi đồng ý ([`GIAO-DIEN-CHO-DUYET-01`](giao-dien-cho-duyet-01.md)). Không đổi máy chủ, SQL, quy tắc tiền hay phân bổ. Còn lại:

- Lệnh đang chờ mà các ô trước đều lưu được, nhưng người khác đổi sổ ngay sau ô cuối, thì vẫn gửi trên sổ vừa đọc lại.
- `DB_UNAVAILABLE` ngay lượt gửi đầu vẫn được coi là "chưa lưu". Máy chủ không bảo đảm điều đó: `web/v7_psql.py` trả câu này cả khi đứt kết nối lúc
  COMMIT hay không đọc được kết quả sau COMMIT.
- ĐÃ SỬA 26/12/2026 (PR 1193): ô trước lưu xong hay bị từ chối, sổ đọc về kèm số người khác vừa đổi ở đúng dòng đang gõ dở mà màn chưa vẽ. Trước đó ô
  đó vẫn gửi và ghi đè; nay bị từ chối, có câu "Chưa lưu …". Chỉ tính khi sổ mới hơn phiên bản các ô của chính mình đã đưa tới.
- Còn từ chối thừa: vừa lưu giá một chuyến, người khác đổi một chuyến KHÁC trước khi sổ kịp đọc lại, rồi gõ tiếp ở chuyến vừa lưu thì bị từ chối. Bản
  web tự sửa của dòng vừa lưu thiếu các số máy chủ tính, nên luôn khác bản đọc về. Phải gõ lại một ô, không ghi đè số của ai. So đúng một ô thay vì cả
  dòng thì hết (thẻ v346).

- [ ] Kiểm lại 2027-01-08: đếm trong log API (chỉ đọc) số câu "Chưa lưu …" và "Sổ đang bận …" từ ngày lên web, hỏi người nhập còn lần nào mất số không.
