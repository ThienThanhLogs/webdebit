# Tiến độ

Chỉ ghi "đạt" khi lệnh đã chạy. Ngày 29/12/2026. Phase 0 ghi ngay khi xong; phase 1 tới 6 làm liền mạch và ghi chung một lần ở cuối.

## Phase 0 • Audit: xong

- Kết quả: [docs/audit-phase-0.md](docs/audit-phase-0.md).
- Đã chạy `check-business-rules.js` của WebDebit: 8 luật OK.
- Đã tìm bảy file `docs/` mà Codex cấp máy liệt kê trong WebDebit: không có file nào.
- Chưa kiểm được: thư mục cấp máy của Codex, nhánh và SHA của worktree WebDebit (bị chặn quyền).

## Phase 1 • CORE: đạt

- `kiem`: 331/350 từ, tính trên bản đã được sửa bên ngoài phiên Claude này trong lúc làm.
- Chưa thử AI thật nạp CORE. Codex làm sau khi nối file cấp máy.

## Phase 2 • Tri thức và hồ sơ chủ dự án: đạt

- 6 mục, 36 con trỏ WebDebit đều có file thật.
- Test bắt được: thiếu nguồn, sai ngày, trùng, mục cũ chưa đóng, quan sát bị ghi thành luật, thiếu phép, lẫn dự án.
- Lượt test đầu có 1 ca đỏ: `tim` trả mục không liên quan vì trùng âm tiết trong thân bài. Đã siết cách khớp, giữ nguyên test, chạy lại xanh.

## Phase 3 • Kiến trúc và kiểm chứng: đạt

- `kien-truc` trên WebDebit: ARCH-01, 02, 03 đạt, dùng thẳng luật của repo.
- Ba vi phạm mẫu, mỗi luật một ca, đều bị bắt đúng file và dòng. Sai gốc repo hoặc luật bị mất thì không báo đạt.

## Phase 4 • Đánh giá và học: công cụ đạt, chưa có số đo AI thật

- 4 bài. Bài chưa làm thì hỏng, bài mẫu đúng thì đạt, bản sửa nửa vời bị bắt đúng chỗ.
- Đáp án bài lỗi tiền khớp với một phép tính độc lập viết theo cách khác.
- Chưa có lượt Claude hay Codex nào. Phiên viết đáp án không tự chấm mình.

## Phase 5 • Định hướng WebDebit: xong bản đề xuất

- [Bản đồ nguồn](projects/webdebit/README.md), [đề xuất, nợ kỹ thuật, vòng đo](projects/webdebit/de-xuat.md). Chưa ai duyệt roadmap.
- Số liệu lấy từ file trong repo, chưa kiểm web thật, PR hay thẻ.

## Phase 6 • Kiểm cuối: đạt

- `node --test tests/aef.test.js`: 24 đạt, 0 hỏng, 0 bỏ qua. Lệnh trong test chạy từ thư mục khác gốc repo.
- `kien-truc` chạy từ thư mục WebDebit: đạt.
- Chưa chạy: nhánh "bỏ qua khi thiếu WebDebit" của bộ test (lệnh bị chặn quyền).

## Hạn chế

- Kiểm kiến trúc và chấm bài mơ hồ dựa trên mẫu chữ: bắt lỗi rõ, không hiểu ý.
- Bộ lọc nhạy cảm không nhận ra tên người, tên khách.
- Mã bài làm bị chặn ghi file và đọc ngoài thư mục bài, nhưng Node 24 chưa chặn mạng.
- Bốn bài là quá ít để kết luận AI nào tốt hơn.

## Nghiệm thu cục bộ

Codex kiểm pilot codex/grill-discovery tại 5ab4aa97. Đã thử cả khi thiếu repo, kiểm 36 đường dẫn và ba luật trên pilot, chấm trượt bài tiền chưa sửa. Đã nối hai file cấp máy bằng đoạn aef:start đến aef:end. Claude phiên mới đọc CORE và hỏi một tình huống phụ phí trước khi đề xuất. Codex nhận hướng dẫn trong phiên hiện tại. Chưa chạy đối chiếu bốn bài trên hai AI. Roadmap chờ chủ dự án chọn, mọi mốc thuế là ghi chú nội bộ cần xác nhận.