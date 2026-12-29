# Báo cáo tháng

## Có gì

Một tờ nhóm theo khách, có ô tìm, chọn tháng, thu/mở nhóm và hai bộ lọc. Xem [BCT-001](../../../../product/initiatives/bct-001.md).

## Vào bằng đường nào

Mở `/bao-cao-thang.html`, chọn tháng. Bắt đầu mỗi việc từ tờ mở hết, ô tìm trống, Tất cả chuyến.
- Bấm Web thiếu, đọc ngày, booking và lý do của từng dòng ngay trên tờ.
- Cuộn từ khách đầu đến cuối, đối chiếu đơn giá, phụ phí và thành tiền. Không cần mở từng sổ.
- Bấm Chưa giá một lần, so số trên nút với các dòng hiện ra. Đối chiếu với Sổ khách bằng test hai màn trong BCT-001.

## Ảnh chụp giao diện

```json
{
  "page": "bao-cao-thang.html",
  "viewports": [[1280, 560]],
  "states": [
    {"name":"tat-ca","note":"Khách mở sẵn, giá trên từng dòng","steps":[{"waitFor":"#sheet .price >> nth=0"}]},
    {"name":"web-thieu","note":"Chuyến thiếu và lý do","steps":[{"click":"#show-thieu"},{"waitFor":"#sheet .why >> nth=0"}]},
    {"name":"chua-gia","note":"Một lần bấm từ tờ đầy đủ","steps":[{"click":"#show-chua-gia"},{"waitFor":"#show-chua-gia[aria-pressed=true]"}]}
  ]
}
```

## Chỗ hay lừa

Bản thử dùng tháng 11 giả. Không so tổng của bản này với một sổ giả khác bộ dữ liệu.
Chờ kiểm khác chưa giá. Khi chưa so được booking, thiếu thông tin để kết luận đủ chuyến.
