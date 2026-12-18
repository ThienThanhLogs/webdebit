# Sổ khách: đọc số và đối soát nhanh (SO-DOI-SOAT-01)

Trạng thái: phạm vi theo bản audit người dùng gửi 19/12/2026; chi tiết là cách làm của Claude. [Quyết định](../docs/decisions/so-doi-soat-01.md).

## Người dùng và luồng

Người kiểm công nợ mở sổ một khách, dò từng container với bảng của khách: đúng số container, đúng ngày, đúng Thành tiền. Chỉ khi một dòng lệch mới cần giá, phụ phí, VAT.

1. Bấm "Đối soát": bảng còn các cột để dò, không kéo ngang ở 800px.
2. Dòng lạ: bấm Thành tiền, giữa thanh trên bảng ghi tên và số từng khoản.
3. Dòng có nhãn "chưa giá", "hỏi phí", "thiếu cước": bấm nhãn, bảng về Chi tiết và đứng ở ô phải làm.
4. Ghi phiếu thu khi đang xem tháng cũ: thấy phiếu vào tháng nào ngay lúc gõ ngày.

## Đối chiếu dữ liệu và code hiện có

Không có API mới. Mọi số lấy từ GET đang vẽ; công thức từ `model.cellFormula` như cũ.

| Việc | Chỗ |
| --- | --- |
| Kiểu xem, nhãn việc, ẩn ô | `so-khach-v7-kieu-bang-ui.js`, `so-khach-v7-kieu-bang.css` (phần `view`) |
| Bề ngang cột của Đối soát | `reconWidths` ở `so-khach-v7-chia-cot.js` |
| Công thức giữa thanh bảng chuyến ([THANH-CHUYEN-01](v7-thanh-bang-chuyen.md)) | `so-khach-v7-cong-thuc-ui.js`, `so-khach-v7-cong-thuc.css` |
| Gợi ý tháng của phiếu | `paintMonthHint` ở `so-khach-v7-entry-ui.js` |
| Nút Tháng này, thu gọn phiếu | `so-khach-v7-month-ui.js` |
| Tiêu điểm hộp phụ phí | `openPop` ở `so-khach-v7-ps-ui.js` |

## Hành vi và bất biến

- Cột ẩn có bề ngang 0, ô vẫn nằm trong hàng: thứ tự ô, chép vùng và sửa ô không đổi. Ô ẩn không nhận tiêu điểm.
- Dòng Cộng chỉ còn tổng Thành tiền, cùng số với Chi tiết.
- Nhãn việc không vào chữ chép.
- "Đến cont" và hộp phụ phí mở từ Việc cần làm tự về Chi tiết, vì hộp bám ô Khác.
- Công thức có chỗ sẵn nên chọn ô không làm bảng nhảy.
- Điện thoại giữ bảng ba cột và khung chi tiết chuyến, không có nút kiểu xem hay công thức trên thanh.

## Tiêu chí nghiệm thu

- [x] `test-so-khach-v7-kieu-bang-browser.js`: hai kiểu ở 1280, 768, 800, 1100px không kéo ngang; nhãn việc; chép ô; phiếu thu gọn; cỡ hai số nợ; nút Tháng này; gợi ý tháng.
- [x] `test-so-khach-v7-cong-thuc-browser.js`: tên khoản hiện thành chữ, thanh không che dòng, bảng không nhảy.
- [x] `test-so-khach-v7-ps-browser.js`: Enter, phím cách khi hộp vừa mở không bấm nút nào.
- [x] Bộ quét bố cục: lỗi "bảng chỉ thấy dưới 2/3 bề rộng" của Sổ khách ở 800px về 0.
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
