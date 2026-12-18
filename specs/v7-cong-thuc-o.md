# Công thức của ô máy tính trên Sổ khách (CONG-THUC-O-01)

Trạng thái: ĐÃ CHỐT mục đích và cách hiện (người dùng, 17/12/2026); chi tiết màu và vị trí là ĐỀ XUẤT. [Quyết định](../docs/decisions/cong-thuc-o-01.md).

## Người dùng và luồng

Người lập sổ quen Excel: thấy một số lạ thì bấm vào ô xem công thức. Trên web chỉ thấy kết quả, phải tự cộng nhẩm các cột.

1. Bấm ô Thành tiền, VAT 8% hoặc DV hải quan của một chuyến (hay đi bàn phím tới ô đó).
2. Công thức hiện giữa thanh trên bảng chuyến, kèm tên khoản ([THANH-CHUYEN-01](../docs/decisions/thanh-chuyen-01.md)); các ô tham gia trên cùng hàng viền đúng màu của số trong công thức.
3. Bấm ô khác, mũi tên lên xuống: công thức đổi theo ô. Bấm chỗ khác hoặc Esc: đóng.

## Đối chiếu dữ liệu và code hiện có

Dùng lại `ctx.feeTarget` (chuyến và dòng sổ gốc), `model.feeCells`, `model.priceParts`, `model.vatAt`. Không có API mới, không đổi máy chủ.

| Việc | Chỗ |
| --- | --- |
| Các số của công thức, đối chiếu với số đang hiện | `cellFormula` ở `so-khach-v7-phi-model.js` |
| Ô bấm được, khung công thức, viền ô nguồn | `so-khach-v7-cong-thuc-ui.js`, `so-khach-v7-cong-thuc.css` (phần `formula`) |

## Hành vi và bất biến

- Công thức lấy đúng các ô đang vẽ: loại phí không có cột riêng nằm trong số của ô Khác.
- Phần chịu VAT theo mốc VAT của tháng: trên đơn giá, hoặc cả chuyến trừ Bảo hiểm và Cước tàu trả hộ (cùng điều kiện với `sokhach._vat_exempt`). Bảo hiểm nằm trong ô Khác thì hiện thành một số trừ riêng.
- Cộng lại không đúng bằng số máy chủ trả thì không hiện công thức.
- Ô trống, "chưa có giá", "chờ kiểm", đang lưu: không bấm được.
- Công thức không che dòng nào (từ 1100px trở xuống thì đè tiêu đề cột, [spec thanh](v7-thanh-bang-chuyen.md)): kéo chọn vùng để chép như cũ. Nút ⋯ như cũ.
- Cuộn thì thanh dính cùng tiêu đề cột. Sổ vẽ lại thì về trống, ô còn tiêu điểm bằng bàn phím thì hiện lại.

## Tiêu chí nghiệm thu

- [x] `test-so-khach-v7-cong-thuc.js`: sổ có và không có cột Cước tàu, VAT trên đơn giá và cả chuyến, Bảo hiểm, làm tròn, số không khớp.
- [x] `test-so-khach-v7-cong-thuc-browser.js`: ba ô, màu số khớp màu ô, bàn phím, kéo chọn vùng, nút ⋯, dòng sổ gốc ghi số riêng.
- [ ] Người dùng tự bấm thử trên sổ thật.
