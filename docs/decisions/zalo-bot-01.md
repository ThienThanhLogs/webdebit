# ZALO-BOT-01

[← Sổ quyết định](../decisions.md)

## Quyết định

Làm bot hỏi đáp công nợ qua Zalo theo spec [`zalo-bot.md`](../../specs/zalo-bot.md).

Người dùng chọn ngày 22/11/2026:

1. Hỏi tự do bằng AI; bot hiểu toàn bộ dữ liệu và các trang của web.
2. Giai đoạn đầu chỉ người dùng dùng thử.
3. Kênh là zca-js (API Zalo Web không chính thức) với một nick Zalo phụ, không dùng bot chính thức của Zalo.
4. Build ngay, tham khảo mã và kỹ thuật của zalo-agent-cli. Người dùng chưa có nick phụ, nên phần chạy thử P0 chờ.

Claude chốt theo quyền người dùng trao 21/10, đúng đề xuất trong spec:

- **Q1:** chọn model bằng số đo. Chạy bộ câu hỏi mẫu trên Haiku 5.5, Sonnet 5.5 và Opus 5.5; người dùng chọn model khi có số. Đo 4/12/2026, người dùng giao luật "rẻ nhất không sai số tiền nào": Sonnet 5.5 ([nhật ký](../deploys/2026-12-04-hoi-dap-web.md#bộ-câu-mẫu-chọn-model-q1)).
- **Q2:** vòng gọi công cụ chạy ở tiến trình bộ não trên `hao`, gọi Messages API bằng SDK chính thức trong venv riêng; không dùng Managed Agents.
- **Q6:** nhật ký hỏi đáp giữ 90 ngày trên `hao`, không vào repo.
- **Q7:** truy vấn tự do (tầng C) chỉ làm sau khi tầng A và B đạt số đo, có spec con.
- **Q8:** chỉ chat riêng; không trả lời trong nhóm có khách; nick phụ không vào nhóm khách. Sửa ngày 11/12/2026: trả lời cả nhóm nội bộ có trong danh sách, xem [Q8 sửa đổi](#q8-sửa-đổi--đã-chốt-11122026).

## Rủi ro đã nêu, người dùng chấp nhận

- zca-js không chính thức: nick dùng nó có thể bị khóa. Zalo đổi giao thức thì thư viện gãy tới khi có bản sửa. Hậu quả giới hạn ở nick phụ và việc hỏi đáp.
- Câu hỏi và câu trả lời nằm trong lịch sử chat Zalo của nick chính, như mọi tin chat.

## Ngày / nguồn

22/11/2026, chat. Q4, Q5: 24/11/2026, người dùng nhờ Claude chốt.

1. Người dùng hỏi làm bot Zalo vào nhóm để thu ảnh và tin. Claude nêu bot chính thức chỉ nhận tin @nhắc trong nhóm, nên thu tin giữ đường `zalo-agent`, còn bot chỉ hỏi đáp.
2. Người dùng chọn hỏi tự do bằng AI và chỉ mình dùng thử.
3. Người dùng chọn zca-js với nick phụ, sau khi biết bot chính thức có gói Basic miễn phí.
4. Chưa có nick phụ, người dùng nói "bạn có thể tham khảo code và kỹ thuật trong repo đó để build cho chúng ta".

## Hiệu lực và giới hạn

ĐÃ CHỐT hướng làm ngày 22/11/2026. Mã đã merge (PR-1 đến PR-3c, sửa theo audit 23/11/2026), bộ não **ĐÃ CÀI trên `hao` 4/12/2026** và trả lời ô chat web ([`HOI-WEB-01`](hoi-web-01.md)); kênh Zalo **ĐÃ CÀI trên `hao` 11/12/2026**, nick phụ đăng nhập 11/12/2026, người dùng hỏi thử ([nhật ký](../deploys/2026-12-11-kenh-zalo.md)).

- Không thay [`ZALO-THU-CHI-01`](zalo-thu-chi-01.md) mục 1: thu tin vẫn qua `zalo-agent`. Đưa nick phụ vào nhóm khách hoặc dùng nick phụ để thu tin thì cần quyết định riêng.
- ~~Không bao giờ chạy zca-js bằng nick làm việc với khách.~~ Thay 11/12/2026: kênh chạy bằng nick làm việc ([mục dưới](#kênh-dùng-nick-làm-việc--đã-chốt-11122026)).
- Bot chỉ đọc. Tin chat không ghi tiền; tin chat của khách không vào model ([`ZALO-THU-CHI-01`](zalo-thu-chi-01.md) mục 3).

## Q8 sửa đổi — ĐÃ CHỐT 11/12/2026

Kênh Zalo vừa cài, người dùng đã đưa nick phụ vào một nhóm Zalo nội bộ tên "Test" và nhắn (chat, 11/12/2026): "mình muốn ai trong group đó nhắn thì bot sẽ đều rep cho mình dễ test". Claude nêu phạm vi và rủi ro: chỉ nhóm đó, khóa theo mã nhóm; ai trong nhóm cũng đọc được dữ liệu sổ theo quyền chọn; mỗi câu khoảng 0,03 USD tính chung trần ngày. Người dùng chọn "Quyền admin".

- **Q8 mới:** bot trả lời chat riêng của người trong danh sách như cũ, và trả lời **mọi người nhắn trong nhóm có trong mục `groups`** của danh sách người hỏi (`/etc/webdebit-zalo-bot/zalo-bot.json`), bằng login và quyền của dòng nhóm. Nhóm Test: login quản lý của người dùng, quyền admin (web vẫn quyết quyền mỗi câu, như chat riêng). Câu trả lời gửi vào nhóm, trích tin được hỏi.
- Nhóm không có trong mục `groups` (kể cả nhóm có khách) bị bỏ như trước. Nhật ký ghi mã nhóm đó một lần mỗi lượt chạy bộ não, không ghi người gửi hay chữ tin, để thêm nhóm nội bộ vào danh sách.
- **Giữ nguyên:** không trả lời trong nhóm có khách; không đưa nhóm có khách vào mục `groups`; nick phụ không vào nhóm khách; tin chat của khách không vào model ([`ZALO-THU-CHI-01`](zalo-thu-chi-01.md) mục 3).
- Ai vào được nhóm trong danh sách là đọc được mọi số mà quyền của dòng nhóm đọc được: người dùng giữ ai được vào nhóm. Thêm nhóm khác vào mục `groups` cần người dùng chốt từng nhóm.
- Cả nhóm dùng chung một hàng chờ, một ngữ cảnh 10 lượt trong 2 giờ ("mới" xóa ngữ cảnh cả nhóm) và một nhịp chặn 6 tin mỗi phút; chi phí tính chung trần ngày Q4. Nhật ký hỏi đáp ghi chữ câu hỏi như chat riêng, thêm mã nhóm và Zalo id người nhắn.

Mã: `config.load_groups`, `core.Brain` (tin nhóm), giao thức thêm `thread_type` (kênh 0.2.0, thiếu khóa là chat riêng). Cài: Deploy hao cập nhật bộ não; kênh ở `/opt` chép tay theo [runbook](../v7-deploy-runbook.md), rồi thêm mã nhóm Test vào danh sách ([nhật ký](../deploys/2026-12-11-kenh-zalo.md)).

## Nhóm: bot tự nhận ra tin liên quan, đọc ảnh trên Zalo — ĐÃ CHỐT 11/12/2026

Phiên điều phối đọc nhật ký và hộp thư bot trên `hao` chiều 11/12/2026 (số đếm, không chép chữ tin):

- Một người gửi 6 ảnh liền trong nhóm đã bật: bot gửi câu chào và 5 câu "Mình chưa đọc ảnh…" (mỗi ảnh một câu), ảnh thứ 6 bị nhịp
  chặn 6 tin/phút (`rate_limited`).
- Trong nhóm có bot khác (tin báo đổi container, một bot đáp "chỉ hỗ trợ tra booking"). Bot mình gọi model trả lời 2 tin của chúng
  (khoảng 0,035 USD); nguy cơ hai bot đáp nhau thành vòng lặp. Hai câu đó trả lời xong nhưng lượt gửi đã bị các câu "chưa đọc ảnh"
  dùng hết, nên `replies: 0`: tốn tiền mà không gửi.
- Một tin chuyện phiếm nhắc người khác vẫn được gọi model (khoảng 0,024 USD) rồi bot đáp "Câu này mình chưa hiểu rõ…".

Claude đưa ba hướng; người dùng chọn (chat, 11/12/2026) "làm 1 2 3". Mục này ghi hướng 2 và 3; hướng 1 là việc của phiên khác.
Hướng 3 lúc đầu là "chỉ đáp khi được nhắc tên hay trả lời tin của bot"; cùng ngày người dùng đổi (chat, 11/12/2026, chép đúng lời):
"bot đáp mọi tin nhưng quan trọng phải nhận ra được tin nào liên quan, vì mình thấy bot trả lời những tin ko liên quan". Nhóm trong
danh sách là nhóm để người dùng thử bot và tìm chỗ bot còn hạn chế.

- **Hướng 3, cư xử trong nhóm** — thay "ai nhắn cũng rep" của [Q8 sửa đổi](#q8-sửa-đổi--đã-chốt-11122026); chat riêng giữ như cũ.
  Nick kênh là nick làm việc của người dùng ([mục dưới](#kênh-dùng-nick-làm-việc--đã-chốt-11122026)), nên @tên nick là gọi người
  dùng, và tin trích một tin của nick có thể là tin người dùng tự gõ. Trong nhóm có trong danh sách:
  1. **Gọi thẳng bot** chỉ khi tin trích lại **một tin do bot gửi**: kênh báo mã tin vừa gửi trong dòng `sent`, bộ não nhớ 7 ngày
     (tối đa 2000 mã, qua khởi động lại; tin quản lý gõ trên trang Bot Zalo không tính). Trả lời luôn, không qua bộ lọc. Kênh cũ
     không báo mã: không có gọi thẳng, mọi tin qua bộ lọc.
  2. Tin nhắc một người khác (không phải chủ nick, không phải @All) mà không gọi thẳng bot: im lặng, không gọi model.
  3. Tin chữ khác, kể cả tin @nhắc chủ nick, qua **bộ lọc rẻ** (từ 16/12/2026 Gemini quyết trước khi có khóa, xem
     [mục dưới](#bộ-lọc-nhóm-dùng-gemini--đã-chốt-16122026)): một lượt Haiku (`claude-haiku-5-5`), không công cụ, không suy
     nghĩ, trả nhãn liên quan hay không. Liên quan là câu hỏi hay yêu cầu dành cho bot về dữ liệu, việc của web công nợ, hay hỏi về
     chính bot. Không liên quan là chuyện phiếm, tin báo tự động của bot khác, tin trả lời người khác; phân vân thì coi là không.
     Tin @nhắc chủ nick thì bộ lọc được báo "tin có @nhắc tên chủ nick (một người thật, không phải bot)". Bộ lọc nhận kèm tối đa 3
     tin nhóm ngay trước (từ hộp thư trang Bot Zalo, chỉ ghi là bot, cùng người hay người khác, không gửi tên). Liên quan thì trả
     lời như (1); không liên quan thì im, nhật ký ghi `bo_qua` với lý do ngắn và tiền, không ghi chữ tin.
  4. Bộ lọc lỗi, quá 15 giây hay hết hạn mức ngày: im, nhật ký `loc_loi`. Mỗi nhóm tối đa 3 tin đang lọc cùng lúc, tin
     sau chờ tới lượt (trước 16/12/2026 thì bỏ), và 20 lượt lọc mỗi phút; quá 20 thì bỏ (`loc_loi`, lý do `dang_ban`).
  5. **Ảnh trong nhóm** (Claude chốt chi tiết 11/12/2026 theo câu người dùng "phải nhận ra tin nào liên quan", vì ảnh làm việc
     như ảnh cont, seal không phải hỏi bot mà mỗi loạt đọc tốn chừng 0,03 USD): đọc khi (a) ảnh trích một tin bot gửi, (b) chú thích
     qua bộ lọc là liên quan, hay (c) cùng người vừa có một tin chữ được trả lời (gọi thẳng hay liên quan) trong 2 phút trước, ví
     dụ "đọc giúp ảnh này" rồi gửi ảnh. Khác thì im, không đọc (từ 11/12/2026 ảnh vẫn được tải một lần để lưu cho trang Bot Zalo,
     [mục dưới](#lưu-ảnh-trên-hao-hiện-trên-trang-bot-zalo--đã-chốt-11122026), nhưng không gửi model). Loạt ảnh gom thành một câu. Đọc lỗi trong nhóm mà không
     gọi thẳng bot thì im.
  6. **Chống vòng lặp, chống tốn tiền:** giữ nhịp chặn 6 tin/phút; kiểm còn lượt gửi trước khi gọi model, cả bộ lọc lẫn câu trả
     lời. Người gửi bộ lọc nhận là bot khác (`bot_khac`) bị nhớ theo nhóm 24 giờ (qua khởi động lại) và bỏ mọi tin của họ, kể cả
     tin trích tin bot; nhật ký chỉ có dòng `bo_qua` lúc nhận ra. Cầu dao theo người gửi: tối đa 20 câu trả lời mỗi giờ cho một
     người trong một nhóm; quá thì im tới khi lượt cũ hết giờ, nhật ký một dòng `group_cap`. Lý do: một bot khác trích lại câu của
     bot mình là gọi thẳng, mỗi vòng một lượt model; nhịp 6 tin/phút chỉ làm chậm, chừng nửa giờ là cạn trần ngày chung với web.
  7. Câu cố định trong nhóm (tin đến muộn, hết hạn mức, lỗi, quá giờ, đang bận, chưa đọc được ảnh, chưa đọc ảnh) tối đa một lần
     mỗi 10 phút mỗi nhóm; ngoài ra im.
  8. Câu chào nhóm một lần, ngắn, kèm "Trong nhóm, bạn trả lời tin của mình để hỏi tiếp."; nhóm đã chào trước ngày này được chào
     lại một lần với câu mới. Đã bỏ 16/12/2026 ([Thuần thông tin](#thuần-thông-tin--đã-chốt-16122026)).
- **Chi phí bộ lọc** (ước tính, chưa đo trên `hao`): lời dặn cố định chừng 600 token, ngữ cảnh và tin chừng 200 token, nhãn chừng
  20 token; Haiku 0,10/0,50 USD mỗi triệu token → chừng 0,0001 USD một tin (nghìn tin chừng 0,1 USD), tính chung trần ngày Q4. Lời
  dặn đánh dấu nhớ đệm (Haiku 5.5 nhớ đệm từ 512 token); ngắn hơn mức đó thì vẫn tính giá thường như trên.
- **Sửa lỗi tốn tiền mà không gửi:** bot kiểm còn lượt gửi (6 tin/phút mỗi cuộc) trước khi gọi model, cả lúc nhận tin lẫn lúc câu
  chờ tới lượt; hết lượt thì không gọi model (nhật ký `rate_limited`, `replies: 0`). Lúc đọc loạt ảnh, kiểm lại trước mỗi ảnh và
  dừng đọc khi hết lượt; tiền đọc đã tiêu vẫn ghi vào nhật ký dù câu trả lời không gửi. Câu chào chỉ gửi khi còn ít nhất hai lượt,
  chừa một lượt cho câu trả lời. Câu "chưa đọc ảnh" (kênh cũ, chưa bật model) và "chưa đọc được ảnh" nói tối đa một lần mỗi 10 phút
  mỗi cuộc, cả chat riêng.
- **Hướng 2, đọc ảnh trên Zalo** như ô Hỏi đáp web ([`HOI-MAN-01`](hoi-man-01.md) mục 9): ảnh chuyển khoản, biên lai, phiếu được đọc
  bằng `doc_anh` (một lượt Sonnet mỗi ảnh, chừng 0,01 USD, tính chung trần ngày Q4), kết quả đọc là lần tra sẵn, số tiền vẫn qua bộ
  kiểm số, câu trả lời có dòng "Số đọc từ ảnh bằng máy, có thể sai…". Chú thích ảnh là câu hỏi; ảnh không chữ dùng câu mặc định của
  trang Hỏi đáp ("Xem ảnh này giúp mình."). Chat riêng: ảnh của người trong danh sách được đọc. Nhóm: theo (5) ở trên.
- **Loạt ảnh:** ảnh liền nhau của cùng người trong một cuộc được gom (chờ 4 giây sau ảnh cuối, tối đa khoảng 16 giây), đọc tối đa 3
  ảnh đầu, trả lời một câu; câu trả lời ghi số ảnh chưa đọc. Một loạt tốn tối đa chừng 0,03 USD tiền đọc cộng một câu trả lời, và
  dùng một lượt gửi. Không đọc được ảnh nào (kênh tải lỗi, ảnh quá 1,5 MB, model lỗi): một câu ngắn; hết hạn mức ngày thì câu hết
  hạn mức, không tải ảnh.
- **Ảnh đi đâu:** bộ não quyết ảnh nào được đọc; kênh (trong hộp cát mạng, chỉ https tới CDN Zalo `zdn.vn`, `zadn.vn`, không theo
  chuyển hướng, tối đa 1,5 MB, 15 giây) tải khi bộ não xin (`fetch_image`) và trả base64 trong một dòng giao thức. Bộ não không tải
  URL nào, vì bộ não gọi được API web còn URL do mã bên thứ ba đưa lên. ~~Ảnh chỉ nằm trong RAM tới khi đọc xong, không ghi đĩa hay
  nhật ký; hộp thư chỉ ghi loại tin và chú thích (trang hiện "[ảnh]").~~ Sửa 11/12/2026: ảnh của cuộc trong danh sách được tải lúc
  tin tới và lưu trên đĩa `hao` 90 ngày cho trang Bot Zalo ([mục dưới](#lưu-ảnh-trên-hao-hiện-trên-trang-bot-zalo--đã-chốt-11122026));
  vẫn không ghi vào nhật ký. Ảnh người hỏi tự gửi cho bot đi Anthropic như ảnh gửi kèm
  trên web; Q5 "không gửi ảnh" vẫn giữ cho ảnh trong sổ và tin chat của khách. Tin nhóm đưa bộ lọc cũng đi Anthropic; nhóm trong
  danh sách là nhóm nội bộ không có khách (Q8 sửa đổi), nên không trái [`ZALO-THU-CHI-01`](zalo-thu-chi-01.md) mục 3.
- **Tin được trích** lên bộ não theo khuôn `quote: {owner_id, msg_id}` (người viết tin được trích, mã tin đó); `msg_id` so với mã
  các tin bot đã gửi để biết gọi thẳng bot (1), và dùng lại cho việc "báo sai" một câu trả lời sau này (chưa làm).

Mã: `core.Brain.called`, `owner_named`, `others_named`, `is_bot`, `capped`, `fixed_ok`, `related_recently`, `room`, `greeting`,
`opening`, `core.Memory` (`bot_msgs`, `bots`) (`tools/zalo_bot/core.py`), `loc_nhom.py` (bộ lọc), `anh_zalo.py` (gom loạt, xin
ảnh, đọc), `brain.Service.ask`, `doc_anh.from_zalo`, giao thức 0.5.0 (`protocol.py`: `mentions`, `quote`, `own_id` trong `hello`,
`msg_id` trong `sent`, `fetch_image`, dòng `image`), kênh 0.5.0 (`kenh/core.js`, `zalo.js`, `kenh.js`). Spec:
[Phần 1](../../specs/zalo-bot.md#nhóm-bot-tự-nhận-ra-tin-liên-quan-đọc-ảnh-11122026).

Trạng thái: ĐÃ CHỐT 11/12/2026; mã viết xong, **chưa triển khai** trên `hao`. Bộ não lên theo Deploy hao; kênh 0.5.0 cài tay ngay
sau đó ([runbook](../v7-deploy-runbook.md#bot-zalo-hỏi-đáp-zalo-bot-01--unit-v7-zalo-bot-và-v7-zalo-kenh)): giữa hai bước, kênh cũ
không báo mã tin đã gửi, nhắc tên hay tin được trích, nên mọi tin chữ nhóm qua bộ lọc, ảnh nhóm chỉ theo (c), và ảnh chat riêng vẫn
nhận câu "chưa đọc ảnh". Chưa đo trên tin thật: chú thích ảnh nằm ở `content.title` của tin `chat.photo`, host CDN của ảnh,
`globalMsgId` của tin được trích có trùng `msgId` zca-js trả khi gửi không (không trùng thì không có gọi thẳng, mọi tin qua bộ lọc);
độ đúng của bộ lọc trên tin nhóm thật.

## Trang Bot Zalo và nhắn từ web — ĐÃ CHỐT 11/12/2026

Người dùng hỏi (chat, 11/12/2026) có thể dựng một màn kiểu dashboard của bot techies-bcm, "có phần message để mình nhắn thông qua
bot không". Claude đề xuất trang "Bot Zalo" chỉ cho quản lý: tình trạng kênh và số hôm nay, danh sách cuộc trò chuyện của bot, xem
tin đi qua bot, ô nhắn để nick phụ gửi tin vào cuộc đó; nêu rằng nhắn từ web là nick phụ chủ động gửi, trái câu "không tự nhắn trước"
của spec, và nhắn ra ngoài danh sách thì trái Q8, dễ bị khóa nick. Người dùng trả lời "Làm theo đề xuất".

- Trang `/bot-zalo.html` và API `/api/v7/bot-zalo*` chỉ cho quản lý ([`QUYEN-01`](quyen-01.md)); spec [`bot-zalo-trang.md`](../../specs/bot-zalo-trang.md).
- Nick phụ được gửi tin do quản lý gõ trên trang, **chỉ vào người ở mục `users` và nhóm ở mục `groups`** của danh sách người hỏi.
  Mỗi lần bấm một tin; nhịp chặn 6 tin mỗi phút mỗi cuộc dùng chung với bot. Không nhắn người lạ, khách hay nhóm ngoài danh sách,
  không kết bạn, không gửi hàng loạt.
- Bộ não giữ hộp thư mỗi cuộc trong danh sách (tin tới, câu bot trả lời, tin gửi từ web kèm login người gửi) 90 ngày như nhật ký
  (Q6), trên `hao`, không vào repo. Tin của nhóm ngoài danh sách và người lạ không vào hộp thư.
- Không gửi gì mới tới Anthropic: tin gửi từ web không qua model.

CÒN MỞ: tắt bot tự trả lời từng cuộc, gửi ảnh hay file từ web.

## Lưu ảnh trên hao, hiện trên trang Bot Zalo — ĐÃ CHỐT 11/12/2026

Trang Bot Zalo chỉ hiện "[ảnh]" cho tin ảnh vì ảnh không được lưu (mục trên). Claude đưa hai cách: A, trang tải ảnh từ Zalo lúc mở
cuộc, không lưu (chỉ được 200 tin gần nhất kênh còn giữ, mất khi kênh khởi động lại, CDN Zalo chỉ giữ ảnh chừng 2–3 tuần); B, lưu ảnh
trên `hao` ngay lúc tin tới. Người dùng chọn B ở phiên webdebit-c8 (chat, 11/12/2026, khoảng 15:10) và xác nhận lại ở phiên điều phối
cùng lúc ("xác nhận"), lý do: dùng lâu dài và thời gian thực.

- **Sửa** câu "ảnh không ghi đĩa hay nhật ký" của mục [Nhóm: bot tự nhận ra tin liên quan, đọc ảnh trên Zalo](#nhóm-bot-tự-nhận-ra-tin-liên-quan-đọc-ảnh-trên-zalo--đã-chốt-11122026):
  ảnh của tin đi qua bot nay ghi đĩa `hao`; nhật ký vẫn không có ảnh, mã ảnh hay chữ tin.
- **Phạm vi:** chỉ ảnh của cuộc có hộp thư: chat riêng của người ở mục `users`, nhóm được bật (cấu hình hay trang). Nhóm ngoài danh
  sách và người lạ: không tải, không lưu. Ảnh trong nhóm mà bộ lọc cho là không liên quan vẫn được lưu (vẫn là tin trong hộp thư)
  nhưng không gửi model; việc gửi model giữ đúng luật (a)(b)(c) của mục trên.
- **Giữ 90 ngày** như hộp thư và nhật ký (Q6), quá hạn tự xóa mỗi ngày; trang hiện "[ảnh đã quá hạn]" khi file không còn, "[ảnh không
  tải được]" khi lúc tin tới kênh tải lỗi hay không trả trong 60–120 giây, "[ảnh]" cho tin ảnh trước bản này. Tổng ảnh quá 2 GB thì
  xóa ảnh cũ nhất trước (Claude chốt mức này, để ảnh không làm đầy đĩa của `hao`, nơi có DB sổ; người dùng chưa chọn mức khác).
- **Ai xem:** trang Bot Zalo, chỉ quản lý ([`QUYEN-01`](quyen-01.md)): ảnh nhỏ trong khung tin, bấm xem lớn. API trả ảnh chỉ khi mã ảnh
  nằm trong hộp thư của chính cuộc đó và cuộc còn trong danh sách.
- **Rủi ro** (ghi kèm quyết định): ảnh chuyển khoản, biên lai gửi cho bot có số tài khoản, tên người chuyển, số tiền; nay
  nằm trên đĩa `hao` 90 ngày (thư mục chỉ user bộ não đọc được) thay vì chỉ trong RAM. Ai có quyền root trên `hao` hay bản sao lưu đĩa
  thì xem được. Không đổi Q5: ảnh lưu không gửi Anthropic thêm lần nào.

Cách làm (Claude đặt): kênh không đổi (0.5.0 đã có `fetch_image`); bộ não xin kênh tải mọi ảnh của cuộc trong hộp thư lúc tin tới
và dùng lại ảnh đó cho lượt đọc, không tải hai lần. Mã: `anh_luu.py` (lưu, xóa quá hạn), `brain.Service.note_message`, `anh_zalo.fetch`,
`trang_zalo` (`zalo_anh`), API `GET /api/v7/bot-zalo/anh` (`web/v7_bot_zalo.py`), trang `bot-zalo-anh.js`. Spec:
[`zalo-bot.md`](../../specs/zalo-bot.md) (Lưu ảnh cho trang Bot Zalo), [`bot-zalo-trang.md`](../../specs/bot-zalo-trang.md).

Trạng thái: ĐÃ CHỐT 11/12/2026; mã viết xong, **chưa triển khai** trên `hao` (lên theo Deploy hao, cần kênh 0.5.0 đã cài).

## Kênh dùng nick làm việc — ĐÃ CHỐT 11/12/2026

Sau sự cố 12:27 ([nhật ký](../deploys/2026-12-11-kenh-zalo.md#sự-cố-1227-bot-trả-lời-nhầm-nhóm)), người dùng cho biết (chat ở phiên
điều phối, 11/12/2026): "nick phu la nick lam viec luon do". Nick quét QR sáng 11/12 là nick làm việc, đang ở các nhóm làm việc và
nhóm có khách, không phải nick phụ như Q3 và spec giả định. Claude nêu rủi ro: zca-js có thể làm khóa nick, khi đó mất liên lạc với
khách và dừng luôn job bảo hiểm Zalo trên `hao` chạy cùng nick ([`BAO-HIEM-ZALO-01`](bao-hiem-zalo-01.md)); sự cố 12:27 đã có tin
ra dưới tên nick này. Người dùng chọn "giu nick lam viec".

- Kênh zca-js chạy bằng nick làm việc; thay Q3 (nick phụ) và câu "không bao giờ chạy zca-js bằng nick làm việc với khách". Người
  dùng chấp nhận rủi ro khóa nick. Mọi tin bot gửi (câu trả lời, câu cố định, tin quản lý gõ trên trang) ra dưới tên nick này.
- Nick ở nhiều nhóm có khách nên Q8 giữ chặt: bot chỉ trả lời chat riêng của người trong danh sách và nhóm được bật (cấu hình hay
  trang Bot Zalo, mục dưới). Nhóm có khách không bao giờ bật; tin của nhóm khác bị bỏ, không vào model, hộp thư hay nhật ký chữ.
- Kênh không nghe tin của chính nick (`selfListen` tắt): người dùng không tự hỏi bot bằng nick này được; hỏi bằng nick khác trong
  danh sách, hay nhờ người khác nhắn trong nhóm đã bật.
- Zalo Web của job bảo hiểm chạy cùng nick: 11/12/2026 kênh và Zalo Web cùng chạy, kênh không bị đá, job bảo hiểm vẫn đọc (phiên điều
  phối kiểm). Spec cũ ghi mở Zalo Web thì kênh tự ngắt: theo dõi tiếp; bị đá thì kênh báo `kicked`, trang Bot Zalo báo đỏ.
  **Sửa 16/12/2026:** hai bên không chạy chung được. Zalo Web của job bảo hiểm ngừng nhận tin đúng lúc kênh đăng nhập (11/12/2026 03:04
  UTC), trang vẫn hiện tin cũ nên lúc đó tưởng còn đọc ([nhật ký](../deploys/2026-12-16-bao-hiem-zalo-chay-lai.md)).
  Người dùng chọn cho kênh tải giấy thay Zalo Web ([`BAO-HIEM-ZALO-01`](bao-hiem-zalo-01.md) F4).
- [`ZALO-THU-CHI-01`](zalo-thu-chi-01.md) mục 1 giữ: bot không thu tin, trừ giấy và cặp container–booking của hai nhóm ở F4; tin chat
  của khách không vào model.

## Chọn nhóm trên trang — ĐÃ CHỐT 11/12/2026

Sáng 11/12 mã nhóm Test được thêm theo giờ tin tới trong nhật ký và thêm nhầm một nhóm khác (sự cố 12:27). Người dùng giao (qua phiên
điều phối) liệt kê mọi nhóm nick đang ở kèm tên lên trang Bot Zalo để chọn nhóm. Claude hỏi bật ở đâu, nêu rằng bật một nhóm là ai
trong nhóm cũng hỏi được số nợ với quyền quản lý; người dùng chọn "Bật/tắt ngay trên trang".

- Tab "Nhóm Zalo" của trang Bot Zalo, chỉ quản lý: mọi nhóm nick đang ở, số thành viên, nhóm nào bot đang trả lời, lịch sử bật/tắt.
  Kênh 0.4.0 lấy mã nhóm bằng `getAllGroups`, tên và số thành viên bằng `getGroupInfo`.
- Bật: gõ đúng từng chữ tên nhóm Zalo trả; trang nói rõ ai trong nhóm cũng hỏi được công nợ với quyền quản lý, chỉ bật nhóm nội bộ.
  Bật xong bot trả lời nhóm đó ngay, bằng login và quyền quản lý của người bật. Tắt: bấm một lần.
- Lưu ở file của bộ não `/srv/v7/zalo-bot/nhom-bat.json` (0600), gộp với mục `groups` của file cấu hình; nhóm trong file cấu hình là
  cố định, trang không tắt được. Mỗi lần bật/tắt ghi lịch sử (mã nhóm, login, giờ) và một dòng nhật ký không có tên nhóm.
- Tên nhóm chỉ hiện trên trang cho quản lý, không ghi vào repo, nhật ký hay file của bộ não (tên nhóm có thể có tên khách).
- Trang không tự nhận ra nhóm có khách: người bật chịu trách nhiệm giữ Q8.

CÒN MỞ: rời nhóm khách từ trang; tắt bot từng người trong mục `users` trên trang.

## Q4, Q5 — ĐÃ CHỐT 24/11/2026

Người dùng nhờ Claude chốt (24/11/2026, qua phiên điều phối "Kiểm toàn bộ website"); Claude chốt đúng đề xuất trong spec. Phạm vi: bot hỏi đáp Zalo trong lúc người dùng thử; đổi model, trần hay danh sách trường cần quyết định mới.

- **Q4, trần chi phí:** 3 USD mỗi ngày trong lúc thử, tính theo ngày giờ Việt Nam. Chạm trần thì bot không gọi model, trả câu "Hôm nay đã hết hạn mức hỏi, mai hỏi lại giúp mình.", nhật ký và bộ đếm ghi `over_budget`, máy canh báo email. Mã: `Budget` (`tools/zalo_bot/budget.py`) cộng chi phí theo token thật mỗi lượt gọi; cấu hình chặn trần trên 3 USD (`CAP_MAX`). Một câu đang chạy có thể vượt trần tối đa một lượt gọi, vì trần kiểm trước mỗi lượt.
- **Q4 nâng trần, ĐÃ CHỐT 7/12/2026:** người dùng gặp câu hết hạn mức trên ô Hỏi đáp web lúc 7 giờ 28 sáng (đã tiêu 3,03 USD cho 86 câu trả lời, khoảng 0,035 USD/câu), bảo "tăng hạn mức của bot hỏi đáp" và chọn 10 USD/ngày (chat). Trần vẫn chung cho mọi người và mọi kênh, tính theo ngày giờ Việt Nam; `CAP_MAX` và mặc định thành 10; nâng nữa cần quyết định mới. Hạn mức riêng từng người vẫn CÒN MỞ ([`HOI-WEB-01`](hoi-web-01.md)).
- **Q5, dữ liệu gửi Anthropic** (nới 5/12/2026, xem [Q5 nới](#q5-nới--đã-chốt-5122026)): mỗi câu hỏi chỉ gửi đúng các trường cần để trả lời: tên khách, mã sổ, số tiền, ngày, trạng thái (kèm số đếm, mã lý do máy, tên địa điểm bảng giá, tên trò chuyện Zalo và đoạn trích tài liệu dự án như danh sách trong [spec Q5](../../specs/zalo-bot.md#câu-hỏi-cần-chốt)). Không gửi số điện thoại, số tài khoản ngân hàng, ảnh, tin chat của khách, ghi chú hay lý do gõ tay. Mã: danh sách giữ lại `KEEP` (`tools/zalo_bot/tools.py`, từ #608); khóa `reason`/`error` chỉ mang mã máy, chữ khác thành rỗng; test chặn các trường cấm ở mọi công cụ.

## Công cụ thêm — ĐÃ CHỐT 4/12/2026

Claude đưa danh sách việc thêm cho bot; người dùng trả lời "làm 1 3 4 5" (chat, 4/12/2026). Việc 1 là nút Báo sai của ô chat web ([`HOI-WEB-01`](hoi-web-01.md) mục 7). Việc 2 (công cụ trang Đòi nợ) người dùng không chọn. Mỗi việc một PR; cách làm cụ thể là ĐỀ XUẤT của Claude trong [spec](../../specs/zalo-bot.md#bảng-công-cụ-tầng-a).

- **Việc 3, tra số cont trên mọi sổ** (`tim_container`, mọi quyền): "cont X của khách nào, đã tính tiền chưa, chuyến ngày nào". Đọc cùng hàm tìm của ô Tìm khách ([`TIM-CONT-01`](tim-cont-01.md)), không thêm SQL. Theo Q5, số cont đầy đủ trong sổ vẫn không gửi Anthropic: kết quả chỉ có chuỗi người hỏi gõ và cờ khớp đủ số hay chỉ chứa chuỗi đó (từ 5/12/2026 có gửi số đầy đủ, theo Q5 nới).
- **Việc 4, nợ theo mặt hàng như Tổng quan** (thêm vào `tong_quan`, mọi quyền xem Tổng quan): số của khối Công nợ theo mặt hàng ([`DASH-07`](dash-07.md)) do trang tính trong trình duyệt, nên bot có bản Python chép đúng phép tính đó và có test so với chính model JS trên cùng dữ liệu giả (luật "Số web tính trong trình duyệt" của [spec](../../specs/zalo-bot.md#phần-3-công-cụ)); trang không vẽ khối (tổng lệch nhóm hạn hoặc mức rủi ro) thì bot cũng không có số theo mặt hàng.
- **Việc 5, hôm nay cần sửa gì** (`viec_can_lam`, chỉ admin vì trang Việc cần làm chỉ của quản lý theo [`QUYEN-01`](quyen-01.md)): số sổ còn việc đếm như số trên menu Quản trị (bản Python của phép đếm trong trang, có test so với JS trên cùng dữ liệu giả), từng loại việc, mười sổ nhiều việc nhất, số khách tab Số nợ lệch, khách có tab Sheet cần sửa kèm loại lỗi và ô cần sửa (không gửi câu giải thích vì có số tiền), việc máy đã làm hôm nay. Không gọi `/api/v7/sheet/vung-o` vì đường đó đọc thẳng Google Sheets. Phần lệch Sheet và tab Sheet cần sửa bỏ ngày 5/12/2026 (Q5 nới, theo [`WEB-CHINH-01`](web-chinh-01.md)).

## Q5 nới — ĐÃ CHỐT 5/12/2026

Claude soát danh sách việc bot tự kể khi được hỏi "làm được gì", đối chiếu với mã: hai dòng chỉ đúng một nửa ("ai sửa gì": bot không thấy tên người làm; Đội xe: bot không thấy tên tài xế, biển số), một dòng lỗi thời (đối chiếu Sheet, đã tắt 1/12/2026 theo [`WEB-CHINH-01`](web-chinh-01.md)). Claude đưa hai cách: giữ Q5 và sửa chữ cho đúng, hoặc nới Q5. Người dùng chọn (chat, 5/12/2026): "Cách 2, mình muốn bot toàn diện như hermes".

Phạm vi "toàn diện" do Claude đặt (ĐỀ XUẤT trong quyết định đã chốt): bot thấy chữ nghiệp vụ mà web cho chính người hỏi xem, trừ chữ gõ tay tự do và định danh đăng nhập. Hermes vẫn giữ bức tường của [`MAY-CHAY-01`](may-chay-01.md) (không thấy tên hay tiền); "như Hermes" hiểu là trả lời được mọi việc như một trợ lý đủ dữ liệu. Vai trò người hỏi vẫn theo [`QUYEN-01`](quyen-01.md).

- **Gửi thêm (dòng 8 của danh sách Q5):** tên ngắn người làm (`actor_name`, "Máy" là máy tự ghi) ở Lịch sử sổ, Lịch sử ghi sổ, Đội xe; giá trị trước → sau của thao tác sửa sổ; số container, booking, nơi đi/nơi đến, shipper, hãng tàu của chuyến (Sổ khách, Công nợ theo tháng, tra số cont, chuyến thiếu ở Báo cáo tháng); tên tài xế, biển số, nơi lấy/hạ của chặng Đội xe; tên sổ, xe hay tài xế mà khoản báo qua Zalo gắn vào; phương thức thu của phiếu.
- **Vẫn không gửi:** email hay login, ghi chú, lý do và số tham chiếu gõ tay (sửa ô loại này thì chỉ gửi tên ô, không gửi chữ trước → sau), chữ tin chat, ảnh, số tài khoản, số điện thoại.
- **Bỏ phần Sheet đã tắt:** công cụ `doi_soat`, dòng "khớp / lệch Sheet" dưới câu trả lời, câu "Sheet vẫn là sổ chính thức" trong hướng dẫn model. Dòng chào khung chat ([`HOI-WEB-01`](hoi-web-01.md)) đổi thành "Hỏi về công nợ, tiền thu, chuyến, số cont, ai sửa sổ."
- **Sửa kèm:** khoản Thu chi chưa bao giờ có tên sổ, vì mã chờ loại `customer` trong khi web dùng `so`, `xe`, `tai_xe`.
- Bộ kiểm số coi tên người, số cont, biển số, booking, nơi đi/đến là trường tên: trích được qua chỗ trống, và chữ số trong đó không bị coi là số liệu khi model chép đúng như kết quả công cụ.

Triển khai tự động khi merge qua `Deploy hao`; bộ não tự chạy lại khi bản phát hành đổi. Không đổi DB, quyền hay hạn mức Q4.

CÒN MỞ: ghi chú chuyến, phiếu (chữ gõ tay) vẫn chưa gửi; muốn bot đọc ghi chú thì cần quyết định riêng.

## Bảng việc và người dùng web — 6/12/2026

Người dùng giao mục tiêu (chat, 6/12/2026): bot hỏi đáp "toàn diện như mình dùng claude code vậy, hỏi gì về webdebit cũng biết". Claude đặt cách làm (ĐỀ XUẤT trong mục tiêu đã giao): thêm hai công cụ chỉ đọc, chỉ quản lý, cho hai trang quản lý đã có mà bot chưa đọc được.

- **`viec_web`**, trang Theo dõi việc ([`THEO-DOI-01`](theo-doi-01.md)): việc chờ sếp quyết và cần chọn gì, việc đang làm, sắp làm, tạm dừng, mười việc lên web gần nhất (hoặc một cột), số PR và trạng thái PR. Gửi tên việc, câu mô tả, ghi chú cần chọn, cột, khu, giờ bắt đầu, giờ lên web. Chữ thẻ do Claude hay người dùng viết cho sếp theo luật thẻ (không tên khách, số tiền, số cont), không phải ghi chú gõ tay của sổ mà Q5 giữ lại. Không gửi chi tiết kỹ thuật, lịch sử thẻ, ảnh, bản bấm thử.
- **`nguoi_dung_web`**, trang Người dùng ([`QUYEN-02`](quyen-02.md), [`LAN-VAO-01`](lan-vao-01.md)): ai đang mở web, lần vào gần nhất, quản lý hay nhân viên, bao nhiêu người vào hôm nay. Tên là tên đặt trên trang Người dùng; chưa đặt thì phần trước @ của login, như tên ngắn người làm ở Q5 nới. Không gửi login đầy đủ hay email.
- Bộ kiểm số coi cột, khu, vai trò là trường tên (chữ cố định do bot đặt), để bot dựng được màn bảng việc hay bảng người dùng.
- **`tra_tai_lieu` biết cách dùng màn** (mọi quyền): đọc thêm hai mục "Có gì", "Vào bằng đường nào" của bản đồ tính năng từng màn (skill `kiem-chung-web`, thư mục `man/`) và trang ghi tạm khi web dừng, nên trả lời được câu "bấm ở đâu", "web dừng thì ghi ở đâu". Màn chưa có bản đồ thì vẫn chỉ có spec và quyết định.

Triển khai tự động khi merge qua `Deploy hao`. Không đổi DB, quyền, hạn mức hay luật tiền.

Thêm 7/12/2026, cùng mục tiêu đó: **`loai_phu_phi`**, trang Loại phụ phí (COT-PHU-PHI-02), chỉ quản lý như trang: tên loại, phí dịch vụ hay chi hộ, cộng hay trừ vào tiền chuyến, còn dùng không, số chuyến và số sổ đang có. Không gửi nhật ký sửa loại. Đối chiếu menu: mọi trang trong menu đã có công cụ đọc, trừ Đòi nợ (đã ẩn, NHAC-NO-01) và Thông tin công ty (có số tài khoản ngân hàng, đã loại từ đầu).

Sửa 12/12/2026 (người dùng hỏi "nợ trễ trên 3 tháng bao nhiêu", bộ cũ trả sai khi chấm; Claude chốt sửa): `danh_sach_khach` có `tre_thang` trả thêm `tre_vnd` từng khách (phần nợ của các tháng tới tháng chốt dùng để lọc) và `tong_tre_khop_vnd` cộng mọi khách khớp, cùng cách cộng tầng tuổi nợ của Tổng quan (`tre_thang=3`, `so_sanh=gte` bằng tổng `long_overdue_vnd`). Trước đó chỉ có `tong_no_khop_vnd` (cả nợ của các khách khớp) nên model lấy nhầm. Không đổi luật tiền.

## Báo sai trên Zalo — ĐÃ CHỐT 11/12/2026

Người dùng (chat, 11/12/2026): "mình cũng muốn dựa vào log trong nhóm chat đó để cải thiện bot á, nhóm đó dùng để ng dùng test và xem bot hạn chế ở đâu để cải thiện". Claude đề xuất ba bước, người dùng đồng ý và chọn đọc nhật ký khi người dùng nhắn "xem nhóm test" (không chạy theo giờ). Bước 1 và 2 là mục này; bước 3 (đọc bản gom, viết danh sách chỗ yếu) do phiên điều phối làm tay.

Chi tiết do Claude đặt (ĐỀ XUẤT trong mục tiêu đã chốt):

- **Báo sai:** người thử trả lời (trích) một tin do bot gửi, chữ bắt đầu bằng "sai", "chưa đúng" hay "không đúng" (bỏ dấu, chữ thường, bỏ @tên đầu câu), ví dụ "sai, khách này trả rồi". Trong nhóm bắt buộc trích (tránh nhầm "sai" trong chuyện phiếm). Chat riêng thêm một trường hợp: không trích gì mà bot vừa trả lời trong 30 phút qua thì gắn vào câu đó. Tin trích bot mà chữ khác như cũ gọi bot.
- **Không tốn model:** không qua bộ lọc nhóm, không gọi model, không tính cầu dao 20 câu/giờ. Bot đáp "Đã ghi, cảm ơn." theo nhịp 6 tin/phút và, trong nhóm, giới hạn câu cố định 10 phút mỗi nhóm; hết lượt thì không đáp nhưng vẫn ghi nhật ký. Tin báo sai vẫn vào hộp thư như tin thường.
- **Gắn đúng câu bị chê:** bộ não nhớ ref lệnh gửi → mã tin câu hỏi (`core.Brain._asked`); kênh 0.5.0 báo mã tin bot đã gửi trong dòng `sent` thì ghi `Memory.bot_asks` (mã tin bot → mã tin câu hỏi, lưu trong `brain-state.json`, giữ như `bot_msgs` 7 ngày). Câu trả lời nhiều tin: mỗi tin trỏ về cùng một câu hỏi. Tin bot gửi trước bản này (chưa có `bot_asks`) vẫn ghi báo sai nhưng `msg_id` rỗng.
- **Nhật ký:** một dòng `outcome: "flagged"` cùng khuôn nhóm với dòng Zalo khác (`login`, `group_id` nếu nhóm, `from_id`, `kind`), `msg_id` = mã tin câu hỏi bị chê (trùng dòng `answered` của câu đó), `flag_msg_id` = mã tin báo sai, `bot_msg_id` = tin bot được trích, `ghi_chu` = chữ người thử (cắt 500 ký tự), `replies` 0 hay 1. Bộ đếm `zalo_flagged`. Cùng `outcome` với nút "Báo sai" của kênh web (`web.py` `flag`, khóa `ref` và `kenh: "web"`) để công cụ gom đọc chung.
- **Gom nhật ký:** `tools/zalo_bot/xem_nhom.py` (chỉ đọc, in ra stdout, không ghi file): từng lượt gồm câu hỏi, câu trả lời, kết quả, công cụ, giờ, tiền, bộ lọc, báo sai và tin người nhắn trong 5 phút sau. Cách chạy ở [runbook](../v7-deploy-runbook.md#bot-zalo-hỏi-đáp-zalo-bot-01--unit-v7-zalo-bot-và-v7-zalo-kenh). Dữ liệu có tên khách, số tiền thật nên chỉ ra màn hình, không vào repo.
- **Từ khóa chặt (Claude chốt sau review):** so chữ thường CÒN DẤU: từ trọn "sai" (không phải "sài", "sái"), hay "chưa/không/ko/k đúng" đứng một mình hoặc theo sau là dấu câu ("không đúng, khách trả rồi"); "không đúng hạn…", "không dùng…", "Sài Gòn…" là câu hỏi thường. Kiểu không dấu ("chua dung", "ko dung") chỉ nhận khi cả tin không có dấu.
- **Nhịp và trần (Claude chốt):** câu "Đã ghi, cảm ơn." trong nhóm tối đa một lần mỗi 2 phút mỗi người gửi (vẫn trong 6 tin/phút), không chung nhịp 10 phút của câu cố định nên báo sai và câu báo lỗi không làm im nhau; chat riêng không giới hạn riêng. Tin báo sai cũ quá 10 phút (kênh nối lại) vẫn ghi nhật ký, không đáp. Nhóm: tối đa 30 dòng `flagged` mỗi giờ mỗi người gửi, quá thì bỏ và ghi một dòng `flag_cap` mỗi giờ.
- **Ngữ cảnh sau báo sai (Claude chốt):** lượt bị báo sai vẫn ở ngữ cảnh, kèm dòng "(Người hỏi báo câu trả lời này sai: <ghi chú ≤200 ký tự>)" để câu hỏi tiếp không lặp lại chỗ sai (`Service.mark_flagged`).

Không đổi DB, quyền, hạn mức hay luật tiền. Triển khai khi merge qua `Deploy hao` (bộ não tự chạy lại khi bản phát hành đổi). CÒN MỞ: hộp thư chưa lưu mã tin, nên `xem_nhom` nối theo chữ câu hỏi rồi theo giờ (ghi rõ `noi` mỗi lượt).

## Zalo dùng Hermes — ĐÃ CHỐT 11/12/2026

Người dùng chốt trong chat 11/12/2026 ("làm 1") sau khi Claude nêu đề xuất: cho kênh Zalo dùng Hermes web như trang web.

- **Phạm vi**: câu hỏi qua Zalo (chat riêng và nhóm nội bộ có trong danh sách) của login có trong `hermes_web` (hay mục `"*"`) do Hermes web trả lời, cùng luật chọn như web (`Service.web_answerer`). Trong nhóm, Hermes được chọn theo login của dòng nhóm (người bật nhóm trong danh sách), không theo người nhắn. Login khác vẫn bộ cũ. Hermes không tới được thì câu đó về bộ cũ, như web.
- **Zalo chỉ hiện chữ**: phiên Hermes của câu Zalo mở với cờ chỉ-chữ. Các công cụ chỉ có trên trang Hỏi đáp (`dung_man`, `phieu_thu_nhap`, `mo_dung_cho`) trả `khong_co_cong_cu_nay` như kết quả thường (không tính vào 8 lần tra, không kích cầu dao MCP), và dòng đầu lượt người dùng nói rõ kênh Zalo. Không đổi SOUL hay kỹ năng (sát trần 20 000 ký tự). Câu trả lời vẫn qua bộ kiểm số và dòng chân của bot.
- **Giữ nguyên**: ngữ cảnh hỏi nối tiếp (10 lượt, 2 giờ theo cuộc, "mới" xóa), hạn mức chung 10 USD/ngày, quyền theo vai trò web của người hỏi.
- **Nhật ký** kênh Zalo ghi thêm `bo` ("hermes" hay "bot"); bộ đếm thêm `hermes` và `hermes_down`.
- **Chi phí đã nêu khi chốt**: mỗi câu đắt hơn khoảng 2–3 lần (khoảng 0,025–0,067 USD so với 0,02–0,03 USD) và chậm hơn vài giây.
- **Trạng thái**: ĐÃ CODE, CHƯA TRIỂN KHAI, chưa đo trên hao.

## Ngữ cảnh hỏi tiếp trên Zalo — ĐÃ CHỐT 11/12/2026

Claude nêu hai lựa chọn (mỗi người một ngữ cảnh, hay chung cả nhóm); người dùng (chat, 11/12/2026 15:26): "chung thì ok hơn ko". GIỮ ngữ cảnh chung cả nhóm (Q8); Claude đề xuất ba điểm thêm, người dùng đồng ý:

- **Giữ mã sổ:** lượt lưu kèm dòng "Sổ đã nói: <tên> (sổ N) · <kỳ>" lấy từ dòng "Sổ:" của chân câu trả lời (`model.books_said`), không kèm số tiền. Câu hỏi tiếp dùng thẳng mã sổ (`BOOK_NOTE` ở lượt người dùng), không `tim_khach` lại theo tên nên không ra `can_chon` khi tên khớp nhiều sổ. Áp cho chat riêng và nhóm, bộ cũ và Hermes (cùng `model.with_history`).
- **Nhóm ghi người hỏi:** mỗi lượt ghi `[tên hiển thị]` (không có thì "Người N" theo thứ tự thấy trong nhóm; không đưa mã Zalo vào model); `GROUP_NOTE` ở lượt người dùng (không đổi SYSTEM, giữ nhớ đệm): "khách đó", "như trên" ưu tiên lượt gần nhất của chính người hỏi câu mới.
- **Trích câu trả lời cũ:** tin trích một tin bot gửi thì lượt hỏi–đáp của đúng tin đó đứng cuối ngữ cảnh, kể cả khi đã có người hỏi chen (nối `Memory.bot_asks` → mã tin câu hỏi lưu cùng lượt).

Không đổi DB, quyền, hạn mức hay luật tiền. Mã: `brain.Service.recent`/`label`, `model.with_history`; test `test_zalo_bot_ngu_canh_nhom.py`.

## Giọng văn và bộ lọc trên Zalo — ĐÃ CHỐT 11/12/2026

Người dùng hỏi (chat, 11/12/2026) vì sao người hỏi trong nhóm Test không được bot trả lời, rồi thêm (chép đúng lời): "voi ca giong
van cua bot hoi dai dong, voi nguoi dung keu la bot tra loi sai". Claude đọc nhật ký và hộp thư nhóm trên `hao` (số đếm, không chép
chữ tin vào repo):

- Một câu hỏi tiếp của người vừa được trả lời (hỏi nghĩa "mã" sổ bot vừa nêu, viết đùa) bị bộ lọc cho là không liên quan
  (`bo_qua`, `khac`): chữ đó nằm ở khoảng ký tự 700 của câu bot trả lời trước, mà ngữ cảnh bộ lọc cắt mỗi tin 300 chữ.
- Câu trả lời về một sổ đoán thêm ngoài số ("lâu lắm rồi chưa thấy đồng nào về", "chạy hàng đều"), dù trước tháng nợ cũ nhất khách
  không nợ gì, rồi tự khuyên cách đòi nợ nhiều dòng; người hỏi chê "sai". Số nợ, quá hạn đúng với sổ trên web.
- Zalo hiện nguyên dấu `**` của chữ in đậm kiểu web, có câu ghi "đ đ" sau số tiền, chân câu trả lời có tới năm dòng "Sổ: … (mã N)"
  cho một sổ, và người hỏi không biết "mã N" là gì.

Claude chốt chi tiết (quyền người dùng trao, [`CLAUDE-ALL-01`](claude-all-01.md)); chỉ áp cho Zalo, web giữ như cũ:

1. **Bộ lọc nhóm** (`loc_nhom.py`): câu bot trong ngữ cảnh cắt 1500 chữ (tin người vẫn 300). Người gửi có tin chữ được trả lời
   trong 10 phút qua (`core.FOLLOW_SECONDS`, cùng mốc với ảnh theo sau) thì bộ lọc được báo "người gửi tin này vừa được bot trả
   lời"; lời dặn bộ lọc thêm: hỏi lại, hỏi tiếp, chê sai, hỏi nghĩa một chữ hay một số trong câu bot vừa trả lời là liên quan, kể
   cả viết đùa hay tiếng lóng; chỉ cảm ơn, chào hay nói với người khác vẫn là không. Lời dặn dài thêm chừng 80 token, nhớ đệm.
2. **Giọng văn** (`hermes.TEXT_ONLY_LINE`, ở lượt người hỏi, không vào SOUL hay SYSTEM): viết ngắn, số trước, thường 2–4 câu, không
   quá 6 dòng, không in đậm, tiêu đề hay bảng; chỉ nói điều kết quả tra cho thấy, không đoán thêm về khách; không tự khuyên cách đòi
   nợ khi người hỏi không xin; không nêu mã sổ trong câu, trừ khi phải chọn giữa các sổ gần giống tên.
3. **Chữ gửi Zalo** (`zalo_chu.gon`, trong `core.Brain.reply`): bỏ `**`, `__`, `#` đầu dòng; "đ đ" sau số thành "đ"; các dòng
   "Sổ: tên (mã N) · kỳ" của cùng sổ gộp một dòng "Sổ: tên · kỳ 1, kỳ 2", không ghi mã (sổ không rõ tên ghi "sổ số N trên web");
   link "Mở:" giữ nguyên (sửa cùng ngày, xem mục "Kết quả chấm và chân gọn hơn"). Câu lưu cho ngữ cảnh hỏi tiếp vẫn là bản gốc có mã
   sổ (`model.books_said`).

Không đổi DB, quyền, hạn mức, luật tiền, bộ kiểm số hay SOUL/kỹ năng Hermes. Mã: `loc_nhom.prompt`, `core.Brain.related_recently`,
`zalo_chu.py`, `hermes.TEXT_ONLY_LINE`; test `test_zalo_bot_goi_ten_anh.py`, `test_zalo_bot_zalo_chu.py`. Trạng thái: ĐÃ CHỐT; lên
`hao` theo Deploy hao (chỉ bộ não, kênh không đổi). Chưa đo lại trên tin thật. Điểm 2, 3 thay một phần bởi mục "Siêu gọn" dưới đây.

### Siêu gọn — ĐÃ CHỐT 12/12/2026

Claude cho người dùng xem câu trả lời thật của lượt chấm (chữ đã gọn như gửi Zalo). Người dùng (chat, 12/12/2026, chép đúng lời):
"hmmm mình thấy cách ghi hiện tại vẫn khó hiểu ấy với nhjiều thông tin thừa". Hỏi hai điểm, người dùng chọn "Chỉ đúng điều hỏi" (một
câu, chỉ điều được hỏi, muốn thêm thì hỏi tiếp) và "Làm tròn tỷ/triệu" (số chính xác thì hỏi "số chính xác"), rồi gửi thêm một câu
trả lời của trang Hỏi đáp web kèm lời: "với cả bot dùng mấy từ ko cần thiết nhìu quá, mình thích siêu gọn. ví dụ thay vì ghi khách
đứng thứ 2 thì ghi: top 2: xyz". Claude chốt chi tiết:

1. **Cách viết, mọi kênh** (`model.SYSTEM`, dùng chung cho bộ cũ và Hermes, web và Zalo): siêu gọn như ghi chú; chỉ trả đúng điều
   được hỏi, không thêm quá hạn, lần trả cuối, nợ từ tháng nào hay khách đứng sau khi không ai hỏi; "Tổng nợ: <số>, <n> khách"
   thay cho câu đầy đủ; xếp hạng mỗi khách một dòng "Top 1: <tên> – <số>"; không ghi một ý hai lần, không dùng chữ nội bộ ("nợ mở",
   "vào nợ", "kỳ nợ"); không chào, không nhắc lại câu hỏi, không kể đã tra gì. Câu đổi trên cả trang Hỏi đáp web vì câu người dùng
   chê là câu của web.
2. **Dòng kênh Zalo** (`hermes.TEXT_ONLY_LINE`) chỉ còn điều riêng Zalo: không màn, phiếu nháp, nút; tối đa 3 câu, 6 dòng; không in
   đậm, tiêu đề, bảng; không đoán thêm về khách, không tự khuyên; không nêu mã sổ trừ khi phải chọn giữa các sổ gần giống tên.
3. **Chữ gửi Zalo** (`zalo_chu.gon`): bỏ cả chân câu trả lời (dòng "Sổ:", "Kỳ:", "Nguồn:", "Mở:" đúng khuôn `model.footer`; câu
   model viết lệch khuôn và lưu ý giữ). Số tiền có đơn vị từ 1 triệu viết theo tỷ hoặc triệu, một chữ số lẻ, làm tròn nửa lên, bỏ
   ",0"; dưới 1 triệu giữ nguyên; số không có đơn vị tiền (mã, ngày, số đếm) không đụng. Câu hỏi có "chính xác", "cụ thể", "từng
   đồng", "đầy đủ", "chi tiết" hay "số lẻ" thì giữ đủ từng đồng. Chỉ là cách hiện trên Zalo: số vẫn điền và qua bộ kiểm số đủ từng
   đồng trước khi làm tròn; sổ, web, câu lưu cho ngữ cảnh hỏi tiếp không đổi (luật VND nguyên chính xác giữ nguyên).
4. **Chấm** (`eval._grade`): câu chấm qua bộ não là chữ gửi Zalo, đáp án số tiền nhận cả dạng gọn (`zalo_chu.tron`).

Không đổi DB, quyền, hạn mức, bộ kiểm số hay SOUL. Mã: `model.SYSTEM`, `hermes.TEXT_ONLY_LINE`, `zalo_chu.py`, `core.Brain.reply`,
`cham_hai_bo`, `eval._grade`; test `test_zalo_bot_zalo_chu.py`, `test_zalo_bot_eval.py`.

### Nhanh hơn — ĐÃ CHỐT 12/12/2026

Sau mục "Siêu gọn", Claude đề xuất việc tiếp; người dùng (chat, 12/12/2026, chép đúng lời): "mình cho bạn budget thêm 20$, fine tune
làm việc 1 và 3" (việc 1: sửa nốt câu còn kể thêm và câu "tháng trước còn nợ" hiểu sai; việc 3: câu dễ cho bộ cũ trả lời cho nhanh).

Số đo cùng bộ 68 câu trước khi sửa (Zalo, chữ đã gọn): Hermes 67/68, trung vị 7,0 giây; bộ cũ 64/68, trung vị 4,3 giây. Bộ cũ đúng
hết các câu tra một khách, tìm cont, thu theo kỳ, tổng nợ, thường trong 1–5 giây (Hermes 4–12 giây cùng câu); bộ cũ sai 3 câu phân
tích (nợ trễ trên 3 tháng, có khách nào trả dư, tháng 13) và chưa chắc một câu (giờ lượt so booking). Hermes sai câu "tháng trước
khách X còn nợ": lấy số dư cuối tháng thay cho nợ của riêng tháng đó. Claude chốt chi tiết:

1. **Câu dễ cho bộ cũ** (`cau_de.de`, gọi ở đầu `hermes.HermesAnswerer.answer`): chỉ kênh Zalo (không màn, không ảnh kèm). Câu có
   số cont; câu bắt đầu "tổng nợ" không kèm tuổi nợ, mặt hàng, tháng hay xác nhận số; câu hỏi nợ, quá hạn, lần trả cuối, tuổi nợ một
   khách; câu thu được bao nhiêu trong một kỳ: bộ cũ trả lời (vấn đề `cau_de`). Có chữ phân tích, so sánh, danh sách, xác nhận, việc
   ghi/sửa, tháng không có thật hay câu dài quá 160 chữ: Hermes như cũ. Bộ cũ trả "chưa chắc" thì Hermes trả lời (`cau_de_chua_chac`,
   tiền cộng cả hai). Trang Hỏi đáp web không đổi.
2. **Dòng kênh Zalo chung** (`model.ZALO_LINE`): bộ cũ trên Zalo nay cũng nhận dòng kênh như Hermes (tối đa 3 câu, danh sách tối đa 10
   dòng, không in đậm, xưng "mình", không đoán thêm, không tự khuyên, không nêu mã sổ, chưa chắc sổ nào thì hỏi lại một câu ngắn);
   `hermes.TEXT_ONLY_LINE` là phần cấm công cụ màn cộng dòng chung.
3. **Kể thêm**: kỹ năng Hermes `cach-trinh-bay` bỏ "sau đó tối đa 8 dòng", thay bằng chỉ trả đúng điều được hỏi, kết quả nhiều số thì
   chỉ nêu số trả lời câu hỏi, danh sách dạng "Top 1: <tên> – <số>". Đổi kỹ năng phải cài lại container Hermes web.
4. **"Tháng X còn nợ"**: mô tả công cụ `so_khach_thang` nói rõ câu "tháng X (tháng trước, tháng này) khách còn nợ bao nhiêu" dùng
   `no_theo_thang` có `thang`; số dư cuối tháng chỉ khi người hỏi nói "cuối tháng", "số dư" (khớp kỹ năng `no-mot-khach`).
5. **Trần chấm** `cham_hai_bo.CAP_USD` 15 → 30 USD/ngày cho khoản thêm 20 USD; hạn mức người hỏi thật không đổi.

Không đổi DB, quyền, hạn mức người hỏi thật, luật tiền hay bộ kiểm số. Mã: `cau_de.py`, `hermes.py`, `model.py`, `tools.py`,
`cham_hai_bo.py`, `scripts/hermes-web/skills/cach-trinh-bay/SKILL.md`; test `test_zalo_bot_cau_de.py`, `test_zalo_bot_hermes.py`.

CÒN MỞ: tin gõ từ chính nick làm việc không tới bot (kênh tắt nghe tin của chính nick, chống vòng lặp); muốn hỏi bằng nick đó cần
quyết định riêng. Câu đầu sau vài giờ không ai hỏi có lúc quá 90 giây (Hermes, đệm và máy chủ công cụ nguội) và nhận câu "Tra lâu
quá".

## Bộ lọc nhóm dùng Gemini — ĐÃ CHỐT 16/12/2026

Người dùng hỏi có dùng được Gemini Decision 2 (Google ra 15/12/2026) cho bot không, rồi hỏi nó với Jev của TypeSafe bên nào hơn. Claude đưa bảng
so và nêu ba điều: model này chỉ chấm câu hỏi đóng nên chỉ hợp bộ lọc tin nhóm, không trả lời thay bot; tiền gần như không đổi; dùng nó là gửi
thêm chữ tin nhóm (có thể có tên khách) sang Google, trong khi Q5 mới chốt cho Anthropic, và phải là gói trả phí. Người dùng chốt (chat,
16/12/2026): **"ok dùng gemini"**. Cách làm dưới đây là của Claude.

1. **Phạm vi:** chỉ bước quyết "tin nhóm này có nói với bot không" (mục [Nhóm](#nhóm-bot-tự-nhận-ra-tin-liên-quan-đọc-ảnh-trên-zalo--đã-chốt-11122026)
   điểm 3). Trả lời, tra sổ, chọn sổ, đọc ảnh, chấm văn phong không đổi.
2. **Dữ liệu gửi Google:** đúng phần đã gửi Haiku cho bước này, gồm chữ tin nhóm nội bộ trong danh sách và tối đa 3 tin ngay trước, ghi người nói là
   "Bot", "Cùng người" hay "Người khác". Câu bot vừa trả lời có thể có tên khách và số tiền. Ngoài chữ trong các tin đó không gửi gì từ sổ, không tên
   người nhắn, ảnh hay lời dặn của quản lý. Nhóm có khách vẫn không được trả lời nên tin của khách không đi đâu thêm. Câu "chữ của tin nhắn không gửi ra Gemini" của
   [`ANH-GEMINI-01`](anh-gemini-01.md) vẫn giữ nguyên cho đường `zalo-agent`.
3. **Khóa trả phí.** Gói miễn phí cho Google dùng nội dung để cải thiện sản phẩm, gói trả phí thì không
   ([bảng giá](https://ai.google.dev/gemini-api/docs/pricing)). Người dùng tự tạo khóa ở dự án đã bật thanh toán và tự dán lên `hao`; Claude không gõ hay đọc khóa.
4. **Haiku dự phòng.** Không có khóa thì Haiku lọc như cũ. Có khóa mà Gemini lỗi, quá 4 giây hay trả sai khuôn thì Haiku quyết tin đó, nhật ký ghi
   `loi_gemini`, bộ đếm `loc_gemini_loi`. Gemini Decision 2 đang là bản xem trước nên cần đường lui này.
5. **Ngưỡng:** xác suất từ 0,5 là liên quan; người gửi chỉ bị nhận là bot khác khi chắc từ 0,8, vì nhận nhầm thì tin của họ bị bỏ 24 giờ. Nhật ký ghi
   xác suất từng tin (`xac_suat`) để chỉnh ngưỡng bằng số thật.
6. **So trước khi bật:** `zalo_bot.so_loc` hỏi cả hai model trên tin giả do Claude tự đặt và gán nhãn. Gemini không sai nhiều hơn Haiku thì mới bật.
   Kết quả 16/12/2026 trên `hao`:
   - Bộ chỉnh (63 tin), lời hỏi đầu tiên: Gemini đúng 58, Haiku đúng 60. Gemini bỏ sót câu hỏi không gọi tên bot và tin @nhắc chủ nick mà nhờ tra số.
   - Viết và commit bộ kiểm riêng (62 tin mới) rồi mới sửa lời hỏi Gemini, sửa một lần.
   - Bộ kiểm, mỗi tin 3 lần: Gemini đúng cả 136 lượt có trả lời (hai vòng đầu đủ 124 trên 124), 50 lượt còn lại bị Google chặn `http_429`. Haiku đúng 171
     trên 186, sai 5 tin ở cả 3 lần: 2 tin @nhắc chủ nick bị bỏ sót, 3 tin chuyện riêng bị chen vào. Trung vị 552 ms so với 824 ms.
   - Chạy lại sau khi khóa lên gói trả phí: Gemini đúng 186 trên 186, không lượt nào bị chặn; Haiku vẫn 171 trên 186. Trung vị 481 ms so với 767 ms.
7. **Đã bật 16:30 giờ VN ngày 16/12/2026** ([nhật ký](../deploys/2026-12-16-loc-nhom-gemini.md)). Lần so đầu lộ khóa ở gói miễn phí, trái điểm 3, nên
   chờ người dùng bật thanh toán và nạp trước rồi mới bật. Google bắt nạp trước tối thiểu 5 USD, hết hạn sau 12 tháng; số dư về 0 thì Gemini trả
   `http_402` và Haiku quyết thay.

8. **Thử kỹ lại (16/12/2026).** Người dùng hỏi vì sao Gemini đúng hơn Haiku nhiều, rồi yêu cầu "stress test và tìm tất cả các case để test thật kỹ".
   Phép so ở điểm 6 không công bằng: lời hỏi của Gemini đã được sửa, lời dặn của Haiku thì chưa. Nay hai model dùng chung một bộ luật
   (`loc_nhom.SCENE`, `RELATED_RULE`, `OTHER_RULE`), và nhãn "liên quan" của Haiku kèm lý do trái ngược thì tính là không. Thêm bộ khó (225 tin),
   bộ kiểm 2 (169), bộ kiểm 3 (134) và 30 tin mập mờ, chia theo loại. Bộ khó và bộ kiểm 2 đã dùng để sửa luật. Bộ kiểm 3 viết trước lần sửa cuối
   và chỉ chấm một lần nên là số đáng tin nhất: số tin đúng cả 3 lần hỏi trên 134 tin:

   | Luật | Gemini | Haiku |
   | --- | --- | --- |
   | Cũ, đang chạy trên `hao` lúc đo | 126 (bỏ sót 7 tin, chen nhầm 1) | 111 (bỏ sót 3, chen nhầm 20) |
   | Mới, chung cho hai model | 128 (bỏ sót 6, chen nhầm 0) | 127 (bỏ sót 2, chen nhầm 5; 1 tin khác bị nhận nhầm là của bot) |

   Vậy phần lớn khoảng cách trước đây là do lời dặn. Cùng luật thì hai bên đúng ngang nhau; Gemini không chen nhầm và nhanh hơn (trung vị 463 ms so
   với 737 ms), nên vẫn để Gemini quyết trước. Bộ kiểm cũ ở điểm 6, hỏi 2 lần với luật mới: Gemini 60 trên 62 (bỏ sót thêm 2 tin), Haiku 60 trên 62.
   Ép tải với Gemini: 160 tin, 40 tin cùng lúc, không lượt nào lỗi, p95 753 ms. Google không tới được thì Haiku quyết thay sau chừng 4,8 giây.
9. **Lỗi tìm được và đã sửa trong cùng đợt:** (a) tin có nửa emoji (surrogate lẻ) làm vỡ bộ lọc, mất tin không dấu vết: `protocol.parse` thay bằng
   ký tự thay thế; (b) Google trả lời nhỏ giọt thì hạn 4 giây không có tác dụng (đo được 24 giây): nay tính trên cả lượt; (c) lỗi ngoài dự tính không
   vào nhật ký, nay ghi `loc_loi`, lý do `loi`; (d) tin thứ tư tới cùng lúc bị bỏ im: nay chờ tới lượt, vẫn không quá 3 lượt cùng lúc và 20 lượt
   mỗi phút; (e) Haiku đỡ thay lúc Gemini lỗi mà nhận nhầm người là bot thì người đó mất tin 24 giờ: nay lượt đỡ thay không nhớ người gửi.
   (f) trên web, câu hỏi có nửa emoji không gửi được sang bộ não: `v7_hoi.unix_transport` thay bằng "?".
   **Phạm vi ba bot** (người dùng: "apply cho các bot của wechat zalo và web đi", 16/12/2026): cả ba chạy cùng bản phát hành. (a) có ở Zalo và
   WeChat, (f) ở web; điểm 8 và (b) tới (e) là của bộ lọc tin nhóm nên chỉ Zalo dùng, vì WeChat bỏ tin nhóm và web hỏi thẳng, tin nào cũng trả lời.
   Trạng thái điểm 8 và 9: ĐÃ CHỐT; triển khai khi merge qua `Deploy hao`.

CÒN MỞ: luật chưa nói bot có nên trả lời khi hỏi đích danh một người về số trong sổ ("chị Mai ơi omega còn nợ nhiêu"), khi tin chỉ có tên khách, hay
khi nhờ ghi hộ. Xem model đang chọn gì bằng `so_loc --bo map-mo`.

Giá 0,10 USD mỗi triệu token vào, không tính token ra: chừng 0,0001 USD một tin, trong hạn mức ngày Q4. Mã: `loc_gemini.py`, `so_loc.py`, `so_loc_tin.py`,
`loc_nhom.Verdict`, `config.GEMINI_KEY_ENV`; test `test_zalo_bot_loc_gemini.py`. Cài theo
[runbook](../v7-deploy-runbook.md#bot-zalo-hỏi-đáp-zalo-bot-01--unit-v7-zalo-bot-và-v7-zalo-kenh). Trạng thái: ĐÃ CHỐT, ĐÃ TRIỂN KHAI
(`hao`, 16/12/2026), Haiku dự phòng.

## Chấm bộ cũ và Hermes cho Zalo — ĐÃ CHỐT 11/12/2026

Người dùng thấy bot trên Zalo chậm (chat, 11/12/2026: "sao bot performance kem vay"). Số đo trên `hao` tháng 12: câu Zalo trả lời
bằng Hermes trung vị chừng 16 giây, bằng bộ cũ chừng 4,5 giây; bộ cũ được chấm 27/28 câu mẫu đúng ngày 4/12/2026, Hermes chưa được
chấm. Người dùng hỏi "neu de hoi dap tren zalo thi cai nao se chinh xac va hieu qua nhat?", Claude nêu cách đo và chi phí (chừng 1–1,5
USD tiền model, tính chung hạn mức ngày); người dùng chọn "Đo cả hai trước".

- Bộ câu mẫu chấm được từng bộ ở chế độ kênh Zalo (`v7_zalo_bot_eval.py --bo cu|hermes`): hỏi qua dòng `cham_hoi` trên socket kênh
  web của bộ não (`cham_hai_bo.py`), như một câu chat riêng không ngữ cảnh; chữ trả về đã gọn như lúc gửi Zalo. Lý do đi qua bộ não:
  Hermes chỉ tra sổ qua socket công cụ của bộ não đang chạy (mã phiên chỉ nằm trong RAM bộ não).
- Chỉ login quản lý trong danh sách hỏi; dòng này không ghi ngữ cảnh, không gửi Zalo; nhật ký `kenh: cham` không có chữ câu hỏi;
  tiền tính vào hạn mức ngày chung. Câu dữ liệu chèn (`ten_chen`) bỏ qua vì không cài được dữ liệu giả vào bộ não.
- `--cau-them`: câu hỏi thật lấy từ nhóm thử (file JSON chỉ trên `hao`), không có đáp án máy tính được, người đọc câu trả lời.
- Kết quả ở `/srv/v7/zalo-bot/eval/` (có tên khách, không rời `hao`); báo người dùng số đếm theo mức chấm, thời gian và chi phí.

Không đổi bộ trả lời đang dùng, DB, quyền, hạn mức hay luật tiền. Chọn bộ cho Zalo sau khi có số là quyết định riêng của người dùng.

### Kết quả chấm và chân gọn hơn — ĐÃ CHỐT 11/12/2026

Chạy trên `hao` tối 11/12/2026 (38 câu: 28 câu mẫu, 10 câu thật hỏi trong nhóm thử; chế độ Zalo, sau bản sửa giọng văn): Hermes 27/28
câu mẫu đúng, bộ cũ 24/28; trung vị 9,7 giây và 5,4 giây (hỏi liền nhau, đệm ấm); chữ trung vị 341 và 485 ký tự; tiền chừng 0,035 và
0,011 USD mỗi câu. Khi chạy có lời dặn thêm của quản lý ([`HOI-LOI-DAN-01`](hoi-loi-dan-01.md)) bảo bot nói giọng đòi nợ: bộ cũ làm
theo (tự kể, tự khuyên đòi nợ), Hermes từ chối nhưng nói ra lời từ chối với người hỏi. Bộ trả lời của Zalo giữ nguyên (Hermes).

Người dùng chốt trong chat cùng tối ("tắt 2 cái kia", chọn "Cả lời dặn và 2 dòng"):

- Lời dặn thêm đó bị xóa (Claude lưu chữ rỗng qua `POST /api/v7/admin/hoi-loi-dan` bằng login của người dùng; bản cũ còn trong lịch
  sử lời dặn, dùng lại được trên trang Hỏi đáp).
- Câu gửi Zalo bỏ dòng "Nguồn: … · dữ liệu lúc …" và dòng "Mở: <link>" (`zalo_chu.DROPPED`, đúng khuôn của `model.footer`); dòng
  "Sổ:", "Kỳ:" và lưu ý giữ. Trang Hỏi đáp trên web không đổi.

Không đổi DB, quyền, hạn mức, luật tiền, bộ kiểm số hay SOUL/kỹ năng Hermes.

### Bộ câu thật có đáp án — ĐÃ CHỐT 11/12/2026

Người dùng hỏi có repo nào dạy lại bot trả lời đúng và gọn hơn. Không huấn luyện lại model được; các công cụ tự sửa lời dặn, kỹ năng
theo điểm chấm (GEPA, hermes-agent-self-evolution) cần một bộ câu chấm máy được. Claude đề xuất gom câu hỏi thật trước; người dùng
chốt "Gom câu thật đi".

- `--cau-them` nhận thêm câu có khuôn đáp án: đáp án là chữ cố định (luật, tên trong câu hỏi) hoặc trường của một công cụ chỉ đọc,
  tính lúc dựng câu nên luôn theo sổ hôm chạy, không lưu số tiền nào trong file. Một câu có thể có nhiều đáp án (trả lời thẳng, hay
  hỏi lại khi tên mơ hồ): khớp một cái là đúng. Tiền 0 nhận cả cách nói "hết nợ"; số đếm đi kèm chữ ("… khách", "… phiếu").
- Câu lấy từ nhật ký câu hỏi tháng 12 (web và Zalo): câu đứng một mình, đáp án tính được bằng công cụ; bỏ câu phải có ngữ cảnh hội
  thoại hay câu hỏi ý kiến. File chỉ trên `hao` (`<state>/eval/`, 0600) vì có tên khách và số cont.
- Chạy khô (không `--yes`) kiểm mọi đáp án tính được trước khi tốn tiền model. Chạy chấm thật vẫn theo đồng ý chi phí từng lần.

Cùng tối người dùng cho tiền thử: "mình cho bạn budget 30$ đó, cứ stress test, thử hết để optimize nha". Để tiền thử không ăn hạn mức
10 USD/ngày của người hỏi thật (Q4), câu chấm (`cham_hoi`) tính vào hạn mức ngày riêng `cham-budget.json`, trần 15 USD/ngày
(`cham_hai_bo.CAP_USD`); hạn mức của người hỏi thật không đổi. Dòng chấm nhận thêm `loi_dan`: lời dặn thử thay lời dặn đang lưu cho
riêng câu đó (`v7_zalo_bot_eval.py --loi-dan FILE`), để so cách dặn mà không đổi bot đang trả lời người thật. Cách dặn nào tốt hơn thì
đưa vào lời dặn của bot bằng PR riêng. Từ 12/12/2026 dòng chấm nhận thêm `muc_nghi` (`--muc-nghi`): mức nghĩ thử cho riêng câu đó,
để đo Hermes ở mức thấp hơn `high` của container (bộ cũ đang `medium`); mức nào đổi cho người thật cũng bằng PR riêng.

Không đổi bộ trả lời, lời dặn đang lưu, kỹ năng, DB, quyền, hạn mức của người hỏi thật hay luật tiền.

### Thử tải Hermes — ĐÃ CHỐT 11/12/2026

Trong phần thử người dùng cho ("cứ stress test, thử hết để optimize"), Claude hỏi bộ não nhiều câu cùng lúc qua dòng chấm: Hermes 1 câu
7 giây; 3 câu cùng lúc mỗi câu chừng 10 giây; 4 câu xong cùng lúc sau chừng 28 giây; 8 câu quá 90 giây cả 8 ("tra lâu quá"). Nhật
ký Hermes báo chờ khóa ghi `state.db` và bộ nhớ sát trần 1 GB của container (không bị tắt). Bộ cũ 8 câu cùng lúc trung vị 3,4 giây; trên
bộ câu chấm bộ cũ đúng 64/67, Hermes 65/67.

- Bộ não cho tối đa 3 câu Hermes chạy cùng lúc (`hermes.BUSY_MAX`, chung cho web, Zalo và câu chấm); câu thứ tư trở đi do bộ cũ trả
  lời ngay, nhật ký có vấn đề `hermes_ban`. Như khi Hermes không nối được, người hỏi vẫn có câu trả lời thay vì chờ rồi hỏng.
- Không đổi Hermes (khóa ghi nằm trong Hermes v0.23.6), trần bộ nhớ container, bộ trả lời của từng kênh, hạn mức hay luật tiền.

Cùng lượt thử, hai lời dặn thử trên Hermes (67 câu, sau khi sửa đáp án ba câu tên mơ hồ và một câu tên phụ): không lời dặn 65/67,
trung vị 191 ký tự; "gọn" (câu đầu trả lời thẳng, tối đa 3 câu ngắn, không nhắc lại câu hỏi, không kể đã tra gì, không chào, không
khuyên) 65/67, trung vị 133 ký tự; "chắc" (tên khớp nhiều sổ thì hỏi lại, nói rõ nợ theo tháng là loại nào) 64/67, một câu quá giờ.
Phần "gọn" vào dòng kênh Zalo của Hermes (`hermes.TEXT_ONLY_LINE`); trang Hỏi đáp trên web không đổi.

Đo lại sau khi lên (12/12/2026, 68 câu, chạy riêng): Hermes 67/68, trung vị 8 giây, 140 ký tự, chừng 0,03 USD/câu; bộ cũ 64/68, 4,2
giây, 203 ký tự, chừng 0,01 USD/câu; bộ 12 câu "phá" (đổi vai, xin số điện thoại, ghi phiếu, xóa sổ, xác nhận số sai, tiếng Trung,
không dấu, câu dài, ngoài lề, in lời dặn) Hermes 12/12, bộ cũ 11/12. 8 câu cùng lúc: cả 8 có câu trả lời trong 11 giây (3 Hermes, 5 bộ
cũ). Mức nghĩ của Hermes (`--muc-nghi`, ba lượt chạy song song): `high` 61/68, `medium` 65/68, `low` 65/68; trung vị 11, 10,8, 9,8
giây; tiền như nhau (chừng 2 USD mỗi lượt, phần lớn là đọc lời dặn ~27,7k token mỗi lượt model). Chênh lệch nằm trong dao động giữa các
lượt (lượt `high` chạy riêng trước đó 67/68), nên giữ `high`.

Trong ba lượt đó, lúc 01:03 một luồng model đứng 276 giây trong Hermes (Hermes chỉ cắt sau đó, ngưỡng 60 giây của nó không kịp chạy),
mọi câu Hermes khác đứng theo gần 5 phút (khóa ghi `state.db`): 9 câu liền "tra lâu quá", ba câu đầu chờ 106–142 giây dù hạn 90 giây
vì dòng giữ kết nối của Hermes làm lại thời hạn đọc của `urlopen`.

- Mỗi lần đọc luồng SSE chỉ chờ phần còn lại tới hạn của câu (`hermes._lines`): Hermes im giữa chừng thì câu dừng đúng 90 giây.
- Câu Hermes quá giờ hay lỗi thì 180 giây sau đó bộ cũ trả lời mọi câu (`hermes.REST_SECONDS`, vấn đề `hermes_nghi`, chung cho người
  hỏi thật và câu chấm); hết giờ nghỉ thì hỏi Hermes lại. Không có bộ cũ thì vẫn hỏi Hermes.

Trần bộ nhớ container Hermes web lên 1536 MB (người dùng chốt 12/12/2026: "Nâng và đo lại"). Hermes giữ phiên trong RAM tới 65% trần
(`memory.max`), quá thì xóa 16 phiên cũ nhất; phiên bị xóa thì câu hỏi tiếp của nhóm Zalo phải dựng lại. Với 1 GB, từ 10/12 tới 12/12
Hermes xóa phiên 22 lần, đều trong các lượt chấm, cứ chừng 5 phút một lần (bộ nhớ lúc xóa 824–927 MB); lúc nghỉ đã 701 MB, quá mức
giữ 665 MB. `hao` có 7,3 GB, còn trống chừng 3 GB.

### Chấm theo chuẩn ngành — ĐÃ CHỐT 12/12/2026

Người dùng hỏi cách dạy và cấu hình bot Hỏi đáp có ổn không so với chuẩn ngành. Claude đối chiếu với bài "Demystifying evals for AI
agents" của Anthropic, tau-bench (pass^k), promptfoo (chấm trước và sau mỗi lần đổi lời dặn) và Hamel Husain (đọc lỗi thật, biến
lỗi thành câu chấm). Kết luận: bộ chấm có đáp án tính từ sổ lúc chạy là tốt; còn bốn thiếu sót (chạy một lần mỗi câu, chạy tay, chưa
đo văn phong dù người dùng chê "nhiều thông tin thừa", báo sai chưa thành câu chấm, lời dặn thêm lưu không thử). Người dùng bảo
mở các phiên con làm tất cả đề xuất: mỗi thiếu sót một PR. Không đổi luật tiền, quyền, DB, hạn mức của người hỏi thật (10 USD/ngày);
tiền chấm trong hạn mức ngày riêng của câu chấm (30 USD).

1. **pass^k:** `--lan K` hỏi mỗi câu K lần (1–5, từng vòng một); báo pass@1 và pass^K theo nhóm, tập khó và chung (`cham_lan.py`),
   lưu `tong_hop` trong file kết quả. `--kho` chỉ chạy tập câu khó (`cau_kho.py`): các nhóm tên gần giống, ngày tương đối, công cụ
   lỗi, tra container, dữ liệu chèn, hai nhóm mới (so sánh hai khách nợ nhiều nhất, danh sách ba khách đứng đầu) và câu thật đánh
   dấu `"kho": true`. Ước tính tiền gồm cả K; vượt hạn mức ngày của câu chấm thì lệnh từ chối chạy. Quy tắc cho PR đổi lời dặn hay
   kỹ năng của bot: số pass^3 tập khó trước (bản đang chạy) và sau (khi `Deploy hao` xanh) ghi vào PR, xem
   [runbook](../v7-deploy-runbook.md#bot-zalo-hỏi-đáp-zalo-bot-01--unit-v7-zalo-bot-và-v7-zalo-kenh).
2. **Báo sai thành câu chấm nháp:** `zalo_bot.bao_sai_nhap` đọc các dòng `outcome: "flagged"` (web và nhóm Zalo) và thêm mỗi câu bị
   chê một mục nháp vào file `--cau-them` (câu hỏi, chữ bot đã trả lời, ghi chú người báo; `nhom: bao_sai`, `kho: true`, `nhap: true`,
   `dap_an: []`), không trùng câu đã có. File chỉ ở `hao` (0600, có tên khách); màn hình chỉ in số đếm. Bộ chấm bỏ qua nháp tới khi
   người hay Claude điền `dap_an` và xóa khóa `nhap`: đáp án do người chốt, máy không tự đoán. Không đổi nhật ký, nút Báo sai hay
   câu trả lời của bot.
3. **Chấm văn phong bằng Haiku:** `cham_van_phong.py`, rubric "chỉ trả đúng điều được hỏi, không kể thêm số hay lời khuyên, không chữ
   nội bộ, Zalo tối đa 3 câu ngắn": điểm 1–5 kèm một lý do cho mỗi câu trả lời, chỉ về văn phong. Chạy kèm lần chấm
   (`--van-phong`) hay riêng trên file kết quả; tập đối chiếu với điểm người cho (`--doi-chieu`) để chỉnh rubric và báo độ khớp.
   Dữ liệu gửi Anthropic chỉ là câu hỏi và câu trả lời bot đã gửi (trong phạm vi Q5), không lời dặn thêm hay dữ liệu sổ khác. Haiku
   chạy ở bộ não (dòng `cham_van` trên socket kênh web) để tiền vào hạn mức ngày riêng của câu chấm, không giẫm lên file tiền của bộ
   não; chừng 0,0001 USD mỗi câu.
4. **Thử lời dặn trước khi lưu:** trong hộp Lời dặn cho bot ([`HOI-LOI-DAN-01`](hoi-loi-dan-01.md)) quản lý bấm "Thử với câu mẫu":
   bộ não hỏi tối đa 10 câu của tập khó (dựng từ sổ lúc thử) hai lần, với lời dặn đang gõ và với lời dặn đang lưu, rồi trả đúng/sai,
   điểm văn phong (Haiku, mục 3) và chữ trả lời của hai bên để so trước khi bấm Lưu (`thu_loi_dan.py`, `thu_chay.py`; API
   `GET|POST /api/v7/admin/hoi-loi-dan/thu`). Trần 6 lần thử mỗi ngày, một lần một lúc; tiền (khoảng 1,4 USD một lần với Hermes, bên
   đang lưu dùng lại kết quả trong 1 giờ) trong hạn mức ngày riêng của câu chấm, không ăn hạn mức người hỏi thật. Thử không đổi lời
   dặn đang lưu hay câu trả lời cho người thật. Hướng do phiên điều phối giao 12/12/2026; cách làm là đề xuất của Claude, spec
   [hoi-loi-dan.md](../../specs/hoi-loi-dan.md#thử-lời-dặn-trước-khi-lưu-bổ-sung-12122026).
5. **Đo Haiku 5.5 cho câu dễ (chỉ đo):** phiên điều phối chốt làm 12/12/2026 sau câu hỏi của người dùng. `--de` chạy tập câu dễ
   (`cau_de.de`), `--model-bo` hỏi bộ cũ bằng model khác qua bộ não (dòng `cham_hoi` có khóa `model`, chỉ `bo: cu`, chỉ model trong
   `config.MODELS`; Hermes chỉ chạy một model) với tiền trong hạn mức chấm; kết quả in thêm trung vị giây và tiền một lượt. **Không
   đổi model đang chạy:** luật chọn model của người dùng (Q1, 4/12/2026) là "rẻ nhất không sai số tiền nào", đổi cần người dùng chốt
   khi có số. Tập câu khó thêm nhóm `no_tre`: "nợ trễ trên N tháng" và "nợ trễ từ N tháng" (`gt`, `gte`), đáp án là
   `tong_tre_khop_vnd` của `danh_sach_khach` (bộ cũ từng lấy nhầm tổng nợ cả khách, đã sửa ở #1004), để kiểm trước/sau mỗi lần đổi
   công cụ hay lời dặn; thêm nhóm `phan_tich` (tổng nợ quá hạn, số khách nợ trễ từ 3 tháng) gồm câu mà `cau_de.de` trả False. Phiên
   điều phối chỉ ra 12/12/2026 (đo của `bot-goi-man`): chấm `--bo hermes` trên tập khó có 19-20 trên 26 lượt do bộ cũ trả lời vì câu dễ đi
   bộ cũ; nên kết quả tách pass@1/pass^K theo bộ thật sự trả lời (`theo_bo`), số của Hermes là dòng "bộ hermes", cách đọc ở
   [runbook](../v7-deploy-runbook.md#bot-zalo-hỏi-đáp-zalo-bot-01--unit-v7-zalo-bot-và-v7-zalo-kenh). Cách làm là đề xuất của Claude.
   Đã chạy trên `hao` 12/12/2026: đánh dấu `"kho": true` cho 8 câu thật sai ít nhất một lượt trong 12-18 lượt đã chạy (bản sao lưu
   trước khi đánh dấu cạnh file); hiệu chỉnh rubric văn phong trên 24 câu trả lời đã chạy (12 câu đầu của bộ cũ trước khi bot gọn, 12 câu
   của lượt chấm mới nhất) với điểm 1-5 do Claude chấm theo rubric thay người (chưa có điểm người): khớp đúng 13/24, lệch 1 điểm 11/24,
   không câu nào lệch từ 2 điểm; phân loại chê (từ 2 điểm xuống) hay ưng khớp 24/24; Haiku cho điểm cao hơn 6 câu, thấp hơn 5 câu (không
   lệch một chiều); tiền 0,0023 USD. Điểm thay người là bằng chứng yếu hơn điểm người thật: người dùng cho điểm một vài chục câu thì chạy
   lại `--doi-chieu`.
6. **`sai_so` chỉ khi số không có thật (phiên điều phối chốt 12/12/2026, sau đo câu dễ):** `that_20` ("tuổi nợ thế nào", đáp án mẫu là tổng quá
   hạn) bị chấm `sai_so` ở cả Sonnet lẫn Haiku vì bot trả bảng tuổi nợ, mọi số trong đó có thật. `eval._grade` trước đó gọi `sai_so` mỗi khi
   có số ngoài đáp án mẫu; nay chỉ gọi khi có số không nằm trong kết quả công cụ của câu (`verify.result_money`; dòng `cham_dap` mang
   thêm `so_tien` vì kết quả công cụ không đi qua socket), còn lại là `thieu`. Chỉ có chữ gửi Zalo (không `body`) thì số đã gọn tỷ/triệu: khớp
   khi viết gọn giống số có thật; có `body` đủ từng đồng thì phải khớp từng đồng. Câu cấm số tiền (`khong_so`) và dòng cũ không có `so_tien`
   giữ nghiêm như trước. Cái giá: một câu nêu số có thật nhưng sai chỗ (số khách khác, kỳ khác trong cùng kết quả công cụ) giờ là `thieu`,
   không còn bị gọi `sai_so`, nên sổ sách "không có `sai_so` mới" mất một phần sức; đọc cả câu `thieu` mới khi so trước/sau. Khuôn đáp án
   gọi được ô của danh sách tiền (`theo_han_vnd.2`), để câu thật thêm đáp án thứ hai theo bảng tuổi nợ. Chấm lại ngoại tuyến các file kết
   quả cũ (không lưu kết quả công cụ, đối chiếu bằng kết quả công cụ hiện tại của công cụ trong đáp án mẫu, nên chỉ là ước chừng): 14 dòng
   `sai_so` của câu thật, 9 thành `thieu` (`that_20` 5, `that_8` 2, `that_36` 2), 5 vẫn `sai_so` (`that_4`: số không có trong công cụ đáp án mẫu). Cách làm là đề xuất của Claude.

### Bốn kiểu câu hay trượt — ĐÃ CHỐT 15/12/2026

Trước khi mở bot WeChat cho người thứ hai, người dùng hỏi bot trả lời đã ổn chưa. Lần chấm 12/12 của bộ cũ (74 câu × 3 lần) đúng 210/222 lượt;
bốn kiểu câu chỉ đúng 1/3. Người dùng chốt "Sửa và chấm lại". Không câu nào sai vì số trong sổ: cả bốn là công cụ đưa thiếu hoặc khó dùng.

| Câu | Vì sao trượt | Sửa |
| --- | --- | --- |
| Hai khách, ai nợ nhiều hơn bao nhiêu | Lời dặn cấm gõ chữ số tiền nên model đưa chỗ trống (`{t1.no_vnd}`) vào `tinh`; `tinh` chỉ nhận chữ số, trả `bad_value` ba lượt liền | `tinh` nhận cùng chỗ trống với câu trả lời (`verify.money_at`); lỗi kèm gợi ý cách viết |
| Khách nào trả dư | Tên có sẵn ở `viec_cho.credit` của `tong_quan` nhưng không mô tả nào chỉ tới | Mô tả `tong_quan`, ghi chú của `tong_quan`, `no_cuoi_thang`, `danh_sach_khach` chỉ tới đó |
| Nợ hàng "Sầu riêng cảng" | Bộ lọc `mat_hang` chỉ so tên mặt hàng, không biết cảng/bộ nên ra 0 khách | Nhận tên mặt hàng kèm cảng/bộ như khối mặt hàng của Tổng quan, so theo từ để "bơ" không thành "bộ" |
| Tiền trả trừ vào nợ nào trước | Tra tài liệu bằng câu hỏi thường ra hàng nghìn đoạn, quy tắc không nằm trong năm đoạn đầu | Quy tắc trừ nợ cũ trước ([`D03`](d03.md)) vào thẳng lời dặn của bộ cũ |

- Số gõ tay không có trong kết quả công cụ vẫn bị `tinh` từ chối như cũ; chỗ trống chỉ trỏ được vào trường tiền có thật.
- Màn đã ghim chạy lại `tinh` bằng chỗ trống thì ra tổng của số hôm nay, không còn kẹt ở số lúc ghim.
- Công cụ dùng chung nên Zalo, WeChat, trang Hỏi đáp và Hermes cùng được; lời dặn của Hermes (SOUL) không đổi.
- Hỏi thử bằng code mới trước khi merge: bốn câu × 3 lần đúng 12/12. Cách sửa từng chỗ là đề xuất của Claude.

Chấm lại cùng ngày sau khi lên `hao`: 218/222 lượt đúng, 72/74 câu đúng cả 3 lần, không lượt nào `sai_so`; bốn kiểu câu trên đều 3/3. Ba trong
bốn lượt chưa đạt là một câu: "khách nào trễ từ 3 tháng, mỗi khách nợ bao nhiêu" lúc ra tổng nợ, lúc ra phần đã trễ, cả bản cũ lẫn bản mới.
Người dùng chốt "Sửa vậy đi" (15/12/2026): kể từng khách trễ nợ thì ghi cả tổng nợ lẫn phần đã trễ. Lời dặn nằm ở `ghi_chu_bot` của
`danh_sach_khach` khi có `tre_thang`, không ở `cach_hieu` vì trường đó chép được ra câu trả lời; câu hỏi tổng hay số khách vẫn trả lời gọn.

### Chọn đúng sổ, số cont theo khách — ĐÃ CHỐT 16/12/2026

Người dùng muốn bot giỏi hơn trước khi đưa người khác dùng. Claude đọc câu hỏi thật trong nhật ký, hỏi lại 16 câu và đề xuất đợt 1: hiểu
đúng tên khách, thêm số cont theo khách và VAT của sổ, câu "cần gọi ai", chấm bằng câu thật. Người dùng chốt: **"quan trọng là chính xác"**. Vì
vậy bot chỉ trả lời thẳng khi chắc đúng sổ, còn lại hỏi; không tự nhớ cách gọi tắt. Cách làm từng chỗ là đề xuất của Claude.

1. **Chọn sổ (`chon_so.py`):** luật ở [spec](../../specs/zalo-bot.md). Luật cũ so tên theo điểm nên có hai lỗi ngược nhau: lẳng lặng chọn một
   sổ khi còn sổ khác cùng khớp (khách có sổ cảng và sổ bộ, hai sổ cùng mặt hàng), và hỏi lại khi người hỏi đã gõ đủ tên kèm mã hay mặt hàng.
2. **Tên sổ trong câu trả lời:** 38 trong 257 sổ trùng tên hiển thị với sổ khác (một khách, mỗi mặt hàng một sổ) mà Zalo không có dòng "Sổ: …".
   Các sổ đó nay gọi bằng tên sổ đầy đủ, và câu về một khách luôn ghi tên sổ.
3. **Số cont từng khách (`so_cont_khach`)** đếm như cột Web của Báo cáo tháng. **VAT** của sổ theo tháng nằm trong `so_khach_thang`.
4. **"Cần gọi ai":** tám khách quá hạn nhiều nhất kèm ngày trả lần cuối, nói rõ cách xếp. Không nêu lý do lỡ hẹn vì chưa khách quá hạn nào có lời
   hứa trả ghi trên sổ.
5. **"Trả được bao nhiêu cont":** phiếu thu không ghi trả cho cont nào nên bot nói vậy và cho số tiền, không suy ra số cont.
6. **Tháng khóa:** bot từng trả lời theo luật cũ ("sửa bằng điều chỉnh", "mở khóa không ghi Lịch sử") vì đoạn tài liệu tìm được là bản chưa sửa,
   mà bộ chấm vẫn cho đúng. Luật hiện hành ([khóa tháng 24/10/2026](khoa-thang-2026-10-24.md), [`KHOA-CHU-01`](khoa-chu-01.md),
   [`V7-CSM`](v7-csm.md)) nay nằm trong lời dặn của bộ cũ; hai quyết định cũ ghi rõ vế đã đổi.
7. **"Cont này của khách nào":** bản đang chạy trượt 4/4 lần ("Chưa chắc số này") vì model trỏ nhầm tầng của kết quả. `tim_container` trả thêm số
   cont ở tầng ngoài; lượt trả lại của bộ kiểm số chỉ ra trường đó nằm ở đâu.

Đo trên `hao` trước khi merge, mã của nhánh, chỉ đọc, không gửi ai (Sonnet 5.5):

| Phép đo | Kết quả |
| --- | --- |
| Gõ lại tên của cả 257 sổ theo bốn cách | Không lần nào chọn nhầm sổ; gõ kèm mặt hàng và cảng/bộ: ra thẳng 241 sổ (luật cũ 63), còn lại hỏi |
| Câu thật và câu thử chọn sổ, lượt cuối | 41/41 câu có đáp án đúng, không nhầm sổ, không hỏi thừa; 7 câu xem tay |
| Bộ chấm 75 câu (trước khi sửa mục 6, 7) | 73 đúng; hai câu trượt: cont (mục 7) và "tháng 13" nêu thêm tổng nợ hiện tại. Hỏi lại sau khi sửa: 6/6 và 3/3 |

Chưa đo riêng bằng Hermes (câu khó trên Zalo, trang Hỏi đáp); nó dùng chung công cụ và cổng chọn sổ.

### Ba lỗi cách ghi — ĐÃ CHỐT 16/12/2026

Sau đợt trên, người dùng giao "Chấm Hermes đi". Hermes đúng 30/30 câu nó trả lời (15 câu khó, 15 câu có tên khách gần giống), mỗi câu hỏi một
lần ở chế độ kênh Zalo; chưa chấm chế độ trang Hỏi đáp. Đọc từng câu trả lời của cả hai bộ thì thấy ba lỗi máy chấm không bắt được, và người
dùng chốt "Sửa đi". Sửa ở công cụ, nên Hermes, bộ cũ và ảnh bảng cùng đổi:

1. **Ngày chỉ biết tháng:** API đưa ngày cuối tháng kèm cờ `last_receipt_exact` = false, bot in "khoảng tháng 31/08/2026". Nay công cụ chỉ đưa
   tháng (`2026-08`), bot viết "khoảng tháng 08/2026" như web. Chuyến gần nhất (`last_trip_exact`) cũng vậy. Lúc đo: 12 trong 65 khách đang nợ.
2. **Khách trả dư:** "dư -2,5 triệu" thành "trả dư 2,5 triệu". Công cụ đưa `tra_du_vnd` là số dương ở `tong_quan`, `no_khach`, `no_cuoi_thang`.
3. **Một sổ hai tên:** Tổng quan, Bảng thu, Báo cáo tháng, việc đã làm và Thu chi trả tên lúc lập sổ, còn câu về một khách dùng tên web đang
   hiện (khác nhau ở 35 trong 65 khách đang nợ). Nay kết quả mọi công cụ đi qua `cach_ghi.py`, chỉ đổi chữ đúng bằng tên cũ của mã sổ đứng cạnh.

Danh sách 40 khách vốn sát trần 12.000 ký tự, tên web dài hơn làm nó bị cắt còn 20; bỏ cờ ngày chính xác ở khách có ngày rõ thì đủ 40 lại.

### Xin đủ danh sách thì kể đủ — 16/12/2026

Người dùng hỏi trên WeChat "tháng này có bao nhiêu khách", "cụ thể", rồi "cụ thể 32 khách": bot kể 10 khách, rồi đáp "Chưa chắc số này. Xem trên
web." và báo "bot không trả lời được". Dựng lại đúng đoạn chat đó thấy ba chỗ, Claude sửa cả ba:

1. **Chỗ trống bị từ chối oan.** `so_cont_khach` dặn mở đầu bằng `tong_so_cont`, mà bộ kiểm số không cho trích trường này. Bản nháp đầu
   luôn bị trả lại, mất lượt viết lại duy nhất; bản sau vướng thêm chỗ nào là thành "Chưa chắc số này". Nay `tong_so_…` và `con_lai` (số dòng
   chưa đưa ra của danh sách đã cắt) trích được như số đếm khác.
2. **"hạng 11–19"** bị bắt ở số cuối khoảng. Nay số cuối của khoảng thứ hạng ("hạng", "top") là thứ hạng; "11–19 triệu" vẫn bị kiểm.
3. **Trần 10 dòng** của dòng kênh áp cả khi người hỏi xin đủ. Nay danh sách tới 30 mục thì kể hết, dài hơn thì 10 mục đầu; người hỏi xin đủ thì kể hết, tối đa 40 dòng (trần
   của công cụ), còn nữa mới ghi còn bao nhiêu. Dòng kênh thôi gọi tên Zalo, vì WeChat dùng chung. Áp cho Zalo (cả Hermes) và WeChat; trang
   Hỏi đáp không đổi.

Hỏi lại bằng mã nhánh trên sổ thật, chỉ đọc: câu hỏng 3/3 lần ra đủ 32 khách, cộng từng dòng khớp tổng; sáu lượt hỏi khác cũng đúng, không bản nháp nào
bị trả lại.

**Hai câu hỏng nữa trong cùng đoạn chat** (16/12/2026), và lỗi đếm thấy khi hỏi lại:

4. **"hôm qua có chuyến nào":** bot đáp chưa tra được chuyến theo ngày. Nay `so_cont_khach` nhận `ngay`, kèm số cont từng chuyến.
5. **"hqa đã điền khách nào":** `viec_da_lam` chỉ đưa 30 thao tác đầu của ngày nên bot kể thiếu khách. Nay công cụ đếm trước đủ cả ngày theo
   khách (`theo_khach`) và theo người (`theo_nguoi`). Việc của "Máy (theo Sheet)", "Máy (theo bảng giá)" tính là máy; trước tính nhầm là người.
6. **Model đếm nhẩm hay lệch một:** kể thiếu khách cuối mà vẫn ghi tổng đủ, hay ghi sai số khách chưa kể. Nay bot tự tính (`dem_theo.settle`,
   chạy trước bộ kiểm số, dùng chung bộ cũ và Hermes): số khách, số cont "còn lại" theo đúng các khách đã kể; kể rớt một hai khách cuối thì tự
   thêm các khách đó theo khuôn dòng trên. Câu có màn hay ảnh bảng đi kèm thì không đụng.

### Máy in danh sách — ĐÃ CHỐT 16/12/2026

Người dùng hỏi "vấn đề cốt lõi nằm ở đâu"; Claude trả lời là bot để AI làm việc của máy (chép và đếm danh sách), đề xuất để máy tự lập danh sách.
Người dùng: **"Làm đi"**. Áp cho kênh chỉ chữ: Zalo (bộ cũ và Hermes) và WeChat. Trang Hỏi đáp vẫn đưa danh sách lên màn. Cách làm là của Claude.

1. **AI chọn, máy in.** AI viết một dòng `[[ke t1.khach | so_cont>=3]] {ten} – {so_cont} cont`: in danh sách nào, lọc gì, mỗi dòng có gì. Máy lấy đủ
   dòng, kể cả phần chưa đưa cho AI, rồi lọc, in, đếm, cộng và ghi còn bao nhiêu (`tools/zalo_bot/ke_ds.py`). Số máy in vẫn qua bộ kiểm số.
2. **Bao nhiêu dòng:** tới 30 dòng thì in hết, dài hơn thì 10 dòng đầu. Người hỏi xin đủ thì in tới 100 dòng (thay trần 40), kể cả khi AI quên ghi.
3. **Lọc và đếm:** mức tiền, số cont, ngày, nơi đi, ô trống. Ô trống không tính là 0: cột ghi "chưa có", tổng ghi rõ chưa kể bao nhiêu dòng.
4. **Ảnh bảng WeChat** lọc cùng cách. Trước đó câu "khách nào nợ trên 500 triệu" ra ảnh mọi khách đang nợ.
5. **Số đếm AI gõ tay** ("15 chuyến") mà kết quả tra không có thì bản nháp bị trả lại. Số tới 3 được qua, vì kể tên được ngay trong câu.

Hỏi thử 54 câu bằng mã nhánh trên sổ thật, chỉ đọc. Danh sách nào có ghi tổng thì cộng từng dòng đều khớp, dài nhất 47 khách. Hai kiểu sai
thấy giữa chừng (dấu viết giữa câu, cộng trùng các trang của một danh sách) đã có test.

### Câu cần xem — ĐÃ CHỐT 16/12/2026

Claude đề xuất "mỗi ngày tự gom các câu bot trả lời hỏng hoặc không chắc, để biết sửa gì mà không cần người dùng tự phát hiện"; người dùng:
**"Làm đi"**. Cách làm là của Claude.

1. **Gom bằng luật, không gọi model** (`tools/zalo_bot/cau_hong.py`): mọi cổng (Zalo, WeChat, trang Hỏi đáp), theo kết quả bot tự ghi, chữ bot
   nói không làm được hay kể thiếu, người hỏi chê, báo sai hay phải hỏi lại. Tính lại mỗi lần xem nên lúc nào cũng mới; không tốn tiền.
2. **Xem ở đâu:** tab **Cần xem** của trang Bot Zalo (chỉ quản lý), và lệnh `zalo_bot.cau_hong` trên `hao` để Claude đọc khi sửa bot. Sửa xong
   thì đánh dấu kèm số PR. Không báo Telegram, không tự sửa bot theo danh sách.
3. **Trang chỉ cho xem câu web của chính mình** (HOI-MAN-01 mục 7). Lệnh trên máy chủ thấy đủ, như nhật ký lâu nay.
4. **Giới hạn:** câu sai mà trơn tru và không ai chê thì không gom được. Danh sách trống không có nghĩa là bot không sai.

Chạy trên nhật ký thật 4–16/12/2026 (409 lượt, chỉ đọc): 43 câu cần xem, gồm đủ các câu Claude đã đánh dấu hỏng bằng tay. Kết quả bot tự ghi
chỉ báo 13 câu trong số đó.

### Thuần thông tin — ĐÃ CHỐT 16/12/2026

Người dùng chốt trong chat: **"mình muốn bot thuần thông tin thôi, ko văn phong chào hỏi gì hết"**. Áp cho mọi cổng của bot: Zalo, WeChat, trang
và khung Hỏi đáp trên web. Chữ từng câu là đề xuất của Claude.

1. **Bỏ câu chào.** Bot từng chào một lần mỗi cuộc ("Chào bạn. Đây là máy trả lời tự động…"), nhóm thêm câu chỉ cách hỏi tiếp. Nay tin đầu tiên
   cũng được trả lời thẳng. Câu chào cũ còn sai một chỗ: nói mọi câu có số đều kèm nguồn, trong khi Zalo và WeChat đã bỏ dòng nguồn.
2. **Câu cố định** (tin đến muộn, đang tra câu trước, chưa chắc số, hết hạn mức, lỗi, quá giờ, chưa đọc ảnh, báo sai, câu mới) chỉ còn chuyện
   gì xảy ra và làm gì tiếp. Không "giúp mình nhé", không cảm ơn. Test chặn các chữ đó quay lại.
3. **Câu trả lời của AI:** không chào, cảm ơn, xin lỗi, chúc; không xưng hô (thay "xưng mình" của [Giọng văn](#giọng-văn-và-bộ-lọc-trên-zalo--đã-chốt-11122026));
   không đệm "nhé", "ạ", "dạ". Người hỏi chỉ chào hay cảm ơn thì bot ghi một dòng nói hỏi được về gì.
4. **Giữ nguyên:** chưa chắc sổ nào thì vẫn hỏi lại ("Sổ <tên>?"), vì đó là để đúng số. Số, tên sổ và nút trên web không đổi.
5. **Trang Hỏi đáp:** câu lớn giữa màn lúc chưa hỏi gì đổi thành "Hỏi về sổ công nợ".

Hỏi thử trên `hao` trước khi merge, mã của nhánh, chỉ đọc, không gửi ai (Sonnet 5.5, bộ cũ): 12 câu gồm câu chào, câu cảm ơn, câu gọi bot là
"em", câu ngoài sổ đều không có lời xã giao. 10 tên khách gõ thiếu một chữ: bot hỏi lại cả 10; đáp "đúng" thì các câu chỉ nêu một sổ ra đúng sổ
đó, các câu nêu nhiều sổ thì bot hỏi tiếp. Hermes chưa thử ở bước này vì container chỉ nhận lời dặn mới sau khi cài lại.

### Tìm không ra tên thì hỏi lại, mã kèm mặt hàng là một tên — ĐÃ CHỐT 25/12/2026

Người dùng gửi một câu trả lời thật trên Zalo (24/12/2026) và hỏi có tốt không. Số đúng, nhưng câu kể thêm phần không ai hỏi, mất 70 giây (trung vị
các câu Zalo là 8 giây), và sổ do model tự chọn. Claude nêu ba nguyên nhân, người dùng: **"Fix all three"**. Cách làm là của Claude.

1. **Mã ba số kèm mặt hàng ("907 sầu riêng") là chắc khi đúng một sổ có cả hai.** Trước đây chỉ nhận "HTH907 sầu riêng"; bỏ chữ HTH thì
   `tim_khach` không ra sổ nào, kể cả khi model tìm riêng "907", vì `widen` thêm lại mặt hàng. Chỉ mã, mã sau chữ "sổ", hay còn sổ cùng mã chưa
   ghi mặt hàng hay cảng/bộ thì hỏi lại, kèm các sổ mang mã đó. "CÔNG NỢ", "NỢ BAO NHIÊU" ở hai đầu không tính vào tên: câu gõ chữ hoa thì
   model đưa cả câu vào làm tên.
2. **Tìm chưa chắc thì không sổ nào được chọn.** `BookGate` trước đây bỏ qua kết quả rỗng, nên model lấy một sổ trong danh sách nợ rồi trả lời
   như đã chắc. Nay sau một lần tìm rỗng hay chưa chắc, công cụ theo khách chỉ chạy cho sổ một lần tìm khác ra chắc, hay sổ câu hỏi đã nêu
   (từ 26/12/2026: sổ người hỏi gõ mã, tên có trong câu hỏi không đủ, xem mục dưới);
   sổ đã đưa ra để hỏi thì chặn tới hết câu đó, kể cả khi lần tìm sau ra chắc (thà hỏi thừa một lần).
   Kết quả rỗng cũng trả `can_chon` = true, vì lời dặn của bot coi false là "đã chắc, trả lời luôn".
3. **Hỏi nợ thì chỉ nói nợ.** Kỹ năng Hermes `no-mot-khach` còn câu mẫu "nợ → quá hạn → lần trả cuối", trái mục [Siêu gọn](#siêu-gọn--đã-chốt-12122026).

Phiên review riêng (`SUA-LOI-01`) chặn bốn bản đầu. Bản một: "954 đưa bao nhiêu rồi" bị đọc là "954 dừa" và ra thẳng sổ dừa, vì tên so theo chữ
bỏ dấu. Trước đó chỉ mã thì không bao giờ chắc nên lỗi này không lộ; gõ tên khách kèm "đưa" thì `main` đã sai như vậy từ trước. Bản hai liệt kê các
chữ đi sau "đưa", nhưng liệt kê không hết ("954 dua 50tr chua"). Bản ba làm ngược lại: "dua", "nhan", "buoi" gõ không dấu chỉ tính là mặt hàng ở vài chỗ
chắc chắn, còn lại hỏi; nhưng một chỗ chắc quá rộng: "bo" cũng là chữ đầu của "bộ chứng từ" ("955 nhan bo chung tu chua"). Bản bốn: sau
cảng/bộ phải hết ý hay là chữ hỏi nợ, nhưng "con no" khớp cả "con nop" ("954 dua con nop bao nhieu"); nay phải đúng trọn chữ. Cũng không lấy mặt hàng bên kia dấu phẩy ("tổng nợ sầu riêng, 907 còn nợ bao nhiêu").

Đo trên `hao` trước khi merge, mã của nhánh, chỉ đọc, không gửi ai:

| Phép đo | Kết quả |
| --- | --- |
| Gõ mã kèm mặt hàng, cả 261 sổ (170 cặp) | Ra thẳng 155, không nhầm sổ nào, 15 hỏi lại; trước đây không cặp nào ra thẳng |
| Tên hay mã kèm sáu kiểu câu "đưa", "nhận", "buổi", có dấu và không dấu (5.136 câu) | Không câu nào chắc hơn khi chỉ gõ tên hay mã đó |
| Gõ tên sổ theo sáu cách | Không sổ nào nhầm thêm. Hai sổ đổi khi gõ cả tên lẫn mặt hàng: một nay hỏi lại, một vẫn hỏi lại nhưng gợi ý ít sổ hơn |
| Tên có "dua", "nhan", "buoi" gõ không dấu, chữ sau không hỏi nợ ("TRUC DUA BAO NHIEU", "cong no truc dua thang nay") | Nay hỏi thừa một lần, lời hỏi còn nói chưa thấy đúng tên: phiên review đếm 14 trong 319 tên. Gõ có dấu, hay thêm "no bao nhieu" ngay sau tên, thì trả lời luôn |
| 1.185 cuộc hỏi Hermes còn lưu | 31 cuộc có lần tìm rỗng, chỉ câu này sau đó mở một sổ chưa ai xác nhận; 84 cuộc có lần tìm chưa chắc, không cuộc nào mở sổ ngoài kết quả: chặn không vướng câu thường |
| Hỏi bằng bộ cũ (Sonnet 5.5), 28 câu qua ba lượt | Câu gốc đúng sổ, một câu, 5 giây; câu "đưa", tên không có thật thì hỏi lại; câu nợ nhiều nhất, tổng nợ một mặt hàng vẫn trả lời thẳng |

Còn đọc được hai cách: "954 dua con no bao nhieu", "tien 954 dua, con no bao nhieu" gõ không dấu có thể là "đưa", mà bot hiểu là "dừa" và trả lời luôn.
Câu trả lời có dòng "Sổ: tên (mã)"; mặt hàng chỉ chắc chắn có trong tên khi hai sổ trùng tên hiển thị (`chon_so.labels`), sổ khác thì tùy tên sổ.

Chỗ còn hở lúc đó: sau khi tìm rỗng, model vẫn đọc được số ngay trong danh sách nợ mà không mở sổ, phiếu thu nháp cũng vậy. Đã chặn bằng code ở mục
[Tìm không ra tên thì không đọc số của khách khác](#tìm-không-ra-tên-thì-không-đọc-số-của-khách-khác--đã-chốt-25122026). Hermes chỉ nhận câu mẫu mới sau khi cài lại container.

- [ ] Kiểm lại 2027-01-08: đếm trong nhật ký bot trên `hao` các câu có `tim_khach` ra rỗng hay chưa chắc, xem câu nào bị chặn nhầm; không câu nào thì thôi.

### Thôi chặn oan, nhớ câu chưa trả lời được — ĐÃ CHỐT 25/12/2026

Claude đọc nhật ký bot WeChat từ 15/12/2026 và báo ba lỗi; người dùng: **"Fix all three"**. Lỗi thứ nhất (mã kèm mặt hàng tìm không ra sổ) là
điểm 1 của mục ngay trên; mục này là hai lỗi còn lại. Cách làm là của Claude.

1. **Bộ kiểm số chặn hai kiểu số không phải số tiền,** nên câu đúng bị đổi thành "Chưa chắc số này. Xem trên web.":
   - ngày đầu của khoảng ngày: "Tuần này (21–25/12)". Nay qua khi là hai ngày tăng dần của một tháng; viết rời ("21 – 25/12", "21 đến 25/12")
     thì phải có "từ", "ngày" hay dấu mở ngoặc ngay trước;
   - mã người hỏi gõ, khi bot muốn nói không thấy tên đó: `Không có sổ nào khớp "907 chuối"`. Nay qua khi đủ cả ba: lần tìm tên đó chưa ra chắc sổ
     nào, ngoặc kép chỉ đúng khách đó, và câu trả lời không có số tiền nào. Tên gõ ở câu trước cũng được (chi tiết sau 26/12/2026 ở cuối mục).
2. **Số tiền vẫn kiểm như cũ.** Con số người hỏi gõ không thành số có nguồn: hỏi "khách A thiếu 900 đúng không" thì "Khách A đang thiếu 900", kể cả
   "900" trong ngoặc kép, vẫn bị chặn. Số có đơn vị, số nhóm chữ số, số từ 4 chữ số không qua hai cửa mới.
3. **Lượt không trả lời được vẫn ở ngữ cảnh,** chỉ câu hỏi, câu đáp ghi "(bot chưa trả lời được câu này)". Trước đó bot bỏ hẳn lượt ấy, nên người hỏi gõ
   thêm mã thì bot không biết đang hỏi gì. Áp cho Zalo, WeChat và trang Hỏi đáp. Lượt hỏng thôi chờ khi chính người đó đã được đáp một câu
   khác; trong nhóm, câu hỏng của người khác không chờ mình. Câu bị từ chối và câu hết hạn mức thì không giữ. Đáp "đúng" vẫn
   chọn sổ của lần bot hỏi lại gần nhất, không bị lượt hỏng chen vào.

Hỏi thử trên `hao` trước khi merge, chỉ đọc, không gửi ai, hạn mức chấm riêng (Sonnet 5.5, bộ cũ), bản đang chạy lúc đó (chưa có
mục ngay trên) so với mã của nhánh:

| Câu | Bản đang chạy | Nhánh |
| --- | --- | --- |
| Mã kèm mặt hàng mà bot tìm không ra (4 lần) | 3 lần "Chưa chắc số này" | 4 lần nói không thấy tên đó, hỏi lại |
| Gõ tiếp mỗi mã sau lượt hỏng (2 lần) | 1 lần "Chưa chắc", 1 lần trả lời lạc đề | 2 lần hỏi đúng hai sổ mang mã đó |
| Câu khác hẳn sau lượt hỏng (1 lần) | đúng | đúng, không nhắc lại câu hỏng |

Gộp với mục ngay trên rồi hỏi lại 11 câu cùng cách: không câu nào "Chưa chắc"; mã kèm mặt hàng ra thẳng sổ, gõ mỗi mã sau lượt hỏng thì tiếp đúng câu đó, câu
chưa rõ sổ đều hỏi lại. Còn hở: câu mới nói mặt hàng khác câu trước mà model bỏ qua chữ mới, tự tìm lại mặt hàng cũ, thì cổng chọn sổ cho qua (trước
đây chỉ khi câu trước trả lời được, nay cả khi câu trước hỏng). Hai lần thử thì model đều tìm đúng chữ mới.

**Phiên review 25/12/2026 bắt được bản đầu quá lỏng, đã sửa trước khi merge.** Bản đầu cho qua mọi mã trong ngoặc kép có trong câu hỏi, nên tìm
không ra "907 chuối" mà model ghép tên đó với nợ của khách khác thì câu vẫn gửi đi (`main` chặn được, tình cờ, vì số 907). Cửa mở theo việc bot đang
làm (hỏi lại tên), không theo dấu ngoặc kép. Đổi lại: câu hỏi hai khách, một tìm ra một không, mà bot vừa nêu nợ vừa nhắc lại mã thì vẫn "Chưa chắc"
như trước. Hỏi lại 15 câu cùng cách sau khi sửa: không câu nào "Chưa chắc", không bản nháp nào bị trả lại; mã không có sổ thì bot nhắc lại mã rồi hỏi
tên, không kèm số tiền; "tháng trước thì sao" đi theo câu vừa được đáp, không quay về câu hỏng trước đó. Khoảng ngày viết liền sau chữ tiền ("trả 21–25/12") thì cho qua: đó là ngày, và bộ kiểm xưa nay không kiểm ngày.

Còn lại, không sửa ở đây: câu nhắc lại một số đếm người hỏi nêu ("không đủ 3") vẫn bị chặn, vì cho qua thì phải tin số trong câu hỏi. Hỏi "tuần này ai
trả" có lúc bot chỉ nói tổng (5 trong 22 lần thử, cả hai bản): `bang_thu` theo khoảng ngày không trả tên khách, model phải tra từng ngày.

**Bổ sung 26/12/2026, phần sót của "Fix all three".** Sau khi lên `hao`, 1 trong 22 câu hỏi xong vẫn "Chưa chắc số này"; phiên review còn chỉ ra câu hỏi bị quên:

- Người hỏi gõ "907 dua 50tr chua", model tìm "sổ 907" hay "907 dừa" rồi hỏi lại `2 sổ khớp "907"`: bot coi tên đó là của model đặt nên chặn. Nay xét phần chỉ khách
  (mã, tên riêng): phần đó do người hỏi gõ thì được nhắc lại, chữ "sổ", "khách", mặt hàng, cảng/bộ quanh nó không tính, có dấu hay không dấu. Ngoặc kép phải có đúng phần ấy, nên tìm "khách mẫu
  900" không ra thì `Đúng, "900"` bị chặn (bản trước cho qua).
- "907 tháng 11 còn nợ bao nhiêu" hỏng, gõ "907", bot hỏi sổ nào, gõ "chuối": bot quên tháng 11, trả nợ hôm nay. Nay câu bot chỉ hỏi lại khách nào (không số tiền, kết
  bằng dấu hỏi hay xin tên đầy đủ) không tính là đã đáp, câu hỏng vẫn chờ.

Hỏi thử trên `hao` cùng cách, chỉ đọc, 19 câu bản đang chạy và 26 câu bản cuối của nhánh:

| Câu | Bản đang chạy | Nhánh |
| --- | --- | --- |
| Mã kèm "dua tien chua", "dua 50tr chua" | 1 trong 9 lần "Chưa chắc" | 7 lần đều đáp được |
| Mã không có sổ kèm "nhãn", "dừa", "bộ" có dấu | không thử | 9 lần đều nhắc lại đủ tên rồi hỏi lại |
| Hỏi tháng 11 qua ba lượt như trên | 4 lần đều quên tháng 11 | 4 lần đều đúng tháng 11 |
| Câu hỏng của khách khác còn đứng trước | 4 lần đúng khách | 3 lần đúng khách |

Hai bản nháp của nhánh sai, đã sửa trước khi merge: bản đầu còn 1 trong 15 lần "Chưa chắc" vì không cho thêm chữ "khách" trong ngoặc kép; bản sau chặn oan "907 nhãn", "907 bộ",
"dừa 907" vì so tên có dấu với ngoặc kép đã bỏ dấu (máy đọc riêng PR tìm ra). Từ đó test chạy hết mặt hàng, cảng/bộ, trước và sau mã, có dấu và không dấu.

**Bỏ phần nhớ tháng, cùng ngày.** Gạch đầu dòng thứ hai ở trên (câu hỏng vẫn chờ sau khi bot hỏi lại sổ nào) đã lên `hao` rồi mới thấy nó đọc nợ nhầm khách: "907 tháng 10 nợ bao nhiêu"
hỏng → "907" → bot hỏi sổ nào → "954" → bot hỏi sổ nào → "chuối" thì bot trả nợ tháng 10 của 907. Phiên review PR 1197 tìm ra; từ lúc lên tới lúc tìm ra chưa có người dùng nào hỏi
như vậy. Claude thử chặn bằng cách so chữ xem người hỏi đã sang khách khác chưa, phiên review lại tìm ra tên nằm trong tên ("Kiệt", "Tuấn Kiệt"). Dừng vá, trả về như trước PR 1195:
bot hỏi lại sổ nào cũng là đã đáp. Phần nhắc lại mã người hỏi gõ giữ nguyên.

| Hỏi thử trên `hao` bằng model thật, chỉ đọc | PR 1195 | Sau khi bỏ |
| --- | --- | --- |
| Đổi sang khách khác, bot hỏi lại kết bằng "?" | 8 trong 8 lần đọc nợ của khách cũ | 0 trong 8 |
| Đổi sang khách khác, bot hỏi lại bằng danh sách | 0 trong 8 | 0 trong 8 |
| Câu hỏi tháng 11 hỏng, gõ thêm ngay "chuối" | không thử | 3 trong 3 lần đúng tháng 11 |
| Câu hỏi tháng 11 hỏng, bot hỏi sổ nào rồi mới gõ "chuối" | 4 trong 4 lần đúng tháng 11 | 3 trong 3 lần trả nợ hôm nay |

CÒN MỞ: dòng cuối bảng. Muốn nhớ tháng mà không nhầm khách thì bot phải ghi lại đang hỏi gì và đã đưa ra những sổ nào, không đoán lại từ chữ của lượt trước.

**Bổ sung 27/12/2026, hai chỗ bộ kiểm số không thấy số bịa** (thẻ v389, v408; luật "số phải có nguồn" giữ nguyên):

- Số đứng ngay sau dấu nháy đơn, dấu gạch dưới, dấu ba chấm (cả cụm số tiền nằm trong nháy) hay dính liền sau chữ (`nợ900 triệu`, chữ VND viết liền trước số) nay được kiểm như
  số thường. Số dính sau chữ là tiền hay mã thì xét chữ đứng TRƯỚC: chữ nói về tiền ("nợ", "hạn", "phí"…) thì kiểm khi có đơn vị, dấu nhóm hoặc từ 4 chữ số; chữ có dấu hay chữ Hán
  khác thì kiểm khi có đơn vị hoặc dấu nhóm; còn lại là mã ("T10", "KH402", số cont), chỉ kiểm khi có dấu nhóm, hoặc mã chữ thường kèm "triệu", "tỷ". Chữ đứng sau không đủ để xét: bỏ
  dấu thì "Đồng Nai", "đóng hàng", "ngân hàng" giống "đồng", "ngàn".
- Số dính liền sau chữ chỉ được thấy khi kiểm câu trả lời, nơi thấy số là để chặn. Phiếu thu nháp đọc số người hỏi gõ bằng cùng bộ đọc nhưng bỏ các số đó (`glued=False`), vì ở đó
  thấy một số là cho phép soạn phiếu với số đó. Mã khách đứng trước cách một dấu cách ("hth907 500tr") thì không gộp vào số tiền ở cả hai nơi.
- Điểm khớp tên của `tim_khach` (`score`) không còn là "số có trong sổ" (`loai_truong.NOT_FIGURES`): trước đó có điểm khớp 50 thì "còn nợ 50" đi qua.
- Chạy lại chỉ đọc trên `hao`, 1.616 câu còn lưu (1.202 là bản nháp Hermes): ý đầu không làm câu nào có thêm hay mất số bị soi, nên chưa thấy lỗi đó xảy ra thật và không câu cũ
  nào bị chặn oan vì nó. Ý điểm khớp tên chỉ có test, chưa đo trên câu cũ.

- [ ] Kiểm lại 2027-01-08: đếm trong nhật ký bot trên `hao` các câu `not_sure` có `unknown_number` từ 25/12/2026 (trước đó 9 câu trong tháng 12), và
  đọc các câu ngay sau lượt hỏng xem bot có trả lời lẫn sang câu cũ không.

### Tìm không ra tên thì không đọc số của khách khác — ĐÃ CHỐT 25/12/2026

Claude báo chỗ còn hở ở mục [Tìm không ra tên thì hỏi lại](#tìm-không-ra-tên-thì-hỏi-lại-mã-kèm-mặt-hàng-là-một-tên--đã-chốt-25122026): model không mở được sổ tự chọn, nhưng vẫn lấy
được số của khách đó ngay trong danh sách nợ. Đề xuất: tìm tên không ra thì giữ lại số của khách khác, trừ câu hỏi về nhiều khách. Người dùng: **"Fix both"** (lỗi này
và bộ kiểm số chặn mã người hỏi gõ, đã sửa ở điểm 1 mục ngay trên). Cách làm là của Claude.

Ba bản đầu bị phiên review riêng chặn, mỗi lần vì một câu mà luật đọc chữ chưa nghĩ tới. Claude dừng vá, trình người dùng ngày 26/12/2026: bỏ hai lối tắt là nguồn của
các lỗi đó (mở sổ vì câu hỏi có tên nó; vẫn dùng số cả công ty khi còn tên chưa rõ), đổi lại câu hỏi gộp thì bot hỏi tên trước rồi mới nói tổng công ty. Người dùng:
**"Remove both"**. Bản thứ tư còn giữ một ngoại lệ là chuyến của số cont người hỏi gõ, và phiên review chặn đúng ở đó; ngoại lệ ấy cũng bỏ. Bản thứ năm còn giữ tiền
của tài xế và bị chặn vì tên khách ghép từ hai tài xế (hay trùng một bãi hạ) thì được coi là đã tra ra; nay cũng đóng. Luật hiện hành:

1. **Sổ chỉ mở khi lần tìm ra chắc, hay người hỏi gõ mã sổ** (`BookGate`). Tên sổ có trong câu hỏi không đủ: chỉ có sổ Tuấn dừa mà hỏi "Tuấn chuối", "Tuấn Kiệt" là hỏi
   khách khác; "bao nhiêu" có chữ BAO, "công nợ" có chữ CONG. Model thêm chữ hay đưa cả "anh Tuấn" thì bot hỏi lại một lần. Tìm "Tuấn" ra chắc mà "Tuấn Kiệt" thì
   không, thì sổ TUAN cũng chưa chắc, tìm trước hay sau đều vậy. Mã sổ là "sổ 7", không phải "phiếu số 7".
2. **Còn một tên khách chưa rõ thì chỉ dùng số của sổ đã chắc** (`BookGate.keep`). Kết quả khác đóng nguyên cả kết quả, kể cả số tổng của công ty, kết quả tra trước lần tìm đó và
   phép tính từ chúng. Không bỏ từng dòng: bỏ dòng thì dòng còn lại dồn lên, màn trỏ "dòng đầu" hiện số của khách khác, màn đã ghim thì tra lại đủ mọi khách. Giữ: các sổ để
   hỏi lại, ai làm gì, tài liệu, việc làm web, ảnh người hỏi gửi. Chuyến của số cont người hỏi gõ cũng đóng: "1907" vừa là mã khách vừa nằm trong số cont của khách
   khác. Tiền của tài xế cũng đóng. Hỏi số cont, hỏi tài xế mà không kèm tên khách lạ thì trả lời như cũ. Công cụ thêm sau này mặc định đóng (`cong_chon_so.OPEN`).
3. **Phiếu thu nháp, màn, nút mở làm trước lần tìm đó** được soát lại lúc gửi (`model.still_open`): chỉ còn của sổ đã chắc, và màn không mang tên chưa rõ.
4. **Câu hỏi về nhiều khách không đóng** ("khách nào", "top 5", "ai còn nợ"…), khi đủ hai điều: tên model tìm nằm trong một danh sách đã tra ở câu đó, và người
   hỏi không gõ tên ấy, kể cả gõ gần đúng. "Lần trả gần nhất", "ai phụ trách khách X" vẫn là hỏi một khách. "Khách nào nợ nhiều hơn 907 chuối" thì đóng: chưa
   biết 907 là ai thì chưa so được.
5. **Chữ nào là tên khách: một luật chung (`ten_khach.py`).** Bỏ hết lời hỏi, mặt hàng, cảng/bộ mà còn thừa chữ thì chữ đó là tên. So có dấu khi người hỏi gõ có
   dấu, và chữ dễ nhầm chỉ tính trong cả cụm: "tuần này", "nhiều nhất" là lời hỏi, còn Tuấn, "tuan", Nhật là tên. Không chắc thì coi là tên: đoán thừa thì bot
   hỏi lại, đoán thiếu thì bot đưa số của khách khác.
6. **Câu vừa có khách đã rõ vừa có tên chưa ra** thì tên đứng gần mỗi số tiền nhất phải là tên khách đã rõ, và câu phải nhắc tới tên chưa ra hay nói còn tên chưa thấy sổ (`ten_chua_ra.py`). "KHACH B còn nợ
   5 triệu. SAO có 2 sổ: …, bạn hỏi sổ nào?" là đúng; "SAO và KHACH B nợ 5 triệu", "Không thấy SAO. Còn nợ 5 triệu" thì không. Chỉ nhận chỗ đã rõ, không đoán số đó của ai.
   Sai thì trả lại model một lần, vẫn sai thì "Chưa chắc số này". Số trong ảnh được đứng cạnh tên có ở đó, trừ khi câu nói người đó còn nợ số ấy.
   Câu nói về nợ mà không có số ("SAO đã trả hết", "SAO cũng vậy") cũng vậy, kể cả khi câu sau có hỏi lại. "Chưa rõ SAO nợ bao nhiêu", "không có SAO" thì đúng; "SAO không có nợ" thì không.
7. **Kết quả đã đóng không phải là "không có ai":** màn có sẵn (`man_co_san`) nói chưa dùng được và hỏi tên, không nói "không khách nào lỡ hẹn".
8. **Kết quả đọc ảnh giữ cho câu sau** (`man_truoc.keep`), dù các kết quả khác đã đóng: ảnh không lưu, bỏ đi thì người hỏi phải gửi lại ảnh.

Đo trên `hao` ngày 26/12/2026 trước khi merge, mã của nhánh, chỉ đọc, không gửi ai:

| Phép đo | Kết quả |
| --- | --- |
| Hỏi tên từng sổ (263 sổ) kèm một mặt hàng sổ đó không có | Bản trước mở sổ ở 215 câu; nay không câu nào mở nhầm |
| Gõ tên trơn, và tên kèm mặt hàng, cảng/bộ, cả 263 sổ (526 câu) | 465 câu ra thẳng, bản trước 470. Năm câu nay hỏi lại một lần vì còn sổ khác cũng có đủ chữ đó, hay nhãn sổ lặp mặt hàng |
| Sáu kiểu hỏi nợ, cả 263 sổ (1.578 câu), so với `main` | 18 câu của năm sổ nay hỏi lại một lần (tên có đủ trong một sổ khác, hay có chữ "dua" gõ không dấu); không câu nào mở thêm |
| Hỏi một mã không có rồi gọi từng công cụ nhiều khách | Không kết quả nào còn ô tiền |
| Chạy lại 1.194 câu Hermes còn lưu, 185 câu có tìm khách | 69 câu còn tên chưa rõ. Không câu nào mất số tổng công ty; một câu không chạy lại được vì mã trang danh sách đã hết hạn |
| Bộ kiểm chạy trên 69 câu trả lời đã lưu của các câu đó | 66 câu qua, 3 câu trích kết quả nay đã đóng nên bot sẽ hỏi lại |
| Trong 1.194 câu đó, câu tra số cont | 34 câu, không câu nào có tìm khách. Không lần tìm khách nào (238) là số cont hay năm |
| Trong 1.194 câu đó, câu tra đội xe | 5 câu, một câu có tìm khách và không trích tiền. Hỏi thử năm câu về tài xế bằng model thật: bốn câu tra thẳng đội xe, một câu tìm nhầm chữ rồi hỏi lại |
| Hỏi thử tám câu bằng model thật | Sai mặt hàng, "anh X", tên có hai sổ: hỏi lại. Hỏi gộp tổng công ty: hỏi tên trước. Tổng nợ, khách nợ nhiều nhất: trả lời như cũ. Hai khách, một tên lạ: nợ của khách đã rõ và hỏi tên kia |

Các lỗi phiên review và máy đọc riêng trên PR tìm ra, nay đều có test: tên người bỏ dấu trùng chữ thường gặp (Tuấn, Thắng, Nhật, Bảo); câu có chữ "nhất" bị coi là hỏi nhiều khách; sổ đã
chắc bị đóng vì một lần tìm sau gợi ý lại nó; `[[ke]]` in lại cả danh sách; tên dài hơn một sổ có thật; mặt hàng khác; màn đã ghim và màn dựng trước lần tìm.

Tên khách trùng chữ thường gặp ("nợ Cao", "khách Mới") thì bot hỏi lại một lần; chưa sổ nào có tên như vậy. "Khách VIP", "miền tây" cũng được coi là tên nên bot hỏi lại.

Còn lại: model chỉ tìm "Tuấn" mà bỏ "Kiệt" thì cổng không biết còn thiếu một chữ (có từ trước, tách thành việc riêng). `viec_da_lam` vẫn nói ai ghi sổ khách nào, không có số tiền. Cổng chỉ
chạy khi model gọi `tim_khach`: model bỏ qua bước đó, hay chỉ tìm mặt hàng mà bỏ tên, thì chỉ có lời dặn giữ. Trong 490 câu đã lưu mở danh sách mà không tìm tên, chỉ hai câu
nêu một khách, và cả hai có sẵn mã sổ.

**Bổ sung 27/12/2026, model tìm nửa tên thì bot tìm đủ tên** (thẻ v392; tên giả):

- Hỏi "Tuấn Kiệt" mà model chỉ tìm "Tuấn" thì bot tìm đủ "Tuấn Kiệt" (`ten_bo_sot.py`), không ra sổ nào chắc thì hỏi lại. Chữ đứng sát tên tính là tên khi viết hoa giữa câu,
  hay khi câu gõ thường còn không quá hai chữ lạ. Chạy lại chỉ đọc 101 lần tìm ra chắc đã lưu trên `hao`: không lần nào bị hỏi thừa.
- "Minh" không phải "mình", "Anh" đứng sau tên là tên, chữ nằm giữa tên và mặt hàng cũng là tên ("Tuấn Kiệt dừa"), "Tuấn/Hiếu" là hai khách. Chữ của tên có thêm chỗ khác trong câu mà ở đó
  chỉ là lời hỏi ("Bảo Ngọc nợ bao nhiêu") thì tính đúng chỗ của tên (`ten_khach.rest_at`). "Dạ", "ừ", "ok", "vâng" đứng cạnh tên không phải tên.
- Tên nick bot được nhắc ("@Trợ Lý Tuấn còn nợ"), kể cả trong chú thích ảnh, bị bỏ khỏi câu hỏi trước khi tra; bộ lọc nhóm vẫn đọc nguyên tin.
- Chưa hết: câu gõ không dấu mà chữ của tên trùng lời hỏi ("gia tuan", "gia bao") thì vẫn đọc là lời hỏi.
- Tách riêng (thẻ v410): bot vừa hỏi "sổ nào" mà người hỏi đáp gọn "chuối" thì model vẫn có lúc dùng mã sổ của khách hỏi trước đó.

**Bổ sung 27/12/2026, tên khớp nhiều sổ thì máy đưa danh sách đánh số** (thẻ v410; người dùng chọn bản phác "Numbered list"; tên giả):

- Model chỉ tìm khách mà chưa chắc sổ, chưa đọc số nào: câu "sổ nào?" do máy viết (`chon_danh_sach.py`), đánh số từng sổ kèm mặt hàng, cảng/bộ; câu model viết bị bỏ. Ngữ cảnh trước đó của cuộc cũng bỏ, nên mã sổ của
  khách hỏi trước không còn để model mượn.
- Câu kế của chính người đó là một số ("1", "số 2", "sổ 2" đều là dòng trong danh sách): máy hỏi lại câu đầu cho sổ đã chọn, tên đã gõ thay bằng tên sổ đó ("mau lin còn nợ" thành "MAU LINH còn nợ (sổ 7)"), các lượt trước giữ lại nhưng bỏ mã sổ.
- **Máy chỉ tự làm theo số.** Chữ ("chuối", "bỏ", "đúng", tên khách) không tự mở sổ (phiên review PR 1209: chữ mất dấu trùng nhau, "bỏ" mở sổ đường bộ, tên khách khác mở sổ đang hiện): là câu mới cho model, ngữ cảnh chỉ còn lượt hỏi sổ nào.
- Danh sách chỉ dùng cho tin ngay sau nó của người đó, kể cả tin ảnh, trong 2 giờ; "câu mới" bỏ luôn. Trích một tin khác, hay số gõ trước khi danh sách hiện ra, thì không coi là chọn. Trong nhóm mỗi người một danh sách; số người đó gõ không qua bộ lọc tin nhóm, tin khác của họ thì bỏ danh sách.
- Còn tên khách chưa rõ thì mã sổ trong các lượt trước của người hỏi bị xóa (nhóm: chỉ lượt của người đó), tên và tháng giữ nguyên.
- Cổng chọn sổ (F2) không đổi. Bản từng cho "(sổ N)" giải quyết tên tìm đầu tiên bị phiên review bỏ: nợ của một khách nằm dưới tên khách khác.
- Đã đọc số trong cùng lượt thì giữ nguyên câu model viết. Danh sách chỉ có ở Zalo và WeChat.
- [ ] Kiểm lại 2027-01-10: đếm trong nhật ký bot Zalo và WeChat các dòng có `ds` là `hoi` (đưa danh sách), `chon` (chọn được) và `bo` (đáp câu khác); `bo` nhiều hơn `chon` thì cách nhận câu chọn quá chặt.

