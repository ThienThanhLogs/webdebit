# 02 · Full Feature Inventory: Sổ khách

Phase 00, ngày 19/12/2026, đọc code tại `main` `36698b90`. Chỉ ghi lại cái đang có; đánh giá giữ hay bỏ nằm ở [03](03-feature-rationalization.md). Về [01 · Discovery](01-product-discovery.md).

## Cách đọc bảng

Đường dẫn file ngắn gọn: mọi file `*-ui.js` và `so-khach-*` nằm ở `cong-no-web-handoff/preview/`, bỏ tiền tố `so-khach-v7-`. Ví dụ `month-ui:211` là `cong-no-web-handoff/preview/so-khach-v7-month-ui.js` dòng 211; `ui:258` là `so-khach-v7-ui.js` dòng 258.

| Cột | Giá trị |
|---|---|
| Ai | **A** người nhập · **B** người tra, trả lời khách · **C** sếp · **D** người cấu hình ([01, mục 4](01-product-discovery.md#4-người-dùng)) |
| Tần suất | **Đo** = số lần người ghi 1–19/12/2026. **GT** = giả thuyết, web không ghi lượt xem hay lượt bấm. **0** = có trong code, hôm nay không có ca nào |
| Cần | Mức quan trọng với việc chính: Cao, Vừa, Thấp |
| Rủi ro | Hậu quả về tiền khi dùng nhầm hoặc hiểu nhầm: Cao, Vừa, Thấp, – |
| Phạm vi | **HT** mọi sổ · **S** sổ này · **T** tháng · **C** chuyến · **P** phiếu · **Ô** một ô · **XEM** chỉ cách hiện, không đổi dữ liệu |

Số thành phần: 119 dòng, 12 nhóm. Tám dòng là hai cách nhìn vào cùng một component ([07, mục 4](07-interface-rationalization.md#4-tổng-hợp-theo-kết-luận)); giữ nguyên để đối chiếu mã. Phần điều kiện xuất hiện viết trong ngoặc ở cột Thành phần.

## A. Khung trang và điều hướng

| # | Thành phần (hiện khi) | Mục đích | Ai | Tần suất | Cần | Rủi ro | Phạm vi | Liên quan, trùng | Bằng chứng |
|---|---|---|---|---|---|---|---|---|---|
| A1 | Menu trái: 7 trang, thêm Quản trị với quản lý | Sang màn khác | A B C D | GT mỗi đợt | Cao | – | HT | | `app-nav.js:27-41` |
| A2 | Nút Tìm kiếm ở menu trái: khách, mặt hàng, số cont | Mở sổ từ bất kỳ trang nào | A B | GT cao | Cao | Thấp | HT | Ở màn này mở đúng hộp A3 | `live.html:12`; trang khác `app-nav.js:64-78` |
| A3 | Hộp tìm khách, 5 khách Gần đây | Đổi khách | A B | GT cao | Cao | Vừa: nhầm sổ | S | Một hộp, mở từ A2 hoặc A5 | `live.html:14`, `api:119-128` |
| A4 | Nút mở menu (cửa sổ hẹp) | Lấy lại bề ngang | A | GT thấp | Thấp | – | XEM | | `live.html:12` |
| A5 | Tên khách là nút đổi khách, có ▾ | Đổi khách tại chỗ đang nhìn | A B | GT vừa | Vừa | Vừa | S | Mở đúng ô A3 | `head-ui:36` |
| A6 | Băng "Dữ liệu thử" (chỉ bản thử) | Không lẫn bản thử với sổ thật | A D | 0 trên web thật | Cao | Cao nếu mất | HT | | `live.html:11` |
| A7 | Đang đọc sổ, lỗi đọc sổ kèm Thử lại | Nói rõ vì sao chưa có số | A B | GT hiếm | Cao | Vừa | S | | `ui:695-699` |
| A8 | Chặn rời trang khi còn lệnh chưa ghi xong | Không mất tiền vừa gõ | A | GT hiếm | Cao | Cao | S | | `ui:641` |

## B. Đầu sổ

| # | Thành phần (hiện khi) | Mục đích | Ai | Tần suất | Cần | Rủi ro | Phạm vi | Liên quan, trùng | Bằng chứng |
|---|---|---|---|---|---|---|---|---|---|
| B1 | Tên khách, số lớn nhất sau nợ | Biết đang ở sổ nào | A B C | GT mỗi lần mở | Cao | Cao: ghi nhầm khách | S | A5 | `head-ui:36` |
| B2 | Dòng nhỏ: mặt hàng · cảng/bộ; chữ nâu "chưa ghi cảng/bộ" (3 sổ) hoặc "Chưa phân loại" (12 sổ) | Phân biệt hai sổ cùng khách | A | GT vừa | Vừa | Vừa | S | Sửa ở trang Khách | `head-ui:27-34` |
| B3 | **Còn nợ hiện tại** | Trả lời "còn nợ bao nhiêu" | A B C | GT cao nhất | Cao | Cao | S | Tháng mới nhất trùng số với D4 | `ui:258` |
| B4 | Menu ⋯: "Lịch sử sổ này", "Ẩn/Hiện con trỏ" | Việc hiếm | A D | GT thấp | Thấp | – | S, XEM | | `head-ui:43-56`, `ui:259` |
| B5 | Khung Lịch sử: lọc theo loại, kèm số đếm | Ai làm gì, trước → sau | A B D | GT thấp | Cao khi cần | Vừa | S | Trang Lịch sử chung cho mọi sổ | `history-ui:16-24` |
| B6 | Con trỏ người khác đang xem | Tránh hai người cùng sửa | A | GT thấp | Thấp | Thấp | S | | `presence-ui:81-82` |
| B7 | Giờ cập nhật gần nhất (máy tính: nằm trong chú thích nút Làm mới) | Biết số còn mới | A B | GT thấp | Thấp | Vừa | S | H9 | `live.html:13` |

## C. Thanh việc và băng trạng thái của sổ

Nằm dưới đầu sổ, đẩy nội dung xuống khi có việc.

| # | Thành phần (hiện khi) | Mục đích | Ai | Tần suất | Cần | Rủi ro | Phạm vi | Liên quan, trùng | Bằng chứng |
|---|---|---|---|---|---|---|---|---|---|
| C1 | "n chuyến mới từ Sheet chờ duyệt", nút Đến chuyến | Đưa chuyến vào sổ | A | 6 chuyến, 4 sổ | Vừa | Vừa | S | G1 | `sheet-ui:12-20` |
| C2 | "n cont có phụ phí phát sinh cần xem", nút Đến cont, Xem danh sách | Trả lời câu hỏi phụ phí | A | 15 cont, 10 sổ | Cao | Cao | S | F12 | `ps-ui:367-371` |
| C3 | "n dòng phụ phí không gắn chuyến", nút Xem | Khoản chưa biết thuộc chuyến nào | A | GT hiếm | Vừa | Vừa | S | C2 | `ps-ui:372` |
| C4 | "Tách n phụ phí theo bảng PS", có bước xem lại | Chia phí vào đúng cột | A | GT hiếm | Vừa | Vừa | S | | `ps-ui:358`, `ps-ui:33-36` |
| C5 | "Điền giá theo bảng (n chuyến)", có bước xem lại | Điền giá hàng loạt | A | Đo: 2 | Cao | Cao | S | F5, F6 | `price-ui:70`, `:108-123` |
| C6 | "Bảng giá đã đổi: n chuyến theo giá cũ", nút Áp lại | Bắt kịp bảng giá mới | A D | GT hiếm | Vừa | Cao | S | C5 | `price-ui:102` |
| C7 | "Sheet không còn dòng của n chuyến" | Chuyến có thể bị máy xóa | A | 0 | Cao | Cao | S | G7 | `sheet-ui:157-160` |
| C8 | "Chuyến bộ chờ chọn sổ: n", chọn sổ rồi ghi | Chuyến máy không biết vào sổ nào | A | 0 | Vừa | Vừa | S | Trang Việc cần làm | `sheet-ui:205-261` |
| C9 | Băng trạng thái: đang ghi giá n/m, đang lưu, chưa rõ đã lưu kèm Thử lại | Biết lệnh đã vào chưa | A | GT vừa | Cao | Cao | S | K2 | `ui:512-518` |
| C10 | "Không đọc được chuyến mới từ Sheet." | Nguồn ngoài hỏng | A | GT hiếm | Vừa | Vừa | HT | | `ui:519` |
| C11 | "Khách chưa có số dư đầu hiệu lực. Chưa thể ghi." | Chặn ghi khi sổ chưa sẵn sàng | A D | 0 | Cao | Cao | S | | `ui:520` |
| C12 | Băng "Đã ghi phiếu…" kèm "Hủy phiếu vừa ghi" | Biết đã ghi, lùi được ngay | A | Đo: 41 phiếu | Cao | Cao | P | K1 | `entry-ui:432-449` |
| C13 | Thanh tô dòng: "n chuyến thiếu đơn giá ở T…", Đến dòng tiếp, Xem T…, × | Đi lần lượt qua các dòng cần xử lý | A | GT vừa | Cao | Cao | S | D2, D8 | `loc-ui:112-128` |
| C14 | "Về Việc cần làm" (khi vào từ trang đó) | Quay lại danh sách việc | A D | GT vừa | Vừa | – | HT | | `loc-ui:113` |

## D. Tháng

| # | Thành phần (hiện khi) | Mục đích | Ai | Tần suất | Cần | Rủi ro | Phạm vi | Liên quan, trùng | Bằng chứng |
|---|---|---|---|---|---|---|---|---|---|
| D1 | Dải tháng theo năm; tháng không có số liệu là chữ mờ; năm bấm để thu, mở | Đổi kỳ đang xem | A B | GT cao | Cao | Vừa: đọc nhầm kỳ | XEM | D3 | `month-ui:265-297` |
| D2 | Chấm số trên ô tháng | Tháng nào còn việc | A | 29 sổ có chấm | Vừa | Vừa | T | **Đếm khác D8** | `month-ui:92-98`, `:254-258` |
| D3 | "Tháng này" (đang xem tháng khác) | Về kỳ hiện tại | A | GT thấp | Thấp | – | XEM | D1 | `month-ui:318` |
| D4 | Nợ đầu tháng + Phát sinh − Khách trả = **Còn nợ cuối T…** | Đối chiếu kỳ | A B | GT cao | Cao | Cao | T | B3 | `month-ui:121-123` |
| D5 | Debit note (tháng có chuyến tính tiền) | Bảng kê gửi khách | A | không đo được | Cao | Cao | T | J | `month-ui:117` |
| D6 | Phiếu thu của tháng (nhóm E) | Tiền khách trả trong kỳ | A B | Đo: 41 | Cao | Cao | T | | `month-ui:203-207` |
| D7 | "Chuyến trong tháng · n" | Đếm chuyến, gồm cả dòng sổ gốc | A | GT cao | Vừa | Thấp | T | | `month-ui:218` |
| D8 | "ⓘ n chưa giá" | Tới đúng các dòng thiếu giá | A | Đo: 70 tháng có nhãn | Cao | Vừa | T | **Đếm khác D2** | `month-ui:209-211` |
| D9 | Nhãn "STT nhảy số theo sổ gốc" (sổ gốc đánh số lộn xộn) | Không tưởng là thiếu chuyến | A | GT hiếm | Thấp | Thấp | T | | `month-ui:213-217` |
| D10 | Dòng mờ "↪ … đã chuyển sang tháng …", Xem, Hoàn tác | Thấy chuyến vừa rời tháng | A | GT hiếm | Vừa | Cao | C | F2 | `month-ui:146-149` |
| D11 | Dòng **Cộng**: tổng đơn giá, từng cột phí, VAT, Thành tiền | Đối chiếu bằng mắt | A | GT cao | Cao | Cao | T | | `month-ui:153-158` |
| D12 | "+ Điều chỉnh cả tháng": số có dấu, ghi chú, **Enter là ghi** | Cộng trừ ngoài chuyến | A | Đo: 4, xóa 3 | Cao | **Cao** | T | K3 | `edit-ui:426-455` |
| D13 | Dòng điều chỉnh, ⋯ để sửa hoặc xóa | Biết tháng có khoản ngoài chuyến | A B | 6 khoản, 5 sổ | Cao | Cao | T | | `month-ui:133-142` |
| D14 | Con mắt "Hiện n cột phí trống" (tháng cũ) | Xem đủ cột hoặc gọn | A | GT thấp | Thấp | – | XEM | H2 | `month-ui:223-225` |

## E. Khách trả trong tháng

| # | Thành phần (hiện khi) | Mục đích | Ai | Tần suất | Cần | Rủi ro | Phạm vi | Liên quan, trùng | Bằng chứng |
|---|---|---|---|---|---|---|---|---|---|
| E1 | Nút "+ Ghi phiếu thu" (cả máy tính và điện thoại) | Vào việc ghi tiền | A | Đo: 41 | Cao | Cao | S | | `entry-ui:554` |
| E2 | Danh sách phiếu: ngày, hình thức, số tiền, ghi chú | Xem tiền đã thu | A B | GT cao | Cao | Cao | T | Trang Bảng thu | `month-ui:207` |
| E3 | Cột "Trừ nợ vào tháng": từng kỳ kèm số | Tiền này trừ nợ kỳ nào | A B | GT vừa | Cao | Cao | P | **Chỉ thấy sau khi ghi** | `pay-ui:31-40` |
| E4 | Sửa tại ô: ngày, hình thức, ghi chú | Chữa sai nhỏ | A | Đo: 2 | Vừa | Cao: đổi ngày là đổi kỳ | P | | `edit-ui:268-280` |
| E5 | Kẹp giấy: số ảnh, thêm ảnh | Chứng từ của phiếu | A | Đo: 37, 24 sổ | Cao | Vừa | P | | `images-ui:58-65` |
| E6 | Khung xem ảnh: phóng, kéo, xoay, gỡ kèm lý do | Đối chiếu chứng từ | A | GT vừa | Vừa | Vừa | P | | `images-ui:287-304` |
| E7 | ⋯ của phiếu: Thêm ghi chú, Hủy phiếu | Việc hiếm trên phiếu | A | Đo: 4 hủy | Cao | Cao | P | C12 | `row-act-ui:55-73` |
| E8 | Dòng "n phiếu đã hủy", nút Xem | Giữ vết, không lẫn với phiếu thật | A | 16 phiếu, 8 sổ | Vừa | Cao nếu ẩn hẳn | T | | `pay-ui:106-114` |
| E9 | Khoản thu sổ gốc: "Sổ gốc", kỳ ghi sổ, nghi đảo ngày/tháng | Phân biệt với phiếu web | A | 1.221 khoản, 45 không có ngày | Vừa | Vừa | T | | `pay-ui:73-103` |
| E10 | Nút thu gọn "n phiếu" (cửa sổ tới 1100px) | Đỡ đẩy bảng chuyến xuống | A | GT thấp | Thấp | – | XEM | | `month-ui:165` |

## F. Bảng chuyến và nhập liệu tại ô

| # | Thành phần (hiện khi) | Mục đích | Ai | Tần suất | Cần | Rủi ro | Phạm vi | Liên quan, trùng | Bằng chứng |
|---|---|---|---|---|---|---|---|---|---|
| F1 | 16 cột: STT, cont, hãng tàu, shipper, ngày, tuyến, giá, phụ phí, VAT, Thành tiền | Dò từng chuyến | A | GT cao | Cao | Cao | C | | `trips-ui:126-164` |
| F2 | Sửa tại ô: cont, hãng tàu, ngày, nơi đi, nơi đến, shipper | Chữa thông tin | A | Đo: 2 | Vừa | Cao khi đổi tháng | Ô | Đổi ngày sang tháng khác thì hỏi | `edit-ui:78-91` |
| F3 | Ô đơn giá, trống ghi "chưa có giá" | Nhập giá | A | Đo: 140, 31 sổ | Cao | Cao | Ô | | `trips-ui:142-152` |
| F4 | "booking …" trong ô giá (chưa giá, booking đọc ra số) | Khỏi mở file booking | A | 181/239 chuyến | Cao | **Cao: phụ phí kèm không vào** | Ô | F3 | `trips-ui:147-148`, `edit-ui:214-216` |
| F5 | Chữ theo bảng giá: "chờ điền giá", "≠ bảng", "thiếu …" | Biết giá lệch bảng | A | Sổ có bảng giá | Vừa | Cao | Ô | C5 | `price-ui:84-97` |
| F6 | Dán cột giá từ Excel, có xem lại | Nhập nhanh nhiều chuyến | A | GT hiếm | Cao | Cao | T | C5 | `edit-ui:300-349` |
| F7 | Hỏi lại khi giá quá lớn hoặc quá nhỏ | Bắt gõ thừa số 0 | A | GT thấp | Cao | Cao | Ô | | `edit-ui:51`, `model:25` |
| F8 | Cột phí có tên: gõ tại ô, Delete để bỏ khoản | Nhập phụ phí thường gặp | A | Đo: 50 ô, 11 sổ | Cao | Cao | Ô | F9 | `fee-ui:120-176`, `:214` |
| F9 | Ô "Khác": tổng các khoản không có cột riêng, bấm để mở Chi tiết phụ phí | Khoản ít gặp | A | Đo: 34 khoản, 12 sổ | Cao | Cao | C | F8 | `trips-ui:74-79`, `fee-ui:232-272` |
| F10 | ⋯ của chuyến: Thêm phụ phí, Xóa chuyến | Việc hiếm trên chuyến | A | Đo: 16 xóa | Vừa | Cao | C | F9, K4 | `row-act-ui:55-73` |
| F11 | Tick nhiều dòng: Thêm phụ phí cho n chuyến, Xóa n dòng | Làm một lần cho nhiều dòng | A | GT hiếm | Vừa | Cao | nhiều C | | `row-act-ui:41-45`, `fee-ui:232` |
| F12 | Dấu cam ở ô Khác và hộp trả lời phụ phí | So với bảng chi phí | A | 15 cont, 10 sổ | Cao | Cao | C | C2, K4 | `ps-ui:149-180` |
| F13 | Chữ "không tính" ở ô Khác (đã trả lời Không tính) | Khỏi hỏi lại | A | 64 khoản, 13 sổ | Vừa | Vừa | C | | `ps-ui:157-166` |
| F14 | Cột VAT 8% (sổ có VAT) | VAT từng chuyến | A | 8 sổ | Cao | Cao | Ô | H5 | `trips-ui:86-90` |
| F15 | Cột Cước tàu, DV hải quan, Nội địa (sổ có cước tàu) | Giá trọn gói trừ cước khách tự trả | A | 1 sổ | Cao với sổ đó | Cao | S | Nhãn "thiếu cước" | `trips-ui:55-86` |
| F16 | Cột Consignee (1 sổ trong danh sách máy chủ) | Khách cần cột này khi đối chiếu | A | 1 sổ | Vừa | – | S | Debit note cũng có | `trips-ui:133-135` |
| F17 | Nhãn "chờ kiểm" và "đã loại" ở ô Thành tiền | Chặn trùng cont tính vào nợ | A | 0 hôm nay | Cao | Cao | C | | `trips-ui:153-156`, `edit-ui:22-31` |
| F18 | Thành tiền chưa trừ cước tàu: tô và chú thích | Biết số đang cao hơn số phải thu | A | 0 hôm nay | Cao | Cao | C | F15 | `trips-ui:157` |
| F19 | Đối soát hoặc Chi tiết (hai kiểu bảng) | Dò nhanh hoặc nhập liệu | A | GT vừa | Vừa | Thấp | XEM | D14 | `kieu-bang-ui:11-20` |
| F20 | Nhãn việc của từng chuyến ở Đối soát: "chưa giá", "thiếu cước", "phí chưa tính" | Thấy lý do ngay ở dòng | A | GT vừa | Cao | Vừa | C | C13 | `kieu-bang-ui:26-40` |
| F21 | Công thức: bấm ô Thành tiền, VAT, DV hải quan; từng khoản một màu | Biết số tính từ đâu | A | GT thấp | Vừa | – | Ô | Chưa có cho dòng Cộng | `cong-thuc-ui:16-43` |
| F22 | Chọn vùng ô, Ctrl+C dán sang Excel | Đối chiếu trên Excel | A | GT vừa | Vừa | Thấp | XEM | | `copy-ui:2-5` |
| F23 | Cột Thành tiền ghim phải; số bị che một phần hiện "…" | Không đọc nhầm nửa con số | A | GT cao | Cao | Cao nếu bỏ | XEM | | `chia-cot.js` |

## G. Việc chờ và dòng từ nguồn ngoài

Bốn nguồn khác nhau đang cùng mang chữ "Sheet": booking (danh sách chuyến), bảng chi phí (phụ phí), tab công nợ cũ, và danh sách thông tin công ty.

| # | Thành phần (hiện khi) | Mục đích | Ai | Tần suất | Cần | Rủi ro | Phạm vi | Liên quan, trùng | Bằng chứng |
|---|---|---|---|---|---|---|---|---|---|
| G1 | Hàng "CHỜ DUYỆT" kèm lý do, nút Duyệt | Chuyến mới chưa tự vào | A | 6, 4 sổ | Vừa | Vừa: vào nhầm sổ | C | C1 | `trips-ui:191-206` |
| G2 | Hàng "CHỜ TAB SHEET · Không cần làm gì" | Giải thích vì sao chưa tự vào | A | 16, 10 sổ | Thấp | – | C | | `trips-ui:34`, `:192` |
| G3 | Hàng "KHÁC: …" | Dòng booking chưa nối được chuyến nào | A | 13, 4 sổ | Vừa | Vừa | C | | `trips-ui:193` |
| G4 | Hàng "CHƯA VÀO SỔ" kèm link Xem (máy so sổ mỗi giờ) | Cont có ở booking mà sổ chưa có | A | 31, 10 sổ | Cao | Cao: sót doanh thu | C | Báo cáo tháng | `trips-ui:208-215` |
| G5 | Dòng "Booking đổi · Tiền không đổi" và "KHÁC: …" dưới chuyến | Booking sửa sau khi vào sổ | A | 8, 4 sổ | Vừa | Cao khi đổi ngày | C | G6 | `trips-ui:224-230` |
| G6 | Khung Giữ web, Lấy Sheet, Đã xem | Chọn một bên cho từng ô | A | Đo: 26 | Cao | Cao | Ô | Chữ "Sheet" là booking | `sheet-ui:35-45` |
| G7 | "Máy tự xóa sau khoảng 1 giờ", nút Giữ, Xóa | Chuyến booking đã bỏ | A | 0 | Cao | Cao | C | C7 | `sheet-ui:157` |

## H. Cấu hình

| # | Thành phần (hiện khi) | Mục đích | Ai | Tần suất | Cần | Rủi ro | Phạm vi | Liên quan, trùng | Bằng chứng |
|---|---|---|---|---|---|---|---|---|---|
| H1 | Menu tên cột: cột chung thì Dời, "Ẩn cột… cho mọi sổ" | Đổi bộ cột | D | GT hiếm | Thấp | Vừa | **HT** | H3 | `cot-phi-menu:21-27` |
| H2 | Nút Thêm cột phí (cột cho sổ này) | Sổ hay dùng một loại phí | A D | Đo: 4 lần, 2 sổ | Vừa | Thấp | S | | `cot-phi-ui:159` |
| H3 | Menu cột riêng: Bỏ cột, Dùng cho mọi sổ | Quản cột riêng của sổ | D | GT hiếm | Thấp | Vừa | S → **HT** | H1 | `cot-phi-menu:24-26` |
| H4 | Link "Quản lý loại phụ phí" (chỉ quản lý) | Sửa danh mục phí | D | GT hiếm | Thấp | Vừa | **HT** | Trang danh mục | `cot-phi-menu:17` |
| H5 | Nút VAT 8%, nền xanh khi đang tính, chú thích nói tháng đang xem | Đặt cách tính VAT | A D | 8 sổ | Cao | Cao | S, từ một tháng | F14 | `vat-ui:33-41` |
| H6 | Hộp VAT: áp từ tháng, cách tính, trước → sau, cảnh báo VAT gõ tay | Đổi và xem trước | A D | GT hiếm | Cao | Cao | S | **Mở ra chọn tháng hiện tại** | `vat-ui:72-110` |
| H7 | Nút Bảng giá, mở bảng theo đợt, dán từ Excel, bước xem lại | Giữ giá theo tuyến | A D | Đo: 2 | Cao | Cao | S | C5, C6 | `price-ui:67`, `:424-459`, `:844` |
| H8 | Danh sách shipper giá TT, chuyển shipper sang giá TT | Bậc giá theo shipper | A D | GT hiếm | Vừa | Cao | S | H7 | `price-ui:521-531` |
| H9 | Nút Làm mới từ Sheet | Kéo booking mới ngay | A | GT thấp | Thấp | – | **HT** | B7 | `live.html:13`, `ui:349` |
| H10 | Cấu hình debit note: công ty, tài khoản, VAT, ACCOUNT STATUS | Chứng từ đúng pháp nhân | A | không đo được | Cao | Cao: nhầm tài khoản | S, nhớ theo máy | J3 | `debit-ui:161`, `:251-256` |

## I. Ghi phiếu thu

| # | Thành phần (hiện khi) | Mục đích | Ai | Tần suất | Cần | Rủi ro | Phạm vi | Liên quan, trùng | Bằng chứng |
|---|---|---|---|---|---|---|---|---|---|
| I1 | Ngày trả, nút Hôm nay, "Phiếu vào T…, đang xem T…" | Đúng kỳ thu | A | Đo: 41 | Cao | Cao | P | | `entry-ui:36-37` |
| I2 | "Không rõ ngày trả" rồi Tháng khách trả | Sao kê không rõ ngày | A | GT hiếm | Vừa | Vừa | P | I1 | `entry-ui:39-40` |
| I3 | Hình thức: Thu tiền, Cấn trừ, Ứng trước, Khác | Phân loại khoản thu | A | Đo: 41 | Cao | Thấp | P | | `entry-ui:43` |
| I4 | Số tiền, gợi ý đọc số | Đúng số | A | Đo: 41 | Cao | Cao | P | F7 | `entry-ui:45-47` |
| I5 | Ghi chú | Dấu vết để tìm lại | A | GT vừa | Vừa | Thấp | P | | `entry-ui:48` |
| I6 | Ảnh chuyển khoản: Ctrl+V, kéo thả, chọn file | Chứng từ ngay lúc ghi | A | Đo: 37 | Cao | Thấp | P | E5 | `images-ui:70-77` |
| I7 | Xem lại: tổng còn nợ trước → sau; "Phần trừ nợ từng tháng hiện ngay sau khi ghi" | Kiểm trước khi ghi | A | Đo: 41 | Cao | Cao | S | E3 | `entry-ui:300-319` |
| I8 | Hỏi lại khi trùng số tiền gần ngày, và khi số bất thường | Chặn ghi hai lần, ghi thừa số 0 | A | GT thấp | Cao | Cao | P | | `entry-ui:314-316`, `model:43` |
| I9 | Nháp giữ khi đóng khung, "Nháp chưa ghi", Xóa nháp | Không mất phần đã gõ | A | GT thấp | Vừa | Thấp | P | | `entry-ui:35`, `:51` |
| I10 | Dán nhiều phiếu | Nhập một loạt từ sao kê | A | GT hiếm | Vừa | Cao | nhiều P | I12 | `entry-ui:50`, `:90-113` |
| I11 | Chia cho nhiều sổ: một lần chuyển, mỗi sổ một phiếu | Khách trả chung cho nhiều mặt hàng | A | GT hiếm | Cao | Cao | nhiều S | | `split-ui:32-43`, `:339-344` |
| I12 | Cấn trừ giữa hai sổ của cùng khách | Trả nợ sổ này bằng tiền của sổ kia, không qua tiền mặt | A | 0 | Cao khi cần | Cao | hai S | | `offset-ui:39-77` |
| I13 | Khung điền sẵn từ Thu chi hoặc Hỏi đáp | Khỏi gõ lại | A | GT thấp | Vừa | Cao: số do máy đọc | P | Ghi rõ nguồn | `entry-ui:576-582` |

## J. Debit note

| # | Thành phần (hiện khi) | Mục đích | Ai | Tần suất | Cần | Rủi ro | Phạm vi | Liên quan, trùng | Bằng chứng |
|---|---|---|---|---|---|---|---|---|---|
| J1 | Bản in, cập nhật ngay theo lựa chọn | Thấy đúng cái khách nhận | A | không đo được | Cao | Cao | T | | `debit-ui:369-380` |
| J2 | Chọn tháng, lọc theo kho, gửi cho ai | Đúng kỳ và đúng phần | A | không đo được | Cao | Cao | T | | `debit-ui:402-404`, `:346-350` |
| J3 | Chọn công ty phát hành, tài khoản nhận, bên nhận | Đúng nơi tiền về | A | không đo được | Cao | **Cao** | S, nhớ ở máy | H10 | `debit-ui:240-256`, `:161` |
| J4 | Kiểm sáu phép, sai thì khóa nút xuất | Không gửi bảng cộng sai | A | không đo được | Cao | Cao | T | **Không gồm chuyến chưa giá** | `debit-note-v4.js:266-300` |
| J5 | Dòng trạng thái: số cont, tổng, số chuyến chưa giá, thiếu tên tàu | Biết còn thiếu gì | A | không đo được | Cao | Cao | T | J4 | `debit-ui:365-368` |
| J6 | Tải Excel, In, và ở điện thoại là Gửi Excel | Gửi khách | A | không đo được | Cao | Cao | T | | `debit-ui:150-153` |
| J7 | Lời nhắn mẫu hai thứ tiếng, Copy lời nhắn | Gửi kèm Zalo, WeChat | A | không đo được | Vừa | Cao: có số tiền | T | **Không nhắc chuyến thiếu giá** | `debit-ui:434-440` |

## K. Sửa sai, hoàn tác, thông báo

| # | Thành phần (hiện khi) | Mục đích | Ai | Tần suất | Cần | Rủi ro | Phạm vi | Liên quan, trùng | Bằng chứng |
|---|---|---|---|---|---|---|---|---|---|
| K1 | Thông báo nổi sau mỗi lần ghi, một số việc có nút Hoàn tác | Biết kết quả | A | Mỗi lần ghi | Cao | Vừa | S | C12 | `cong-no-thong-bao.js:7-90` |
| K2 | Thông báo tại ô khi ghi ngoài mạng, "Chưa rõ đã lưu" | Không ghi hai lần | A | GT hiếm | Cao | Cao | S | C9 | `entry-ui:399`, `ui:518` |
| K3 | Hộp hỏi giữa màn cho xóa và hủy: số nợ trước → sau, lý do với phiếu | Thấy hậu quả trước khi làm | A | Đo: 4 hủy, 16 xóa | Cao | Cao | P, C, T | **D12 không dùng hộp này** | `row-ask-ui:80-95` |
| K4 | Chi tiết phụ phí có phép tính Thành tiền ngay trong khung | Thấy tác động của khoản vừa gõ | A | Đo: 34 khoản | Vừa | Vừa | C | F9 | `fee-ui:255-268` |

## L. Điện thoại (dưới 760px)

Bảng chuyến chỉ để xem, không sửa ô, không duyệt, không xóa. Vẫn ghi phiếu thu và mở Debit note được ([DIEN-THOAI-CHUYEN-01](../../docs/decisions/dien-thoai-chuyen-01.md)).

| # | Thành phần (hiện khi) | Mục đích | Ai | Tần suất | Cần | Rủi ro | Phạm vi | Liên quan, trùng | Bằng chứng |
|---|---|---|---|---|---|---|---|---|---|
| L1 | Bảng chuyến ba cột, bấm hàng mở khung chi tiết, nút chuyến trước/sau | Tra nhanh khi đi đường | B C | GT thấp | Vừa | Thấp | C | F1 | `phone-ui:1-20`, `:132-135` |
| L2 | Nhãn việc của từng chuyến, câu hỏi phụ phí trong khung chi tiết | Vẫn thấy chỗ thiếu | A B | GT thấp | Vừa | Vừa | C | F20 | `phone-ui:132` |

## Bàn phím

| Phím | Ở đâu | Kết quả | Bằng chứng |
|---|---|---|---|
| Enter | Ô bảng, ô phiếu, dòng điều chỉnh tháng | Mở ô; lần hai là ghi. Ở ô giá còn xuống ô cùng cột | `edit-ui:427-429`, `:253-258` |
| Tab | Ô giá, ô phụ phí | Ghi rồi sang ô kế | `edit-ui:253` |
| Esc | Ô đang sửa, hộp, khung, công thức, menu | Bỏ, không ghi | `edit-ui:251` |
| ↑ ↓ | Trong bảng chuyến | Đi dọc theo cột đang đứng | `edit-ui:555` |
| Shift + mũi tên, Shift + bấm | Bảng chuyến | Chọn vùng để chép | `copy-ui:2-5` |
| Ctrl+C | Vùng đang chọn | Chép sang Excel | `copy-ui:136-151` |
| Delete, Backspace | Ô cột phí | Bỏ khoản đó, có hỏi | `fee-ui:214` |
| Ctrl+V | Khung Ghi phiếu, ô giá, ô cột phí | Dán ảnh, hoặc dán cột số kèm bước xem lại | `images-ui:394`, `edit-ui:349` |

## Những thứ không có, dù dễ tưởng là có

Đọc code để tìm mà không thấy:

1. Không có nút xóa bộ lọc nào khác ngoài × của thanh tô dòng.
2. Không có "chọn tất cả" chuyến của tháng: tick từng dòng (`row-act-ui:16`).
3. Không có dấu hiệu nào cho biết ô bấm vào là sửa được, ngoài con trỏ chuột.
4. Không có lối tạo điều chỉnh cho từng chuyến, dù máy chủ nhận (`web/v7_api_tables.py:74`); chỉ có câu trong Lịch sử.
5. Không có chỗ sửa ngày của khoản thu sổ gốc, dù máy chủ nhận ([NGAY-THU-GOC-01](../../docs/decisions/ngay-thu-goc-01.md) mục 5).
6. Không có nhật ký xuất debit note, nên không biết đã gửi bản nào cho ai.
7. Không có cảnh báo khi gõ tay khoản VAT ở sổ đã bật VAT; phép kiểm chỉ chạy lúc đổi cài đặt VAT (`vat-ui:62-65`).
