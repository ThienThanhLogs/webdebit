# THEO-DOI-01: màn Theo dõi việc cho sếp

Trạng thái: ĐÃ CHỐT (người dùng, 3/12/2026, chat). Quyết định: [`docs/decisions/theo-doi-01.md`](../docs/decisions/theo-doi-01.md).
Từ 4/12/2026 bảng cột là tab Bảng cột của trang ba tab: [`specs/theo-doi-02.md`](theo-doi-02.md).

## Người dùng và luồng (bước 1, bắt buộc với frontend)

- **Sếp** (vai quản lý, không làm kỹ thuật): mở Quản trị → thẻ **Theo dõi việc**, vài lần mỗi tuần. Câu hỏi theo thứ tự: có gì
  cần tôi quyết không → đang làm gì → sắp làm gì, cái gì đang dừng → tuần này đã lên web những gì.
- **Người làm** (vai quản lý): như sếp, thêm hoặc kéo thẻ khi cần; thường không phải gõ vì Claude gõ hộ.
- **Claude** (phiên làm việc trên PC của người làm): nhận việc đáng kể thì thêm thẻ bằng lời thường qua
  `cong-no-web-handoff/tools/the_viec.py`; mở PR thì gắn số PR vào thẻ. Không ghi tên khách, số tiền, số container lên thẻ.
- Luồng: mở màn → thấy dải **Cần sếp quyết** (chỉ khi có), dưới là 4 cột **Sắp làm · Đang làm · Tạm dừng · Đã lên web**.
  Bấm thẻ mở hộp sửa (tên, mảng, cột, số PR, ghi chú, lịch sử). Kéo thẻ sang cột hoặc dải khác để đổi trạng thái. Nút
  **+ Thêm việc** mở hộp trống. Việc đã lên web quá 14 ngày ẩn sau một nút; chi tiết đầy đủ ở Nhật ký.
- Giao diện bảng (người dùng chọn chiều 3/12/2026 qua hai lượt: chê bản đầu "nhìn cùi" → "Gọn kiểu Linear"; chê tiếp "màu
  còn chán, chữ còn technical" → "Cột màu theo trạng thái" và bỏ chữ kỹ thuật): mỗi cột một nền nhạt theo trạng thái (Sắp làm
  xám, Đang làm xanh dương, Tạm dừng cam, Đã lên web xanh lá), tên cột, biểu tượng và số đếm cùng sắc đậm; dải Cần sếp quyết
  đỏ nhạt. Màn rộng thì bảng cao vừa khung nhìn, mỗi cột tự cuộn, đầu cột dính. Thẻ: tên tối đa 2 dòng (đủ tên khi rê chuột
  và trong hộp sửa), dưới là một dòng nhỏ: **nhãn mảng có màu** · **số ngày ở cột** (từ dòng lịch sử "Thêm vào/Chuyển sang"
  gần nhất, theo ngày giờ Việt Nam; Đang làm từ 7 ngày đổi màu cảnh báo) · dấu có ghi chú. Mặt thẻ và đầu màn không có chữ kỹ
  thuật: không số PR (chỉ trong hộp sửa, ô "Số PR"), không chữ GitHub (đầu màn "Cập nhật HH:MM"). Đã lên web xếp theo ngày xong
  với dòng nhóm Hôm nay / Hôm qua / dd/mm. Lý do tạm dừng không in lên thẻ, vẫn ở ghi chú trong hộp sửa.
- Tên mảng nói theo lời người dùng, đổi cả ở Nhật ký cho khớp (3/12/2026): Sổ khách · Báo cáo & theo dõi · Tự động hóa · Giá &
  debit note · Ổn định & bảo mật · Đội xe. Mã mảng giữ nguyên. Từ 4/12/2026 thay bằng năm khu theo màn trên menu
  ([`THEO-DOI-02`](theo-doi-02.md) điểm 8).
- Bị chặn: login vai người dùng (người nhập sổ) không thấy màn, máy chủ trả 403 như mọi trang quản lý (`QUYEN-01`).

## Mở thẻ xem như một PR gọn (bổ sung tối 3/12/2026, quyết định mục 9)

Người dùng gửi bài về cách viết PR khi làm với AI và chọn: "Bản thử trên hao", "Dữ liệu giả", "Trang xem kiểu PR", "Đọc từ PR".

- **Bấm thẻ** mở hộp **xem** (không phải form): tên; dưới tên là chip cột, nhãn mảng, số ngày ở cột; **một dòng mô tả** lời
  thường; ghi chú (nếu có); bảng **Trước | Sau** hai ảnh cạnh nhau (chỉ có một ảnh thì một ô; bấm ảnh mở cỡ thật ở tab mới);
  nút **Bấm thử** (mở bản thử ở tab mới) và, khi việc đã lên web và có trang, **Xem trên web**; khối **Chi tiết kỹ thuật**
  đóng sẵn (số PR kèm trạng thái và link GitHub, rồi phần chữ kỹ thuật); khối **Lịch sử** đóng sẵn. Chân hộp: Đóng · **Sửa**
  (ra form như trước, thêm ô "Mô tả một dòng"; Xóa việc vẫn ở form). "+ Thêm việc" vào thẳng form.
- Mặt thẻ thêm một dấu nhỏ "Có ảnh/bản thử" cạnh dấu ghi chú; vẫn không chữ kỹ thuật.
- **Chi tiết kỹ thuật**: chữ do người hoặc Claude gõ (`tech`); để trống thì máy ghép nội dung các PR của thẻ (mỗi PR tối đa
  6.000 ký tự). Vẽ an toàn bằng `textContent`: dòng `#`/`##` thành tiêu đề nhỏ, `- `/`* ` thành gạch đầu dòng, `` `mã` `` thành
  chữ mã; thẻ HTML trong nội dung PR hiện nguyên chữ, không chạy.
- **Ảnh và bản thử** do phiên Claude đưa lên qua `the_viec.py tep`; màn chỉ hiện, không có nút tải lên.
  - Ảnh png/jpeg/webp tối đa 3 MB; bản thử là một file HTML tự chứa tối đa 5 MB.
  - Lưu ở `WEBDEBIT_NHAT_KY_DIR/theo-doi-tep/<mã việc>/` (mode 600), xóa việc thì xóa thư mục.
  - Ảnh chụp trên máy chủ giả, không chụp sổ thật.
- **Bản thử** dựng bằng `preview/ban-thu.js`. Công cụ đọc trang thật trong `preview/` (hoặc bản của một nhánh git, để chụp
  "Trước"), nhúng CSS/JS vào một file. Chèn trước mọi script một lớp giả:
  - `fetch` tới `/api/` trả từ file dữ liệu giả của bản thử, không ra mạng;
  - `EventSource`, `sendBeacon` và bộ nhớ trình duyệt giả trong RAM;
  - link sang trang khác chỉ báo "Bản thử chỉ có trang này";
  - nhãn nổi "Bản thử · dữ liệu giả".

  Dữ liệu giả mỗi trang ở `preview/ban-thu-du-lieu/<trang>.js`. Cùng công cụ chụp ảnh `--anh` (Chromium không giao diện).
- **Máy chủ phục vụ bản thử trong hộp cát**:
  - CSP `sandbox allow-scripts allow-forms allow-modals` (nguồn mờ, không đọc cookie hay bộ nhớ của web thật);
  - `connect-src 'none'`, `form-action 'none'`, `frame-ancestors 'none'`.

  Nên bản thử không gọi được API sổ thật dù chạy trong trình duyệt của quản lý.
- **Thẻ máy thêm**: lượt Claude viết lại tên trả thêm `mo_ta` (một câu ≤ khoảng 25 chữ, cùng luật chữ như tên); thẻ máy thêm
  chưa có mô tả thì được hỏi kể cả khi tên đã viết lại, tên người đã sửa thì giữ. Lời hỏi kèm 600 ký tự đầu nội dung PR.
- **Nội dung PR**: máy giữ nội dung các PR đang gắn thẻ (`bodies`, mỗi PR tối đa 6.000 ký tự). PR đang mở cập nhật theo danh
  sách PR mở; PR chưa có nội dung thì hỏi `GET /pulls/<số>` tối đa 10 PR mỗi nhịp, PR mới nhất trước; PR không còn gắn thẻ nào thì bỏ khỏi bộ nhớ.

## Đầu ra

Một màn quản lý trên `hao` (`/theo-doi-viec.html`, thẻ "Theo dõi việc" trong dải Quản trị, trước "Nhật ký"). Thẻ có số PR tự
sang **Đang làm** khi PR mở và sang **Đã lên web** khi PR merge, trong vòng khoảng 5 phút. PR chưa gắn việc nào thì máy tự
thêm thẻ, tự xếp mảng và Claude viết lại tên bằng lời thường (bổ sung chiều 3/12/2026, xem "Máy tự thêm việc"), để không việc
nào bị giấu và người dùng không phải gõ.

## Đối chiếu dữ liệu và code hiện có (bước 2, bắt buộc với frontend)

- PR đã merge: đã có trong bộ nhớ Nhật ký (`v7_nhat_ky.journal().state`: `prs` có giờ merge, `skip` là PR không đếm nhưng
  cũng đã merge). Không hỏi GitHub lần hai cho phần này.
- PR đang mở: chưa có ở đâu. Thêm một lượt `GET /repos/ThienThanhLogs/webdebit/pulls?state=open&per_page=100` mỗi 5 phút, có
  ETag (304 không tốn lượt GitHub). Bỏ PR bot nâng thư viện theo mẫu `NOISE` của Nhật ký.
- Mảng: dùng đúng 6 mảng và 6 màu của Nhật ký (`so-khach, quan-ly, may, gia, an-toan, doi-xe`) để hai màn khớp nhau. Từ
  4/12/2026 là năm khu `so-khach, bao-cao, doi-xe, quan-tri, he-thong` ([`THEO-DOI-02`](theo-doi-02.md) điểm 8).
- Tên người trong lịch sử thẻ: `v7_presence.display_name(login, PRESENCE.names())` như Đội xe.
- Lưu: `WEBDEBIT_NHAT_KY_DIR/theo-doi.json` (thư mục Nhật ký đã có quyền ghi trên `hao`, drop-in `ReadWritePaths`), ghi tạm rồi
  đổi tên, mode 600. Không đụng DB, không đụng tiền.

## Giao tiếp frontend–backend (bước 5, khi có)

- `GET /api/v7/admin/viec` (không tham số) → `{cards: [...], checked_at, error}` (bỏ `open_prs` từ 3/12/2026 chiều: PR chưa có
  việc đã thành thẻ máy thêm). Mỗi thẻ:
  `{id, title, note, col, lane, prs: [{n, state}], created, updated, done_at, log: [[giây, tên, câu]]}`; `col` là một trong
  `quyet, sap, dang, dung, xong`; `state` là `open | draft | merged | unknown`.
- `POST /api/v7/admin/viec` thân JSON:
  - `{op: "add", title, note?, col?, lane?, prs?}` (không có `lane` hoặc rỗng thì máy xếp theo luật mảng của Nhật ký);
    `{op: "edit", id, title?, note?, lane?, prs?, col?}`;
    `{op: "move", id, col}`; `{op: "delete", id}`. Trả lại cả bảng như GET (thêm `id` của thẻ vừa thêm).
  - Sai dữ liệu: 422 `INVALID_REQUEST` "Dữ liệu gửi không hợp lệ."; không thấy thẻ: 404 `CARD_NOT_FOUND` "Không thấy việc này,
    có thể người khác vừa xóa. Tải lại trang."; giới hạn: tên ≤ 160 ký tự, ghi chú ≤ 2000, tối đa 10 PR, tối đa 500 thẻ.
- Từ mục 9 (3/12/2026 tối), mỗi thẻ thêm:
  - `summary` (mô tả một dòng, ≤ 300 ký tự);
  - `tech` (chi tiết kỹ thuật: chữ người gõ, trống thì máy ghép từ nội dung PR);
  - `tech_auto` (true khi `tech` là máy ghép);
  - `page` (đường trang trên web, ví dụ `/so-khach-v7-live.html`, ≤ 200 ký tự);
  - `files` `{truoc?, sau?, "ban-thu"?: đường GET}`.

  Mỗi `prs[]` thêm `title`. `add`/`edit` nhận thêm `summary`, `tech` (≤ 12.000 ký tự), `page` (rỗng hoặc bắt đầu bằng một
  `/`, không `//`, không khoảng trắng).
- `POST /api/v7/admin/viec/tep` thân JSON `{id, slot, content_type, data_base64}`:
  - `slot` là `truoc | sau | ban-thu`;
  - `data_base64` rỗng là xóa;
  - ảnh kiểm chữ ký file như ảnh phiếu thu; bản thử phải là `text/html` UTF-8 bắt đầu bằng `<!doctype html`;
  - trần thân 8 MB; trả lại cả bảng.
- `GET /api/v7/admin/viec/tep/<mã việc>/<slot>?v=<số>` trả file:
  - ảnh: `private, max-age=86400` (đổi ảnh thì `v` đổi);
  - bản thử: HTML với CSP hộp cát ở trên;
  - không có: 404 `FILE_NOT_FOUND`.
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
- Hỏi GitHub hỏng thì đầu màn thay giờ cập nhật bằng câu thường, không chữ GitHub: hết lượt (403/429) "Tạm chưa cập nhật được
  tiến độ, máy tự thử lại lúc HH:MM" theo giờ GitHub đặt lại lượt (chưa tới giờ đó thì không hỏi); lỗi khác "Tạm chưa cập nhật
  được tiến độ (lỗi NNN), …" hoặc "Chưa kết nối được để cập nhật tiến độ, …". Thẻ vẫn xem, sửa
  được; chỉ việc tự chạy theo PR bị chậm. GitHub không token cho 60 lượt/giờ cho cả địa chỉ IP, dùng chung với Nhật ký;
  có `WEBDEBIT_GITHUB_TOKEN_FILE` (file chỉ chủ đọc được) thì gửi `Authorization: Bearer`, 5.000 lượt/giờ.
- Mỗi thay đổi ghi vào lịch sử thẻ: lúc, login, câu ngắn; giữ 20 dòng gần nhất.

## Máy tự thêm việc (người dùng chốt 3/12/2026 chiều: "Đang làm + đã lên từ 3/12")

Code: `web/v7_theo_doi_tu_them.py` (lớp trộn vào `Board`), chạy trong mỗi nhịp 5 phút sau khi đọc PR đang mở.

- PR chưa gắn việc nào và không thuộc mẫu `NOISE` của Nhật ký: PR đang mở → thẻ ở **Đang làm** (PR nháp → **Tạm dừng**); PR đã
  merge mà Nhật ký đếm là việc, merge từ ngày mở bảng `AUTO_SINCE = 2026-12-03` → thẻ ở **Đã lên web**, ngày xong là giờ merge.
  Việc trước ngày đó xem ở Nhật ký. Thẻ ghi lịch sử "Máy: Thêm vào <cột> theo PR", rồi chạy theo PR như mọi thẻ.
- Mảng: luật `lane_of` của Nhật ký trên tên PR. Tên tạm: tên PR bỏ mã trong ngoặc ("(GHI-CAU-BAO-01)", "(#739)").
- Tên lời thường: cùng key Claude với Nhật ký (`v7_nhat_ky.anthropic_key`, model mặc định Haiku 5.5), mỗi nhịp tối đa 20 thẻ; Claude
  trả tên ≤ khoảng 12 chữ, không số PR, mã, chữ kỹ thuật, không tên khách, số tiền, container, biển số; được chọn lại mảng.
  Câu trả lời bị khóa theo khuôn (structured outputs: `id` chỉ được là mã thẻ của lượt hỏi, `mang` là một mảng có sẵn); tên PR
  gửi đi đã bỏ mã trong ngoặc. Lý do: bản đầu chỉ dặn khuôn trong lời nhắc, hỏi 9 thẻ một lượt thì Claude lấy mã quyết định hay
  tên mảng làm khóa nên không thẻ nào được đổi tên (đo trên `hao` 3/12/2026). Không có key thì giữ tên tạm; lượt hỏi hỏng thì thẻ đó đợi 30 phút rồi hỏi lại. Người sửa tên thẻ thì máy không viết lại nữa.
- Gộp: thêm hoặc sửa một việc gắn PR (người trên màn, Claude qua `the_viec.py`) thì thẻ máy thêm chỉ chứa các PR đó tự bỏ.
- Xóa việc có PR thì các PR đó vào danh sách `dismissed` (giữ 500 số gần nhất): máy không thêm lại.
- Thẻ máy thêm vẫn tính trong giới hạn 500 thẻ; đầy thì máy thôi thêm.
- Không có đường ghi tiền, không đọc DB.

## Tiêu chí nghiệm thu

- `tests/test_v7_theo_doi.py`: thêm/sửa/kéo/xóa và kiểm dữ liệu; tự chuyển khi PR mở rồi merge; kéo tay không bị kéo ngược
  khi PR chưa đổi; máy thêm thẻ cho PR chưa có việc (bỏ PR bot, PR nhật ký triển khai, PR merge trước 3/12), nháp vào Tạm
  dừng; thẻ máy thêm tự bỏ khi PR được gắn vào việc khác; xóa thì không thêm lại; Claude viết lại tên trừ thẻ người đã đổi
  tên; thêm việc không chọn mảng thì máy xếp mảng; ETag 304 không đổi gì, không thêm trùng; route GET/POST và trang được
  phục vụ; người không phải quản lý bị 403.
- `preview/test-theo-doi-browser.js` (API giả): dải Cần sếp quyết chỉ hiện khi có thẻ; 4 cột đúng số; thêm thẻ gửi POST đúng
  thân; kéo thẻ sang cột gửi `move`; số PR không lên mặt thẻ mà ở hộp sửa; mỗi cột một nền màu; việc xong cũ ẩn sau nút; thẻ Theo dõi việc sáng
  trong dải Quản trị; không cuộn ngang ở 1280 và 390; thẻ có số ngày ở cột, số PR không kèm chữ trạng thái; Đã lên web có
  dòng nhóm theo ngày; ở 1280×560 trang không cuộn dọc, cột dài cuộn trong cột, đầu cột dính.
- Mục 9:
  - `tests/test_v7_theo_doi_tep.py`: tải lên, thay, xóa ảnh và bản thử; từ chối sai chữ ký, sai loại, quá cỡ, mã việc lạ;
    xóa việc thì xóa file; GET trả đúng loại và CSP hộp cát; người không phải quản lý bị 403. Chi tiết kỹ thuật ghép từ
    nội dung PR (mở từ danh sách, đã merge hỏi từng PR, tối đa 10 mỗi nhịp, mới nhất trước); người gõ `tech` thì máy không ghép; Claude
    viết `mo_ta` cho thẻ máy thêm.
  - `preview/test-theo-doi-browser.js`: bấm thẻ mở hộp xem (mô tả, hai ảnh Trước/Sau, Bấm thử mở tab mới, Chi tiết kỹ
    thuật đóng sẵn); "Sửa" ra form có ô mô tả và gửi `summary`.
  - `preview/test-ban-thu-browser.js`: dựng bản thử Theo dõi việc, chạy dưới đúng CSP hộp cát, thấy bảng từ dữ liệu giả,
    không có lượt mạng nào tới `/api/`.
- Trên `hao` sau triển khai: `GET /api/v7/admin/viec` trả 200, `theo-doi.json` được tạo sau lệnh ghi đầu tiên, thẻ có PR
  đang mở hiện ở Đang làm.
