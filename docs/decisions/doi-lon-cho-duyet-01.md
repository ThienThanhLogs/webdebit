# DOI-LON-CHO-DUYET-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Đổi lớn ở giao diện web phải chờ người dùng tự thử ở máy và nói đồng ý rồi mới merge, vì merge là lên web thật sau vài phút. Đổi nhỏ vẫn tự merge như cũ.

1. **Đổi lớn** là một trong ba: trang mới; bố cục mới của một trang (dời, gộp hay bỏ khối chính); đổi các bước người dùng làm để nhập, sửa, tra cứu, kể cả bỏ nút, cột hay chức năng đang có. Câu thử: người đang quen trang cũ mở ra có phải học lại không? Có, hoặc không chắc, thì là đổi lớn.
2. **Đổi nhỏ** là chữ, khoảng cách, màu theo bảng màu chung, sửa lỗi cho chạy đúng như đã định. Kiểm xanh thì tự merge, ảnh Trước/Sau gắn thẻ Theo dõi việc.
3. **Đồng ý chỉ tính sau khi người dùng thử bản đã code xong** ở máy ([xem trực tiếp](../development.md#xem-trực-tiếp-lúc-đang-sửa) hoặc bản thử). Duyệt bản vẽ, bản bấm thử dựng riêng, hay câu "đưa lên web" nói trước khi code xong thì chưa tính. Người dùng nói rõ bỏ qua bước thử thì theo lời đó, ghi vào PR.
4. **Trong lúc chờ:** PR để nháp, không đưa vào hàng đợi merge, không bật `--auto`; thẻ Theo dõi việc chuyển sang chờ quyết. Nói một lần: mở ở đâu, thử việc gì, chỗ nào Claude tự chọn mà bản đã duyệt không có. Rồi làm việc khác, không hỏi lại.
5. **Sau khi đồng ý:** sửa lỗi nhỏ thì merge luôn; đổi tiếp bố cục hay các bước thì mời thử lại.
6. Nên có một người nhập thử trước khi đồng ý. Không bắt buộc.

## Ngày / nguồn

23/12/2026, người dùng, chat. Bản Sổ khách một tờ ([SO-KHACH-MOT-TO-01](so-khach-mot-to-01.md)) lên web thật khi ô "người dùng tự đi hết luồng" trong spec còn trống. Người dùng: "i think we need to work on local first before sending them to prod like this?". Claude đề xuất chỉ dừng ở đổi lớn, vì dừng ở mọi thay đổi thì người dùng phải duyệt cả ngày. Người dùng: "Update the rule". Câu thử ở mục 1 và các mục 3 tới 6 là chi tiết Claude viết để luật dùng được.

## Hiệu lực và giới hạn

ĐÃ CHỐT, áp dụng cho PR giao diện chưa merge từ 23/12/2026. Thay một phần câu "sửa giao diện cũng tự merge" (11/12/2026) trong [`CLAUDE.md`](../../CLAUDE.md). Không đổi quyền tự merge của việc không đụng giao diện (backend, SQL, bot, tài liệu) và các gate triển khai. Chưa có máy chặn: AI tự phân loại, ghi trong PR.
