# Lõi nhập liệu Sổ khách: giao thức và ranh giới

Hướng ĐÃ CHỐT ở [`NHAP-LIEU-01`](../docs/decisions/nhap-lieu-01.md) (1), (10). Chi tiết kỹ thuật dưới đây do Claude đặt, 1/1/2027. Máy chủ (mục 4) đã có mã ở PR 1240, lõi và tầng gửi đã có mã trên nhánh tích hợp; chưa lên web. Bất biến I1 tới I7 và bộ kiểm ở [spec toàn vẹn nhập liệu](kiem-nhap-lieu.md).

Initiative: [SK-001](../product/initiatives/sk-001.md).

## 1. Địa chỉ ô

`cell = { book, row: { kind: 'trip' | 'legacy', id }, col }`. `col` là `price`, `fee:<mã loại phí>`, `line:<mã khoản phí>` (một khoản trong ô Khác), `other` (thêm khoản mới ở ô Khác), `date`.

Không bao giờ dùng số thứ tự hàng hay vị trí trên màn. Số container không phải khóa.

## 2. Số đã thấy (`saw`)

Chụp đúng lúc gõ chữ số đầu, từ số đang hiện ở ô đó. Dán thì chụp lúc bấm Ghi. Không thay bằng bản sổ mới hơn lúc gửi.

| `saw.state` | Nghĩa | Dùng cho |
| --- | --- | --- |
| `missing` | Ô chưa có khoản nào | phụ phí |
| `null` | Có dòng, chưa có số | đơn giá, ngày |
| `value` | Có số: `vnd` là chuỗi VND nguyên, `text` cho ngày | tất cả |

Trống khác 0: `{state:'value', vnd:'0'}` không bằng `null` hay `missing`. Đơn giá không có `missing`, phụ phí không có `null`; gửi sai loại thì `INVALID_COMMAND`. Một loại phí có nhiều khoản thì `vnd` là tổng các khoản chưa hủy của loại đó.

Dòng sổ gốc: Thành tiền người dùng vừa xem hay đồng ý phụ thuộc cả đơn giá lẫn phí khác, nên gửi thêm `saw.counted` (Thành tiền đang hiện). Máy chủ so cả hai.

## 3. Ý định và kết quả

`intent = { id, cell, op, saw, value, at, source }`

- `id`: `<phiên>:<số tăng dần>`. Adapter cấp phần phiên; lõi không tự lấy ngẫu nhiên hay giờ. `id` cũng là `idempotency_key`; gửi lại thì y nguyên thân lệnh.
- `op`: `set`, `clear`, `add`, `void`, `move` (đổi ngày). Hoàn tác là một ý định mới có `source: 'undo'`: giá trị là ngày in ở dòng mờ vừa bấm (`on.undo(addr, iso)`), `saw` là ngày và tháng mà lần đổi sau cùng của trang này đã để lại. Chuyến đổi ngày nhiều lần thì mỗi dòng mờ về đúng ngày nó in.
- `source`: `type`, `paste`, `undo`.

| Kết quả | Là kết thúc | Nghĩa |
| --- | --- | --- |
| `saved` | có | Máy chủ đã ghi, kèm `version` |
| `same` | có | Sổ đã có đúng số đó (`NO_CHANGE`) |
| `conflict` | có | Ô không còn như đã thấy (`CELL_CHANGED`) |
| `refused` | có | Máy chủ từ chối vì lý do khác, kèm mã |
| `dropped` | có | Chưa gửi và sẽ không gửi, kèm lý do |
| `unknown` | không | Mất trả lời. Chỉ gửi lại cùng `id` |

Lệnh bị từ chối vì khóa tháng hay mất quyền chưa có kết quả kết thúc: nó đứng lại trong hàng đợi ([mục 10](#10-bị-từ-chối-thì-dừng-tới-đâu)). Mỗi ý định có đúng một kết quả kết thúc. `conflict`, `refused`, `dropped` ở lại màn tới khi gõ lại lưu được hoặc người dùng bấm × ([`HANG-DOI-GIU-SO-01`](../docs/decisions/hang-doi-giu-so-01.md) (1)). Gõ lại lưu được chỉ gỡ câu của những số gõ **trước** nó ở đúng ô đó. Riêng phí ở cột riêng bị từ chối: ghi được cùng loại phí cho chuyến đó bằng khung phụ phí (thêm hay sửa khoản) cũng là lưu được, đúng câu cuối luật (1). CÒN MỞ: khoản ghi ở khung khác số đã gõ thì câu có nên ở lại không; chưa ai chọn, trang giữ như hôm nay.

## 4. Máy chủ

Thân lệnh thêm trường tùy chọn `saw`. Áp cho mọi lệnh ghi một ô: `trips/price`, `trips/domestic`, `trips/fees/set`, `trips/fees/add` (một dòng), `trips/fees/replace`, `trips/fees/void`, `trips/info` (chỉ `event_date`), `legacy/edit` (đơn giá, ngày, nội địa).

1. Không có `saw`: y như hôm nay, kể cả so phiên bản cả sổ. Trang cũ không được nới gì.
2. Có `saw`: giữ khóa dòng sổ và xét `idempotency_key` trước như cũ. `expected_version` lớn hơn bản hiện hành thì `STALE_LEDGER`; nhỏ hơn hoặc bằng thì đi tiếp.
3. Đọc ô **sau khi** đã giữ khóa, so với `saw`, rồi ghi trong cùng giao dịch. Khác thì `CELL_CHANGED` (409), không ghi gì, không đổi phiên bản.
4. Mọi phép kiểm khác giữ nguyên: quyền, khóa tháng, chuyến chờ kiểm, dấu của phí, trần tiền.
5. Có `saw` thì lệnh giá **không** nhận `other_fee_vnd`: máy chủ giữ nguyên phụ phí đang có. Lệnh giá không còn mang phụ phí cũ đi đè.
6. `saw` nằm trong phần băm của khóa: cùng khóa mà khác `saw` thì `IDEMPOTENCY_CONFLICT`. Không có `saw` thì băm phải y như hôm nay, để lệnh gửi lại qua lúc triển khai vẫn khớp.
7. `trips/fees/add` và ô Nội địa cũng có `saw`, vì điểm 12 của [`NHAP-LIEU-01`](../docs/decisions/nhap-lieu-01.md) đòi ô độc lập lưu tiếp khi người khác vừa đổi chỗ khác; so cả sổ thì chúng bị từ chối oan. `add` so tổng của **loại phí được thêm** ở dòng đó: đồng nghiệp vừa thêm đúng loại đó thì hỏi, để khỏi ghi hai lần một khoản.
8. `saw.month` (`YYYY-MM`) **bắt buộc**: tháng của dòng lúc gõ. Dòng đã sang tháng khác thì `ROW_MOVED` (409), không ghi. Xét ngay sau khi tìm thấy dòng, trước khóa tháng. Trang không tự biết được đồng nghiệp vừa chuyển chuyến, nên phép này phải ở máy chủ.
9. `saw.counted` chỉ có ở đơn giá và phụ phí của dòng sổ gốc. Ngày và nội địa không có: chúng không làm Thành tiền đổi.
10. Lệnh nhiều dòng (`fees/add` nhiều dòng, `fees/void-many`) không nhận `saw`, giữ so cả sổ.
11. `trips/fees/replace` mà **đổi loại** của khoản thì không nhận `saw` (`INVALID_COMMAND`), giữ so cả sổ. `saw` chỉ mang số của khoản cũ, không nói gì về loại mới: đồng nghiệp vừa ghi đúng loại đó thì một phí bị tính hai lần mà không ai hỏi.
12. **`version` trong trả lời không còn nghĩa là "chỉ có lệnh của mình".** Bản gửi lên được phép cũ hơn, nên trang chỉ nhận `version` trả về làm bản của mình khi nó đúng bằng bản đã gửi cộng 1. Lớn hơn thì người khác đã đổi chỗ trang chưa vẽ: đọc lại sổ, vẽ số mới, và lệnh không có `saw` **soạn trước lượt vẽ đó** (xóa chuyến, sửa ô chữ) trả lại cho người dùng bấm lại, không tự gửi. Chỉ đọc lại rồi gửi tiếp là chưa đủ: chương trình đã thấy số mới, người bấm thì chưa. Review độc lập 1/1/2027 làm lại được trên cơ sở dữ liệu: số 2.500 đồng nghiệp vừa lưu thành 2.100, và một lệnh xóa cũng đi qua. Lệnh có `saw` đi tiếp bình thường.

Thứ tự lên web: SQL trước (tham số mới có mặc định, API cũ gọi được), rồi API, rồi trang. Lùi thì ngược lại.

## 5. Ranh giới

| Lớp | File | Được làm | Cấm |
| --- | --- | --- | --- |
| Lõi | `so-khach-v7-loi-nhap.js` | Nhận sự kiện, trả trạng thái và lệnh cần gửi: `s.active` là chỗ đặt con trỏ, `s.notices` là câu báo, `pump()` là lệnh kế | `document`, `window`, `fetch`, `Date`, `Math.random`, hẹn giờ |
| DOM | `so-khach-v7-loi-dom.js` | Đổi phím và chuột thành sự kiện; thực thi `focus`; Enter, ↑ ↓ ở ô chữ | Gửi lệnh, tự chọn ô số kế |
| Vẽ và lời | `so-khach-v7-loi-ve.js` | Vẽ ô số theo trạng thái lõi; lời hỏi cạnh ô, câu ở dòng tổng, câu "Chưa lưu …" | Nghe phím, chuột, dời tiêu điểm, gửi lệnh |
| Gửi lệnh | `so-khach-v7-loi-gui.js` | Đổi ý định thành thân lệnh, gửi, đổi trả lời thành kết quả | Đụng DOM, sửa `saw` |

Lõi có cùng hình dạng với `taoLoi` của `scripts/kiem-nhap-lieu/mo-hinh.js` để chạy qua `chayChuoi(hat, sai, dai, tao)`.

## 6. Chuyến thêm, xóa, đổi thứ tự lúc đang gõ

ĐÃ CHỐT 1/1/2027 ([`NHAP-LIEU-01`](../docs/decisions/nhap-lieu-01.md) (11)). Hai trường hợp khác nhau ở một điểm: **đã gõ chữ số đầu vào một ô có mã chưa**.

| | Đã bắt đầu gõ ở một ô | Chưa gõ, con trỏ do máy đưa tới |
| --- | --- | --- |
| Ví dụ | Đang gõ dở giá chuyến 13 thì chuyến mới chen lên trên 13 | Vừa Enter ở chuyến 12, chuyến mới chen vào giữa 12 và 13, rồi mới gõ |
| Số đang gõ | Bám đúng ô chuyến 13, đủ chữ số | Vào khay "Chưa vào ô nào" |
| Lệnh ghi | Một lệnh, đúng chuyến 13 | Không gửi lệnh nào |
| Con trỏ | Ở lại ô 13 | Không ở ô nào, tới khi nhân viên bấm chọn ô |

Cách xét do Claude đặt, mô hình và chuẩn riêng đã chạy ([`mo-hinh.js`](../scripts/kiem-nhap-lieu/mo-hinh.js), [`thu-mo-hinh.js`](../scripts/kiem-nhap-lieu/thu-mo-hinh.js)):

1. **Mốc là thứ tự chuyến lúc nhân viên tự chọn ô**, tức thứ tự họ đang chép từ giấy. Hàng kế chắc chắn khi hàng kế trên màn vẫn là hàng kế ở mốc. Thêm, xóa, đổi chỗ ở
   nơi khác thì không dừng cho tới khi con trỏ đi tới chỗ đó. Không lấy mốc ở chữ số đầu của hàng vừa gõ: chuyến chen vào giữa 13 và 14 trong lúc con trỏ chờ ở 13 thì
   mốc đã gồm chuyến mới, và giá của 14 rơi vào nó.
   **Mốc và chỗ gõ dở là một cặp, ghi và thay cùng lúc.** Bấm vào một ô đã có số mà không gõ gì là chỉ xem: không thay chỗ gõ dở thì cũng không thay mốc. Lấy mốc mới ở cú bấm đó
   thì lúc quay lại, trang so thứ tự mới với chính nó, hết dừng, và giá rơi vào chuyến đồng nghiệp vừa chen (lượt kiểm riêng 1/1/2027).
2. Vẽ lại bảng hay máy chủ trả lời mà thứ tự không đổi thì không bao giờ dừng.
3. Ô nhân viên tự bấm chọn, hoặc đã gõ chữ số đầu, luôn là chắc chắn. Ô máy đưa tới mà chưa gõ gì thì dừng khi hàng ngay trên nó không còn là hàng vừa xong.
4. Chuyến đang gõ bị xóa khỏi sổ: cả số đang gõ chuyển sang khay và gõ tiếp ở đó, không cắt đôi. Số vừa đặt từ khay cũng về khay.
5. Khay giữ từng số riêng, theo thứ tự gõ; Enter là hết một số. Số chỉ rời khay khi vào ô hoặc người dùng bấm ×.
6. Lần bấm chọn ô ngay sau khi dừng đặt số đầu tiên của lượt dừng đó vào ô, `saw` chụp lúc bấm. **Chưa Enter thì chưa phải lệnh ghi**: bấm sang ô khác thì số đi theo,
   Esc thì số về khay, gõ thẳng thì số mới thế chỗ và số cũ về khay (không nối vào nhau).
   **Số nhớ nó được gõ ở cột giá hay cột phí, và chỉ tự vào ô cùng loại.** Bấm vào ô loại kia thì chỉ mở ô đó, Delete và Enter ở đó làm việc như thường, số ở lại khay. Muốn đưa vào
   ô khác loại thì bấm chính số đó trong khay: lúc ấy người dùng tự nói ra. Từng để giá rơi vào ô phí, người dùng bấm Delete để xóa phí thì chỉ cất lại số, phí còn nguyên mà không ai nói (1/1/2027).
7. Các số còn lại, và số rơi vào khay vì lý do khác (gõ dưới hộp, sau dòng cuối), không tự bay vào ô: bấm số đó trong khay thì nó vào ô đang chọn, Enter mới gửi.
8. Dán nhiều giá dùng cùng mốc: tới hàng không còn chắc thì các giá từ đó trở đi vào khay.
9. Chuyến do chính người đang gõ đổi ngày rồi nhảy chỗ không tính là xáo trộn (làm ở chặng 4, cùng câu đổi ngày hai lần).
10. Ô dừng chỉ có một, ở dòng tổng, nhưng có **hai lý do dừng** và màn nói khác nhau:
    - **Giấy vẫn chắc, sổ hết chỗ nhận** (qua hàng cuối ở bất kỳ cột nào, hàng không nhận số, trả lời xong mà còn hai chỗ gõ dở): như trang hôm nay, "Hết chuyến · chưa ghi …" hoặc "Chưa ghi …". Gõ lại ở ô đúng; Esc là đã đọc, câu đi.
    - **Không chắc ô kế** (mục 1): số nằm ở "Chưa vào ô nào", bấm được để đưa vào ô. Esc không bao giờ xóa số ở đây; chỉ bấm ×, hoặc đưa số vào ô.
11. Esc chỉ bỏ số đang gõ và câu đã đọc ở trên. Một số chưa vào sổ thì luôn còn đọc được ở đâu đó cho tới khi người dùng bỏ nó.
    Đã dừng vì không chắc thì Esc không làm giấy chắc lại, chỉ bấm chọn ô mới làm: số gõ sau Esc đó cũng thuộc loại không chắc, Esc lần nữa không xóa nó. Hai số nằm cạnh nhau trông như nhau thì phải được giữ như nhau.

Hai ca bắt buộc nằm ở [`doi-chuyen.js`](../scripts/kiem-nhap-lieu/doi-chuyen.js), chạy cho cả thêm, xóa, đổi chỗ: đổi chuyến **trước** chữ số đầu (0 lệnh ghi, số ở khay, chọn ô rồi
Enter thì đúng một lệnh vào ô đã chọn) và **sau** chữ số đầu (đúng một lệnh, đủ chữ số, đúng chuyến). Mô hình đã chạy; lõi thật và trang phải chạy cùng hai ca đó.

## 7. Số chờ hỏi tại ô

Hành vi đã chốt từ trước, lõi mới phải giữ nguyên: đơn giá lạ ([`GIA-DON-VI-01`](../docs/decisions/gia-don-vi-01.md), sửa đổi 26/12/2026), phí xóa trắng rồi rời ô và phí làm Thành tiền dòng sổ gốc
tính lại ([`PHI-ROI-O-01`](../docs/decisions/phi-roi-o-01.md) (2), (3)). Số đứng chờ trong ô, **chưa phải lệnh**, con trỏ đi tiếp.

1. Lõi nhận hàm thuần `hoi(intent)` từ người gọi, trả `null` (gửi luôn) hoặc mã lý do (`PRICE_ODD`, `FEE_CLEAR`, `COUNTED_CHANGES`). Lõi không tự biết giá nào là lạ. Thiếu hàm thì ném lỗi.
2. Có lý do thì lệnh vào hàng đợi ở trạng thái `ask`: `pump` bỏ qua nó, không ô nào và lệnh nào đứng đợi nó, ô vẫn hiện số đó.
3. Gõ số khác vào ô thì số mới thế chỗ, số chờ kết thúc `dropped` mã `REPLACED`, không cần câu báo. `saw` của số mới là `saw` của số chờ: máy chủ chưa từng thấy số chờ. Gõ đúng số sổ đang có là thôi chờ.
4. `on.answer(true)` chỉ áp cho số chờ ở ô con trỏ đang đứng: thành lệnh gửi, giữ `id` và `saw`. `on.answer(false)`: `dropped` mã `DECLINED`, ô về số của sổ. Không phím nào khác là đồng ý.
5. Bấm vào ô đang có số chờ là quay lại trả lời, **không phải chọn chỗ chép mới**. Trả lời xong, giữ lại hay Esc (vẫn chờ) thì con trỏ về chỗ đang gõ dở; Delete bỏ số chờ thì đứng tại ô. Chỗ đó do **một mình** hàm thuần [`so-khach-v7-con-tro.js`](../cong-no-web-handoff/preview/so-khach-v7-con-tro.js) quyết, đúng như trang hôm nay (bảng ở [spec đơn giá lạ](v7-gia-la-cho-o.md)); lõi không viết luật thứ hai. Lõi chỉ xét thêm mục 6: chuyến đó còn không, hàng ngay trên nó có còn như trên giấy.
   - Một chỗ: tới đó. Nhiều chỗ có thể: dừng, không đoán. Chưa biết chỗ nào: xuống hàng dưới.
   - Bấm vào một ô đã có số mà không gõ gì là chỉ xem, không thành chỗ gõ dở. Bấm vào ô trống thì có thể sắp gõ ở đó.
   - Gõ dở một phụ phí lúc cột giá còn dở thì về giá **còn trống**, không bao giờ về một giá đã có số.
   - Xuống giá chờ ngay dưới chỉ khi cột giá không còn chỗ gõ dở.
   - **Đang dừng vì không chắc rồi mới ghé thì vẫn dừng**: trả lời một số chờ không làm trang biết thêm giấy tới đâu.

   Giám khảo (`scripts/kiem-nhap-lieu/thu-mo-hinh.js`) viết lại các điều này độc lập, từ tờ giấy của người gõ. Nó phải đỏ với năm luật con trỏ sai cài thử: về giá đã có số, xuống giá chờ lúc cột còn dở, sửa ở xa thì luôn xuống hàng dưới, nhiều chỗ thì chọn chỗ đầu, quên rằng vừa có một số không biết của chuyến nào.
   Giám khảo thứ hai ([`chep-giay.js`](../scripts/kiem-nhap-lieu/chep-giay.js)) dựng riêng cảnh chép một cột rồi quay lại trả lời, và đòi **đúng một ô** ở mọi dòng của bảng mà bảng nói một ô: dừng ở đó cũng là sai.
   Bản đầu cho dừng ở mọi chỗ khó nên để lọt 5 trên 23 luật sai của lượt kiểm riêng, có luật về nhầm giá chỉ vừa bấm xem (1/1/2027).
6. Người khác đổi đúng ô đó thì thôi chờ: kết thúc `conflict`, câu báo giữ số vừa gõ. Chuyến bị xóa hay chuyển tháng thì số về khay ([mục 10](#10-bị-từ-chối-thì-dừng-tới-đâu)). Xét lại sau mỗi bản sổ mới và mỗi câu trả lời làm số trong sổ đổi hay lộ ra số khác (`saved`, `same`, `conflict`); còn lệnh trước của chính mình ở ô đó thì chưa xét.
7. Riêng `COUNTED_CHANGES`: `saw.counted` chụp lúc câu hỏi mở, vì đó là Thành tiền người dùng đọc trước khi đồng ý.

Hỏi chuyển tháng khi đổi ngày khác ba loại trên: câu hỏi mở ngay tại ô và con trỏ đứng lại. Làm ở chặng 4.

**Dòng sổ gốc, hai lệnh liền nhau của cùng người.** Lệnh trước lưu xong thì Thành tiền đổi, nên `saw.counted` của lệnh sau thành cũ dù không ai khác sửa. Trả lời `saved` kèm `cells`: các ô đổi vì chính
lệnh đó (gồm `counted`). Lệnh còn chờ ở cùng dòng có `saw.counted` đúng bằng số ngay trước lệnh đó thì dời sang số mới; khác thì để nguyên cho máy chủ từ chối.

## 8. Chỗ chờ người dùng chọn

Lõi nhận `policy` bắt buộc, không có mặc định; thiếu thì ném lỗi. Bộ kiểm chạy đủ các giá trị. Nhờ vậy viết được lõi mà không đoán thay người dùng.

| `policy` | Giá trị | Câu còn mở |
| --- | --- | --- |
| `arrows` | `ignore`, `commit` | ↑↓ lúc đang gõ dở |
| `secondMove` | `hold`, `replace` | Đổi ngày lần hai khi lần đầu chưa xong |

`conflict` đã chốt 1/1/2027 (chỉ ô đó dừng): bỏ khóa này và nhánh `queue` khỏi lõi.

Phụ phí lạ và v462 (giá trống, xóa giá) chưa có giá trị nào để chọn: giữ đúng hành vi hiện nay.

## 9. Ghép vào trang (chặng 3 và 4)

Do Claude đặt 1/1/2027. Mỗi ô chỉ có một đường ghi: đã qua lõi thì đường cũ của ô đó không được gọi.

1. **Một đường.** Trang luôn nhập qua lõi. Công tắc `?nhap-loi=1` của chặng 2 đến 5 đã gỡ ở chặng 6 (2/1/2027, PR 1241): không còn cách bật lại đường cũ, lùi bản là lùi cả trang.
2. **Lõi thấy đúng thứ người dùng thấy.** `on.snapshot` gọi ngay **sau khi màn vẽ xong**, không phải lúc dữ liệu về. Trang vẫn hoãn vẽ trong lúc ô nhập đang mở, nên `saw` luôn là số đang hiện trên màn; bản mới hơn mà màn chưa vẽ thì máy chủ so.
3. **Hàng.** `on.snapshot` kèm `rows` (`shown`, `empty`, `work`, `doubt`, `loose` của mỗi hàng) và `todo` (đang lọc Cần xử lý), đúng nghĩa ở [`so-khach-v7-con-tro.js`](../cong-no-web-handoff/preview/so-khach-v7-con-tro.js). Lõi giữ `State` của file đó và gọi `arrive`, `leave`, `answered`, `pasted`, `unsure` để biết ô kế; luật mốc ở mục 6 xét sau cùng: hai luật khác nhau thì dừng. Không viết luật "ô kế" ở chỗ thứ ba.
4. **Ô nhập là một thẻ `input` thật** trong ô của bảng (bộ gõ tiếng Việt, bàn phím điện thoại, Ctrl+Z trong ô). Lõi nhận cả chữ đang có (`on.input`), không nhận từng phím đã đoán. Chữ sai thì ô còn mở kèm lý do, Enter không đi, như hiện nay.
5. **Ô không thuộc lõi** (chữ, nút, hộp, phiếu thu): tiêu điểm tới đó thì `on.leave()`. Số đang gõ dở tính như đã Enter, chỗ đang gõ dở vẫn nhớ.
6. **Khay** nằm ở dòng tổng của tháng, chỗ câu "Hết chuyến · chưa ghi …" hiện nay. Mỗi số là một nút: bấm thì số vào ô đang chọn, `×` thì bỏ.

**Gửi lệnh** (`so-khach-v7-loi-gui.js`):

| Việc | Luật |
| --- | --- |
| Một lệnh một lúc | Cả trang có một kênh gửi. Lệnh của ô và lệnh khác (xóa dòng, phiếu thu, dán) đợi nhau; không gửi song song |
| Bản sổ gửi kèm | Bản mới nhất trang đang biết lúc gửi. Có `saw` thì máy chủ so từng ô, bản cũ hơn vẫn được |
| Lệnh không có `saw` | Xóa nhiều khoản một lượt và các lệnh tác động cả sổ. Máy chủ so cả sổ; `STALE_LEDGER`, `VERSION_CONFLICT` là từ chối, không tự gửi lại với bản mới |
| Xóa trắng ô cột phí riêng | `trips/fees/set` với số `null` và `saw` là tổng của loại; không dùng `void-many` |
| Đổi giá chuyến | Không gửi `other_fee_vnd` |
| Mất trả lời | Giữ nguyên thân lệnh và khóa, trạng thái `unknown`; chỉ gửi lại khi người dùng bấm Thử lại, như hiện nay. Trong lúc đó không lệnh nào khác được gửi |
| `NO_CHANGE` | `same` |
| `CELL_CHANGED` | `conflict`. Lệnh của ô khác gửi tiếp ngay; đọc lại sổ để hiện số của đồng nghiệp, xen giữa hai lệnh |
| `ROW_MOVED`, `TRIP_NOT_FOUND`, `LEGACY_NOT_FOUND`, `MONTH_LOCKED`, 401, 403 | Theo [mục 10](#10-bị-từ-chối-thì-dừng-tới-đâu) |
| Mã khác | `refused`, giữ câu của máy chủ |
| Dòng sổ gốc | Sau `saved`, lệnh kế ở **cùng dòng** chỉ gửi khi đã biết Thành tiền mới (mục 7). Trả lời không có thì đọc lại sổ trước |
| Thêm khoản ở ô Khác | `saved` kèm `cells` là tổng mới của đúng loại phí đó, lấy từ `targets` trong trả lời; thiếu thì khoản thêm kế tiếp cùng loại bị từ chối nhầm |
| Khoản bị thay | Sửa một khoản (`trips/fees/replace`) thì máy chủ cho khoản đó mã mới; tầng gửi nhớ mã cũ → mã mới từ `targets` trong trả lời, để lệnh gõ sau ở mã cũ vẫn trỏ đúng khoản |
| Tháng trong `saw` | Tháng **nợ** của dòng (`debt_month`), không phải tháng của ngày chạy |
| Hết hàng đợi | Đọc lại sổ đúng một lần, như hiện nay |

Bản sổ đang vẽ là bản đã xác nhận cộng các lệnh của lõi chưa có kết quả, vá bằng `model.patchLedger` như hàng đợi cũ. Số chờ hỏi (`ask`) không vào tổng nào.

**Chia file khi làm song song:** một người giữ `loi-nhap`, `loi-dom`, các file `*-ui.js` của ô giá và phí; người kia giữ `loi-gui` và `so-khach-v7-api.js`. Hai bên chỉ gặp nhau ở `pump()`, `on.reply()`, `on.retry()`. Các file khác muốn gọi lõi thì qua `ctx.loiViec(việc)`: chạy việc đó trên lõi, vẽ lại, đặt tiêu điểm, gửi.

### Chặng 4: chia việc

Làm sau khi cột giá và phí đã chạy qua lõi. Mỗi file một người giữ; lõi vẫn của người giữ `loi-nhap`.

| Việc | File | Người giữ | Lõi cần thêm |
| --- | --- | --- | --- |
| Dán một cột hay ghép theo container | `edit-ui.js` (khối dán) | B | `on.pasteAt`: ghi đúng các hàng bảng xem lại đã hiện, không tính lại "ô kế" lúc bấm Ghi. Số dán thay số đang chờ hỏi ở cùng ô, không hỏi thêm |
| Xóa trắng, xóa khoản | `loi-dom.js`, `loi-ve.js` | A | Không: `clear`, `void` |
| Đổi ngày, chuyển tháng | `edit-ui.js` (khối ngày), `cau-hoi-mo.js` | B | Trang đưa ô ngày vào bản sổ của lõi; lệnh là `move`. Câu hỏi chuyển tháng vẫn hỏi trước khi thành lệnh |
| Khung chi tiết ô Khác: thêm, sửa, xóa khoản | `fee-ui.js` (phần khung), `khung-phi-gui.js` | B | `add` và `line:` mang được ghi chú của khoản; `on.line` sửa hay xóa một khoản mà không dời con trỏ, không đụng khay |
| Hoàn tác đổi ngày | `hoan-tac-ui.js` | B | `on.undo(addr, iso)`: lệnh `move`, `source: 'undo'`, `iso` là ngày in ở dòng mờ, `saw` là ngày và tháng mà lần đổi sau cùng của trang để lại |

Không qua lõi, đi cùng một kênh gửi, không có `saw` và máy chủ vẫn so cả sổ: đổi **loại** của khoản (mục 4 điểm 11), xóa nhiều khoản, xóa dòng, ô chữ, điều chỉnh tháng, duyệt chuyến chờ kiểm, danh mục loại phí.

Chỗ giao nhau phải có ca thử trên trang, mỗi ca chạy thêm với mạng chậm, mất trả lời, và trả lời tới sau thao tác kế:

1. Gõ nhanh ba ô rồi dán ngay vào ô thứ hai lúc số của nó chưa lưu.
2. Câu hỏi xóa trắng đang mở thì đồng nghiệp đổi đúng ô đó.
3. Gõ giá rồi đổi ngày cùng chuyến sang tháng khác trước khi giá lưu: giá vẫn vào đúng chuyến, hoặc nằm ở khay.
4. Hoàn tác đổi ngày sau khi đồng nghiệp đã đổi ngày đó: bị hỏi, không đè. Đổi ngày hai lần rồi Hoàn tác: về đúng ngày in ở dòng vừa bấm.
5. Thêm hai khoản cùng loại liền tay ở khung ô Khác: đủ hai khoản, không khoản nào bị ghi hai lần.
6. Khung ô Khác đang mở thì chuyến bị xóa hay chuyển đi: chữ đang gõ còn nguyên.
7. Dán khi có một lệnh chưa rõ kết quả: không gửi gì cho tới khi rõ, không mất bảng dán.
8. Khung ô Khác còn một khoản chưa rõ kết quả: số gõ sau vẫn được nhận, đứng chờ đúng thứ tự và ghi đúng một lần sau khi bấm Thử lại. Đóng khung thì câu ở góc màn nêu nó, rời trang thì trang hỏi.

## 10. Bị từ chối thì dừng tới đâu

ĐÃ CHỐT 1/1/2027 ([`NHAP-LIEU-01`](../docs/decisions/nhap-lieu-01.md) (12)). Nguyên tắc: chỉ dừng những gì phụ thuộc vào chỗ hỏng, và không số nào mất.

| Máy chủ hay bản sổ mới cho biết | Dừng | Số đã gõ nằm ở đâu | Đi tiếp bằng cách nào |
| --- | --- | --- | --- |
| Đồng nghiệp đã đổi đúng ô này (`CELL_CHANGED`) | Ô đó, gồm các số gõ sau ở cùng ô | Ở chính ô đó, cạnh số hiện tại của đồng nghiệp, ghi "chưa lưu" | Người dùng bấm "Ghi số của tôi", "Giữ số đang có", hoặc gõ số khác |
| Chuyến đã bị xóa (`TRIP_NOT_FOUND`, `LEGACY_NOT_FOUND`) hay sang tháng khác (`ROW_MOVED`) | Mọi việc chưa gửi của chuyến đó | Khay "Chưa vào ô nào", kèm chỗ cũ: "giá của chuyến …, vừa chuyển sang tháng 1" | Chọn ô rồi bấm số trong khay, Enter. Chuyến chuyển tháng thì chọn lại chính nó cũng được |
| Tháng đang khóa (`MONTH_LOCKED`) | Mọi số của tháng đó | Tại ô, trong hàng đợi, ghi "chưa lưu, tháng đang khóa" | Bấm Gửi tiếp |
| Hết phiên hay mất quyền (401, 403) | Cả sổ | Tại ô, trong hàng đợi, ghi "chưa lưu" | Đăng nhập lại, bấm Gửi tiếp |
| Lý do khác | Riêng số đó | Câu "Chưa lưu …" | Gõ lại hoặc bấm × |

Cách xét do Claude đặt, mô hình và chuẩn riêng đã chạy:

1. **Không gì tự gửi lại.** Sau xung đột, chỉ `on.mine(id)` tạo lệnh mới, `id` mới, `saw` là số của đồng nghiệp đang hiện cạnh đó. Máy chủ so lại như mọi lệnh; vừa đổi thêm lần nữa thì lại đứng lại.
2. `on.mine` chỉ nhận khi màn đã có số của đồng nghiệp (`notice.doc`), và ô không còn số nào khác của mình đang gõ hay đang chờ. Ô có nhiều số bị dừng thì chỉ số gõ sau cùng.
3. `on.dismiss(id)`: giữ số của đồng nghiệp, cảnh báo hết. Không trả lời muộn, bản sổ mới, hay lệnh của ô khác nào được xóa cảnh báo; gõ lại đúng ô và lưu được thì hết (mục 3).
4. Số ở ô xung đột **không cộng vào tổng nào**: tổng tính theo số của sổ.
5. Số về khay vì chuyến bị xóa hay chuyển **không tự bay vào ô** ở lần bấm kế, khác với số gõ lúc đang dừng ở mục 6: lần bấm đó có thể là để làm việc khác.
6. Lệnh xóa trắng của chuyến bị xóa hay chuyển thì không có số để cất: nêu "Chưa xóa phụ phí của chuyến …", bấm × là hết.
7. Khóa tháng, mất quyền: lệnh vừa bị từ chối quay lại đúng chỗ của nó trong hàng đợi, cùng `id` và `saw`. `s.chan` giữ phạm vi đang dừng (`tat` hay một tháng). `on.resume(phạm vi)` chỉ do người dùng bấm; tháng vừa mở khóa cũng không tự gửi.
8. Lệnh từng mất trả lời mà lần hỏi lại gặp mất quyền thì vẫn là `unknown`: lần đầu có thể đã ghi.
9. Đổi ngày sang một tháng đang khóa: chỉ lệnh đó bị từ chối, không dừng tháng cũ của chuyến.
10. `on.snapshot` nhận thêm tháng của **mọi dòng trong sổ** (`thang`), không chỉ của tháng đang xem: đổi tháng trên màn không phải là chuyến bị xóa.
11. **Lời trên màn phải đúng.** "Sổ đang có …" và hai nút chọn chỉ hiện khi màn đã vẽ bản sổ mới hơn bản mà lệnh bị từ chối đã gửi. Trước đó ô chỉ ghi "chưa lưu". Vẽ lại bản cũ không
    phải là đã thấy số của đồng nghiệp.
12. **Số chưa lưu luôn tìm lại được.** Dòng có số chưa lưu không bị lọc Cần xử lý giấu đi, dù chuyến vừa có giá của đồng nghiệp. Xem tháng khác thì đầu sổ vẫn nêu còn số chưa lưu, như
    câu "Chưa lưu …" của đường hôm nay.
13. Ô số chỉ có một đường nhập: Ctrl, Shift hay Alt + bấm không được mở ô nhập cũ.

Điểm 11 tới 13, mục 6 điểm 10, 11 và câu "vẫn dừng" ở mục 7 thêm sau lượt review độc lập 1/1/2027; ca suốt đường ở
[`test_pg_v7_nhap_lieu_canh_bao.py`](../cong-no-web-handoff/tools/test_pg_v7_nhap_lieu_canh_bao.py).

Ca bắt buộc nằm ở [`hai-may.js`](../scripts/kiem-nhap-lieu/hai-may.js): hai lõi riêng, một máy chủ giả. Lõi thật chạy đúng các ca đó; PostgreSQL thật có ca hai phiên chồng nhau; trang có ca hai trình duyệt.

## 11. Chặng 6: gỡ gì, còn gì

ĐỀ XUẤT của Claude 1/1/2027, đã có mã ở PR 1241, chưa merge, chưa triển khai. Công tắc, và đường cũ trong `edit-ui`, `fee-ui`, `hoan-tac-ui`, `cau-hoi-mo`, `api.js`, đã gỡ 2/1/2027, cùng `loi-bong`, `gia-cho-ui`, `phi-cho-ui`; lệnh ghi cuối trong `khung-phi-gui` cũng đã gỡ (mức trần một cửa: ghi 0).

| Phần | Kết cục |
| --- | --- |
| `?nhap-loi=1`, `WEBDEBIT_NHAP_LOI` và mọi nhánh "đường cũ" của ô giá, phí, nội địa, ngày | Xóa. Trang chỉ còn một đường |
| `so-khach-v7-loi-bong.js` (chạy bóng) | Xóa cùng test của nó: không còn đường cũ để so |
| `so-khach-v7-gia-cho-ui.js`, `so-khach-v7-phi-cho-ui.js` | Xóa. Phần vẽ và lời lõi còn dùng chuyển sang `loi-ve`; dời tiêu điểm chuyển sang `loi-dom` |
| Lệnh ghi giá, phí, ngày trong `edit-ui`, `fee-ui`, `khung-phi-gui`, `hoan-tac-ui`, `cau-hoi-mo` | Gọi ý định của lõi; tên lệnh không còn ở các file này |
| Hàng đợi chung trong `so-khach-v7-api.js` | Giữ cho lệnh không thuộc lõi (phiếu thu, xóa dòng, ô chữ…), cùng một kênh với tầng gửi. Phần chỉ phục vụ giá và phí theo đường cũ thì xóa |

**Bốn lệnh không qua lõi vẫn chỉ được viết ở tầng gửi** (`so-khach-v7-loi-gui.js`), để mức trần `ghi` của `lint:cua` về đúng 0 mà không cần danh sách ngoại lệ:

- `chu(hàng, trường, chữ)`: ô chữ của chuyến và dòng sổ gốc. Chỉ nhận tên trường chữ; `unit_price_vnd`, `event_date`, nội địa thì ném lỗi.
- `doiLoai(khoản, loại mới, số, ghi chú)`: đổi loại của một khoản. Cùng loại thì ném lỗi, vì việc đó là của lõi.
- `xoaNhieu(các khoản)`: từ hai khoản. Một khoản thì ném lỗi, vì việc đó là của lõi.
- `themNhieu(các hàng, loại, số, ghi chú)`: thêm một khoản vào từ hai hàng một lượt (khung phí nhiều chuyến). Một hàng thì ném lỗi, vì việc đó là của lõi.

**Chứng minh đã gỡ**, đủ cả năm:

1. `lint:cua` báo `ghi 0` và file mức trần không còn mục `ghi` nào; thử cài lại một lời gọi `quick('price', …)` ở `edit-ui` thì đỏ.
2. Không còn chữ `nhap-loi` trong mã trang, gói dựng sẵn và bộ test.
3. Bốn hàm trên bị gọi sai việc (trường tiền, cùng loại, một khoản, một hàng) thì ném lỗi, có ca thử cho từng hàm.
4. Mỗi test cũ bị xóa đều có tên test mới giữ hành vi đó, hay lý do hành vi đó không còn; bảng này nằm trong PR.
5. Toàn bộ ca của `test_pg_v7_nhap_lieu.py` đạt trên bản không còn công tắc, trên PostgreSQL 18.

Lùi bản: trang mới gặp máy chủ cũ thì mọi lệnh bị trả 422, không ghi gì, số còn tại ô kèm "chưa lưu" (thử 1/1/2027, PostgreSQL 17). Vì vậy lùi thì lùi trang trước, máy chủ sau.
