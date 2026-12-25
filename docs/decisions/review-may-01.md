# REVIEW-MAY-01

[← Sổ quyết định](../decisions.md)

## Quyết định

PR đụng tiền, database hay đường triển khai có thêm **một lượt Claude đọc riêng**, chạy trên máy của GitHub, ghi nhận xét thẳng
lên PR. Đang thử, nên:

1. **Chỉ ghi nhận xét.** Không duyệt, không chặn merge, không thuộc `ci-ok`. Không quyết định được gì về tiền hay triển khai:
   việc đó vẫn là của test, script và người dùng.
2. **Không thay phiên riêng review** của [`SUA-LOI-01`](sua-loi-01.md) trong lúc thử. Bản sửa lỗi tiền vẫn cần phiên riêng như cũ.
3. **Chạy bằng gói Claude của người dùng** qua Claude CLI, khóa `CLAUDE_CODE_OAUTH_TOKEN` do người dùng tự tạo và tự đặt.
4. **Diện review** (`AREAS` trong [`scripts/claude-review/review.js`](../../scripts/claude-review/review.js)): tên PR bắt đầu
   bằng `Lỗi tiền`; migration, hàm SQL, công cụ migration và sao lưu; workflow và script triển khai; các file Sổ khách nơi giá,
   phụ phí, phiếu thu được gõ rồi lưu. Đo trên 223 lần merge từ 9/12: 57 lần thuộc diện, khoảng 3 PR mỗi ngày.

Chọn bởi Claude, đổi lại được: diện review ở điểm 4, model `claude-opus-5-6`, một lượt cho mỗi lần đẩy bản mới (bản sau hủy lượt
đang chạy), mỗi PR một nhận xét và bản mới thì sửa chính nhận xét đó.

## Vì sao

`SUA-LOI-01` bắt phiên riêng review nhưng chỉ là lời dặn, GitHub không kiểm. Phiên riêng đã tìm ra lỗi mà test không thấy, ví dụ
đối tác xóa dòng đã gạch thì một giờ sau máy xóa cả chuyến lẫn tiền ([`MAY-XOA-CHUYEN-01`](may-xoa-chuyen-01.md) điểm 4).

## Rào an toàn

- Claude chỉ có ba công cụ đọc file (`--restricted`, `Read,Grep,Glob`): không chạy lệnh, không ghi, không ra web, không nạp hook hay
  cấu hình của repo.
- Job có quyền đọc code và ghi nhận xét, không có khóa của `hao`. PR từ fork và PR của Dependabot không chạy.
- Repo công khai nên nhận xét cũng công khai: lời dặn cấm chép tên khách, số tiền, số container; script chặn nhận xét có khóa.
- Hỏng (hết lượt dùng, khóa hết hạn, quá 18 phút) thì nhận xét ghi "Chưa review được" kèm lý do, job vẫn xanh. Chưa có khóa thì
  job xanh và chỉ ghi một dòng báo.

## Giới hạn

Claude đọc code của Claude thì có thể cùng bỏ sót một lỗi. "Không thấy lỗi nào" không phải bằng chứng là không có lỗi.

## Ngày / nguồn

25/12/2026, chat. Người dùng hỏi có nên thêm Claude CLI vào pipeline không. Claude đề xuất chỉ làm người đọc riêng, thử không chặn
merge. Người dùng trả lời: "ok i want to try the reviewer, use my claude subscription".

## Trạng thái

ĐÃ CHỐT 25/12/2026 cho lượt thử. CÒN MỞ: khóa chờ người dùng đặt; chất lượng nhận xét chưa đo; có cho chặn merge hay không.

- [ ] Kiểm lại 2027-01-08: đếm các dòng `Review: đúng …; nhầm …` trên PR, số lượt "Chưa review được",
  và lỗi tiền sửa sau đó mà lượt đọc đã bỏ sót. Đủ khoảng 20 lượt sớm hơn thì kiểm sớm hơn. Nhầm nhiều hơn đúng thì đề xuất bỏ; ngược lại thì hỏi người dùng có cho chặn
  merge với mục `nặng, chắc` không.
