# LICH-SU-GHI-SO-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Tab **Đã làm** của Việc cần làm ([`HOAT-DONG-01`](hoat-dong-01.md)) thành một trang riêng tên **Lịch sử ghi sổ**, có mục **Lịch sử** trên menu trái cho **mọi người**, cả nhân viên.

1. **Trang** `/lich-su-ghi-so.html`, tiêu đề "Lịch sử ghi sổ". Nhãn trên menu là "Lịch sử" (đồng hồ quay ngược), đứng sau Báo cáo tháng, trước Quản trị. Menu viết sẵn của Sổ khách cũng có mục này.
2. **Nội dung giữ như tab cũ**: chọn ngày (về ngày gần nhất có việc, ô ngày, ngày sau, Hôm nay), bảng Giờ · Người làm · Sổ · Việc · Chi tiết · Ghi chú · Mở sổ chia nhóm theo loại việc, câu chữ dùng chung với khung Lịch sử của sổ, tối đa 2.000 việc một ngày. Chỉ đọc.
3. **Lọc theo người làm**: Tất cả · Máy · **từng người** (kèm số việc), thay cho Tất cả / Máy / Người. Mọi tên máy (theo Sheet, theo bảng giá…) gộp là "Máy". Dòng tóm tắt "Đã ghi hôm nay" bỏ đi, vì các nút lọc đã cho thấy ai ghi bao nhiêu, cho mọi ngày chứ không chỉ hôm nay.
4. **Ngày đang xem nằm trên địa chỉ** (`?ngay=yyyy-mm-dd`): tải lại hay gửi link vẫn mở đúng ngày. Bot hỏi đáp trả link tới trang này, kèm ngày đã hỏi.
5. **Việc cần làm bỏ tab Đã làm.** Đã thôi dùng Sheet sổ nợ thì chỉ còn Dọn chi tiết, nên không vẽ dải tab một nút.
6. **Quyền**: trang vào `USER_PAGES` của [`QUYEN-01`](quyen-01.md). `GET /api/v7/activity` vốn không nằm dưới tiền tố quản lý nên không đổi. Nhân viên vốn đã xem được Lịch sử từng sổ trong Sổ khách; trang này gom Lịch sử mọi sổ theo ngày.
7. **Tìm và gom (18/12/2026, [`AUDIT-UX-1217`](audit-ux-1217.md) mục 10).** Ô tìm ở thanh đầu lọc theo tên sổ, số cont, việc, ghi chú của ngày đang xem. Cùng một việc của máy quá 3 dòng thì gom, "Xem thêm N việc của máy" kèm khoảng giờ; đang tìm hoặc lọc một người thì không gom.

Để bảy mục menu lọt khung thấy thật 1280×560 kể cả với chữ rộng (máy không có Segoe UI), ô menu tối thiểu hạ từ 56px còn 50px, đệm trên dưới 4px còn 2px, cách nhau 4px còn 3px (đo bằng chữ DejaVu Sans như máy CI: nhãn dài xuống hai, ba dòng).

Không đổi DB, SQL, hàm ghi, tiền hay quyền ghi.

## Ngày / nguồn

4/12/2026, người dùng trong chat (kèm ảnh tab Đã làm): "mình muốn đưa màn này lên nav cho user, với cả đổi tên lại cho phù hợp luôn". Tên, nhãn menu ngắn, bỏ tab khỏi Việc cần làm, lọc từng người và ngày trên địa chỉ do Claude quyết theo [`CLAUDE-ALL-01`](claude-all-01.md).

## Hiệu lực và giới hạn

ĐÃ CHỐT (đưa lên menu cho mọi người, đổi tên). Tên "Lịch sử ghi sổ" / nhãn "Lịch sử" và điểm 3–5 là ĐỀ XUẤT của Claude, người dùng đổi được. Trạng thái triển khai ghi theo lượt `Deploy hao`. Bot hỏi đáp: công cụ `viec_da_lam` vẫn chỉ cho quản lý như trước, chỉ đổi tên trang và link. CÒN MỞ: người dùng tự đi hết luồng trên `hao`.

Spec: [`specs/v7-viec-can-lam-doi-chieu.md`](../../specs/v7-viec-can-lam-doi-chieu.md), mục Lịch sử ghi sổ.
