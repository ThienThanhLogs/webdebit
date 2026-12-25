# HANG-DOI-GIU-SO-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Sổ khách, bốn luật cho hàng đợi ghi nền ([`NHAP-NHANH-01`](../../specs/nhap-nhanh-01.md)):

1. **Câu "Chưa lưu …" ở lại** tới khi người dùng bấm ×, hoặc gõ lại đúng ô đó và lưu được. Ô khác lưu được, lệnh khác ghi xong thì câu vẫn còn;
   tin có nút Hoàn tác thay nó thì tin đó tắt là nó hiện lại. Câu "Ghi được 1/3 giá rồi dừng …" của lượt dán cũng vậy.
2. **Máy chủ bận thì không bỏ số nào.** Web tự gửi lại đúng lệnh đó, cùng khóa, tối đa hai lần (chờ 1 giây rồi 3 giây). Vẫn bận thì đầu sổ hiện
   Thử lại, mọi số vừa gõ còn nguyên trên màn và chờ sau nút đó.
3. **Gõ được trong lúc một lệnh khác đang ghi** (giá vừa dán, điều chỉnh cả tháng, phiếu thu, cấn trừ…). Số hiện ngay, gửi sau khi lệnh kia có kết
   quả. Lệnh kia chưa rõ kết quả thì các số này chờ sau Thử lại, đúng thứ tự.
4. **Không gửi lệnh trên sổ người dùng chưa xem.** Bấm một lệnh lúc ô trước còn đang lưu, ô đó bị từ chối và người khác đã đổi sổ, thì lệnh không gửi.
   Màn ghi "Lệnh vừa bấm chưa ghi vì sổ vừa đổi. Xem lại số mới rồi bấm lại."; giá vừa dán thì "… Dán lại để xem theo số mới."

Cách làm do Claude đặt, trong phạm vi câu đã chốt:

- **Ô bị từ chối vì lý do khác mà không ai đổi sổ thì lệnh đang chờ vẫn gửi.** Mọi số khác trên màn vẫn đúng như lúc bấm, chỉ ô bị từ chối quay về số
  cũ, và câu "Chưa lưu …" của nó ở lại. Dừng cả ở đây thì một ghi chú sai chính tả cũng chặn phiếu thu. "Không ai đổi" xét bằng phiên bản sổ đọc
  lại, không bằng mã lỗi. Riêng chuyển tháng của phiếu giữ luật chặt hơn của [`PHIEU-ROI-O-01`](phieu-roi-o-01.md): lý do nào cũng dừng.
- **Chỉ `DB_BUSY` được tự gửi lại.** Máy chủ trả câu đó trước khi chạy psql nên chắc chắn chưa ghi. `DB_UNAVAILABLE`, lỗi 500, mất mạng thì có thể đã
  chạm DB, nên không tự gửi lại. Lệnh đã mất mạng một lần mà Thử lại gặp máy chủ bận thì vẫn là "chưa rõ", giữ khóa cũ, để không ghi hai lần.
- Lệnh giá mang theo phụ phí của chuyến ([`GIA-DON-VI-01`](gia-don-vi-01.md) (5)). Gõ giá lúc khoản phụ phí của chính chuyến đó còn đang ghi thì số
  phụ phí gửi kèm lấy từ sổ lúc gửi, không phải lúc gõ. Sổ không đọc lại được thì gửi với phiên bản cũ để máy chủ từ chối, không ghi đè.
- Lệnh kia bị từ chối vì người khác đổi sổ: các ô gõ trong lúc đó chỉ gửi khi dòng của ô còn y như lúc gõ; ô khác báo "Chưa lưu …".
- Đóng trang hay bấm link lúc còn ô chờ thì hỏi như khi đang lưu.
- Ghi xong giá vừa dán mà người dùng đã sang gõ ô khác thì con trỏ ở yên, sổ vẽ lại khi rảnh.

## Lý do

Cả bốn đều làm mất số hoặc ghi nhầm mà người gõ không biết: câu "Chưa lưu" bị ô sau xóa mất; máy chủ bận một nhịp là bỏ cả dãy giá; ô bị chặn vẫn mở
nên 300.000 rồi 400.000 dính thành 300.000.400.000; lệnh đồng ý trên số cũ tự ghi trên số mới.

## Ngày / nguồn

25/12/2026. Tái hiện trên máy chủ giả với dữ liệu bịa. Người dùng xem nguyên nhân gốc và đồng ý sửa (phiên điều phối chuyển lời, không phải nguyên văn);
chọn "người khác vừa đổi thì từ chối và hiện cả hai số, không ghi đè lặng lẽ".

## Hiệu lực và giới hạn

Hướng sửa ĐÃ CHỐT 25/12/2026, các gạch đầu dòng ở trên là ĐỀ XUẤT của Claude. Chỉ merge sau khi phiên riêng review ([`SUA-LOI-01`](sua-loi-01.md)) và
người dùng xem ở máy rồi đồng ý ([`GIAO-DIEN-CHO-DUYET-01`](giao-dien-cho-duyet-01.md)). Không đổi máy chủ, SQL, quy tắc tiền hay phân bổ. Còn lại:

- Lệnh đang chờ mà các ô trước đều lưu được, nhưng người khác đổi sổ ngay sau ô cuối, thì vẫn gửi trên sổ vừa đọc lại.
- `DB_UNAVAILABLE` lúc ghi nền vẫn được coi là "chưa lưu", dù hiếm khi máy chủ có thể đã ghi.
- Điều chỉnh cả tháng hay phiếu thu ghi xong đúng lúc đang gõ dở một ô: sổ vẽ lại ngay, ô đó đóng và ghi `Chưa lưu "…"` như trước.

- [ ] Kiểm lại 2027-01-08: đếm trong log API (chỉ đọc) số câu "Chưa lưu …" và "Sổ đang bận …" từ ngày lên web, hỏi người nhập còn lần nào mất số không.
