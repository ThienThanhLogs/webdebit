# DESIGN — token thiết kế dùng chung cho webdebit

Cập nhật 24/10/2026 sau vòng duyệt mockup (v3 chi tiết · v4 nhìn nhanh · danh sách đòi nợ heat map).
Trạng thái: **người dùng đã duyệt hướng qua mockup HTML** (dashboard-tong-quan-v3, dashboard-tong-quan-v4,
danh-sach-doi-no); chưa qua Penpot — nếu cần quy trình Penpot chuẩn thì chuyển sau, nội dung không đổi.
Mục tiêu: mọi trang web dùng chung một bộ token và một giọng văn, hết tình trạng mỗi trang một tông.
Bảng màu và bo góc viết lại 9/12/2026 theo `cong-no-theme.css` ([SO-GON-08](../../../docs/decisions/so-gon-08.md)); bộ tên cũ của vòng mockup (`--bg`, `--card`, `--ink2`, `--muted`, `--brand`, `--bad`…) không trang nào dùng nữa.

## Nguyên tắc

- Thuần CSS, không framework, không font ngoài (CSP app thật: `default-src 'none'`); font stack hệ thống đủ dấu tiếng Việt.
- Tiền là chuỗi VND nguyên; hiển thị `font-variant-numeric: tabular-nums`, nhóm nghìn `vi-VN`, đơn vị "đ".
- **Kỷ luật màu**: xám + MỘT xanh navy; đỏ chỉ dành cho cảnh báo thật (nợ quá hạn, số đếm việc). Không màu trang trí.
- **Ngôn ngữ thường ngày**: nhãn là câu nói tự nhiên ("Khách đang nợ mình", "Nợ bao lâu rồi?", "Thu có theo kịp nợ mới không?"); không thuật ngữ kế toán khi có cách nói thường ("trả thừa" thay "dư"/"ứng trước" trên nhãn; thuật ngữ nghiệp vụ giữ ở drawer/sổ chi tiết). Giải thích chỉ xuất hiện khi bấm vào (drawer), không rải chú thích trên màn hình.
- Hover/focus 120–150ms; tôn trọng `prefers-reduced-motion`; mọi hàng bấm được cao ≥44px; focus ring 2px navy.

## Màu (CSS custom properties)

**Nguồn đúng: `cong-no-web-handoff/preview/cong-no-theme.css`.** Bảng dưới chép đúng tên và giá trị trong file đó; đổi màu thì sửa file đó trước, rồi sửa bảng này cùng PR. Trang nào chưa nạp `cong-no-theme.css` (Sổ khách) thì chép biến cùng tên, cùng giá trị vào `:root` của mình (`so-khach-v7-priority.css`). Test `test-design-token-khop.js` (trong `npm run check`) báo khi ba chỗ này lệch nhau.

Cần màu mới thì khai biến ở `cong-no-theme.css` trước, không viết mã màu thẳng (`lint:tok`).


**Nền và chữ**

| Token | Giá trị | Dùng cho |
| --- | --- | --- |
| `--page` | `#e9ecf0` | nền trang |
| `--surface` | `#fff` | bề mặt thẻ, bảng, ô nhập |
| `--head` | `#f3f5f8` | nền đầu bảng |
| `--zebra` | `#f8f9fb` | dòng xen kẽ |
| `--line` | `#d7dce3` | viền thẻ, bảng |
| `--line-soft` | `#e9ecf0` | kẻ dòng trong bảng |
| `--ink` | `#1a1a19` | chữ chính |
| `--ink-2` | `#52514e` | chữ phụ, nhãn |
| `--ink-3` | `#64625c` | ghi chú, chữ mờ (vẫn ≥ 4.5:1 trên trắng) |

**Hành động và điều hướng**

| Token | Giá trị | Dùng cho |
| --- | --- | --- |
| `--accent` | `#2a78d6` | viền rê chuột, điểm nhấn |
| `--accent-ink` | `#1c5cab` | nút chính, liên kết, viền focus |
| `--accent-soft` | `#eaf2fc` | nền chọn, nền rê chuột |
| `--control-line` | `#8daac9` | viền nút và ô nhập phụ |
| `--control-ink` | `#173d65` | chữ nút phụ |
| `--control-hover` | `#eef4fb` | nền nút phụ khi rê |
| `--nav` | `#16324f` | nền thanh điều hướng |
| `--nav-ink` | `#c3d1e0` | chữ thanh điều hướng |
| `--nav-2` | `#21405f` | nền ô tìm trên thanh |
| `--nav-line` | `#3d5876` | viền trên thanh |
| `--nav-muted` | `#9fb3c8` | chữ gợi ý trên thanh |
| `--nav-active` | `#6da7ec` | gạch dưới mục đang mở |
| `--scrim` | `#0d1b2a59` | phần trang tối cạnh menu đang mở trên điện thoại |

**Trạng thái**

| Token | Giá trị | Dùng cho |
| --- | --- | --- |
| `--critical` | `#c8322f` | cảnh báo thật: nợ quá hạn, lỗi |
| `--critical-soft` | `#fdecea` | nền khung lỗi |
| `--critical-line` | `#ebb7b4` | viền khung lỗi |
| `--warning` | `#9a5b00` | cần xem, thiếu dữ liệu |
| `--warning-soft` | `#fdf3e1` | nền ô cần xem |
| `--warning-line` | `#e3c98f` | viền khung cần xem |
| `--ask` | `#fff3c4` | nền "dòng hỏi tại chỗ" (mẫu 2) |
| `--ok` | `#17663a` | trạng thái tốt: đã ghi, khớp |
| `--ok-soft` | `#e3f3e8` | nền trạng thái tốt |
| `--ok-line` | `#9fd3b0` | viền trạng thái tốt |
| `--credit` | `#0f766e` | khách trả thừa |
| `--credit-soft` | `#e3f4f1` | nền khách trả thừa |

**Thang tuổi nợ và ô ma trận (một sắc xanh, đậm dần)**

| Token | Giá trị | Dùng cho |
| --- | --- | --- |
| `--age-0` | `#86b6ef` | nhóm nợ mới nhất |
| `--age-1` | `#3987e5` |  |
| `--age-2` | `#1c5cab` |  |
| `--age-3` | `#0d366b` | nhóm nợ lâu nhất |
| `--heat-1` | `#eaf2fc` | ô ma trận nhạt nhất |
| `--heat-2` | `#cde2fb` |  |
| `--heat-3` | `#9ec5f4` |  |
| `--heat-4` | `#6da7ec` |  |
| `--heat-5` | `#2a74d0` |  |
| `--heat-6` | `#1c5cab` | ô ma trận đậm nhất |

Bảng chuyến của Sổ khách có tiêu đề cột nền `--nav` chữ trắng (cột Thành tiền đậm hơn một bậc, `--nav-deep`), thân bảng nền trắng; ba nhóm màu cột cũ đã bỏ ([SO-KHACH-MOT-TO-01](../../../docs/decisions/so-khach-mot-to-01.md) (7)).

## Typography

- Stack `"Segoe UI", system-ui, sans-serif`; body 14px/1.5; số tiền `.money` (tabular-nums, nowrap), thành phần mới dùng `.cn-money` (mục [Ô tiền](#ô-tiền)).
- Scale: 13 · 14 · 15 · 16 · 18 · 22 · 28 (`lint:tok` trong `npm run check` chặn cỡ ngoài thang này; thang cũ 11/12/20/27/46 của vòng mockup 24/10 không dùng nữa).
- Trọng số, mỗi mức một việc ([CHUAN-GIAO-DIEN-01](../../../docs/decisions/chuan-giao-dien-01.md); ngày 18/12/2026 có 577 trên 679 khai báo là 600 trở lên nên không còn gì nổi):
  - 400: thân chữ, ô bảng (tên khách, ngày, số tiền thường, ô trống, số 0, khoản chưa tính).
  - 600: nhãn, nút, đầu cột, viên lọc, nhãn trạng thái, số đếm.
  - 700: tiêu đề trang, tiêu đề thẻ và hộp thoại, dòng cộng của bảng. Sổ khách chỉ dùng 400 và 600.
  - 800: số lớn nhất của màn, mỗi màn một số.
  - 500 không dùng. Trong bảng chỉ ba thứ được đậm: đầu cột (600), dòng cộng (700) và nhiều nhất một cột kết quả (600, lớp `.is-key`, ví dụ Còn nợ). Muốn một dòng nổi lên thì dùng nhãn trạng thái hoặc nền nhạt, không tô đậm cả dòng.

## Spacing & bề mặt

- Nhịp 4/8: 4 · 8 · 12 · 16 · 20; khe lưới thẻ 12px.
- Thẻ: nền `--surface`, viền `--line` 1px, bo `--radius` (10px), bóng `--shadow`. Khối ĐỀ XUẤT/CẦN BACKEND: nét đứt vàng + nhãn.

### Bo góc theo vai trò

Một vai một hình ([SO-GON-08](../../../docs/decisions/so-gon-08.md) mục 22). Chọn theo việc phần tử làm, không theo cỡ của nó.

| Vai | Bo |
| --- | --- |
| Nút mọi cỡ (chính, phụ, biểu tượng, nút trong khung, hộp, menu); ô chọn và ô nhập đứng cùng hàng hay cùng khung với nút | `--radius-control` (8px) |
| Tab dính thẻ (tab tháng) | `--radius-control` ở hai góc trên |
| Chip lọc, nhãn trạng thái, số đếm | viên thuốc (`999px`) |
| Tab gạch dưới; ô sửa ngay trong ô bảng | vuông (0) |
| Nút tròn chỉ có biểu tượng | `50%` |
| Thẻ, khung lớn | `--radius` (10px) |
| Không phải nút: hộp thoại / khung phụ / dải báo trong khung | `--radius-lg` (8px) / `--radius-md` (6px) / `--radius-sm` (4px) |

Theo dõi việc và Nhật ký công việc giữ 6px cả trang theo kiểu GitHub (`theo-doi-kieu-github.css`): có chủ đích. Trang chưa nạp `cong-no-theme.css` (Sổ khách) phải khai `--radius-control` trong `:root` của mình, thiếu thì nút thành góc vuông (`test-design-token-khop.js` giữ).

## Biểu diễn dữ liệu (chốt theo research 24/10/2026)

| Dạng | Dùng cho | Trang |
| --- | --- | --- |
| Thanh ngang từng nhóm (scale theo nhóm lớn nhất, già nhất trên cùng) | Aging tại một thời điểm | v3, v4 |
| Cột xếp lớp theo tháng | Cơ cấu aging theo thời gian; tổng cột ghi trên đỉnh | v4 |
| Cột kép (xám vs navy) | Nợ mới vs đã thu từng tháng | v4 |
| Đường + vùng nhạt | Tổng nợ theo tháng (đặt cạnh số hero) | v4 |
| Hàng ưu tiên + dải tháng (sort mặc định theo tiền quá hạn; 1 mini-bar/tháng, đỏ = đã quá 3 tháng) | Danh sách đòi nợ — chọn trong 3 phương án ngày 24/10/2026 | danh-sach-doi-no |
| Heat map (khách × tháng) | Đã thử và thay bằng hướng trên sau feedback (mất hierarchy, phải đọc ô từng ô) | — |
| Không dùng | donut/pie cho aging; stacked bar cho so sánh một thời điểm | — |

## Thành phần dùng chung

Drawer chi tiết khách (mẫu history-panel của sổ V7: tổng nợ, nợ theo độ già, phiếu thu gần đây, việc phải xử lý, nút mở sổ) · chip "X tháng chưa trả" (đỏ ≥6, xám 3–5, nhạt <3) · KPI viền trái 3px màu semantic · bảng sort được (aria-sort khi code thật) · hàng bấm được min-height 44px.

## Thành phần chuẩn

Chốt 18/12/2026 ([CHUAN-GIAO-DIEN-01](../../../docs/decisions/chuan-giao-dien-01.md)). Màn nào cũng lấy các thành phần dưới đây từ file chung, không tự dựng bản riêng: `cong-no-format.js` (ô tiền), `cong-no-thanh-phan.css` và `cong-no-thanh-phan.js` (lớp `cn-…`, bảng), `cong-no-modal.js` (`CongNoModal.open`), `cong-no-menu.js` (`CongNoMenu.open`). Mọi trạng thái bày ở `thanh-phan-mau.html`, mở thẳng từ ổ đĩa. Lớp chung bắt đầu bằng `cn-`, trạng thái là `is-…`; lớp riêng của màn không đặt trùng. Mục ghi **ĐỀ XUẤT** chờ người dùng chọn. Kiểm kê trước khi chốt và việc của từng màn: [spec](../../../specs/chuan-hoa-giao-dien.md).

### Ô tiền

| Trường hợp | Hiện | Quy ước |
| --- | --- | --- |
| Có số | `1.200` | Đủ từng đồng, nhóm nghìn bằng dấu chấm, tính bằng BigInt. |
| Chưa có số (NULL, trống) | `—` | Chữ nhạt. Không phải số 0: không cộng, không kèm "đ", không kèm dấu. |
| Số 0 | `0` | Chữ nhạt trong bảng để số thật nổi. |
| Số âm | `−350` | Dấu trừ U+2212 đứng sát số. Không đổi màu: đỏ để dành cho cảnh báo. |
| Chưa tính (số máy đề xuất, chưa vào tổng) | `1.200` nhạt | Hiện thẳng trong ô, không giấu sau rê chuột. Không có dấu `+`, không vào tổng. Trình đọc màn hình nghe "chưa tính". |
| Khoản cộng thêm, khoản lệch | `+1.200`, `−350` | Chỉ khi gọi `sign: true`. Số dư, tổng, tiền chuyến không bao giờ có `+`. |

- **Đơn vị "đ":** trong bảng, đầu cột ghi "(đ)" một lần, ô không kèm. Số đứng một mình (thẻ, câu, nút, hộp thoại, dòng nhãn – số) kèm " đ", có dấu cách. Số rút gọn ("1,2 tỷ", "350 triệu") vẫn dùng `short()`.
- **Hàm:** `CongNoFormat.money(value, { unit, sign })` trả chữ; `moneyHtml(value, { unit, sign, pending, tag, cls })` trả thẻ đã thoát ký tự kèm lớp trạng thái; `moneyClass`, `amountOrNull`; ô nhập đọc bằng `readVnd`. Màn không tự viết hàm định dạng tiền. Chép sang Excel và xuất file lấy số thô, không lấy chữ đã định dạng.
- **Kiểu:** `.cn-money` (chữ số đều, không rớt dòng); ô bảng căn phải nên cả cột chung một mép phải. Trạng thái `.is-blank`, `.is-zero`, `.is-pending` nhạt, `.is-negative` không đổi màu. Ngoài bảng dùng `.cn-pair`: nhãn bám lề trái, số bám lề phải.
- **Ngoại lệ:** debit note gửi khách giữ dạng chứng từ bằng hàm riêng (nhóm phẩy, số âm trong ngoặc, số 0 là gạch); đợt 2 không đổi.
- **ĐÃ CHỐT (người dùng, 18/12/2026):** "Đổi sang dấu trừ và 0". Ma trận Nợ tháng bỏ ngoặc cho số âm; ma trận Nợ tháng, bảng khách của Tổng quan và ô Còn nợ của Sổ khách bỏ gạch cho ô bằng 0. Hàm không có tùy chọn giữ kiểu cũ: gạch chỉ có một nghĩa là chưa có số.

### Bảng trên màn hẹp

Trang không bao giờ cuộn ngang. Mỗi bảng nhiều nhất một thanh cuộn ngang, nằm trong khung `.cn-table-wrap` của chính nó. Chỉ có hai mẫu:

| Mẫu | Dùng khi | Cách làm |
| --- | --- | --- |
| 1. Cuộn trong khung, ghim cột đầu | Phải so nhiều cột số với nhau: ma trận khách × tháng, bảng nhiều cột tiền; và mọi bảng ở 761–1100px. | `.cn-table` trong `.cn-table-wrap`; cột tên mang `.cn-pin`, cột kết quả cuối mang `.cn-pin-end` (chỉ ghim khi rộng hơn 760px). `CongNoThanhPhan.table(wrap, { label })` cho khung nhận tiêu điểm để cuộn bằng phím mũi tên. |
| 2. Mỗi dòng thành một khối | Từ 760px trở xuống, khi mỗi dòng là một việc đọc riêng: một khách, một phiếu, một chuyến. | Thêm `.is-stack`: tên bên trái, số chính (`.is-key`) bên phải cùng dòng đầu, các ô còn lại xuống dưới thành "nhãn … số". Ô trống không chiếm dòng. Nhãn lấy từ đầu cột. |

Khung bảng không tự vẽ viền hay bo góc: viền là của thẻ `.card` chứa nó, không lồng thẻ trong thẻ. Đầu cột không rớt dòng ở mọi bề rộng; bảng không vừa thì theo một trong hai mẫu trên.

**Đầu cột ghim khi cuộn dọc.** `CongNoThanhPhan.table` đo rồi đặt một trong hai trạng thái, màn không tự chọn:

- Bảng vừa khung (`data-fit`): khung không là vùng cuộn, trang cuộn dọc, đầu cột ghim ở mép trên khung nhìn. Màn có thanh ghim phía trên (thanh tên sổ, dải lọc) khai chiều cao của nó ở biến `--cn-top`. Thẻ `.card` chứa bảng đổi sang `overflow:clip` (file chung đã làm), vì `overflow:hidden` chặn kiểu ghim này.
- Bảng rộng hơn khung: khung cuộn cả ngang lẫn dọc, cao không quá khung nhìn (`--cn-table-max`, mặc định khung nhìn trừ `--cn-top` và 16px), đầu cột ghim ở mép trên khung, thanh cuộn ngang luôn trong khung nhìn. Không có kiểu "cuộn ngang trong khung, cuộn dọc theo trang": khung `overflow-x:auto` không để đầu cột ghim theo trang (Nợ tháng ở 800px đang mất đầu cột vì vậy).
- Mẫu 2 ở màn hẹp: dòng đầu danh sách ghim theo trang, cách mép trên `--cn-top`.
- Dòng cộng muốn ghim mép dưới (Nợ tháng đang có) thì thêm `.is-pin-foot` vào bảng.
- Sổ cái của Sổ khách giữ dải đầu cột riêng (`.trip-head-scroll`), không chuyển sang mẫu 1.

Sổ khách trên điện thoại (ba cột và khung chi tiết, `so-khach-v7-phone.css`) là mẫu 2 có sẵn, giữ mã riêng. Không ẩn cột mà không có chỗ khác để xem; không dựng danh sách thứ hai song song với bảng.

### Điểm gãy

| Bậc | Bề rộng | Viết trong CSS |
| --- | --- | --- |
| Điện thoại | tới 760px | `@media (max-width:760px)` |
| Máy tính bảng, cửa sổ hẹp | 761–1100px | `(min-width:761px)`, `(max-width:1100px)` |
| Máy tính | từ 1101px | `(min-width:1101px)` |
| Màn rộng (Sổ khách hai cột, lưới rộng của Tổng quan) | từ 1600px | `(min-width:1600px)`, `(max-width:1599px)` |

`lint:tok` đếm điều kiện bề rộng ngoài bộ này, mỗi file một mức trần chỉ được hạ (ngày 18/12/2026 có 27 mốc khác nhau, 43 điều kiện ngoài bộ). JavaScript hỏi bề rộng bằng đúng các mốc trên. `@container` không tính: đó là bề rộng của một khối.

### Viên lọc, nhãn trạng thái, số đếm

Cùng hình viên thuốc, khác việc; trước đó có hơn 100 tên lớp cho ba việc này.

| Thành phần | Lớp | Quy ước |
| --- | --- | --- |
| Viên lọc | `.cn-chip` trong `.cn-chips` | Là `<button aria-pressed>`; bấm là lọc, bấm lần nữa là bỏ. Cao 40px, điện thoại 44px. |
| Viên đang lọc | `.cn-chip.is-applied` chứa nút `.cn-chip-x` | Có ✕ để bỏ; nút ✕ có `aria-label` "Bỏ lọc <tên>". Bỏ xong tiêu điểm về viên lọc cùng tên. |
| Nhãn trạng thái | `.cn-tag` thêm `.is-critical`, `.is-warning`, `.is-ok`, `.is-credit`, `.is-info` | Không bấm được, luôn có chữ, không chỉ màu. Đỏ chỉ cho việc phải xử lý. |
| Số đếm | `.cn-count`, thêm `.is-alert` khi cần người xem ngay | Chỉ chứa số. |

### Hộp thoại và biểu mẫu

`CongNoModal.open({ kind, title, body, actions, draftKey })` dựng khung; phần còn lại của trang bị chặn và không cuộn. Ba loại, mỗi thao tác một nghĩa:

| | Hộp xem (`xem`) | Hộp nhập (`nhap`) | Hộp hỏi (`hoi`) |
| --- | --- | --- | --- |
| Dùng khi | Chỉ đọc | Có ô nhập | Trước một việc khó đảo lại |
| Nút thoát | "Đóng" ở đầu hộp | "Đóng" ở đầu hộp | "Thôi" ở chân hộp, đứng trước nút làm việc |
| Esc | Đóng | Đóng, giữ nháp (hộp nhiều bước: lùi một bước) | Thôi |
| Bấm nền | Đóng | Không làm gì | Không làm gì |
| Tiêu điểm khi mở | Hộp | Ô nhập đầu tiên | Nút "Thôi" |
| Chữ đã gõ | | Giữ làm nháp | |

- **Đóng** là cất hộp đi, không mất gì. Hộp nhập giữ chữ đã gõ làm nháp (trong tab, theo khóa việc và đối tượng); mở lại thì hộp có dòng "Nháp chưa ghi" kèm nút "Xóa nháp". Nháp hết khi ghi xong, bấm "Xóa nháp" hoặc tải lại trang. Ô chỉ để xem số (chọn tháng ở hộp VAT) thì không thành nháp: trang khai `hasDraft`.
- Hộp nhập bắt buộc có `draftKey`: thiếu thì `CongNoModal.open` ném lỗi ngay khi mở, để không hộp nhập nào Đóng hay Esc mà lặng lẽ bỏ chữ đã gõ.
- Khung phiếu thu của Sổ khách (`so-khach-v7-entry-ui.js`) đã sửa cùng hướng trong đợt kiểm thử 18/12/2026: giữ nháp, báo nháp, có nút "Xóa nháp".
- **Thôi** là không làm việc đang hỏi. Chữ "Hủy" không làm nút thoát hộp: trên web này "Hủy" là hủy phiếu, hủy dòng (đụng tiền, bắt buộc lý do).
- Nút làm việc nói đúng việc ("Ghi phiếu", "Xóa dòng"), đứng cuối hàng nút; mỗi hộp một nút chính. Việc xóa hay hủy dùng nút đỏ. Trong hộp nhập, Enter ở ô nhập một dòng là bấm nút chính; việc đụng tiền thì nút chính dẫn tới bước xem lại, không ghi thẳng (mẫu tương tác 3).
- Đang gửi lệnh thì hộp không đóng được; kết quả hoặc lỗi hiện ngay trong hộp. Đóng xong tiêu điểm về nút đã mở hộp.
- Biểu mẫu: nhãn đứng trên ô (`.cn-field`, `.cn-input`), lỗi ngay dưới ô (`.cn-error`), ô tiền căn phải (`.cn-input.cn-money`). Nút là `.cn-btn`, thêm `.is-primary`, `.is-danger`, `.is-quiet`; nút luôn có chữ. Ngoại lệ: thanh công cụ ngay trên một bảng số chỉ dùng hình (`so-khach-v7-thanh-chuyen.css`, THANH-CHUYEN-01), mỗi nút có `aria-label` và chú thích `data-tip`, cùng một cỡ 36px (40px từ 1100px trở xuống). Ngoại lệ thứ hai: hộp Ghi phiếu thu của Sổ khách ([SO-KHACH-MOT-TO-01](../../../docs/decisions/so-khach-mot-to-01.md) (8)) không có nhãn nhìn thấy ở bước nhập, tên ô là gợi ý trong ô; Đóng, thêm ảnh và Thao tác khác chỉ dùng hình, có `aria-label` và `title`.

### Menu

`CongNoMenu.open({ name, opener, groups, align })` (`cong-no-menu.js`, kiểu `.cn-menu`) dựng danh sách việc mở từ một nút ([MENU-COT-01](../../../docs/decisions/menu-cot-01.md)).

- **Mục:** một việc, chữ ngắn, hình 18px bên trái cùng nét, chữ thẳng một cột. Không gạch chân, không câu hướng dẫn, không tên đối tượng đã có ở nút mở menu. Số liên quan đứng ở mép phải (`amount`).
- **Nhóm theo phạm vi ảnh hưởng:** nhãn nhóm nói phạm vi ("Áp dụng cho mọi sổ", "Chỉ sổ này"), mục không nhắc lại. Việc xóa, hủy ở nhóm cuối, `danger: true`.
- **Hậu quả ở bước hỏi:** mục mở hộp hỏi thì tên kết thúc bằng "…"; số tiền bị ảnh hưởng nằm ở hộp `hoi`, không nằm trong menu.
- **Mục không dùng được lúc này** thì mờ (`disabled`), giữ nguyên chỗ; mục người dùng không có quyền thì không hiện.
- `compact: true` ở một nhóm: mỗi mục là một nút nhỏ không hình, xếp ngang rồi xuống dòng. Dùng khi có nhiều tên ngắn ít khi bấm, đứng sau nhóm chính; không dùng cho việc cần đọc kỹ hay có số tiền. Mục khác loại trong nhóm ("+ Loại mới…") thêm `plain: true` để thành chữ không viền.
- Bàn phím, rê chuột, tránh mép màn và đóng menu do thành phần lo; trang chỉ đưa `opener` là hàm tìm lại nút (trang vẽ lại thì nút mới thay nút cũ) và gọi `CongNoMenu.place()` sau khi vẽ lại.
- Không dùng trong hộp thoại (hộp che menu), không dùng để chọn giá trị cho một ô nhập (dùng ô chọn).

## Mẫu tương tác: khi dùng, khi không dùng

Tóm ngày 5/12/2026 từ code Sổ khách đang chạy (`preview/so-khach-v7-*.js`). Máy chủ mới là nơi chặn (tháng khóa, sổ vừa đổi, thiếu quyền); các mẫu dưới chỉ chọn cách hỏi người trước khi gửi lệnh. Thêm mẫu mới thì viết đủ ba ý như dưới.

1. **Sửa thẳng tại ô** (`so-khach-v7-edit-ui.js`, phiếu thu ở `so-khach-v7-sua-phieu-ui.js`)
   - Dùng khi: sửa một ô chuyến hay phiếu trong tháng mở. Enter lưu luôn, không hỏi lại; Lịch sử ghi trước → sau.
   - Không dùng khi: tháng đã khóa (mở khóa trước, mẫu 2); xóa hay hủy cả dòng (mẫu 4).
   - Bắt buộc: rời ô (Tab, bấm chỗ khác) là lưu, nhưng sang cửa sổ khác thì không (`document.hasFocus()`), chữ gõ dở ở lại và đóng tab phải hỏi (`PHIEU-ROI-O-01`); Esc trả giá trị cũ; Enter xong thì tiêu điểm xuống ô cùng cột ở hàng dưới (ô của phiếu thu thì ở lại ô); hết hàng ở cột giá thì xuống dòng tổng, số gõ dư ở đó được nêu ra chứ không đè chuyến cuối; lỗi hiện ngay tại ô.
2. **Câu hỏi tại chỗ** (`askMove`, `askLock`, `askMonth`: dòng hỏi trong bảng)
   - Dùng khi: máy nghi gõ nhầm nhưng có thể đúng (ngày mới rơi sang tháng khác), hoặc một câu có/không trước việc đảo lại được (khóa, mở khóa tháng). Hỏi, không chặn.
   - Không dùng khi: việc làm mất dòng khỏi tổng hay hủy phiếu (mẫu 4); chỉ báo tin, không cần trả lời (mẫu 5).
   - Bắt buộc: câu hỏi nằm ngay cạnh ô, dòng hay nút gây ra nó; một câu ngắn nêu giá trị hay hậu quả, không giải thích cách nhập; nút đồng ý nói đúng việc ("Chuyển sang tháng 3", "Khóa tháng 3") và không nằm ở chỗ người ta sắp bấm tiếp, nút kia giữ nguyên hiện trạng ("Giữ ngày cũ", "Thôi"); Esc như nút giữ nguyên và trả tiêu điểm về chỗ đã mở; câu hỏi mở vì người dùng nhấn Enter thì tiêu điểm vào nút an toàn, mở vì họ rời ô (Tab, chuột) thì tiêu điểm ở yên chỗ vừa tới: số gõ tiếp là của ô đó; phím gõ theo đà hay bấm lại đúng chỗ vừa bấm không phải lời đồng ý (`SoKhachV7AskPrice.answers`).
   - Người ta đang gõ liền nhiều ô mà không nhìn màn thì đừng hỏi lúc gõ: giữ số lại ở ô, đánh dấu, hỏi khi họ quay lại (**giá chờ ở ô**, `so-khach-v7-gia-cho-ui.js`). Bắt buộc: số chờ chưa vào sổ và không tổng nào cộng nó; con trỏ đi tiếp như vừa lưu; câu hỏi mở cạnh ô mà tiêu điểm ở lại ô; trả lời xong con trỏ về chỗ đang gõ dở, không chắc là chỗ nào thì dừng ở nơi số gõ chỉ được nêu ra, không đoán; có một nút đếm để tìm lại; đóng tab thì hỏi.
3. **Bước xem lại trước khi ghi** (`so-khach-v7-entry-ui.js`; cấn trừ cùng ý ở `so-khach-v7-offset-ui.js`)
   - Dùng khi: tạo bản ghi tiền mới: phiếu thu, cấn trừ hai sổ.
   - Không dùng khi: sửa một ô đã có (mẫu 1).
   - Bắt buộc: hai bước cùng một khung, hàng nút đứng yên, bấm đúp ở bước đầu không làm ghi; bảng tóm tắt từng dòng (số tiền to nhất, hình thức, ngày, ghi chú, chứng từ, tháng của phiếu khi khác tháng đang xem); tổng còn nợ trước → sau do model tính, đứng ngay trên nút; nghi trùng hay nghi nhầm đơn vị thì phải tích ô "Vẫn ghi" / "Đúng số này" mới ghi được; tiêu điểm vào bảng tóm tắt, không vào nút Ghi, để Enter hai lần không ghi luôn; hai nút "Sửa lại" và "Ghi phiếu"; sổ tạm ngưng tự cập nhật khi khung đang mở để số trước → sau không đổi dưới tay.
4. **Hộp giữa màn có số tính thử** (`so-khach-v7-row-ask-ui.js`)
   - Dùng khi: xóa hay hủy dòng, hủy phiếu: việc làm mất dòng khỏi tổng.
   - Không dùng khi: câu có/không không làm mất dòng (mẫu 2).
   - Bắt buộc: liệt kê các dòng bị ảnh hưởng; nợ trước → sau do máy chủ tính thử (chạy lệnh rồi hoàn tác, không ghi gì); nút đỏ chỉ bấm được khi đã có số tính thử; hủy phiếu bắt buộc lý do; lỗi của lệnh thật hiện ngay trong hộp; phần còn lại của trang bị chặn (`cong-no-modal.js`).
5. **Băng kết quả kèm lối hoàn tác** (hàm `done` trong `so-khach-v7-entry-ui.js`)
   - Dùng khi: vừa ghi xong việc đụng tiền: nói đã ghi gì và trừ vào tháng nào.
   - Không dùng khi: lỗi của một ô hay một dòng (hiện tại chỗ, mẫu 1); còn chờ người trả lời (mẫu 2–4).
   - Bắt buộc: `role="status"`; thấy trọn băng và nút hoàn tác ngay sau khi ghi, ở mọi cỡ màn (Sổ khách: băng nổi góc dưới, không đẩy bảng, tự tắt sau khoảng 12 giây và đứng lại khi rê chuột hay tiêu điểm ở trong; băng nhắc một việc người dùng còn phải làm thì không tự tắt); dòng vừa ghi tô 3 giây; có lối hoàn tác ngay ("Hủy phiếu vừa ghi" mở hộp hủy với lý do điền sẵn, người dùng tự bấm); nút Đóng.
6. **Dấu góc ô kèm danh sách** (`so-khach-v7-ps-ui.js`, kiểu `.ps-mark`, `.ps-pop`, `.ps-asks`)
   - Dùng khi: một ô trong bảng số có việc chờ người trả lời, nhiều dòng cùng có, và số trong ô phải giữ nguyên để cột cộng ra đúng tổng.
   - Không dùng khi: cả dòng có vấn đề (nhãn cạnh số cont, nền dòng); lỗi vừa gõ (hiện tại ô, mẫu 1); câu hỏi chặn việc đang làm (mẫu 2).
   - Bắt buộc: dấu không chiếm chỗ của số; cả ô bấm được, có `aria-label` đủ câu hỏi; chú thích rê chuột chỉ là lối xem nhanh, mọi chữ trong đó cũng có ở hộp và danh sách; có câu đếm bấm được để mở danh sách (Sổ khách: trên thanh bảng chuyến khi đang lọc); trả lời trong danh sách thì tiêu điểm sang dòng kế, không vào nút.
7. **Công thức của ô** (`so-khach-v7-cong-thuc-ui.js`, kiểu `.calc-box`, `.calc-src`)
   - Dùng khi: một ô trong bảng số là kết quả máy tính từ các ô cùng hàng, người xem cần biết nó từ đâu ra.
   - Không dùng khi: ô người gõ (mẫu 1); phép tính đã bày sẵn trên màn (khối nợ đầu tháng, phát sinh, khách trả); số không cộng ra được từ các ô đang thấy (nói thẳng là số ghi sẵn).
   - Bắt buộc: có chỗ sẵn trên thanh của bảng, không đẩy bảng và không che hàng đang xem; mỗi số cùng màu với viền ô nguồn, màu ô đang chọn để riêng; tên ô nguồn có trong chữ cho trình đọc màn hình; chỉ hiện khi cộng lại đúng số đang có; không bắt chuột.
8. **Lọc việc còn thiếu ngay trong bảng** (`so-khach-v7-kieu-bang-ui.js`, nút `.todo-filter`)
   - Dùng khi: một bảng dài có nhiều loại việc nằm rải ở nhiều dòng, người làm cần đi hết từng việc mà không phải dò.
   - Không dùng khi: việc nằm ngoài bảng (dải việc của trang); chỉ có một loại việc và đã có danh sách riêng.
   - Bắt buộc: nút ghi số dòng còn việc, hết việc thì không có nút; mỗi việc có dấu ở đúng ô phải làm; bật lên thì tiêu điểm vào ô đầu tiên, ghi xong thì sang ô kế tiếp; dòng tổng ẩn khi đang lọc; bấm lại, Esc hay đổi tháng là về đủ bảng; dòng chỉ ẩn bằng CSS nên số cộng không đổi.
9. **Ghi chú gắn vào ô, như Excel** (`so-khach-v7-ghi-chu-ui.js`, kiểu `.has-note`, `.note-box`)
   - Dùng khi: người dùng muốn nhớ một điều về một ô, chữ ngắn, không phải việc phải làm và không đổi số nào.
   - Không dùng khi: chữ đó là việc chờ trả lời (mẫu 6); là lý do bắt buộc của một lệnh tiền (hỏi ngay trong lệnh); cần nhiều người trao đổi qua lại.
   - Bắt buộc: thêm bằng chuột phải ở chính ô đó (Shift+F2 khi dùng phím), không bắt ra cuối dòng; ô đang gõ hay đang bôi chữ thì để menu của trình duyệt; góc khác màu với dấu việc phải làm, dòng không cao thêm; cột bị ẩn thì ghi chú hiện ở ô khác kèm tên cột; rê chuột và Tab đều đọc đủ chữ, có người ghi và ngày; bấm ô vẫn là sửa ô; bấm ra ngoài thì ghi, lệnh bị từ chối thì khung mở lại đúng chữ vừa gõ; chép ô không kèm ghi chú; Lịch sử giữ chữ cũ.
10. **Hộp nhỏ cạnh ô** (`so-khach-v7-fee-ui.js`, kiểu `.fee-drawer`; đặt chỗ bằng `ctx.placeAtCell`)
   - Dùng khi: một ô trong bảng số là tổng của vài dòng con, người làm cần xem, sửa, thêm từng dòng con.
   - Không dùng khi: ô chỉ có một số (mẫu 1); có câu máy hỏi (mẫu 6); danh sách con dài hơn nửa màn (hộp giữa màn).
   - Bắt buộc: không che hàng đang sửa; có mũi nhọn chỉ vào ô; dòng con và dòng thêm chung một bảng, số thẳng một mép, không nhắc lại tổng hàng đã có; mở là con trỏ ở ô số của dòng thêm; Esc đóng và trả tiêu điểm về ô; bấm ra ngoài thì đóng, trừ khi còn số chưa lưu; bảng vẽ lại thì chữ đang gõ còn nguyên.
11. **Bảng cấu hình: đọc trước, sửa ở màn riêng** (`so-khach-v7-price-ui.js`, kiểu `.pm-view`, `.pm-edit`, `.price-foot`)
   - Dùng khi: người làm mở một bảng cấu hình chủ yếu để xem, lâu lâu mới đổi, và đổi xong cả bảng mới lưu một lần (Bảng giá).
   - Không dùng khi: mỗi ô lưu ngay và gõ cả ngày (mẫu 1); tạo một bản ghi tiền (mẫu 3).
   - Bắt buộc: lúc mở không có ô gõ, chỉ một nút chính; bấm vào một số là tới đúng ô sửa của số đó; màn gõ để giá trước cạnh ô mới, ô đã đổi nền vàng; hai nhóm số dễ lẫn thì khác màu ở đầu cột và có chú thích cùng màu; lỗi, câu hỏi, câu báo ở chân hộp, hiện hay tắt đều không đẩy hàng đang gõ (hộp ghim mép trên); nút đi tiếp dẫn tới bước xem lại; rời khi đã gõ thì hỏi.

## Cấu trúc 3 trang (đề xuất)

1. **Nhìn nhanh** (`dashboard-tong-quan-v4`): hero tổng nợ + đường 12 tháng → aging thanh ngang → nợ mới vs đã thu → cơ cấu aging theo tháng → khách nợ nhiều nhất (hàng thanh) → việc cần làm (đếm) → 2 khối đề xuất.
2. **Chi tiết** (`dashboard-tong-quan-v3`): dải 4 KPI → aging → khách nợ nhiều nhất → theo mặt hàng → hôm nay → việc cần làm → 2 khối đề xuất.
3. **Đòi nợ** (`danh-sach-doi-no`): heat map khách × nhóm tuổi + bảng khách cần chú ý.

## Áp dụng

Token sống ở `cong-no-theme.css`; trang thật nạp file đó, riêng Sổ khách chép biến vào `so-khach-v7-priority.css` (xem mục Màu). Màu viết thẳng còn sót được `lint:tok` giữ mức trần, chỉ được giảm. Mockup tham chiếu sống trong `preview/mockups/` (serve bằng `python -m http.server` từ thư mục mockups).
