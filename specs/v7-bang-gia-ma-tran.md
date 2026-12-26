# V7: khung Bảng giá dạng ma trận (phương án B)

Từ 24/12/2026 bố cục theo [`BANG-GIA-07`](../docs/decisions/bang-gia-07.md): mở ra là một bảng để đọc, đổi giá là màn riêng. Mục Bố cục, Luồng, Lỗi, Trạng thái dưới đây đã viết lại theo đó; phần còn lại (đối chiếu dữ liệu, bước xem lại, dải nơi đi ngoài bảng, bằng chứng tháng 11) giữ nguyên.

Trạng thái ban đầu: bố cục **ĐÃ CHỐT** ở [`BANG-GIA-05`](../docs/decisions/bang-gia-05.md) (người dùng chọn "Làm phương án B" trong chat 13/11/2026 sau khi xem 3 phương án trên canvas). Chi tiết hành vi dưới đây là **ĐỀ XUẤT** của Claude theo [`CLAUDE-ALL-01`](../docs/decisions/claude-all-01.md). Không đổi luật tiền: [`BANG-GIA-01`](../docs/decisions/bang-gia-01.md) … [`BANG-GIA-04`](../docs/decisions/bang-gia-04.md) giữ nguyên, hợp đồng `GET/POST /api/v7/price-table` giữ nguyên ([spec gốc](v7-bang-gia-hieu-luc.md#giao-tiếp-frontendbackend-giai-đoạn-1-đã-code)).

## Bài toán (bước 1)

- **Người dùng:** người nhập trên 40 tuổi, màn 1280×720 nhưng Chrome chỉ thấy khoảng 1280×560 có thanh cuộn dọc 15px. Mở Bảng giá vài lần một tháng: khi khách báo giá mới (đổi đợt), khi nạp lần đầu từ Sheet, khi thấy chuyến "ngoài bảng giá".
- **Câu hỏi mang tới, theo thứ tự:** (1) giá đang dùng của nơi đi X là bao nhiêu; (2) đợt mới khác đợt cũ ở đâu; (3) lưu thì chuyến nào trong sổ đổi tiền; (4) shipper nào đang lấy giá TT, có tên viết lệch không.
- **Hành động chính:** đổi giá từ ngày (thêm đợt) và Lưu. Phụ: dán từ Sheet, sửa một ô, thêm nơi đi, khai shipper TT.
- **Vấn đề của lưới phẳng (bằng chứng):** mỗi dòng lặp Từ ngày/Đến ngày, dòng hết hạn trộn với dòng đang dùng; "Đổi giá từ ngày…" chép cả khối xuống cuối bảng nên không thấy giá mới khác giá cũ ở đâu; lỗi tô đỏ cả ô theo dòng, chữ lỗi ở cột Tình trạng tận bên phải; danh sách "shipper trong sổ đang lấy giá khách" (`book_shippers`) không còn trên màn dù spec gốc yêu cầu; lưu là tiền đổi ngay, chỉ báo sau khi đã ghi.
- **Hình dạng dữ liệu thật** (đo 13/11/2026 bằng `GET /api/v7/price-table` chỉ đọc trên `hao`, chỉ ghi số tổng hợp): 3 sổ có bảng giá; mỗi sổ 1–3 đợt, 1–14 cặp nơi đi/nơi đến; mỗi đợt có một cặp (Từ, Đến) chung cho mọi nơi đi trong đợt; phủ không đều (trong một sổ 10 cặp có ở cả 3 đợt, 2 cặp ở 2 đợt, 1–2 cặp chỉ ở 1 đợt); chưa sổ nào dùng Nơi đến; có đợt chỉ có giá TT cho một nơi đi; tên nơi đi dài nhất 20 ký tự, chưa có chữ Hán; tên khác (alias) chưa dùng.

## Bố cục (bước 2, ĐÃ CHỐT hướng)

Bốn màn trong cùng một khung, vẽ từ cùng một bảng đang giữ ở trang; mỗi màn một việc. Khung ghim mép trên màn, rộng vừa bảng.

**1. Xem** (lúc mở, không có ô gõ). Thứ tự nhìn: giá đang dùng, đậm, ngay cạnh tên nơi đi; rồi các đợt cũ để so; rồi ai trả giá nào.

- **Hàng** = một cặp Nơi đi · Nơi đến; cột đầu dính trái khi cuộn ngang. Cột Nơi đến chỉ hiện khi sổ có dùng; trống là giá chung của nơi đi (`BANG-GIA-04`), hàng có nơi đến riêng nằm ngay dưới hàng giá chung.
- **Khối cột** = một đợt giá, mới nhất trước; giữa hai khối là khe trắng. Đầu khối: xanh đậm "Đang dùng từ 01/12", vàng "Sắp dùng …", xám đậm là đợt cũ, chỉ ghi ngày. Trong khối là Giá khách rồi Giá TT. Chỉ đợt đang dùng có màu và chữ đậm: cột giá TT nền xanh rõ, đầu cột xanh; đợt cũ cả khối xám, chữ nhạt, cột giá TT xám đậm hơn một bậc; đợt sắp dùng chữ thường, giá TT nền xanh nhạt. Mỗi khối kẻ ô như Excel. Loại giá không có giá nào trong cả bảng thì không có cột; bảng không có giá TT thì không nhắc tới giá TT.
- **Khoảng ngày của khối:** trục ngày cắt ở mọi chỗ có đợt `(valid_from, valid_to)` bắt đầu hay kết thúc (`spansOf`), nên giá khách và giá TT đổi khác ngày nhau thì khối nào cũng hiện đủ hai giá đang có hiệu lực. Hai khối liền ngày giá y hệt vẫn là hai khối: gộp thì sửa một đợt mà tưởng cả hai. Mặc định ba khối gần nhất (màn từ 760px trở xuống mà có hai loại giá thì hai), luôn có khối đang dùng; "Xem N đợt cũ hơn" mở hết. Đợt có ngày sai (vừa dán) đứng đầu, đầu khối vàng, ghi nguyên chữ đã dán.
- **Ô**: giá đang dùng đậm và to hơn. Trống là "—" (NULL không phải 0). "Chưa có" màu vàng chỉ khi không đợt đang dùng nào giữ giá đó. Bấm một số là mở màn sửa đúng đợt đang giữ số đó, đúng ô; bấm đầu khối là sửa cả đợt (hai giá đến từ hai đợt khác ngày thì chỉ loại giá của đợt mới hơn).
- **Hàng "So với trước"** ghim đáy bảng: mọi nơi cùng một mức thì "Giảm N", không thì "Đổi 4 nơi", "Không đổi". So từng nơi với giá liền trước của chính nơi đó.
- **Chú thích** trên bảng: "Giá khách · Mọi shipper", "Giá TT · Riêng A, B", nút **Sửa** mở màn 3.

**2. Đổi giá / Sửa đợt / Tạo bảng giá.** Một đợt mỗi lúc. Trên cùng là Từ ngày với hai nút "Hôm nay" và ngày đầu tháng sau; đợt đã có thì thêm Đến ngày và **Xóa đợt này**. Bảng: giá trước nền xám, giá mới trong ô viền; ô đã đổi nền vàng, cạnh nó "Giảm N". Chỉ hiện giá TT (sổ có giá TT) hoặc giá khách; ô tích dưới bảng bật loại kia, bỏ tích thì loại đó về như lúc vào màn. Không đợt nào còn dùng thì hiện cả hai loại, không có ô tích. "+ Thêm nơi đi" ở cuối; "+ Cột nơi đến" hiện sau khi đã thêm nơi đi. Tên nơi đi là chữ, bấm vào mới sửa được.

**3. Ai tính giá TT?** Mỗi shipper một ô tích, kèm số chuyến; tên gần giống một shipper giá TT thì có dòng "Gần giống …". Lúc mở giá TT trước, rồi nhiều chuyến trước; tích thì tên đứng yên. Dưới cùng là ô thêm tên chưa có trong sổ. Màn này mở bằng nút **Sửa** ở màn 1, hoặc máy tự hỏi khi bấm **Tiếp tục** mà có giá TT bắt đầu hay đổi trong khi chưa shipper nào tính giá TT (giá đó không áp cho chuyến nào): gõ, dán từ Sheet, dùng lại giá đã hết hạn, sửa lỗi ở đợt khác đều hỏi, phải chọn ít nhất một shipper mới đi tiếp. Chỉ đổi giá khách hay đổi tên nơi đi thì không hỏi. Hủy câu hỏi thì về màn trước và shipper vừa tích cũng thôi: đổi ý không dùng giá TT mới nữa thì không shipper nào bị sang giá TT.

**4. Lưu thay đổi này?** Xem mục Bước xem lại.

**Chân khung** của màn 2 và 3: một câu (lỗi, câu báo, "Đổi N giá" hoặc câu hỏi), **Hủy**, **Tiếp tục**. Để ở chân vì hiện hay tắt đều không được đẩy hàng đang gõ. Màn 1 không có chân, trừ khi vừa dán từ Sheet mà chưa lưu.

## Luồng người dùng

| Việc | Thao tác | Kết quả trên màn |
| --- | --- | --- |
| Mở | Nút **Bảng giá** (hình nhãn giá) trên thanh chuyến | "Đang đọc bảng giá…" rồi màn Xem; lỗi đọc thì báo và không cho sửa |
| Đổi giá | **Đổi giá** → chọn ngày → gõ giá, Enter xuống hàng → **Tiếp tục** → **Lưu** | Đợt mới chép giá từ các đợt còn dùng, riêng từng loại giá (hai loại có thể do hai đợt khác ngày giữ); các đợt đó kết thúc ngày liền trước (Q6 của `BANG-GIA-01`), sửa ngày thì ngày kết thúc đi theo. Hủy thì các đợt đó còn dùng như trước. Gõ đúng ngày bắt đầu của đợt đang dùng thì lưu vào chính đợt đó; gõ sai hay trùng ngày thì báo ngay ở màn đổi giá, quay lại từ bước xem lại cũng về màn đó |
| Đổi giá khi mọi đợt đã hết hạn | Như trên | Chép các đợt hết hạn sau cùng, hiện cả hai loại giá; để nguyên giá cũ rồi lưu cũng được, bước xem lại liệt kê từng giá dùng lại |
| Sửa một giá, ngày một đợt | Bấm vào số, hoặc ngày ở đầu khối | Màn sửa của đợt đó, con trỏ ở đúng ô |
| Xóa một đợt | Bấm ngày ở đầu khối → **Xóa đợt này** | Sang bước xem lại; quay lại thì đợt còn nguyên |
| Thêm nơi đi | **+ Thêm nơi đi** | Hàng trống cuối bảng, con trỏ ở ô tên, hiện cả hai loại giá. Hàng không gõ giá thì không lưu |
| Bỏ một nơi đi khỏi một đợt | Xóa trắng giá của nơi đó | Ô trống là chưa có giá |
| Đổi shipper giá TT | **Sửa** cạnh "Giá TT" → tích → **Tiếp tục** | Bước xem lại nói ai sang giá TT, ai về giá khách |
| Tạo bảng giá | **Tạo bảng giá** | Điền sẵn nơi đi của các chuyến trong sổ, nhiều chuyến trước. Tích "Có shipper giá riêng (giá TT)" thì phải chọn shipper rồi mới xem lại |
| Nạp cả bảng từ Sheet | Dán vùng Sheet vào ô dán (sổ chưa có bảng giá) hoặc vào khung đang mở | Cùng (Từ, Đến) thành một đợt, cùng (Nơi đi, Nơi đến) thành một hàng; ô cùng đợt cùng hàng bị thay. Hiện ở màn Xem để soát, "Chưa lưu" ở chân. Đang gõ dở thì không nhận, để không mất giá vừa gõ |
| Dán vài ô | Đứng ở ô giá hoặc ô tên, Ctrl+V | Điền sang phải và xuống dưới theo các ô đang hiện. Có cột tên thì các dòng vừa dán đứng liền nhau từ hàng đang đứng, đúng thứ tự dán, nên dán tên và giá thành từng lượt cũng như dán cùng lúc; nơi đã có thì cả hàng dời theo. Dòng trống ở giữa giữ chỗ; một nơi hai lần thì hai hàng và báo "có hai hàng". Vùng rộng hơn số cột đang hiện thì không dán gì và nói rõ |
| Rời khi đã gõ | Hủy, mũi tên quay lại, × hoặc Esc (bấm ra ngoài không làm gì) | Chân khung hỏi "Bỏ N giá đã gõ?": **Ở lại** / **Bỏ** |

## Đối chiếu dữ liệu

| Trên màn | Nguồn | Ghi chú |
| --- | --- | --- |
| Cột đợt | `price_table.periods[]` (`valid_from`, `valid_to`) | Một đợt server = một cột. Gửi lại: mỗi cột còn giá thành một `period`; cột không còn ô giá nào thì không gửi (bỏ đợt) |
| Hàng | cặp (`rates[].location`, `rates[].destination`) | Thứ tự hàng: theo `locations[]` như server trả, cùng nơi đi thì giá chung trước rồi nơi đến A→Z |
| Ô giá | `rates[]` với `tier` = `khach`/`tt` | Ô trống không gửi dòng (NULL ≠ 0); "60,000,000", "60.000.000", "60000000" đều đọc được |
| Tên khác của nơi đi | `locations[].aliases` | Không hiện, gửi lại nguyên như đã lưu theo tên nơi đi |
| Shipper áp giá TT | `tt_shippers` | Chuẩn hóa như server: hoa, gộp khoảng trắng |
| Shipper trong sổ | `book_shippers[]` (`name`, `trip_count`) | Lấy giá khách = không có trong danh sách TT đang sửa (tính tại trang, chỉ để soát tên; server vẫn quyết giá) |
| Trạng thái đợt | `valid_from`/`valid_to` so với hôm nay giờ VN | Chỉ để đọc, không phải luật tra giá |

Payload `POST /api/v7/price-table` giữ đúng hình dạng hiện có: `{tt_shippers, locations: [{name, aliases}], periods: [{valid_from, valid_to, rates: [{location, destination, tier, unit_price_vnd}]}]}`.

## Lỗi (một câu ở chân khung, viền đỏ ở đúng ô)

Kiểm ở trang như server để chặn trước khi gửi; server vẫn kiểm lại. Chân khung nói lỗi đầu tiên, còn nữa thì "(và N lỗi khác)", kèm nút **Sửa** đưa con trỏ tới chỗ sai. **Tiếp tục** khi còn lỗi cũng đưa con trỏ tới đó và không gửi gì.

| Lỗi | Viền đỏ | Chữ |
| --- | --- | --- |
| Ngày trống, sai, Đến trước Từ | Ô ngày | "Chưa có ngày bắt đầu" (chỉ báo sau khi bấm Tiếp tục), "Từ ngày chưa đúng", "Đến ngày chưa đúng", "Đến ngày đang trước Từ ngày" |
| Giá mới không sau đợt đang dùng | Ô ngày | "Từ ngày phải sau 10/10/2026" (đợt cũ không bị đóng) |
| Giá không đọc được, âm, lẻ | Ô giá | "DAK LAK: giá khách chưa đúng" |
| Có giá mà thiếu nơi đi; hai hàng cùng nơi đi + nơi đến | Ô tên | "Có giá mà chưa có tên nơi đi", "DAK LAK có hai hàng" |
| Trùng ngày cùng nơi đi + nơi đến + loại giá (`BANG-GIA-04` mục 4) | Hai ô ngày và các ô giá trùng | "DAK LAK: đợt 01/10/2026 trùng ngày đợt 15/09/2026" |

## Trạng thái

- **Đang tải:** tên khung và "Đang đọc bảng giá…"; chưa hiện bảng để không gõ vào bảng sắp bị thay.
- **Sổ chưa có bảng giá:** nút "Tạo bảng giá", bên dưới là ô dán và hình vùng Sheet.
- **Lỗi server khi lưu:** về màn đang gõ, giá giữ nguyên, câu lỗi ở chân khung; `NO_CHANGE` → "Bảng giá không có gì thay đổi"; `STALE_LEDGER` → "Sổ vừa thay đổi ở nơi khác nên chưa lưu…"; mất mạng → "Chưa rõ đã lưu chưa…".
- **Esc:** rời bước xem lại, rồi câu hỏi, rồi màn sửa, rồi mới đóng khung. Đang ghi thì không đóng được.
- **Màn hẹp:** từ 1265px ba đợt hai loại giá vừa khung, 655px hai đợt vừa khung; mở thêm đợt cũ hay xem trên điện thoại thì cuộn ngang, cột tên đứng yên.
- **Sổ chưa có shipper:** màn 3 có câu "mọi chuyến lấy giá khách".

## Bước xem lại trước khi lưu (PR b)

Người dùng thấy trước khi ghi: bảng giá đổi gì, số chuyến tự đổi giá, tổng còn nợ tăng/giảm, số chuyến tháng khóa không đổi, số chuyến giữ giá gõ tay khác bảng, số chuyến bảng mới không còn giá, danh sách chuyến trước → sau (thu gọn, bấm mới mở); nút "Lưu và đổi giá N chuyến" (không có chuyến nào đổi thì "Lưu").

**Cách lấy số liệu (ĐỀ XUẤT, chọn):** hàm SQL mới `sokhach.preview_price_table(customer_id, expected_version, price_table)` gọi **chính** `save_price_table` trong một khối con PL/pgSQL, đọc `get_price_status` sau khi lưu, rồi ném lỗi để PostgreSQL hoàn tác khối con và trả kết quả. Lý do:

- Một đường quy tắc: số xem trước là số của đúng hàm sẽ ghi (`_reprice_from_table`, `_lookup_price`), không viết lại quy tắc ở hàm thứ hai hay ở trang (trang không tự tính tiền).
- Không đổi tầng psql của API (`ARCH-01`: mọi lệnh bọc `BEGIN … COMMIT`); gọi `save_price_table` rồi `ROLLBACK` ở API sẽ phải thêm một kiểu chạy riêng chỉ cho một route.
- Kiểm được bằng harness PostgreSQL: gọi xem trước rồi so số dư, `version`, `event`, giá chuyến không đổi; rồi lưu thật và so kết quả trùng số xem trước.

Lưu thật vẫn gửi `expected_version` và đúng bảng của lúc xem; sổ đổi giữa chừng thì `STALE_LEDGER` như hiện nay. Cần migration nên triển khai tay theo [`DEPLOY-CLAUDE-01`](../docs/decisions/deploy-claude-01.md).

Đã làm (PR b): `POST /api/v7/price-table/preview` cùng thân lệnh với lưu, trả `{price_table, version (không đổi), repriced_trips (+tier), repriced_delta_vnd, locked_trips, no_price_trips, typed_trips, ready_count, ready_total_vnd}`; lỗi bảng trả như lệnh lưu và trang quay về lưới kèm câu báo. Máy chủ chưa có hàm (DB chưa nâng) hoặc lỗi khác: bước xem lại vẫn hiện bảng đổi gì, ghi "Chưa tính được, lưu xong sẽ báo từng chuyến" và cho lưu như trước. Esc hoặc **Quay lại sửa** trở về màn đang gõ, giá giữ nguyên. Phần "Bảng giá thay đổi gì" so bảng đã lưu với bảng sắp gửi tại trang (dữ liệu bảng, không phải tiền). So giá có hiệu lực **từng ngày**, không so từng đợt: giá nào bắt đầu, đổi hay dừng đều liệt kê, kể cả loại giá màn gõ không hiện; khoảng ngày không trùng một đợt thì bảng ghi "Từ … đến …".

## Hai thứ Claude tự thêm trong mockup

Người dùng trả lời trong chat 13/11/2026 câu hỏi có làm hai thứ này không: "Chỉ dải nơi đi".

- **Dải nơi đi ngoài bảng — ĐÃ CHỐT, làm (PR c).** Ngay trên lưới (trong mép 560): "N chuyến chưa có giá vì nơi đi ngoài bảng: PHU YEN (2 chuyến), KON TUM (1 chuyến)." kèm nút **Thêm K nơi đi này**. Nguồn: chuyến có `lookup.reason = UNKNOWN_LOCATION` và chưa có đơn giá trong `GET /api/v7/price-table/status` (server tra), gom theo nơi đi đã chuẩn hóa (hoa, gộp khoảng trắng), bỏ nơi đi đã có hàng trên lưới; quá 5 nơi đi thì ghi "và M nơi đi khác". Nút chỉ thêm hàng trống (không tự điền giá, không ghi gì cho tới khi lưu), con trỏ ở ô Giá khách của đợt mới nhất; nơi đi đã có hàng thì dải tắt. Không có chuyến nào như vậy thì không hiện gì.
- **Nút "Cộng đều +N vào cột mới" — KHÔNG LÀM** (người dùng, cùng câu trả lời).

## Tiêu chí nghiệm thu

PR (a) — lưới ma trận, không đổi backend:
- [x] Mở bảng đã lưu: đợt thành cột, nơi đi thành hàng, đợt không đều để trống "—", tên khác giữ nguyên khi lưu; payload giữ hình dạng.
- [x] Dán vùng Sheet có tiêu đề, ô trống, số có dấu phẩy, ngày một chữ số, cột shipper sau một cột trống → gộp đúng đợt/hàng, báo số dòng và số đợt.
- [x] Dán một cột giá vào cột đợt mới điền xuống từ hàng đang đứng.
- [x] Đổi giá từ ngày: thêm cột, chép giá, đợt cũ kết thúc ngày liền trước; sửa ngày đợt mới thì ngày kết thúc đi theo; ô sửa tô vàng.
- [x] Lỗi ngày ở đầu cột, giá sai ở ô, trùng ngày ở hai cột, bằng chữ; Lưu bị chặn, không gửi gì.
- [x] Sửa ngày một đợt, bỏ một đợt, thêm/bỏ nơi đi (từ `BANG-GIA-07`: bỏ là xóa trắng giá của nơi đó); Tìm nơi đi lọc hàng.
- [x] Shipper TT: thêm/bỏ, "Trong sổ đang lấy giá khách" kèm gợi ý gần giống và nút chuyển.
- [x] Lỗi server giữ bảng đang sửa; `STALE_LEDGER`; đóng khi chưa lưu hỏi lại; Esc.
- [x] Test trình duyệt 1280×720 viết lại cho ma trận; ảnh render 1280×560 có thanh cuộn đã xem (dữ liệu giả).
- [x] `npm run check`, `node scripts/check-secrets.js` xanh; Deploy hao xanh (PR #407, `559ab75`).

PR (c) — dải nơi đi ngoài bảng:
- [x] Đếm đúng chuyến chưa có giá vì nơi đi ngoài bảng, gộp cách viết khác hoa thường/khoảng trắng, bỏ chuyến đã có giá và nơi đi đã có hàng; dải nằm trên lưới trong mép 560 (test trình duyệt 1265×560).
- [x] Nút thêm hàng trống, không tự điền giá, không gửi lệnh nào; gõ giá rồi lưu thì nơi đi mới vào payload.

PR (b) — xem lại trước khi lưu:
- [x] Harness PostgreSQL: xem trước không đổi `version`, `event`, giá chuyến, số dư; số xem trước trùng kết quả lưu thật; lỗi bảng (trùng ngày…) trả đúng mã; quyền app/reader đúng.
- [x] Test trình duyệt: Lưu mở bước xem lại với số từ server, "Quay lại sửa" giữ bảng, "Lưu và đổi giá N chuyến" gửi đúng một lệnh lưu.
- [x] Migration triển khai tay trên `hao` theo runbook, nhật ký [`docs/deploys/2026-11-13-xem-truoc-bang-gia.md`](../docs/deploys/2026-11-13-xem-truoc-bang-gia.md).
- [ ] Người dùng tự đi hết luồng trên bản thật: đổi giá từ ngày cho một sổ, xem lại, lưu.

Bố cục BANG-GIA-07 (24/12/2026):
- [x] Mở ra không có ô gõ; mỗi đợt một khối, giá khách và giá TT cạnh nhau, đổi khác ngày vẫn đúng giá của từng khoảng ngày; đợt mới nhất trước, đợt cũ hơn mở hết được; "Chưa có" chỉ khi thật sự thiếu giá đang dùng; hàng "So với trước" đúng theo từng nơi.
- [x] Bấm một số hay một ngày là sửa đúng đợt, đúng ô.
- [x] Đổi giá: chép giá, đợt cũ kết thúc ngày liền trước; bỏ tích loại giá thì giá vừa gõ ở cột đó không lưu ngầm; ngày sai không đóng đợt cũ; Hủy thì đợt cũ còn dùng.
- [x] Không giá nào đổi ngầm (phiên review 24/12/2026): giá khách và giá TT bắt đầu khác ngày, mọi đợt đã hết hạn, vừa dán từ Sheet, gõ nhầm ngày rồi quay lại; bước xem lại liệt kê cả giá không hiện ở màn gõ.
- [x] Dán: vùng Sheet, một cột, khối có tên điền theo tên; vùng rộng hơn số cột đang hiện thì không dán gì.
- [x] Dán từng cột (26/12/2026): **giá thuộc về nơi đứng cạnh nó; dán tên chỉ dời cả hàng vào đúng thứ tự dán, không chuyển giá sang nơi khác và không bỏ nơi đến của dòng còn nguyên tên.** Cột giá dán riêng thì tùy hàng nó đứng:
  - **Nơi máy điền sẵn ở bảng mới, hàng chưa có tên:** dán tên đè lên thì giá sang tên mới theo từng dòng, một lần; nơi cũ lấy lại giá trước đó. Không từ chối, vì chưa ai chọn thứ tự đó. Gõ tay giá hay tên thì giá là của nơi đó.
  - **Nơi đã lưu** (kể cả khi tên nó vừa được dán): giá chưa rõ là của ai cho tới khi gõ tay giá hay tên, hoặc dán lại đúng nơi đó lên đúng dòng đó (cột Nơi đến đang hiện thì phải dán cả nơi đến). Trong lúc chưa rõ, dán tên hay nơi đến mà dòng đó thành nơi khác, hoặc nơi đó được nêu ở dòng khác: không kèm giá thì **không dán gì**, cả lưới giữ nguyên, chân khung nêu các cột phải chép để dán cùng một lần; có kèm giá thì dán, nơi đã lưu về giá trước đó. Ví dụ đã lưu K = 100, dán tên M, K rồi giá 1, 2 rồi nơi đến A, B: không dán; dán đủ ba cột thì M → A = 1, K → B = 2, K = 100. Mở cột Nơi đến sau khi đã dán giá thì giá đã dán ở nơi đã lưu lại thành chưa rõ, vì từ đó một nơi là cả nơi đi lẫn nơi đến; giá gõ tay thì vẫn là của nơi đó.
  - **Nơi đến:** hàng người dùng thêm còn thiếu nơi đến thì nhận nơi đến của dòng nó, giá ở lại dòng; dòng khác cùng tên không lấy hàng đó (A, A, B giá 1, trống, 3 rồi dán E1, trống, E2 thì A → E1 = 1, A = trống, B → E2 = 3). Dán nơi đến trước, tên sau thì tên đứng cạnh nơi đến của dòng nó. Dán riêng cột Nơi đến thì ô trống ở hàng người dùng đưa vào nghĩa là nơi đó không có nơi đến, kể cả ô cuối.
  - **Không giá nào mất ngầm:** nơi bị đẩy xuống dưới mà còn giá chưa lưu thì chân khung nêu tên nó, kể cả nơi đã lưu, và nói trước lỗi khác của bảng.
- [x] Dán cột giá: ô trống giữa hai giá xóa giá đang có của dòng đó; ô trống sau giá cuối là chép dư, giá các nơi bên dưới còn nguyên. Giá thừa không rơi vào nơi ngoài danh sách vừa dán, chân khung nói vì sao.
- [x] Báo lỗi không đẩy hàng đang gõ; bảng vừa khung 1265×560 không cuộn ngang, hàng "So với trước" luôn thấy.
- [x] Shipper: tích bằng chuột và phím; payload `tt_shippers` như cũ. Tạo bảng mới có giá TT thì phải chọn shipper.
- [x] Xóa đợt qua bước xem lại, quay lại thì còn nguyên.
- [ ] Người dùng xem bản đã code xong ở máy và đồng ý.

## Phạm vi file

- BANG-GIA-07: `so-khach-v7-price-ui.js`, `so-khach-v7-so-bang-gia.js` (tách phần so tên và so hai bảng giá), phần `.price-*`, `.pm-*` của `so-khach-v7.css`, dữ liệu giả `ban-thu-du-lieu/so-khach-v7-live.js`, test và tài liệu. Không đổi API, SQL.

- PR (a): `cong-no-web-handoff/preview/so-khach-v7-price-ui.js`, phần `.price-*` của `so-khach-v7.css`, `test-so-khach-v7-price-browser.js`, máy chủ giả `so-khach-v7-browser-world.js` (nếu cần), spec này, `docs/decisions/bang-gia-05.md`, `docs/decisions.md`.
- PR (b): thêm `cong-no-web-handoff/web/v7_ledger_api.py` (và bảng route/SQL liên quan), `cong-no-web-handoff/tools/v7_backend_functions.sql`, migration mới, `cong-no-web-handoff/tools/test_pg_v7_backend_price.py`, `specs/v7-backend/schema-draft.sql` nếu cần.
- Cấm: đổi luật tra giá/đổi giá, ghi DB thật ngoài runbook, đưa tên khách/giá thật vào repo.

## Bằng chứng

PR (a), 13/11/2026, máy Windows, dữ liệu giả, không chạm DB:

- `test-so-khach-v7-price-browser.js` 12 test (7 test mới cho ma trận: dán vùng phẳng vào bảng trống và dán đè, đợt không đều + đợt cũ ẩn + đổi giá từ ngày + dán một cột + sửa ngày đợt mới, lỗi tại ô/đầu cột/trùng ngày/thiếu nơi đi + bỏ đợt/bỏ hàng, shipper TT và tên gần giống, sổ chưa có shipper, lỗi server/`STALE_LEDGER`/Esc, bố cục 1265×560); sửa theo ma trận một test phím mũi tên (`test-so-khach-v7-keys-browser.js`) và một test Hồ sơ → Xem bảng giá (`test-so-khach-v7-contact-browser.js`).
- Ảnh render 1280×720 và 1265×560 (giả lập thanh cuộn 15px) với 13 nơi đi giả, 4 đợt, một hàng có nơi đến riêng, tên dài có chữ Hán: 3 đợt vừa khung không cuộn ngang, khoảng 8 hàng thấy được, nút Lưu, đợt đang dùng và danh sách lỗi nằm trên mép 560. Đã sửa: cột rộng quá 10px ở 1265 (thu Nơi đến 104px, ô giá 108px); dải lỗi trùng lặp khi Lưu bị chặn.
- `npm run check` xanh; `node scripts/check-secrets.js` sạch.

PR (b), 13/11/2026, máy Windows, PostgreSQL 18.6 dùng một lần, dữ liệu giả:

- `test_pg_v7_backend.py --migration-test`: migration đạt (nâng từ schema cũ ra đúng catalog khởi tạo mới), 69 BEHAVIOR + 10 SCHEMA đạt, 2 SKIPPED_OPEN như trước. `BANG-GIA.01` thêm: xem trước không đổi version, event, revision giá, khóa lệnh, bảng giá, số dư tháng, dòng phân bổ; gọi lại cho cùng kết quả; `STALE_LEDGER`, `PRICE_PERIOD_OVERLAP`, `NO_CHANGE` trả đúng mã và không ghi; số xem trước trùng lệnh lưu thật (chuyến, tổng, tháng khóa, hết giá) và `typed_trips` trùng trạng thái giá sau lưu; tháng khóa xem trước báo đúng; chạy lại migration trên schema chuẩn không đổi gì.
- `test_pg_v7_grants.py --strict`: đạt (hàm mới chỉ `sokhach_app` gọi được).
- Test trình duyệt 14 test (thêm 2: bước xem lại đủ số từ server, bảng đổi gì, quay lại/Esc giữ bảng, lưu đúng bảng và phiên bản đã xem; máy chủ chưa tính được vẫn lưu được). Ảnh 1265×560 của bước xem lại đã xem và sửa (ô số xuống dòng, danh sách chuyến bị cắt).

<!-- du-lieu-gia: 60.000.000 -->
