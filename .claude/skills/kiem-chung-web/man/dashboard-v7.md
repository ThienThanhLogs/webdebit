# Tổng quan

Trang đầu của web công nợ ([`DASH-05`](../../../../docs/decisions/dash-05.md), [`DASH-08`](../../../../docs/decisions/dash-08.md), [`KHACH-THANG-01`](../../../../docs/decisions/khach-thang-01.md), [`KHACH-MOI-01`](../../../../docs/decisions/khach-moi-01.md), [`DASH-09`](../../../../docs/decisions/dash-09.md), [`DASH-10`](../../../../docs/decisions/dash-10.md)): còn phải thu theo 5 nhóm hạn trả, đã thu tháng, bảng khách cần đòi trước, công nợ theo mặt hàng (từ 1600px đứng bên phải bảng khách). Số tới ngày 17/12/2026 trên bản thử. Trang `dashboard-v7.html`, test `test-v7-dashboard-browser.js`, `test-v7-dashboard-thanh-browser.js` (thanh màu), `test-v7-dashboard-bang-browser.js` (tiêu đề ghim, dòng tổng, thẻ tháng) và `test-v7-dashboard-quay-lai-browser.js`.

## Có gì

- Dải đầu: Còn phải thu, ngoặc Trong hạn / Quá hạn, thanh 5 đoạn, 5 ô nhóm hạn trả; viên số khách, chuyến chưa giá, khách trả thừa.
- Thẻ Đã thu tháng: số đã thu, hai thanh Đã thu và Phát sinh cùng một thang tiền, dưới là ba ô Phát sinh, Tỷ lệ thu, Còn lại (tháng đã qua không có Còn lại).
- Khối Công nợ theo mặt hàng: mỗi dòng còn phải thu, quá hạn, số khách; mặt hàng dưới 1% gộp "Khác", sổ chưa gán mặt hàng ở "Chưa phân loại".
- Bảng "Khách cần đòi trước": hàng chip mức rủi ro (Rủi ro cao, Theo dõi, Không quá hạn), chip Khách mới đứng riêng, nút "?" hiện cách xếp nhóm, 10 dòng đầu, nút "Hiện cả N khách", bấm tên cột để xếp; tên cột ghim ở mép trên khi cuộn ở mọi khung. Từ 761 tới 1100px bảng bỏ cột STT, thanh hạn trả từng dòng, hình nhỏ và dấu + − = ở tiêu đề để vừa khung, không kéo ngang (kiểm thử 18/12/2026); phông rộng mà vẫn không vừa thì bảng cuộn trong khung, cột Khách ghim (mẫu 1, `CHUAN-GIAO-DIEN-01`). Ô tiền bằng 0 là `0` nhạt, chưa có số là `—`. Nút "?" ghi ba dấu hiệu của Rủi ro cao mỗi cái một dòng.
- Lọc chồng: bấm ô hạn trả, dòng mặt hàng, chip mức rủi ro, chip Khách mới; mỗi lọc có chip để bỏ (dấu ×), dòng tổng trên bảng cộng mọi khách khớp, nút "Xóa tất cả bộ lọc"; dải đầu, thẻ tháng, khối mặt hàng tính lại theo phạm vi.
- Bộ chọn tháng ở thanh đầu trang: lọc cả trang theo một tháng; bảng thành sổ tháng (nợ đầu tháng, phát sinh, đã thu, còn nợ cuối tháng), có cả sổ đã hết nợ. Dải đầu lúc này ghi "Còn phải thu hôm nay" (số hôm nay của các sổ có số trong tháng), dòng tổng của bảng ghi "còn nợ cuối T11": hai mốc khác nhau nên hai số khác nhau.
- Điện thoại (từ 760px trở xuống, AUDIT-UX-1217): mỗi thẻ là nhãn trái, số phải; khách cần đòi đứng ngay sau Còn phải thu; năm nhóm hạn trả gập dưới Trong hạn và Quá hạn, chạm hàng thì mở (`.brk-more[data-fold]`); đang lọc gì nằm ở dải viên có ✕ ghim trên cùng (`.dt-filters`), nhiều viên thì xuống dòng chứ không cuộn ngang, không có nhãn phạm vi ở từng khối; bảng khách là mẫu 2 (`.is-stack`): mỗi khách một khối, tên bên trái, Quá hạn bên phải (lọc tháng: Còn nợ cuối tháng), Còn nợ hoặc Phát sinh, Đã thu thành dòng "nhãn … số" ngay dưới; đầu bảng (Khách … cột chính) ghim dưới dải lọc. Test: `test-v7-dashboard-browser.js`.
- Trang khóa mọi lọc khi số từng khách không khớp tổng của máy chủ, và ghi "Số từng khách chưa khớp tổng".

## Vào bằng đường nào

- Menu trái, mục Tổng quan, hoặc mở thẳng `/dashboard-v7.html`.
- Địa chỉ giữ bộ lọc: `?han=` nhóm hạn trả (0–4), `?muc=` mức rủi ro, `?mh=` mặt hàng, `?moi=1` khách mới, `?xep=` cột xếp, `?thang=yyyy-mm` tháng.
- Lọc hạn trả: bấm ô nhóm (5 ô dưới Còn phải thu) hoặc một đoạn của thanh. Lọc mặt hàng: bấm một dòng ở khối mặt hàng. Lọc mức rủi ro: bấm chip trên bảng.
- Lọc tháng: nút có chữ "Tất cả tháng" ở thanh đầu trang, mở bảng 12 tháng; hai nút ‹ › lùi và tiến một tháng; × bỏ lọc.
- Mở sổ một khách: bấm dòng trong bảng (sang Sổ khách, có `&month=` khi đang lọc tháng). Bấm Quay lại của trình duyệt thì về đúng dòng đó, dòng tô nền khoảng 3 giây. Sang Công nợ theo tháng: link "Nợ tháng ›" trên đầu bảng; đang lọc thì trang đó mở đúng các khách đang hiện, có viên tên bộ lọc và ✕ để bỏ (AUDIT-UX-1217). Việc cần làm: viên chuyến chưa giá.

## Ảnh chụp giao diện

```json
{
  "page": "dashboard-v7.html",
  "viewports": [[1280, 560], [1265, 560]],
  "states": [
    {"name": "1-mac-dinh", "note": "mở trang: hai thẻ Còn phải thu và Đã thu ngang nhau, 10 dòng đầu của bảng khách, khối mặt hàng ở dưới, không có dòng báo số lệch",
     "steps": [{"waitFor": ".strip .big-money"}, {"waitFor": "#list tr[data-id] >> nth=9"}, {"waitFor": "#chips .rchip.all"}]},
    {"name": "2-mo-het", "note": "bấm Hiện cả: đủ 36 dòng, nút Hiện cả biến mất",
     "steps": [{"waitFor": "#list tr[data-id] >> nth=9"}, {"click": "[data-more]"}, {"waitFor": "#list tr:nth-child(36)"}]},
    {"name": "3-loc-chong", "note": "lọc nợ trên 6 tháng, mặt hàng Mít, rủi ro cao: còn ít khách, ba chip bỏ lọc cùng hàng, dòng tổng và nút Xóa tất cả bộ lọc, đầu cột tiền ghi tên nhóm",
     "steps": [{"waitFor": "#list tr[data-id] >> nth=0"}, {"click": ".tile[data-tier=\"4\"]"}, {"click": ".com-line[data-com=\"Mít\"]"},
               {"click": "#chips [data-risk=\"high\"]"}, {"waitFor": "#chips [data-clear=\"com\"]"}, {"waitFor": "#chips [data-clear=\"tier\"]"},
               {"waitFor": "#list tr[data-id] >> nth=1"}, {"waitFor": "#list-sum p"}]},
    {"name": "4-loc-thang", "note": "chọn tháng 11/2026 ở thanh đầu: bảng thành sổ tháng với bốn cột tiền, chip tháng cùng hàng chip",
     "steps": [{"waitFor": "#list tr[data-id] >> nth=0"}, {"click": "#month-pick .mp-main"}, {"click": "#month-pick .mp-cell[data-pick=\"2026-11\"]"},
               {"waitFor": "#chips [data-clear=\"month\"]"}, {"waitFor": "th[data-col=\"end\"]"}, {"waitFor": "#list td.m-end >> nth=0"}]},
    {"name": "5-thang-het-khach", "note": "tháng 11/2026 rồi chồng nợ trên 6 tháng, mặt hàng Mít, rủi ro cao: không còn khách, báo không khớp bộ lọc",
     "steps": [{"waitFor": "#list tr[data-id] >> nth=0"}, {"click": "#month-pick .mp-main"}, {"click": "#month-pick .mp-cell[data-pick=\"2026-11\"]"},
               {"waitFor": "#list td.m-end >> nth=0"}, {"click": ".tile[data-tier=\"4\"]"}, {"click": ".com-line[data-com=\"Mít\"]"},
               {"click": "#chips [data-risk=\"high\"]"}, {"waitFor": "#list-empty:not([hidden])"}]},
    {"name": "6-bo-han-tra", "note": "từ trạng thái trên bỏ riêng lọc hạn trả: còn vài khách của tháng 11/2026",
     "steps": [{"waitFor": "#list tr[data-id] >> nth=0"}, {"click": "#month-pick .mp-main"}, {"click": "#month-pick .mp-cell[data-pick=\"2026-11\"]"},
               {"waitFor": "#list td.m-end >> nth=0"}, {"click": ".tile[data-tier=\"4\"]"}, {"click": ".com-line[data-com=\"Mít\"]"},
               {"click": "#chips [data-risk=\"high\"]"}, {"waitFor": "#list-empty:not([hidden])"}, {"click": "#chips [data-clear=\"tier\"]"},
               {"waitFor": "#list tr[data-id] >> nth=0"}]},
    {"name": "7-xoa-het-loc", "note": "lọc chồng rồi bấm Xóa tất cả bộ lọc: về bảng đầu, dòng tổng ẩn, không còn chip bỏ lọc",
     "steps": [{"waitFor": "#list tr[data-id] >> nth=0"}, {"click": ".tile[data-tier=\"4\"]"}, {"click": "#chips [data-risk=\"high\"]"},
               {"click": "#list-sum [data-clear=\"all\"]"}, {"waitFor": "#list tr[data-id] >> nth=9"}]}
  ]
}
```

## Chỗ hay lừa

- Quay lại từ Sổ khách (bảng giữ chỗ cuộn, dòng đã mở, bộ lọc) không lái được bằng kịch bản này: bản thử không đi sang trang khác. Chạy `node --test cong-no-web-handoff/preview/test-v7-dashboard-quay-lai-browser.js`.
- Mọi số của bản thử tự khớp (tổng, 5 nhóm, chip rủi ro) vì trang khóa lọc khi lệch. Sửa dữ liệu giả mà ô nhóm bấm không được, chip xám, hoặc có dòng "Số từng khách chưa khớp tổng" là dữ liệu lệch, không phải trang hỏng.
- Ngày số liệu cố định 17/12/2026, không theo giờ chạy: thẻ Đã thu luôn "Còn lại 14 ngày". Tháng chọn được là tháng không sau 12/2026.
- Số tháng của bản thử chỉ có cho ba tháng gần nhất (10, 11, 12/2026); tháng khác ra bảng trống.
- Trạng thái 5 trống là cố ý: lọc tháng 11 chồng nợ trên 6 tháng, mặt hàng Mít và rủi ro cao không còn khách, nhưng bỏ riêng hạn trả thì còn khách (trạng thái 6).
- Một số khách ngừng hoạt động không có tiền trong tháng 11, nên chỉ có ở bảng hôm nay, không có ở bảng tháng 11.
- Trang gọi thêm vài đường ngoài Tổng quan (menu, tìm cont, hỏi đáp): bản thử trả 503 có câu báo, không ảnh hưởng ảnh chụp.
- Trong bản thử, link sang trang khác chỉ hiện câu "Bản thử chỉ có trang này." và không đi đâu.
- `[data-tier]` khớp cả ô `.tile` lẫn đoạn của thanh `.age-bar` (hai phần tử cùng nhóm): luôn viết `.tile[data-tier="N"]`, không thì selector khớp hai chỗ.
