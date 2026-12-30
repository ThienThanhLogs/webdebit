# Đối chiếu chuyến

## Có gì

Hai bên: booking và web lệch chuyến nào; khách nào còn bao nhiêu chuyến chưa có giá. Có chọn tháng. Trước 30/12/2026 tên là Báo cáo tháng. Xem [BCT-001](../../../../product/initiatives/bct-001.md).

## Vào bằng đường nào

Mở `/bao-cao-thang.html` (menu: Đối chiếu), chọn tháng.
- Đọc số Booking, Web, chuyến lệch. Lấy Web trừ Booking, so với danh sách: chuyến web dư trừ chuyến web chưa có.
- Đọc lý do dưới từng chuyến "Web chưa có", bấm link chỗ xử lý. Lý do về sau danh sách vài giây.
- Bên phải bấm "Mở sổ": Sổ khách mở đúng khách, đúng tháng, lọc sẵn chuyến thiếu đơn giá.

## Ảnh chụp giao diện

```json
{
  "page": "bao-cao-thang.html",
  "viewports": [[1280, 560], [1265, 560], [390, 844]],
  "states": [
    {"name":"mo-trang","note":"Hai số, chuyến lệch kèm lý do, khách chưa có giá","steps":[{"waitFor":"#compare .why a >> nth=0"}]}
  ]
}
```

## Chỗ hay lừa

Bản thử dùng tháng 11 giả. Không so tổng của bản này với một sổ giả khác bộ dữ liệu.
Chờ kiểm khác chưa giá. Khi chưa so được booking, bên trái chỉ có câu báo, không có số.
Số chuyến booking không gồm các chuyến ở dòng "Chưa tính", nên có thể ít hơn số dòng đếm tay trên Sheet booking.
