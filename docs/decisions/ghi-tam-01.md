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
4. **Diễn tập một lần:** tắt API khoảng 15 phút ngoài giờ cao điểm, báo trước; người nhập ghi vài việc thật vào sổ tạm rồi nhập
   lại; Claude đếm Lịch sử. Giờ diễn tập hỏi người dùng trước khi tắt API.

## Ngày / nguồn

4/12/2026, chat. Người dùng hỏi một danh sách mẹo backend có gì hợp webdebit; Claude chỉ ra chỗ hở thật là E2 của
[checklist chuyển hẳn](../chuyen-han-checklist.md): từ 1/12 web là nơi nhập duy nhất mà chưa có chỗ ghi tạm khi `hao` sập, và
khuyên không làm kiểu ghi offline rồi đồng bộ cho sổ tiền. Người dùng: "Soạn E2 đi". Claude soạn trang, mở
ThienThanhLogs/webdebit#813 kèm bốn điểm đề xuất; người dùng trả lời "Chốt theo đề xuất".

## Hiệu lực và giới hạn

ĐÃ CHỐT bốn điểm trên. Các bước chi tiết của trang (cột sổ tạm, cách nhập lại, tìm phần mất khi dựng lại) là cách Claude đặt,
sửa theo lần diễn tập. Không đổi mã, DB, quyền hay luật tiền: phiếu nhập trễ chia lại theo ngày phiếu như mọi phiếu
([`V7-SO`](v7-so.md)), tháng khóa theo [khóa tháng 24/10/2026](khoa-thang-2026-10-24.md).

File sổ tạm ĐÃ LẬP 4/12/2026 (người dùng: "Lập đi"; Claude lập trong Drive của chủ dự án, chưa chia sẻ, link ngoài repo; hai
tab SỔ TẠM và CÁCH GHI, xem mục 2 của trang).

CÒN MỞ: chia sẻ quyền sửa cho người nhập, chọn nhóm chat và ghim link; ngày giờ diễn tập. E2 của checklist đạt khi diễn tập
xong.
