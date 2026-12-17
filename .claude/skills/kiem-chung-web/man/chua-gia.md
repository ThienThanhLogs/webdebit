# Chưa giá

Gõ giá chuyến của mọi sổ ở một chỗ: giá gợi ý sẵn trong ô, tích hàng nào ghi hàng đó. Mọi người dùng đều mở được. Trang `chua-gia.html`, test `test-chua-gia-browser.js` và `test-chua-gia-model.js`.

## Có gì

- Bảng gom theo khách, mỗi hàng một tuyến: chuyến, ngày, giá booking, giá chuyến trước, ô giá, ô Ghi. Giá booking khác chuyến trước thì chữ vàng.
- Enter ở ô nhận giá gợi ý và xuống hàng dưới; gõ giá khác thì hàng tự tích; gõ được cả phụ phí sau dấu cộng.
- Bung hàng nhiều chuyến để sửa giá một chuyến.
- Ô tích ở tên khách: tích cả sổ trừ hàng chữ vàng; bấm lần nữa thì bỏ tích hết.
- Tên khách hiện còn nợ trước → sau; nút đầu trang ghi mọi hàng đã tích, rồi có Hoàn tác.

## Vào bằng đường nào

- Menu trái, mục Chưa giá; viên chuyến chưa giá ở Tổng quan; hoặc mở thẳng `/chua-gia.html`.
- Tên khách là link mở Sổ khách, lọc sẵn chuyến chưa giá.

## Ảnh chụp giao diện

```json
{
  "page": "chua-gia.html",
  "viewports": [[1280, 560]],
  "states": [
    {"name": "1-mo-trang", "note": "mở trang: giá gợi ý chữ nhạt, chưa hàng nào tích, nút Ghi tắt",
     "steps": [{"waitFor": "tbody[data-book=\"2\"] [data-cell]"}, {"waitFor": "#cg-write:disabled"}]},
    {"name": "2-nhan-gia", "note": "Enter nhận giá gợi ý: hàng tích, còn nợ trước → sau, nút Ghi đếm chuyến",
     "steps": [{"waitFor": "tbody[data-book=\"2\"] [data-cell]"}, {"focus": "[data-cell] >> nth=0"}, {"press": "Enter"}, {"waitFor": "#cg-write:has-text(\"Ghi 6 chuyến\")"}]},
    {"name": "3-bung-hang", "note": "bung hàng nhiều chuyến: mỗi chuyến một ô giá",
     "steps": [{"waitFor": "tbody[data-book=\"2\"] [data-cell]"}, {"click": "[data-open] >> nth=0"}, {"waitFor": ".cg-sub >> nth=5"}]},
    {"name": "4-ghi-xong", "note": "ghi cả một sổ: dải kết quả có Hoàn tác, sổ đó rời bảng",
     "steps": [{"waitFor": "tbody[data-book=\"2\"] [data-cell]"}, {"check": "[data-pick-book=\"2\"]"}, {"click": "#cg-write"}, {"waitFor": "[data-undo]"}]}
  ]
}
```

## Chỗ hay lừa

- Bảng hiện dần: hàng của sổ đầu có trước, sổ cuối có sau. Chờ ô của đúng sổ cần bấm, không chờ ô đầu tiên của trang.
- Sổ cuối của dữ liệu giả cố ý đọc lỗi lần đầu để thấy dòng "Thử lại"; đó không phải trang hỏng.
- Chữ nhạt trong ô là giá gợi ý thật (không phải placeholder): đọc `value` thì thấy số dù chưa tích. Biết hàng có được ghi hay không phải nhìn ô tích.
