# WECHAT-BOT-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Làm bot hỏi đáp công nợ qua WeChat bằng kiến trúc của bot Zalo ([`ZALO-BOT-01`](zalo-bot-01.md)), chỉ thay cổng nhắn tin. Spec: [`bot-wechat.md`](../../specs/bot-wechat.md).

1. **Cổng là iLink**, cổng bot của chính WeChat. Không dùng WeChat Web: ngày 15/12/2026 quét QR bằng nick phụ thì điện thoại báo "this service is unavailable" (mới thử một nick, một lần).
2. **Một bot iLink riêng cho webdebit**, ghép với nick WeChat của người dùng. Nick này trước đó ghép bot của Hermes Telegram ([`HERMES-HAO-01`](hermes-hao-01.md)); Hermes thôi dùng WeChat, rồi được tắt hẳn cùng ngày. Không ghép lại Hermes với nick này.
3. **Bản đầu chỉ người dùng hỏi, chỉ chat riêng, chỉ tin chữ.** Chạy ổn thì thử người thứ hai, rồi mới mở cho nhân viên; mỗi bước hỏi lại người dùng.
4. **Dùng nguyên bộ não bot Zalo:** công cụ chỉ đọc, bộ kiểm số, quyền theo login trên web, nhật ký 90 ngày, danh sách trường Q5. Chạy thành tiến trình riêng, có thư mục, danh sách người hỏi và hạn mức riêng.
5. **Hạn mức riêng 1 USD/ngày**, ngoài 10 USD/ngày của bot Zalo và ô chat web (Q4).
6. **Mỗi người hỏi có một bot iLink riêng**, tự quét QR bằng nick của mình; một kênh giữ mọi bot, một bộ não, một hạn mức chung. Mới là phần kênh: thêm từng người vẫn hỏi lại người dùng như mục 3. Chỉ mở cho nhân viên có login web.
7. **Câu trả lời là danh sách khách nợ thì kèm ảnh bảng** (15/12/2026). Bot viết một, hai câu tóm tắt rồi gửi một ảnh có tên, tổng nợ và số đang hỏi (đã trễ, quá hạn…) của từng khách. Câu chỉ có một con số vẫn là chữ. Máy vẽ ảnh từ số trong sổ, model không gõ hay vẽ số nào. Ảnh trình bày đúng như màn Tổng quan của web ở khổ điện thoại (người dùng yêu cầu cùng ngày) và in giờ lấy số. Không vẽ hay không gửi được ảnh thì bot gửi danh sách đó bằng chữ. WeChat trước, Zalo sau. Sửa câu "chỉ tin chữ" của mục 3 ở chiều bot gửi đi; người hỏi gửi ảnh vào thì bot vẫn chưa đọc.
8. **Người mới tự nối trên web** (16/12/2026), thay cách làm tay trên máy chủ. Trang Nối WeChat (`/noi-wechat.html`) hiện mã QR cho chính người đang mở; quét xong bot nhận đúng login web của họ, không phải khởi động lại gì. Quản lý bật từng người ở cùng trang; chưa bật thì không lấy được mã. Từ đây việc "hỏi lại người dùng" trước khi thêm người (mục 3, 6) là thao tác bật của quản lý. Tắt thì bot thôi trả lời ngay và bỏ bot của người đó. Một login giữ một WeChat nối từ web; nick đang thuộc login khác thì từ chối. Người trong file cấu hình trên máy chủ giữ nguyên, trang không tắt được. Hạn mức 1 USD/ngày không đổi. Spec: [`noi-wechat.md`](../../specs/noi-wechat.md).
9. **Mục WeChat trên menu, thay chỗ mục Hỏi đáp** (25/12/2026), mọi login thấy, ở menu chung và menu viết sẵn của Sổ khách; bấm vào là trang nối WeChat. Người hỏi bot ở WeChat và Zalo, web chỉ còn giúp họ nối, nên thay [`HOI-MAN-01`](hoi-man-01.md) mục 3. Trang Hỏi đáp chưa xóa: còn mở được bằng địa chỉ `/hoi-dap.html`, phòng khi iLink hỏng hay chạm hạn mức ngày.
10. **Trang nối dẫn từng bước một, ai được dùng là một cột ở trang Người dùng** (25/12/2026), thay phần "quản lý bật từng người ở cùng trang" của mục 8.
    - Trang `/noi-wechat.html` nay tên **Bot WeChat**: một thẻ giữa trang, mỗi lúc một bước (quét mã, xác nhận, nhắn thử) và một nút chính. Nối rồi thì là trạng thái, ba câu hỏi mẫu và hai nút Đổi WeChat, Gỡ. Chữ bỏ hết câu giải thích, trừ hai điều người dùng phải biết: quét bằng WeChat của chính mình (bot trả lời theo quyền xem sổ của login đang mở trang) và bot khác trên nick đó có thể mất kết nối.
    - Trang Người dùng (Quản trị) có cột **Bot WeChat**: nút gạt và tình trạng nối của từng người, tiền bot hôm nay, nút chép link mời nối. Người không còn vào được web mà bot còn giữ vẫn hiện để tắt. Bot không chạy thì cột ghi `—`, phần còn lại của trang vẫn dùng được.
    - Luật quyền, API, hạn mức không đổi: vẫn chỉ quản lý bật, tắt; tắt người đang nối vẫn hỏi lại.
11. **Tin "Có gì mới"** (27/12/2026). Có bản tin mới thì mỗi người nhận một lần, thành tin riêng ngay sau câu trả lời kế tiếp của bot. Chỉ WeChat, chỉ chat riêng.
    - Không gửi đồng loạt lúc lên bản mới: WeChat chỉ cho bot nhắn người vừa nhắn nó. Ai không hỏi bot thì không thấy bản tin.
    - Văn phong ghi chú phát hành của sản phẩm: tên tính năng một dòng, dưới là một, hai câu ngắn bắt đầu bằng động từ và chỗ bấm. Không xưng hô, không chào. Lỗi nhỏ gộp vào một mục "Sửa lỗi"; lỗi có thể đã cho người dùng thấy số sai thì ghi riêng, kèm điều cần xem lại.
    - Hai phần BOT CÔNG NỢ và WEB, tên phần viết hoa vì WeChat không có chữ đậm; phần nào không có gì mới thì bỏ. Chỉ ghi điều người dùng thấy được, mỗi phần tối đa ba tính năng, khoảng một tuần một lần; không tên khách, số tiền. Người dùng duyệt chữ từng bản trước khi gửi.
    - Cách chạy và cách ra bản mới: [spec](../../specs/bot-wechat.md#tin-có-gì-mới).

## Rủi ro đã nêu

- Câu hỏi và câu trả lời, gồm tên khách và số tiền, đi qua máy chủ của Tencent và nằm trong lịch sử chat WeChat.
- Tencent chưa công bố iLink như sản phẩm cho lập trình viên, có thể đổi mà không báo trước. Hỏng thì chỉ mất đường hỏi qua WeChat.
- Một nick có vẻ chỉ giữ được một bot iLink: 15/12/2026 quét QR của bot này bằng nick đang ghép với Hermes thì 16 giây sau Hermes báo hết phiên (`-14`). Mới thấy một lần. Hỏi người dùng trước khi quét QR.
- Tài liệu cộng đồng nói một bot chỉ dùng được với nick đã quét, và nhiều người thì mỗi người quét một lần ([wechat-clawbot](https://awesome.ecosyste.ms/projects/github.com%2Fnightsailer%2Fwechat-clawbot), [V2EX](https://www.v2ex.com/t/1200122)). Chưa có nguồn chính thức của Tencent, chưa thử với người thứ hai.
- Ảnh bảng có tên khách và số nợ của nhiều khách cùng lúc, dễ bị chuyển tiếp hơn chữ, và nằm trên máy chủ của Tencent như tin chữ. Giờ lấy số in trên ảnh để người xem sau biết số của lúc nào.

## Ngày / nguồn

15/12/2026, chat. Người dùng hỏi "sao k apply architecture cua bot zalo cho bot nay"; Claude đề xuất giữ bộ não bot Zalo, thay cổng bằng iLink, bản đầu cho một người và chỉ tin chữ; người dùng trả lời "Làm đi". Mục 1–3 nằm trong đề xuất đó. Mục 4 phần tách tiến trình và mục 5 là cách làm do Claude đặt, là ĐỀ XUẤT.

Cùng ngày, sau khi lượt quét đầu làm Hermes mất phiên WeChat, người dùng được hỏi giữ nick này cho bot công nợ hay dùng nick khác, và trả lời "Giữ nick này".

Mục 6: cùng ngày, người dùng hỏi có mở cho người khác được không; Claude nêu cách mỗi người một bot, hạn mức chung và rủi ro dữ liệu; người dùng trả lời "Sửa kênh đi".

Mục 7: cùng ngày, người dùng hỏi "có build dc kiểu khi hỏi thì gửi kèm ảnh luôn ko nhỉ"; Claude đề xuất chỉ kèm ảnh khi câu trả lời là danh sách, máy tự vẽ, WeChat trước, và nêu rủi ro chuyển tiếp; người dùng trả lời "Làm đi". Ba cột, tối đa 30 khách mỗi ảnh và số đủ từng đồng là cách làm do Claude đặt, là ĐỀ XUẤT.

Mục 8: 16/12/2026, chat. Người dùng hỏi có làm gì để người mới thêm bot "đơn giản và hiệu quả nhất" không; Claude đề xuất trang tự nối, quản lý chọn ai được dùng, hạn mức giữ nguyên và thử với một người trước khi mở rộng; người dùng trả lời "Làm đi". Một login một WeChat, tối đa 5 lượt quét cùng lúc và từ chối nick của người khác là cách làm do Claude đặt, là ĐỀ XUẤT.

Mục 9: 25/12/2026, chat. Người dùng nói người dùng hỏi trên WeChat và Zalo rồi, không cần Hỏi đáp trên web, muốn đưa phần nối bot WeChat ra ngoài. Claude đếm nhật ký bot trên `hao` (chỉ đọc): từ 19/12 tới trưa 25/12 web 1 câu, WeChat 24, Zalo 1; rồi đưa hai bản phác: A mục WeChat trên menu, B thẻ trong Quản trị. Người dùng chọn A ("WeChat in the menu"). Giữ trang Hỏi đáp bằng địa chỉ tới ngày kiểm lại là cách làm do Claude đặt, là ĐỀ XUẤT.

Mục 10: cùng ngày, người dùng xem trang và nói "ai dc dùng thì đưa vào quản trị, rồi phần onboard người dùng thì làm chuyên nghiệp hơn, UI đẹp hơn, wording lại luôn". Claude đưa hai bản phác: A cả ba bước trong một khung, mã QR bên phải; B mỗi lúc một bước; danh sách ai được dùng là một cột ở trang Người dùng trong cả hai. Người dùng chọn B ("One step at a time"). Đặt danh sách thành cột thay vì một thẻ Quản trị riêng, hai câu cảnh báo giữ lại và tên trang là cách làm do Claude đặt, là ĐỀ XUẤT.

Mục 11: 27/12/2026, chat. Người dùng nêu ý tưởng: mỗi lần cập nhật thì gửi người dùng bot một tin như phần "có gì mới" trên App Store. Claude đưa hai cách gửi (A sau câu trả lời kế tiếp, B 8:00 cho người còn trong hạn nhắn), đề xuất A. Người dùng chê hai bản chữ đầu ("con guong gao, AI qua", rồi "kieu van phong chuyen nghiep giong nguoi ta ghi tren may san pham chuyen nghiep"); xem bản thứ ba, kèm câu sẽ làm theo cách A và duyệt chữ từng bản, thì trả lời "Build it". Xem bản đã code, người dùng thêm "may cai update cua phat trien bot nua", nên có phần BOT CÔNG NỢ. Giữ bản tin 30 ngày, chỉ gửi bản mới nhất và chỉ gửi lại khi chắc chắn chưa gửi là cách làm do Claude đặt, là ĐỀ XUẤT.

## Hiệu lực và giới hạn

Không đổi luật tiền, quyền ghi, DB hay cách bot Zalo và ô chat web trả lời. ĐÃ TRIỂN KHAI trên `hao` 15/12/2026 ([nhật ký](../deploys/2026-12-15-bot-wechat.md)); thư viện vẽ của mục 7 cài cùng ngày ([nhật ký](../deploys/2026-12-15-bot-wechat-anh-bang.md)); trang Nối WeChat của mục 8 chạy từ 16/12/2026 ([nhật ký](../deploys/2026-12-16-noi-wechat.md)), người đầu tiên ngoài chủ sổ tự nối qua trang và hỏi được ngày 25/12/2026 (đếm trong nhật ký bot, chỉ đọc).

- [ ] Kiểm lại 2027-01-08: đếm trong nhật ký bot trên `hao` (chỉ đọc) câu hỏi trên web (`kenh` là `web`) và câu WeChat từ 26/12/2026, mỗi bên mấy người; web không ai hỏi thì đề xuất xóa trang Hỏi đáp. Khi xóa: giữ `hoi-dap-chu.js` (trang Bot WeChat dùng) và socket kênh web của bộ não (trang Bot WeChat, Bot Zalo, bộ chấm dùng); nút Lời dặn cho bot chỉ có ở trang đó.
- [ ] Kiểm lại 2027-01-10: xem `co-gi-moi.json` của bot trên `hao` (chỉ đọc, chỉ đếm) mấy người đã nhận bản tin, và hỏi người dùng có ai dùng thử tính năng nhờ bản tin không; không ai nhắc tới thì đề xuất bỏ.

CÒN MỞ: nối khi chỉ có điện thoại, nâng hạn mức khi đông người, đọc ảnh người hỏi gửi, ảnh bảng trên Zalo, nhóm, báo đang gõ. Máy canh đã canh bot từ 23/12/2026 ([`CANH-BAO-01`](canh-bao-01.md#bổ-sung-23122026-bot-wechat-hỏi-đáp)).
