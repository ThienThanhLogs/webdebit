# Tổng quan

Trang đầu của web công nợ ([`DASH-11`](../../../../docs/decisions/dash-11.md), hạn trả theo [`DASH-03`](../../../../docs/decisions/dash-03.md), lọc chéo [`DASH-08`](../../../../docs/decisions/dash-08.md), quay lại đúng dòng [`DASH-09`](../../../../docs/decisions/dash-09.md)): còn phải thu và vì sao nó đổi trong tháng, tiền ở hạn nào, tháng nào chưa thu xong, ai giữ phần lớn. Số tới ngày 17/12/2026 trên bản thử. Trang `dashboard-v7.html`, test `test-v7-dashboard-browser.js`, `test-v7-dashboard-bang-browser.js` (bảng khách, mọi bề ngang), `test-v7-dashboard-thanh-browser.js` (cột tháng, thanh mặt hàng) và `test-v7-dashboard-quay-lai-browser.js`.

## Có gì

- Thanh đầu trang (`#tong`): Còn phải thu, tăng giảm so với cuối tháng trước, viên bộ lọc đang bật (✕ là bỏ). Bên phải là tải cả sổ và làm mới, chỉ có hình.
- Hàng trên có ba khối. Phép tính: nợ cuối tháng trước + phát sinh − đã thu = còn phải thu, viên chuyến chưa giá nằm cạnh Phát sinh. Hạn trả: Quá hạn (dòng phụ trên 6 tháng), Đến hạn 31/12, Chưa đến hạn. Cột 12 tháng: xám là đã trả, màu là còn nợ (đỏ quá hạn, xanh đậm đến hạn, xanh nhạt chưa đến hạn), số trên cột là % còn nợ khi từ 10%.
- Bảng khách: tiêu đề "N khách giữ X% nợ quá hạn", hai viên Còn đi hàng và Ngừng đi hàng, link "Nợ tháng ›". Mở sẵn ít khách nhất giữ 80% số đang xếp; hai dòng gập là khách khác và khách không có số đó; dòng Tổng ở chân bảng. Tên cột ghim khi cuộn. Ngừng đi hàng (hơn 90 ngày không có chuyến) tô đỏ ở cột Chuyến gần nhất.
- Khối mặt hàng: thanh chia theo hạn trả, quá hạn, còn nợ; mặt hàng dưới 1% gộp "Khác", sổ chưa gán ở "Chưa phân loại". Từ 1600px đứng bên phải bảng khách, hẹp hơn thì ở dưới.
- 761 tới 1100px: bảng bỏ cột STT, Chiếm, Nợ từ, Trả gần nhất; mặt hàng một cột. Điện thoại (tới 760px): các khối xếp dọc, mỗi khách một khối, hai viên đi hàng thành hai ô cạnh nhau.
- Số từng khách không khớp tổng của máy chủ thì trang chỉ hiện tổng, khóa mọi nút bấm, ghi "Số từng khách chưa khớp tổng".

## Vào bằng đường nào

- Menu trái, mục Tổng quan, hoặc mở thẳng `/dashboard-v7.html`.
- Địa chỉ giữ chỗ đang xem: `?xem=` là `den-han`, `con-no`, `yyyy-mm` hoặc `truoc` (không có là quá hạn), `?di=con` hoặc `ngung`, `?mh=` mặt hàng. Link cũ `?thang=`, `?han=1`, `?xep=tong` vẫn mở đúng.
- Đổi số đang xếp: bấm dòng Quá hạn hay Đến hạn, bấm tên cột tiền, hoặc bấm một cột tháng (bấm lại là thôi).
- Lọc cả trang: bấm viên còn/ngừng đi hàng, bấm dòng mặt hàng.
- Mở sổ: bấm dòng khách (có `&month=` khi đang xem một tháng). Bấm Quay lại của trình duyệt thì về đúng dòng, dòng tô nền khoảng 3 giây. Quản trị bấm viên chuyến chưa giá sang Việc cần làm; người dùng thường thì danh sách sổ mở ngay tại trang.

## Ảnh chụp giao diện

```json
{
  "page": "dashboard-v7.html",
  "viewports": [[1280, 560], [1265, 560]],
  "states": [
    {"name": "1-mac-dinh", "note": "mở trang: số lớn ở thanh đầu, ba khối ngang nhau, bảng khách giữ hơn 80% nợ quá hạn, khối mặt hàng ở dưới, không có dòng báo số lệch",
     "steps": [{"waitFor": "#tong .big-money"}, {"waitFor": ".col[data-view=\"2026-12\"]"}, {"waitFor": "#list tr[data-id] >> nth=6"}, {"waitFor": ".com-line >> nth=0"}]},
    {"name": "2-mo-het", "note": "bấm hai dòng gập: đủ 36 khách, dòng Tổng không đổi",
     "steps": [{"waitFor": "[data-open=\"none\"]"}, {"click": "[data-open=\"none\"]"}, {"click": "[data-open=\"rest\"]"}, {"waitFor": "#list tr[data-id] >> nth=35"}]},
    {"name": "3-loc-chong", "note": "lọc Ngừng đi hàng và mặt hàng Mít: hai viên bỏ lọc ở thanh đầu, mọi khối tính lại, còn ít khách",
     "steps": [{"waitFor": "#list tr[data-id] >> nth=0"}, {"click": "[data-ship=\"ngung\"]"}, {"click": ".com-line[data-com=\"Mít\"]"},
               {"waitFor": "#tong [data-clear=\"com\"]"}, {"waitFor": "#tong [data-clear=\"ship\"]"}, {"waitFor": "#list tr[data-id] >> nth=1"}]},
    {"name": "4-mot-thang", "note": "bấm cột T10: bảng đổi thành phát sinh, đã trả, còn nợ T10, có viên Nợ T10 để bỏ",
     "steps": [{"waitFor": "#list tr[data-id] >> nth=0"}, {"click": ".col[data-view=\"2026-10\"]"}, {"waitFor": "td.c-value >> nth=0"}, {"waitFor": ".loc [data-clear=\"view\"]"}]},
    {"name": "5-den-han", "note": "bấm Đến hạn: bảng xếp theo nợ đến hạn cuối tháng, tên cột đó đậm",
     "steps": [{"waitFor": "#list tr[data-id] >> nth=0"}, {"click": ".due[data-view=\"due\"]"}, {"waitFor": "th.c-due.is-key"}]},
    {"name": "6-khong-con-khach", "note": "ngừng đi hàng rồi bấm cột T12: không khách nào có phát sinh, bảng ghi một câu thay cho dòng trống",
     "steps": [{"waitFor": "#list tr[data-id] >> nth=0"}, {"click": "[data-ship=\"ngung\"]"}, {"click": ".col[data-view=\"2026-12\"]"}, {"waitFor": "#list-empty:not([hidden])"}]},
    {"name": "7-bo-loc", "note": "lọc rồi bấm ✕ ở thanh đầu: về bảng đầu, không còn viên bỏ lọc",
     "steps": [{"waitFor": "#list tr[data-id] >> nth=0"}, {"click": ".com-line[data-com=\"Mít\"]"}, {"click": "#tong [data-clear=\"com\"]"}, {"waitFor": "#list tr[data-id] >> nth=6"}]}
  ]
}
```

## Chỗ hay lừa

- Quay lại từ Sổ khách không lái được bằng kịch bản này: bản thử không đi sang trang khác. Chạy `node --test cong-no-web-handoff/preview/test-v7-dashboard-quay-lai-browser.js`.
- Mọi số của bản thử tự khớp (tổng, hạn trả, 12 tháng). Sửa dữ liệu giả mà nút xám hoặc có dòng "Số từng khách chưa khớp tổng" là dữ liệu lệch, không phải trang hỏng.
- Ngày số liệu cố định 17/12/2026, không theo giờ chạy.
- `[data-view]` có ở cả khối hạn trả, cột tháng và tên cột: luôn viết `.due[data-view=…]`, `.col[data-view=…]` hoặc `th button[data-view=…]`.
- Tổng của cột tháng trong bảng là phát sinh của tháng đó, không phải nợ cuối tháng: nợ cũ hơn không nằm trong đó.
- Trang gọi thêm vài đường ngoài Tổng quan (menu, tìm cont, hỏi đáp): bản thử trả 503 có câu báo, không ảnh hưởng ảnh chụp.
- Trong bản thử, link sang trang khác chỉ hiện câu "Bản thử chỉ có trang này." và không đi đâu.
