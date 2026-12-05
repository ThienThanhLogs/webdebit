# DESIGN — token thiết kế dùng chung cho webdebit

Cập nhật 24/10/2026 sau vòng duyệt mockup (v3 chi tiết · v4 nhìn nhanh · danh sách đòi nợ heat map).
Trạng thái: **người dùng đã duyệt hướng qua mockup HTML** (dashboard-tong-quan-v3, dashboard-tong-quan-v4,
danh-sach-doi-no); chưa qua Penpot — nếu cần quy trình Penpot chuẩn thì chuyển sau, nội dung không đổi.
Mục tiêu: mọi trang web dùng chung một bộ token và một giọng văn, hết tình trạng mỗi trang một tông.

## Nguyên tắc

- Thuần CSS, không framework, không font ngoài (CSP app thật: `default-src 'none'`); font stack hệ thống đủ dấu tiếng Việt.
- Tiền là chuỗi VND nguyên; hiển thị `font-variant-numeric: tabular-nums`, nhóm nghìn `vi-VN`, đơn vị "đ".
- **Kỷ luật màu**: xám + MỘT xanh navy; đỏ chỉ dành cho cảnh báo thật (nợ quá hạn, số đếm việc). Không màu trang trí.
- **Ngôn ngữ thường ngày**: nhãn là câu nói tự nhiên ("Khách đang nợ mình", "Nợ bao lâu rồi?", "Thu có theo kịp nợ mới không?"); không thuật ngữ kế toán khi có cách nói thường ("trả thừa" thay "dư"/"ứng trước" trên nhãn; thuật ngữ nghiệp vụ giữ ở drawer/sổ chi tiết). Giải thích chỉ xuất hiện khi bấm vào (drawer), không rải chú thích trên màn hình.
- Hover/focus 120–150ms; tôn trọng `prefers-reduced-motion`; mọi hàng bấm được cao ≥44px; focus ring 2px navy.

## Màu (CSS custom properties)

| Token | Giá trị | Dùng cho |
| --- | --- | --- |
| `--bg` / `--card` | `#f6f7f9` / `#ffffff` | nền trang / bề mặt thẻ |
| `--ink` / `--ink2` / `--muted` | `#111827` / `#374151` / `#6b7280` | chữ chính/phụ/ghi chú (≥4.5:1 trên trắng) |
| `--line` / `--line2` | `#e5e7eb` / `#d1d5db` | viền trong / viền ngoài |
| `--brand` / `--link` / `--accent` | `#1e4e8c` / `#1d4ed8` | tiêu đề / liên kết / hành động chính |
| `--b-current` → `--b-over6` | `#9aa9bc` → `#71839c` → `#46587a` → `#b91c1c` | thang tuổi nợ: cùng sắc đậm dần theo độ già, chỉ nhóm trên 6 tháng được đỏ |
| `--bad` / `--bad-bg` | `#b91c1c` / `#fdecec` | cảnh báo: nợ quá hạn, số đếm việc |
| `--ok` / `--ok-bg` | `#15803d` / `#e7f0e9` | trạng thái tốt (khớp, tháng mở) |
| `--info-bg` | `#eef2f6` | hover, nền chip đếm |

## Typography

- Stack `"Segoe UI", system-ui, sans-serif`; body 14px/1.5; số tiền `.money` (tabular-nums, nowrap).
- Scale: 13 · 14 · 15 · 16 · 18 · 22 · 28 (`lint:tok` trong `npm run check` chặn cỡ ngoài thang này; thang cũ 11/12/20/27/46 của vòng mockup 24/10 không dùng nữa).
- Trọng số: 400 body · 600 nhãn/nút · 700 tiêu đề · 800 KPI/hero.

## Spacing & bề mặt

- Nhịp 4/8: 4 · 8 · 12 · 16 · 20; khe lưới thẻ 12px.
- Thẻ: nền trắng, viền `--line` 1px, bo 8px, bóng `0 1px 2px #1118270d`. Khối ĐỀ XUẤT/CẦN BACKEND: nét đứt vàng + nhãn.

## Biểu diễn dữ liệu (chốt theo research 24/10/2026)

| Dạng | Dùng cho | Trang |
| --- | --- | --- |
| Thanh ngang từng nhóm (scale theo nhóm lớn nhất, già nhất trên cùng) | Aging tại một thời điểm | v3, v4 |
| Cột xếp lớp theo tháng | Cơ cấu aging theo thời gian; tổng cột ghi trên đỉnh | v4 |
| Cột kép (xám vs navy) | Nợ mới vs đã thu từng tháng | v4 |
| Đường + vùng nhạt | Tổng nợ theo tháng (đặt cạnh số hero) | v4 |
| Hàng ưu tiên + dải tháng (sort mặc định theo tiền quá hạn; 1 mini-bar/tháng, đỏ = đã quá 3 tháng) | Danh sách đòi nợ — chọn trong 3 phương án ngày 24/10/2026 | danh-sach-doi-no |
| Heat map (khách × tháng) | Đã thử và thay bằng hướng trên sau feedback (mất hierarchy, phải đọc ô từng ô) | — |
| Không dùng | donut/pie cho aging; stacked bar cho so sánh một thời điểm | — |

## Thành phần dùng chung

Drawer chi tiết khách (mẫu history-panel của sổ V7: tổng nợ, nợ theo độ già, phiếu thu gần đây, việc phải xử lý, nút mở sổ) · chip "X tháng chưa trả" (đỏ ≥6, xám 3–5, nhạt <3) · KPI viền trái 3px màu semantic · bảng sort được (aria-sort khi code thật) · hàng bấm được min-height 44px.

## Mẫu tương tác: khi dùng, khi không dùng

Tóm ngày 5/12/2026 từ code Sổ khách đang chạy (`preview/so-khach-v7-*.js`). Máy chủ mới là nơi chặn (tháng khóa, sổ vừa đổi, thiếu quyền); các mẫu dưới chỉ chọn cách hỏi người trước khi gửi lệnh. Thêm mẫu mới thì viết đủ ba ý như dưới.

1. **Sửa thẳng tại ô** (`so-khach-v7-edit-ui.js`)
   - Dùng khi: sửa một ô chuyến hay phiếu trong tháng mở. Enter lưu luôn, không hỏi lại; Lịch sử ghi trước → sau.
   - Không dùng khi: tháng đã khóa (mở khóa trước, mẫu 2); xóa hay hủy cả dòng (mẫu 4).
   - Bắt buộc: Esc trả giá trị cũ; Enter xong thì tiêu điểm xuống ô cùng cột ở hàng dưới; lỗi hiện ngay tại ô.
2. **Dòng hỏi tại chỗ** (`askPrice`, `askMove`, `askLock` trong `so-khach-v7-edit-ui.js`)
   - Dùng khi: máy nghi gõ nhầm nhưng có thể đúng (đơn giá ngoài khoảng 1 triệu đến 1 tỷ đ, ngày mới rơi sang tháng khác), hoặc một câu có/không trước việc đảo lại được (khóa, mở khóa tháng). Hỏi, không chặn.
   - Không dùng khi: việc làm mất dòng khỏi tổng hay hủy phiếu (mẫu 4); chỉ báo tin, không cần trả lời (mẫu 5).
   - Bắt buộc: dòng hỏi nằm ngay dưới dòng hay nút gây ra nó; câu nói hậu quả; nút đồng ý nói đúng việc kèm giá trị ("Ghi <số> đ", "Chuyển sang tháng 3", "Khóa tháng 3"), nút kia giữ nguyên hiện trạng ("Sửa lại", "Giữ ngày cũ", "Thôi"); Esc như nút giữ nguyên và trả tiêu điểm về chỗ đã mở; nghi nhầm tiền thì tiêu điểm vào nút an toàn.
3. **Bước xem lại trước khi ghi** (`so-khach-v7-entry-ui.js`; cấn trừ cùng ý ở `so-khach-v7-offset-ui.js`)
   - Dùng khi: tạo bản ghi tiền mới: phiếu thu, dán nhiều phiếu, cấn trừ hai sổ.
   - Không dùng khi: sửa một ô đã có (mẫu 1).
   - Bắt buộc: một câu tóm tắt (số tiền, hình thức, ngày, tháng của phiếu); tổng còn nợ trước → sau do model tính; nghi trùng hay nghi nhầm đơn vị thì phải tích ô "Vẫn ghi" / "Đúng số này" mới ghi được; tiêu điểm vào câu tóm tắt, không vào nút Ghi, để Enter hai lần không ghi luôn; hai nút "Sửa lại" và "Ghi phiếu"; sổ tạm ngưng tự cập nhật khi khung đang mở để số trước → sau không đổi dưới tay.
4. **Hộp giữa màn có số tính thử** (`so-khach-v7-row-ask-ui.js`)
   - Dùng khi: xóa hay hủy dòng, hủy phiếu: việc làm mất dòng khỏi tổng.
   - Không dùng khi: câu có/không không làm mất dòng (mẫu 2).
   - Bắt buộc: liệt kê các dòng bị ảnh hưởng; nợ trước → sau do máy chủ tính thử (chạy lệnh rồi hoàn tác, không ghi gì); nút đỏ chỉ bấm được khi đã có số tính thử; hủy phiếu bắt buộc lý do; lỗi của lệnh thật hiện ngay trong hộp; phần còn lại của trang bị chặn (`cong-no-modal.js`).
5. **Băng kết quả kèm lối hoàn tác** (hàm `done` trong `so-khach-v7-entry-ui.js`)
   - Dùng khi: vừa ghi xong việc đụng tiền: nói đã ghi gì và trừ vào tháng nào.
   - Không dùng khi: lỗi của một ô hay một dòng (hiện tại chỗ, mẫu 1); còn chờ người trả lời (mẫu 2–4).
   - Bắt buộc: `role="status"`; dòng vừa ghi tô 3 giây; có lối hoàn tác ngay ("Hủy phiếu vừa ghi" mở hộp hủy với lý do điền sẵn, người dùng tự bấm); nút Đóng.

## Cấu trúc 3 trang (đề xuất)

1. **Nhìn nhanh** (`dashboard-tong-quan-v4`): hero tổng nợ + đường 12 tháng → aging thanh ngang → nợ mới vs đã thu → cơ cấu aging theo tháng → khách nợ nhiều nhất (hàng thanh) → việc cần làm (đếm) → 2 khối đề xuất.
2. **Chi tiết** (`dashboard-tong-quan-v3`): dải 4 KPI → aging → khách nợ nhiều nhất → theo mặt hàng → hôm nay → việc cần làm → 2 khối đề xuất.
3. **Đòi nợ** (`danh-sach-doi-no`): heat map khách × nhóm tuổi + bảng khách cần chú ý.

## Áp dụng

Trang thật (`dashboard-v7`, `so-khach-v7`) đưa token vào một stylesheet chung, thay dần màu hardcode. Mockup tham chiếu sống trong `preview/mockups/` (serve bằng `python -m http.server` từ thư mục mockups).
