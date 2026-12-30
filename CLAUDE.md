@AGENTS.md
<!-- aef:context --> Khi làm nhập liệu Sổ khách hoặc PR 1227, đọc ai-framework/projects/webdebit/CONTEXT.md (bản cài máy này ở D:/ai-engineering-framework/projects/webdebit/CONTEXT.md) trước khi đề xuất lộ trình. Đây là đầu mối nguồn, không thay quy tắc dự án.
<!-- aef:quota --> Ngoại lệ duy nhất cho lệnh cấm phân việc bên dưới là bàn giao tuần tự Claude ↔ Codex qua D:/ai-engineering-framework/tools/relay.js khi đã dùng ≥95% hạn mức hoặc xác nhận hết lượt. Giữ Grill, phạm vi đã duyệt, một bên ghi, kiểm tiền và review độc lập. Không gửi dữ liệu thật, không tự ghi tiền hay deploy.

Làm trực tiếp việc được giao, không tự phân việc cho agent khác. Chỉ mở skill ở bước đang làm. Báo việc rơi giữa chừng và chờ giao lại. Trong mọi lượt hỏi, kể cả xác nhận việc nhỏ, dùng ngôn ngữ người dùng và để thông báo đó sau phần hỏi đáp. Mỗi lượt chỉ gửi một câu hỏi về một ý, không ghép cả câu hỏi lẫn câu trả lời của các bên vào cùng một lượt.

| Khi nào | Skill trong `.claude/skills/` |
| --- | --- |
| Ý tưởng mới, lời chê chưa rõ hoặc đổi cách dùng, trước khi tạo nhánh | `ban-truoc-lam-sau` |
| Báo lỗi, test đỏ; review PR đổi mã tiền (kể cả tính năng mới) | `go-loi-co-he-thong` |
| Thiết kế, sửa hoặc review giao diện | `thiet-ke-ux` |
| Cần lái màn để kiểm hành vi; sửa màn thì cập nhật bản đồ cùng PR | `kiem-chung-web` |
| Nhận việc đáng kể, mở PR, chờ chọn hoặc dừng việc | `bang-viec-cho-sep` |
| Trước commit hoặc mở PR | `kiem-tra-truoc-pr` |
| Trước khi báo xong, xanh hoặc đã triển khai | `kiem-chung-truoc-khi-bao-xong` |

- Việc lớn đọc [MAP](MAP.md), theo bước kế tiếp trong initiative, [SPEC](SPEC.md) và [PLAN](PLAN.md). Đổi cấu trúc hay thành phần harness thì cập nhật MAP. `contexte/` chỉ trỏ tới quy tắc gốc trong `docs/decisions/`. Không để việc dở chưa commit khi bàn giao.
- File sinh không sửa tay (`.claude/settings.json` chặn): `so-khach-v7-pack.js`/`.css` sinh lại bằng `node scripts/build-so-khach-pack.js`, `cong-no-web-handoff/schema/v7_schema_current.pgsql` bằng `python cong-no-web-handoff/tools/v7_schema_snapshot.py`.
- Bot trả lời sai số, danh sách hoặc đếm thì [sửa bằng code](docs/development.md#sửa-bot-hỏi-đáp-khi-trả-lời-sai).
- Mỗi phiên dùng worktree riêng dưới `.claude/worktrees/`, phân nhánh từ `origin/main`. Checkout chính ở `main`. Theo [quy trình PR và triển khai](docs/development.md#quy-trình-pr-và-triển-khai): tự push, mở PR và merge khi đủ điều kiện duyệt. Theo dõi `Deploy hao` tới khi xanh, báo lại rồi dọn worktree sạch. Không mở PR tài liệu chỉ để ghi đã deploy. Nhánh đã squash mà `git branch -d` từ chối thì để nguyên.
- Triển khai SQL theo [DEPLOY-CLAUDE-01](docs/decisions/deploy-claude-01.md); quyền thao tác DB/Sheet theo [TU-LAM-01](docs/decisions/tu-lam-01.md). Ghi thật phải backup trước, đối soát tổng khách sau nạp và ghi nhật ký theo quy trình PR. Thiếu điều kiện thì dừng. Cấm ghi/nạp/sửa dữ liệu nghiệp vụ schema `tien` ([SO-TIEN-01](docs/decisions/so-tien-01.md)). Hỏi trước khi force push, xóa nhánh/dữ liệu ngoài nhiệm vụ hoặc gặp quyết định chưa chốt.
