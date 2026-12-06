# HOI-MAN-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Hỏi đáp trên web có thêm **trang Hỏi đáp kiểu khung chat AI nền sáng** (như khung chat của Claude, ChatGPT), và về sau bot **dựng được màn bên phải** (bảng, thẻ số, cột) từ số của công cụ. Spec: [`hoi-web.md`](../../specs/hoi-web.md) mục Trang Hỏi đáp.

1. **Kiểu khung chat sáng** (người dùng chốt 5/12/2026). Trang riêng `/hoi-dap.html`, cho mọi login web được vào ([`QUYEN-01`](quyen-01.md)):
   - Chưa hỏi gì: màn chào giữa trang, câu "Hôm nay bạn muốn xem gì trong sổ?", ô gõ lớn bo tròn ghi "Chỉ xem sổ", bốn câu gợi ý.
   - Đã hỏi: cột chat giữa trang, rộng tối đa 760px. Câu hỏi là bong bóng xám bên phải (từ 6/12/2026 xanh nhạt theo màu của web, mục 3). Câu trả lời là chữ thẳng trên nền trắng, không khung, có dòng "Đã tra sổ · N giây" ở đầu.
   - Chữ trả lời hiện dần trong khoảng một giây. Máy đặt giảm chuyển động thì hiện ngay.
   - Đang tra: dòng "Đang tra sổ… N giây" có vệt sáng chạy qua và nút Thôi chờ.
   - Dưới câu trả lời: các dòng nguồn, nút "Mở trang", nút "Báo sai".
   - Không có nút Chép: người dùng đã không chọn ở [`HOI-WEB-01`](hoi-web-01.md) mục 8. Không có nút thích: chưa có chỗ dùng.
2. **Khung nổi giữ nguyên** ở mọi trang khác ([`HOI-WEB-01`](hoi-web-01.md) mục 8). Đầu khung thêm nút mở trang Hỏi đáp. Hai nơi dùng chung một cuộc hỏi trong tab: lịch sử, câu đang tra, Báo sai.
3. **Có mục Hỏi đáp trên menu** (người dùng chốt 6/12/2026 "Thêm vào menu"; trước đó Claude đặt không thêm vì bảy mục đã chạm đáy khung 1280×560, [`LICH-SU-GHI-SO-01`](lich-su-ghi-so-01.md)). Mục nằm sau Lịch sử, trước Quản trị, mọi login thấy; menu viết sẵn của Sổ khách cũng có. Để tám mục lọt khung 560 kể cả khi máy không có Segoe UI, ô menu thu còn tối thiểu 44px, cách nhau 2px (cách làm Claude đặt). Nút mở trang trên khung nổi vẫn giữ. **Màu theo cả web** (6/12/2026): sáng cùng ngày Claude làm menu xám của bản thử chỉ trên trang này (người dùng giao "hoàn thiện toàn bộ giúp mình"). Chiều 6/12 người dùng xem trên `hao` và chê trang "tự nhiên đổi màu, đơn sắc", nên bỏ menu xám: trang dùng **menu xanh như mọi trang** và màu của `cong-no-theme.css` (xám ngả xanh, màu nhấn xanh). Màu nhấn đặt ở cùng chỗ như khung nổi: nút gửi, Cuộc mới, Mở trang, viền ô gõ khi đang gõ, ô biểu tượng, thẻ màn đang mở, dòng đang chọn, câu mình hỏi (bong bóng xanh nhạt). Bố cục khung chat sáng (mục 1) giữ nguyên. Cách làm Claude đặt. Claude hiểu là người dùng không muốn menu xám, nên việc đổi menu cả web sang xám cũng thôi; người dùng muốn thì chốt lại.
4. **Bot dựng màn** (giai đoạn 2, làm 5/12/2026; hướng do người dùng chọn, cách làm Claude đặt):
   - Câu trả lời có thể kèm một màn ở ngăn bên phải, loại bảng, thẻ số hoặc cột ngang. Câu vừa về có màn thì ngăn tự mở và cột chat thu còn 400px. Người dùng chưa trả lời câu hỏi về bề rộng này, nên Claude giữ như bản thử. Điện thoại thì ngăn không tự mở, bấm thẻ dưới câu trả lời thì ngăn phủ cả trang.
   - Bot có thêm một công cụ, `dung_man`, chỉ trên web. Công cụ này không đọc gì mới: model chỉ chọn loại màn, danh sách và cột trong kết quả công cụ của chính câu hỏi đó. Số trên màn bộ não lấy thẳng từ kết quả công cụ, model không gõ số; như bộ kiểm số của [`ZALO-BOT-01`](zalo-bot-01.md). Chỉ trường tiền, tên, ngày, số đếm lên được màn.
   - Màn là dữ liệu có khuôn, không HTML, web tự vẽ. API kiểm lại khuôn; sai thì bỏ màn, chữ trả lời vẫn về. Chỉ đọc.
   - Khung nổi không vẽ màn, chỉ có nút "Xem bảng" mở trang Hỏi đáp với màn đó.
   - Cùng ngày thêm các kiểu màn của bản thử (người dùng giao "Làm mục 2", cách làm Claude đặt): thẻ số có dòng phụ và tô đỏ, thanh tuổi nợ chia phần, nợ tăng giảm trong tháng (máy kiểm nợ đầu + tăng − giảm = nợ cuối), cột đứng theo tháng, và màn tổng hợp 2–4 khối trong một lần gọi.
   - **Sửa màn bằng câu hỏi tiếp** (6/12/2026; người dùng giao "hoàn thiện toàn bộ giúp mình", cách làm Claude đặt): sau một câu trả lời, câu kiểu "bỏ cột ngày", "chỉ lấy khách quá hạn", "xếp theo tháng" dựng lại màn từ kết quả tra của câu trước, màn mới thay màn cũ. Kênh web giữ trong RAM, theo login, kết quả công cụ của câu trả lời gần nhất và tham số màn; câu sau mở với các kết quả đó ở đúng mã t1…tK. Model chỉ thấy khuôn (tên trường, số dòng) và tham số màn trước, không thấy lại số. Bảng và cột có thêm lọc dòng (có, trống, dương, âm, tên chứa chữ, ngày theo tháng; không so với số gõ tay) và xếp theo một trường. Kết quả cũ dùng lại tối đa 10 phút tính từ lần tra; quá thì bot phải tra lại. "Cuộc mới" xóa cùng ngữ cảnh.
   - **So sánh hai khách cạnh nhau** (6/12/2026; cùng lời giao, cách làm Claude đặt): như màn so sánh của bản thử, nhưng dựng bằng khối có sẵn, không thêm loại khối. Màn tổng hợp có thêm kiểu "cạnh nhau": nửa đầu các khối là khách thứ nhất (cột trái), nửa sau là khách thứ hai (cột phải), hai bên cùng loại khối theo thứ tự. Hai biểu đồ cột cùng hàng dùng chung một thang. Điện thoại xếp dọc. Bot dựng mặc định thẻ số (còn nợ, quá hạn) và tuổi nợ của mỗi khách.
   - Phần này thay một phần [`HOI-WEB-01`](hoi-web-01.md) mục 5: câu trả lời vẫn là chữ thường, còn màn là phần thêm.
5. **Ghim màn** (6/12/2026; người dùng giao "hoàn thiện toàn bộ giúp mình", trong đó có ghim màn của bản thử; cách làm Claude đặt):
   - Nút "Ghim" ở đầu ngăn màn giữ màn đang mở. Màn chào có khối "Màn đã ghim" (thẻ: loại màn, tên, ngày ghim, dấu × bỏ ghim). Bấm thẻ thì mở lại màn đó trong cuộc hỏi.
   - Ghim giữ **cách dựng màn**, không giữ số: các lần tra (công cụ, tham số) và tham số màn. Mở lại thì bộ não tra lại bằng quyền của người mở rồi dựng màn với số mới, không gọi model nên không tốn tiền model. Tra lại không được (sổ đã đổi) thì nói rõ, nhờ hỏi lại; không bao giờ hiện số cũ.
   - Cách lưu (Claude đặt): file `ghim.json` quyền 0600 trong thư mục của bộ não hỏi đáp, ngoài DB và schema `tien`, không bảng mới. Bản thử từng nói "bảng mới ngoài schema `tien`"; một file nhỏ ở bộ não đủ cho 12 màn mỗi người và không phải đổi DB.
   - **Ghim riêng từng login** (người dùng chốt 6/12/2026, trả lời "Riêng từng người" khi được hỏi riêng hay chung cả công ty): mỗi người chỉ thấy màn mình ghim, tối đa 12 màn, giữ tới khi tự bỏ. Trần 12 màn do Claude đặt. Về sau muốn có danh sách chung thì đổi một chỗ (`ghim.owner`) và ghi lại ở đây.
6. **Hiện phần nghĩ của bot** (người dùng chọn "Hiện phần nghĩ" 6/12/2026, sau khi hỏi bot có suy nghĩ được không; cách làm Claude đặt):
   - Bot vốn đã nghĩ trước khi trả lời nhưng chữ nghĩ bị ẩn. Trang Hỏi đáp hiện **bản tóm tắt phần nghĩ** Claude trả về, xen giữa các bước tra trong lúc chờ, rồi gập lại dưới dòng "Đã nghĩ và tra sổ" khi câu trả lời về, như khung chat của Claude Code. Khung nổi không hiện.
   - **Số trong phần nghĩ bị che** (`•••`) ngay ở bộ não, vì chữ nghĩ không qua bộ kiểm số; số đúng ở câu trả lời. Ngày, năm và số nhỏ (sổ, số khách, tháng) giữ nguyên.
   - Cả bot cũ và Hermes web. Không đổi mức nghĩ, model hay hạn mức: token nghĩ vốn đã tính tiền. Spec: [`hoi-web.md`](../../specs/hoi-web.md#phần-nghĩ-hoi-man-01-mục-6).

## Ngày / nguồn

5/12/2026, chat. Người dùng chê giao diện ô chat là nghiệp dư và chọn "Kiểu B" (bot dựng màn trong lúc chat). Người dùng chê các bản thử trên canvas thiết kế: B1, B2, hướng tối và hướng xanh ("vẫn còn cùi quá"). Người dùng muốn giống khung chat IDE với Claude, ChatGPT. Claude dựng hai bản bấm thử kiểu khung chat AI, sáng và tối, bằng dữ liệu giả. Người dùng trả lời "Chốt chat sáng". Mục 2–5 do Claude đặt, trừ ghim riêng từng login ở mục 5 (người dùng chốt 6/12/2026, chat). Chiều 6/12/2026, chat: người dùng gửi ảnh trang Hỏi đáp cạnh trang Tổng quan, chê trang "tự nhiên đổi màu, đơn sắc" (mục 3). Tối 6/12/2026, chat: người dùng hỏi bot có suy nghĩ được không; Claude đo trên `hao` (bot đã nghĩ, chữ nghĩ ẩn) và đưa hai hướng, người dùng chọn "Hiện phần nghĩ" (mục 6).

## Hiệu lực và giới hạn

ĐÃ CHỐT kiểu nhìn (mục 1), mục Hỏi đáp trên menu (mục 3), hướng bot dựng màn (mục 4, người dùng chọn "Kiểu B"), ghim riêng từng login (mục 5) và hiện phần nghĩ (mục 6; che số và cách hiện là Claude đặt). Không đổi luật tiền, quyền ghi, DB hay hạn mức.

Giai đoạn 1 (mục 1–3) chỉ đổi trang web; API, socket và bộ não giữ nguyên. Giai đoạn 2 (mục 4) thêm công cụ `dung_man` cho kênh web (cả Hermes web) và trường `man` ở dòng trả lời của socket và API; lần gọi `dung_man` tính vào trần 8 lần công cụ mỗi câu. Ghim màn (mục 5) thêm bốn đường API `/api/v7/hoi/ghim*` và các dòng `web_pins`, `web_pin`, `web_unpin`, `web_open` trên socket; chỉ đọc sổ, file ghim ở bộ não. Phần nghĩ (mục 6) thêm dòng `web_step` tên `nghi` có `chu` trên socket, tham số `&nghi` và trường `nghi` ở `/api/v7/hoi/tra-loi`; Hermes web được gọi theo luồng (`stream: true`). Bộ trả lời là bộ đang bật cho login đó: bot hoặc Hermes web ([`HERMES-WEB-01`](hermes-web-01.md)). Triển khai tự động khi merge qua `Deploy hao`. Người dùng chưa tự đi hết luồng trên bản thật.
