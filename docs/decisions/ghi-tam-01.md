# GHI-TAM-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Khi web dừng (`hao` không phục vụ được), làm theo [trang ghi tạm khi web dừng](../ghi-tam-khi-web-dung.md). Bốn điểm người
dùng chọn:

1. **Sổ tạm là một file Google Sheet riêng**, lập sẵn từ trước, người nhập và chủ sổ có quyền sửa; mất cả mạng thì ghi giấy
   theo cùng các cột rồi chép vào file. Không ghi tạm vào Sheet sổ nợ cũ. File này không phải sổ: không ai đọc số nợ từ đó,
   không máy nào chép từ đó; mọi dòng được nhập lại vào web bằng tay, qua các đường nhập đang có.
2. **Chủ sổ báo** "web dừng từ <giờ>" và "web chạy lại từ <giờ>" trong nhóm chat văn phòng đang dùng; link sổ tạm ghim ở đó.
   Tên nhóm và link không ghi vào repo.
3. **Chỉ dựng lại `hao` từ bản sao khi ổ hỏng**, hoặc không cách nào cho chính ổ đó chạy lại (mang laptop sang chỗ có điện và
   mạng, gắn ổ sang máy khác). Không dựng lại chỉ vì chờ lâu: ổ của `hao` luôn mới hơn mọi bản sao lưu.
4. **Không diễn tập.** Đề xuất ban đầu là tắt API khoảng 15 phút ngoài giờ cao điểm cho người nhập ghi thử vào sổ tạm rồi
   nhập lại; người dùng bỏ cùng ngày. Lần web dừng thật đầu tiên là lần đầu quy trình chạy: ghi nhật ký theo mục 6 của trang
   rồi sửa trang theo chỗ vướng.

## Ngày / nguồn

4/12/2026, chat. Người dùng hỏi một danh sách mẹo backend có gì hợp webdebit; Claude chỉ ra chỗ hở thật là E2 của
[checklist chuyển hẳn](../chuyen-han-checklist.md): từ 1/12 web là nơi nhập duy nhất mà chưa có chỗ ghi tạm khi `hao` sập, và
khuyên không làm kiểu ghi offline rồi đồng bộ cho sổ tiền. Người dùng: "Soạn E2 đi". Claude soạn trang, mở
ThienThanhLogs/webdebit#813 kèm bốn điểm đề xuất; người dùng trả lời "Chốt theo đề xuất". Cùng ngày, khi file sổ tạm đã lập
và chia sẻ, Claude hỏi giờ diễn tập; người dùng: "ko cần". Điểm 4 vì thế đổi từ diễn tập một lần thành không diễn tập.

## Hiệu lực và giới hạn

ĐÃ CHỐT bốn điểm trên. Các bước chi tiết của trang (cột sổ tạm, cách nhập lại, tìm phần mất khi dựng lại) là cách Claude đặt,
chưa chạy thật lần nào, sửa sau lần web dừng thật đầu tiên. Không đổi mã, DB, quyền hay luật tiền: phiếu nhập trễ chia lại
theo ngày phiếu như mọi phiếu ([`V7-SO`](v7-so.md)), tháng khóa theo [khóa tháng 24/10/2026](khoa-thang-2026-10-24.md).

File sổ tạm ĐÃ LẬP 4/12/2026 (người dùng: "Lập đi"; Claude lập trong Drive của chủ dự án, link ngoài repo; hai tab SỔ TẠM và
CÁCH GHI, xem mục 2 của trang). Cùng ngày ĐÃ CHIA SẺ quyền sửa cho một tài khoản người nhập theo email người dùng gửi; đọc lại
danh sách quyền qua Drive: chỉ chủ file và tài khoản đó, không mở cho người có link. E2 của checklist ĐẠT 4/12/2026 theo tiêu
chí của nó (có quy trình một trang).

CÒN MỞ: chọn nhóm chat và ghim link sổ tạm (người dùng).
