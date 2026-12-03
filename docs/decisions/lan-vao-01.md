# LAN-VAO-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Trang Người dùng ([`QUYEN-02`](quyen-02.md), chỉ quản lý) có cột **Lần vào gần nhất** cho từng người trong thẻ Thành viên.

1. **Cách hiện.** "Đang mở" khi người đó đang có một tab web mở. Nếu không, cột hiện giờ lần cuối tab của họ còn mở:
   "Hôm nay 14:02", "Hôm qua 21:07", "30/11 15:58" (khác năm thì thêm năm). Chưa ghi nhận lần nào thì hiện `—`. Dưới thẻ có
   một câu ghi mốc bắt đầu tính.
2. **Nguồn: nhịp "đang xem"** của [`PRESENCE-01`](presence-01.md). Mỗi tab đang mở gửi `POST /api/v7/presence` 10 giây một
   lần. Chỉ trình duyệt thật gửi được: bot đọc qua uid chỉ đọc không được POST, nên không bị tính. Tab mở để đó, kể cả tab ẩn,
   vẫn tính là đang mở. Ba trang chưa có ô "đang xem" thì chưa tính: Thu chi, Nhật ký công việc, Theo dõi việc.
3. **Chỉ giữ lần gần nhất của mỗi login**, không giữ từng lượt vào ra. Ai vào lúc nào, chi tiết từng lượt, vẫn tra journal
   của API trên `hao`.
4. **Lưu ngoài DB**: file `lan-vao.json` nằm cạnh file danh sách người dùng (`WEBDEBIT_ACCESS_FILE`), trong thư mục API đã
   được ghi. Cấu hình unit không đổi. API ghi file tối đa một lần mỗi phút, nên khi máy chủ khởi động lại mất tối đa một phút.
   File hỏng hoặc không ghi được thì journal có một dòng, trang vẫn chạy và tính lại từ đầu.
5. **Mốc bắt đầu.** Lúc triển khai, file được nạp từ journal của API, tính từ ngày 23/11/2026. Trước ngày đó journal không
   ghi các lần vào thành công.

Không đụng tiền, DB, quyền hay danh sách người được vào.

Spec: [`specs/quyen-02.md`](../../specs/quyen-02.md#lần-vào-gần-nhất-lan-vao-01).

## Ngày / nguồn

3/12/2026, chat. Người dùng hỏi "có thể check dc ai login web khi nào ko". Claude tra journal trên `hao`, trả bảng các lượt
mở web, rồi hỏi "Anh có muốn bỏ đóng băng để tôi thêm cột 'Lần vào gần nhất' vào trang Người dùng không?". Người dùng trả lời
"Bỏ đóng băng, làm". Lúc đó đóng băng đã bỏ hẳn từ sáng cùng ngày ([`DONG-BANG-01`](dong-bang-01.md)).

Cách hiện, nguồn nhịp "đang xem" và nơi lưu là ĐỀ XUẤT của Claude, nằm trong phạm vi câu đã chốt.

## Trạng thái

ĐÃ CHỐT 3/12/2026: thêm cột Lần vào gần nhất trên trang Người dùng.

Giới hạn:

- "Đang mở" nghĩa là tab đang mở, không phải người đang ngồi gõ.
- Lượt Claude kiểm web từ PC của chủ sổ được tính vào login của chủ sổ.
