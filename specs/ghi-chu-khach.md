# Giấy nhớ của khách ở Sổ khách

Trạng thái: đã làm, người dùng duyệt đưa lên web 23/12/2026. Quyết định: [`GHI-CHU-KHACH-01`](../docs/decisions/ghi-chu-khach-01.md).

Initiative: thay đổi nhỏ, theo yêu cầu trực tiếp của người dùng 23/12/2026.

## Bài toán

Điều cần nhớ về một khách (hẹn giờ gọi, ngày gửi debit note) không có chỗ ghi ở Sổ khách. Phiếu thu xếp một cột để trống phần bên phải; người dùng muốn dán giấy nhớ ở đó.

## Luồng

1. Mở sổ: các tờ nằm bên phải phiếu thu, mới nhất trước. Chưa có tờ nào thì có ô nét đứt "+ Ghi chú khách"; có rồi thì "+ Ghi chú" đứng cạnh các tờ, ngang dòng phiếu thu đầu. Mỗi tờ cao 84px, vừa tháng ít phiếu nhất.
2. Bấm "+": khung gõ mở ra, gõ, Enter là ghi. Shift+Enter xuống dòng, Esc bỏ, bấm ra ngoài là ghi chữ đang gõ.
3. Bấm một tờ: sửa chữ rồi Ghi, hoặc Gỡ. Gỡ xong có Hoàn tác.
4. Thêm ảnh: đang ở khung gõ thì dán Ctrl + V, kéo ảnh vào, hoặc bấm nút hình để chọn. Mỗi tờ một ảnh, đưa ảnh khác vào là thay. Bấm ảnh xem lớn, bấm lần nữa hay Esc thì về khung gõ. Nút thùng rác trên ảnh chỉ bỏ ảnh.
5. Không đủ chỗ: nút "Xem cả n" mở khung có đủ các tờ, bấm tờ nào sửa tờ đó. Bấm Xem cả phiếu thu thì khối cao thêm: các tờ bị giấu hiện ở hàng thứ hai; không có tờ nào bị giấu thì tờ chữ dài cao lên cho đọc hết. Cửa sổ hẹp hoặc phóng to chữ tới mức không đủ một tờ thì "+ Ghi chú" và "Xem n ghi chú" đứng cùng hàng Ghi phiếu thu, phiếu thu giữ nguyên bề ngang.

## Giao tiếp

- Đọc `GET /api/v7/marks?customer=<mã sổ>`: chỉ hiện `kind: note` chưa gỡ. Đọc lúc mở trang, khi sổ có bản mới, khi quay lại tab. Đọc hỏng thì sổ vẫn dùng như thường.
- Ghi `POST /api/v7/marks` với `idempotency_key`: bấm lại đúng chữ đó sau khi báo lỗi thì gửi lại khóa cũ, không thành hai tờ.
- Ảnh `POST /api/v7/marks/images` `{customer_id, content_type, data_base64}` → `{image_id}`, gửi trước rồi ghi tờ với `image_id`. Cùng ảnh, cùng sổ thì trả mã cũ, nên bấm lại sau khi mạng rớt không lưu hai lần. Đọc `GET /api/v7/marks/image?customer=&id=`; ảnh của sổ khác trả `IMAGE_NOT_FOUND`.
- Ảnh dán, thả trong khung giấy nhớ dừng ở khung, không mở phiếu thu. Dán từ Excel có cả chữ lẫn ảnh thì lấy chữ.
- Gỡ `POST /api/v7/marks/cancel`, lý do do trang điền ("Gỡ ở Sổ khách", "Sửa ở Sổ khách"). Tờ người khác đã gỡ thì coi như xong.

## Hành vi giữ nguyên

Không gửi lệnh sổ nào, không đổi số tiền, phân bổ, phiên bản sổ. Chữ người dùng gõ luôn thoát HTML.

## Tiêu chí nghiệm thu

`test-so-khach-v7-ghi-chu-khach-browser.js`:

- thêm, sửa, gỡ, hoàn tác; còn sau khi tải lại; Esc và để trống không gửi gì;
- lưu hỏng thì khung còn nguyên chữ kèm lý do, bấm lại không thành hai tờ;
- tờ chỉ có ảnh, tờ có chữ và ảnh; sửa chữ giữ ảnh, bỏ ảnh giữ chữ, Hoàn tác trả cả hai; ảnh hỏng thì báo và không ghi; gửi hỏng rồi bấm lại không lưu ảnh hai lần; xem lớn rồi Esc còn nguyên chữ;
- 0, 1, 2, 7 tờ ở 800, 900, 1100, 1265, 1895px: bảng chuyến đứng yên, phiếu thu còn ít nhất 380px hoặc đủ bề ngang như khi chưa có giấy nhớ, không nút hay chữ nào bị đè, không cuộn ngang;
- mở đủ năm phiếu thu: tờ bị giấu hiện thêm hàng, tờ dài hiện đủ chữ, bảng chuyến đứng đúng chỗ như khi chưa có giấy nhớ; thu gọn thì về như cũ;
- điện thoại chưa có tờ thì không chiếm chỗ; bản in không có giấy nhớ; máy chủ chưa có đường này thì sổ như cũ.

`tools/test_pg_v7_backend_anh_giay_nho.py` (PostgreSQL dùng một lần): lưu và đọc đúng từng byte, cùng ảnh cùng mã, ảnh của sổ khác bị từ chối, sai loại hay quá 2 MB bị từ chối, sửa tờ không mất ảnh, bảng ảnh không sửa xóa được, tiền và phiên bản sổ không đổi.
