# Loại phụ phí

Danh mục loại phụ phí dùng chung cho mọi sổ ([`COT-PHU-PHI-02`](../../../../docs/decisions/cot-phu-phi-02.md)). Trang `loai-phu-phi.html`, test `test-loai-phu-phi-browser.js`.

## Có gì

- Ba nhóm: **Có cột ở mọi sổ** (kèm vị trí cột), **Không có cột chung** (tiền cộng vào cột Khác), **Đã ngừng dùng** (ẩn khi trống).
- Thêm loại: dòng nhập ngay trong thẻ, gồm tên và tính chất (Phí dịch vụ hoặc Chi hộ).
- Sửa một loại: đổi tên, đổi tính chất; trong dòng sửa có nút Ngừng dùng, hỏi lại ngay trên dòng.
- Dùng lại một loại đã ngừng.
- Loại hệ thống (Khác, Giảm trừ, Phụ phí ban đầu) chỉ xem, không có nút Sửa.
- Lịch sử 50 lần đổi gần nhất, mỗi lần một câu ngắn.

## Vào bằng đường nào

- Menu trái, nhóm Quản trị, thẻ Loại phụ phí; hoặc mở thẳng `/loai-phu-phi.html`.
- Dời hay ẩn cột phụ phí không làm ở đây: bấm tên cột trên Sổ khách.
- Thêm cột riêng cho một sổ: dấu + cạnh chữ Khác trên hàng tên cột của Sổ khách (`.fee-col-add`).

## Ảnh chụp giao diện

```json
{
  "page": "loai-phu-phi.html",
  "viewports": [[1280, 560]],
  "states": [
    {"name": "1-ba-nhom", "note": "mở trang: nhóm có cột, nhóm không cột, nhóm đã ngừng",
     "steps": [{"waitFor": "#cols .lpp-row >> nth=0"}, {"waitFor": "#off-card"}]},
    {"name": "2-them-loai", "note": "thêm một loại: câu báo đã thêm",
     "steps": [{"click": "#add-open"}, {"fill": ["[aria-label=\"Tên loại mới\"]", "Phí thử"]}, {"click": "[data-act=\"add-confirm\"]"},
               {"waitFor": "#flash:has-text(\"Đã thêm loại Phí thử\")"}]},
    {"name": "3-sua-trung-ten", "note": "đổi tên trùng loại khác: báo dưới ô, giữ chữ đang gõ",
     "steps": [{"click": "[aria-label=\"Sửa Neo\"]"}, {"fill": ["[aria-label=\"Tên loại\"]", "Ghép"]}, {"click": "[data-act=\"save\"]"},
               {"waitFor": ".lpp-error"}]},
    {"name": "4-ngung-dung", "note": "ngừng dùng: hỏi trên dòng rồi báo đã ngừng",
     "steps": [{"click": "[aria-label=\"Sửa Neo\"]"}, {"click": "[data-act=\"off\"]"}, {"click": "[data-act=\"off-confirm\"]"},
               {"waitFor": "#flash:has-text(\"Đã ngừng dùng Neo\")"}]}
  ]
}
```

## Chỗ hay lừa

- Nút Sửa của các dòng giống hệt nhau; chỉ tới đúng dòng bằng `aria-label` ("Sửa Neo"), không dùng thứ tự.
- Nút Ngừng dùng nằm trong dòng sửa, không nằm ngoài danh sách. Sau khi bấm, dòng hỏi lại và đứng sẵn ở Thôi.
- Câu báo `#flash` tự tắt sau 5 giây: chờ ngay sau thao tác, đừng chèn bước khác vào giữa.
- Mất kết nối giữa lúc thêm rồi bấm lại (mã chống ghi trùng), đọc danh mục lỗi kèm Thử lại: có trong test trình duyệt.
- Bản thử giữ danh mục trong RAM: không chứng minh máy chủ ghi, không chứng minh cột đổi theo ở Sổ khách.
