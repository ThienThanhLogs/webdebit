# Hồ sơ phát triển đã lọc

| Tài liệu | Dùng để |
| --- | --- |
| [Vận hành](van-hanh.md) | Đọc đầu tiên khi phải trông hệ thống: cái gì chạy ở đâu trên `hao`, ai biết khi nó dừng, cách dừng mọi máy ghi tiền |
| [Bảo mật](bao-mat.md) | Giữ cái gì, trước ai, đang chặn bằng gì, rủi ro nào đã chấp nhận; đọc trước khi sửa đăng nhập, quyền, bot, triển khai hoặc review bảo mật |
| [Sổ tay bảo trì](so-tay-bao-tri.md) | Cho người nhận dự án (bàn giao 29/11/2026), làm tiếp bằng tay hay bằng Claude Code: kiến trúc một trang, cách làm việc hay gặp, bẫy đã gặp, thứ ngoài repo phải xin chủ dự án |
| [Ngày 1/12: tắt máy theo Sheet](tat-may-theo-sheet-ngay-1-12.md) | Đã chạy xong 1/12/2026, không chạy lại; giữ làm hồ sơ từng lệnh và cách lùi lại |
| [Product Operating Model](../product/README.md) | Cách AI phát triển sản phẩm, nguồn chính thức, discovery, delivery và validation |
| [Roadmap](roadmap.md) | Các mốc của sổ nợ và trạng thái từng mảng khác trên web |
| [Dựng lại `hao`](rebuild-hao.md) | Dựng lại máy từ bản sao lưu; mất bao nhiêu dữ liệu và bao lâu, theo số đo diễn tập |
| [Ghi tạm khi web dừng](ghi-tam-khi-web-dung.md) | Web không vào được thì người nhập ghi gì, vào đâu; web chạy lại thì nhập lại và tìm phần mất (GHI-TAM-01) |
| [Nghiệp vụ](business-rules.md) | Quy tắc đã xác nhận và bất biến |
| [Quyết định](decisions.md) | Phạm vi được chốt và gate còn mở |
| [Kiến trúc](architecture.md) | Đường đọc/test hiện có, ranh giới thiết kế nháp |
| [Nguồn và phiên bản](source-register.md) | Truy nguyên bản tóm tắt tới hồ sơ gốc theo hash |
| [Phát triển](development.md) | Checkout chính, thay đổi, review và đồng bộ |
| [Kiểm chứng](verification.md) | Kết quả thực chạy và giới hạn |
| [Spec](../specs/README.md) | Thay đổi cụ thể và tiêu chí nghiệm thu |
| [Định dạng báo cáo M1](m1-report-format.md) | Count evidence và quy tắc phân biệt NULL với 0 |
| [Gói deploy và rollback M1](m1-deploy-rollback.md) | Lịch sử: gói runtime theo allowlist, preflight chỉ đọc và rollback; đã áp dụng trên `hao` tại `c439d13`. Công cụ và viewer đã xóa khỏi repo 18/11/2026 |
| [Đề xuất ACL M1](m1-acl-proposal.md) | Cấp quyền đọc năm view cho viewer, thu hồi membership maker; đã áp dụng trong đợt M1, giữ hồ sơ ngoài Git |
| [Runbook triển khai V7](v7-deploy-runbook.md) | Cài và triển khai từng phần trên `hao` (migration, timer, sao lưu, cảnh báo), mỗi mục ghi trạng thái; có 7 bước ngày 1/12/2026 |
| [Checklist chạy song song](song-song-checklist.md) | Lịch sử: điều kiện bắt đầu chạy song song Sheet–web (song song tính từ 1/11; từ 25/11 web là sổ chính thức theo `WEB-CHINH-01`) |
| [Checklist chuyển hẳn](chuyen-han-checklist.md) | Việc phải kiểm và phải làm trước khi bỏ Sheet sổ nợ, số đo từng lượt audit chỉ đọc, việc chủ sổ phải quyết (ĐỀ XUẤT) |
| [Bài làm thử trên web](bai-thu-nhap-web.md) | Bài người nhập đi thử từng đường nhập trên `hao` trước 1/12/2026 (WEB-CHINH-01), bảng kết quả (ĐỀ XUẤT) |
| [Đo việc trên Sổ khách](do-viec-so-khach.md) | Người nhập làm cùng sáu việc trên bản cũ và bản mới bằng số bịa: cách nhờ, cách đọc kết quả, kết quả 23/12 của bản mới |
| [Đối soát cuối ngày](doi-soat-cuoi-ngay.md) | Các bước người nhập chạy mỗi cuối ngày khi chạy song song |
| [Hướng dẫn UX/UI](ux-guidelines.md) | Nguồn chung cho Claude và Codex: quy trình 10 bước, phản biện trước khi sửa, chuẩn đo, cổng kiểm bốn mức, sáu câu bàn giao |
| [Tra luật giao diện theo khối](ux-tra-cuu.md) | Từng khối của Sổ khách đang theo quyết định nào, phần nào chưa có trên web, số dòng phải thấy |
| [Nguyên tắc thiết kế](design-principles.md) | Mười hai câu trước khi vẽ, chọn số đo, mười ba nguyên tắc có chỗ dùng và chỗ không dùng, tự phản biện từ sáu góc nhìn, khi nào dừng vá; ĐỀ XUẤT 22/12/2026 |
| [Kiểm thử đối kháng](kiem-thu-doi-khang.md) | Đáp án của ca thử lấy từ đâu, mười cách tìm lỗi, bộ ô tiền tối thiểu, khi nào một lỗi cấy được tính là bị bắt, bốn loại ngưỡng; ĐỀ XUẤT 22/12/2026 |
| [Sổ bài học thiết kế](design-lessons.md) | Các loại sai đã gặp (`BH-…`), nguyên nhân, cách chặn theo thứ tự ưu tiên, màn khác có nguy cơ |
| [Bộ đề đánh giá thiết kế](design-evaluation.md) | Mười sáu tình huống thử một AI trước khi giao màn thật; [hướng dẫn chấm](design-evaluation-cham.md) ở file riêng |
| [Audit UX/UI và hành trình người dùng](ux-audit-2026-10-31.md) | Phát hiện P0/P1/P2 trên sáu trang, kiến trúc đề xuất (sổ khách một tháng đang làm, hộp thư việc, từ điển giao diện, token), lộ trình ba đợt; ĐỀ XUẤT 31/10/2026 |
| [Audit màn Sổ khách 25/11](ux-audit-so-khach-2026-11-25.md) | Danh sách việc sửa `SK-…` (2 Chặn, 13 Nên sửa, 8 Gợi ý) đo trên `hao`, dấu hiệu "trông như AI", số đo `lint:tok`, tiêu chí xong và đợt PR; ĐỀ XUẤT |
| [Nền UX · bước 01: người dùng và mục tiêu](ux-nen-nguoi-dung.md) | Ai dùng web thật (số liệu `hao`), khối lượng nghiệp vụ, câu trả lời của người dùng, mục tiêu đo được M1–M5, việc của từng vai; nền cho mọi thay đổi UX từ 1/11/2026 |
| [UX bước 02: đường đi của dữ liệu và các màn](ux-luong-du-lieu.md) | Bốn hàng chờ đo trên cả 236 sổ, chặng nào máy làm, chặng nào người quyết, giữ/gộp/bỏ từng màn, câu hỏi Q1–Q3; ĐỀ XUẤT 1/11/2026 |
| [UX bước 03: luồng thao tác](ux-buoc-03-luong-thao-tac.md) | Hộp ngoại lệ của người nhập, danh sách máy đã tự làm, số tin được cho sếp/người đòi nợ; trạng thái, chỗ máy chặn sai, dữ liệu cần thêm, giai đoạn P1–P3, câu hỏi Q4–Q5; ĐỀ XUẤT 1/11/2026 |
| [Đội xe: bản đồ dữ liệu và kiến trúc](doi-xe-kien-truc-du-lieu.md) | ĐỀ XUẤT 19/11/2026: kiểm kê 10 nguồn dữ liệu nhà xe, 8 loại sự việc và 5 danh mục, mối liên hệ, dấu vết Sheet trong bản đang chạy, thứ tự 5 khối và việc cần người dùng chốt |

Ưu tiên quyết định người dùng có phạm vi rõ hơn đề xuất cũ; code/fixture không tự duyệt chính sách. Hồ sơ này tóm tắt phần được phép chia sẻ từ bằng chứng gốc giữ ngoài repo. Không sao chép bảng khách, số dư từng khách, ID Sheet hoặc chứng từ. Từ mốc chuyển quy trình, thay đổi mới ghi ở repo; hồ sơ gốc là chứng cứ lịch sử, không là bản tài liệu sống thứ hai.
