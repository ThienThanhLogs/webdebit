<!-- du-lieu-gia: 350.000.000 1.850.000 24.850.000 26.700.000 -->
# 27 · Quyết định phần nhìn

Phase 04, ngày 20/12/2026. Xem cùng [bản so sánh](25-original-refined-comparison.html) và [từng thành phần](26-component-detailing.html). Phần người dùng đã chốt ở [SK-PHASE-04](../../docs/decisions/sk-phase-04.md); mọi thứ trong file này là **ĐỀ XUẤT**, chờ duyệt hình.

**Chưa đổi code, CSS hay dữ liệu của web.** Mọi số trong bản thử là số bịa.

## 1. Nên chọn A

A và B dùng chung chữ, màu, menu, hộp. Chỉ khác chỗ đứng của tổng kết tháng và phiếu thu: A để trên bảng như hôm nay, B để ở chân sổ.

Số chuyến thấy trọn ở sổ 80 chuyến, **lúc mở → khi cuộn**:

| Màn | Hiện tại | A | B |
|---|---|---|---|
| 1920×1080 | 18 → 25 | 20 → 24 | 23 |
| 1440×900 | 12 → 20 | 15 → 19 | 18 |
| 1280×800 | 9 → 17 | 12 → 16 | 15 |
| 1265×560 | 3 → 10 | 6 → 9 | 8 |
| 390×844 | 4 → 16 | 6 → 15 | 9 → 12 |

- **A cho thấy phép cộng và phiếu thu ngay**, không phải bấm. Đúng chỗ người dùng đang quen nhìn.
- **B chỉ hơn 2–3 chuyến lúc vừa mở sổ.** Cuộn một nấc là khối tháng của A trôi lên, bảng đầy màn và hơn B một chuyến.
- **B hợp hơn** nếu việc chính là dò cả trăm dòng mà không cuộn. Chưa có số đo nào cho thấy đó là việc chính.
- **Khi cuộn, A kém web hôm nay một chuyến** vì dòng Cộng đứng lại ở đáy. Màn 800×900 kém năm (20 so với 25), vì A còn giữ dải tháng, thanh bảng và tên cột; web hôm nay để trôi hết.

**Chế độ Tập trung: không nên thêm.** Nó cho đúng số dòng mà cuộn một nấc đã cho, đổi lại thêm một nút và một trạng thái phải nhớ. Vẫn để trong bản A để bấm thử.

## 2. Các quyết định

| | Cách làm | Vì sao |
|---|---|---|
| **V1** Một số lớn nhất | Nợ hiện tại 24px. Nợ cuối tháng 16px, cùng nét 600 | Hai số trả lời hai câu khác nhau, chỉ một số được đứng đầu |
| **V2** Cam chỉ có một nghĩa: số chưa chắc | "tạm tính", "Thiếu giá", "Phí cần xem", Thành tiền còn thiếu khoản | Thiếu giá thì Thành tiền là `—`, không phải `0` |
| **V3** Không tô màu thân cột | Chia nhóm cột bằng hai kẻ dọc mảnh và khoảng trống | Màu để dành cho việc cần làm |
| **V4** Không khung, không thẻ | Nền trắng liền, kẻ ngang nhạt. Chỉ menu và hộp nổi mới có bóng | 39 khung viền xuống 0 |
| **V5** Một trục dọc | Số nợ thẳng mép với phiếu thu. Mọi nút cuối hàng thẳng mép phải | Chữa khoảng trống lệch ở màn 1920 mà không thêm thẻ số |
| **V6** Một nút đặc | Navy, chỉ cho việc ghi tiền, 30px. Việc khác là chữ | Nút vẫn dễ thấy mà không lấn số nợ |
| **V7** Giữa thanh bảng là chỗ dùng chung | Công thức, vùng chọn, việc với dòng đã tích, lỗi gõ, "Thiếu giá 1/2" | Không có gì thì trống. Không bao giờ đẩy bảng |
| **V8** Cột nhường chỗ theo thứ tự | Ẩn cột phí trống, rồi tên cột hai dòng, rồi bớt lề, cuối cùng mới cắt chữ ở ít dòng nhất | Tiền, container, ngày, tuyến không bao giờ bị cắt |
| **V9** Menu chỉ có chữ | Cao 34px. Việc khó lấy lại đứng cuối, đỏ, tách một kẻ. Link quản trị nằm trong menu Cột | Mỗi menu một phạm vi: sổ, cột, chuyến hay phiếu |
| **V10** Hộp neo cạnh chỗ vừa bấm | Cho thấy số trước → sau. Giữa màn chỉ dành cho xóa và hủy | Ví dụ "Phí cần xem" 1.850.000: Thành tiền 24.850.000 → 26.700.000 |
| **V11** Màn hẹp: đầu sổ trôi theo | Cuộn xuống thì chỉ dải tháng, thanh bảng và tên cột đứng lại. Trên điện thoại thanh bảng cũng trôi | Điện thoại thấy 15 chuyến; giữ hết đầu sổ thì chỉ còn 9 |

**Chữ:** Segoe UI, bốn cỡ 24, 16, 14, 13, hai nét 400 và 600. **Màu:** navy của HTH cho menu, nút ghi tiền và tháng đang xem; một họ xám; xanh cho tiêu điểm; cam, đỏ, lục cho trạng thái.

## 3. Chữ trên màn

| Đang ghi | Đổi thành |
|---|---|
| 1 chuyến mới từ Sheet chờ duyệt · Đến chuyến | Chờ vào sổ 1 |
| 1 cont có phụ phí phát sinh cần xem · Đến cont | Phí cần xem 1 |
| Khách trả trong tháng · 2 phiếu | Phiếu thu 2 |
| Khách trả | Đã thu |
| + Điều chỉnh cả tháng | Điều chỉnh tháng… |

Dấu "…" nghĩa là còn một bước nữa mới ghi.

## 4. Kế thừa và không kế thừa từ L4

- **Giữ:** số tạm tính, ẩn cột trống, bảng chia phiếu theo tháng (mở khi cần), thanh bảng dùng chữ, Enter không ghi phiếu, đóng menu không mất chỗ đang đứng.
- **Bỏ:** chân sổ làm chỗ chính của tổng kết tháng, hàng riêng cho công thức, "kỳ" thay cho "tháng".
- **Giữ như web hôm nay:** bấm một lần là gõ, Enter xuống, Tab sang, Esc trả lại. Sổ đi bộ vẫn gọi cột là "Xe".

## 5. Đã kiểm và chưa kiểm

Đã kiểm bằng máy, 11 tình huống × 6 khổ màn × A và B: không tràn, không chữ đè, chữ đạt tương phản 4,5 trở lên (trừ dấu `—` của ô trống). Số của A khớp bản 0 ở cả 11 tình huống; khi xem tháng cũ A có thêm một dòng "Riêng T10, đến nay còn", số này web đã tính sẵn nhưng chưa hiện ở đây. Mọi menu mở bằng Enter, đóng bằng Esc, về đúng nút cũ.

Chưa kiểm:

- **Chưa có người nhập dùng thử.** "Dễ nhìn", "đỡ mỏi mắt" hiện là nhận định của người thiết kế.
- **Chưa đo trên màn thật ở công ty**, chỉ có trình duyệt chạy ẩn.
- **Sổ nhiều cột ở 1440 và 1280 vẫn phải kéo ngang**; container và Thành tiền được ghim. Sổ "Nhiều cảnh báo" ở 1440 còn bốn ô tên bị cắt.
- **Không có trong bản thử:** con trỏ của người khác, mất mạng khi đang ghi, chia phiếu cho nhiều sổ, dán nhiều phiếu.

## 6. Nếu duyệt A

Khi làm thật sẽ thay [THANH-CHUYEN-01](../../docs/decisions/thanh-chuyen-01.md) mục 1 (nút chỉ là hình). Nút làm mới từ Sheet dời từ thanh bảng sang menu trái vì nó chạy cho mọi sổ. Cách chọn nhiều dòng (Q19) vẫn để mở.
