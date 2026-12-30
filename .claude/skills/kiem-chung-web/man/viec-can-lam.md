# Việc cần làm

Việc chi tiết còn dở trên từng sổ web, cho quản lý ([`HANG-CHO-01`](../../../../docs/decisions/hang-cho-01.md)). Trang `viec-can-lam.html`, test
`test-viec-can-lam-table-browser.js`, `test-viec-can-lam-gia-tuyen-browser.js`. Tab Số nợ lệch, bảng đối chiếu với Sheet sổ nợ, nút giải
thích và khối "Sheet cần sửa" gỡ 10/12/2026; ô phiếu thu và giá từ Sheet sổ nợ, chọn nhiều sổ để ghi một lượt gỡ 11/12/2026
([spec gỡ mã theo Sheet](../../../../specs/go-ma-theo-sheet-so-no.md)).

## Có gì

- Dòng đầu: Sheet sổ nợ đã thôi dùng từ ngày nào, web là sổ chính.
- Bảng "N sổ còn việc": mỗi sổ một dòng, cột Giá chuyến, Chuyến cần xử lý, Thiết lập sổ; từ 5 sổ có nút lọc theo loại việc và dòng Cộng. Đang lọc thì ghi "Đang xem n/N sổ" và dòng Cộng chỉ cộng các sổ đang hiện.
- Trên bảng, mỗi chuyến có thể thiếu phí một dòng chữ "Thiếu Bảo hiểm · khách · container · ngày", không nút, không đếm vào số trên menu; nhập phí xong thì tự hết ([`BAO-THIEU-PHI-01`](../../../../docs/decisions/bao-thieu-phi-01.md)).
- Bấm tên sổ: mở cả chi tiết. Bấm một ô việc: mở đúng nhóm đó, hàng thẻ trên đầu chi tiết chuyển sang nhóm khác hoặc "Mọi việc".
- "Mở trong sổ" tới đúng tháng, đúng chuyến ở Sổ khách, mở luôn hộp phụ phí hay khung đối chiếu booking; ở đó có "Về Việc cần làm". Back, tải lại giữ bộ lọc, sổ, nhóm và dòng vừa bấm.
- Nhóm "Booking đã bỏ" (nhãn đỏ "booking bỏ"): chuyến máy lấy từ booking mà booking không còn. Mỗi dòng ghi lý do: "Booking đã xóa" (MAY-XOA-CHUYEN-01) hoặc "Booking đã hủy" (dòng bị gạch ngang, BOOKING-GACH-01). Máy chỉ tự xóa chuyến chưa có tiền, sau khoảng 1 giờ. Hai loại cùng nút Xóa chuyến và Giữ.
- Phụ phí chia hai khối: chưa tính khách (cần xem, có số tiền, không dấu +; dấu + chỉ cho khoản lệch) và tách phí đã tính (giữ nguyên tổng).
- Bảng sổ là bảng chung (`cn-table`): tới 760px mỗi sổ một khối (tên, nút mở, rồi từng nhóm việc), 761–1100px cuộn ngang trong khung với cột Khách và nút mở ghim. Khung chi tiết đứng yên trong phần đang thấy, mỗi việc là thẻ, "Mở trong sổ" ngay dưới lời giải thích.
- Số tiền ghi đủ đồng kèm "đ" (không còn triệu "tr"); khoản phụ phí chưa tính khách hiện nhạt, không dấu +. Ô giá vẫn gõ bằng triệu.
- Khung xem lại giữ lý do đã gõ dở: bấm Thôi hay Esc rồi mở lại vẫn còn chữ, tới khi ghi xong.
- Trong chi tiết sổ, gõ giá theo tuyến rồi ghi một lượt; Hoàn tác lần vừa ghi. Giá lạ (cùng luật với Sổ khách, GIA-DON-VI-01: ngoài 1 triệu đến 1 tỷ, hay lệch từ 5 lần so với giá 90 ngày của sổ, xét từng chuyến theo ngày của nó) thì đầu bước xem lại có câu "Kiểm lại đơn vị: …"; chỉ nói, không chặn.
- Số trên menu Quản trị bằng số sổ còn việc ở đây.

## Vào bằng đường nào

- Menu trái, nhóm Quản trị, thẻ Việc cần làm (mặc định khi bấm Quản trị); hoặc mở thẳng `/viec-can-lam.html`.
- Từ số trên menu Quản trị ở mọi trang.
- Bot Hỏi đáp trả "việc cần làm" kèm link về trang này.

## Ảnh chụp giao diện

```json
{
  "page": "viec-can-lam.html",
  "viewports": [[1280, 560]],
  "states": [
    {"name": "1-so-con-viec", "note": "mở trang: dòng Sheet đã thôi dùng và bảng sổ còn việc",
     "steps": [{"waitFor": ".viec-status"}, {"waitFor": ".work-row >> nth=0"}]},
    {"name": "2-mo-mot-so", "note": "bấm tên sổ: chi tiết mở ngay dưới dòng",
     "steps": [{"waitFor": ".work-row >> nth=0"}, {"click": "[data-book=\"2\"] .book-name"}, {"waitFor": "#book-detail-2"}]},
    {"name": "3-dung-nhom", "note": "lọc Thiết lập sổ rồi bấm ô phụ phí: chỉ nhóm phụ phí mở, hai khối tách riêng",
     "steps": [{"click": "[data-filter=\"setup\"]"}, {"click": "[data-pill=\"4:ps\"]"}, {"waitFor": ".work-group[data-group=\"ps\"]"}]},
    {"name": "4-gia-ca-tuyen", "note": "gõ giá hàng Cả tuyến: điền xuống các chuyến, bấm ghi thì xem lại nêu khách, tuyến, số chuyến",
     "steps": [{"click": "[data-pill=\"3:missing\"]"}, {"fill": ["[data-group-price] >> nth=0", "48"]}, {"click": "[data-price-group] >> nth=0"}, {"waitFor": ".pending-action"}]}
  ]
}
```

## Chỗ hay lừa

- Bảng vẽ lại khi số mới về (mỗi lần mở tab, sau mỗi lần ghi): chờ `.work-row`, đừng chờ theo giây.
- Điện thoại 390px: đầu cột ẩn (nhãn nằm trong từng ô), nên đọc nhóm việc bằng chữ trên viên ("3 chưa giá"), không bằng tiêu đề cột.
- Dưới 5 sổ thì không có nút lọc hay dòng Cộng; dữ liệu giả có 8 sổ nên có đủ. Một sổ có thể ở nhiều nhóm: số của ba nút lọc cộng lại nhiều hơn số sổ là đúng.
- Tên khách trên thanh thẻ chỉ hiện khi dòng của khách đã cuộn khuất.
- Bản thử không ghi gì: nút ghi chỉ chứng minh hộp xem lại, không chứng minh máy chủ nhận.
