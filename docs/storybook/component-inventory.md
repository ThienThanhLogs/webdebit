# Kiểm kê thành phần giao diện

Lập 20/12/2026 trên `origin/main` `36698b90`. Đường dẫn file tính từ `cong-no-web-handoff/preview/`.

**Tình trạng**

- **Thật**: có thành phần dùng chung, gọi lẻ được.
- **Chưa tách**: web có giao diện này, nhưng nằm trong mã của từng màn.
- **Bản thử**: chỉ có trong prototype.
- **Không có**: web chưa từng có.

**Story**: ✔ có story · A có qua adapter · — chưa có.

Không mục nào trong danh sách chỉ có ở prototype: bản đề xuất Phase 04 (PR 1101) vẽ lại những thứ web đã có.

## Actions

| Thành phần | Tình trạng | Nguồn | Story | Phụ thuộc, ghi chú |
| --- | --- | --- | --- | --- |
| Primary button | Thật | `cong-no-thanh-phan.css` `.cn-btn.is-primary` | ✔ | Chỉ CSS |
| Secondary button | Thật | `.cn-btn` | ✔ | Chỉ CSS |
| Ghost button | Thật | `.cn-btn.is-quiet` | ✔ | Chỉ CSS |
| Destructive button | Thật | `.cn-btn.is-danger` | ✔ | Chỉ CSS |
| Icon button | Chưa tách | Thanh bảng chuyến, nút `⋯` của dòng | A | Mỗi màn một lớp; hình viết thẳng trong mã |
| Segmented control | Chưa tách | `so-khach-v7-kieu-bang-ui.js` `.trip-view` | A | Đọc `ctx` của Sổ khách |
| Split button | Không có | | — | |

Nút không có cỡ lớn nhỏ và không có kiểu "đang tải" riêng; lúc chờ, màn khóa nút và đổi chữ.

## Form Controls

| Thành phần | Tình trạng | Nguồn | Story | Phụ thuộc, ghi chú |
| --- | --- | --- | --- | --- |
| Text input | Thật | `.cn-field`, `.cn-input` | ✔ | Chỉ CSS |
| Numeric input | Chưa tách | Số ngày, phần trăm ở từng màn | — | |
| Money input | Chưa tách | `so-khach-v7-entry-ui.js`, `so-khach-v7-edit-ui.js` | ✔ ghép | Ô và hàm đọc tiền là thật, phần nối do story viết |
| Date input | Chưa tách | Ô ngày có sẵn của trình duyệt | — | |
| Search input | Chưa tách | `app-nav.js`, `tim-cont.js` và từng trang | — | Ô tìm khách gọi API |
| Checkbox | Chưa tách | Ô tích dòng chuyến | A | Chưa có lớp chung |
| Radio | Chưa tách | `khach.html`, `nguoi-dung.html`, `zalo-chat.html` | — | |
| Toggle | Chưa tách | `noi-wechat-ui.js` `.nwx-gat` | — | Chỉ trang Nối WeChat có |
| Select | Thật | `select.cn-input` | ✔ | Chỉ CSS |
| Textarea | Thật | `textarea.cn-input` | ✔ | Chỉ CSS |

## Data Display

| Thành phần | Tình trạng | Nguồn | Story | Phụ thuộc, ghi chú |
| --- | --- | --- | --- | --- |
| Badge, Counter | Thật | `.cn-count` | ✔ | Chỉ CSS |
| Status label | Thật | `.cn-tag` | ✔ | Chỉ CSS |
| Amount | Thật | `CongNoFormat.moneyHtml` | ✔ | Hàm thuần, tính bằng BigInt |
| Currency | Thật | tham số `unit` của `moneyHtml` | ✔ | Chỉ VND |
| Empty value | Thật | `moneyHtml(null)` | ✔ | Ra `—`, khác số 0 |
| Customer name | Chưa tách | Đầu sổ, bảng Nợ tháng, Tổng quan | A | |
| Container number | Chưa tách | `so-khach-v7-trips-ui.js` | A | |
| Truncated text | Chưa tách | Cắt chữ bằng CSS ở từng màn | A | Bảng chuyến, "Chữ dài bị cắt" |

## Navigation

| Thành phần | Tình trạng | Nguồn | Story | Phụ thuộc, ghi chú |
| --- | --- | --- | --- | --- |
| Sidebar | Chưa tách | `app-nav.js`, `app-nav.css` | A | Tự gắn vào trang, tự gọi API đếm việc |
| Month selector | Chưa tách | `so-khach-v7-month-ui.js` | A | Đọc `ctx` |
| Tabs | Chưa tách | `theo-doi-tab.js`, `bot-zalo.html` | — | |
| Breadcrumb | Chưa tách | `doi-xe-ui.js` `.dx-crumb` | — | Chỉ Đội xe có |
| Back navigation | Chưa tách | `tong-quan-quay-lai.js` | — | Chỉ nhớ vị trí, dùng nút lùi của trình duyệt |

## Feedback

| Thành phần | Tình trạng | Nguồn | Story | Phụ thuộc, ghi chú |
| --- | --- | --- | --- | --- |
| Toast | Thật | `cong-no-thong-bao.js` | ✔ | Cần DOM, không gọi API |
| Validation message | Thật | `.cn-error` | ✔ | Xem mục tương phản bên dưới |
| Alert, Inline warning | Chưa tách | Dải nhắc đầu Sổ khách và từng màn | A | Trong story Việc cần xem |
| Loading | Chưa tách | `.loading` ở `cong-no-theme.css`, câu "Đang tải" từng màn | — | |
| Skeleton | Không có | | — | |
| Empty state | Chưa tách | Câu riêng của từng màn | ✔ | Story của Bảng chung |
| Error state | Chưa tách | Câu riêng của từng màn | — | |

## Overlays

| Thành phần | Tình trạng | Nguồn | Story | Phụ thuộc, ghi chú |
| --- | --- | --- | --- | --- |
| Dropdown, Context menu | Thật | `cong-no-menu.js` `CongNoMenu.open` | ✔ | Cần DOM |
| Column menu | Thật | `so-khach-v7-cot-phi-menu.js` | ✔ | Hàm dựng các mục, hiện bằng menu chung |
| Modal | Thật | `cong-no-modal.js` `CongNoModal.open` | ✔ | Ba loại: xem, nhập, hỏi lại |
| Confirmation dialog | Thật | `CongNoModal.open({ kind })` | ✔ | |
| Tooltip | Thật | `data-tip.js`, `.tip` | — | Gọi lẻ được, nên làm story sớm |
| Popover | Chưa tách | `so-khach-v7-ps.css` `.ps-pop-body`, hộp đổi khách | — | |
| Bottom sheet | Chưa tách | `so-khach-v7-phone-ui.js` `.ph-sheet` | — | Chỉ ở khổ điện thoại |

## Data Grid

| Thành phần | Tình trạng | Nguồn | Story | Phụ thuộc, ghi chú |
| --- | --- | --- | --- | --- |
| Table header, Column header | Thật | `.cn-table`, `CongNoThanhPhan.table` | ✔ | Sổ khách dùng bảng `.ledger` riêng: A |
| Sort indicator | Chưa tách | `dashboard-v7.js`, `hoi-dap-man.js` | — | |
| Normal row, Hovered row | Thật | `.cn-table tr` | ✔ | |
| Selected row | Chưa tách | `.ledger`, ô tích dòng | A | |
| Editable cell | Chưa tách | `so-khach-v7-edit-ui.js` | A | Gọi API khi ghi; adapter dùng sổ giả |
| Formula bar | Chưa tách | `so-khach-v7-cong-thuc-ui.js` | A | Nằm ở thanh bảng chuyến, thấy ở story cả màn |
| Frozen column | Thật | `.cn-pin`, `.cn-pin-end` | ✔ | |
| Missing value | Thật | `.cn-money.is-blank` | ✔ | "chưa có giá" của Sổ khách: A |
| Summary row, Total row | Thật | `tr.is-total` | ✔ | Dòng Cộng của Sổ khách: A |
| Bulk action toolbar | Chưa tách | `.row-bar` | A | |

## Financial Components

| Thành phần | Tình trạng | Nguồn | Story | Phụ thuộc, ghi chú |
| --- | --- | --- | --- | --- |
| Current balance | Chưa tách | Đầu sổ, `so-khach-v7-head-ui.js` | A | Số lấy từ API, trang không tự cộng |
| Monthly, Historical balance | Chưa tách | `so-khach-v7-month-ui.js` `.month-stats` | A | |
| Provisional amount | Thật | `moneyHtml(…, { pending })` | ✔ | Không vào tổng |
| Payment record | Chưa tách | `so-khach-v7-pay-ui.js` | A | |
| Payment allocation | Chưa tách | `so-khach-v7-pay-ui.js` `.receipt-allocation` | A | Máy chủ phân bổ; sổ giả không làm bước này |
| Financial adjustment | Chưa tách | `so-khach-v7-edit-ui.js`, `so-khach-v7-offset-ui.js` | — | |
| VAT status | Chưa tách | `so-khach-v7-vat-ui.js` | — | |
| Transaction preview | Chưa tách | Bước xem lại của `so-khach-v7-entry-ui.js` | — | |

## Business Patterns

| Thành phần | Tình trạng | Nguồn | Story | Phụ thuộc, ghi chú |
| --- | --- | --- | --- | --- |
| Missing price | Chưa tách | `so-khach-v7-trips-ui.js` | A | |
| Missing freight | Chưa tách | `so-khach-v7-trips-ui.js` | — | Sổ có cột Cước tàu |
| Pending surcharge | Chưa tách | `so-khach-v7-ps-ui.js` | A | |
| Payment entry | Chưa tách | `so-khach-v7-entry-ui.js` | A | |
| Booking discrepancy | Chưa tách | `may-chay-booking.js` | — | |
| Sheet discrepancy | Chưa tách | `so-khach-v7-sheet-ui.js` | — | |
| Customer search | Chưa tách | `app-nav.js`, `tim-cont.js` | — | Gọi API |
| Debit note preview | Chưa tách | `debit-note-v4.js`, `so-khach-v7-debit-ui.js` | — | |

## Vì sao Sổ khách chưa tách được

Các file `so-khach-v7-*-ui.js` là hàm nhận `ctx`, đối tượng giữ dữ liệu, phần tử trang và lệnh gọi API của cả màn. Không có `ctx` thì không vẽ được một ô. Tách thành phần nào phải đổi chỗ đó thành hàm nhận dữ liệu và trả HTML; thứ tự nằm ở [kế hoạch](migration-plan.md).

## Soát token (chỉ ghi nhận, chưa sửa)

Story `01 Foundations › Token › Soát token` tự đếm từ CSS đang chạy, nên luôn mới hơn bảng này.

| Điểm | Chi tiết | Nên làm |
| --- | --- | --- |
| Trùng tên, khác nghĩa | `--head` là **màu** (`#f3f5f8`) ở `cong-no-theme.css`, là **chiều cao** (52px, 44px) ở CSS Sổ khách | Đổi tên biến chiều cao |
| Cùng tên, nhiều giá trị | `--bar`, `--cols`, `--fx`: chiều cao thanh đổi theo khổ màn | Có chủ đích, không cần sửa |
| Khai lặp | 40 token khai y hệt ở theme và `so-khach-v7-priority.css` | Cho Sổ khách nạp theme rồi bỏ bản lặp |
| Chưa có token | Khoảng cách, z-index, chuyển động | Đặt token theo nhịp 4, 8, 12, 16, 20 đã có trong DESIGN.md |
| Cỡ chữ ngoài thang | 13.5, 14.5, 17, 20, 26, 30, 40px | Quy về thang; `lint:tok` đã chặn phát sinh thêm |
| Biểu tượng | Mỗi màn tự viết đường vẽ | Gom về một bộ chung |
| Tương phản | Chữ `.cn-error` (`#c8322f`) trên nền trang (`#e9ecf0`) dưới mức 4,5 | Web luôn đặt ô nhập trên thẻ trắng nên chưa lộ; đừng đặt lỗi thẳng lên nền xám |
| Mã còn mà màn không hiện | `.chip-work` (số việc trên tháng) vẽ ra rồi bị ẩn ở `so-khach-v7-priority.css:134` | Bỏ phần vẽ nếu không dùng lại |
