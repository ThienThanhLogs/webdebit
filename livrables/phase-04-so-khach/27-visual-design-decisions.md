<!-- du-lieu-gia: 1.850.000 24.850.000 26.700.000 -->
# 27 · Quyết định phần nhìn

Phase 04, ngày 20/12/2026. Xem cùng [bản so sánh](25-original-refined-comparison.html) và [từng thành phần](26-component-detailing.html). Phần người dùng đã chốt ở [SK-PHASE-04](../../docs/decisions/sk-phase-04.md): bố cục A, phần nhìn theo B Phase 02. Chi tiết dưới đây là **ĐỀ XUẤT**, chờ duyệt hình bản **3**.

**Chưa đổi code, CSS hay dữ liệu của web.** Mọi số trong bản thử là số bịa.

## 1. Mười điểm lấy lại từ B Phase 02

Giá trị đọc từ CSS của hướng B trong [file 17](../phase-02-so-khach/17-style-tiles.html), không ước lượng.

| Điểm | Giá trị |
|---|---|
| Nền trang | `#f6f7f9` |
| Nền khối, viền khối, bo khối | `#fff`, `#e1e6ec` 1px, 8px |
| Bo nút, nhãn, ô nhập | 6px |
| Cảnh báo | nền `#fef8ec`, viền `#f0dcb9` |
| Đầu cột, dòng Cộng | `#fafbfc` |
| Cột Thành tiền | đầu `#f3f6fa`, thân `#fafbfd` |
| Kẻ ngang và kẻ dọc trong bảng | `#eceff3` 1px |
| Tháng đang xem | ô trắng, viền `#dbe1e8` |
| Dòng đã chọn | xanh 8% chồng lên nền cột |
| Phân vùng | khối tháng và khối chuyến cách nhau 10px; giữa tổng kết và phiếu thu một kẻ dọc `#e4e8ed` |

Navy, Segoe UI, số nợ 24px, dòng 35px, bốn cỡ chữ và tiền đầy đủ căn phải giữ như đã chốt.

## 2. Các quyết định

| | Cách làm | Vì sao |
|---|---|---|
| **V1** Một số lớn nhất | Nợ hiện tại 24px, nợ cuối tháng 16px | Hai số trả lời hai câu khác nhau |
| **V2** Vàng chỉ có một nghĩa: số chưa chắc | "tạm tính", "Thiếu giá", "phí cần xem". Việc chưa đụng tới nợ (chờ vào sổ, khác Sheet) nền trắng | Thiếu giá thì Thành tiền là `—`, không phải `0` |
| **V3** Bấm được thì có viền | Cảnh báo, nút phụ, ô "Khác Sheet", "Thiếu giá", menu ⋯ của sổ. Số đếm và chú thích thì không | Nhìn là biết chỗ nào bấm được, chỗ nào chỉ để đọc |
| **V4** Tắt thì cùng một kiểu | Chữ xám `#98a2ae`, nền nhạt, cho nút, ô nhập, ô tích | Trước đó mỗi nơi mờ một kiểu |
| **V5** Một trục dọc | Kẻ trước số nợ thẳng với kẻ trước phiếu thu | Đầu sổ và khối tháng đọc như một cột |
| **V6** Một nút đặc | Navy, chỉ cho việc ghi tiền | Nút dễ thấy mà không lấn số nợ |
| **V7** Giữa thanh bảng là chỗ dùng chung | Công thức, vùng chọn, dòng đã chọn, lỗi gõ, "Chuyến thiếu giá 1/2" | Không bao giờ đẩy bảng |
| **V8** Cột nhường chỗ theo thứ tự | Bớt lề, ẩn cột phí trống, tên cột hai dòng, cuối cùng mới cắt chữ | Tiền, container, ngày không bao giờ bị cắt |
| **V9** Số "trước → sau" nằm trong khối xám | Mọi hộp đụng tới nợ dùng chung một khối, ngay trên nút ghi | Ví dụ phí 1.850.000: Thành tiền 24.850.000 → 26.700.000 |

## 3. Chữ trên màn

| Web đang ghi | Đổi thành |
|---|---|
| 1 chuyến mới từ Sheet chờ duyệt · Đến chuyến | 1 chuyến chờ vào sổ |
| 1 cont có phụ phí phát sinh cần xem · Đến cont | 1 phí cần xem |
| Chuyến trong tháng · 16 | 16 chuyến |
| Khách trả trong tháng · 2 phiếu | 2 phiếu thu |
| + Điều chỉnh cả tháng | Điều chỉnh… |

Số đếm luôn đứng trước và có đơn vị. Dấu "…" nghĩa là còn một bước nữa mới ghi. **Cấn trừ** là từ duy nhất cho việc chuyển tiền giữa hai sổ, đúng như web và [CT-2SO](../../docs/decisions/ct-2so.md); không dùng từ khác.

## 4. Số chuyến thấy được

Sổ 80 chuyến, **lúc mở → khi cuộn**:

| Màn | 0 Production | 1 B Phase 02 | 2 A Phase 04 | 3 A + phần nhìn B |
|---|---|---|---|---|
| 1920×1080 | 18 → 25 | 22 → 28 | 20 → 24 | 20 → 23 |
| 1440×900 | 12 → 20 | 16 → 23 | 15 → 19 | 15 → 18 |
| 1280×800 | 9 → 17 | 14 → 20 | 12 → 16 | 12 → 15 |
| 1265×560 | 3 → 10 | 7 → 13 | 6 → 9 | 6 → 9 |
| 800×900 | 10 → 25 | 15 → 22 | 13 → 20 | 14 → 21 |
| 390×844 | 4 → 16 | 4 | 6 → 15 | 5 → 15 |

- **Lấy lại nền và khối mất một chuyến khi cuộn** ở màn rộng, so với bản 2.
- **B Phase 02 thấy nhiều hơn** vì không có dòng Cộng đứng lại ở đáy và không có dải tháng đi theo.
- **800×900:** tổng kết và phiếu thu vẫn đứng cạnh nhau; chia theo tháng nằm ngay dưới từng phiếu thay vì kéo ra mép phải. Đơn giá và Tuyến vào được lượt nhìn đầu.

## 5. Đã kiểm và chưa kiểm

Đã kiểm bằng máy bản 3, 11 tình huống × 6 khổ màn, cả lúc chia theo tháng, chọn dòng, đi qua cảnh báo: không tràn, không chữ đè, chữ đạt tương phản 4,5 trở lên (trừ dấu `—` và thứ đang tắt). Tiền khớp bản 0 ở cả 11 tình huống. Menu mở bằng Enter, đóng bằng Esc, về đúng nút cũ.

Chưa kiểm:

- **Chưa có người nhập dùng thử**, chưa xem trên màn thật ở công ty.
- **Sổ nhiều cột ở 1440 và 1280 vẫn phải kéo ngang**; container và Thành tiền được ghim. Ở 800 một số tên Hãng tàu, Shipper còn bị cắt.
- **Không có trong bản thử:** con trỏ của người khác, mất mạng khi đang ghi, chia phiếu cho nhiều sổ, dán nhiều phiếu.

Khi làm thật sẽ thay [THANH-CHUYEN-01](../../docs/decisions/thanh-chuyen-01.md) mục 1 (nút chỉ là hình). Cách chọn nhiều dòng (Q19) vẫn để mở.
