# GIAO-DIEN-CHO-DUYET-01

[← Sổ quyết định](../decisions.md)

## Quyết định

**Sửa đổi 25/12/2026 ([`DUYET-THEO-LOAI-01`](duyet-theo-loai-01.md)):** chỉ còn áp dụng cho việc mới (màn mới, đổi các bước làm, bỏ nút, cột hay chức năng). Sửa nhỏ và sửa lỗi tiền không chờ người dùng xem trước nữa; mục 3 và mục 6 dưới đây hết hiệu lực.

Mọi thay đổi người dùng nhìn thấy hay bấm được trên web, lớn hay nhỏ, phải chờ người dùng xem ở máy và nói đồng ý rồi mới merge, vì merge là lên web thật sau vài phút.

1. **Phạm vi:** chữ, khoảng cách, màu, bố cục, nút, các bước làm, sửa lỗi hiện trên màn. Việc không nhìn thấy trên web (dọn mã, test, tài liệu, máy chủ, bot) merge như cũ. Không chắc thì coi là nhìn thấy.
2. **Đồng ý chỉ tính sau khi người dùng xem bản đã code xong** ở máy, bằng trang [xem trực tiếp](../development.md#xem-trực-tiếp-lúc-đang-sửa) (Trước / Sau) hoặc bản thử. Duyệt bản vẽ, bản bấm thử dựng riêng, hay câu "đưa lên web" nói trước khi code xong thì chưa tính. Người dùng nói rõ bỏ qua bước xem thì theo lời đó, ghi vào PR.
3. **Đổi nhỏ thì gom.** Mỗi phiên gom các sửa nhỏ của mình vào một PR, mời xem một lần khi xong cả nhóm, kèm danh sách ngắn: màn nào, trước → sau. Mục nào không ưng thì sửa hoặc bỏ ra, các mục còn lại vẫn lên.
4. **Đổi lớn thì xem riêng:** trang mới, bố cục mới, đổi các bước người dùng làm, bỏ nút, cột hay chức năng đang có. Một PR riêng, người dùng tự đi hết các bước. Nên có một người nhập thử, không bắt buộc.
5. **Trong lúc chờ:** PR để nháp, không đưa vào hàng đợi merge, không bật `--auto`; thẻ Theo dõi việc chuyển sang chờ quyết. Mời một lần, nói mở ở đâu, xem gì, chỗ nào Claude tự chọn. Rồi làm việc khác, không hỏi lại.
6. **Lỗi gấp** (người nhập không làm việc được, màn hiện sai số): mời xem ngay, không đợi gom, nhưng vẫn chờ đồng ý.
7. **Sau khi đồng ý** thì merge. Đổi thêm thứ nhìn thấy được thì mời xem lại phần đó.

## Ngày / nguồn

23/12/2026, người dùng, chat. Bản Sổ khách một tờ ([SO-KHACH-MOT-TO-01](so-khach-mot-to-01.md)) lên web thật khi ô "người dùng tự đi hết luồng" trong spec còn trống. Người dùng: "i think we need to work on local first before sending them to prod like this?". Claude đề xuất chỉ dừng ở đổi lớn, đổi nhỏ vẫn tự lên; người dùng không nhận phần đó: "i think these are important for me to check too, because if they are not ok, we have to change it". Các mục 2 tới 7 là chi tiết Claude viết để luật dùng được; gom đổi nhỏ (mục 3) vì từ 1/12 tới 23/12/2026 có 143 PR đụng file màn hình, trung vị 7 PR mỗi ngày có đổi màn hình.

## Hiệu lực và giới hạn

ĐÃ CHỐT, áp dụng cho PR chưa merge từ 23/12/2026. Thay câu "sửa giao diện cũng tự merge, không dừng chờ duyệt ảnh" (11/12/2026) trong [`CLAUDE.md`](../../CLAUDE.md). Không đổi các gate triển khai, tự quay lại khi hỏng và quyền tự merge của việc không nhìn thấy trên web. Chưa có máy chặn: AI tự phân loại, ghi trong PR.
