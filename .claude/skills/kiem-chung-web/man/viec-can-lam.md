# Việc cần làm

Việc chi tiết còn dở trên từng sổ web, cho quản lý ([`HANG-CHO-01`](../../../../docs/decisions/hang-cho-01.md)). Trang `viec-can-lam.html`, test
`test-viec-can-lam-table-browser.js`, `test-viec-can-lam-gia-tuyen-browser.js`. Tab Số nợ lệch, bảng đối chiếu với Sheet sổ nợ, nút giải
thích và khối "Sheet cần sửa" gỡ 10/12/2026; ô phiếu thu và giá từ Sheet sổ nợ, chọn nhiều sổ để ghi một lượt gỡ 11/12/2026
([spec gỡ mã theo Sheet](../../../../specs/go-ma-theo-sheet-so-no.md)).

## Có gì

- Dòng đầu: Sheet sổ nợ đã thôi dùng từ ngày nào, web là sổ chính.
- Bảng "N sổ còn việc": mỗi sổ một dòng, cột Giá chuyến, Chuyến cần xử lý, Thiết lập sổ; từ 5 sổ có nút lọc theo loại việc và dòng Cộng.
- Bấm tên sổ hay một ô việc: mở chi tiết ngay dưới dòng (giá chuyến nhập tay, chuyến cần xem, chuyến mới, ô chữ khác).
- Trong chi tiết sổ, gõ giá theo tuyến rồi ghi một lượt; Hoàn tác lần vừa ghi.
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
     "steps": [{"waitFor": ".work-row >> nth=0"}, {"click": "[data-book=\"2\"] .book-name"}, {"waitFor": "#book-detail-2"}]}
  ]
}
```

## Chỗ hay lừa

- Bảng vẽ lại khi số mới về (mỗi lần mở tab, sau mỗi lần ghi): chờ `.work-row`, đừng chờ theo giây.
- Dưới 5 sổ thì không có nút lọc hay dòng Cộng; dữ liệu giả có 3 sổ.
- Bản thử không ghi gì: nút ghi chỉ chứng minh hộp xem lại, không chứng minh máy chủ nhận.
