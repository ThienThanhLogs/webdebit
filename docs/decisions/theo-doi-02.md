# THEO-DOI-02

[← Sổ quyết định](../decisions.md)

## Quyết định

Gộp trang Nhật ký công việc ([`NHAT-KY-01`](nhat-ky-01.md)) vào màn Theo dõi việc ([`THEO-DOI-01`](theo-doi-01.md)) thành
một trang ba tab, để quản lý thấy hôm nay đã làm những việc gì, mỗi việc khó cỡ nào, làm bao lâu. Spec:
[`specs/theo-doi-02.md`](../../specs/theo-doi-02.md).

1. **Một trang, ba tab** (bố cục A): đầu trang có nút chọn ngày (‹ Hôm nay ›) và dải bốn số lớn của ngày đang chọn, hiện ở
   tab Hôm nay (tab Bảng cột cần cả chiều cao khung 1280×560 cho các cột, tab Lịch sử có số tuần riêng). Ba tab: **Hôm nay**
   (các khối ở điểm 6) · **Bảng cột** (bảng kéo thả của `THEO-DOI-01`, giữ nguyên) · **Lịch sử** (nội dung trang Nhật ký,
   bỏ khối "Đang làm tiếp" vì đã có ở tab Hôm nay). Dải Quản trị bỏ thẻ Nhật ký; đường cũ `/nhat-ky-cong-viec.html` mở
   cùng trang ở tab Lịch sử. Chế độ Sáng / Tối / Theo máy của Nhật ký áp cho cả trang; chưa chọn thì Tối (điểm 7).
2. **Mức phức tạp do máy đo**: đếm dòng code thật sự đổi của PR (thêm + bỏ), không tính test, tài liệu, file sinh; dưới 50
   dòng Nhỏ, dưới 300 Vừa, dưới 1.000 Lớn, còn lại Rất lớn; đụng dữ liệu sổ (file `.sql`, thư mục `migrations/`) thì lên
   một bậc. Việc nhiều PR thì cộng dòng code các PR rồi xếp mức. Mức không lệch giữa các lần xem.
3. **Một câu vì sao do Claude viết**: Claude trên máy chủ (key sẵn có như Nhật ký) đọc tên PR, số đo và tên file code, viết
   một câu lời thường vì sao việc đó khó hay dễ, cho PR merge trong 14 ngày gần nhất. Không có key thì trang vẫn có mức.
4. **Thời gian làm**: từ lúc việc vào Đang làm tới lúc lên web; việc máy tự thêm lúc mở PR thì tính từ lúc mở PR.
   **Giờ làm trong ngày** (sửa theo điểm 8): cộng thời gian làm của từng việc lên web trong ngày, chia theo khu; không chia
   trong hay ngoài giờ hành chính.
5. **Kiểu GitHub** cho cả trang: màu, chữ, bo góc và thành phần theo Primer (hệ thiết kế của GitHub): dải tab gạch dưới,
   nhãn và số đếm dạng viên thuốc, nút xanh lá, hộp thoại, bảng cột như GitHub Projects (khung có đầu xám), lịch đóng góp
   màu xanh lá. Biểu tượng là Octicons (chép 25 biểu tượng từ gói `@primer/octicons`, giấy phép MIT, kèm nguyên văn giấy
   phép). Giữ thang cỡ chữ của dự án (13 thay cho 12 của GitHub, người dùng trên 40 tuổi) và màu trạng thái bốn cột người
   dùng đã chọn ở `THEO-DOI-01` (lấy sắc Primer). Màu và khung của tab Hôm nay theo điểm 7.
6. **Tab Hôm nay bản "khủng"** (gộp hai hướng A và B người dùng chọn):
   - Dải bốn số lớn: **Lên web** (số việc, số việc từng mức) · **Dòng code** (+thêm −bỏ, tổng dòng, số file, số việc đổi dữ
     liệu sổ) · **Giờ làm** (điểm 8) · **Chuỗi ngày** (số ngày liền có việc lên web tính tới ngày đang chọn, kỷ lục; hôm nay
     chưa có việc thì chuỗi giữ tới hôm qua). Dưới mỗi số một hình nhỏ để nhìn xu hướng: cột 7 ngày gần nhất (Lên web, Dòng
     code), dải chia giờ làm theo khu (Giờ làm), 14 chấm ngày có việc (Chuỗi ngày).
   - **Đang làm lúc này**: mỗi việc ở cột Đang làm một dòng, đồng hồ chạy từng giây từ lúc bắt đầu; từ 7 ngày thêm chữ "quá
     7 ngày" màu cảnh báo.
   - **Dòng thời gian trong ngày**: Gantt gọn theo điểm 8.
   - **Khối lượng**: mỗi việc một ô, diện tích theo số dòng code, đậm nhạt theo mức (treemap).
   - **Đóng góp**: lưới 22 tuần kiểu trang hồ sơ GitHub, ô đậm theo số thay đổi trong ngày; bấm ô để xem ngày đó.
   - Nút **Màn trực**: tab Hôm nay toàn màn hình, nền tối, ẩn menu và nút sửa, chữ to hơn để treo màn hình lớn; bấm lại
     hoặc Esc là về như cũ, giữ chế độ Sáng/Tối người dùng đã chọn.
7. **Kiểu "Tối, một màu nhấn"** cho tab Hôm nay (gần Linear, Vercel): chưa chọn thì trang mở chế độ Tối (vẫn đổi Sáng hay
   Theo máy, lựa chọn nhớ ở trình duyệt). Một màu nhấn duy nhất là xanh lá GitHub; mức phức tạp, ô khối lượng, thanh dòng
   thời gian và bậc lưới đóng góp là độ đậm của chính màu đó, tên mức luôn in kèm bốn vạch đứng (không dựa riêng vào màu).
   Mảng là chữ xám, không nhãn màu. Không khung hộp: tên khối chữ hoa nhỏ màu xám, đường kẻ mảnh ngăn khối và dòng. Số
   dòng thêm màu nhấn, số dòng bỏ màu xám; màu cảnh báo chỉ ở chữ "đổi dữ liệu sổ", "quá 7 ngày".
8. **Giờ làm, khu, loại việc, Gantt gọn** (thay phần trình bày giờ làm và dòng thời gian của điểm 4, 6):
   - **Giờ làm** = cộng thời gian làm (điểm 4) của từng việc lên web trong ngày; việc làm song song cộng riêng từng việc, việc
     làm qua đêm tính cả. Ô Giờ làm in tổng giờ to, dưới là dải chia theo khu (khu nhiều giờ nhất đậm nhất) và tên khu kèm
     giờ. Mỗi dòng việc in giờ làm làm số to bên phải, dòng code nhỏ dưới. Tab Lịch sử cũng in tổng giờ làm chia theo khu
     (cộng từ lúc mở PR tới lúc lên web của từng thay đổi), bỏ % ngoài giờ hành chính và các màu trong/ngoài giờ.
   - **Khu** thay sáu mảng cũ (trộn khu nghiệp vụ với loại việc): năm khu theo màn trên menu — **Sổ khách** (sổ, phiếu thu,
     chuyến, phụ phí, debit note) · **Tổng quan & báo cáo** (Tổng quan, Công nợ theo tháng, Bảng thu, Báo cáo tháng, Lịch
     sử) · **Đội xe** · **Quản trị** (Người dùng, Khách, Loại phụ phí, Thông tin cty, Thu chi, Việc cần làm, Theo dõi việc,
     Máy chạy) · **Hệ thống** (phần không có màn: đồng bộ Sheet, sao lưu, triển khai, quyền, bot hỏi đáp). Máy xếp theo file
     code PR đã sửa: khu có nhiều dòng code đổi nhất thắng, file dùng chung cho mọi màn không tính; PR chưa đo hay không file
     nào xếp được thì đoán theo tên PR. Việc nhiều PR lấy khu của PR nhiều dòng nhất. Mảng cũ đã lưu đổi sang khu mới: Báo
     cáo & theo dõi → Tổng quan & báo cáo, Giá & debit note → Sổ khách, Tự động hóa và Ổn định & bảo mật → Hệ thống. Dùng
     chung cho tab Hôm nay, tab Lịch sử và thẻ của Bảng cột.
   - **Loại việc**: Claude chọn một trong **Mới** (làm được việc mới) · **Sửa lỗi** · **Cải thiện** (cái đã có làm tốt hơn)
     · **Bảo trì** (người dùng không thấy khác) cùng lượt viết câu vì sao (điểm 3, PR merge trong 14 ngày); in thành nhãn viền
     mảnh chữ xám cạnh tên việc. Chưa có thì không in.
   - **Đã lên web** nhóm theo khu: đầu nhóm là tên khu, số việc, tổng giờ; khu nhiều giờ nhất lên trước.
   - **Dòng thời gian dạng Gantt gọn**: cột tên việc · trục giờ có vạch dọc mảnh mỗi mốc · cột thời gian làm canh phải. Mỗi
     việc một hàng theo lúc bắt đầu; mọi thanh cùng màu, cùng độ dày; việc đang làm là thanh màu nhấn có chấm ở vạch bây giờ,
     cột phải ghi "đang làm"; việc bắt đầu từ ngày trước thì thanh mờ dần ở mép trái; PR không rõ lúc bắt đầu là một chấm.
     Không chữ cạnh thanh, không dải giờ hành chính; dưới trục một dòng chú thích các ký hiệu có trên trục hôm đó.

## Ngày / nguồn

4/12/2026, chat. Người dùng: "cần gộp trang nhật ký và kanban làm 1 dashboard khủng, tracking hôm nay đã làm tasks gì,
mức độ phức tạp etc". Hộp hỏi: mức phức tạp "Cả hai" (máy đo ra mức, Claude viết câu vì sao); số theo dõi thêm "Thời gian
làm mỗi việc", "Giờ làm trong ngày". Xem mockup hai bố cục (dữ liệu giả) rồi chọn "A. Hôm nay + 3 tab". Ngưỡng 50/300/1.000
dòng do Claude chọn theo `CLAUDE-ALL-01` từ số đo 350 PR gần nhất trên `main` (trung vị 73 dòng code; khoảng 45% Nhỏ, 34%
Vừa, 17% Lớn, 4% Rất lớn). Cùng ngày, khi đang làm: "design dùng asset và style của github nha" (điểm 5). Xem bản đầu trên
canvas thiết kế: "nhìn chưa đủ nguy hiểm lắm"; hộp hỏi: hướng "Gộp A + B" (A: số lớn, dòng thời gian, lưới đóng góp; B:
đồng hồ chạy, ô khối lượng, Màn trực), số thêm "+/− dòng code", "Chuỗi ngày làm liền" (điểm 6). Lưới 22 tuần thay 52 tuần
của GitHub để vừa cột phải (Claude chọn). Xem bản "khủng" trên canvas: "nhìn còn bị nhà quê quá"; hộp hỏi chỗ quê: "Quá
nhiều màu", "Màu pastel bệt", "Khung hộp khắp nơi", "Nhãn mức rườm"; hướng "Tối, một màu nhấn" (điểm 7). Hình nhỏ dưới
số và bốn vạch mức do Claude chọn theo hướng đó. Xem bản tối trên canvas, người dùng: "mình ko nên thống kê làm trong hay
ngoài giờ hành chính làm gì, tính số giờ chúng ta đã làm thì ok hơn", tổng giờ làm và nhóm "chưa dc nổi bật lắm", dòng thời
gian "lộn xộn khó hiểu thiếu chuyên nghiệp", tên và cách chia mảng "chưa hợp lý lắm"; hộp hỏi: "Cộng giờ từng việc", "Gantt
gọn", chia việc "Cả hai" (khu theo màn do máy xếp theo file, cộng loại việc do Claude chọn) (điểm 8). Tên năm khu, luật xếp
file và bốn loại việc do Claude chọn theo `CLAUDE-ALL-01`. Xem bản đó trên canvas, người dùng: "Chốt".

## Hiệu lực và giới hạn

ĐÃ CHỐT 4/12/2026. Số dòng code là số GitHub báo theo từng file của PR; PR cũ được đo dần khi máy chủ có token GitHub
(mỗi nhịp 5 phút tối đa 20 PR), chưa đo thì hiện "đang đo"; PR đo trước khi máy tách dòng thêm/bỏ cũng được đo lại dần
như vậy, trong lúc chờ thì ô Dòng code chỉ hiện tổng. Thời gian làm chỉ đúng khi thẻ vào Đang làm lúc bắt đầu làm
(Claude gõ thẻ khi nhận việc); việc máy tự thêm lúc mở PR thường ngắn hơn thật. Thay điểm (1) và (4) cách trình bày của
`NHAT-KY-01` (trang riêng, khối Đang làm tiếp) và điểm (1) của `THEO-DOI-01` về "việc đã xong dẫn sang Nhật ký". Điểm 8
thay sáu mảng của `NHAT-KY-01` và `THEO-DOI-01` bằng năm khu, thay % ngoài giờ hành chính của `NHAT-KY-01` (5) bằng tổng
giờ làm. Khu theo file chỉ có khi PR đã đo (đo dần như trên); loại việc chỉ có cho PR merge trong 14 ngày.
