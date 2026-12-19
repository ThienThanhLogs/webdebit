# Menu cột của Sổ khách và thành phần menu chung (MENU-COT-01)

Trạng thái: ĐÃ CHỐT phạm vi (người dùng, 19/12/2026); câu chữ và cách làm là của Claude ([quyết định](../docs/decisions/menu-cot-01.md)).

## Người dùng và luồng

Người nhập sổ bấm tên một cột phí để dời, ẩn hay bỏ cột; bấm Thêm cột phí để có thêm cột; bấm ⋯ ở cuối dòng để thêm phụ phí, ghi chú, sửa, xóa. Câu hỏi họ mang tới: việc này đổi sổ đang xem hay mọi sổ, và có đụng tới tiền không.

| Bây giờ (trước 19/12/2026) | Nên là |
| --- | --- |
| Đầu menu "Cột Neo · áp dụng cho mọi sổ", mục "Ẩn cột Neo ở mọi sổ" lặp lại cả hai | Nhãn nhóm "Áp dụng cho mọi sổ", mục "Ẩn cột…" |
| Số tiền sang cột Khác nằm trong menu, dưới mục Ẩn | Nằm ở hộp hỏi, ngay trước khi ẩn |
| Mục dời có hình, mục khác không; link gạch chân ở cuối | Mục nào cũng có hình 18px bên trái, chữ thẳng một cột, không gạch chân |
| Đổi bộ cột của mọi sổ chỉ bằng một lần bấm | Ẩn, bỏ cột hỏi trước; Thôi là mặc định |
| Menu cột và menu ⋯ là hai bản tự dựng, hai kiểu | Một thành phần `CongNoMenu` |

## Nội dung từng menu

**Cột chung** (nhãn "Áp dụng cho mọi sổ"): Dời sang trái, Dời sang phải, Ẩn cột….

**Cột riêng của sổ** (nhãn "Chỉ sổ này"): Dời sang trái, Dời sang phải, Bỏ cột…; nhóm sau: Dùng cho mọi sổ. Cột Cước tàu đứng cố định nên chỉ có Bỏ cột….

**Thêm cột phí** (nhãn "Thêm cột cho sổ này", bên phải "Ở cột Khác"): mỗi loại đang dùng chưa có cột một mục, số tiền của tháng đang xem ở mép phải; loại có tiền đứng trước, nhiều tiền trước. Không còn loại nào thì nhãn là "Mọi loại phí đang dùng đã có cột". "Cước tàu…" hỏi trước vì số gõ vào bị trừ khỏi Thành tiền.

Ba menu trên, với quản lý, có thêm nhóm cuối "Quản lý loại phụ phí" sang trang danh mục.

**⋯ của dòng**: các việc như trước, mỗi mục có hình; việc xóa hay hủy ở nhóm cuối, chữ đỏ, kết thúc bằng "…".

**Hộp hỏi** (`CongNoModal`, loại `hoi`):

| Việc | Tiêu đề | Nội dung | Nút |
| --- | --- | --- | --- |
| Ẩn cột chung | Ẩn cột Neo ở mọi sổ? | Sổ này, tháng M/YYYY: số tiền → cột Khác (hoặc Cột trống); Sổ khác: Cũng gộp vào cột Khác; Tổng tiền, số nợ: Không đổi | Ẩn ở mọi sổ |
| Bỏ cột riêng | Bỏ cột Bảo hiểm khỏi sổ này? | Sổ này, tháng M/YYYY; Tổng tiền, số nợ: Không đổi | Bỏ khỏi sổ này |
| Thêm Cước tàu | Thêm cột Cước tàu cho sổ này? | Dùng khi: Khách tự trả hãng tàu; Số gõ vào: Trừ khỏi Thành tiền; Thêm kèm: DV hải quan, Nội địa | Thêm cột |

## Đối chiếu dữ liệu và code hiện có

- Số tiền lấy từ `monthSums` (`so-khach-v7-cot-phi-ui.js`), như số trong menu cũ.
- Lệnh gửi lên giữ nguyên: `set_fee_columns` và `set_book_fee_columns`, mang bộ cột đang thấy; lỗi `FEE_COLUMNS_CHANGED` đóng hộp, sổ tải bộ mới.
- `so-khach-v7-cot-phi-menu.js` trả dữ liệu thuần (nhóm, mục, cặp chữ của hộp hỏi); `cong-no-menu.js` dựng menu, bàn phím và vị trí.

## Hành vi và bất biến

- Tên cột chỉ ở nút tiêu đề và tiêu đề hộp hỏi, cùng đọc từ mã cột vừa bấm: mục không thể ghi tên cột khác.
- Mở bằng chuột hay phím đều đứng ở mục bật đầu tiên. Mũi tên lên, xuống đi vòng và bỏ qua mục tắt; Home, End; Enter, Space chọn; Esc đóng và về nút; Tab đóng rồi đi tiếp từ nút.
- Rê chuột thì tiêu điểm theo, nên mỗi lúc một mục sáng. Viền tiêu điểm chỉ hiện khi đi bằng phím.
- Mục tắt mờ, có `aria-disabled`, rê và bấm không làm gì, menu vẫn mở.
- Menu nằm dưới nút; thiếu chỗ thì lên trên; luôn cách mép màn 8px; dài quá thì cuộn trong menu. Cuộn trang thì đi theo nút; nút bị che, ra khỏi màn, đổi cỡ màn thì đóng.
- Menu hay hộp hỏi đang mở thì sổ hoãn tự tải lại; sổ vẽ lại vì lý do khác thì menu bám nút mới.

## Tiêu chí nghiệm thu

- [x] `node --test cong-no-web-handoff/preview/test-cong-no-menu-browser.js`: căn hình và chữ, rê chuột, mục tắt, bàn phím, bốn góc màn ở 360 và 1280px, menu dài, cuộn trang, mỗi lúc một menu.
- [x] `test-so-khach-v7-fee-browser.js`: nội dung từng menu, hộp hỏi nói đúng số, Thôi và Esc không gửi gì, bảy cột đều đúng tên và chỉ bỏ đúng cột đã chọn, Hoàn tác.
- [x] `test-so-khach-v7-cuoc-tau-browser.js`: Cước tàu hỏi trước, loại thường thì không.
- [ ] Người dùng tự đi hết luồng trên web.

## Ảnh chụp giao diện

```json
{
  "page": "trang.html",
  "viewports": [[1280, 560], [1265, 560]],
  "states": [
    {"name": "1-cot-chung", "board": "menu cột", "note": "bấm tên cột chung", "steps": [{"click": ".fee-col-menu >> nth=0"}]},
    {"name": "2-them-cot", "board": "menu cột", "note": "nút Thêm cột phí", "steps": [{"click": ".fee-col-add"}]},
    {"name": "3-hoi-an-cot", "board": "menu cột", "note": "hỏi trước khi ẩn", "steps": [{"click": ".fee-col-menu >> nth=0"}, {"click": ".cn-menu-item[data-act='hide']"}]},
    {"name": "4-menu-dong", "board": "menu cột", "note": "⋯ của chuyến", "steps": [{"click": ".row-more[data-more='trip:3']"}]}
  ]
}
```

## Phạm vi

Không đổi SQL, API, tiền, quyền. Không chuyển menu ⋯ ở đầu trang Sổ khách và menu "Thao tác" của trang Người dùng sang thành phần chung trong đợt này.
