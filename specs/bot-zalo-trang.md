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
3. **Cuộc trò chuyện:** mỗi người trong mục `users` (chat riêng) và mỗi nhóm trong mục `groups` một dòng: tên, loại (riêng/nhóm),
   tin cuối lúc nào. Tên người là tên Zalo trong tin gần nhất người đó gửi; tên nhóm do kênh hỏi Zalo khi kênh vào trạng thái chạy.
   Chưa có tên thì hiện "Chat riêng" hay "Nhóm" kèm bốn số cuối mã. Cuộc mới có tin lên đầu.
4. **Mở một cuộc:** tối đa 50 tin gần nhất, cũ trên mới dưới: tin người nhắn (tên, giờ, chữ; ảnh, sticker, file hiện "[ảnh]",
   "[sticker]", "[file]"), câu bot trả lời, tin quản lý gửi từ web (ghi tên ngắn người gửi). Trang tự đọc lại mỗi 8 giây khi tab
   đang mở.
5. **Nhắn:** ô chữ dưới cuộc đang mở, tối đa 2000 ký tự, nút Gửi (Ctrl+Enter cũng gửi). Bấm Gửi thì nút khóa tới khi có kết quả:
   - đã gửi: tin hiện trong cuộc, ô chữ trống;
   - không gửi được: giữ chữ trong ô, câu báo theo lý do (kênh không chạy, Zalo báo lỗi, quá 6 tin một phút ở cuộc này, cuộc không
     còn trong danh sách).
   Người nhận trả lời thì bot trả lời như mọi tin (chat riêng: người trong danh sách; nhóm: ai nhắn cũng được).

Bị chặn: không phải quản lý (403); bộ não không chạy (trang báo "Bot Zalo chưa chạy", không có danh sách); cuộc không có trong danh
sách; kênh không ở trạng thái chạy (không gửi, vẫn xem được).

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
  "chu": chữ hay null}`. Giữ 90 ngày như nhật ký (Q6) và tối đa 500 tin mỗi cuộc; ghi thêm thì cắt phần cũ.
- Ghi khi: bộ não nhận tin của cuộc trong danh sách; bộ não gửi câu trả lời hay câu cố định; quản lý gửi từ web và kênh báo đã gửi.

## Giao tiếp

API (chỉ quản lý: thêm `/api/v7/bot-zalo` vào `ADMIN_API_PREFIXES`; bộ não không chạy thì 503 `BOT_ZALO_TAT`):

- `GET /api/v7/bot-zalo` → `{"tinh_trang": {"kenh": {"trang_thai", "ma", "ban", "tu_luc", "tin_cuoi"}, "bat": bool,
  "hom_nay": {"tin_toi", "tra_loi", "khong_chac", "loi", "tien_nano_usd", "tran_nano_usd"}}, "cuoc": [{"id", "loai": "rieng"|"nhom",
  "ten", "tin_cuoi"}]}`. Giờ là ms.
- `GET /api/v7/bot-zalo/cuoc?id=<16 hex>` → `{"cuoc": {"id", "loai", "ten", "tin": [{"luc", "chieu", "tu", "ten", "loai", "chu"}]}}`;
  không có cuộc: 404 `CUOC_KHONG_CO`.
- `POST /api/v7/bot-zalo/gui` `{"id": "<16 hex>", "chu": "…"}` → `{"da_gui": true, "cuoc": {…}}`. Lỗi: 400 `CHU_SAI` (rỗng, quá
  2000), 404 `CUOC_KHONG_CO`, 409 `KENH_KHONG_CHAY`, 429 `QUA_NHIP`, 502 `ZALO_LOI` (kênh báo không gửi được hay quá 15 giây không
  báo). API ghi login người gửi từ danh tính đã giải (ACCESS-01), không lấy từ thân yêu cầu.

Socket kênh web của bộ não (`/run/v7-zalo-web/web.sock`, như HOI-WEB-01): `zalo_tong_quan`, `zalo_cuoc` `{id}`, `zalo_gui` `{id, chu}`,
mỗi dòng kèm `v`, `login`; trả một dòng cùng `type`, `ok`, `loi`.

Giao thức kênh ↔ bộ não (kênh 0.3.0, thiếu khóa thì như bản cũ):

- dòng `message` thêm `from_name` (tên Zalo người gửi, tối đa 100 ký tự, có thể null);
- bộ não → kênh `{"type": "group_name", "thread_id"}`, kênh → bộ não `{"type": "group_name", "thread_id", "name"}` (null khi Zalo
  không trả). Bộ não hỏi tên các nhóm trong danh sách mỗi khi kênh báo `online`.

## Ảnh chụp giao diện

Bản thử: `cong-no-web-handoff/preview/ban-thu-du-lieu/bot-zalo.js` (dữ liệu giả).

```json
{
  "page": "bot-zalo.html",
  "viewports": [[1280, 560], [1265, 560]],
  "states": [
    {"name": "1-tong-quan", "note": "mới mở trang: tình trạng và danh sách cuộc", "steps": [{"waitFor": "#chats .bz-conv >> nth=0"}]},
    {"name": "2-mo-nhom", "note": "mở nhóm, gõ dở một tin",
     "steps": [{"click": "#chats .bz-conv >> nth=0"}, {"waitFor": "#messages .bz-msg >> nth=0"}, {"fill": ["#text", "Mai 8 giờ họp nhé"]}]}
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
- [ ] Bàn phím: Tab tới danh sách, Enter mở cuộc, Ctrl+Enter gửi; trang hẹp (điện thoại) hiện danh sách, bấm cuộc thì hiện cuộc,
  nút ← về danh sách.
- [ ] Chữ gõ dở giữ riêng từng cuộc: đổi cuộc không mang chữ sang cuộc khác (tránh gửi nhầm nhóm). Mất mạng lúc gửi thì báo "chưa
  rõ đã gửi chưa", không mời bấm lại ngay.

## CÒN MỞ

- Tắt bot tự trả lời từng cuộc để quản lý trả lời tay (như `ai_reply_enabled` của techies-bcm): chưa làm, cần người dùng chọn.
- Gửi ảnh, file từ web: chưa làm.
- Nhắn người hay nhóm ngoài danh sách: không làm (Q8; dễ bị khóa nick phụ). Muốn nhắn thêm ai thì thêm vào danh sách trước.
