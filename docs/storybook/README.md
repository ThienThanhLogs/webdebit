# HTH UI Library (Storybook)

Trạng thái: **đã chạy ở máy dev**, 20/12/2026. Không lên `hao`, không có trong gói release, chưa nằm trong `npm run check` và CI.

Storybook là chỗ xem và bấm thử từng thành phần của web công nợ mà không mở sổ thật. Nó dùng CSS và JS **đang chạy** của web, với tên, số cont và số tiền bịa.

## Mở lên xem

Lần đầu, hoặc khi `package.json` đổi:

```powershell
npm ci --ignore-scripts
```

Mở thư viện:

```powershell
npm run storybook
```

Vào <http://127.0.0.1:6006>. Dừng bằng Ctrl+C. Chỉ máy đang chạy mở được, máy khác trong mạng thì không. Báo cổng 6006 đang bận nghĩa là một Storybook khác còn chạy; tắt nó trước.

## Dùng thế nào

- **Cột trái** chia nhóm từ 00 tới 11. Mở một thành phần ra là các trạng thái của nó.
- **Controls** (dưới): đổi chữ, số, kiểu. Ví dụ `04 Data Display › Số tiền`, bật "Chưa có số" thì ô thành `—`, không thành 0.
- **Interactions**: các bước máy đã bấm thử, chạy lại được từng bước.
- **Accessibility**: lỗi tiếp cận máy tìm được (tương phản, nhãn, phím).
- **Thanh trên**: đổi khổ màn (sáu khổ từ 1920 tới điện thoại 390), nền, thước đo, khung viền.
- **Docs**: trang mô tả và bảng tham số của thành phần.

Muốn góp ý, gửi đường dẫn trên thanh địa chỉ: nó giữ đúng story và các giá trị đang chọn.

## Cái nào là thật

| Mức | Nghĩa | Gồm |
| --- | --- | --- |
| Thật | Story gọi đúng lớp CSS và hàm của web | Nút, viên lọc, nhãn, số đếm, số tiền, ô chữ, thông báo, hộp thoại, menu cột, bảng chung, token |
| Adapter | Màn Sổ khách thật chạy trong khung riêng với sổ giả, phần không cần thì ẩn | Nút chỉ có hình, ô tích, chọn tháng, bảng chuyến, tổng kết tháng, việc cần xem, cả màn |
| Story ghép | Thành phần thật, vài câu chữ và chỗ nối do story viết | Ô nhập tiền |

Adapter khác web thật ở bốn điểm: dữ liệu giả; không có người khác cùng mở sổ; phiếu thu giả không phân bổ theo nợ cũ trước như máy chủ; lệnh ghi ngoài phiếu thu, đơn giá và cột phí chỉ trả câu báo bản thử. Đừng dùng số trong adapter để kiểm công thức tiền.

Thư viện chỉ có giao diện **hiện tại**. Bản đề xuất Phase 00 tới 04 (PR 1101) chưa được duyệt nên không vào đây.

## Cách ly với web thật

- Storybook nằm ở `.storybook/` và `stories/`, ngoài `cong-no-web-handoff/`. Gói release chỉ lấy file theo `scripts/deploy/release-paths.txt`, không có hai thư mục này.
- Story không nạp file có gọi mạng (`cong-no-net.js`, `so-khach-v7-api.js`, `app-nav.js`). Riêng khung adapter chạy cả màn, nên mạng, sự kiện và bộ nhớ trình duyệt bị thay bằng lớp giả `ban-thu-shim.js`, kèm chính sách bảo mật chặn lượt gọi ra ngoài.
- Test coi mọi lượt mạng ra ngoài, hay tới `/api/`, là lỗi.
- Không nối Chromatic, không gửi số liệu sử dụng, không đọc `.env` hay mã đăng nhập.

## Kiểm tra

| Lệnh | Làm gì |
| --- | --- |
| `npm run build-storybook` | Dựng bản tĩnh vào `storybook-static/` (không commit) |
| `npm run test:storybook` | Dựng rồi mở từng story bằng trình duyệt ẩn: vẽ được, bấm thử đạt, không lỗi console, không ra mạng, không lỗi tiếp cận, không tràn ngang ở 1280 và 390 |
| `node scripts/test-storybook.js --anh` | Thêm so ảnh với `stories/anh-chuan/` trên bản đã dựng |
| `node scripts/test-storybook.js --cap-nhat-anh` | Ghi lại ảnh chuẩn |

Ảnh lệch quá 0,1% điểm ảnh thì test đỏ và ảnh mới nằm ở `.storybook-anh/`; ảnh chuẩn **không bao giờ tự đổi**. Xem ảnh mới, đồng ý thì mới chạy `--cap-nhat-anh`. Ảnh chuẩn chụp trên Windows vì phông chữ mỗi hệ máy một khác; máy Linux chưa có ảnh chuẩn thì bỏ qua phần này. Giờ trong khung được đóng ở 16/12/2026.

## Giới hạn đã biết

- Bộ kiểm tiếp cận không soi vào trong khung adapter. Các màn đó vẫn do test trình duyệt sẵn có của web kiểm.
- Kích thước nút không có trong Controls vì web chỉ có một cỡ; loại tiền cũng vậy vì web chỉ có VND.
- Gõ chữ có dấu vào Controls rồi đổi tham số khác, ô nhập có thể hiện lại chữ cũ dù story vẫn đúng. Đây là lỗi hiển thị của Storybook 11.0.7; đổi kiểu trước, gõ chữ sau thì không gặp.
- `.storybook/storybook.lock` do lệnh Storybook tự ghi; để nguyên, không sửa tay.

Xem thêm: [kiểm kê thành phần](component-inventory.md) · [cách thêm story](contribution-guide.md) · [kế hoạch chuyển dần](migration-plan.md).
