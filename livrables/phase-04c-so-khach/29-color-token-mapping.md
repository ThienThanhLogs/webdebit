# 29 · Đối chiếu màu bản thử với token web

Phase 04C, ngày 20/12/2026. Đi cùng [trang chỉnh màu](28-color-playground.html). Bảng dưới sinh thẳng từ mã của trang đó. **Chưa đổi CSS của web.**

## 1. Dùng sao

- Trong trang chỉnh màu, tab **Bộ màu**, nút **Chép biến CSS** cho ra hai khối: khối 1 là token web đã có, khối 2 là token web chưa tách, tên bắt đầu bằng `--sk-`.
- Màu không có trong file xuất nghĩa là đang đi theo màu cha (cột "Theo").
- **JSON** là bản đầy đủ để mở lại trong trang. CSS và Markdown chỉ để đọc và làm code.

## 2. Phải tách trước khi đưa lên web

Dán khối 1 vào web là chưa đủ. Năm chỗ web đang dùng chung hoặc viết màu thẳng:

| Web bây giờ | Cần làm |
|---|---|
| `--line-soft` vừa là nền trang, vừa là kẻ dòng (`so-khach-v7-priority.css:33`) | Nền trang dùng `--page`. Trang Sổ khách chưa nạp `cong-no-theme.css` nên phải khai `--page` |
| `--col-head` vừa là đầu cột, vừa là dòng Cộng, vừa là nền rê của menu (dòng 69, 112, 177) | Tách `--sk-tot-bg` cho dòng Cộng |
| Đầu cột VAT chung màu với Thành tiền (dòng 186) | Muốn VAT có màu riêng thì thêm `--sk-gD-*` |
| `--accent` vừa là viền tiêu điểm, vừa là viền ô khi rê chuột | Bản 3 cho viền tiêu điểm #1C5CAB, viền ô khi rê xám #CFD6DE: tách `--sk-g-can` |
| 100 chỗ `#fff` viết thẳng trong `so-khach-v7.css`, 21 chỗ trong `so-khach-v7-priority.css` | Đổi sang `--surface` ở chỗ đụng tới |

`so-khach-v7-pack.css` là file sinh: sửa file gốc rồi chạy `node scripts/build-so-khach-pack.js`.

## 3. Sáu bộ màu

| Màu | 0 Hiện tại | 1 Cool Neutral | 2 Semantic | 3 Navy | 4 Soft Office |
|---|---|---|---|---|---|
| Nền trang | `#F6F7F9` | `#EDF1F5` | `#EDF1F5` | `#E8EDF2` | `#EBECEC` |
| Nền khối | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` | `#FAFAF8` |
| Nền đầu cột | `#FAFBFC` | `#E8EEF5` | `#E8EEF5` | `#2A4763` | `#E2E5E6` |
| Chữ đầu cột | `#545E6B` | `#344D68` | `#344D68` | `#F1F6FB` | `#434D56` |
| Đầu cột Giá và cước | `#FAFBFC` | `#E8EEF5` | `#DFEAF8` | `#2A4763` | `#E2E5E6` |
| Đầu cột Phụ phí | `#FAFBFC` | `#E8EEF5` | `#F5EDDA` | `#2A4763` | `#E2E5E6` |
| Đầu cột VAT | `#FAFBFC` | `#E8EEF5` | `#EBE8F4` | `#2A4763` | `#E2E5E6` |
| Đầu cột Thành tiền | `#F3F6FA` | `#D9E4F0` | `#DCEEE9` | `#16324F` | `#D6DDE2` |
| Thân cột Thành tiền | `#FAFBFD` | `#F5F8FC` | `#F3FAF7` | `#F3F7FB` | `#F3F5F5` |
| Dòng Cộng | `#FAFBFC` | `#EAF0F6` | `#E8EEF5` | `#E3EAF2` | `#E6E9EA` |
| Kẻ ngang | `#ECEFF3` | `#DFE5EC` | `#DFE5EC` | `#DFE5EC` | `#E3E5E5` |
| Viền khối | `#E1E6EC` | `#D6DEE8` | `#D6DEE8` | `#CBD5E0` | `#D3D6D7` |
| Chữ chính | `#1C222B` | `#1E293B` | `#1E293B` | `#1E293B` | `#22272D` |
| Chữ phụ | `#545E6B` | `#52647A` | `#52647A` | `#52647A` | `#555E66` |

Bộ 5 là **Tùy chỉnh**: đụng vào màu nào của bộ có sẵn thì trang tự chép sang bộ 5, bộ gốc không đổi.

Bộ 0 chưa đạt tương phản ở hai chỗ, giữ nguyên để làm mốc: viền ô nhập 1,46 và viền ô tích 2,10 (cần 3). Bốn bộ kia đạt hết các cặp đang kiểm.

## 4. Cách tính

- Thanh kéo đổi màu trong hệ OKLab: giữ sắc, chỉ đổi độ sáng hoặc độ đậm. Không phủ bộ lọc lên cả trang.
- Mười hai thanh không đụng tới menu trái, nút chính, nút xóa, cảnh báo và các nhãn trạng thái.
- Dòng khi rê và dòng đang chọn là lớp trong suốt phủ lên màu cột, nên vẫn thấy được khi cột có màu.
- Tương phản tính theo WCAG 2.2 trên màu sau khi đã chồng lớp: chữ thường 4,5, chữ lớn 3, viền ô nhập, ô tích và viền tiêu điểm 3. Kẻ trang trí không xét.

## 5. Giới hạn

- Bản thử chỉ có màn Sổ khách. `--nav`, `--ink`, `--line`… được nhiều trang khác khai cùng tên trong `cong-no-theme.css`; đổi cho cả web là việc khác.
- Chưa xem trên màn ở công ty, chưa có người nhập dùng thử.
- Trong Claude, trình duyệt có thể không cho lưu bộ màu. Khi đó trang báo rõ; xuất JSON hoặc mở file này ngay trên máy.

## 6. Bảng đầy đủ

227 màu: 41 màu đã có token trên web, 186 màu chưa. "Web" là giá trị đang chạy; bản 3 khác thì cột bên cạnh ghi màu của bản 3.

### Nền và viền chung

| Màu | Token | Theo | Web | Bản 3 |
|---|---|---|---|---|
| Nền trang | `--page` |  | #E9ECF0 | #F6F7F9 |
| Nền vùng làm việc | `--sk-main` mới | `--page` |  | #F6F7F9 |
| Nền khối | `--surface` |  | #FFFFFF | #FFFFFF |
| Nền hộp nổi | `--sk-raised` mới |  |  | #FFFFFF |
| Nền phụ | `--zebra` |  | #F8F9FB | #FAFBFC |
| Lớp phủ khi mở hộp | `--scrim` |  | #0D1B2A 35% | #1C222B 22% |
| Viền khối | `--line` |  | #D7DCE3 | #E1E6EC |
| Đường chia | `--sk-line` mới |  |  | #E4E8ED |
| Màu bóng | `--shadow-pop` |  | #1F2937 20% | #1C222B |

### Chữ

| Màu | Token | Theo | Web | Bản 3 |
|---|---|---|---|---|
| Chữ chính | `--ink` |  | #1A1A19 | #1C222B |
| Chữ phụ | `--ink-2` |  | #52514E | #545E6B |
| Chữ mờ | `--ink-3` |  | #64625C | #69737F |
| Chữ khi tắt | `--sk-dis` mới |  |  | #98A2AE |
| Tiêu đề khối | `--sk-head` mới | `--ink` |  | #1C222B |
| Chữ liên kết | `--accent-ink` |  | #1C5CAB | #1C5CAB |
| Số tiền | `--sk-num` mới | `--ink` |  | #1C222B |
| Số âm | `--sk-neg` mới | `--sk-num` |  | #1C222B |
| Số 0 | `--sk-zero` mới | `--sk-num` |  | #1C222B |
| Dấu gạch: chưa có | `--sk-miss` mới | `--ink-3` |  | #69737F |
| Số tạm tính | `--sk-prov` mới |  |  | #804600 |

### Menu trái

| Màu | Token | Theo | Web | Bản 3 |
|---|---|---|---|---|
| Nền | `--nav` |  | #16324F | #16324F |
| Icon | `--sk-nav-ic` mới | `--nav-ink` |  | #9FB1C4 |
| Chữ | `--nav-ink` |  | #C3D1E0 | #9FB1C4 |
| Nền khi rê chuột | `--nav-2` | `--nav` | #21405F | #1D3D5D |
| Nền mục đang mở | `--sk-nav-on` mới | `--nav` |  | #234566 |
| Icon mục đang mở | `--sk-nav-on-ic` mới | `--sk-nav-on-tx` |  | #FFFFFF |
| Chữ mục đang mở | `--sk-nav-on-tx` mới |  |  | #FFFFFF |
| Vạch mục đang mở | `--nav-active` |  | #6DA7EC | #FFFFFF 0% |
| Kẻ cạnh menu | `--sk-nav-div` mới |  |  | #FFFFFF 0% |

### Đầu sổ

| Màu | Token | Theo | Web | Bản 3 |
|---|---|---|---|---|
| Nền | `--sk-top-bg` mới | `--surface` |  | #FFFFFF |
| Tên khách | `--sk-top-name` mới | `--ink` |  | #1C222B |
| Thông tin phụ | `--sk-top-meta` mới | `--ink-2` |  | #545E6B |
| Số dư hiện tại | `--sk-top-bal` mới | `--sk-num` |  | #1C222B |
| Nhãn số dư | `--sk-top-lab` mới | `--ink-2` |  | #545E6B |
| Nhãn tạm tính | `--sk-top-prov` mới | `--sk-s-prov-ink` |  | #804600 |
| Nền cảnh báo | `--sk-al-bg` mới |  |  | #FEF8EC |
| Viền cảnh báo | `--sk-al-line` mới |  |  | #F0DCB9 |
| Chữ cảnh báo | `--sk-al-ink` mới |  |  | #5C3A0A |
| Nền cảnh báo khi rê | `--sk-al-hov` mới | `--sk-al-bg` |  | #FCEFD4 |
| Viền cảnh báo khi rê | `--sk-al-hov-line` mới | `--sk-al-line` |  | #E3C48C |
| Nền cảnh báo khi bấm | `--sk-al-act` mới | `--sk-al-bg` |  | #F8E6C2 |
| Nền cảnh báo đang xem | `--sk-al-on` mới | `--sk-al-bg` |  | #FBECCD |

### Dải tháng

| Màu | Token | Theo | Web | Bản 3 |
|---|---|---|---|---|
| Nền | `--sk-mon-bg` mới | `--page` |  | #F6F7F9 |
| Chữ tháng | `--sk-mon-ink` mới | `--ink-2` |  | #545E6B |
| Nền khi rê chuột | `--sk-mon-hov` mới | `--sk-mon-bg` |  | #ECEFF3 |
| Nền tháng đang xem | `--sk-mon-on` mới | `--surface` |  | #FFFFFF |
| Chữ tháng đang xem | `--sk-mon-on-ink` mới | `--ink` |  | #1C222B |
| Viền tháng đang xem | `--sk-mon-on-line` mới |  |  | #DBE1E8 |
| Chữ "tháng này" | `--sk-mon-now` mới | `--ink-2` |  | #545E6B |
| Chấm tháng thiếu số | `--sk-mon-lack` mới | `--ps-mark` |  | #D17A1C |
| Tháng chưa có | `--sk-mon-dis` mới | `--sk-dis` |  | #98A2AE |

### Tổng kết tháng

| Màu | Token | Theo | Web | Bản 3 |
|---|---|---|---|---|
| Nền | `--sk-sum-bg` mới | `--surface` |  | #FFFFFF |
| Nhãn | `--sk-sum-lab` mới | `--ink-2` |  | #545E6B |
| Nợ đầu tháng | `--sk-sum-open` mới | `--sk-num` |  | #1C222B |
| Phát sinh | `--sk-sum-gen` mới | `--sk-num` |  | #1C222B |
| Đã thu | `--sk-sum-paid` mới | `--sk-num` |  | #1C222B |
| Nợ cuối tháng | `--sk-sum-end` mới | `--sk-num` |  | #1C222B |
| Riêng tháng, đến nay | `--sk-sum-left` mới | `--sk-num` |  | #1C222B |
| Kẻ giữa các dòng | `--sk-sum-line` mới |  |  | #EEF1F4 |
| Kẻ trước kết quả | `--sk-sum-sep` mới |  |  | #CFD6DE |
| Chữ cảnh báo | `--sk-sum-warn` mới | `--sk-s-prov-ink` |  | #804600 |

### Phiếu thu

| Màu | Token | Theo | Web | Bản 3 |
|---|---|---|---|---|
| Nền dòng đầu | `--sk-pay-hbg` mới |  |  | #FFFFFF 0% |
| Chữ dòng đầu | `--sk-pay-hink` mới | `--ink-2` |  | #545E6B |
| Nền | `--sk-pay-bg` mới | `--surface` |  | #FFFFFF |
| Kẻ giữa các dòng | `--sk-pay-line` mới |  |  | #ECEFF3 |
| Số tiền phiếu | `--sk-pay-amt` mới | `--sk-num` |  | #1C222B |
| Số trừ vào tháng | `--sk-pay-al` mới | `--sk-num` |  | #1C222B |
| Hình thức | `--sk-pay-type` mới | `--ink-2` |  | #545E6B |
| Dòng khi rê chuột | `--sk-pay-hov` mới |  |  | #1C222B 3% |
| Icon chứng từ | `--sk-pay-clip` mới | `--ink-2` |  | #545E6B |
| Nút ba chấm | `--sk-pay-act` mới | `--ink-2` |  | #545E6B |

### Bảng chuyến

| Màu | Token | Theo | Web | Bản 3 |
|---|---|---|---|---|
| Nền khối bảng | `--sk-g-bg` mới | `--surface` |  | #FFFFFF |
| Nền đầu cột | `--col-head` |  | #F3F5F8 | #FAFBFC |
| Chữ đầu cột | `--sk-gh-ink` mới | `--ink-2` |  | #545E6B |
| Kẻ dưới đầu cột | `--sk-gh-line` mới |  |  | #DFE4EA |
| Kẻ trên đầu cột | `--sk-gh-top` mới | `--sk-line` |  | #E4E8ED |
| Kẻ dọc ở đầu cột | `--sk-gh-v` mới | `--sk-g-v` |  | #ECEFF3 |
| Đầu cột khi rê | `--sk-gh-hov` mới | `--col-fee` |  | #ECEFF3 |
| Chữ đầu cột khi rê | `--sk-gh-hi` mới | `--sk-gh-ink` |  | #1C222B |
| Dấu mở menu cột | `--sk-gh-caret` mới | `--col-fee-ink` |  | #8A94A0 |
| Kẻ ngang | `--line-soft` |  | #E9ECF0 | #ECEFF3 |
| Kẻ dọc | `--sk-g-v` mới |  |  | #ECEFF3 |
| Vách cột ghim | `--pin-line` |  | #C9D3DE | #CFD6DE |
| Dòng thường | `--sk-g-row` mới | `--sk-g-bg` |  | #FFFFFF |
| Dòng xen kẽ | `--sk-g-alt` mới | `--sk-g-row` |  | #FFFFFF |
| Dòng khi rê chuột | `--sk-g-hov` mới |  |  | #1C222B 3% |
| Dòng đang chọn | `--sk-g-sel` mới |  |  | #1C5CAB 8% |
| Vùng ô đang chọn | `--sk-g-rng` mới |  |  | #1C5CAB 8% |
| Viền ô đang chọn | `--sk-g-cur` mới | `--accent` |  | #1C5CAB |
| Viền ô khi rê chuột | `--sk-g-can` mới |  |  | #CFD6DE |
| Nền ô đang gõ | `--sk-g-edit` mới |  |  | #FFFFFF |
| Viền tiêu điểm | `--accent` |  | #2A78D6 | #1C5CAB |
| Ô máy tự tính | `--sk-g-ro` mới |  |  | #FFFFFF 0% |
| Ô trống | `--sk-g-nil` mới |  |  | #FFFFFF 0% |
| Dòng Cộng | `--sk-tot-bg` mới |  |  | #FAFBFC |
| Dòng Cộng, ô Thành tiền | `--sk-tot-ebg` mới |  |  | #F3F6FA |
| Kẻ trên dòng Cộng | `--sk-tot-line` mới |  |  | #DBE1E8 |
| Số dòng Cộng | `--sk-tot-ink` mới | `--sk-num` |  | #1C222B |
| Số tổng Thành tiền | `--sk-tot-eink` mới | `--sk-tot-ink` |  | #1C222B |
| Chữ dòng Cộng | `--sk-tot-lab` mới | `--ink-2` |  | #545E6B |
| Số thứ tự | `--sk-g-stt` mới | `--ink-3` |  | #69737F |
| Số container | `--sk-g-cont` mới | `--ink` |  | #1C222B |
| Số tiền | `--sk-g-amt` mới | `--sk-num` |  | #1C222B |
| Thanh cuộn | `--sk-thumb` mới |  |  | #CFD6DE |

### Nhóm cột

| Màu | Token | Theo | Web | Bản 3 |
|---|---|---|---|---|
| Thông tin chuyến: nền đầu cột | `--sk-gA-hd` mới | `--col-head` |  | #FAFBFC |
| Thông tin chuyến: chữ đầu cột | `--sk-gA-hi` mới | `--sk-gh-ink` |  | #545E6B |
| Thông tin chuyến: nền thân cột | `--sk-gA-bd` mới | `--sk-g-row` |  | #FFFFFF |
| Thông tin chuyến: chữ thân cột | `--sk-gA-bi` mới | `--ink` |  | #1C222B |
| Giá và cước: nền đầu cột | `--col-price` | `--col-head` | #E3EDF9 | #FAFBFC |
| Giá và cước: chữ đầu cột | `--col-price-ink` | `--sk-gh-ink` | #174579 | #545E6B |
| Giá và cước: nền thân cột | `--col-price-body` | `--sk-g-row` | #F2F6FC | #FFFFFF |
| Giá và cước: chữ thân cột | `--sk-gB-bi` mới | `--sk-g-amt` |  | #1C222B |
| Giá và cước: vách trước nhóm | `--sk-gB-dv` mới | `--sk-g-v` |  | #ECEFF3 |
| Phụ phí: nền đầu cột | `--col-fee` | `--col-head` | #F8EDCF | #FAFBFC |
| Phụ phí: chữ đầu cột | `--col-fee-ink` | `--sk-gh-ink` | #694500 | #545E6B |
| Phụ phí: nền thân cột | `--col-fee-body` | `--sk-g-row` | #FFF9EB | #FFFFFF |
| Phụ phí: chữ thân cột | `--sk-gC-bi` mới | `--sk-g-amt` |  | #1C222B |
| Phụ phí: vách trước nhóm | `--sk-gC-dv` mới | `--sk-g-v` |  | #ECEFF3 |
| VAT: nền đầu cột | `--sk-gD-hd` mới | `--col-head` |  | #FAFBFC |
| VAT: chữ đầu cột | `--sk-gD-hi` mới | `--sk-gh-ink` |  | #545E6B |
| VAT: nền thân cột | `--sk-gD-bd` mới | `--sk-g-row` |  | #FFFFFF |
| VAT: chữ thân cột | `--sk-gD-bi` mới | `--sk-g-amt` |  | #1C222B |
| VAT: vách trước nhóm | `--sk-gD-dv` mới | `--sk-g-v` |  | #ECEFF3 |
| Thành tiền: nền đầu cột | `--col-total` |  | #DCEFE9 | #F3F6FA |
| Thành tiền: chữ đầu cột | `--col-total-ink` |  | #145647 | #2C4A69 |
| Thành tiền: nền thân cột | `--col-total-body` |  | #EDF7F3 | #FAFBFD |
| Thành tiền: chữ thân cột | `--sk-gE-bi` mới | `--sk-num` |  | #1C222B |
| Thành tiền: vách trước nhóm | `--sk-gE-dv` mới | `--sk-g-v` |  | #ECEFF3 |

### Trạng thái

| Màu | Token | Theo | Web | Bản 3 |
|---|---|---|---|---|
| Đã lưu: nền | `--ok-soft` |  | #E3F3E8 | #E6F4EC |
| Đã lưu: chữ | `--ok` |  | #17663A | #17663A |
| Đã lưu: viền | `--ok-line` |  | #9FD3B0 | #9FD3B0 |
| Đã lưu: icon | `--sk-s-ok-ic` mới | `--ok` |  | #17663A |
| Đã lưu: ô vừa lưu | `--sk-s-ok-hi` mới | `--ok-soft` |  | #DFF0E6 |
| Cảnh báo: nền | `--warning-soft` |  | #FDF3E1 | #FDF2DE |
| Cảnh báo: chữ | `--warning` |  | #9A5B00 | #804600 |
| Cảnh báo: viền | `--warning-line` |  | #E3C98F | #F0DCB9 |
| Cảnh báo: icon | `--ps-mark` |  | #C2570C | #D17A1C |
| Nguy hiểm: nền | `--critical-soft` |  | #FDECEA | #FBF0EF |
| Nguy hiểm: chữ | `--critical-ink` |  | #A3221F | #A3221F |
| Nguy hiểm: viền | `--critical` | `--critical-ink` | #C8322F | #A3221F |
| Nguy hiểm: icon | `--sk-s-crit-ic` mới | `--critical-ink` |  | #A3221F |
| Thông tin: nền | `--accent-soft` |  | #EAF2FC | #EEF3FA |
| Thông tin: chữ | `--sk-s-info-ink` mới | `--accent-ink` |  | #1C5CAB |
| Thông tin: viền | `--sk-s-info-line` mới |  |  | #C9D9EC |
| Thông tin: icon | `--sk-s-info-ic` mới | `--accent-ink` |  | #1C5CAB |
| Chờ vào sổ: nền | `--sk-s-pend-bg` mới | `--sk-g-row` |  | #FFFFFF |
| Chờ vào sổ: chữ | `--sk-s-pend-ink` mới | `--ink-2` |  | #545E6B |
| Chờ vào sổ: viền | `--sk-s-pend-line` mới | `--line-soft` |  | #ECEFF3 |
| Chờ vào sổ: icon | `--sk-s-pend-ic` mới | `--ink` |  | #1C222B |
| Chờ vào sổ: dòng chờ đang xem | `--sk-s-pend-on` mới |  |  | #F0C878 16% |
| Thiếu giá: nền | `--sk-s-price-bg` mới | `--warning-soft` |  | #FDF2DE |
| Thiếu giá: chữ | `--sk-s-price-ink` mới | `--warning` |  | #804600 |
| Thiếu giá: viền | `--sk-s-price-line` mới | `--warning-line` |  | #F0DCB9 |
| Thiếu giá: icon | `--sk-s-price-ic` mới | `--sk-al-ink` |  | #5C3A0A |
| Thiếu cước: nền | `--sk-s-ocean-bg` mới | `--warning-soft` |  | #FDF2DE |
| Thiếu cước: chữ | `--sk-s-ocean-ink` mới | `--warning` |  | #804600 |
| Thiếu cước: viền | `--sk-s-ocean-line` mới | `--warning-line` |  | #F0DCB9 |
| Thiếu cước: icon | `--sk-s-ocean-ic` mới | `--sk-al-ink` |  | #5C3A0A |
| Phí cần xem: nền | `--sk-s-fee-bg` mới | `--warning-soft` |  | #FDF2DE |
| Phí cần xem: chữ | `--sk-s-fee-ink` mới | `--warning` |  | #804600 |
| Phí cần xem: viền | `--sk-s-fee-line` mới | `--warning-line` |  | #F0DCB9 |
| Phí cần xem: icon | `--sk-s-fee-ic` mới | `--sk-al-ink` |  | #5C3A0A |
| Phí cần xem: nền khi rê chuột | `--sk-s-fee-hov` mới | `--sk-s-fee-bg` |  | #FAE6C3 |
| Booking mới: nền | `--sk-s-book-bg` mới | `--surface` |  | #FFFFFF |
| Booking mới: chữ | `--sk-s-book-ink` mới | `--ink` |  | #1C222B |
| Booking mới: viền | `--sk-s-book-line` mới | `--control-line` |  | #DFE4EA |
| Booking mới: icon | `--sk-s-book-ic` mới | `--sk-s-book-ink` |  | #1C222B |
| Khác Sheet: nền | `--sk-s-diff-bg` mới | `--surface` |  | #FFFFFF |
| Khác Sheet: chữ | `--sk-s-diff-ink` mới | `--ink` |  | #1C222B |
| Khác Sheet: viền | `--sk-s-diff-line` mới | `--sk-bt-hov-line` |  | #CFD6DE |
| Khác Sheet: icon | `--sk-s-diff-ic` mới | `--sk-s-diff-ink` |  | #1C222B |
| Tạm tính: nền | `--sk-s-prov-bg` mới |  |  | #FFFFFF 0% |
| Tạm tính: chữ | `--sk-s-prov-ink` mới | `--sk-prov` |  | #804600 |
| Tạm tính: viền | `--sk-s-prov-line` mới |  |  | #FFFFFF 0% |
| Tạm tính: icon | `--sk-s-prov-ic` mới | `--sk-s-prov-ink` |  | #804600 |

### Nút, ô nhập, hộp

| Màu | Token | Theo | Web | Bản 3 |
|---|---|---|---|---|
| Nút chính: nền | `--sk-pri-bg` mới |  |  | #16324F |
| Nút chính: chữ | `--sk-pri-ink` mới |  |  | #FFFFFF |
| Nút chính: nền khi rê | `--sk-pri-hov` mới | `--sk-pri-bg` |  | #21476D |
| Nút chính: nền khi bấm | `--sk-pri-act` mới | `--sk-pri-bg` |  | #0F263D |
| Nút phụ: nền | `--sk-bt-bg` mới | `--surface` |  | #FFFFFF |
| Nút phụ: chữ | `--control-ink` | `--ink` | #173D65 | #1C222B |
| Nút phụ: viền | `--control-line` |  | #8DAAC9 | #DFE4EA |
| Nút phụ: nền khi rê | `--control-hover` | `--sk-bt-bg` | #EEF4FB | #F4F6F8 |
| Nút phụ: viền khi rê | `--sk-bt-hov-line` mới | `--control-line` |  | #CFD6DE |
| Nút phụ: nền khi bấm | `--sk-bt-act` mới | `--sk-bt-bg` |  | #ECEFF3 |
| Nút phụ: nền đang chọn | `--sk-bt-on` mới | `--accent-soft` |  | #EEF3FA |
| Nút phụ: chữ đang chọn | `--sk-bt-on-ink` mới | `--accent-ink` |  | #1C5CAB |
| Nút phụ: viền đang chọn | `--sk-bt-on-line` mới | `--sk-s-info-line` |  | #C9D9EC |
| Nút xóa: nền | `--sk-bad-bg` mới | `--critical-ink` |  | #A3221F |
| Nút xóa: chữ | `--sk-bad-ink` mới |  |  | #FFFFFF |
| Nút xóa: nền khi rê | `--sk-bad-hov` mới | `--sk-bad-bg` |  | #861A18 |
| Nút xóa: nền khi bấm | `--sk-bad-act` mới | `--sk-bad-bg` |  | #6F1412 |
| Nút chữ: chữ | `--sk-gho-ink` mới | `--ink-2` |  | #545E6B |
| Nút chữ: nền khi rê | `--sk-gho-hov` mới |  |  | #ECEFF3 |
| Nút icon: icon | `--sk-ib-ink` mới | `--ink-2` |  | #545E6B |
| Nút icon: nền khi rê | `--sk-ib-hov` mới |  |  | #ECEFF3 |
| Nút icon: nền khi bấm | `--sk-ib-act` mới | `--sk-ib-hov` |  | #E1E6EC |
| Nút icon: nền đang mở | `--sk-ib-on` mới | `--sk-bt-on` |  | #EEF3FA |
| Chọn một: nền | `--sk-seg-bg` mới |  |  | #F3F5F7 |
| Chọn một: viền | `--sk-seg-line` mới | `--control-line` |  | #DFE4EA |
| Chọn một: chữ | `--sk-seg-ink` mới | `--ink-2` |  | #545E6B |
| Chọn một: nền đang chọn | `--sk-seg-on` mới |  |  | #FFFFFF |
| Chọn một: chữ đang chọn | `--sk-seg-on-ink` mới | `--ink` |  | #1C222B |
| Chọn một: viền đang chọn | `--sk-seg-on-line` mới |  |  | #DBE1E8 |
| Menu: nền | `--sk-menu-bg` mới | `--sk-raised` |  | #FFFFFF |
| Menu: chữ | `--sk-menu-ink` mới | `--ink` |  | #1C222B |
| Menu: nền khi rê | `--sk-menu-hov` mới |  |  | #F1F4F7 |
| Hộp nổi: nền | `--sk-pop-bg` mới | `--sk-raised` |  | #FFFFFF |
| Hộp nổi: kẻ trong hộp | `--sk-pop-line` mới |  |  | #ECEFF3 |
| Hộp nổi: khối kết quả | `--sk-pop-box` mới | `--zebra` |  | #FAFBFC |
| Chú thích: nền | `--sk-tip-bg` mới | `--nav` |  | #16324F |
| Chú thích: chữ | `--sk-tip-ink` mới |  |  | #FFFFFF |
| Hộp hỏi, ngăn: nền | `--sk-dlg-bg` mới | `--sk-raised` |  | #FFFFFF |
| Ô nhập: nền | `--sk-in-bg` mới | `--sk-raised` |  | #FFFFFF |
| Ô nhập: chữ | `--sk-in-ink` mới | `--ink` |  | #1C222B |
| Ô nhập: viền | `--sk-in-line` mới |  |  | #CFD6DE |
| Ô nhập: viền khi rê | `--sk-in-hov` mới | `--sk-in-line` |  | #AAB4BF |
| Ô nhập: viền tiêu điểm | `--sk-in-focus` mới | `--accent` |  | #1C5CAB |
| Ô nhập: viền khi sai | `--sk-in-err` mới | `--critical` |  | #A3221F |
| Ô tích: nền | `--sk-ck-bg` mới |  |  | #FFFFFF |
| Ô tích: viền | `--sk-ck-line` mới |  |  | #AAB4BF |
| Ô tích: nền khi tích | `--sk-ck-on` mới | `--accent` |  | #1C5CAB |
| Ô tích: dấu tích | `--sk-ck-tick` mới |  |  | #FFFFFF |
| Khi tắt: nền | `--sk-dis-bg` mới |  |  | #F8F9FA |
| Khi tắt: viền | `--sk-dis-line` mới |  |  | #E9EDF1 |
| Dòng báo: nền | `--sk-toast-bg` mới | `--sk-pri-bg` |  | #16324F |
| Dòng báo: chữ | `--sk-toast-ink` mới |  |  | #FFFFFF |
