# Bot hỏi đáp công nợ qua WeChat

Quyết định: [`WECHAT-BOT-01`](../docs/decisions/wechat-bot-01.md). Cài và vận hành: [runbook](../docs/v7-deploy-runbook.md#bot-wechat-hỏi-đáp-wechat-bot-01--unit-v7-wechat-bot-và-v7-wechat-kenh).

## Luồng

Người dùng nhắn chữ cho bot trong WeChat. Bot không chào, tra sổ rồi trả lời chừng 10–20 giây sau, tối đa 3 câu như trên Zalo; danh sách tới 30 mục thì kể hết, dài hơn thì 10 mục đầu; xin đủ thì tối đa 40 dòng. Nhắn "sai …" trong 30 phút sau câu trả lời là báo sai. Người hỏi gửi ảnh, giọng nói hay tệp thì nhận một câu cố định nói bot chỉ đọc chữ. Người ngoài danh sách không được trả lời.

Câu trả lời là danh sách từ 3 khách nợ trở lên thì bot gửi một, hai câu tóm tắt, rồi một ảnh bảng (xem [Ảnh bảng](#ảnh-bảng)).

## Cấu trúc

| Phần | Ở đâu | Ghi chú |
| --- | --- | --- |
| Kênh `v7-wechat-kenh` | `tools/zalo_bot/kenh_wechat/` | Lấy tin và gửi tin qua iLink. Dùng lại cầu nối socket, khuôn dòng và lần thử chặn mạng của kênh Zalo |
| Bộ não `v7-wechat-bot` | `tools/v7_zalo_bot.py` | Bản chạy thứ hai của bộ não bot Zalo, cùng một code; đường dẫn và hạn mức đặt bằng biến môi trường |
| Ảnh bảng | `tools/zalo_bot/anh_bang.py`, `ve_bang.py` | Dựng bảng từ kết quả tra, vẽ PNG bằng Pillow và hai phông Noto Sans có sẵn trên `hao` |

Kênh không có mã bên thứ ba nên chạy thẳng từ bản phát hành và tự chạy lại khi `current` đổi, khác kênh Zalo phải ghim tay.

## Luật của kênh

- **Mỗi người một bot:** ai muốn hỏi thì quét QR một lần bằng nick của mình và có bot riêng. Kênh giữ mỗi bot một file (`account.json`, `account-2.json`…) và một vòng lấy tin riêng, nên một bot hỏng hay đang chờ quét không chặn người khác. Câu trả lời đi qua đúng bot người đó đang nhắn.
- **Quét lại:** mã người quét (`owner`) không đổi giữa các bot của cùng một nick (so bot này với bot của Hermes, 15/12/2026). Người đã có bot quét lại thì bot mới thay bot cũ trong cùng file, không phải khai lại `users.json`.
- **Mã người:** iLink trả `<mã>@im.wechat`, giao thức kênh không nhận `@` nên đổi thành `:`. Đổi ngược được, không cần bảng nhớ.
- **Lấy tin:** mỗi lượt chờ 14 giây. Không có tin thì máy chủ Tencent cắt ở khoảng 15 giây bằng HTTP 524 (đo 15/12/2026), là bình thường. Mốc đọc chỉ lưu sau khi đã chuyển tin cho bộ não; tin lặp do bộ não chống trùng.
- **Gửi tin:** lần lượt từng tin trong một cuộc, kèm `context_token` của tin mới nhất. iLink từ chối (`-2`) thì thử lại một lần không kèm token. Quá giờ hay đứt mạng thì không gửi lại, vì không biết tin đã tới chưa.
- **Phiên:** mã `-14` là hết phiên: bot đó cần quét QR lại; kênh giữ tài khoản cũ, 10 phút thử lại một lần. Quét QR xong mới thay tài khoản.
- **Trạng thái:** bộ não chỉ có một trạng thái kênh. Còn một bot nhận tin là `online`, kèm mã lỗi của bot đang hỏng nếu có. Bot nào hỏng thì xem nhật ký kênh, ghi theo tên file tài khoản.
- **Token** chỉ gửi tới `https://*.weixin.qq.com` và `https://*.wechat.com` (nick quốc tế được chuyển sang `ilinkai.wechat.com`). Nhật ký không có chữ tin, mã người hay token.

## Ảnh bảng

Quyết định: `WECHAT-BOT-01` mục 7.

1. Kênh khai `gui_anh: true` trong dòng `hello`. Bộ não chỉ bật ảnh khi kênh khai vậy và máy có Pillow cùng hai phông chữ; thiếu thì mọi câu trả lời bằng chữ như trước. Kênh Zalo chưa khai nên không đổi gì.
2. Khi bật, lời dặn của câu hỏi có thêm đoạn `anh_bang.LINE`: danh sách từ 3 khách nợ thì tra `danh_sach_khach`, viết tóm tắt và thêm dòng cuối `[[bang t1]]` (`[[bang t1 5]]` khi người hỏi xin đúng 5 khách; "ai nợ nhiều nhất" thì 10; `[[bang t1 | no_vnd>500000000]]` khi hỏi theo mức tiền: bảng, tổng và tên bảng theo đúng các khách hợp mức). Câu hỏi số đếm, tổng tiền hay một khách thì không có dòng đó. Bot bỏ dòng đó trước khi kiểm số; nó trỏ sai chỗ thì bản nháp bị trả lại như khi sai số.
3. Dòng của bảng lấy từ kết quả tra đã giữ trong bộ nhớ 10 phút (`phan_trang`), nên model chỉ xem 10 khách mà ảnh vẫn đủ. Tối đa 30 khách; còn nữa thì ảnh ghi "Hiện 30 trong 34 khách".
4. Ảnh theo đúng màn Tổng quan ở khổ điện thoại (người dùng yêu cầu 15/12/2026 sau khi xem mẫu đầu): cùng màu, cỡ chữ, thứ tự cột và cách viết số. Màu lấy từ `preview/dashboard-v7.css`, có test so; đổi bố cục hay cỡ chữ ở file đó thì sửa `ve_bang.py` cùng PR. Từ trên xuống:
   - thanh tên: tên danh sách, giờ lấy số, cách xếp;
   - dải tổng của **mọi** khách khớp, không chỉ khách trong ảnh: số đang hỏi, số khách, thanh và năm ô theo hạn trả. Năm ô không cộng ra đúng tổng nợ thì bỏ cả phần hạn trả;
   - bảng khách: số thứ tự, chấm mức rủi ro, tên, số đang hỏi, Còn nợ; cột đang xếp gạch chân.

| Câu hỏi về | Cột số đang hỏi |
| --- | --- |
| trễ N tháng (`tre_thang`) | Đã trễ |
| trễ lâu (`loc=tre_lau`) | Trễ từ 3 tháng |
| lâu chưa trả (`xep=lau_chua_tra`) | Trả gần nhất, viên màu theo ngưỡng của Tổng quan |
| nợ cũ nhất (`xep=no_cu`) | Nợ từ tháng |
| còn lại | Quá hạn |

5. Tiền viết gọn như Tổng quan ("1,17 tỷ", "915,4 triệu"). Câu hỏi xin số chính xác (`zalo_chu.wants_exact`) thì bảng ghi đủ từng đồng. Phông là Noto Sans: Segoe UI của web là phông của Windows, không cài lên `hao` được.
6. Bộ não gửi ảnh cho kênh bằng `{"v":1,"type":"send_image","ref","thread_id","du_lieu":"<base64 PNG>"}`, tính vào nhịp 6 tin mỗi phút. Kênh mã hóa AES-128-ECB, xin chỗ bằng `getuploadurl`, tải lên CDN của WeChat rồi gửi `image_item`. Ảnh không ghi đĩa ở cả hai phía.
7. Vẽ lỗi, hết nhịp, kênh báo lỗi hay sau 60 giây chưa báo đã gửi: bot gửi danh sách bằng chữ, tối đa 10 khách. Nhật ký hỏi đáp có khóa `anh_bang`: `ok` hay mã lỗi.
8. Ngữ cảnh câu sau có tên khách theo thứ tự trong ảnh, để hiểu "khách thứ hai".

Chưa có ảnh: khách trả dư, container, phiếu thu, so sánh hai khách.

## Tin "Có gì mới"

Quyết định: `WECHAT-BOT-01` mục 11. Code: `tools/zalo_bot/co_gi_moi.py`; chữ: `tools/zalo_bot/co-gi-moi.txt`.

1. Bot trả lời xong một câu trong chat riêng WeChat thì gửi thêm bản tin nếu người đó chưa nhận. Câu trả lời hỏng, chưa chắc, câu cố định, hay danh sách sổ đánh số chờ người hỏi chọn thì chưa gửi, để câu sau.
2. File chữ gửi nguyên văn, WeChat không có chữ đậm. Dòng hai là ngày `dd/mm/yyyy`, cũng là mã của bản tin: sửa lỗi chính tả mà giữ ngày thì không ai nhận lại. Ngày chưa tới hay đã quá 30 ngày thì không gửi.
3. Ai đã nhận ghi ở `<state_dir>/co-gi-moi.json`, nên bot chạy lại (mỗi lần lên bản mới) không gửi lại.
4. Kênh báo chắc chắn chưa gửi (`refused`, `no_thread`, `session_expired`, `ilink_error`) thì gửi lại sau câu trả lời kế tiếp. Quá giờ hay đứt mạng thì coi như đã nhận, để không gửi hai lần.
5. Đếm riêng (`co_gi_moi`, `co_gi_moi_loi`), không tính vào `sent_failed`: máy canh báo email theo số đó khi câu trả lời không tới. Không gọi model, không tốn tiền; tính vào nhịp 6 tin mỗi phút.

**Ra bản mới:** tính năng đã chạy trên web rồi mới viết. Đối chiếu tên nút, chỗ bấm với màn thật, đưa người dùng duyệt chữ, rồi thay cả nội dung `co-gi-moi.txt` với ngày mới trong một PR.

## Tiêu chí xong

1. Người trong danh sách hỏi nợ một khách, số trả lời khớp web.
2. Người ngoài danh sách nhắn thì không có trả lời.
3. Khởi động lại kênh và bộ não, câu hỏi sau vẫn được trả lời một lần.
4. Bot Zalo, ô chat web và Hermes Telegram chạy như trước.
5. Nhiều người (từ 16/12/2026 nối bằng [trang Bot WeChat](noi-wechat.md)): người thứ hai quét QR và được trả lời qua bot của mình theo quyền login của mình; trong lúc đó và sau đó bot của người thứ nhất vẫn trả lời.
6. Hỏi danh sách khách trễ nợ thì nhận một câu tóm tắt và một ảnh bảng, số trong ảnh khớp Tổng quan; hỏi một con số thì không có ảnh.
7. Có bản tin mới: hỏi một câu thì nhận câu trả lời rồi bản tin, hỏi câu nữa thì không có bản tin.

Test tự động: `tools/zalo_bot/kenh_wechat/test-kenh-wechat.js` (mạng giả), `tests/test_zalo_bot_anh_bang.py`, `tests/test_zalo_bot_co_gi_moi.py`. Các tiêu chí trên kiểm trên `hao`, ghi trong nhật ký triển khai.
