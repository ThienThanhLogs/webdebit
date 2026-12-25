# SUA-PHIEU-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Sổ khách, ⋯ của phiếu thu đã lưu có **"Chỉnh sửa"**: mở một hộp giữa màn, cùng khung với hộp Ghi phiếu thu, điền sẵn và sửa được **mọi ô của
phiếu, kể cả số tiền**: số tiền, hình thức, ngày thu, ghi chú, ảnh chứng từ. Phiếu giữ nguyên mã, không phải hủy rồi ghi lại.

Người dùng chọn phương án B (hộp giữa màn) trong hai bản phác, kèm các giới hạn đã nói trước khi chọn:

1. **Lịch sử** ghi ai sửa số tiền, số cũ và số mới.
2. **Đổi số tiền thì phân bổ lại** các phiếu chưa hủy của sổ theo nợ cũ trước, như khi đổi ngày phiếu.
3. **Khoản cấn trừ hai sổ không sửa được số tiền**: số thuộc cả hai sổ. ⋯ của nó giữ Đổi ngày, Thêm ghi chú, Thêm ảnh chứng từ, Hủy cấn trừ….
4. Mọi ô đi trong **một lệnh**: được hết hoặc không được gì, một dòng Lịch sử.

Thay vế "không sửa số tiền" của phiếu đã lưu ở [`V7-SO`](v7-so.md) (19/10/2026).

Cách làm do Claude đặt, trong phạm vi câu đã chốt:

- ⋯ của phiếu thường chỉ còn Chỉnh sửa và Hủy phiếu…. Bấm thẳng vào ô ngày, hình thức, ghi chú ở dòng phiếu vẫn sửa tại chỗ như trước
  ([`PHIEU-ROI-O-01`](phieu-roi-o-01.md)); bấm vào số tiền thì không mở gì.
- Đổi số tiền, ngày thu thì ngay dưới ô ghi "Trước: …"; ngày sang tháng khác ghi thêm "phiếu sang T…"; còn nợ trước → sau đứng ngay trên nút Lưu. Vì
  đã thấy hết trên một màn nên không có bước xem lại, và ngày sang tháng khác không hỏi thêm như ở ô sửa tại chỗ.
- Số nghi gõ thiếu đơn vị và phiếu nghi trùng thì phải tích mới lưu, như lúc ghi phiếu mới; chỉ hỏi điều do lần sửa này sinh ra.
- Enter ở ô là lưu. Esc, Thôi, ✕ bỏ chữ vừa gõ. Ảnh thì lưu ngay khi đính, không chờ nút Lưu, và mở cạnh ô gõ để nhìn ảnh mà sửa số.
- Lưu xong màn ở lại tháng đang xem, câu báo nói số cũ → số mới và tháng mới của phiếu.
- Người khác vừa sửa chính phiếu này thì chưa lưu: ô mình chưa đụng tới hiện nội dung mới của họ, bấm Lưu lần nữa mới ghi. Họ sửa đúng ô mình
  đang sửa thì hộp nói họ đã ghi gì và phải tích "Vẫn lưu đè" mới lưu; họ sửa thêm lần nữa thì hỏi lại.
- Ảnh gặp lúc sổ vừa đổi ở nơi khác thì tự gửi lại một lần (ảnh không đổi số tiền nào). Ảnh hay thao tác trước đó mất mạng thì hộp có nút Thử lại
  của mình, vì nút ở đầu sổ nằm sau hộp.
- Thử lại chạy xong không dời con trỏ khi người dùng đang ở một ô hay nút khác: dời giữa lúc gõ thì Enter lưu số còn thiếu chữ số. Giá ở sổ, ảnh và
  phiếu gửi sát nhau thì chờ nhau. Dán nhiều ảnh một lúc thì câu cuối cùng đếm đủ ảnh chưa lưu;
  ảnh đã có sẵn trong phiếu không tính là chưa lưu.
- Đóng tab hay tải lại trang lúc hộp này hoặc hộp Ghi phiếu thu đang mở và còn chữ chưa lưu thì trình duyệt hỏi trước, như ô sửa tại chỗ. Hộp đã
  đóng thì không hỏi, kể cả khi hộp Ghi phiếu thu còn giữ nháp: chọn rời trang là mất nháp. Trừ khi hộp Ghi phiếu thu đóng lúc phiếu đang gửi hay
  chưa rõ kết quả: phiếu chưa vào sổ, hay ảnh chưa đính, thì vẫn hỏi.
- "Đã thu hôm nay" (bot Hỏi đáp đọc) theo số hiện tại của phiếu.
- Máy chủ: lệnh `edit_receipt_meta` nhận thêm số tiền (không gửi là giữ nguyên). Bảng phiếu thu tự chặn mọi đường đổi số tiền khác: thiếu
  dòng Lịch sử ghi đúng số cũ và số mới thì không đổi được.

## Lý do

- Người dùng gửi ảnh menu ⋯ chỉ có "Đổi hình thức" và "Hủy phiếu…": "phải để là chỉnh sửa, xong cho sửa tất cả field của phiếu thu".
- Đếm Lịch sử trên web thật 25/11 tới 25/12/2026 (chỉ đọc): 63 phiếu ghi, 6 phiếu bị hủy, 4 trong 6 được ghi lại trong hai phút, 3 trong
  đó khác số tiền. Người nhập đang sửa số tiền bằng cách hủy rồi ghi lại, phải gõ lại mọi ô và đính lại ảnh.
- Số tiền là ô hay sai nhất mà lại là ô duy nhất không sửa được; hủy rồi ghi lại để hai phiếu trong sổ cho một lần trả.

## Ngày / nguồn

25/12/2026, chat. Người dùng xem Bây giờ, A (sửa ngay trên dòng), B (hộp giữa màn) rồi trả lời "B".

## Hiệu lực và giới hạn

ĐÃ CHỐT 25/12/2026; ĐÃ TRIỂN KHAI trên `hao` cùng ngày ([nhật ký](../deploys/2026-12-25-sua-phieu.md)). Đổi quy tắc tiền nên chỉ merge sau khi có kết quả của phiên riêng review và người dùng xem ở máy rồi đồng ý
([`GIAO-DIEN-CHO-DUYET-01`](giao-dien-cho-duyet-01.md)). Migration `2026-12-26-v7-sua-phieu.sql` chạy tay theo
[runbook](../v7-deploy-runbook.md); không đổi dữ liệu đang có.

Không đổi: khóa tháng (phiếu thu không vướng khóa), quyền, luật hủy phiếu (bắt buộc lý do, không phân bổ lại phiếu khác), khoản thu của sổ gốc,
trần một nghìn tỷ đồng cho một số tiền ([`SOAT-TIEN-01`](soat-tien-01.md)). Phiếu đã hủy vẫn không sửa được gì.

- [ ] Kiểm lại 2027-01-15: đếm trong Lịch sử (chỉ đọc) số lần sửa phiếu có đổi số tiền, số phiếu hủy rồi ghi lại trong hai phút với số tiền khác (trước khi có: 3 lần trong một tháng); không ai dùng thì đề xuất bỏ.
