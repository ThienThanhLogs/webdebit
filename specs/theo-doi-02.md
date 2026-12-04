# THEO-DOI-02: Theo dõi việc gộp Nhật ký, tab Hôm nay, mức phức tạp

Trạng thái: ĐÃ CHỐT (người dùng, 4/12/2026, chat). Quyết định: [`docs/decisions/theo-doi-02.md`](../docs/decisions/theo-doi-02.md).
Nền: [`specs/theo-doi-01.md`](theo-doi-01.md) (bảng cột, thẻ, API `/api/v7/admin/viec`), [`specs/nhat-ky-01.md`](nhat-ky-01.md)
(luồng đọc PR đã merge, API `/api/v7/nhat-ky`).

## Người dùng và luồng (bước 1)

- **Sếp, người làm** (vai quản lý): mở Quản trị → thẻ **Theo dõi việc**, mỗi ngày. Câu hỏi theo thứ tự: hôm nay đã lên web
  những việc gì, nặng nhẹ ra sao → có gì cần tôi quyết, việc nào đang làm lâu → các ngày trước thế nào.
- Luồng: mở trang → tab **Hôm nay** (mặc định). Đầu trang: nút ‹ ngày › (mặc định hôm nay theo giờ Việt Nam, không qua được
  ngày mai), dải bốn số lớn: Lên web (số việc, số việc từng mức, mức không có việc thì không in) · Dòng code (+thêm −bỏ,
  tổng dòng, số file, số việc đổi dữ liệu sổ) · Giờ làm (cộng thời gian làm từng việc lên web trong ngày, chia theo khu) ·
  Chuỗi ngày (ngày liền có việc lên web, kỷ lục); dưới mỗi số một hình nhỏ: cột 7 ngày tới ngày đang chọn (số thay đổi,
  số dòng code), dải chia giờ làm theo khu, 14 chấm ngày có việc. Dưới dải tab, cột trái: Đang làm lúc này (đồng hồ chạy) → Dòng thời gian
  → Đã lên web; cột phải: Cần sếp quyết → Khối lượng → Đóng góp. Bấm một việc ở bất kỳ khối nào mở hộp xem kiểu PR của
  `THEO-DOI-01` mục 9; bấm ô lưới đóng góp thì xem ngày đó. Nút **Màn trực** ở đầu trang.
- Tab **Bảng cột**: bảng cột và hộp sửa như `THEO-DOI-01`. Tab **Lịch sử**: nội dung trang Nhật ký (khối tuần, từng ngày, giờ
  làm), thay đổi kỹ thuật trong từng ngày có thêm mức. Tab đang mở ghi trên địa chỉ (`#hom-nay`, `#bang`, `#lich-su`);
  `/nhat-ky-cong-viec.html` mở tab Lịch sử.
- Bị chặn: người nhập sổ (vai người dùng) không thấy trang, máy chủ trả 403 (`QUYEN-01`).

## Đối chiếu dữ liệu (bước 2)

- Việc lên web trong ngày D = thẻ ở **Đã lên web** có `done_at` thuộc D, cộng PR đã merge trong D mà chưa thẻ nào giữ (ngày
  trước 3/12/2026, khi bảng chưa tự thêm thẻ); dòng PR không thẻ hiện tên PR, không bấm được.
- Số đo mỗi PR lưu trong `store.json` của Nhật ký: `c` dòng code (thêm + bỏ), `ca`/`cr` dòng code thêm/bỏ, `cf` số file code, `db` có đụng dữ liệu sổ,
  `o` giờ mở PR (giờ VN), `w` câu vì sao của Claude, `wa` lúc hỏi Claude gần nhất. Lấy từ `GET /pulls/<số>/files` (tối đa 3
  trang 100 file). Không phải code: thư mục `docs/`, `specs/`, `plans/`, `tests/`, `test/`; file `.md`, `test_*`, `test-*`,
  `*.test.js`, `*-pack.js|css`, `*seed.json`, `*_schema_current.pgsql`, `package-lock.json`, `*baseline.json`. Dữ liệu sổ:
  `.sql`, thư mục `migrations/`.
- Mức: `1 + số ngưỡng (50, 300, 1000) đạt được + 1 nếu db`, tối đa 4 (Nhỏ, Vừa, Lớn, Rất lớn). Việc nhiều PR: cộng `c`, `db` là
  có PR nào đụng. Câu vì sao của việc nhiều PR là câu của PR nhiều dòng code nhất.
- Thời gian làm: từ `started` của thẻ (lúc thẻ vào Đang làm lần đầu; thẻ cũ lấy dòng lịch sử "… Đang làm" đầu tiên), không có
  thì giờ mở PR sớm nhất, không có nữa thì lúc tạo thẻ; tới `done_at`. Đồng hồ Đang làm và thanh sọc tính cùng mốc bắt đầu.
- Dòng thêm/bỏ của việc chỉ hiện khi mọi PR đã đo của việc đều có `ca`/`cr`; thiếu thì hiện tổng `c`.
- Giờ làm của ngày D (điểm 8): tổng thời gian làm của các việc lên web trong D (việc song song cộng riêng; việc không rõ lúc
  bắt đầu không cộng); chia theo khu của việc. Tab Lịch sử: tổng (giờ lên web − `o`) của các thay đổi có `o` trong phạm vi lọc.
- Khu (`web/v7_khu_viec.py`): mã `so-khach`, `bao-cao`, `doi-xe`, `quan-tri`, `he-thong`. Khi đo, máy xếp khu cho PR (`g`)
  theo file code: luật đầu tiên trong `AREA_RULES` khớp đường file (chữ thường) thì file bỏ một phiếu bằng số dòng đổi (tối
  thiểu 1); khu nhiều phiếu nhất thắng, bằng nhau theo thứ tự năm mã; file dùng chung không khớp luật nào thì không bỏ
  phiếu; không phiếu nào thì `g = ""`. Khu của PR: `g` nếu có, không thì đoán theo tên (`lane_of`, mặc định `he-thong`).
  Khu của thẻ: khu của PR đã đo nhiều dòng nhất trong các PR của thẻ, không có thì khu đã lưu. Mã cũ đổi qua `LEGACY`:
  `quan-ly` → `bao-cao`, `gia` → `so-khach`, `may` và `an-toan` → `he-thong`; mã lạ vào `he-thong`. PR đã đo trước khi có
  `g` được đo lại dần (như PR chưa tách `ca`/`cr`).
- Loại việc `y` ∈ `moi`, `sua`, `cai-thien`, `bao-tri` (Mới, Sửa lỗi, Cải thiện, Bảo trì): Claude trả cùng câu vì sao
  (khóa `loai`, enum trong khuôn trả lời). PR có câu mà chưa có loại được hỏi lại. Việc nhiều PR lấy loại của PR nhiều dòng
  nhất.
- Chuỗi ngày: các ngày liền nhau trong Nhật ký có ít nhất một thay đổi, kết thúc ở ngày đang chọn (hôm nay chưa có thay đổi
  thì kết thúc hôm qua); kỷ lục là chuỗi dài nhất trong Nhật ký. Lưới đóng góp đếm thay đổi mỗi ngày của Nhật ký, 22 tuần
  (thứ Hai – Chủ nhật), năm bậc màu theo ngày nhiều nhất.

## Giao tiếp frontend–backend

- `GET /api/v7/nhat-ky`: mỗi phần tử `changes` thêm phần tử thứ 8 `{lv, c, ca, cr, cf, db, w, o, y}` (`lv`, `c`, `cf` là
  `null` khi chưa đo; `ca`, `cr` là `null` khi PR đo trước lúc máy tách dòng thêm/bỏ; `y` là `null` khi chưa có loại); phần
  tử thứ 3 là khu (đã đổi mã cũ); `items` của câu tóm tắt ngày cũng đổi mã cũ; thêm khóa `levels: [50, 300, 1000]` để
  trang xếp mức việc nhiều PR theo cùng ngưỡng.
- `GET /api/v7/admin/viec`: mỗi thẻ thêm `started` (giây epoch hoặc `null`); `lane` là khu (điểm 8). `POST` vẫn nhận mã cũ
  và đổi sang khu mới.
- Trang không gọi thêm đường nào: tab Hôm nay lấy dữ liệu từ hai lượt đọc sẵn có của bảng và Nhật ký (sự kiện `td:data`,
  `nk:data` trên `document`).

## Luồng nền (máy chủ)

- Nhịp 5 phút của Nhật ký: PR mới merge lấy chi tiết như cũ, thêm một lượt đọc file để đo. Có token GitHub thì đo thêm tối đa
  20 PR cũ mỗi nhịp: PR chưa đo trước, rồi PR đã đo nhưng chưa có `ca`/`cr`; mới nhất trước (không token thì không đo PR
  cũ, để không hết 60 lượt/giờ).
- Sau đó hỏi Claude câu vì sao và loại việc cho tối đa 10 PR đã đo, merge trong 14 ngày gần nhất, chưa có câu hoặc chưa có
  loại, lượt hỏi trước đã quá 30 phút; một lượt hỏi cho cả nhóm, khuôn trả lời khóa số PR trong nhóm và loại trong bốn mã
  (structured outputs). Không có key thì thôi. Lời nhắc tóm tắt ngày và tên thẻ máy thêm dùng mô tả năm khu (`GUIDE`).
- Lời nhắc: câu tối đa khoảng 20 chữ cho sếp không làm kỹ thuật, nói vì sao việc khó hay dễ (đụng tiền, dữ liệu sổ, nhiều
  màn, chỉ chữ…), khớp mức máy đã đo; không số PR, tên file, chữ kỹ thuật; không tên khách, số tiền, container, biển số.

## Giao diện

- Kiểu GitHub (quyết định điểm 5): `theo-doi-kieu-github.css` khai lại token của `cong-no-theme.css` bằng màu Primer sáng
  (màu tối đã là GitHub dark ở `nhat-ky-cong-viec.css`), đè nút, hộp thoại, ô nhập, khung `.card`, bảng cột, nhãn mảng, số
  đếm; nạp sau cùng. Biểu tượng: `octicons-github.js` (Octicons, MIT) thay chỗ giữ `<span data-octicon="…">` và cho script
  dùng `window.Octicon(tên)`. Luật riêng của tab Hôm nay dưới `.tdn` trong `theo-doi-hom-nay.css` (dải số, danh sách) và
  `theo-doi-hom-nay-khoi.css` (đang làm, dòng thời gian, khối lượng, đóng góp, Màn trực). Script chia theo khối, chung một
  `window.TDN`: `theo-doi-hom-nay-chung.js` (hàm chung, đồng hồ một nhịp mỗi giây cho mọi `[data-since]`),
  `-so-lon.js` (dải số, lưới đóng góp), `-dong-thoi-gian.js` (đang làm, dòng thời gian), `-khoi-luong.js` (treemap
  squarified), `theo-doi-hom-nay.js` (gom dữ liệu, vẽ), `theo-doi-man-truc.js` (Màn trực); nạp trước script đọc dữ liệu.
- Kiểu "Tối, một màu nhấn" (quyết định điểm 7): `nhat-ky-theme.js` chưa có lựa chọn thì đặt Tối. Token của tab Hôm nay ở
  `theo-doi-kieu-github.css`: `--tdn-acc` (xanh lá GitHub, tối `#3fb950`), `--lv1..4` là màu nhấn pha với nền trang
  22/42/66/100%, lưới đóng góp `--q1..4` dùng lại `--lv1..4`, `--tdn-on-acc` là chữ trên ô đậm nhất. Khối không viền, không
  nền; đầu khối là chữ hoa 13px màu `--ink-3` trên đường kẻ mảnh; dải số lớn ngăn bằng vạch dọc 1px.
- Thứ tự trong khung 1280×560 ở tab Hôm nay: dải số lớn → dải tab → Đang làm lúc này (cột trái) và Cần sếp quyết / Khối
  lượng (cột phải). Dải số và nút chọn ngày chỉ ở tab Hôm nay; tab Bảng cột dành cả chiều cao cho các cột.
- Dòng thời gian (Gantt gọn, điểm 8): lưới ba cột tên việc 200px · trục · thời gian làm 88px canh phải (màn hẹp 96px · trục ·
  64px). Trục giờ từ việc bắt đầu sớm nhất trong ngày (muộn nhất 8h) tới việc xong muộn nhất (sớm nhất 18h), mốc 2 giờ (trục
  dài hơn 12 giờ thì 3 giờ), mỗi mốc một vạch dọc mảnh trên mọi hàng. Hàng xếp theo lúc bắt đầu (cả việc đang làm). Thanh
  cao 10px cùng màu `--lv3`; đang làm màu nhấn, chấm ở đầu phải; bắt đầu trước mép trái thì `.cut` (mờ dần 32px ở mép
  trái); PR không rõ lúc bắt đầu là chấm ở lúc lên web, cột phải "—". Rê chuột vào hàng thấy lúc bắt đầu, lúc lên web. Dưới
  trục một dòng chú thích chỉ nêu ký hiệu có trên trục hôm đó.
- Màn trực: thêm `body.td-truc` và nền tối, chuyển `#hom-nay`, xin toàn màn hình (bị từ chối vẫn vào); ẩn menu trái, dải
  Quản trị, dải tab, chọn ngày, nút Thêm việc, nút Sáng/Tối; phóng 1,2 lần. Bấm lại, Esc hoặc thoát toàn màn hình là về.
- Đã lên web nhóm theo khu (điểm 8): đầu nhóm `li.tdn-group` chữ hoa tên khu, bên phải "N việc · tổng giờ"; khu nhiều giờ
  trước, trong nhóm mới nhất trước.
- Dòng việc: cột trái là mức (bốn vạch đứng cao dần, sáng bằng mức, dưới là tên mức; việc chưa đo "Đang đo") · giữa là
  tên kèm nhãn loại việc, câu vì sao, một dòng xám "Lên web giờ · bắt đầu giờ (hoặc dd/mm giờ) · đổi dữ liệu sổ" · bên
  phải giờ làm số to (không rõ thì "—"), dưới là "+thêm −bỏ · N file" (PR chưa tách thì "N dòng · N file"). Màn hẹp: cột
  phải xuống dưới tên.
- Tab Lịch sử, khối Giờ làm: tổng giờ làm to, "cộng N/M thay đổi, từ lúc mở PR tới lúc lên web", thanh chia theo khu (màu
  khu) và danh sách khu kèm giờ; biểu đồ theo giờ một màu, không nền giờ hành chính; biểu đồ theo thứ không tô riêng cuối tuần.
- Màn dưới 1012px một cột: Đang làm → Dòng thời gian → Đã lên web → Cần sếp quyết → Khối lượng → Đóng góp; dải số hai cột.
- Hiệu ứng động (chấm nhấp nháy) tắt khi máy đặt giảm chuyển động.

## Tiêu chí nghiệm thu

- `tests/test_v7_muc_phuc_tap.py`: xếp file code/không phải code, mức theo ngưỡng và bậc dữ liệu sổ, đo PR mới qua lượt đọc
  file, đo PR cũ chỉ khi có token, lượt đọc file hỏng không làm hỏng nhịp, câu vì sao chỉ cho PR trong 14 ngày, khuôn trả lời
  khóa số PR, không key thì không hỏi, `view()` có phần tử thứ 8 và `levels`.
- `tests/test_v7_theo_doi.py`: thẻ vào Đang làm có `started`, thẻ cũ lấy từ lịch sử; `/nhat-ky-cong-viec.html` phục vụ trang gộp.
- `tests/test_v7_muc_phuc_tap.py` thêm: đo tách `ca`/`cr`, PR đo trước khi tách được đo lại sau PR chưa đo; khu theo file
  (luật, phiếu theo dòng, file dùng chung không bỏ phiếu, mã cũ), `g` khi đo, loại việc trong khuôn trả lời và hỏi lại PR có
  câu mà chưa có loại. `tests/test_v7_nhat_ky.py`: đoán khu theo tên, khu PR ưu tiên `g`, mã cũ trong tóm tắt ngày.
  `tests/test_v7_theo_doi.py`: thẻ có PR đã đo lấy khu của PR nhiều dòng nhất, mã cũ đổi sang khu mới.
- `preview/test-theo-doi-hom-nay-browser.js` (API giả): tab Hôm nay mặc định, đúng việc trong ngày (thẻ + PR không thẻ), mức
  của việc nhiều PR theo tổng dòng (số vạch sáng), câu vì sao, loại việc, giờ làm từng việc và tổng giờ chia khu, nhóm theo
  khu (thứ tự, số việc, tổng giờ), dòng thêm/bỏ, PR chưa tách chỉ hiện tổng, chuỗi ngày và kỷ lục, hình nhỏ dưới số (cột 7
  ngày cao theo ngày nhiều nhất, cột sáng là ngày đang chọn, dải chia khu, 14 chấm), đồng hồ đang làm chạy, Gantt (thứ tự
  theo lúc bắt đầu, cột thời gian, kiểu thanh đang làm/mờ mép trái/chấm, không chữ cạnh thanh, chú thích, vạch bây giờ chỉ
  ở hôm nay), ô khối lượng theo dòng code, lưới đóng góp (bậc màu, bấm ô đổi ngày), Màn trực vào/ra giữ chế độ màu, chọn
  ngày trước, bấm việc mở hộp xem;
  đổi tab ghi địa chỉ; `/nhat-ky-cong-viec.html` mở Lịch sử; dải Quản trị không còn thẻ Nhật ký; không cuộn ngang ở 1280 và
  390; chưa chọn thì Tối, áp cả trang, khối không có hộp; chọn Sáng thì nền trắng và nhớ sau khi tải lại (cả
  `test-nhat-ky-browser.js`); không còn chỗ giữ biểu tượng chưa thay. `test-nhat-ky-browser.js` thêm: năm khu, mã cũ vào khu
  mới, tổng giờ làm chia khu thay % ngoài giờ.
- Bộ test cũ của bảng cột và Nhật ký chạy trên trang gộp.
- Trên `hao` sau triển khai: trang mở tab Hôm nay, việc hôm nay có mức; sau vài nhịp PR cũ có số đo.
