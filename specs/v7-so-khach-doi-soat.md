# Sổ khách: đọc số và đối soát nhanh (SO-DOI-SOAT-01)

**Cập nhật 23/12/2026:** hai kiểu xem Đối soát / Chi tiết và nhãn cạnh Thành tiền đã thay bằng nút "Cần xử lý (n)" và dấu tại ô, theo [Sổ khách: một tờ](so-khach-mot-to.md).

Trạng thái: phạm vi theo bản audit người dùng gửi 19/12/2026; chi tiết là cách làm của Claude. [Quyết định](../docs/decisions/so-doi-soat-01.md).

## Người dùng và luồng

Người kiểm công nợ mở sổ một khách, dò từng container với bảng của khách: đúng số container, đúng ngày, đúng Thành tiền. Chỉ khi một dòng lệch mới cần giá, phụ phí, VAT.

1. Bấm "Đối soát": bảng còn các cột để dò, không kéo ngang ở 800px.
2. Dòng lạ: bấm Thành tiền, giữa thanh trên bảng ghi tên và số từng khoản.
3. Dòng còn việc: nhãn cạnh Thành tiền nói là việc gì, mỗi việc một nhãn. "chưa giá", "thiếu cước": bấm nhãn, bảng về Chi tiết và đứng ở ô phải gõ. Phụ phí ("phí chưa tính", "khác loại phí, tổng đúng"…): bấm nhãn, hộp trả lời mở ngay đó; đóng hộp vẫn ở Đối soát, đúng dòng đang dò.
4. Ghi phiếu thu khi đang xem tháng cũ: thấy phiếu vào tháng nào ngay lúc gõ ngày.

## Đối chiếu dữ liệu và code hiện có

Không có API mới. Mọi số lấy từ GET đang vẽ; công thức từ `model.cellFormula` như cũ.

| Việc | Chỗ |
| --- | --- |
| Kiểu xem, nhãn việc, ẩn ô, chữ bị cắt | `so-khach-v7-kieu-bang-ui.js`, `so-khach-v7-kieu-bang.css` (phần `view`) |
| Lý do của từng câu phụ phí, hộp bám nhãn | `explain`, `anchorOf` ở `so-khach-v7-ps-ui.js` |
| Đọc chữ bị cắt bằng Tab, chạm | `data-tip.js` (tham số `full`), dùng chung với Tổng quan và Bảng thu |
| Bề ngang cột của Đối soát | `reconWidths` ở `so-khach-v7-chia-cot.js` |
| Công thức giữa thanh bảng chuyến ([THANH-CHUYEN-01](v7-thanh-bang-chuyen.md)) | `so-khach-v7-cong-thuc-ui.js`, `so-khach-v7-cong-thuc.css` |
| Gợi ý tháng của phiếu | `paintMonthHint` ở `so-khach-v7-entry-ui.js` |
| Nút Tháng này, thu gọn phiếu | `so-khach-v7-month-ui.js` |
| Tiêu điểm hộp phụ phí | `openPop` ở `so-khach-v7-ps-ui.js` |

## Hành vi và bất biến

- Cột ẩn có bề ngang 0, ô vẫn nằm trong hàng: thứ tự ô, chép vùng và sửa ô không đổi. Ô ẩn không nhận tiêu điểm.
- Dòng Cộng chỉ còn tổng Thành tiền, cùng số với Chi tiết.
- Nhãn việc không vào chữ chép.
- Mở, đóng hộp phụ phí (từ nhãn, "Đến cont" hay Việc cần làm) không đổi kiểu bảng và không gửi lệnh. Ở Đối soát hộp bám nhãn, ở Chi tiết bám dấu góc của ô Khác; đóng thì tiêu điểm về đúng chỗ đó.
- Lý do lấy từ trạng thái của câu hỏi, không suy từ màu. Cửa sổ hẹp thì nhãn xuống dưới số, không cắt chữ: "chưa giá Health" mà còn "chưa giá…" là đọc thành việc khác.
- Chữ bị cắt "…" có đủ chữ khi rê chuột, Tab tới hoặc chạm; chạm lần đầu và Tab không vào sửa. Chỗ chữ đã hiện đủ thì không thêm điểm dừng Tab.
- Bảng Chi tiết rộng hơn khung: Tab hay Shift+Tab tới ô nào thì ô đó trượt hẳn ra khỏi hai cột ghim.
- Công thức có chỗ sẵn nên chọn ô không làm bảng nhảy.
- Điện thoại giữ bảng ba cột và khung chi tiết chuyến, không có nút kiểu xem hay công thức trên thanh; lý do còn việc là dòng chữ nhỏ dưới số container ([spec điện thoại](v7-so-khach-dien-thoai.md)).
- Dải tháng: số 0 không mang dấu `+` hay `−`.

## Tiêu chí nghiệm thu

- [x] `test-so-khach-v7-kieu-bang-browser.js`: hai kiểu ở 1280, 768, 800, 1100px không kéo ngang; nhãn việc; chép ô; phiếu thu gọn; cỡ hai số nợ; nút Tháng này; gợi ý tháng.
- [x] `test-so-khach-v7-cong-thuc-browser.js`: tên khoản hiện thành chữ, thanh không che dòng, bảng không nhảy.
- [x] `test-so-khach-v7-ps-browser.js`: Enter, phím cách khi hộp vừa mở không bấm nút nào.
- [x] Bộ quét bố cục: lỗi "bảng chỉ thấy dưới 2/3 bề rộng" của Sổ khách ở 800px về 0.
- [x] `test-so-khach-v7-kieu-bang-browser.js`, ba ca audit lượt hai: mỗi việc một nhãn và đích bấm ở 1000, 1100, 1280, 1920px; hộp mở tại nhãn rồi đóng bằng Esc, nút đóng, bấm ngoài giữ Đối soát, dòng, chỗ cuộn, tiêu điểm, 0 lệnh gửi đi; "Đến cont" và trả lời xong vẫn Đối soát.
- [x] `test-so-khach-v7-chu-browser.js`: Tab và chạm đọc đủ chữ bị cắt mà không vào sửa. `test-so-khach-v7-priority-browser.js`: số 0 không mang dấu. `test-so-khach-v7-cot-ghim-browser.js`: Tab qua cả dòng ở 800, 900, 1000px, ô nào cũng thấy đủ.
- [ ] Người dùng tự dò một sổ thật bằng kiểu Đối soát.

## Ảnh chụp giao diện

```json
{
  "page": "so-khach-v7-live.html",
  "viewports": [[1920, 1000], [1280, 560], [1265, 560], [800, 900], [414, 896], [390, 844], [360, 740]],
  "states": [
    {"name": "mo-so", "note": "mở sổ giả ở tháng hiện tại", "steps": [{"waitFor": ".entry-open"}, {"waitFor": ".trip-card"}]},
    {"name": "thang-truoc", "note": "tháng trước: có nút Tháng này",
     "steps": [{"click": "a.month-chip:not(.on)"}, {"waitFor": ".trip-list tr[data-row=\"trip-1\"]"}]}
  ]
}
```
