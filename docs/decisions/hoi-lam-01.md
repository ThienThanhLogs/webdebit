# HOI-LAM-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Bot Hỏi đáp trên web **làm được việc**, không chỉ đọc sổ và vẽ màn ([`HOI-MAN-01`](hoi-man-01.md)). Cách chung: **bot chuẩn bị, người bấm xác nhận**. Bot không tự ghi tiền. Mọi lần ghi đi qua đường ghi sẵn có của web, bằng login của người hỏi, với mọi kiểm cũ. Spec: [`hoi-web.md`](../../specs/hoi-web.md) mục Bot làm việc.

Người dùng chọn cả bốn việc ngày 8/12/2026, trả lời câu hỏi "để bot làm được việc như Claude Code, bạn muốn làm tiếp những việc nào". Mỗi việc làm một PR riêng; thứ tự làm tùy việc nào sẵn trước.

1. **Điền sẵn phiếu thu** (làm 8/12/2026; cách làm Claude đặt):
   - Người hỏi gõ "ghi phiếu thu 5 triệu cho khách A" hoặc gửi ảnh chuyển khoản rồi nhờ ghi. Bot tìm sổ rồi soạn **phiếu thu nháp** bằng công cụ `phieu_thu_nhap`. Công cụ này chỉ có trên trang Hỏi đáp (cả khung nổi), không có trên Zalo.
   - Model không gõ số và không tự chọn sổ:
     - Sổ là một mục có mã sổ trong kết quả tra của chính câu đó. Kết quả tìm khách còn phải chọn (nhiều sổ khớp, tên chưa chắc) thì bot không soạn, hỏi lại.
     - Số tiền lấy từ trường tiền đọc từ ảnh, hoặc phải đúng số người hỏi đã gõ trong câu ("5 triệu", "5.000.000", "5tr", "5000000").
     - Ngày chỉ lấy từ trường ngày trong kết quả (ví dụ ngày trên ảnh) và không sau hôm nay. Không có ngày thì ô ngày để trống, người hỏi gõ ngày hay bấm Hôm nay ở Sổ khách.
     - Tham chiếu chỉ lấy từ ảnh: nội dung chuyển khoản và mã giao dịch, thêm "(ảnh Hỏi đáp)".
   - Một câu tối đa 4 phiếu, mỗi sổ một phiếu, cho trường hợp một lần chuyển trả cho nhiều sổ.
   - Câu trả lời phải nói rõ phiếu mới là nháp, chưa ghi. Trang Hỏi đáp hiện thẻ "Phiếu thu nháp · Chưa ghi" (khách, số tiền, ngày, tham chiếu) với nút "Mở sổ để ghi". Khung nổi hiện nút "Ghi phiếu: <khách>".
   - Bấm nút thì Sổ khách mở đúng sổ, khung Ghi phiếu thu đã điền sẵn, dòng ghi chú nói phiếu do bot soạn. Đây là đường điền sẵn của [`PHIEU-WEB-01`](phieu-web-01.md) mục 4: nháp dùng một lần, sống 15 phút. Người hỏi kiểm lại rồi tự bấm Xem lại, Ghi.
   - Phiếu ghi như phiếu gõ tay: cùng quyền, cùng kiểm, cùng Lịch sử. Bot không có đường ghi nào.
   - Câu có phiếu nháp không ghim được, vì phiếu dựng từ câu hỏi chứ không phải từ lần tra.
2. **Ghi hứa trả, ghi chú khách** (CHƯA LÀM): bot soạn hứa trả hay ghi chú cho tab Trao đổi; bấm "Ghi" trong khung chat thì ghi bằng login của người hỏi. Không đụng tiền.
3. **Xuất Excel từ màn, báo cáo** (CHƯA LÀM): tải tệp .xlsx của màn và báo cáo bot dựng (nay chỉ có CSV).
4. **Mở đúng chỗ trên web** (làm 8/12/2026; cách làm Claude đặt):
   - Câu trả lời nói tới một sổ, một tháng hay vài chuyến cụ thể thì bot đặt 1–3 nút mở đúng chỗ bằng công cụ `mo_dung_cho`. Công cụ chỉ có trên trang Hỏi đáp (cả khung nổi), không có trên Zalo.
   - Model không gõ link. Nó trỏ tới chỗ trong kết quả tra của chính câu đó (một mục, một danh sách, hay cả kết quả); bộ não dựng link Sổ khách từ mã sổ, tháng, mã chuyến của chỗ đó. Mọi mục của một nút phải cùng một sổ. Chỗ không có sổ mà kết quả có trang riêng (Bảng thu, Báo cáo tháng…) thì nút mở trang đó.
   - Sổ khách nhận thêm `?chuyen=<mã>,<mã>…` (tối đa 20 mã chuyến web): mở đúng tháng, tô các chuyến đó, dải lọc ghi "N chuyến Hỏi đáp chỉ tới" có nút bỏ lọc. Dòng không có mã chuyến (dòng sổ gốc, chuyến chờ từ Sheet) thì tô theo số cont như ô tìm cont.
   - Nút nằm cạnh Mở trang dưới câu trả lời, nhãn như "Sổ KHACH A · tháng 11/2026 · 2 chuyến". Nút trùng link Mở trang thì không lặp. Chỉ câu đã trả lời có nút.
   - Nút chỉ là link: không quyền gì thêm, Sổ khách đọc bằng login của người bấm.

<!-- du-lieu-gia: 5.000.000 -->

## Không đổi

- Luật tiền, quyền ghi, DB, schema `tien`, hạn mức chi phí của bot ([`ZALO-BOT-01`](zalo-bot-01.md) Q4).
- Bộ kiểm số: số trong câu trả lời vẫn chỉ đi qua chỗ trống của kết quả công cụ. Phiếu nháp là một kết quả `tN` để câu trả lời trích `{tN.so_tien_vnd}`.

## Trạng thái

- Mục 1: ĐÃ CHỐT hướng (người dùng chọn 8/12/2026); cách làm là ĐỀ XUẤT của Claude.
- Mục 4: ĐÃ CHỐT hướng (người dùng chọn 8/12/2026); cách làm là ĐỀ XUẤT của Claude.
- Mục 2–3: ĐÃ CHỐT hướng, chưa làm.
