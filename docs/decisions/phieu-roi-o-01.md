# PHIEU-ROI-O-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Sổ khách, ba luật cho ô sửa tại chỗ:

1. **Ô của phiếu thu rời ô là lưu**, như ô Đơn giá: ngày, hình thức, ghi chú của phiếu và ngày của khoản cấn trừ. Rời ô là nhấn Tab,
   bấm ô khác hay bấm chỗ khác. Esc trả chữ cũ; không sửa gì thì đóng ô, không gửi lệnh.
2. **Sang cửa sổ hay tab khác không phải rời ô**, ở mọi ô sửa tại chỗ. Chữ gõ dở ở lại trong ô, không lưu, không hỏi; quay lại gõ nốt.
   Đóng tab hay tải lại trang lúc còn chữ gõ dở thì trình duyệt hỏi trước.
3. **Ngày của phiếu sang tháng khác thì hỏi trước**, như ngày chuyến: "Ngày 11/08/2026 thuộc tháng 8/2026. Chuyển phiếu … đ sang tháng
   8/2026?", có số tiền của phiếu. Nút: Giữ ngày cũ, Chuyển sang tháng 8/2026. Khoản cấn trừ thì câu hỏi nói thêm "ở cả hai sổ".

Cách làm do Claude đặt, trong phạm vi câu đã chốt:

- Câu hỏi đổi tháng trả lời như câu hỏi về giá ([`GIA-DON-VI-01`](gia-don-vi-01.md)), chung một đoạn code: lưu bằng Enter thì tiêu điểm ở Giữ ngày cũ, Tab hay
  Enter theo đà không chuyển phiếu; muốn chuyển bằng phím thì phím → rồi Enter. Dải hỏi hiện ngay dưới con trỏ nên bấm lại đúng chỗ vừa bấm
  cũng không tính (đo 25/12/2026: trước khi chặn, 30 trên 252 chỗ bấm chậm hai lần là chuyển luôn; sau khi chặn, 0). Bấm lại vào ô ngày thì
  câu hỏi đóng, gõ tiếp.
- **Ngày chuyến, cả dòng sổ gốc và "Lấy theo Sheet", trả lời câu hỏi đổi tháng y như vậy** (người dùng chốt 25/12/2026, thẻ v349: "Make the
  fix"). Trước đó tiêu điểm ở nút Chuyển. Đổi ngày cùng tháng thì Enter lưu rồi xuống hàng dưới, Enter nữa mở ô kế; cũng nhịp Enter hai lần
  đó mà gõ nhầm tháng là chuyến sang tháng khác, tiền theo cùng (đo trên dữ liệu giả: bấm hai lần cùng một chỗ ở hàng dưới thì 16 trên 98 chỗ
  cũng chuyển luôn). Ngày trong ô đổi trong lúc đang hỏi thì hỏi lại theo ngày mới, không ghi ngày chưa hỏi.
- Riêng câu hỏi của ngày chuyến: **nửa giây đầu bấm nút Chuyển chưa tính** (người dùng chốt 25/12/2026: "Add the guard"). Cửa sổ 1280 và
  1366px, nút hiện ra đè 89% ô đơn giá của hàng dưới, nên Enter xong bấm ngay vào ô giá đó là chuyển chuyến. Phím → rồi Enter không phải chờ.
  Câu hỏi của phiếu thu và của giá chưa có luật này, chưa đo.
- **Rời ô ngày bằng Tab hay chuột mà ngày sang tháng khác: câu hỏi hiện ra, con trỏ ở yên chỗ vừa tới** (26/12/2026, thẻ v411, cả ngày chuyến lẫn
  ngày phiếu). Trước đó câu hỏi kéo con trỏ về Giữ ngày cũ: gõ ngày rồi bấm sang ô giá và gõ tiếp thì cả giá lẫn ngày đều mất, không câu báo. Chỉ
  Enter mới đưa con trỏ tới Giữ ngày cũ, vì Enter lần nữa là nhịp mở ô hàng dưới. Ngày chưa lưu vẫn nằm trong ô, câu hỏi đứng đó tới khi trả lời.
- Ngày sai hay sau hôm nay báo ngay tại ô, không gửi lệnh; máy chủ vẫn kiểm như trước.
- Cùng tháng thì ô hiện ngay, lệnh ghi nền ([`NHAP-NHANH-01`](../../specs/nhap-nhanh-01.md)). Sang tháng khác và ngày cấn trừ (ghi cả hai
  sổ) thì chờ máy chủ.
- Đang chuyển tháng mà mất mạng thì ô khóa, giữ ngày vừa gõ. Thử lại xong thì ô đóng, hoặc mở ra kèm lý do nếu bị từ chối.
- **Bấm Chuyển rồi Esc: một luật cho ngày chuyến, ngày dòng sổ gốc, "Lấy theo Sheet", ngày phiếu và ngày cấn trừ** (26/12/2026, thẻ v395).
  Lệnh chưa gửi, vì còn chờ ô trước lưu xong: Esc là thôi, không gửi gì. Lệnh đã gửi, kể cả đang mất mạng: không rút lại được, ô ở lại, ghi
  "Đã gửi, chờ kết quả." rồi hiện đúng kết quả. Trước đó ô ngày chuyến hiện lại ngày cũ mà chuyến vẫn sang tháng kia, không câu báo nào.
- Máy chủ từ chối lệnh chuyển lúc người dùng đã sang gõ ô khác: lý do hiện ở ô ngày, con trỏ ở yên ô đang gõ (26/12/2026, thẻ v399). Trước đó ô ngày
  chuyến giành con trỏ, ô giá lưu số mới gõ nửa chừng. Dòng không còn trong bảng, hay người khác vừa đổi đúng ngày đó, thì câu báo
  nêu ngày và dòng chưa lưu.
- Ô ngày của chuyến hay dòng sổ gốc còn mở mà không có con trỏ (bị từ chối, gõ sai): sổ vẫn vẽ số mới, ô đi theo cùng chữ và lý do. Ô khác gõ sai thì
  đóng, ghi `Chưa lưu "…"` tại ô như ô giá. Trước đó cả sổ đứng số cũ tới khi đóng ô.
- Đồng ý chuyển tháng mà ô sửa trước đó bị từ chối, hay người khác vừa đổi đúng ngày này, thì không gửi lệnh chuyển và nói rõ là chưa lưu.
- Máy chủ từ chối khi ô đã đóng thì câu báo nói lại đúng chữ vừa gõ. Sổ phải vẽ lại lúc đang gõ dở thì phiếu ghi `Chưa lưu "…"`.
- Lượt tự cập nhật của sổ không vẽ đè ô đang mở khi cửa sổ web nằm cạnh cửa sổ khác. Rời ô bằng cách bấm ⋯ thì sổ chờ menu đóng mới vẽ lại.
- Câu hỏi khi đóng tab tính cả dòng Điều chỉnh cả tháng đang gõ dở.

## Lý do

- "Enter, Tab hay rời ô là lưu" đã chốt cho mọi ô sửa tại chỗ ở [`SO-GON-08`](so-gon-08.md) (4). Ô của phiếu tự viết phần lưu riêng và chỉ
  nghe Enter với Esc, nên bấm sang chỗ khác là mất chữ, không có câu nào.
- Trình duyệt báo "mất tiêu điểm" giống hệt nhau cho bấm sang ô khác và cho đổi cửa sổ. Ô giá và ô chữ không phân biệt nên gửi luôn số
  mới gõ nửa chừng.
- Phiếu nằm ở tháng của ngày thu ([`DA-THU-01`](da-thu-01.md)). Gõ nhầm một chữ số của tháng là tiền sang tháng khác mà web không hỏi gì.

Ba ô của phiếu và ngày cấn trừ nay dùng chung một phần sửa (`so-khach-v7-sua-phieu-ui.js`), thay hai đoạn viết riêng.

## Ngày / nguồn

25/12/2026, chat. Claude tái hiện trên dữ liệu giả, trình nguyên nhân gốc kèm hình Bây giờ / Nên là; người dùng trả lời "Fix all three".

## Hiệu lực và giới hạn

Hướng sửa ĐÃ CHỐT 25/12/2026. Chỉ merge sau khi có kết quả của phiên riêng review ([`SUA-LOI-01`](sua-loi-01.md)) và người dùng xem ở máy rồi
đồng ý ([`GIAO-DIEN-CHO-DUYET-01`](giao-dien-cho-duyet-01.md)).

Không đổi quy tắc tiền, phân bổ, quyền, khóa tháng, lệnh gửi lên máy chủ hay dữ liệu đang có. Còn lại, chưa làm ở đây:

- Chữ gõ dở không được giữ qua lần đóng tab: chọn rời trang là mất.
- Lệnh phải chờ máy chủ gửi ngay sau một ô vừa bị từ chối (sửa giá rồi chuyển ngày chuyến, hủy phiếu…): đã làm chung cho mọi lệnh ở
  [`HANG-DOI-GIU-SO-01`](hang-doi-giu-so-01.md) (4); lệnh chuyển tháng của phiếu dùng cùng cách, vẫn dừng với mọi lý do từ chối.
- Dòng Điều chỉnh cả tháng gõ dở vẫn mất khi ô khác vừa lưu và sổ vẽ lại, như trước. Giữ sổ lại không vẽ thì số bị từ chối đứng trên màn như đã
  lưu, nên không làm cách đó.
- Khung Ghi phiếu thu giữ cách cũ: đóng khung thì còn nháp, tải lại trang thì mất.

- [ ] Kiểm lại 2027-01-08: đếm trong Lịch sử (chỉ đọc) số lần sửa phiếu và số lần phiếu, chuyến đổi sang tháng khác từ ngày lên web, hỏi người nhập có phiếu hay chuyến nào nằm sai tháng không.
