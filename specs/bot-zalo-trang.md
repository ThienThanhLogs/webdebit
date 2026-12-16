# Trang Bot Zalo: tình trạng, cuộc trò chuyện, nhắn qua bot (ZALO-BOT-01)

Trạng thái: **ĐÃ CHỐT hướng làm** 11/12/2026. Người dùng hỏi có thể dựng một màn kiểu dashboard của bot techies-bcm, có phần nhắn
qua bot không; Claude đề xuất trang "Bot Zalo" chỉ cho quản lý, ô nhắn chỉ gửi tới người và nhóm trong danh sách của bot; người dùng
trả lời "Làm theo đề xuất" (chat). Quyết định ở [`ZALO-BOT-01`](../docs/decisions/zalo-bot-01.md#trang-bot-zalo-và-nhắn-từ-web--đã-chốt-11122026).
Khuôn API, socket, cách lưu dưới đây là ĐỀ XUẤT của Claude. Bộ não, kênh, danh sách người hỏi là của [`zalo-bot.md`](zalo-bot.md).

Mẫu tham khảo: trang Messages của techies-bcm (chọn người, nhắn thay bot, hộp thư kiểu app chat, ô trả lời). Khác ở chỗ Zalo không
có đường chính thức đọc lại lịch sử chat, nên trang chỉ có những tin đi qua bot.

## Người dùng và luồng

Người thao tác: quản lý (QUYEN-01). Người dùng thường không thấy mục menu, mở thẳng đường dẫn thì nhận trang "chỉ dành cho quản lý".

1. Mở **Bot Zalo** ở nhóm Quản trị trên menu. Trang có ba phần: tình trạng ở đầu, danh sách cuộc trò chuyện bên trái, cuộc đang mở
   bên phải.
2. **Tình trạng:** kênh Zalo (đang chạy, đang nối, cần quét QR, bị phiên khác đá, chưa chặn mạng, mất kết nối), bản kênh, tin cuối
   lúc; bộ não bật hay tắt; hôm nay: số tin tới, số câu trả lời được, số câu không chắc hay lỗi, tiền đã dùng trên trần ngày.
3. **Trò chuyện:** mỗi người trong mục `users` (chat riêng) và mỗi nhóm trong mục `groups` một dòng: tên, loại (riêng/nhóm),
   tin cuối lúc nào. Tên người là tên Zalo trong tin gần nhất người đó gửi; tên nhóm do kênh hỏi Zalo khi kênh vào trạng thái chạy.
   Chưa có tên thì hiện "Chat riêng" hay "Nhóm" kèm bốn số cuối mã. Cuộc mới có tin lên đầu.
4. **Mở một cuộc:** tối đa 50 tin gần nhất, cũ trên mới dưới: tin người nhắn (tên, giờ, chữ; sticker, file hiện "[sticker]",
   "[file]"), câu bot trả lời, tin quản lý gửi từ web (ghi tên ngắn người gửi). Trang tự đọc lại mỗi 8 giây khi tab đang mở.
   **Ảnh** (từ 11/12/2026, [`ZALO-BOT-01`](../docs/decisions/zalo-bot-01.md#lưu-ảnh-trên-hao-hiện-trên-trang-bot-zalo--đã-chốt-11122026)):
   ảnh nhỏ trong khung tin (ô 200×200, ảnh hiện trọn, chỉ tải khi cuộn tới), chú thích ở dưới; bấm thì xem lớn trong hộp phủ, đóng
   bằng Esc, bấm ra ngoài hay nút Đóng. Ảnh chưa tải xong: "[đang tải ảnh…]"; kênh tải lỗi lúc tin tới: "[ảnh không tải được]"; file
   không còn (quá 90 ngày): "[ảnh đã quá hạn]" (tin chưa quá 90 ngày mà mất file, như bộ não chạy lại giữa lúc tải: "[ảnh không
   tải được]"); tin ảnh trước bản này (chưa lưu): "[ảnh]". Mất mạng lúc tải ảnh nhỏ: "Chưa tải được
   ảnh. Bấm để thử lại."
5. **Nhắn:** ô chữ dưới cuộc đang mở, tối đa 2000 ký tự, nút Gửi (Ctrl+Enter cũng gửi). Bấm Gửi thì nút khóa tới khi có kết quả:
   - đã gửi: tin hiện trong cuộc, ô chữ trống;
   - không gửi được: giữ chữ trong ô, câu báo theo lý do (kênh không chạy, Zalo báo lỗi, quá 6 tin một phút ở cuộc này, cuộc không
     còn trong danh sách).
   Người nhận trả lời thì bot trả lời như mọi tin (chat riêng: người trong danh sách; nhóm: tin bot nhận ra là liên quan, [`ZALO-BOT-01`](../docs/decisions/zalo-bot-01.md#nhóm-bot-tự-nhận-ra-tin-liên-quan-đọc-ảnh-trên-zalo--đã-chốt-11122026)).

Bị chặn: không phải quản lý (403); bộ não không chạy (trang báo "Bot Zalo chưa chạy", không có danh sách); cuộc không có trong danh
sách; kênh không ở trạng thái chạy (không gửi, vẫn xem được).

## Tab Nhóm Zalo

Thêm 11/12/2026 ([`ZALO-BOT-01`](../docs/decisions/zalo-bot-01.md#chọn-nhóm-trên-trang--đã-chốt-11122026), người dùng chọn
"Bật/tắt ngay trên trang"). Kênh chạy bằng nick làm việc, nick ở nhiều nhóm có khách, nên bật nhầm một nhóm là lộ số cho khách.

1. Khung trái có tab **Trò chuyện** (như trên) và **Nhóm Zalo**. Mở tab Nhóm Zalo thì trang mới hỏi danh sách nhóm.
2. **Danh sách nhóm:** mọi nhóm nick đang ở: tên, số thành viên, nhãn "Bot bật" ở nhóm bot đang trả lời; nhóm bot đang trả lời lên
   đầu, còn lại theo tên (bỏ dấu). Ô tìm theo tên, không phân biệt dấu và hoa thường. Dòng dưới: số nhóm bot đang trả lời, giờ lấy
   danh sách từ Zalo. Trang đọc lại mỗi 30 giây khi tab đang mở; bộ não hỏi lại Zalo khi danh sách cũ hơn 5 phút.
3. **Chọn một nhóm** (khung phải): bot có đang trả lời không, ai bật lúc nào; lịch sử bật/tắt 20 lần gần nhất của mọi nhóm.
   - Nhóm chưa bật: khung cảnh báo "Ai trong nhóm này cũng hỏi được công nợ, tiền thu của mọi khách… Chỉ bật cho nhóm nội bộ", ô
     "Gõ đúng tên nhóm để xác nhận" và nút **Bật bot cho nhóm này**, khóa tới khi chữ gõ (bỏ khoảng trắng hai đầu) trùng từng chữ tên
     nhóm. Bộ não so lại với tên Zalo trả; sai thì 409 `TEN_NHOM_SAI`, giữ chữ đã gõ.
   - Nhóm đã bật: nút **Tắt bot cho nhóm này**, bấm một lần (tắt là chiều an toàn).
   - Nhóm trong mục `groups` của file cấu hình: "bật trong cấu hình máy chủ", không có nút tắt.
   - Nick đã rời nhóm hay Zalo không trả tên: không bật được; nhóm đang bật mà nick đã rời vẫn hiện để tắt.
4. Bật xong: bot trả lời nhóm đó ngay (không khởi động lại), nhóm hiện trong tab Trò chuyện; lịch sử có dòng mới. Mất mạng lúc
   bấm thì báo "chưa rõ đã đổi chưa", không mời bấm lại ngay.

Dữ liệu: danh sách nhóm do kênh 0.4.0 lấy (`getAllGroups` rồi `getGroupInfo` theo lô 50, tối đa 500 nhóm), bộ não giữ lượt mới nhất
trong bộ nhớ. Nhóm bật từ trang ở `/srv/v7/zalo-bot/nhom-bat.json` (0600, file hỏng thì coi như chưa bật nhóm nào), gộp với mục
`groups` của cấu hình. Tên nhóm không ghi ra đĩa hay nhật ký: nhật ký chỉ ghi `nhom_bat`/`nhom_tat`, mã nhóm, login.

## Tab Cần xem

Thêm 16/12/2026 ([`ZALO-BOT-01`](../docs/decisions/zalo-bot-01.md#câu-cần-xem--đã-chốt-16122026)). Việc cần làm: biết bot hỏng ở câu nào mà
không chờ người hỏi nhắn cho quản lý. Người đọc chính là Claude lúc sửa bot (bằng lệnh); quản lý mở tab để biết bot đã đủ ổn chưa.

1. Nhãn tab có số câu chưa xử lý ngay khi mở trang. Mở tab: câu 14 ngày gần đây, theo ngày, mới trước; mỗi câu một dòng: chữ hỏi, giờ,
   cổng (Zalo, WeChat, Hỏi đáp), lý do mạnh nhất. Câu đã xử lý xếp cuối, kèm ghi chú (số PR). Đọc lại mỗi phút khi tab đang mở.
2. Bấm một câu: khung phải có đủ lý do, câu hỏi, câu bot trả lời, tin ngay sau đó của người hỏi. Chỉ xem. Đánh dấu đã xử lý bằng lệnh
   `python -B -m zalo_bot.cau_hong --xong <mã> --ghi-chu "#<PR>"` trên `hao` ([runbook](../docs/v7-deploy-runbook.md)).
3. **Dấu hiệu**, bằng luật chữ (`tools/zalo_bot/cau_hong.py`), không gọi model:

   | Lý do | Từ đâu |
   | --- | --- |
   | Người hỏi báo sai | dòng `flagged` của lượt đó |
   | Bot báo chưa chắc số | kết quả `not_sure`, `refused` |
   | Bot lỗi hoặc quá lâu | kết quả `error`, `too_slow`, `over_budget`, `late_queued`, `rate_limited`, `busy` |
   | Người hỏi chê | tin kế trong 10 phút, tới tin được bot trả lời: "kỳ vậy", "sai", "sao ko…", "không đúng", "kiểm tra lại"… |
   | Bot nhận đã trả lời sai | câu bot trả lời kế tiếp có "bạn nói đúng", "mình nhầm"… |
   | Bot chưa tra được hoặc kể thiếu | câu trả lời có "chưa tra được", "không thấy công cụ", "mới thấy 30", "còn 7 khách chưa kể" (trừ câu hỏi top, nhất) |
   | Phải hỏi lại | câu kế là câu vừa hỏi thêm bớt vài chữ |

4. Câu sai mà trơn tru và không ai chê thì không gom được; dòng dưới danh sách nói rõ điều đó.
5. **Riêng tư:** câu trên trang Hỏi đáp chỉ hiện của chính người đang xem, vì mỗi người chỉ thấy cuộc của mình
   ([`HOI-MAN-01`](../docs/decisions/hoi-man-01.md) mục 7). Câu Zalo, WeChat hiện cho mọi quản lý như tab Trò chuyện.

Dữ liệu: tính lại mỗi lần đọc từ nhật ký, hộp thư, cuộc hỏi web của bộ não Zalo và của bộ não WeChat (`/srv/v7/wechat-bot`, cùng user), không
có bảng hay file danh sách. `/srv/v7/zalo-bot/cau-hong.json` (0600) chỉ giữ mã câu đã xử lý, giờ, ghi chú; không có chữ câu hỏi.

## Nguồn dữ liệu

| Phần | Nguồn | Có sẵn | Thêm |
| --- | --- | --- | --- |
| Tình trạng kênh | `KenhView` của bộ não (dòng `hello`, `state` của kênh) | có | — |
| Số đếm hôm nay | `Counters` của bộ não (`status.json` cũng có) | có | — |
| Tiền hôm nay, trần | `Budget.today` | có | — |
| Danh sách cuộc | mục `users`, `groups` của `zalo-bot.json` | có | tên người, tên nhóm |
| Tên người gửi | `data.dName` trong tin zca-js | kênh chưa chuyển | khóa `from_name` ở dòng `message` |
| Tên nhóm | `getGroupInfo(groupId)` của zca-js, `gridInfoMap[id].name` | chưa | lệnh `group_name` bộ não → kênh |
| Tin trong cuộc | nhật ký hỏi đáp có chữ câu hỏi, không có câu trả lời | thiếu | hộp thư mỗi cuộc ở bộ não |
| Gửi | lệnh `send` của giao thức, kênh báo `sent` theo `ref` | có | bộ não chờ `sent` cho tin gửi từ web |

Tin của nhóm không có trong danh sách và của người lạ không vào hộp thư (như nhật ký hiện nay: chỉ mã nhóm hay id, không chữ).
Không có dữ liệu sổ nào mới: câu bot trả lời đã hiện trong Zalo của người hỏi và trong nhật ký Hỏi đáp web.

## Hộp thư ở bộ não

- Mỗi cuộc một file JSON Lines trong `/srv/v7/zalo-bot/hop-thu/` (thư mục 0700, file 0600 của bộ não). Tên file `u-<mã>` hay
  `g-<mã>`; mã Zalo không ra khỏi bộ não, trình duyệt chỉ thấy mã cuộc 16 hex (băm của loại và mã).
- Một dòng một tin: `{"luc": ms, "chieu": "vao"|"ra", "tu": "nguoi"|"bot"|"web", "ten": tên hay login ngắn, "loai": "text"|…,
  "chu": chữ hay null}`; tin ảnh có thêm `"anh": <mã ảnh 64 hex>` khi bộ não đã xin kênh tải để lưu. Giữ 90 ngày như nhật ký (Q6)
  và tối đa 500 tin mỗi cuộc; ghi thêm thì cắt phần cũ.
- Ảnh: `/srv/v7/zalo-bot/anh/<mã ảnh>.jpg|png|webp` (0700/0600), mã là sha256 của tên file hộp thư và mã tin Zalo, giữ 90 ngày, tổng
  tối đa 2 GB; cách tải và lưu ở [`zalo-bot.md`](zalo-bot.md) (Lưu ảnh cho trang Bot Zalo).
- Ghi khi: bộ não nhận tin của cuộc trong danh sách; bộ não gửi câu trả lời hay câu cố định; quản lý gửi từ web và kênh báo đã gửi.

## Giao tiếp

API (chỉ quản lý: thêm `/api/v7/bot-zalo` vào `ADMIN_API_PREFIXES`; bộ não không chạy thì 503 `BOT_ZALO_TAT`):

- `GET /api/v7/bot-zalo` → `{"tinh_trang": {"kenh": {"trang_thai", "ma", "ban", "tu_luc", "tin_cuoi"}, "bat": bool,
  "hom_nay": {"tin_toi", "tra_loi", "khong_chac", "loi", "tien_nano_usd", "tran_nano_usd"}}, "cuoc": [{"id", "loai": "rieng"|"nhom",
  "ten", "tin_cuoi"}]}`. Giờ là ms.
- `GET /api/v7/bot-zalo/cuoc?id=<16 hex>` → `{"cuoc": {"id", "loai", "ten", "tin": [{"luc", "chieu", "tu", "ten", "loai", "chu"}]}}`;
  không có cuộc: 404 `CUOC_KHONG_CO`. Tin ảnh đã lưu có thêm `"anh": {"ma": "<64 hex>", "tt": "co"|"dang_tai"|"loi"|"het"}`.
- `GET /api/v7/bot-zalo/anh?id=<16 hex>&ma=<64 hex>` → byte ảnh, `Content-Type` theo loại bộ não kiểm bằng byte đầu và API kiểm lại
  (JPEG, PNG, WebP), `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store` (trang giữ ảnh trong bộ nhớ, không để đĩa trình duyệt), CSP `sandbox`. Lỗi: 400 `ANH_SAI`
  (mã sai khuôn), 404 `ANH_KHONG_CO` (mã không thuộc cuộc đó, hay cuộc ngoài danh sách), 404 `ANH_HET` (file không còn, tải lỗi),
  503 như trên. Trang đọc ảnh bằng `fetch` rồi hiện bằng `blob:` (CSP của trang chỉ cho ảnh `'self'` và `blob:`).
- `POST /api/v7/bot-zalo/gui` `{"id": "<16 hex>", "chu": "…"}` → `{"da_gui": true, "cuoc": {…}}`. Lỗi: 400 `CHU_SAI` (rỗng, quá
  2000), 404 `CUOC_KHONG_CO`, 409 `KENH_KHONG_CHAY`, 429 `QUA_NHIP`, 502 `ZALO_LOI` (kênh báo không gửi được hay quá 15 giây không
  báo). API ghi login người gửi từ danh tính đã giải (ACCESS-01), không lấy từ thân yêu cầu.

- `GET /api/v7/bot-zalo/nhom` → `{"nhom": [{"id", "ten", "co_ten", "thanh_vien", "bat", "co_dinh", "roi_nhom", "bat_boi",
  "bat_luc"}], "lay_luc", "lich_su": [{"luc", "ai", "id", "ten", "bat"}]}`. `id` là mã cuộc 16 hex như tab Trò chuyện.
- `POST /api/v7/bot-zalo/nhom` `{"id", "bat": true, "ten": "<chữ gõ>"}` hay `{"id", "bat": false}` → như GET sau khi đổi. Lỗi: 400
  `NHOM_SAI`/`TEN_NHOM_SAI` (thân sai, chữ rỗng hay quá 200), 404 `NHOM_KHONG_CO` (nick không ở nhóm hay chưa có tên), 409
  `TEN_NHOM_SAI`, 409 `NHOM_CO_DINH`, 500 `NHOM_GHI_LOI`. Người bật là login API đã giải.

- `GET /api/v7/bot-zalo/cau-hong` → `{"cau": [{"id", "luc", "cong": "zalo"|"wechat"|"web", "loai": "rieng"|"nhom"|"web", "ai", "hoi", "dap",
  "ly_do": [...], "sau", "xong": {"luc", "ghi_chu"}|null}], "so_chua", "tu"}`: tối đa 100 câu, chưa xử lý trước; `so_chua` đếm cả câu không gửi
  hết. `hoi`, `sau` cắt 600 ký tự, `dap` cắt 1500. Không đọc được nhật ký: 500 `CAU_HONG_DOC_LOI`.

Socket kênh web của bộ não (`/run/v7-zalo-web/web.sock`, như HOI-WEB-01): `zalo_tong_quan`, `zalo_cuoc` `{id}`, `zalo_gui` `{id, chu}`,
`zalo_nhom`, `zalo_nhom_doi` `{id, bat[, ten]}`, `zalo_cau_hong`, `zalo_anh` `{id, ma}` (trả `loai`, `du_lieu` base64; `loi` là `khong_co` hay `het`),
mỗi dòng kèm `v`, `login`; trả một dòng cùng `type`, `ok`, `loi`. Riêng `zalo_anh`, API đọc tới trần cỡ ảnh (khoảng 2 MB) thay vì trần
chung của dòng trả lời.

Giao thức kênh ↔ bộ não (kênh 0.3.0, thiếu khóa thì như bản cũ):

- dòng `message` thêm `from_name` (tên Zalo người gửi, tối đa 100 ký tự, có thể null);
- bộ não → kênh `{"type": "group_name", "thread_id"}`, kênh → bộ não `{"type": "group_name", "thread_id", "name"}` (null khi Zalo
  không trả). Bộ não hỏi tên các nhóm trong danh sách mỗi khi kênh báo `online`.
- kênh 0.4.0: bộ não → kênh `{"type": "list_groups"}`; kênh → bộ não một hay nhiều dòng `{"type": "groups", "ok", "groups":
  [{"thread_id", "name", "members"}], "last"}`, tối đa 20 nhóm mỗi dòng (dòng dưới 16 KB), lấy lỗi thì một dòng `ok` false. Bộ não
  hỏi khi kênh báo `online` và khi trang đọc mà danh sách cũ hơn 5 phút. Kênh cũ bỏ lệnh lạ: tab Nhóm Zalo báo chưa lấy được.

## Ảnh chụp giao diện

Bản thử: `cong-no-web-handoff/preview/ban-thu-du-lieu/bot-zalo.js` (dữ liệu giả).

```json
{
  "page": "bot-zalo.html",
  "viewports": [[1280, 560], [1265, 560]],
  "states": [
    {"name": "1-tong-quan", "note": "mới mở trang: tình trạng và danh sách cuộc", "steps": [{"waitFor": "#chats .bz-conv >> nth=0"}]},
    {"name": "2-mo-nhom", "note": "mở nhóm, gõ dở một tin",
     "steps": [{"click": "#chats .bz-conv >> nth=0"}, {"waitFor": "#messages .bz-msg >> nth=0"}, {"fill": ["#text", "Mai 8 giờ họp nhé"]}]},
    {"name": "3-nhom-zalo", "note": "tab Nhóm Zalo, chọn nhóm chưa bật, gõ tên xác nhận",
     "steps": [{"waitFor": "#chats .bz-conv >> nth=0"}, {"click": "#tab-nhom"}, {"waitFor": "#groups .bz-conv >> nth=2"},
               {"click": "#groups .bz-conv >> nth=2"}, {"fill": ["#g-typed", "Đội xe nội bộ"]}]},
    {"name": "4-anh", "note": "chat riêng có ảnh: ảnh nhỏ, ảnh tải lỗi; bấm ảnh xem lớn",
     "steps": [{"click": "#chats .bz-conv:has-text(\"Chủ\")"}, {"waitFor": "#messages .bz-pic img"}, {"click": "#messages .bz-pic"},
               {"waitFor": "#pic-viewer[open] img"}]},
    {"name": "5-can-xem", "note": "tab Cần xem, mở câu đầu",
     "steps": [{"waitFor": "#chats .bz-conv >> nth=0"}, {"click": "#tab-hong"}, {"click": "#bad .bz-conv >> nth=0"}, {"waitFor": "#b-body .bz-msg >> nth=2"}]}
  ]
}
```

## Tiêu chí nghiệm thu

- [ ] Người dùng thường: không có mục menu; mở `/bot-zalo.html` và gọi `/api/v7/bot-zalo*` đều bị chặn (test).
- [ ] Tình trạng khớp `status.json` cùng lúc; kênh tắt thì trang nói rõ và nút Gửi khóa.
- [ ] Danh sách chỉ có người và nhóm trong danh sách; nhóm Test hiện đúng tên "Test" (kiểm trên `hao`, cũng là cách chắc chắn mã
  nhóm đã thêm là nhóm Test).
- [ ] Gửi từ web: tin tới đúng cuộc trên điện thoại, hiện trong cuộc trên trang, hộp thư ghi login người gửi; gửi lặp khi đang chờ
  không ra hai tin; kênh tắt thì báo, giữ chữ.
- [ ] Tin của nhóm ngoài danh sách không vào hộp thư (test).
- [ ] Ảnh: gửi một ảnh vào chat riêng (trên `hao`) thì trang hiện ảnh nhỏ trong vài giây, bấm xem lớn; ảnh của nhóm ngoài danh sách
  không có file (test); lượt bot đọc ảnh không tải lần hai (test); nhật ký không có ảnh hay mã ảnh (test); ảnh quá 90 ngày tự xóa (test).
- [ ] Bàn phím: Tab tới danh sách, Enter mở cuộc, Ctrl+Enter gửi; trang hẹp (điện thoại) hiện danh sách, bấm cuộc thì hiện cuộc,
  nút ← về danh sách.
- [ ] Chữ gõ dở giữ riêng từng cuộc: đổi cuộc không mang chữ sang cuộc khác (tránh gửi nhầm nhóm). Mất mạng lúc gửi thì báo "chưa
  rõ đã gửi chưa", không mời bấm lại ngay.

- [ ] Tab Nhóm Zalo: danh sách đủ mọi nhóm nick đang ở, đúng tên (kiểm trên `hao` với nhóm test người dùng đặt); bật phải gõ đúng
  tên, sai một chữ thì không bật (test); bật xong bot trả lời nhóm đó không cần khởi động lại; tắt xong tin trong nhóm bị bỏ; nhóm
  cấu hình không tắt được trên trang; lịch sử ghi login và giờ; tên nhóm không có trong nhật ký và file của bộ não.

- [ ] Tab Cần xem: chạy trên nhật ký thật thì có đủ các câu người dùng đã chê và câu Claude đánh dấu hỏng bằng tay; câu web của người khác
  không hiện (test); file đánh dấu không có chữ câu hỏi (test); bộ não vẫn nhận tin trong lúc gom (đọc file ở luồng riêng).

## CÒN MỞ

- Tắt bot tự trả lời từng cuộc để quản lý trả lời tay (như `ai_reply_enabled` của techies-bcm): nhóm thì tắt được ở tab Nhóm Zalo
  (11/12/2026); người trong mục `users` chưa làm.
- Rời nhóm có khách từ trang: chưa làm; người dùng rời bằng điện thoại.
- Gửi ảnh, file từ web: chưa làm. (Xem ảnh tin đi qua bot: có từ 11/12/2026.)
- Nhắn người hay nhóm ngoài danh sách: không làm (Q8; dễ bị khóa nick phụ). Muốn nhắn thêm ai thì thêm vào danh sách trước.
