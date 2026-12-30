# Audit phase 0 • 29/12/2026

Đọc: hai file cấp máy đã sao chép (`AGENTS.md` của Codex, `CLAUDE.md` của Claude) và WebDebit tại worktree `grill-discovery`. Chỉ đọc, không sửa nguồn.

## Điểm trùng

| Nội dung | Codex cấp máy | Claude cấp máy | WebDebit | Xử lý |
| --- | --- | --- | --- | --- |
| Không tự gọi agent | có | có | có | Giữ ở file cấp máy, CORE không chép lại |
| Đọc README trước | có | có | có | Như trên |
| Báo cáo gọn, nêu câu còn mở | có | có | có | Như trên |
| Hỏi khi hook riêng tư chặn | có | có | không | Như trên |
| Hỏi rõ, tìm gốc, kiểm theo rủi ro | không | không | có, đầy đủ | CORE giữ bản rút gọn cho mọi dự án, WebDebit dùng bản của repo |

## Mâu thuẫn và thứ tự ưu tiên

1. **Codex tự mâu thuẫn.** Phần vai trò bảo giao việc cho sub-agent, phần ngay dưới cấm. Phần cấm tự ghi là ưu tiên.
2. **Codex còn quy trình ClaudeKit** (`.Codex/rules/*`, skill venv, cây `docs/` bảy file). File Claude ghi ClaudeKit đã nghỉ và venv không có.
3. **Codex không nói rõ "dự án thắng".** Claude có câu đó. Vì vậy trần 200 dòng của Codex có thể bị áp lên WebDebit, nơi trần là 600/1000.
4. **Script của skill hỏng:** Codex bảo sửa thẳng, Claude bảo chỉ sửa khi được giao.
5. **Trong WebDebit:** phần bổ sung của PRODUCT-OPERATING-01 (22/12) nói việc đã rõ không cần hỏi lại. BAN-TRUOC-01 sửa ngày 29/12 nói mọi việc đều hỏi, kể cả việc nhỏ. Bản 29/12 mới hơn nên đang hiệu lực, nhưng câu cũ chưa được đánh dấu.
6. `docs/business-rules.md`, dòng "Chạy song song", còn câu "Chưa bắt đầu: web chưa có đường ghi", trái với phần đầu cùng ô (web là sổ chính thức từ 25/11).

Thứ tự dùng trong framework: lời người dùng trong phiên → quy tắc dự án → file cấp máy → CORE. Lời người dùng không tự gỡ cổng an toàn của dự án (tiền, dữ liệu, bảo mật).

## Thiếu file

- Bảy file `docs/` mà Codex cấp máy liệt kê: không file nào có trong WebDebit. WebDebit có cấu trúc riêng, không cần tạo.
- Không có file hay chữ "grill" trong WebDebit. Quy trình Grill nằm ở `AGENTS.md`, `product/README.md` (mục làm rõ yêu cầu) và BAN-TRUOC-01.
- **Chưa kiểm được:** `.Codex/rules/*` và venv của Codex có tồn tại không (ngoài vùng được đọc).
- **Chưa kiểm được:** nhánh và commit của worktree WebDebit (lệnh git ở đó bị chặn). Kết quả dưới đây gắn với nội dung file ngày 29/12, không gắn SHA.

## Rủi ro

| Rủi ro | Cách giảm |
| --- | --- |
| CORE thành lớp quy tắc thứ tư, dài thêm | Trần 350 từ do máy kiểm, chỉ trỏ tới nơi đọc sâu |
| Bản chép luật WebDebit cũ đi | Chỉ lưu con trỏ, `kiem` báo con trỏ hỏng |
| Hook nhắc bàn trước chỉ chạy ở Claude | Codex dựa vào lời dặn trong `AGENTS.md`; benchmark việc mơ hồ kiểm riêng |
| Quan sát bị đọc thành chính sách | Tri thức từ lịch sử, trao đổi, chứng từ chỉ được loại `quan-sat` |

Đề xuất cho Codex khi nối file cấp máy: thêm câu "quy tắc dự án thắng", bỏ phần ClaudeKit đã nghỉ. Việc này nằm ngoài phạm vi sửa của repo này.

## Bằng chứng

`node <webdebit>/scripts/check-business-rules.js`: 8 luật OK, gồm ARCH-01, ARCH-02, ARCH-03. Đây là cơ chế được dùng lại ở phase 3.
