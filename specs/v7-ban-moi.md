# Báo tab chạy giao diện cũ và kiểm sau deploy (BAN-MOI-01)

Trạng thái: ĐÃ CHỐT, ĐÃ TRIỂN KHAI trên `hao` 8/12/2026 (#904, [nhật ký](../docs/deploys/2026-12-08-ban-moi.md)). Người dùng hỏi 8/12/2026 "có nâng cấp gì để tránh ảnh hưởng và có flow cập nhật ổn định hơn ko". Claude đề
xuất bốn mục, người dùng chọn "Làm mục 1 và 2" cùng ngày. Cách làm do Claude chọn theo [`CLAUDE-ALL-01`](../docs/decisions/claude-all-01.md).
Phạm vi: vòng đời bản giao diện trong trình duyệt và bước kiểm sau deploy trên `hao`. Không đổi SQL, luật tiền hay thân JSON.

## Người dùng và luồng

Người nhập và quản lý mở web cả ngày, còn `main` merge nhiều lần trong ngày. Mỗi lượt `Deploy hao` thay mã trên máy chủ, nhưng tab
mở từ sáng vẫn chạy HTML/JS cũ tới khi người dùng tải lại. Từ [`KHOI-DONG-LAI-01`](v7-api-khoi-dong-lai.md) lúc API khởi động lại
không còn lỗi, nên người dùng không có dấu hiệu nào để biết mình đang dùng bản cũ.

1. Mục 1: sau một lượt deploy đổi giao diện, trong vòng chừng 10 giây (nhịp "ai đang xem"), hoặc ở lần gọi máy chủ kế tiếp với trang
   không có nhịp đó, tab cũ hiện băng nhỏ ở góc dưới bên trái: "Web vừa có bản mới. Lưu việc đang làm rồi tải lại trang.", nút
   **Tải lại trang** và nút × (Để sau). Trang không tự tải lại vì có thể mất chữ đang gõ. Băng không lấy tiêu điểm. Bấm × thì băng
   ẩn tới khi có bản mới nữa. Lượt deploy chỉ đổi mã Python thì không có băng, vì giao diện của tab vẫn đúng.
2. Mục 2: sau khi kiểm sống đạt, script deploy đọc thử file giao diện và các đường đọc chính như trang gọi. Có bước lỗi thì
   quay lại bản cũ, như khi kiểm sống lỗi. Người dùng không thấy gì; lượt deploy hỏng không còn nằm lại trên `hao`.
3. Mục 3 (thêm cùng ngày 8/12/2026): người dùng muốn web vận hành chuẩn ngành hơn; trong đợt rà đó Claude được giao thêm bất biến
   sổ vào bước đọc thử. Bản mới đọc được mà số sai (danh sách khách thiếu, mở sổ này ra sổ khác, tổng nợ không khớp) cũng quay lại.
   Phép so và ngưỡng do Claude đặt theo [`CLAUDE-ALL-01`](../docs/decisions/claude-all-01.md).

## Thiết kế

**Mã bản giao diện** (`web/v7_ban_web.py`): 12 ký tự đầu SHA-256 của mọi file trang mà API phục vụ (`ASSETS`: HTML, JS, CSS mà các
trang gọi), tính một lần lúc tiến trình khởi động. API gắn mã vào `<html data-ban="…">` lúc trả trang (cùng chỗ gắn `data-role`
của `QUYEN-01`, ETag theo nội dung nên đổi mã là đổi ETag) và header `X-Ban-Web` vào mọi phản hồi (`Handler.end_headers`).

**Băng** (`preview/ban-moi.js`, `ban-moi.css`): nạp ngay sau `cong-no-net.js` trên 18 trang có menu chung và trong gói Sổ khách.
File bọc `fetch` một lần: phản hồi nào mang mã khác `data-ban` của trang thì hiện băng. Không gửi thêm yêu cầu nào. Trang không có
`data-ban` (bản thử, file tĩnh, máy chủ cũ) thì file không làm gì. Băng theo mẫu thông báo nổi của sổ (`THONG-BAO-01`): cùng góc,
cùng cỡ chữ 15px, nền `--accent-soft`, nút chính `--accent-ink`. Băng nằm dưới thông báo, hộp và ngăn kéo (z-index 40), nên tin về
việc vừa làm luôn được thấy trước.

**Kiểm sau deploy** (`web/v7_kiem_sau_deploy.py`, `GET /healthz/sau-deploy`): cùng luật chỉ-loopback với `/healthz`, chỉ đọc. Các
bước: có mã bản giao diện; mọi file trong `ASSETS` đọc được; `GET /api/v7/customers`, `/api/v7/dashboard`, sổ của khách đầu danh
sách, `/api/v7/todo-badge`, gọi qua đúng `handle()` của trang với vai quản lý và login riêng `kiem-sau-deploy`. Bước lỗi không chặn
bước sau. Đạt hết thì 200, không thì 503. Thân trả lời chỉ có tên bước và tên lỗi; chi tiết ghi vào journal của dịch vụ (dòng
`BAN-MOI-01`), vì log `Deploy hao` của repo public ai cũng đọc được.

`scripts/deploy/hao-release.sh`: sau `wait_alive`, `checked` gọi `$HEALTHZ_URL/sau-deploy` tối đa ba lần, mỗi lần cách 5 giây, hạn
60 giây một lần (mục 2 đặt 120 giây; đo nguội trên `hao` khoảng 2 giây, hạn dài chỉ kéo dài lúc bản hỏng còn chạy). Không đạt thì
quay lại bản cũ. Bản cũ chỉ phải kiểm sống, vì bản cũ có thể chưa có đường này.

**Bất biến sổ (mục 3).** Đối chiếu trên chính các trả lời đã đọc, nên không thêm câu SQL nào ngoài `GET /api/v7/dashboard/debt`:

- Có ít nhất một sổ đang dùng (có số dư đầu); số đó không ít hơn lượt đạt trước quá một phần mười (và quá 5 sổ).
- Thẻ Tổng nợ (`dashboard.receivable`), bảng hạn trả (`receivable_vnd`) và cộng `outstanding_vnd` từng sổ còn nợ ra cùng một số,
  cùng số sổ.
- Sổ mẫu (sổ còn nợ đầu tiên theo danh sách, không lấy sổ lưu trữ) trả đúng mã đã hỏi và qua phép tự kiểm từng sổ của bản xuất cả
  sổ (`v7_book_export_check.check_book`): khớp số Tổng quan, cộng các tháng bằng nợ còn lại, phiếu thu chia đủ.

Mốc số sổ do script giữ (`<RELEASES_DIR>/.so-dang-dung`) và gửi lên ở `?so_truoc=`: API vẫn chỉ đọc, không cần thư mục ghi. Mã từng
chỗ hỏng, cách xử lý khi đỏ vì dữ liệu: [hao-auto-deploy](../docs/hao-auto-deploy.md#kiểm-sau-deploy-đọc-thử-và-bất-biến-sổ).
Lệnh ghi chen giữa hai lần đọc có thể làm số lệch tạm; lần thử sau đọc lại cả lượt.

## Không làm

- Tự tải lại trang, hay chặn thao tác ở tab cũ: có thể mất chữ đang gõ. Máy chủ vẫn là nơi chặn ghi sai (phiên bản sổ, khóa tháng).
- Chạy song song hai bản (blue-green): `KHOI-DONG-LAI-01` đã làm lượt restart chỉ chờ 1–2 giây.
- Gom deploy ra ngoài giờ: chậm sửa lỗi mà không được gì thêm.

## Tiêu chí nghiệm thu

- [x] `tests/test_v7_ban_moi.py`: mã theo nội dung, không theo thứ tự; bỏ file thiếu; không file nào thì tắt; gắn `data-ban` cùng
  `data-role`; trang phục vụ mang mã của tiến trình, JS giữ nguyên; trang có menu nạp `ban-moi.js` ngay sau `cong-no-net.js`, gói
  Sổ khách cũng vậy; HTTP `/healthz/sau-deploy` chỉ loopback, đọc bằng vai quản lý, header `X-Ban-Web` có cả trên trả lời 403.
- [x] `tests/test_v7_kiem_sau_deploy.py`: bước kiểm đúng thứ tự, chọn sổ mẫu, lỗi một bước vẫn chạy bước sau, 503 kèm mã; từng bất
  biến đỏ đúng mã; trả lời không mang tên khách, số tiền, mã sổ.
- [x] `tools/test_pg_v7_xuat_so.py` (PostgreSQL dùng một lần, qua `handle()` thật): sổ sạch đạt đủ mười bước; số sổ tụt,
  `get_dashboard` hay `get_ledger` bị làm sai thì đỏ đúng mã.
- [x] Chạy thử chỉ đọc trên sổ thật của `hao` trước khi merge (8/12/2026): lượt kiểm đạt, soát mọi sổ đang dùng không sổ nào lệch.
- [x] `tests/test_v7_api_healthz.py`: khối đổi bản chạy `checked` chỉ cho bản mới; đọc thử lỗi thì quay lại, bản cũ không bị đọc
  thử; kiểm sống lỗi thì không đọc thử; script thật (Linux, Docker) gọi đọc thử ba lần rồi quay lại, chỉ in mã, giữ mốc số sổ cũ;
  lượt đạt ghi mốc mới; `checked` thật với curl thật đọc trả lời thật của API.
- [x] `preview/test-ban-moi-browser.js` (trang thật Loại phụ phí, dữ liệu giả): cùng mã thì không có băng; đổi mã thì băng hiện
  trong khung 1265×560, không đè menu, nút cao từ 40px, không lấy tiêu điểm, không cuộn ngang; Để sau ẩn tới mã kế; Tải lại trang
  lấy trang mới và hết băng; trang không có mã hay phản hồi không có header thì không báo.
- [x] Trên `hao` sau khi merge (8/12/2026): lượt `Deploy hao` xanh; `curl` loopback `/healthz/sau-deploy` trả 200, sáu bước đạt
  trong 1,7 giây; header `X-Ban-Web` có trên phản hồi.
- [x] Cài lại `hao-release.sh` từ `main` trên `hao` sau khi release có đường kiểm đã chạy (SHA-256 khớp, sao lưu bản cũ).
- [ ] Lượt `Deploy hao` đầu tiên qua bước đọc thử (merge kế có đổi mã app) xanh.
- [ ] Tab mở sau #904 hiện băng khi có lượt deploy kế đổi giao diện.

## Hoàn tác

Revert PR. Muốn bỏ riêng bước đọc thử mà giữ băng: đặt `CHECK_URL` trong `/etc/webdebit-deploy.conf` trỏ về `/healthz`, hoặc cài lại
bản script cũ (`/srv/backups/deploy-script-…`).
