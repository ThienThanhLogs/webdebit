# THEO-DOI-01: màn Theo dõi việc cho sếp

Trạng thái: ĐÃ CHỐT (người dùng, 3/12/2026, chat). Quyết định: [`docs/decisions/theo-doi-01.md`](../docs/decisions/theo-doi-01.md).

## Người dùng và luồng (bước 1, bắt buộc với frontend)

- **Sếp** (vai quản lý, không làm kỹ thuật): mở Quản trị → thẻ **Theo dõi việc**, vài lần mỗi tuần. Câu hỏi theo thứ tự: có gì
  cần tôi quyết không → đang làm gì → sắp làm gì, cái gì đang dừng → tuần này đã lên web những gì.
- **Người làm** (vai quản lý): như sếp, thêm hoặc kéo thẻ khi cần; thường không phải gõ vì Claude gõ hộ.
- **Claude** (phiên làm việc trên PC của người làm): nhận việc đáng kể thì thêm thẻ bằng lời thường qua
  `cong-no-web-handoff/tools/the_viec.py`; mở PR thì gắn số PR vào thẻ. Không ghi tên khách, số tiền, số container lên thẻ.
- Luồng: mở màn → thấy dải **Cần sếp quyết** (chỉ khi có), dưới là 4 cột **Sắp làm · Đang làm · Tạm dừng · Đã lên web**.
  Bấm thẻ mở hộp sửa (tên, mảng, cột, số PR, ghi chú, lịch sử). Kéo thẻ sang cột hoặc dải khác để đổi trạng thái. Nút
  **+ Thêm việc** mở hộp trống. Việc đã lên web quá 14 ngày ẩn sau một nút; chi tiết đầy đủ ở Nhật ký.
- Bị chặn: login vai người dùng (người nhập sổ) không thấy màn, máy chủ trả 403 như mọi trang quản lý (`QUYEN-01`).

## Đầu ra

Một màn quản lý trên `hao` (`/theo-doi-viec.html`, thẻ "Theo dõi việc" trong dải Quản trị, trước "Nhật ký"). Thẻ có số PR tự
sang **Đang làm** khi PR mở và sang **Đã lên web** khi PR merge, trong vòng khoảng 5 phút. PR đang mở chưa có thẻ hiện ở cuối
cột Đang làm (PR nháp ở cuối cột Tạm dừng) với nút **Tạo thẻ**, để không việc nào bị giấu.

## Đối chiếu dữ liệu và code hiện có (bước 2, bắt buộc với frontend)

- PR đã merge: đã có trong bộ nhớ Nhật ký (`v7_nhat_ky.journal().state`: `prs` có giờ merge, `skip` là PR không đếm nhưng
  cũng đã merge). Không hỏi GitHub lần hai cho phần này.
- PR đang mở: chưa có ở đâu. Thêm một lượt `GET /repos/ThienThanhLogs/webdebit/pulls?state=open&per_page=100` mỗi 5 phút, có
  ETag (304 không tốn lượt GitHub). Bỏ PR bot nâng thư viện theo mẫu `NOISE` của Nhật ký.
- Mảng: dùng đúng 6 mảng và 6 màu của Nhật ký (`so-khach, quan-ly, may, gia, an-toan, doi-xe`) để hai màn khớp nhau.
- Tên người trong lịch sử thẻ: `v7_presence.display_name(login, PRESENCE.names())` như Đội xe.
- Lưu: `WEBDEBIT_NHAT_KY_DIR/theo-doi.json` (thư mục Nhật ký đã có quyền ghi trên `hao`, drop-in `ReadWritePaths`), ghi tạm rồi
  đổi tên, mode 600. Không đụng DB, không đụng tiền.

## Giao tiếp frontend–backend (bước 5, khi có)

- `GET /api/v7/admin/viec` (không tham số) → `{cards: [...], open_prs: [{n, t, draft}], checked_at, error}`. Mỗi thẻ:
  `{id, title, note, col, lane, prs: [{n, state}], created, updated, done_at, log: [[giây, tên, câu]]}`; `col` là một trong
  `quyet, sap, dang, dung, xong`; `state` là `open | draft | merged | unknown`.
- `POST /api/v7/admin/viec` thân JSON:
  - `{op: "add", title, note?, col?, lane?, prs?}`; `{op: "edit", id, title?, note?, lane?, prs?, col?}`;
    `{op: "move", id, col}`; `{op: "delete", id}`. Trả lại cả bảng như GET (thêm `id` của thẻ vừa thêm).
  - Sai dữ liệu: 422 `INVALID_REQUEST` "Dữ liệu gửi không hợp lệ."; không thấy thẻ: 404 `CARD_NOT_FOUND` "Không thấy việc này,
    có thể người khác vừa xóa. Tải lại trang."; giới hạn: tên ≤ 160 ký tự, ghi chú ≤ 2000, tối đa 10 PR, tối đa 500 thẻ.
- Cả hai nằm dưới `/api/v7/admin` nên `v7_role` đã chặn người không phải quản lý (403).
- Công cụ `tools/the_viec.py` gọi đúng hai đường trên qua Tailscale Serve (URL lấy từ biến `WEBDEBIT_WEB_URL`, ngoài repo), gửi
  `Origin` bằng chính URL đó như trình duyệt; danh tính là login Tailscale của máy chạy lệnh.

## Nguồn quyết định

- [`THEO-DOI-01`](../docs/decisions/theo-doi-01.md); quyền theo [`QUYEN-01`](../docs/decisions/quyen-01.md),
  [`QUYEN-02`](../docs/decisions/quyen-02.md); nguồn PR merge dùng chung với [`NHAT-KY-01`](../docs/decisions/nhat-ky-01.md).

## Hành vi và bất biến

- Thẻ tự chuyển chỉ khi trạng thái PR **đổi** (lưu `auto` là trạng thái suy ra lần trước). Người kéo tay thì thẻ đứng yên ở đó
  cho tới lần PR đổi tiếp.
- Thêm thẻ không nói cột: có PR suy ra được thì vào cột đó, không thì `sap`. Sửa số PR mà không đổi cột: thẻ đi theo PR ngay
  (gắn PR đang mở vào việc Sắp làm thì sang Đang làm). Nói cột rõ (hộp sửa luôn gửi cột) và khác cột hiện tại thì theo người.
- Suy ra: có PR nào đang mở (kể cả nháp) → `dang`; mọi PR đã merge → `xong` (ngày xong là giờ merge muộn nhất); còn lại
  (PR đóng không merge, PR chưa thấy) → không đổi.
- Kéo tay sang `xong` thì ngày xong là lúc kéo; kéo ra khỏi `xong` thì xóa ngày xong.
- Hỏi GitHub hỏng thì đầu màn thay giờ hỏi bằng câu thường: hết lượt (403/429) "GitHub tạm hết lượt hỏi, máy tự hỏi lại sau
  HH:MM" theo giờ GitHub đặt lại lượt (chưa tới giờ đó thì không hỏi); lỗi khác báo mã lỗi hoặc chưa tới được. Thẻ vẫn xem, sửa
  được; chỉ việc tự chạy theo PR bị chậm. GitHub không token cho 60 lượt/giờ cho cả địa chỉ IP, dùng chung với Nhật ký;
  có `WEBDEBIT_GITHUB_TOKEN_FILE` (file chỉ chủ đọc được) thì gửi `Authorization: Bearer`, 5.000 lượt/giờ.
- Mỗi thay đổi ghi vào lịch sử thẻ: lúc, login, câu ngắn; giữ 20 dòng gần nhất.
- Không có đường ghi tiền, không đọc DB.

## Tiêu chí nghiệm thu

- `tests/test_v7_theo_doi.py`: thêm/sửa/kéo/xóa và kiểm dữ liệu; tự chuyển khi PR mở rồi merge; kéo tay không bị kéo ngược
  khi PR chưa đổi; PR nháp chưa có thẻ nằm ở `open_prs` với `draft`; ETag 304 không đổi gì; route GET/POST và trang được
  phục vụ; người không phải quản lý bị 403.
- `preview/test-theo-doi-browser.js` (API giả): dải Cần sếp quyết chỉ hiện khi có thẻ; 4 cột đúng số; thêm thẻ gửi POST đúng
  thân; kéo thẻ sang cột gửi `move`; PR chưa có thẻ có nút Tạo thẻ điền sẵn; việc xong cũ ẩn sau nút; thẻ Theo dõi việc sáng
  trong dải Quản trị; không cuộn ngang ở 1280 và 390.
- Trên `hao` sau triển khai: `GET /api/v7/admin/viec` trả 200, `theo-doi.json` được tạo sau lệnh ghi đầu tiên, thẻ có PR
  đang mở hiện ở Đang làm.
