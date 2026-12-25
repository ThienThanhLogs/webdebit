---
name: ban-truoc-lam-sau
description: 'Bàn trước, làm sau trong repo webdebit: nói lại mục tiêu, đưa hai bản phác, người dùng chọn rồi mới sửa mã. Dùng ngay khi người dùng nêu ý tưởng, xin làm mới hay đổi cách dùng một màn, báo cáo, bot, job, hoặc chê mà chưa nói rõ muốn gì ("chưa ổn", "khó dùng", "i dont like this UI", "not well designed"), trước khi tạo nhánh hay sửa dòng mã đầu tiên. Dùng cả khi người dùng bảo làm lại lần thứ hai ở cùng một chỗ.'
---

**Mục đích:** người dùng chỉ phải làm ba việc: nói muốn gì, chọn một bản, xem lại một lần. Mọi việc ở giữa là của Claude ([`BAN-TRUOC-01`](../../../docs/decisions/ban-truoc-01.md)).

**Vì sao có skill này:** ngày 23/12/2026, bốn màn làm luôn bị người dùng bảo sửa lại 2, 3, 4 và 7 lần; ba màn bàn trước thì không quá 2 lần. Quy tắc "thống nhất trước" khi đó đã có sẵn, cả bảy phiên đều nạp. Khác nhau ở câu mở đầu: người dùng **hỏi** ("any ideas?", "debate pls") thì Claude bàn, người dùng **chê** ("i dont like this UI") thì Claude sửa luôn. Lời chê mới là lúc cần bàn nhất: nó nói chỗ đau, chưa nói muốn gì.

## 1. Xếp cỡ việc

Tự hỏi: **hai người giỏi cùng làm theo lời này có thể ra hai thứ khác nhau không?**

| Trả lời | Ví dụ | Làm gì |
|---|---|---|
| Không, đã rõ | đổi chữ, ẩn cột trống, chỉnh tiếp bản đã chọn | Nói một câu sẽ đổi gì, rồi làm luôn |
| Không, là lỗi | số sai, nút bấm không được | Skill [`go-loi-co-he-thong`](../go-loi-co-he-thong/SKILL.md) |
| Có | màn, báo cáo, bước làm mới; đổi cách dùng; lời chê chưa rõ muốn gì | Các bước 2 tới 6 |

Phân vân thì coi là "có": một lượt chọn rẻ hơn một lượt làm lại. Người dùng bảo "làm luôn đi" thì theo lời đó.

## 2. Tự tìm hiểu trước, chỉ đọc

Xem màn thật, mã, quyết định đã chốt, Lịch sử thao tác (ai đang làm việc này, ở đâu, nhanh tới đâu). Điều gì tra được thì không hỏi người dùng. Đừng tạo nhánh vội: chưa có gì để sửa.

## 3. Một tin nhắn để người dùng chọn

Mẫu này đã chạy thật ngày 23/12/2026: người dùng chọn xong sau hai phút.

1. **Mình hiểu là:** hai, ba câu. Ai dùng, lúc nào, đang vướng gì, làm xong thì thấy gì. Mời sửa nếu sai.
2. **Hình:** Bây giờ, A, B. A và B khác nhau ở **cách tổ chức** (cái gì nằm cạnh cái gì, mấy lần bấm), không phải khác màu. Phác nhanh về nội dung nhưng dùng đúng màu, chữ, thành phần của web: bản cẩu thả sẽ bị chê vì xấu chứ không vì sai.
3. **Đề xuất một bản:** vì sao, và điểm yếu của nó. Trái với điều người dùng từng nói thì nói ra. Thấy không cần làm, hoặc có cách rẻ hơn nhiều, thì nói thẳng.
4. **Câu hỏi:** chỉ câu mà trả lời khác đi thì kết quả khác đi, tối đa ba, câu nào cũng kèm câu trả lời đề xuất. Kết tin bằng đúng một câu: "A hay B?".

Chưa rõ mục tiêu tới mức không vẽ được thì tin đầu chỉ có mục 1 và 4. Không quá hai lượt hỏi trước khi có hình. Viết cho người đọc trên điện thoại: ngắn, lời thường, không tên file, không mã quyết định.

**Vẽ trên màn thật mà không sửa repo:** đặt CSS/JS phác chồng lên bản thử, mỗi bản mất vài giây.

```bash
P=cong-no-web-handoff/preview; T=<trang>; D=$P/ban-thu-du-lieu/$T.js   # $S là scratchpad của phiên
node $P/ban-thu.js --trang $T.html --du-lieu $D --kich 1280x620 --anh "$S/bay-gio.png"
node $P/ban-thu.js --trang $T.html --du-lieu $D --kich 1280x620 --them "$S/a.css" --them "$S/a.js" --ra "$S/a.html" --anh "$S/a.png"
```

Trang vẽ sau khi tải dữ liệu, nên `a.js` chờ phần tử cần sửa hiện ra rồi mới đổi. CSS không ăn thì dùng đúng selector của trang (`body.td` chứ không phải `body`). Dữ liệu giả ít dòng quá thì tạo bản dày hơn ở scratchpad: chỗ chật chỉ lộ ra khi đủ dòng. Mở ảnh tự xem trước, rồi gửi cả ba bằng SendUserFile (hiện được trên điện thoại). Hai bản khác nhau ở thao tác thì kèm file `.html` để bấm thử. Chỉ dùng dữ liệu giả. Màn mới hẳn thì phác trên trang gần giống nhất.

**Việc không có màn** (bot, job, con số): thay hình bằng một ví dụ ngắn, số giả: bây giờ ra gì, cách A ra gì, cách B ra gì.

## 4. Người dùng chọn rồi mới làm

- Chưa có câu trả lời thì chưa sửa mã sản phẩm. Trong lúc chờ vẫn đọc và đo được.
- Đã có ba việc mới đang code (cột Đang làm của `the_viec.py xem`, bỏ lỗi tiền và sửa nhỏ) thì gõ thẻ vào cột Sắp làm và nói cho người dùng biết; người dùng bảo làm luôn thì làm ([`DUYET-THEO-LOAI-01`](../../../docs/decisions/duyet-theo-loai-01.md)).
- Có rồi thì tạo nhánh, ghi lại, đúng nguyên văn (dấu ngoặc kép bên trong viết thành «…», không thì PowerShell cắt câu): `node scripts/ban-truoc-lam-sau.js chot "<mục tiêu>" "<lời người dùng>"`. Câu yêu cầu ban đầu không phải lời chọn. Quy tắc nghiệp vụ mới thì ghi thêm vào `docs/decisions/`; việc lớn thì có spec.
- Làm tới khi xong, không hỏi vặt. Chi tiết đảo lại được thì tự chọn và ghi vào danh sách "chỗ mình tự chọn". Chỉ dừng khi đụng quy tắc tiền hay quyết định chưa chốt.
- Giao cho phiên khác thì brief phải có mục tiêu và lời người dùng đã chọn; phiên nhận tự ghi lại bằng lệnh trên.

## 5. Mời xem một lần

Trước khi mời: chạy `node scripts/ban-truoc-lam-sau.js` để đọc lại mục tiêu, tự lái màn như người dùng (skill [`kiem-chung-web`](../kiem-chung-web/SKILL.md)) và đối chiếu từng ý. Rồi mời xem bản đã xong, kèm danh sách chỗ tự chọn ([`GIAO-DIEN-CHO-DUYET-01`](../../../docs/decisions/giao-dien-cho-duyet-01.md)).

## 6. Trật hai lần thì quay lại mục tiêu

Người dùng bảo làm lại lần thứ hai ở cùng một chỗ thì dừng sửa. Chỗ sai thường là mục tiêu hoặc cấu trúc, không phải chi tiết. Quay lại bước 3 với hai bản khác hẳn nhau.

## Khi máy nhắc

Hook ở `.claude/settings.json` xem file đã đổi sau mỗi lệnh. Nhánh đổi mã sản phẩm mà chưa ghi gì thì nó nhắc Claude, không nhắc người dùng:

- Việc nhỏ hoặc lỗi rõ: `node scripts/ban-truoc-lam-sau.js nho "<đổi gì, một câu>"`, rồi làm tiếp. Nhánh ghi là nhỏ mà đổi quá 150 dòng thì máy hỏi lại một lần.
- Việc mới mà lỡ sửa trước: dừng, quay lại bước 3. Phần đã sửa giữ làm bản phác, không coi là đã chọn.

**Điều cấm:** ghi `nho` cho việc mới để khỏi bị nhắc; tự viết lời người dùng; sửa mã khi câu hỏi còn chờ trả lời; hỏi điều tự tra được.
