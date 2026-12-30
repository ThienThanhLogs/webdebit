# WebDebit • Đề xuất, nợ kỹ thuật và vòng đo

**ĐỀ XUẤT ngày 29/12/2026, chưa ai duyệt.** Dựa trên file trong repo hôm đó, chưa kiểm web thật, PR hay thẻ. Trước khi làm mục nào, đọc lại nguồn vì trạng thái có thể đã đổi.

Cách xếp: sai tiền trước, rồi việc có hạn, rồi thao tác lặp có số đo. Mục chưa có số thì đo trước, không chấm điểm bằng cảm tính.

## Roadmap đề xuất

| # | Việc | Bằng chứng | Bước kế tiếp | Đo kết quả |
| --- | --- | --- | --- | --- |
| 1 | Giá lạ chờ ở ô | Gõ thiếu một số 0 chỉ bị hỏi 8,4% (thử trên 10.052 giá); câu hỏi lấy con trỏ làm giá sau rơi vào nhầm chuyến. Đang vào đợt chốt tháng 12, lúc giá gõ dồn. `webdebit:specs/v7-gia-la-cho-o.md` | Một phiên riêng review, chủ dự án gõ thử, theo đúng quy trình repo | Số giá lệch từ 5 lần và số bị sửa lại, hẹn sẵn 22/2/2027 |
| 2 | Xác nhận ngày VAT về 10% | Repo cần kế toán xác nhận trước 1/1/2027; máy không tự đổi. `webdebit:docs/deploys/2026-12-23-vat-tung-khoan.md` | Chủ dự án hỏi kế toán. Không cần code | Số sổ có mức VAT sai ở kỳ tháng 1 |
| 3 | Xem người nhập làm ba việc ở Báo cáo tháng | Đã lên web, chưa có kết quả dùng thật. `webdebit:product/initiatives/bct-001.md` | Quan sát ngày 31/12 theo bảng có sẵn | Đúng trong 10 giây; số lần phải mở trang khác |
| 4 | So chốt tháng 12 với tháng 11 | Đã có mốc tháng 11. `webdebit:product/initiatives/sk-001.md` | Đọc Lịch sử ngày 13/1/2027 | Giây giữa hai giá, số lần sửa giá, phiếu hủy |
| 5 | Giảm chuyến chưa có giá | Máy đã tự điền theo bảng giá (`webdebit:docs/decisions/bang-gia-06.md`). Chưa có đường cơ sở về số chuyến còn thiếu và tuổi của chúng (`webdebit:product/strategy.md`) | Đếm chuyến còn thiếu theo lý do: sổ chưa có bảng, bảng không khớp, tháng khóa. Rồi mới chọn cách tự động | Số chuyến thiếu giá, số ngày chờ |
| 6 | Gợi ý phiếu thu từ sao kê | Mới là giả thuyết: chưa đếm được bao nhiêu khoản bị sót. `webdebit:specs/sao-ke-ngan-hang.md` còn chờ cấp quyền | Đo số khoản sót trong một tháng trước khi chọn dịch vụ. Chỉ gợi ý, người nhập bấm ghi | Khoản tiền về chưa có phiếu, phiếu không thấy tiền |

Không đưa vào: các mảng repo ghi đang dừng (sổ tiền, thu chi tự sinh, Đội xe đợt 3, bot Zalo). Chúng chờ chủ dự án giao lại.

## Nợ kỹ thuật thấy được

| Nợ | Bằng chứng | Xử lý đề xuất |
| --- | --- | --- |
| 24 file được vượt trần chung 600 dòng, 5 file trần trên 1000 (có `so-khach-v7-model.js`, nơi tính tiền) | `webdebit:scripts/file-lines-baseline.json` | Tách khi có việc chạm tới, không mở đợt tách riêng |
| Luật kiến trúc soi theo dòng, sót script trong HTML và tên ô tiền khác mẫu | `webdebit:scripts/business-rules.js` | Thêm luật khi có lỗi thật lọt qua |
| Câu cũ trong tài liệu trái với luật mới | [Audit](../../docs/audit-phase-0.md), mục mâu thuẫn 5 và 6 | Một lượt sửa tài liệu nhỏ, khi được giao |
| Cảnh báo, nguồn điện `hao` và quyền quản trị dồn vào một người hoặc một máy | `webdebit:PLAN.md`, phần bàn giao vận hành | Chủ dự án chọn người giữ thứ hai |

## Vòng đo kết quả

1. **Trước khi làm:** ghi số hiện tại, cách đếm, kỳ đo và số lớn nhất chấp nhận được khi hỏng.
2. **Sau khi lên web:** hẹn ngày kiểm lại ngay trong hồ sơ của repo, đúng mẫu repo đang dùng.
3. **Tới hẹn:** đếm cùng cách, cùng nhóm người, cùng loại kỳ. Đề xuất giữ, sửa hoặc bỏ. Thiếu mẫu thì ghi là chưa kết luận.
4. **Học lại:** lỗi AI lặp lại ghi bằng `phan-hoi`. Bài học có nguồn ghi vào `knowledge/webdebit/`.

Ba số theo dõi cho mọi việc tự động hóa công nợ:

| Số | Cách đếm | Hiện có |
| --- | --- | --- |
| Thao tác của người nhập | Lần bấm và phím theo cùng kịch bản. `webdebit:docs/do-viec-so-khach.md` | Có cho sáu việc ở Sổ khách |
| Sai sót | Lần sửa hoặc hủy trong 10 phút, đã phân loại nguyên nhân | Có mốc tháng 11, chưa phân loại |
| Lần chủ phải kiểm lại | Lần chủ dự án trả bài hoặc tự dò lại số: `phan-hoi lam-lai` hoặc `sai-tien` | Chưa có, bắt đầu từ lượt dùng đầu |
