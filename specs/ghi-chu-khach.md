# Giấy nhớ của khách ở Sổ khách

Trạng thái: đã làm, chờ người dùng xem ở máy. Quyết định: [`GHI-CHU-KHACH-01`](../docs/decisions/ghi-chu-khach-01.md).

Initiative: thay đổi nhỏ, theo yêu cầu trực tiếp của người dùng 23/12/2026.

## Bài toán

Điều cần nhớ về một khách (hẹn giờ gọi, ngày gửi debit note) không có chỗ ghi ở Sổ khách. Phiếu thu xếp một cột để trống phần bên phải; người dùng muốn dán giấy nhớ vàng ở đó.

## Luồng

1. Mở sổ: các tờ nằm bên phải phiếu thu, mới nhất trước. Chưa có tờ nào thì có ô nét đứt "+ Ghi chú khách".
2. Bấm "+": khung vàng mở ra, gõ, Enter là ghi. Shift+Enter xuống dòng, Esc bỏ, bấm ra ngoài là ghi chữ đang gõ.
3. Bấm một tờ: sửa chữ rồi Ghi, hoặc Gỡ. Gỡ xong có Hoàn tác.
4. Không đủ chỗ: nút "còn n" mở khung có đủ các tờ, bấm tờ nào sửa tờ đó.

## Giao tiếp

- Đọc `GET /api/v7/marks?customer=<mã sổ>`: chỉ hiện `kind: note` chưa gỡ. Đọc lúc mở trang, khi sổ có bản mới, khi quay lại tab. Đọc hỏng thì sổ vẫn dùng như thường.
- Ghi `POST /api/v7/marks` với `idempotency_key`: bấm lại đúng chữ đó sau khi báo lỗi thì gửi lại khóa cũ, không thành hai tờ.
- Gỡ `POST /api/v7/marks/cancel`, lý do do trang điền ("Gỡ ở Sổ khách", "Sửa ở Sổ khách"). Tờ người khác đã gỡ thì coi như xong.

## Hành vi giữ nguyên

Không gửi lệnh sổ nào, không đổi số tiền, phân bổ, phiên bản sổ. Chữ người dùng gõ luôn thoát HTML.

## Tiêu chí nghiệm thu

`test-so-khach-v7-ghi-chu-khach-browser.js`:

- thêm, sửa, gỡ, hoàn tác; còn sau khi tải lại; Esc và để trống không gửi gì;
- lưu hỏng thì khung còn nguyên chữ kèm lý do, bấm lại không thành hai tờ;
- 0, 1, 2, 7 tờ ở 900, 1100, 1265, 1895px: bảng chuyến đứng yên, phiếu thu còn ít nhất 380px, không cuộn ngang;
- điện thoại chưa có tờ thì không chiếm chỗ; bản in không có giấy nhớ; máy chủ chưa có đường này thì sổ như cũ.
