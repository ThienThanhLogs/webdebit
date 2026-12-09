# DEPLOY-DOT-01

[← Sổ quyết định](../decisions.md)

## Đề xuất (ĐÃ BÁC 9/12/2026, xem Trạng thái)

Merge vào `main` vẫn lên [bản thử](../hao-auto-deploy.md#bản-thử-staging) ngay như hiện nay. **Máy thật nhận theo đợt** thay vì
mỗi lần merge: một đợt là bản thử đang chạy (đã qua kiểm sống và kiểm sau deploy trên bản sao DB), gồm mọi commit từ đợt trước.
Ba cách chọn đợt, người dùng chọn một:

- (a) **Tự động ngoài giờ nhập:** máy thật chỉ nhận trong khung không ai nhập, ví dụ 12:00–13:00 và sau 18:00. Merge trong giờ
  nhập thì chờ khung kế tiếp.
- (b) **Khi bấm:** người dùng (hoặc Claude khi được bảo) bấm *Run workflow* "Đưa bản thử lên máy thật".
- (c) **Cả hai:** tự động một lần cuối ngày (ví dụ 18:30) và bấm khi cần sớm hơn.

Đi kèm mọi cách: **sửa gấp** vẫn lên máy thật ngay bằng *Run workflow* với SHA đã qua bản thử (không chờ khung). Bản thử hỏng mà
phải đưa bản sửa lên ngay: *Run workflow* với ô `bo_qua_ban_thu` (đường đã có từ phần A, ghi ở
[hao-auto-deploy.md](../hao-auto-deploy.md#sửa-gấp-khi-bản-thử-hỏng)). Diff có SQL/migration vẫn dừng và làm tay như cũ.

## Vì sao đề xuất

Đo trên `hao` (journal `v7-ledger-api`, 2–8/12/2026): API khởi động lại 11–36 lần mỗi ngày, trong đó 5–26 lần trong 7–18 giờ.
Mỗi lần: hộp Việc cần làm tính lại (khoảng 40 giây, hiện kết quả lượt trước trong lúc đó), bộ nhớ đọc nguội nên trang đầu chậm
hơn, yêu cầu đang chạy được chờ xong (`KHOI-DONG-LAI-01`) nhưng lượt ghi rơi đúng lúc đổi bản vẫn có thể phải bấm lại.

| Được | Mất |
| --- | --- |
| Người nhập không gặp khởi động lại trong giờ nhập (a, c) hay chỉ gặp khi chủ động bấm (b) | Bản sửa tới máy thật chậm hơn: tới vài giờ (a, c), hoặc tới khi có người bấm (b) |
| Bản mới chạy trên bản thử lâu hơn trước khi tới máy thật: có thời gian tự mở bản thử xem màn mới, bắt lỗi mà bước kiểm sau deploy không soát | Một đợt gộp nhiều commit: hỏng thì quay lại cả đợt, phải tìm commit hỏng trong đợt (danh sách commit có sẵn ở bảng Tóm tắt triển khai) |
| Ít lượt đổi bản trên máy thật (một tới vài lần một ngày thay vì 11–36), log triển khai gọn | `main` và máy thật lệch lâu hơn: "đã triển khai" trong báo cáo của Claude phải chờ đợt; người dùng hỏi "đã lên chưa" thì câu trả lời là "lên bản thử rồi, máy thật lúc …" |
| | (b) thêm một việc người dùng phải nhớ; quên bấm thì bản sửa nằm ở bản thử |

Không đổi: bản thử và kiểm sau deploy (phần A), chặn SQL/migration, tự quay lại khi hỏng, quyền Claude tự merge.

## Ngày / nguồn

9/12/2026, phiên (f) của việc "chuẩn ngành" người dùng giao ngày 8/12/2026 (vận hành và code chuẩn ngành hơn). Đổi điều người
dùng chốt 28/10/2026 trong `CLAUDE.md` ("merge là tự deploy lên `hao`"), nên phải hỏi người dùng.

## Trạng thái

**ĐÃ BÁC, không làm** (người dùng chốt 9/12/2026, 12:58 giờ VN: "Chốt theo đề xuất", theo đề xuất của phiên điều phối là không
gom đợt). Giữ nhịp đã chốt 28/10/2026: merge → bản thử → máy thật ngay trong cùng lượt `Deploy hao`. Lý do: mỗi lượt đã có kiểm
sau deploy, tự quay lại khi hỏng và bản thử chạy trước; gom đợt thì một lượt mang nhiều thay đổi, hỏng khó tìm commit nào, và
thêm bước tay (bấm hay canh khung giờ). Số lần khởi động lại trong giờ nhập (mục trên) vẫn là cái giá đã biết, chưa có việc
riêng để giảm nó. Không đổi `.github/workflows/deploy-hao.yml` hay `CLAUDE.md`; [hao-auto-deploy.md](../hao-auto-deploy.md) chỉ
ghi là đã bác.

Cách cũ, khi còn ĐỀ XUẤT: chốt cách nào thì sửa workflow (tách bước máy thật ra lịch hoặc nút), câu "merge là tự deploy" trong
`CLAUDE.md` và hao-auto-deploy.md.
