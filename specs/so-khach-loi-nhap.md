# Lõi nhập liệu Sổ khách: giao thức và ranh giới

Hướng ĐÃ CHỐT ở [`NHAP-LIEU-01`](../docs/decisions/nhap-lieu-01.md) (1), (10). Chi tiết kỹ thuật dưới đây do Claude đặt, 1/1/2027, chưa có mã. Bất biến I1 tới I7 và bộ kiểm ở [spec toàn vẹn nhập liệu](kiem-nhap-lieu.md).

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
- `op`: `set`, `clear`, `add`, `void`, `move` (đổi ngày). Hoàn tác là một ý định mới có `source: 'undo'`, `saw` là số lệnh gốc đã để lại.
- `source`: `type`, `paste`, `undo`.

| Kết quả | Là kết thúc | Nghĩa |
| --- | --- | --- |
| `saved` | có | Máy chủ đã ghi, kèm `version` |
| `same` | có | Sổ đã có đúng số đó (`NO_CHANGE`) |
| `conflict` | có | Ô không còn như đã thấy (`CELL_CHANGED`) |
| `refused` | có | Máy chủ từ chối vì lý do khác, kèm mã |
| `dropped` | có | Chưa gửi và sẽ không gửi, kèm lý do |
| `unknown` | không | Mất trả lời. Chỉ gửi lại cùng `id` |

Mỗi ý định có đúng một kết quả kết thúc. `conflict`, `refused`, `dropped` ở lại màn tới khi gõ lại lưu được hoặc người dùng bấm ×.

## 4. Máy chủ

Thân lệnh thêm trường tùy chọn `saw`. Áp cho `trips/price`, `trips/fees/set`, `trips/fees/replace`, `trips/fees/void`, `trips/info` (chỉ `event_date`), `legacy/edit` (đơn giá, ngày).

1. Không có `saw`: y như hôm nay, kể cả so phiên bản cả sổ. Trang cũ không được nới gì.
2. Có `saw`: giữ khóa dòng sổ và xét `idempotency_key` trước như cũ. `expected_version` lớn hơn bản hiện hành thì `STALE_LEDGER`; nhỏ hơn hoặc bằng thì đi tiếp.
3. Đọc ô **sau khi** đã giữ khóa, so với `saw`, rồi ghi trong cùng giao dịch. Khác thì `CELL_CHANGED` (409), không ghi gì, không đổi phiên bản.
4. Mọi phép kiểm khác giữ nguyên: quyền, khóa tháng, chuyến chờ kiểm, dấu của phí, trần tiền.
5. Có `saw` thì lệnh giá **không** nhận `other_fee_vnd`: máy chủ giữ nguyên phụ phí đang có. Lệnh giá không còn mang phụ phí cũ đi đè.
6. `saw` nằm trong phần băm của khóa: cùng khóa mà khác `saw` thì `IDEMPOTENCY_CONFLICT`. Không có `saw` thì băm phải y như hôm nay, để lệnh gửi lại qua lúc triển khai vẫn khớp.
7. `trips/fees/add` không ghi đè số nào nên chưa có `saw`: giữ so phiên bản cả sổ.

Thứ tự lên web: SQL trước (tham số mới có mặc định, API cũ gọi được), rồi API, rồi trang. Lùi thì ngược lại.

## 5. Ranh giới

| Lớp | File | Được làm | Cấm |
| --- | --- | --- | --- |
| Lõi | `so-khach-v7-loi-nhap.js` | Nhận sự kiện, trả tác dụng (`focus`, `send`, `notice`, `ask`) | `document`, `window`, `fetch`, `Date`, `Math.random`, hẹn giờ |
| DOM | `so-khach-v7-loi-dom.js` | Đổi phím và chuột thành sự kiện; thực thi `focus` | Gửi lệnh, tự chọn ô kế |
| Gửi lệnh | `so-khach-v7-loi-gui.js` | Đổi ý định thành thân lệnh, gửi, đổi trả lời thành kết quả | Đụng DOM, sửa `saw` |
| Chạy bóng | `so-khach-v7-loi-bong.js` | Đưa cùng sự kiện vào lõi, đếm chỗ lệch với đường cũ | Gửi lệnh, đặt con trỏ, ghi giá hay tên khách ra log |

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
2. Vẽ lại bảng hay máy chủ trả lời mà thứ tự không đổi thì không bao giờ dừng.
3. Ô nhân viên tự bấm chọn, hoặc đã gõ chữ số đầu, luôn là chắc chắn. Ô máy đưa tới mà chưa gõ gì thì dừng khi hàng ngay trên nó không còn là hàng vừa xong.
4. Chuyến đang gõ bị xóa khỏi sổ: cả số đang gõ chuyển sang khay và gõ tiếp ở đó, không cắt đôi. Số vừa đặt từ khay cũng về khay.
5. Khay giữ từng số riêng, theo thứ tự gõ; Enter là hết một số. Số chỉ rời khay khi vào ô hoặc người dùng bấm ×.
6. Lần bấm chọn ô ngay sau khi dừng đặt số đầu tiên của lượt dừng đó vào ô, `saw` chụp lúc bấm. **Chưa Enter thì chưa phải lệnh ghi**: bấm sang ô khác thì số đi theo,
   Esc thì số về khay, gõ thẳng thì số mới thế chỗ và số cũ về khay (không nối vào nhau).
7. Các số còn lại, và số rơi vào khay vì lý do khác (gõ dưới hộp, sau dòng cuối), không tự bay vào ô: bấm số đó trong khay thì nó vào ô đang chọn, Enter mới gửi.
8. Dán nhiều giá dùng cùng mốc: tới hàng không còn chắc thì các giá từ đó trở đi vào khay.
9. Chuyến do chính người đang gõ đổi ngày rồi nhảy chỗ không tính là xáo trộn (làm ở chặng 4, cùng câu đổi ngày hai lần).

Hai ca bắt buộc nằm ở [`doi-chuyen.js`](../scripts/kiem-nhap-lieu/doi-chuyen.js), chạy cho cả thêm, xóa, đổi chỗ: đổi chuyến **trước** chữ số đầu (0 lệnh ghi, số ở khay, chọn ô rồi
Enter thì đúng một lệnh vào ô đã chọn) và **sau** chữ số đầu (đúng một lệnh, đủ chữ số, đúng chuyến). Mô hình đã chạy; lõi thật và trang phải chạy cùng hai ca đó.

## 7. Chỗ chờ người dùng chọn

Lõi nhận `policy` bắt buộc, không có mặc định; thiếu thì ném lỗi. Bộ kiểm chạy đủ các giá trị. Nhờ vậy viết được lõi mà không đoán thay người dùng.

| `policy` | Giá trị | Câu còn mở |
| --- | --- | --- |
| `conflict` | `cell`, `queue` | I7: một ô xung đột thì các ô khác có đi tiếp không |
| `arrows` | `ignore`, `commit` | ↑↓ lúc đang gõ dở |
| `secondMove` | `hold`, `replace` | Đổi ngày lần hai khi lần đầu chưa xong |

Phụ phí lạ và v462 (giá trống, xóa giá) chưa có giá trị nào để chọn: giữ đúng hành vi hiện nay.
