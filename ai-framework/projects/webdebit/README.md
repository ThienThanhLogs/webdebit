# WebDebit • Định hướng sản phẩm (pilot)

Repo WebDebit là nguồn chính thức. File này chỉ trỏ và đề xuất; khác nhau thì theo repo. Con trỏ `webdebit:<đường dẫn>` tính từ gốc repo.

Mọi việc người dùng giao trực tiếp, kể cả việc nhỏ, vẫn theo quy trình Grill: `webdebit:AGENTS.md`, `webdebit:product/README.md`, `webdebit:docs/decisions/ban-truoc-01.md`.

## Bản đồ nguồn

Nhập liệu Sổ khách và PR 1227 dùng [đầu mối hồ sơ hiện hành](CONTEXT.md) để lấy quyết định, bảy chặng và câu còn mở từ đúng nhánh đã commit. Không suy ra lộ trình từ checkout main đang cũ.

| Cần biết | Đọc |
| --- | --- |
| Mục tiêu, chỉ số | `webdebit:product/strategy.md` |
| Đang tập trung gì | `webdebit:PLAN.md`, `webdebit:docs/roadmap.md` |
| Bài toán lớn và bằng chứng | `webdebit:product/initiatives` |
| Luật tiền | `webdebit:docs/business-rules.md`, `webdebit:docs/decisions.md` |
| Ai duyệt gì | `webdebit:docs/decisions/duyet-theo-loai-01.md` |
| Sửa lỗi, review tiền | `webdebit:docs/decisions/sua-loi-01.md`, `webdebit:.claude/skills/go-loi-co-he-thong/SKILL.md` |
| Kiến trúc, mã nằm đâu | `webdebit:docs/architecture.md`, `webdebit:MAP.md` |
| Ranh giới máy canh | `webdebit:scripts/business-rules.js` |
| Ghi thật, quay lui | `webdebit:docs/v7-deploy-runbook.md`, `webdebit:docs/decisions/deploy-claude-01.md`, `webdebit:docs/decisions/tu-lam-01.md` |
| Cái gì đang chạy | `webdebit:docs/van-hanh.md` |
| Việc rơi, tới hẹn | `webdebit:scripts/viec-do-dang.js` |

## Đề xuất và đo

- [Roadmap đề xuất, nợ kỹ thuật và vòng đo](de-xuat.md): chờ chủ dự án chọn.

## AI được tự làm gì

Chỉ việc nhỏ đã có quyền cấp trước, ghi rõ trong quyết định hoặc lời giao. Quyền ghi trong repo cho một bước (ví dụ merge) không phải là lời giao một việc mới. Hiện hồ sơ này **không ghi thêm quyền nào**.

Chủ dự án duyệt roadmap, việc mới, đổi luật tiền, chỉnh dữ liệu đã lưu và mọi thay đổi lớn. Không chắc loại nào thì hỏi.
