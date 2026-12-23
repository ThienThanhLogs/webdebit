# Lịch sử ghi sổ

Mọi lần ghi vào sổ trong một ngày, của máy và của người, để thấy sai thì mở sổ sửa. Mọi người dùng đều mở được. Trang `lich-su-ghi-so.html`, test `test-lich-su-ghi-so-browser.js`.

## Có gì

- Bảng việc trong ngày, chia nhóm theo loại việc (chuyến, giá và phụ phí…), mỗi dòng một câu như Lịch sử của sổ, kèm link Mở sổ.
- Ô lọc (viên `cn-chip`): Tất cả, Máy, và từng người có ghi trong ngày; mỗi ô kèm số việc.
- Ô tìm ở thanh đầu: tên sổ, số cont, việc, ghi chú. Đang tìm hay đang lọc thì chân bảng ghi "N kết quả"; ngày có hơn số việc tải về thì ghi thêm "tìm trong N/M việc mới nhất của ngày". Bảng là bảng chung (`cn-table`), cột đầu là Sổ (ghim khi cuộn ngang), nút Mở sổ ở cột cuối; tới 760px mỗi việc một khối, trang không cuộn ngang. Việc cùng loại của máy quá 3 dòng thì gom, bấm "Xem thêm N việc của máy" để mở.
- Đổi ngày: nút lùi về ngày gần nhất có việc, ô chọn ngày, nút Sau.
- Một lần xóa phụ phí nhiều chuyến là một dòng; quá năm chuyến thì "Xem M chuyến" (`.cn-rest`) mở danh sách đủ từng khoản. Ô tìm thấy cả số cont đang nằm trong phần gập.
- Ngày không ai ghi gì thì nói rõ bằng một câu, không để bảng trống.
- Nút Đọc lại và giờ cập nhật ở góc phải.

## Vào bằng đường nào

- Menu trái, mục Lịch sử; hoặc mở thẳng `/lich-su-ghi-so.html`.
- Địa chỉ giữ ngày đang xem khi tải lại; ngày tương lai hay sai dạng thì mở hôm nay.
- Từ mỗi dòng: link Mở sổ sang Sổ khách của khách đó.

## Ảnh chụp giao diện

```json
{
  "page": "lich-su-ghi-so.html",
  "viewports": [[1280, 560]],
  "states": [
    {"name": "1-hom-nay", "note": "mở trang: bảng việc hôm nay, đủ ô lọc",
     "steps": [{"waitFor": ".act-table"}, {"waitFor": "[data-act-filter=\"may\"]"}]},
    {"name": "2-loc-mot-nguoi", "note": "lọc một người: chỉ còn việc của người đó",
     "steps": [{"click": "[data-act-filter=\"nguoi:lan@example.test\"]"},
               {"waitFor": ".act-table tbody tr:not(.act-group-head) >> nth=0"}]},
    {"name": "3-lui-ngay", "note": "lùi về ngày gần nhất có việc: thấy phiếu bị hủy kèm lý do",
     "steps": [{"waitFor": ".act-table"}, {"click": "[data-act-day] >> nth=0"}, {"waitFor": ".act-table:has-text(\"ghi trùng\")"}]},
    {"name": "4-xoa-phi", "note": "tìm một cont nằm trong phần gập: còn đúng việc xóa phụ phí, mở ra thấy đủ bảy chuyến",
     "steps": [{"fill": ["#find", "MAUU1000077"]}, {"click": ".act-what .cn-rest > summary"}, {"waitFor": ".act-what .cn-rest li:has-text(\"MAUU1000077\")"}]}
  ]
}
```

## Chỗ hay lừa

- Kịch bản chỉ chờ được thứ hiện ra, không khẳng định được thứ đã biến mất. Lọc đúng hay không phải nhìn ảnh `2-loc-mot-nguoi`: chỉ còn việc của một người.
- Nút lùi ngày và nút Sau cùng mang `data-act-day`; nút lùi đứng trước nên dùng `>> nth=0`.
- Ngày trong dữ liệu giả tính theo ngày chạy lệnh (giờ Việt Nam): hôm nay và hai ngày trước.
- Quyền người dùng thường (menu không có Quản trị), màn điện thoại 390px, máy chủ lỗi kèm Thử lại: có trong test trình duyệt, bản thử không dựng.
- Link Mở sổ trong bản thử không đi đâu; đường sang Sổ khách phải kiểm ở Sổ khách.
