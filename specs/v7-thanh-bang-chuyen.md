# Sổ khách: thanh trên bảng chuyến chỉ dùng hình (THANH-CHUYEN-01)

**Cập nhật 23/12/2026:** thứ tự nút trên thanh và hai nút Đối soát, Chi tiết đã thay, theo [Sổ khách: một tờ](so-khach-mot-to.md).

Trạng thái: ĐÃ CHỐT hướng chỉ dùng hình, tối giản (người dùng, 19/12/2026); chi tiết là cách làm của Claude. [Quyết định](../docs/decisions/thanh-chuyen-01.md).

## Người dùng và luồng

Người nhập và người kiểm công nợ mở một sổ, làm việc ở bảng chuyến cả ngày. Thanh phía trên chỉ cần thấy khi đổi cách xem hoặc mở một cài đặt, phần còn lại của thời gian không được tranh chỗ với số.

1. Đổi Đối soát hay Chi tiết, ẩn hay hiện cột phí trống: bảng đổi, các nút đứng yên nên bấm lại được ngay tại chỗ.
2. Bấm ô Thành tiền: công thức hiện giữa thanh, bảng không nhảy.
3. Quên một hình nghĩa là gì: rê chuột hoặc Tab tới, chú thích ghi tên và trạng thái.

## Đối chiếu dữ liệu và code hiện có

Không có API mới. Đo trước khi sửa (dữ liệu giả, 1920px): giữa thanh trống 927px; nút cao 40 và 36px lẫn nhau; nút ẩn cột đổi chữ làm nút cạnh nó nhảy 12px; hàng công thức 32px luôn chiếm chỗ; 8 trên 17 tuyến bị cắt.

| Việc | Chỗ |
| --- | --- |
| Kiểu của cả thanh, cỡ nút, chiều cao `--fx` | `so-khach-v7-thanh-chuyen.css` |
| Tên bảng, nhóm cách xem, nút con mắt | `so-khach-v7-month-ui.js`, `so-khach-v7-kieu-bang-ui.js` |
| Xếp nhóm cài đặt và việc làm | `renderShell` ở `so-khach-v7-ui.js` |
| Công thức giữa thanh | `so-khach-v7-cong-thuc-ui.js`, `so-khach-v7-cong-thuc.css` |
| Chú thích khi rê chuột hay Tab tới | `data-tip.js` |
| Chia bề ngang cột | `so-khach-v7-chia-cot.js` |

## Hành vi và bất biến

- Nút nào trên thanh cũng có `aria-label` và `data-tip`, không dùng `title`.
- Nút con mắt giữ một tên đọc "Hiện N cột phí trống", trạng thái ở `aria-pressed`. Bấm xong tiêu điểm ở lại nút.
- Thanh cao 44px (48px từ 1100px trở xuống), dính trên tiêu đề cột. Công thức dài hơn hai dòng thì đè lên tiêu đề cột, không đẩy bảng.
- Câu lỗi của Sheet giữ dạng chữ vì là lời báo, không phải nút. Thiếu chỗ thì cắt bằng "…"; chú thích có đủ câu ở nút làm mới. Câu "STT nhảy số theo sổ gốc" bỏ ngày 23/12/2026.
- Đang tính VAT thì bảng có cột VAT 8%, nên màu nền của nút không phải dấu hiệu duy nhất.

## Tiêu chí nghiệm thu

- [x] `test-so-khach-v7-kieu-bang-browser.js`, ca "Thanh bảng chuyến": 1920, 1265, 800px mọi nút cùng cỡ; ẩn cột, xem công thức, đang lấy từ Sheet thì nút và dòng đầu bảng không đổi chỗ; công thức không đè nút.
- [x] `test-so-khach-v7-chu-browser.js`: nút không có chữ, có chú thích và tên đọc; chú thích hiện khi rê chuột.
- [x] `test-so-khach-v7-chia-cot.js`: chỗ dư cho Tuyến, Shipper trước tên cột phí.
- [ ] Người dùng dùng thử trên sổ thật: nhận ra từng hình mà không phải rê chuột lại nhiều lần.

Còn lại: ở 1280px, tháng có đủ bảy cột phí trống thì tuyến dài vẫn bị cắt vì thiếu chỗ; bấm con mắt để nhường chỗ, hoặc rê chuột vào ô để thấy đủ.

## Ảnh chụp giao diện

```json
{
  "page": "so-khach-v7-live.html",
  "viewports": [[1920, 1000], [1280, 560], [1265, 560], [1000, 800], [800, 900], [414, 896], [390, 844], [360, 740]],
  "states": [
    {"name": "mo-so", "note": "mở sổ giả ở tháng hiện tại", "steps": [{"waitFor": ".entry-open"}, {"waitFor": ".trip-card"}]}
  ]
}
```
