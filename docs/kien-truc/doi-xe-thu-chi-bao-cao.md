# Kiến trúc: Đội xe, Thu chi và báo cáo

[← Toàn cảnh](toan-canh.md)

Các phần đứng cạnh sổ nợ: có dữ liệu riêng, hoặc chỉ đọc sổ để trả lời một câu hỏi khác. Đối chiếu với mã ở commit `208bdcd9`, ngày 31/12/2026.

## Đội xe

Module quản lý chi phí và cước của đội xe. Nó trả lời ba câu: công ty còn nợ tài xế bao nhiêu, đội xe được đòi bao nhiêu cước, và một chặng lãi hay lỗ gộp.

### Vì sao là schema riêng

Đội xe có tiền, có khóa tháng, có Lịch sử như sổ nợ, nhưng **đối tượng khác**: chặng xe thay vì chuyến hàng, tài xế thay vì khách. Một container có thể có nhiều chặng, và có chặng không gắn container nào (chạy rỗng, rút mooc). Nhập chung một bảng thì mọi hàm tiền của sổ nợ phải biết thêm về xe. Vì vậy `doixe` có 23 bảng riêng, và chỉ nối sang `sokhach` bằng tham chiếu đọc.

Hệ quả: hỏng ở Đội xe không làm sai số nợ khách. Đổi lại, một số mẫu (chống trùng, khóa tháng, Lịch sử) phải viết hai lần.

### Một chặng đi từ đầu đến cuối

```mermaid
flowchart LR
  B["Booking có mã nhà xe"] --> C["Chặng cần phân"]
  C -->|"điều xe chọn xe, tài xế"| D["Chặng đã phân"]
  D -->|"văn phòng nhập"| E["Khoản chi"]
  E -->|"tài xế trả"| F["Công ty nợ tài xế"]
  F -->|"hoàn theo đợt, trừ ứng"| G["Đã hoàn"]
  D -->|"giá tuyến, phát sinh"| H["Bảng kê tháng"]
  H -->|"gửi"| I["Đối chiếu xong"]
  I -->|"tiền về"| J["Hết nợ cước"]
```

**Chặng sinh từ booking**, người điều xe chỉ phân công ([`DOI-XE-DIEU-DO-01`](../decisions/doi-xe-dieu-do-01.md)). Việc cần phân đọc từ cùng bản chụp với sổ khách, không lưu lại. Khi phân, DB giữ một bản sao của dòng booking lúc đó. Booking đổi sau thì màn hiện nhãn "booking đã đổi"; máy không tự sửa, vì xe có thể đã chạy.

### Luật tiền

| Luật | Cách làm |
| --- | --- |
| Số dư một tài xế = tổng đã chi − đã hoàn − đã ứng | Tính từ các dòng, không lưu số dư |
| Hoàn theo đợt | Một đợt gắn các dòng chi được chọn. Hủy đợt thì các dòng trở lại chưa hoàn, bắt buộc lý do |
| Dòng đã hoàn hoặc tháng khóa | Không sửa đè. Thêm dòng điều chỉnh mới, chờ hoàn ở đợt sau |
| Bảng kê đã gửi | Không sửa thẳng. Mỗi điều chỉnh gắn một dòng, bắt buộc lý do |
| Đổi giá tuyến | Có ngày áp dụng; tháng đã gửi giữ giá cũ |
| Tiền về | Trả thiếu được, trả thừa bị chặn |
| Gửi lặp | Mỗi lệnh bắt buộc có mã; bảng `doixe.lenh` giữ kết quả |

Khác biệt với sổ nợ đáng chú ý nhất: ở đây **không sửa đè được khoản đã hoàn**. Tiền đã chuyển cho tài xế rồi, nên sửa số cũ sẽ làm lịch sử nói sai về lần chuyển đó.

Code: [`v7_api_doixe.py`](../../cong-no-web-handoff/web/v7_api_doixe.py) (cổng), các migration `*-v7-doi-xe-*.sql` (luật), sáu harness `tools/test_pg_doixe*.py`. Chỉ quản lý vào được.

### Trạng thái từng phần

| Phần | Trạng thái |
| --- | --- |
| Chi phí tài xế, ứng, hoàn | ĐÃ TRIỂN KHAI 18/11/2026 |
| Bảng kê, giá tuyến, tiền về | ĐÃ TRIỂN KHAI 18/11/2026 |
| Chặng từ booking, phân công | ĐÃ TRIỂN KHAI 19/11/2026 |
| Dầu, sửa chữa, lãi lỗ theo xe | Dừng ([`DONG-BANG-01`](../decisions/dong-bang-01.md)), chờ giao lại |
| Mô hình bảng mới | Luật tiền ĐÃ CHỐT ([`DOI-XE-MO-HINH-01`](../decisions/doi-xe-mo-hinh-01.md)), bảng chưa làm. [Thiết kế](../doi-xe-kien-truc-du-lieu.md) là ĐỀ XUẤT |

## Thu chi

Trang này trả lời: **ai báo đã trả hay đã chi trong nhóm chat, và sổ đã có khoản đó chưa?**

```mermaid
flowchart LR
  T["Tin nhóm: thu, chi, ứng + số + tên"] --> P["Khớp mẫu cố định"]
  A["Số đọc từ ảnh chuyển khoản"] --> M
  P --> M["Gộp thành khoản báo"]
  M --> X["So với phiếu thu, ứng, dòng chi"]
  X --> R1["Đã vào sổ"]
  X --> R2["Chờ"]
  X --> R3["Chưa vào sổ, quá 3 ngày"]
  X --> R4["Lệch tiền, cần người xem"]
```

- **Chữ tin không đi vào model.** Đọc bằng mẫu cố định. Mẫu bỏ sót thì chỉ thiếu một dòng nhắc; model đọc sai thì tạo ra khoản tiền không có.
- **Số đọc không ra là trống, không phải 0**, và không vào tổng.
- **Đối tượng** chỉ gắn khi tên khớp đúng một sổ, một xe hoặc một người.
- **Khoảng so:** phiếu từ 3 ngày trước tới 7 ngày sau ngày báo. Hai khoản báo cùng khớp một phiếu thì người chọn, vì ghép sai sẽ che mất một khoản chưa ghi.
- **Không ghi tiền.** Quản lý bấm xác nhận thì chỉ lưu nhận xét về tin đó. Phiếu thu vẫn ghi ở Sổ khách.

Code: [`v7_cash_chat.py`](../../cong-no-web-handoff/web/v7_cash_chat.py). Quyết định: [`ZALO-THU-CHI-01`](../decisions/zalo-thu-chi-01.md).

## Đối chiếu chuyến

Trang này trả lời hai câu: **booking và web lệch chuyến nào**, và **khách nào còn chuyến chưa có giá** ([`DOI-CHIEU-01`](../decisions/doi-chieu-01.md)).

Khác với [máy ghi sổ](nguon-vao.md#máy-ghi-sổ), ở đây so **hai chiều**. Máy ghi hỏi "dòng booking này đã vào sổ chưa"; đối chiếu hỏi thêm "chuyến trong sổ này có trong booking không". Chiều thứ hai bắt được chuyến gõ tay nhầm.

Ba luật giữ con số tin được:

1. **Hai tổng phải giải thích được bằng danh sách.** Web trừ booking luôn bằng số chuyến web dư trừ số chuyến web thiếu. Hai tổng bằng nhau nhưng một thiếu một dư thì vẫn hiện hai chuyến lệch.
2. **Mỗi chuyến booking đếm một lần.** Hai chuyến web cùng container gần một booking thì chỉ một chuyến khớp.
3. **Chuyến không so được không vào số nào**, nằm ở dòng "Chưa tính" kèm lý do.

Phần nặng chạy mỗi giờ từ 7 đến 22 giờ ([`v7_booking_web_hourly.py`](../../cong-no-web-handoff/tools/v7_booking_web_hourly.py)) và ghi ra file. Lúc mở trang, máy ghép lại với sổ hiện tại, nên chuyến vừa sửa hiện đúng; chuyến ghi sau lượt so được gọi là "chờ lượt so", không bị coi là lệch.

## Doanh thu

Doanh thu của một tháng là cột **Phát sinh** của mọi sổ cộng lại, kể cả sổ đã lưu trữ ([`DOANH-THU-01`](../decisions/doanh-thu-01.md)). Trang không có công thức tiền riêng: nó đọc cùng hàm với Sổ khách. Tiền của từng chuyến chia theo loại hàng và đường; phần Phát sinh không thuộc chuyến nào (VAT, điều chỉnh cả tháng) thành một dòng riêng, nên cộng mọi dòng luôn đúng bằng Phát sinh.

Số nằm trong file do lượt so mỗi giờ ghi. Quản lý bấm ↻ để tính lại ngay. Trang ghi giờ của số, và báo khi số đã cũ.

## Tổng quan và nợ theo hạn

Tổng quan đọc thẳng DB bằng các view đọc của `sokhach`. Nợ theo hạn không phải cột lưu sẵn mà tính từ phần còn mở của từng tháng sau [phân bổ](../architecture.md#6-phân-bổ-nợ).

Một điểm dễ gây hiểu nhầm: "thu tháng này" ở Tổng quan tính theo **tháng của sổ**, còn Bảng thu tính theo **ngày tiền về**. Hai số khác nhau là đúng. Lịch sử trước tháng 11/2026 ghi khoản thu vào khối của tháng nợ, nên so nợ giữa các tháng cũ phải dựng lại theo ngày tiền về.

## Theo dõi việc, Nhật ký, Máy chạy

Ba trang này nói về **việc làm web**, không về tiền. Dữ liệu là file JSON hoặc trạng thái máy, tách khỏi DB nghiệp vụ.

- **Theo dõi việc** ([`THEO-DOI-01`](../decisions/theo-doi-01.md)): thẻ việc tự đổi cột theo PR trên GitHub. Máy chỉ đổi cột khi trạng thái suy ra từ PR **đổi**, nên thẻ người kéo tay không bị kéo ngược.
- **Nhật ký công việc** ([`NHAT-KY-01`](../decisions/nhat-ky-01.md)): PR đã merge, tóm tắt bằng câu thường do model viết từ tiêu đề và mô tả PR.
- **Máy chạy** ([`JOB-01`](../decisions/job-01.md)): 42 job đang bật, chạy ở đâu, lần cuối ra sao. Danh mục khai trong repo; trạng thái thật đọc từ systemd, còn PC báo lên mỗi 5 phút. Tắt có chủ ý được khai riêng để không báo đỏ giả.

## Giới hạn

1. **Đội xe chưa có dầu, sửa chữa, lương.** "Lãi gộp" một chặng chưa phải lãi lỗ thật của xe.
2. **Thu chi phụ thuộc cách nhắn.** Người nhắn ngoài mẫu thì trang không thấy. Trang không chứng minh được "mọi khoản đã vào sổ", chỉ chỉ ra khoản chưa vào mà nó thấy.
3. **Đối chiếu và Doanh thu trễ tối đa một giờ** nếu không bấm ↻, và ngoài 7–22 giờ thì không tự chạy.
4. **Chuyến thiếu ở cả booking lẫn web thì không trang nào thấy.**
