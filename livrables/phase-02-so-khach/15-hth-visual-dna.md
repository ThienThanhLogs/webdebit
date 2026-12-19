# 15 · HTH Visual DNA: giữ gì, chỉnh gì, thay gì, bỏ gì

Phase 02, ngày 19/12/2026. Soi phần nhìn của Sổ khách đang chạy, đối chiếu với token và component trong code. Căn cứ so sánh ở [14](14-visual-design-benchmarking.md); ba hướng ở [16](16-art-direction.md).

Đây là phân loại ĐỀ XUẤT về thẩm mỹ. Chưa đổi token, CSS hay quyết định nào. Dòng có ⚑ đụng một quyết định đã chốt, muốn đổi phải chốt lại.

| Nhãn | Nghĩa |
|---|---|
| **Retain** | Giữ nguyên ở cả ba hướng |
| **Refine** | Giữ ý, chỉnh giá trị |
| **Replace** | Giữ việc nó làm, đổi cách thể hiện |
| **Remove** | Bỏ, không thay bằng gì |

## 1. Kết luận

1. **Phần khung xương tốt, phần da thịt nặng.** Dòng 35px, số căn phải, dấu trừ thật, "—" cho ô chưa có số, bốn dòng phép cộng: ngang hoặc hơn sản phẩm tham khảo.
2. **Cái làm HTH trông cũ là ba thứ chồng lên nhau:** quá nhiều chữ đậm, ba nền màu cột, hai họ xám lệch sắc.
3. **Navy là tài sản.** Một mảng navy bên trái đủ để nhận ra web. Không cần rải xanh khắp bảng.
4. **Nhiều thứ cần chỉnh trái với chính luật đã viết.** `DESIGN.md` đã ghi "không màu trang trí" và mỗi độ đậm một việc. Chỉnh ở đây phần lớn là làm đúng luật có sẵn.

## 2. Số đo hiện tại

Đo trên bản thử dữ liệu giả, 1920×1080, bỏ băng "Dữ liệu thử".

| Đo gì | Sổ khách | Ghi chú |
|---|---|---|
| Cỡ chữ | 7 cỡ, chính là 13, 14, 15 | Đúng thang của `DESIGN.md`, trừ 1 ký tự cỡ 20 |
| Chữ từ 600 trở lên, ngoài các dòng bảng | 67% | Mercury 0% |
| Cặp cỡ chữ và cao dòng | 16 | Có số lẻ 20,3 · 21,75 · 14,95 do lấy cỡ chữ nhân 1,45 |
| Màu chữ | 12 | Trong đó 3 màu chỉ để theo màu cột |
| Màu nền | 14 | 6 nền thuộc ba nhóm cột |
| Họ phông | 4 | Segoe UI, system-ui, Consolas và Arial lọt vào nút quên đặt phông |
| Mã màu viết thẳng trong bộ CSS Sổ khách | 127 mã khác nhau | Bên cạnh 1.275 chỗ đã dùng biến |
| Sắc của mực và của nền | Mực ngả vàng, nền ngả xanh | Đặt cạnh nhau thì chữ phụ trông hơi bẩn |

## 3. Retain

| Thành phần | Token hoặc nơi đặt | Vì sao giữ |
|---|---|---|
| Navy ở menu trái | `--nav #16324f` | Nhận diện mạnh nhất. Dùng chung mọi trang |
| Xanh cho việc bấm được | `--accent-ink #1c5cab` | Người dùng đã quen: xanh là bấm được |
| Dòng bảng 35px | `so-khach-v7-priority.css` | Dày hơn cả bốn sản phẩm tham khảo mà vẫn đọc được |
| Số căn phải, chữ số rộng bằng nhau | `.num`, `.money` | Cả bốn sản phẩm đều làm |
| "—" khi chưa có số, `0` khi là số 0 | [CHUAN-GIAO-DIEN-01](../../docs/decisions/chuan-giao-dien-01.md) mục 1 | Phân biệt đúng nghĩa tiền |
| Dấu trừ thật, không đỏ | như trên | Đỏ để dành cho cảnh báo |
| Bốn dòng phép cộng của tháng | khối Nợ đầu, Phát sinh, Khách trả, Còn nợ | Đọc như tính tay, không sản phẩm nào có |
| Một nút đặc màu duy nhất | Ghi phiếu thu | Attio và Mercury cùng kỷ luật |
| ⋯ luôn hiện ở cuối dòng | `so-khach-v7-row-act.css` | Không phải rê chuột mới thấy |
| Viền ô đang sửa 2px xanh đậm | `.ledger .editable:focus-visible` | Nhìn là biết đang ở ô nào |
| Chữ tối thiểu 13px, tương phản từ 4,5 | `lint:tok`, `checks.md` | Người dùng chính trên 40 tuổi |

## 4. Refine

| Thành phần | Hiện tại | Chỉnh theo hướng | Vì sao |
|---|---|---|---|
| ⚑ Độ đậm chữ | 600, 700, 800 ở nhãn, tiêu đề, nút, số | Đậm chỉ cho số kết quả, tên khối và nút chính. A, B dùng thêm mức 500 | Nhiều chữ đậm thì không chữ nào nổi |
| Cao dòng chữ | Cỡ chữ nhân 1,45 | 16, 20, 24, 28, 32 | Mép chữ giữa hai khối thẳng hàng nhau |
| Họ xám | `--ink #1a1a19`, `--ink-2 #52514e`, `--ink-3 #64625c` ngả vàng | Cùng sắc với navy | Chữ, viền, nền thành một bộ |
| Viền thẻ và nút phụ | `--line`, `--control-line #8daac9` (tương phản 2,41) | Nhạt hơn, hoặc chỉ nút nào cần | Viền nút đang đậm hơn viền thẻ chứa nó |
| Kẻ dưới "Khách trả" trước dòng Còn nợ | 2px `--ink-2` | 1px | Đủ báo "cộng lại", không cần nét đậm |
| Icon | Nét 1,8 · 2 · 2,2 · 2,3, cỡ 16, 18, 22 | Một độ nét, hai cỡ | Icon đứng cạnh nhau phải cùng nét |
| Khoảng đệm | 14 giá trị, có 5, 14, 31, 42 | Bội số của 4, thêm 2 và 6 | Khoảng cách đều nhau |
| ⚑ Bo góc | Đã có luật theo vai: nút 8, thẻ 10, viên 999 | Giữ luật theo vai. Thẻ còn 8; B hạ nút còn 6 | Màn dày dữ liệu hợp góc nhỏ hơn |
| Menu trái | Mọi mục chữ 600; mục đang mở có nền sáng và vạch xanh bên trái | Chữ 400 hoặc 500, mục đang mở đậm hơn một mức, bỏ vạch xanh | Menu chỉ để định hướng, không tranh với bảng. Nền sáng đã đủ báo đang ở đâu |
| Phản hồi khi bấm, rê | Gần như không có chuyển động | 0,12 đến 0,16 giây, chỉ đổi màu | Cảm giác trơn mà không chậm việc nhập |

## 5. Replace

| Thành phần | Hiện tại | Thay bằng | Ở hướng |
|---|---|---|---|
| ⚑ Nền ba nhóm cột trong thân bảng | `--col-price-body`, `--col-fee-body`, `--col-total-body` | Thân bảng trắng. B và C để Thành tiền có nền rất nhạt | A, B, C |
| ⚑ Màu nhóm ở đầu cột | `--col-price`, `--col-fee`, `--col-total` | A, B: bỏ, dựa vào tên cột. C: giữ, nhạt đi | A, B, C |
| ⚑ Chữ số theo màu cột | `--col-price-ink`, `--col-fee-ink`, `--col-total-ink` | Một màu mực cho mọi số | A, B, C |
| Ô thiếu giá, thiếu cước | Ô vàng, chữ 600 `#6b4000` | A: chữ cam và một chấm. B: nhãn có viền. C: giữ ô vàng, nhạt hơn | A, B, C |
| Dấu phụ phí chờ xem | Góc tam giác `--ps-mark` | A, B: chấm rỗng trước số. C: giữ góc tam giác | A, B |
| Tab tháng dính thẻ | Nền trắng, có viền | A: gạch chân. B: ô trắng. C: giữ | A, B |
| Phông số container | Consolas | A, B: cùng phông bảng, chữ số rộng bằng nhau. C: giữ Consolas | A, B |

⚑ nghĩa là:

- **Ba nhóm màu cột** do người dùng chốt ở [SO-GON-08](../../docs/decisions/so-gon-08.md) mục 2. Chọn A hoặc B là thay mục đó. Chọn C là đổi sắc độ của nó.
- **Bo góc theo vai** ở SO-GON-08 mục 22: cả ba hướng đổi trị số của thẻ, B đổi cả nút.
- **Bốn mức đậm 400, 600, 700, 800** ở [CHUAN-GIAO-DIEN-01](../../docs/decisions/chuan-giao-dien-01.md) mục 6, có ghi không dùng 500. A và B cần mức 500; Segoe UI không có mức này nên hai hướng đó phải đi cùng phông mới.

## 6. Remove

| Thành phần | Vì sao bỏ được |
|---|---|
| Mực xanh lục, vàng nâu, xanh dương cho số trong bảng | Màu đang nói lại điều tên cột đã nói |
| ⚑ Độ đậm 800 | 700 đã đủ cho số lớn nhất |
| Arial trong vài nút | Không ai chọn nó, là chỗ quên đặt phông |
| Bóng dưới thẻ khi thẻ đã có viền | Hai cách tách nền cho một việc |

Không bỏ chức năng nào. Cấu trúc màn và các quyết định Q4, Q8, Q11, Q16 đến Q18, Q20 giữ nguyên trong cả ba hướng. Q19 vẫn chưa chốt nên bản xem để ô tích như hiện tại.

## 7. Đổi ở đâu thì ảnh hưởng tới đâu

| Đổi gì | File | Lan tới |
|---|---|---|
| Họ xám, viền, nền, navy | `cong-no-theme.css`, và bản khai riêng của Sổ khách ở `so-khach-v7-priority.css` | 22 trang và Sổ khách. `test-design-token-khop.js` bắt hai nơi phải khớp |
| Ba nhóm màu cột | `so-khach-v7-priority.css` | Chỉ Sổ khách |
| Độ đậm và cao dòng | Từng file CSS của Sổ khách | Sổ khách; các trang khác tự khai riêng |
| Thêm phông | Hai file trên và chính sách bảo mật ở `web/v7_api_send.py` | Mọi trang |

Chính sách bảo mật của web hiện không cho nạp phông (`default-src 'none'`, không có `font-src`). Thêm phông thì phải sửa chỗ này, tức là đụng phần máy chủ.

Người dùng đã chốt trang nào cũng giữ màu chung của web. Hướng được chọn vì vậy áp cho cả web, không chỉ Sổ khách.
