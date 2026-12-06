# Theo dõi việc

Bảng việc cho sếp ([`THEO-DOI-01`](../../../../docs/decisions/theo-doi-01.md), [`THEO-DOI-02`](../../../../docs/decisions/theo-doi-02.md)): hôm nay đã lên web những gì, việc nào đang làm, việc nào chờ sếp quyết. Chỉ quản lý thấy. Trang `theo-doi-viec.html`, test `test-theo-doi-browser.js` và `test-theo-doi-hom-nay-browser.js`.

## Có gì

- Ba tab: **Hôm nay** (mở sẵn), **Bảng cột**, **Lịch sử**.
- Tab Hôm nay: việc đang làm lúc này, dòng thời gian trong ngày, việc đã lên web hôm nay, khối lượng, lưới đóng góp; dải "Cần sếp quyết" chỉ hiện khi có việc chờ.
- Chọn ngày bằng hai nút mũi tên cạnh tiêu đề.
- Tab Bảng cột: bốn cột Sắp làm, Đang làm, Tạm dừng, Đã lên web; dải Cần sếp quyết ở trên, ẩn khi trống.
- Bấm một thẻ: hộp xem kiểu PR gọn, có mô tả, ảnh Trước/Sau, nút bấm thử, phần kỹ thuật đóng sẵn, lịch sử của thẻ.
- Thêm việc, sửa việc, kéo thẻ sang cột khác, xóa việc (phải bấm hai lần).
- Nút Màn trực (phóng to cho màn treo tường) và công tắc giao diện sáng/tối.

## Vào bằng đường nào

- Menu trái, nhóm Quản trị, mục Theo dõi việc; hoặc mở thẳng `/theo-doi-viec.html`.
- Tab Lịch sử còn vào được bằng link "Mọi việc đã làm theo ngày: Lịch sử →" cuối cột Đã lên web, và bằng địa chỉ có `#lich-su`.
- Hộp xem thẻ: bấm thẻ ở Bảng cột, hoặc bấm một việc trong danh sách "Đã lên web hôm nay" ở tab Hôm nay.
- Sửa việc: nút Sửa trong hộp xem thẻ. Thêm việc: nút "Thêm việc" trên thanh đầu trang, có ở mọi tab.
- Thẻ thật do Claude gõ từ PC bằng `tools/the_viec.py` (skill `bang-viec-cho-sep`) và do máy tự thêm theo PR; người dùng cũng thêm tay được.

## Ảnh chụp giao diện

```json
{
  "page": "theo-doi-viec.html",
  "viewports": [[1280, 560]],
  "states": [
    {"name": "1-hom-nay", "note": "mở trang: tab Hôm nay, có việc đã lên web",
     "steps": [{"waitFor": "body[data-loaded]"}, {"waitFor": "#done-list li >> nth=0"}]},
    {"name": "2-bang-cot", "note": "sang Bảng cột, thấy thẻ ở cột Đang làm",
     "steps": [{"click": "#t-bang"}, {"waitFor": ".td-col[data-col=\"dang\"] .td-card[data-id=\"v1\"]"}]},
    {"name": "3-mo-the", "note": "bấm thẻ: hộp xem có ảnh Trước và Sau",
     "steps": [{"click": "#t-bang"}, {"click": ".td-card[data-id=\"v1\"]"}, {"waitFor": ".td-shots figcaption >> nth=1"}]},
    {"name": "4-them-viec", "note": "thêm việc: thẻ mới hiện trên bảng",
     "steps": [{"click": "#t-bang"}, {"click": "#add-open"}, {"fill": ["#f-title", "Việc thử của bản đồ"]}, {"click": "#f-save"},
               {"waitFor": ".td-card-title:has-text(\"Việc thử của bản đồ\")"}]},
    {"name": "5-lich-su", "note": "tab Lịch sử: tiêu đề tuần",
     "steps": [{"click": "#t-lich-su"}, {"waitFor": "#weekTitle"}]}
  ]
}
```

## Chỗ hay lừa

- Trang mở ở tab Hôm nay, không phải Bảng cột: mọi kịch bản về thẻ phải bấm `#t-bang` trước.
- Kéo thẻ giữa các cột không lái được bằng kịch bản; chạy `test-theo-doi-browser.js` (ca "kéo thẻ sang cột khác").
- Ảnh bản thử của màn này ra giao diện tối (công tắc đứng ở Tối); các màn khác ra giao diện sáng.
- Dữ liệu giả tính theo giờ lúc chạy: "hôm nay" là ngày chạy lệnh. Đừng so ảnh hai ngày khác nhau từng điểm ảnh.
- Trong bản thử, link sang trang khác chỉ hiện câu "Bản thử chỉ có trang này." và không đi đâu.
- Máy chủ từ chối, máy chủ lỗi, tab quay lại thì tự đọc lại: bản thử không dựng được, có trong test trình duyệt.
- Ảnh Trước/Sau của thẻ giả là hình vẽ `data:`; bản thử không chứng minh đường tải ảnh và bản bấm thử thật từ máy chủ (`web/v7_theo_doi_tep.py`).
