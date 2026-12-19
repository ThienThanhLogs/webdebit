# Thông tin cty

Tra thông tin xuất hóa đơn của khách và tài khoản nhận tiền, đọc từ Sheet thông tin khách hàng ([`THONG-TIN-CTY-01`](../../../../docs/decisions/thong-tin-cty-01.md)). Chỉ xem. Trang `thong-tin-cty.html`, test `test-thong-tin-cty-browser.js`.

## Có gì

- Danh sách khách, mỗi khách thu gọn: tên, tên trên hóa đơn, MST, nút Chép hóa đơn. Bấm thì bung đủ: thông tin xuất hóa đơn, bản shipper, ngân hàng của khách, dòng trên Sheet.
- Ô tìm: tên shipper, tên công ty, MST; không cần dấu, nhận chữ Hán. Còn một khách thì khách đó bung sẵn.
- Tài khoản nhận tiền: số tài khoản thấy ngay kèm nút Chép; bấm thì bung đủ các dòng như trên Sheet.
- Đầu trang ghi giờ web đọc Sheet lần cuối, nút Làm mới.

## Vào bằng đường nào

- Menu trái, nhóm Quản trị, thẻ Thông tin cty; hoặc mở thẳng `/thong-tin-cty.html`, thêm `?q=` để tìm sẵn.
- Muốn sửa thì sửa trên Sheet; trang không có ô nhập nào ngoài ô tìm.

## Ảnh chụp giao diện

```json
{
  "page": "thong-tin-cty.html",
  "viewports": [[1280, 560], [1265, 560], [390, 844]],
  "states": [
    {"name": "1-thu-gon", "note": "mở trang: mỗi khách hai dòng, tài khoản ở cột phải",
     "steps": [{"waitFor": ".ttc-customer >> nth=0"}, {"waitFor": ".ttc-account >> nth=0"}]},
    {"name": "2-mo-mot-khach", "note": "bấm một khách: ba khối và dòng trên Sheet",
     "steps": [{"click": ".ttc-customer summary h3 >> nth=0"}, {"waitFor": ".ttc-customer[open] .ttc-full"}]},
    {"name": "3-tim-con-mot", "note": "tìm theo MST: còn một khách thì bung sẵn",
     "steps": [{"fill": ["#customer-filter", "0100000037"]}, {"waitFor": "#customer-count:has-text(\"1 / 121\")"}, {"waitFor": ".ttc-customer[open] .ttc-full"}]},
    {"name": "4-khong-thay", "note": "tìm không có: câu báo",
     "steps": [{"fill": ["#customer-filter", "khong ai ten nay"]}, {"waitFor": "#customers .empty"}]}
  ]
}
```

## Chỗ hay lừa

- Nút Chép nằm trong phần bấm mở: bấm Chép không bung, không thu thẻ.
- Chưa gõ tìm thì chỉ vẽ 60 khách đầu; khách thứ 61 trở đi phải gõ mới thấy.
- MST là số máy chủ tách cho đầu trang debit note (`header.tax_id`); máy chủ không tách được thì chỗ đó để trống, không phải lỗi.
- Trên web thật tên dài tới 80 chữ và có khách 20 dòng ngân hàng. Sửa bố cục trang này thì đo lại bằng `scripts/soi-web-that.js --trang thong-tin-cty`.
