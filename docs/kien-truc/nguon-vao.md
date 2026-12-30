# Kiến trúc: nguồn vào

[← Toàn cảnh](toan-canh.md)

Dữ liệu từ ngoài vào sổ bằng đường nào, và luật nào cho máy ghi thay người. Đối chiếu với mã ở commit `208bdcd9`, ngày 31/12/2026. Luật nghiệp vụ gốc: [chuyến theo nguồn](../../specs/v7-chuyen-theo-nguon.md), [hợp đồng Sheet](../../specs/v7-sheet-contract.md).

## Bài toán

Booking là một Google Sheet do người của đối tác gõ. Nó không có khóa cho từng dòng, không báo khi sửa, và người ta sửa, cắt dán, gạch, xóa, đổi tên tab bất cứ lúc nào. Sổ nợ thì cần: mỗi chuyến đúng một lần, đúng sổ, đúng tháng.

Vì vậy phần này không phải "đọc Sheet rồi chèn". Nó phải trả lời ba câu cho từng dòng, mỗi lượt:

1. Dòng này là chuyến **nào** trong sổ, hay là chuyến mới?
2. Nó thuộc sổ **nào**?
3. Chắc tới mức máy được tự ghi chưa?

```mermaid
flowchart LR
  subgraph G["Google"]
    BK["Booking<br/>biển và bộ"]
    PS["Bảng phí PS"]
  end
  subgraph R["Bộ đọc, 15 phút hoặc ngay khi sửa"]
    BR["booking_file_source"]
    PR["v7_ps_snapshot"]
    DR["sheet_source_drop<br/>chốt mất hàng loạt"]
  end
  S1[("snapshot.json")]
  S2[("road.json")]
  S3[("ps.json")]
  subgraph Q["Phép chiếu, chỉ đọc"]
    Q1["Chuyến biển"]
    Q2["Chuyến bộ"]
    Q3["Phụ phí PS"]
    Q4["Giấy bảo hiểm"]
  end
  M["Máy ghi sổ<br/>v7_inbox.py"]
  V["Việc cần làm<br/>Sổ khách"]
  D[("Sổ")]
  BK --> BR --> DR
  DR --> S1 --> Q1
  DR --> S2 --> Q2
  PS --> PR --> S3 --> Q3
  Q1 --> M
  Q2 --> M
  Q3 --> M
  M -->|"chắc"| D
  Q1 -->|"chưa chắc"| V
  Q2 --> V
  Q3 --> V
  Q4 --> V
  V -->|"người bấm"| D
```

## Đọc Sheet

**Bộ đọc booking** ([`booking_file_source.py`](../../cong-no-web-handoff/tools/booking_file_source.py)) đọc thẳng file của đối tác bằng tài khoản dịch vụ chỉ đọc.

- Cột tìm theo **tên tiêu đề**, không theo vị trí. Thiếu một tiêu đề cần có thì dừng, giữ bản chụp cũ. Đọc nhầm cột nguy hiểm hơn đọc chậm.
- Tab tháng mới có dạng `THÁNG mm/yyyy` thì tự vào, không phải khai.
- **Đọc hai lượt.** Sheet API không có ảnh chụp nhất quán giữa nhiều vùng. Bộ đọc lấy lại cột số container lần thứ hai; hai lượt lệch thì đọc lại từ đầu một lần, vẫn lệch thì giữ bản cũ. Không có bước này, một dòng bị chèn giữa chừng sẽ làm ngày của chuyến này gắn vào container của chuyến khác.
- Mỗi dòng ra với một trạng thái: dùng được, sai dữ liệu, trùng, không rõ chủ hàng, đã gạch.

**Nhịp.** Lịch 15 phút, cộng một tiến trình hỏi Google "file sửa lúc nào" mỗi 30 giây ([`CANH-SHEET-01`](../decisions/canh-sheet-01.md)). Có sửa thì chờ file yên 60 giây, hoặc tối đa 5 phút nếu người ta gõ liền tay, rồi gọi bộ đọc chạy ngay. Lịch 15 phút vẫn đỡ khi tiến trình này chết.

**Chốt mất hàng loạt** ([`sheet_source_drop.py`](../../cong-no-web-handoff/tools/sheet_source_drop.py)). Một lượt mất từ 10 dòng trở lên thì các dòng đó được giữ lại 72 giờ và không ai được coi là "Sheet đã xóa". Luật này ra đời sau ngày 2/12/2026: các dòng cuối tháng chuyển sang tab mới mà bộ đọc chưa thấy tab đó, web báo 66 chuyến thật là đã xóa, và người dùng đã xóa 16 chuyến.

## Ghép dòng với chuyến

Số container **không** phải khóa: cùng một container quay lại nhiều lần trong năm. Khóa dùng để ghép là container cộng ngày lệch không quá 3 ngày, và số booking khi có.

| Tình huống | Kết quả |
| --- | --- |
| Một dòng, một chuyến, cùng container, cùng booking hoặc sát ngày | Cùng một chuyến. So từng ô, máy lấy ô khác theo luật dưới |
| Không chuyến nào trong sổ khớp | Chuyến mới |
| Container đã có trong sổ, ngày cách xa | Từ tháng 10/2026: chuyến mới ([`DU-CHUYEN-01`](../decisions/du-chuyen-01.md)). Trước đó: người xem ([`CONTAINER-DUNG-LAI-01`](../decisions/container-dung-lai-01.md)) |
| Container đang ở sổ khác, khách khác | Người quyết |
| Nhiều dòng nhận một chuyến, hoặc ngược lại | Người quyết |
| Booking sửa số container của chuyến cũ | Máy sửa chuyến đó, không thêm chuyến thứ hai ([`MAY-SUA-CONT-01`](../decisions/may-sua-cont-01.md)) |

### Chọn sổ

Booking chỉ có tên chủ hàng gõ tay. Một tên có nhiều cách viết, và một khách có thể có nhiều sổ theo mặt hàng.

1. **Cùng tên, cùng số thì máy tự nhận** cách viết khác. Đuôi số khác thì không nhận: đo 3/12/2026 trên sổ thật, luật có so số đúng 15/15 tên, luật bỏ số nhầm 14/42 ([`MAY-NHAN-TEN-01`](../decisions/may-nhan-ten-01.md)).
2. **Một tên dẫn tới nhiều sổ** thì máy vào sổ cùng mặt hàng, chỉ khi có đúng một sổ như vậy ([`TEN-MAT-HANG-01`](../decisions/ten-mat-hang-01.md)).
3. **Không chọn được** thì Việc cần làm hiện tối đa ba sổ gợi ý, xếp theo nơi đi, hãng tàu, shipper của các chuyến đã có. Người chọn; máy không tự ghi theo gợi ý.
4. Lựa chọn của người có thể được ghi nhớ cho các dòng sau.

## Máy ghi sổ

[`v7_inbox.py`](../../cong-no-web-handoff/web/v7_inbox.py) là một luồng nền trong API. Nó vừa tính danh sách Việc cần làm, vừa tự ghi phần đã chắc. Năm loại việc bật tắt riêng bằng cờ `WEBDEBIT_AUTO_SHEET`.

```mermaid
flowchart TB
  T["Mỗi 5 giây: bản chụp đổi chưa?"]
  T -->|"đổi và đã yên 90 giây, hoặc 15 giây khi có tín hiệu"| A["Chiếu mọi sổ, 2 luồng"]
  A --> B["Khóa lại các tháng máy lỡ để mở"]
  B --> L["Với từng sổ có việc"]
  L --> W1["1. Ô chữ, ngày, booking theo Sheet"]
  W1 --> W2["2. Sửa số container"]
  W2 --> W3["3. Xóa chuyến booking đã bỏ"]
  W3 --> W4["4. Dán chuyến biển, chuyến bộ mới"]
  W4 --> W5["5. Điền giá theo bảng giá của sổ"]
  W5 --> W6["6. Tách phụ phí theo PS"]
  W6 --> Z["Chiếu lại sổ, báo trang nếu phiên bản đổi"]
```

Thứ tự này có lý do. Sửa container đứng trước dán chuyến, để dòng vừa được sửa số không bị coi là chuyến mới. Dán chuyến đọc lại dữ liệu cho từng sổ, để chuyến vừa vào sổ trước chặn được ở sổ sau. Điền giá đứng sau dán chuyến, để chuyến mới nhận giá ngay.

### Máy bị giới hạn hơn người

| Việc | Điều kiện để máy tự làm |
| --- | --- |
| Dán chuyến mới | Đúng một sổ, khớp mặt hàng, ngày không sau hôm nay, chưa có giá |
| Đổi ngày, số booking | Chuyến vào từ booking và chắc là cùng một chuyến. Ô Sheet để trống thì không xóa ô web ([`THEO-BOOKING-01`](../decisions/theo-booking-01.md)) |
| Đổi ngày làm chuyến có tiền sang tháng khác | Được, từ 26/12/2026. Tiền đi theo, phiếu thu phân bổ lại, có dấu ở cả hai tháng |
| Xóa chuyến booking đã bỏ | Chưa có tiền, đã mất liên tục từ một giờ, và cả lượt không quá 5 chuyến mất. Quá 5 thì không xóa chuyến nào ([`MAY-XOA-CHUYEN-01`](../decisions/may-xoa-chuyen-01.md)) |
| Ghi ở tháng khóa | Chỉ từ tháng 10/2026: mở, ghi, khóa lại, cả ba vào Lịch sử ([`MAY-KHOA-01`](../decisions/may-khoa-01.md)) |
| Đơn giá từ booking, phiếu thu | **Không bao giờ.** Giá booking chỉ là gợi ý cho người ([`GIA-BOOKING-01`](../decisions/gia-booking-01.md)) |

Mở, ghi, khóa là ba lệnh riêng, nên tiến trình có thể chết ở giữa và để tháng mở. Vì vậy mỗi tháng máy mở được ghi tên người mở, và lượt sau khóa lại tháng nào máy bỏ ngỏ quá 10 phút.

### Gửi lặp và tranh chấp

Mã lệnh của máy sinh từ nội dung, gồm bản chụp, chuyến và việc cần làm. Chạy lại cùng một lượt vì vậy cho cùng mã, và DB trả kết quả cũ. Người vừa sửa sổ thì máy nhận `STALE_LEDGER`, bỏ qua sổ đó và thử lại ở lượt sau. Máy không bao giờ đè lên người theo kiểu đọc lại rồi ghi tiếp trong cùng lượt.

Lỗi ở một sổ dừng các bước của sổ đó, không dừng cả lượt.

### Điền giá theo bảng

Một số sổ có bảng giá theo tuyến và ngày hiệu lực. Máy chỉ gọi `apply_price_table`; hàm DB tự tra giá và chỉ ghi vào chuyến **chưa có** đơn giá. Giá gõ tay luôn thắng bảng ([`BANG-GIA-06`](../decisions/bang-gia-06.md)).

## Phụ phí từ bảng PS

PS là file kế toán khác, cho biết từng khoản phí của một container. Luật: **PS không đưa tiền vào sổ, nó chỉ nói tiền đã có trong sổ là khoản gì.**

- Tổng PS bằng tổng phụ phí của chuyến, và chuyến còn khoản chưa phân loại: máy tách khoản "Khác" thành từng loại. Tổng không đổi.
- PS nhỏ hơn: tách phần có tên, phần còn lại ở "Khác".
- PS lớn hơn, hoặc loại phí mâu thuẫn: hiện cho người.
- Một trường hợp phụ phí được thêm dòng: dòng sổ gốc có tổng tiền trừ đơn giá đã bằng tổng PS. Tổng của dòng giữ nguyên.

Code: [`v7_ps_queue.py`](../../cong-no-web-handoff/web/v7_ps_queue.py), [spec](../../specs/v7-phu-phi-tu-ps.md).

## Giấy bảo hiểm từ Zalo

Giấy là file PDF gửi trong một nhóm Zalo. Đây là đường duy nhất mà máy **thêm tiền mới** vào sổ, nên luật chặt nhất ([`BAO-HIEM-ZALO-01`](../decisions/bao-hiem-zalo-01.md)).

```mermaid
flowchart LR
  Z1["Nhóm bảo hiểm"] --> K["Kênh bot Zalo<br/>giay.js"]
  Z2["Nhóm booking"] --> K
  K -->|"PDF"| F1[("Thư mục giấy")]
  K -->|"cặp container, booking"| F1
  F1 --> I["insurance_import<br/>5 phút, đọc chữ hoặc OCR"]
  I --> F2[("SQLite và bản chụp")]
  F2 --> P["insurance_post<br/>15 phút"]
  F2 --> W["Việc cần làm"]
  P -->|"add_trip_fees"| D[("Sổ")]
```

**Tải.** Chỉ nhận link tới máy chủ tệp của Zalo, tối đa 25 MB, phải là PDF, khớp cỡ và mã băm. Tin mới xử lý ngay; 15 phút một lần đọc lùi tới tin đã đọc lần trước, vì kênh có thể ngắt giữa chừng. Từ nhóm booking chỉ giữ cặp container–booking, không lưu chữ tin nhắn.

**Đọc.** Lấy lớp chữ của PDF, không có thì OCR. Giấy đọc lỗi chờ 1, 2, 4… giờ rồi thử lại, không chặn giấy khác.

**Ghi.** Job chỉ thêm phí khi **mọi** điều sau đúng: giấy có số, không trùng số hay trùng file; đúng một container; phí cộng thuế bằng tổng trên giấy; booking và container cùng chỉ tới đúng một chuyến; chuyến chưa có phí bảo hiểm; tháng mở; không còn giấy khác của container đó đang chưa rõ chuyến. Thiếu một điều thì giấy nằm ở Việc cần làm.

**Không ghi hai lần.** Ba lớp: mã lệnh sinh từ số giấy; bảng SQLite ghi "giấy này dành cho chuyến này" **trước** khi commit DB, nên lần chạy lại không gắn sang chuyến khác; và đọc lại sổ sau khi ghi để thấy đúng số tiền.

Mỗi giấy một savepoint trong một giao dịch `SERIALIZABLE`: giấy lỗi lùi riêng, giấy khác vẫn vào.

## Tin Zalo cho màn Chat và Thu chi

Chuỗi này tách khỏi sổ. Nó chạy từ PC có đăng nhập Zalo.

1. Chương trình live-sync (ngoài repo) giữ kho tin trên PC.
2. [`tools/zalo_agent`](../../cong-no-web-handoff/tools/zalo_agent) đọc tiếp từ vị trí đã đọc, mỗi bộ xử lý một con trỏ: gói cho web, ảnh tiền, WeChat.
3. Gói chỉ gồm các nhóm đã chọn. PC đẩy lên máy chủ qua SSH; phần mới nối vào đuôi một file, và báo cáo kèm số byte hợp lệ, nên web không bao giờ đọc dòng đang ghi dở.
4. Web lập chỉ mục vị trí rồi đọc đúng trang cần trả, không nạp cả file vào RAM.

**Ảnh tiền.** Ảnh trong các nhóm đã chọn được OCR ngay trên PC. Đọc chắc thì dừng ở đó, ảnh không rời máy. Chỉ ảnh có dấu hiệu tiền mà OCR không chắc mới được gửi cho Gemini, và gửi theo hai đường độc lập: hai đường ra cùng một số thì dùng số đó, lệch thì người xem ([`ANH-GEMINI-01`](../decisions/anh-gemini-01.md)).

Trước khi gửi, ảnh bị che theo **danh sách trắng** ([`redact.py`](../../cong-no-web-handoff/tools/zalo_agent/redact.py)): chỉ những mẩu đã biết là vô hại mới hiện, phần còn lại bị che. Danh sách đen thì luôn sót một dạng số tài khoản chưa nghĩ tới. Số đọc được chỉ để đối chiếu, không bao giờ ghi vào sổ.

## Khi nguồn sai

| Hỏng | Chặn ở đâu | Người dùng thấy |
| --- | --- | --- |
| Đổi tên cột, xóa cột | Bộ đọc dừng | Bản chụp cũ; email sau 60 phút |
| Chèn dòng lúc đang đọc | So hai lượt | Không gì |
| Mất cả tab, mất nhiều dòng | Chốt 10 dòng, 72 giờ | Không chuyến nào bị báo xóa; email |
| Xóa nhầm một dòng rồi gõ lại | Chờ một giờ | Báo "Máy tự xóa lúc…", kịp bấm Giữ |
| Gõ sai ngày sang tháng khác | Không chặn được: máy tin booking | Dấu ở cả hai tháng, kèm số tiền đã chuyển; sửa lại ở booking |
| Không ai gõ booking nữa | Máy canh đếm ngày của chuyến mới nhất | Email |

## Giới hạn

1. **Booking sai thì sổ sai theo.** Máy lấy booking làm chuẩn cho ngày và số booking. Người sửa trên web sẽ bị đổi lại ở lượt sau; muốn đúng phải sửa ở booking.
2. **Không bắt được chuyến booking quên ghi.** Phần [Đối chiếu](doi-xe-thu-chi-bao-cao.md#đối-chiếu-chuyến) so hai chiều giữa web và booking, nhưng chuyến thiếu ở cả hai thì không ai biết.
3. **Ngưỡng là số đo từ dữ liệu cũ:** 3 ngày, 10 dòng, 5 chuyến, một giờ. Thói quen gõ booking đổi thì phải đo lại.
4. **Mẫu giấy bảo hiểm do người khác đặt.** Mẫu mới có thể đọc không ra. Khi đó giấy vào nhóm cần xem chứ không ghi sai, vì phép cộng phí và thuế phải khớp.
5. **Lượt nền chiếu mọi sổ mỗi khi booking đổi.** Chi phí tăng theo số sổ. Hai luồng là con số đo được để người dùng không thấy chậm.
