# Trang Chưa giá: gõ giá mọi sổ ở một chỗ (CHUA-GIA-01)

Trạng thái: mục đích ĐÃ CHỐT, cách bày ĐỀ XUẤT ([`CHUA-GIA-01`](../docs/decisions/chua-gia-01.md), 18/12/2026).

## Người dùng và luồng (bước 1)

**Ai, khi nào:** người nhập (vai người dùng, không vào được Việc cần làm), vài lần một tuần, khi có giá từ booking hay từ người điều xe.

**Vấn đề, đo trên `hao` 17–18/12/2026 (chỉ đọc, chỉ số đếm):**

| Đo | Số |
| --- | ---: |
| Chuyến chưa giá, mọi tháng | 218 chuyến, 31 sổ |
| Chuyến tháng 12 chưa giá | khoảng ba phần tư |
| Giá được gõ sau ngày chuyến | khoảng 8 ngày, có chuyến hơn 20 ngày |
| Chuyến chưa giá có giá booking đọc được | 163/217 |
| Thêm chuyến có giá chuyến web trước cùng tuyến | 31/217 |
| Số hàng khi gom theo tuyến và giá booking | 81 |
| Chuyến có giá từ 1/11 bằng đúng đơn giá chuyến web trước cùng tuyến | 160/197 |
| Nếu lấy cả dòng sổ gốc làm "chuyến trước" | 4/20 đúng, nên không dùng |

Người nhập phải mở từng sổ, tìm chuyến trống, gõ từng ô. Chỗ gõ một giá cho cả tuyến đã có nhưng nằm ở Việc cần làm. Chuyến chưa giá không vào nợ, nên nợ đang thấp hơn thật.

**Câu hỏi người dùng mang tới:** sổ nào còn chuyến chưa giá; chuyến này giá bao nhiêu, căn cứ vào đâu; ghi xong nợ lên bao nhiêu.

**Luồng:**

1. Bấm Chưa giá ở menu, hoặc viên chuyến chưa giá ở Tổng quan. Bảng gom theo khách, khách nhiều chuyến trước.
2. Ô giá có sẵn gợi ý chữ nhạt. Đúng thì Enter (hay tích ô Ghi), con trỏ xuống hàng dưới. Khác thì gõ đè. Mũi tên lên xuống đi qua mà không nhận.
3. Hàng đã nhận chữ đậm, có dấu tích; tên khách hiện "Còn nợ trước → sau"; nút đầu trang đếm "Ghi n chuyến" và tổng tiền thêm vào nợ.
4. Một chuyến trong tuyến khác giá: bấm "n chuyến" để bung, sửa riêng chuyến đó. Ô tuyến ghi "nhiều giá".
5. Bấm Ghi. Chuyến đã ghi rời bảng, dải kết quả có Hoàn tác. Hoàn tác thì giá quay lại ô, chưa tích.

**Bị chặn:** ô sai dạng thì viền đỏ và câu nhắc tại ô; giá dưới 1 triệu hay trên 1 tỷ thì hỏi "450.000 đ?", phải tự tích mới ghi; chuyến đã có phụ phí thì không gõ phụ phí đè được; ô trống thì không tích được.

## Hai cách tổ chức đã cân nhắc

- **Mở Việc cần làm cho người nhập:** không phải làm trang, nhưng trang đó còn việc quản trị khác, mỗi lần chỉ mở một sổ, và ghi từng tuyến một.
- **Một bảng mọi sổ (chọn):** nhìn một lần thấy hết, gõ liền tay như Excel, ghi một lần. Đổi lại phải đọc từng sổ nên bảng hiện dần (đo: hàng đầu dưới 1 giây, đủ 31 sổ khoảng 4 giây).

## Đầu ra

Người nhập ghi giá cho nhiều sổ bằng một màn, một lần bấm ghi, thấy căn cứ của giá và nợ trước → sau, sai thì hoàn tác được ngay.

## Đối chiếu dữ liệu và code hiện có (bước 2)

- Sổ nào còn chuyến chưa giá: `GET /api/v7/dashboard` → `todo.missing_price`. Chi tiết: `GET /api/v7/ledger?customer=` (đã có bộ nhớ đọc theo sổ), bốn sổ một lúc. Không thêm API.
- Gom tuyến và giá chuyến trước: `InboxTable.priceGroups`. Giá booking: `SoKhachV7Model.bookingHint`. Tiền chuyến: `SoKhachV7Model.tripAmount`. Trang chỉ tách thêm theo giá booking (`chua-gia-model.js`).
- Chuyến trước có phụ phí thì chỉ gợi ý đơn giá: phụ phí là của riêng chuyến đó.

## Giao tiếp frontend–backend (bước 5)

- Ghi: mỗi chuyến một `POST /api/v7/trips/price` `{customer_id, expected_version, idempotency_key, trip_id, unit_price_vnd, other_fee_vnd}`; trong một sổ ghi lần lượt, lệnh sau mang `version` lệnh trước trả về; tối đa ba sổ một lúc. Khóa 64 ký tự hex để Hoàn tác nhận được.
- `STALE_LEDGER` (máy hay người khác vừa ghi sổ): đọc lại sổ, chuyến vẫn chưa giá thì ghi tiếp bằng khóa mới; chuyến đã có giá thì bỏ, báo tại sổ đó. Không đè giá người khác.
- Mất mạng: giữ nguyên thân lệnh chưa rõ kết quả; bấm Ghi lần nữa gửi đúng lệnh đó, máy chủ trả kết quả đã lưu nếu đã ghi.
- Lỗi khác: sổ đó dừng, câu của máy chủ hiện dưới tên khách; sổ khác ghi tiếp.
- Hoàn tác: mỗi sổ một `POST /api/v7/sheet/batch/undo`. Sổ có thêm việc khác từ lúc ghi thì đọc phiên bản mới và gửi lại một lần; máy chủ từ chối nếu giá của chính các chuyến đó đã đổi.

## Hành vi và bất biến

- VND nguyên; ô trống là không ghi, không phải 0; không gõ phụ phí thì giữ phụ phí đang có (trống vẫn trống).
- Không đụng chuyến chờ kiểm, dòng phí lẻ, dòng sổ gốc, chuyến đã có giá.
- Sổ có VAT: số nợ sau ghi "chưa VAT" vì máy chủ cộng VAT khi ghi.
- Giá đã tích được giữ nguyên tới lúc ghi, kể cả khi booking đổi giá sau đó; ô chưa tích thì theo booking mới.
- Tích cả hàng hay cả sổ không nhận hộ chuyến đang gõ sai hoặc còn câu hỏi đơn vị.
- Bấm Ghi lúc sổ khác còn đang đọc thì chờ đọc xong rồi gửi. Ghi xong mà đọc lại lỗi thì chuyến đã ghi vẫn rời bảng, số còn nợ của sổ để trống.
- Đọc lại (nút, hay quay lại tab sau một phút) không mất chữ đang gõ và dấu tích, không đổi thứ tự sổ. Rời trang khi còn dấu tích thì trình duyệt hỏi.

## Tiêu chí nghiệm thu

- [x] `test-chua-gia-model.js`: đọc ô giá, gom hàng, gợi ý, nợ trước → sau, lệnh ghi.
- [x] `test-chua-gia-browser.js`: cả luồng trên, kể cả ô sai, giá lạ, ghi nhiều sổ một lượt, sổ vừa đổi, mất mạng, đọc lỗi, mọi bề rộng từ 360 đến 1280.
- [x] Mở với sổ thật chỉ đọc (mọi lệnh ghi bị chặn): đủ sổ, không cuộn ngang ở 1265 và 390.
- [ ] Bước 8: người nhập ghi giá vài tuyến thật, kiểm Lịch sử và tổng nợ.
