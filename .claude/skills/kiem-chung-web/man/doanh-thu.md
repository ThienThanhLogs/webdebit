# Doanh thu

## Có gì

Một bảng như Excel: loại hàng (hoặc đường, khách) × 12 tháng, cả năm và phần trăm; đổi giữa doanh thu và số cont. Chỉ quản lý, chỉ xem. Xem [spec](../../../../specs/doanh-thu-ca-nam.md).

## Vào bằng đường nào

Mở `/doanh-thu.html`.
- Đọc hàng Tổng của một tháng, đổi sang Đường rồi Khách: hàng Tổng không đổi.
- Bấm Sầu riêng tươi: hai hàng con đường biển, đường bộ cộng lại bằng hàng mẹ.
- Rê chuột lên một ô (điện thoại: chạm một lần): số đủ đồng và số cont chưa có giá.
- Xem theo Khách rồi cuộn: Tổng và Cont chưa có giá vẫn nằm ở mép dưới.
- Bấm ↻: chữ đổi "Đang tính lại…", bảng vẫn xem được, vài giây sau (bản thử) giờ số liệu đổi.
- Tháng thiếu giá: đầu cột ghi "thiếu giá", nền vàng, không tô đậm nhạt.

## Ảnh chụp giao diện

```json
{
  "page": "doanh-thu.html",
  "viewports": [[1280, 560], [390, 844]],
  "states": [
    {"name":"1-loai-hang","note":"Mở trang: loại hàng × tháng, doanh thu","steps":[{"waitFor":".cn-table tfoot .lack"}]},
    {"name":"2-mo-hang","note":"Mở sầu riêng tươi theo đường","steps":[{"click":"[data-open=sau_tuoi]"},{"waitFor":".cn-table .sub >> nth=0"}]},
    {"name":"3-khach","note":"Xếp theo khách","steps":[{"click":"#by-khach"},{"waitFor":"#by-khach[aria-pressed=true]"}]},
    {"name":"5-dang-tinh","note":"Bấm tính lại","steps":[{"click":"#refresh-data"},{"waitFor":"#as-of.sheet-busy"}]},
    {"name":"4-so-cont","note":"Đổi sang số cont","steps":[{"click":"#metric [data-metric=cont]"},{"waitFor":"#metric [data-metric=cont][aria-pressed=true]"}]}
  ]
}
```

## Chỗ hay lừa

Số ở bản thử là bịa. Số trong bảng làm tròn tới triệu nên cộng tay có thể lệch 1 so với hàng Tổng; số đủ đồng nằm ở chú thích.
Đang xem số cont thì không có hàng Khoản không theo cont, cũng không có tháng thiếu giá: khoản đó không gắn cont nào.
