# 05 · Information Architecture: Sổ khách

Phase 00, ngày 19/12/2026, code tại `main` `36698b90`. Phần "hiện tại" là **ĐÃ XÁC MINH**; phần "đề xuất" là **ĐỀ XUẤT**. Tài liệu này chỉ nói *cái gì thuộc về đâu*, không vẽ bố cục, kích thước hay màu. Mã thành phần (A1, D12…) ở [02](02-feature-inventory.md), mã vấn đề (V1…) ở [03](03-feature-rationalization.md), câu hỏi ở [06](06-open-questions.md).

## 1. Kết luận

1. **Xương sống đang đúng, giữ nguyên:** khách → tháng → phiếu và chuyến → ô. Đây cũng là cách kế toán dò số.
2. **Sai ở chỗ đặt nút, không sai ở thứ tự nội dung.** Năm thành phần nằm trong thanh của một tháng nhưng tác động cả sổ hoặc cả web: Bảng giá, VAT, Thêm cột phí, Làm mới và giờ cập nhật.
3. **Đề xuất chỉ thêm một vùng:** "Cài đặt sổ" ở đầu sổ. (Phase 00B bỏ vùng mới này: dùng lại menu ⋯ đang có ở đầu sổ, xem [11](11-simplification-proposal.md).) Mọi thứ khác ở nguyên chỗ, hoặc đổi cách hiện.
4. **Con số nào còn thiếu thì phần thiếu phải đứng cạnh nó.** Quy tắc này giải quyết V2, V3, V8, V9 cùng lúc.

## 2. Sổ khách nằm ở đâu trong cả web

```mermaid
flowchart LR
  TQ["Tổng quan<br/>ai nợ bao nhiêu"] -->|bấm khách| SK
  NT["Nợ tháng<br/>mọi sổ theo tháng"] -->|khách + tháng| SK
  BT["Bảng thu<br/>mọi phiếu trong tháng"] -->|phiếu| SK
  BC["Báo cáo<br/>một tháng"] -->|khách + tháng| SK
  HD["Hỏi đáp<br/>phiếu nháp"] -->|mở khung ghi phiếu| SK
  TK["Ô Tìm kiếm<br/>khách, mặt hàng, số cont"] -->|sổ, tháng, dòng| SK
  subgraph QT["Quản trị · chỉ quản lý"]
    VC["Việc cần làm"]
    TC["Thu chi"]
    LP["Loại phụ phí"]
    CT["Thông tin cty"]
    KH["Khách"]
  end
  VC -->|danh sách dòng cần xử lý| SK
  TC -->|khung phiếu điền sẵn| SK
  SK(["Sổ khách<br/>nơi duy nhất sửa một sổ"]) --> LS["Lịch sử<br/>ai ghi gì"]
  SK -->|danh mục phí| LP
  CT -.->|công ty, tài khoản cho debit note| SK
```

Sổ khách là **nơi sửa**, các trang khác là **nơi tìm và nhìn gộp**. Ranh giới này đang rõ, giữ nguyên: không đưa bảng gộp nhiều khách vào Sổ khách, không cho sửa tiền ở trang báo cáo.

## 3. Kiến trúc hiện tại

Chữ trong ngoặc vuông là phạm vi mà nút tác động tới.

```mermaid
flowchart TB
  P["Trang Sổ khách"]
  P --> N["Menu trái [web]<br/>7 trang · Tìm kiếm"]
  P --> H["Đầu sổ [sổ]<br/>Tên khách ▾ · mặt hàng, cảng/bộ<br/>Còn nợ hiện tại · ⋯ Lịch sử"]
  P --> W["Thanh việc [sổ]<br/>chuyến mới · phụ phí · bảng giá đổi · …"]
  P --> Y["Dải tháng [tháng]"]
  P --> M["Khối của một tháng"]
  M --> M1["Phép cộng tháng [tháng]<br/>Nợ đầu + Phát sinh − Khách trả = Còn nợ cuối"]
  M --> M2["Khách trả trong tháng [tháng]<br/>+ Ghi phiếu thu · phiếu · trừ nợ vào tháng"]
  M --> M3["Chuyến trong tháng [tháng]"]
  M3 --> T["Thanh nút"]
  T --> T1["Đối soát, Chi tiết, con mắt [tháng]"]
  T --> T2["Thêm cột phí [sổ]"]
  T --> T3["Bảng giá, VAT 8% [sổ] ⚠"]
  T --> T4["Làm mới từ Sheet [web] ⚠"]
  T --> T5["Debit note [tháng]"]
  M3 --> B["Bảng chuyến [chuyến, ô]"]
  B --> B1["Tên cột: Dời, Ẩn cho mọi sổ [web]"]
  B --> B2["Dòng: giá, phụ phí, VAT, Thành tiền"]
  B --> B3["Dòng từ booking: CHỜ DUYỆT, CHỜ TAB,<br/>KHÁC, CHƯA VÀO SỔ ⚠ lẫn giữa các chuyến"]
  B --> B4["Cộng · + Điều chỉnh cả tháng [tháng]"]
```

⚠ là chỗ phạm vi của nút khác phạm vi của vùng chứa nó, hoặc hai loại dòng nằm lẫn nhau.

| Triệu chứng | Nguyên nhân ở kiến trúc | Vấn đề |
|---|---|---|
| Xem T11 bấm VAT, hộp mở T12 | Cài đặt của sổ đứng trong vùng của tháng, nên người đọc tưởng nó thuộc T11 | V5, V16 |
| Không biết kỳ cũ đã trả chưa | Phiếu trả nợ nằm ở tháng sau, tháng cũ không có chỗ nào nói tới | V3 |
| Hai số "thiếu giá" khác nhau | Chấm ở ô tháng và nhãn trong tháng là hai bộ đếm | V8 |
| Phải kéo ngang | Cột trống được coi ngang với cột có tiền | V7 |
| Chuyến thật lẫn dòng booking | Hai loại dòng ở cùng một danh sách | V17 |

## 4. Kiến trúc đề xuất

```mermaid
flowchart TB
  P["Trang Sổ khách"]
  P --> N["Menu trái [web]<br/>giữ nguyên"]
  P --> H["Đầu sổ [sổ]<br/>Tên khách ▾ · mặt hàng, cảng/bộ<br/>Còn nợ hiện tại"]
  H --> C["<b>⋯ của sổ</b> [sổ]<br/>Lịch sử sổ này · Bảng giá · cấu hình VAT"]
  P --> R["<b>Làm mới booking, giờ đọc</b> [web]<br/>ngoài menu của khách, chỗ chọn khi thiết kế"]
  P --> W["Vùng việc [sổ]<br/><b>việc đụng tiền trước, mỗi loại một đơn vị</b>"]
  P --> Y["Dải tháng [tháng]<br/><b>một luật đếm việc</b>"]
  P --> M["Khối của một tháng"]
  M --> M1["Phép cộng tháng [tháng]<br/><b>+ Riêng kỳ này đến nay còn bao nhiêu</b>"]
  M --> M2["Khách trả trong tháng [tháng]<br/><b>Xem lại nói trước kỳ được trừ</b>"]
  M --> M3["Chuyến trong tháng [tháng]"]
  M3 --> T["Thanh nút [tháng]<br/>Đối soát, Chi tiết · con mắt · Debit note<br/>Thêm cột phí, menu ghi cho sổ này"]
  M3 --> B["Bảng chuyến [chuyến, ô]<br/><b>chỉ chuyến thật</b>, cột trống ẩn"]
  B --> B4["Cộng · + Điều chỉnh cả tháng<br/><b>xem trước rồi mới ghi</b>"]
  M3 --> Q["<b>Booking chưa vào sổ · n</b> [tháng]<br/>mỗi dòng một lý do, nút Duyệt khi duyệt được"]
```

Chữ đậm là chỗ khác hiện tại. Không có trang mới, không đổi phép tính, không đổi quyền.

| Vùng | Trả lời câu hỏi nào | Đổi gì so với hôm nay |
|---|---|---|
| Đầu sổ | Khách này đang nợ bao nhiêu | Menu ⋯ nhận thêm Bảng giá, cấu hình VAT; trạng thái VAT vẫn nhận ra được (Q8) |
| Vùng việc | Sổ này đang chờ tôi làm gì | Gom các dải vào một vùng theo ngữ cảnh, không ép một dòng (Q16) |
| Dải tháng | Tháng nào, tháng nào còn việc | Chấm đếm cùng luật với nhãn trong tháng |
| Phép cộng tháng | Tháng này phát sinh và trả bao nhiêu, đến nay còn nợ không | Thêm một dòng trạng thái ở tháng cũ (Q3) |
| Khách trả | Tiền vào lúc nào, trừ nợ kỳ nào | Biết kỳ được trừ trước khi ghi (Q11) |
| Bảng chuyến | Từng cont bao nhiêu tiền, vì sao | Cột trống ẩn (Q4); dòng booking tách ra sau |
| Booking chưa vào sổ | Cont nào chưa tính tiền, vì sao | Gom bốn loại nhãn vào một nhóm (Q13) |

Thêm, sửa, ẩn cột phí ở lại ngay tên cột, vì nó đổi đúng cái bảng đang nhìn; menu đã ghi rõ "cho sổ này" hay "cho mọi sổ". Cột của mọi sổ giữ ở menu tên cột, đúng lựa chọn 4/12.

## 5. Phạm vi: nút nào tác động tới đâu

| Phạm vi | Dữ liệu thuộc phạm vi này | Thao tác | Nơi đặt đề xuất |
|---|---|---|---|
| **Toàn hệ thống** | Danh mục loại phí, bộ cột chung, thông tin công ty, giờ đọc booking | Làm mới; Dời, Ẩn cột, Dùng cho mọi sổ | Làm mới: ngoài menu của khách, chỗ chọn khi thiết kế (Q8); trang Quản trị; menu tên cột kèm nhãn "Áp dụng cho mọi sổ" |
| **Khách (một sổ)** | Nợ hiện tại, mặt hàng, cảng/bộ, VAT, bảng giá, cột riêng, cấu hình debit note | Đổi khách, Lịch sử, cài đặt | Đầu sổ |
| **Tháng** | Nợ đầu, phát sinh, khách trả, nợ cuối, phiếu, điều chỉnh, debit note | Đổi tháng, ghi phiếu, điều chỉnh, xuất debit note | Khối tháng |
| **Chuyến** | Cont, tuyến, ngày, Thành tiền, câu hỏi phụ phí, booking đổi | Duyệt, thêm phí, xóa, trả lời lệch | Dòng và menu ⋯ của dòng |
| **Ô** | Đơn giá, một khoản phí, một chữ | Gõ, dán, xem công thức | Tại ô |

**Quy tắc đặt nút:** nút đứng ở vùng có cùng phạm vi. Nếu buộc phải đứng chỗ khác (ẩn cột của mọi sổ từ tên cột) thì chữ của nút nói phạm vi và có bước hỏi; cách này đang làm đúng.

**Một phiếu thu thuộc hai phạm vi.** Phiếu nằm ở tháng khách trả nhưng trừ nợ của tháng khác. Vì vậy cả hai tháng đều phải nói tới nó: tháng trả ghi "trừ vào T9, T10", tháng được trừ ghi "đến nay đã trả hết".

## 6. Thông tin chính, phụ, cảnh báo, tham khảo

| Loại | Định nghĩa | Gồm | Quy tắc |
|---|---|---|---|
| **Chính** | Ba con số người ta vào để đọc | Còn nợ hiện tại · Còn nợ cuối tháng · Thành tiền của chuyến | Luôn thấy, không bao giờ bị cắt hay che |
| **Phụ** | Giải thích số chính | Nợ đầu, Phát sinh, Khách trả; đơn giá, phụ phí, VAT; phiếu và kỳ được trừ | Thấy ngay khi số chính cần giải thích; trống thì không chiếm chỗ |
| **Cảnh báo** | Số chính đang thiếu hoặc chờ người | Ba mức ở bảng dưới | Đứng cạnh con số nó làm sai |
| **Tham khảo** | Cần khi dò, không cần khi đọc | Hãng tàu, shipper, STT, công thức, ảnh, Lịch sử, bảng giá, dữ liệu gốc | Mở khi bấm, hoặc chữ nhẹ hơn |

| Mức cảnh báo | Nghĩa | Gồm | Đếm vào việc của tháng |
|---|---|---|---|
| **Số đang sai** | Con số chính chưa đủ hoặc đang cao hơn số thật | Chưa giá, thiếu cước tàu, chờ kiểm trùng cont, VAT gõ tay chồng lên VAT của sổ | Có |
| **Chờ người quyết** | Máy có hai số, không tự chọn | Chờ duyệt, booking đổi ngày, câu hỏi phụ phí, booking bỏ chuyến, giá lệch bảng | Có |
| **Để biết** | Không ai phải làm gì | Chờ nguồn, booking đổi mã, dòng sổ gốc thiếu đơn giá đã tính theo sổ gốc, STT nhảy số | Không |

Hôm nay ba mức này dùng chung một cách đếm và gần như chung một cách hiện. Đó là gốc của V8 và V17.

## 7. Năm mức hiện diện của 119 thành phần

> Bản đầu, xếp theo chức năng. Bản dùng từ Phase 00B là [09 · Visibility Matrix](09-visibility-matrix.md): xét cả "có cần component riêng không" và có lý do cho từng thành phần.

Đây là mức **đề xuất**. Dấu * là thành phần có đề xuất thay đổi ở [03](03-feature-rationalization.md).

| Mức | Nghĩa | Số | Thành phần |
|---|---|---:|---|
| **Always visible** | Mở sổ là thấy, không cần làm gì | 21 | A1, A2, A5 · B1, B2, B3 · D1, D4\*, D6, D7, D11 · E1, E2, E3 · F1, F3, F9, F19, F23 · H9\* · L1 |
| **Contextual** | Chỉ hiện khi ca đó xảy ra | 54 | A4, A6, A7, A8 · B6 · C1, C2, C3, C4, C5, C6, C7, C8, C9, C10, C11, C12, C13, C14 · D2\*, D3, D5, D8\*, D9, D10, D13 · E8, E9, E10 · F4\*, F5, F7, F8\*, F12\*, F13, F14, F15, F16, F17, F18, F20 · G1\*, G3\*, G4\*, G5\*, G7 · I8, I9, I13 · J4 · K1, K2, K3 · L2 |
| **On demand** | Bấm mới mở | 35 | A3 · B4, B5, B7\* · D12\*, D14 · E4, E5, E6, E7 · F2, F6, F10, F11, F21\*, F22 · G2\*, G6 · I1, I2, I3, I4, I5, I6, I7\*, I10, I11, I12 · J1, J2, J3, J5, J6, J7\* · K4 |
| **Advanced settings** | Đặt một lần cho sổ, hoặc cho bộ cột | 8 | H1, H2, H3, H5\*, H6\*, H7\*, H8, H10\* |
| **Administrative settings** | Quản lý, ở trang Quản trị | 1 | H4 |

**Contextual** nhiều nhất vì Sổ khách có nhiều ca hiếm nhưng đắt: trùng cont, khách dư tiền, chuyến bộ chờ chọn sổ. Đúng cách là để chúng im lặng khi không xảy ra, không phải bỏ đi.

**Administrative** chỉ còn một link. Mọi cấu hình của cả web đã ở Quản trị: Loại phụ phí, Thông tin cty, Khách, Người dùng, Máy chạy.

## 8. Tên gọi: một thứ một tên

Đề xuất chữ dùng thống nhất ở mọi chỗ trong sổ. Chữ đang đúng thì giữ.

| Thứ | Hôm nay gọi là | Đề xuất |
|---|---|---|
| Danh sách chuyến của đội booking | Sheet, booking, tab Sheet | **Booking** |
| Bảng ghi phụ phí của từng cont | Sheet, bảng chi phí, bảng PS | **Bảng chi phí** |
| Số liệu chép từ sổ cũ trước khi lên web | Sổ gốc, Sheet | **Sổ gốc** |
| Chuyến chưa có đơn giá | chưa giá, chưa có giá, thiếu đơn giá, thiếu giá | **Chưa giá**; ở câu dài là "chưa có giá" |
| Nợ tới lúc này | Còn nợ hiện tại | Giữ |
| Nợ ở cuối một kỳ | Còn nợ cuối T… | Giữ, thêm trạng thái đến nay |
| Bảng giá, VAT, cột riêng của khách | không có tên chung; một chú thích gọi "Cài đặt sổ" | Gọi thẳng tên từng mục trong ⋯ của sổ: **Bảng giá**, **VAT 8%** |

## 9. Quy tắc cho giai đoạn sau

Bảy câu để kiểm mọi thiết kế mới của màn này.

1. Nút đứng ở vùng có cùng phạm vi, nếu không thì tự nói phạm vi.
2. Con số thiếu phần nào thì phần đó được nói ngay cạnh nó.
3. Một việc có một số đếm, dù hiện ở mấy chỗ.
4. Gõ một ô thì ghi ngay. Đổi nhiều ô, hoặc cộng trừ ngoài chuyến, thì thấy nợ trước → sau rồi mới ghi.
5. Trống thì không chiếm chỗ; có tiền thì luôn thấy.
6. Máy chắc thì máy làm, máy không chắc thì điền sẵn và người bấm ghi. Máy không tự ghi giá.
7. Phải tốt cho cả sổ 4 chuyến và sổ 220 chuyến.
