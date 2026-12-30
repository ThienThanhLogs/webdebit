# Kiến trúc: sao lưu, phục hồi và canh máy

[← Toàn cảnh](toan-canh.md)

Khi máy hỏng thì mất gì, lấy lại bằng cách nào, và ai biết khi một phần âm thầm ngừng chạy. Đối chiếu với mã ở commit `208bdcd9`, ngày 31/12/2026. Thao tác: [vận hành](../van-hanh.md), [dựng lại máy](../rebuild-hao.md), [ghi tạm khi web dừng](../ghi-tam-khi-web-dung.md).

## Bài toán

Web là sổ chính thức duy nhất từ 1/12/2026, chạy trên một máy, một ổ đĩa. Không có máy dự phòng nóng. Thiết kế vì vậy không cố tránh dừng, mà trả lời ba câu:

1. Mất tối đa bao nhiêu dữ liệu?
2. Lấy lại mất bao lâu, và đã thử chưa?
3. Hỏng thì có ai biết không?

## Bốn đường sao lưu

```mermaid
flowchart LR
  DB[("PostgreSQL")]
  subgraph H["Máy chủ"]
    D["Bản dump<br/>mỗi giờ 6–22, mỗi đêm"]
    K1[("Kho pgBackRest 1")]
    OUT["Hộp chờ<br/>đã mã hóa age"]
  end
  subgraph R["Cloudflare R2"]
    K2[("Kho pgBackRest 2<br/>đã mã hóa")]
    LK[("Bản khóa<br/>35 ngày không xóa được")]
  end
  PC[("PC, kéo về")]
  T["Phục hồi thử<br/>mỗi tuần"]
  DB -->|"nhật ký ghi, tối đa 5 phút"| K1
  DB -->|"nhật ký ghi, tối đa 5 phút"| K2
  DB --> D --> OUT
  OUT -->|"PC tự kéo, khóa chỉ đọc"| PC --> T
  OUT -->|"bốn lần mỗi ngày"| LK
```

| Đường | Mất tối đa | Cứu khỏi |
| --- | --- | --- |
| Kho 1 trên máy | Khoảng 5 phút | Lệnh sai, DB hỏng, khi ổ còn |
| Kho 2 trên R2 | Khoảng 5 phút | Ổ chết, máy mất |
| Bản dump, PC kéo về | 1 giờ 45 phút trong 6–22 giờ, khi có PC bật | Kho pgBackRest hỏng hay mất mật khẩu; đọc được từng bảng |
| Bản khóa trên R2 | Khoảng nửa ngày làm việc | Có người xóa hết các bản kia, kể cả bằng khóa của máy chủ |

**Vì sao không chọn một.** Mỗi đường hỏng theo cách khác nhau. pgBackRest chép vật lý, phục hồi được về một thời điểm bất kỳ, nhưng chép cả dữ liệu hỏng. Bản dump là lôgic, phục hồi được sang máy khác và kiểm được từng bảng, nhưng thưa hơn. Cả hai đều có thể bị xóa bằng khóa trên máy chủ, nên cần đường thứ tư.

### Bản dump tự chứng minh

[`v7_backup.py`](../../cong-no-web-handoff/tools/v7_backup.py) chụp dữ liệu và bản kê `MANIFEST` trên **cùng một snapshot** của DB. Bản kê có số dòng từng bảng và tổng nợ từng khách. Phục hồi xong thì tính lại và so. Vì vậy câu hỏi không phải "file có mở được không" mà "tiền có đúng như lúc chụp không".

### Kéo thay vì đẩy

PC kéo bản về bằng khóa chỉ đọc. Máy chủ không có khóa nào vào PC. Ai chiếm được máy chủ thì không với tới bản trên PC.

### Bản khóa phải tự thử khóa

R2 có luật cấm xóa và ghi đè 35 ngày cho riêng một thư mục ([`BAN-SAO-KHOA-01`](../decisions/ban-sao-khoa-01.md)). Mỗi lượt đưa bản lên, công cụ đưa một file thử rồi **cố xóa nó**. Phải bị từ chối. Xóa được nghĩa là luật đã mất, và lượt đó báo lỗi. Con số 35 ngày phủ hết một vòng chốt tháng, lúc sai sót hay lộ ra.

## Phục hồi đã thử tới đâu

| Phép thử | Nhịp | Chứng minh |
| --- | --- | --- |
| Dựng DB bản thử từ bản sao mới nhất | Mỗi đêm | Bản dump phục hồi được trên chính phiên bản đang dùng |
| Diễn tập trên PC, trong container không mạng | Mỗi tuần ([`PHUC-HOI-THU-01`](../decisions/phuc-hoi-thu-01.md)) | Bản đã kéo giải mã được; số dòng, tổng nợ, catalog khớp |
| Dựng lại máy trống theo tài liệu | 25/11/2026, một lần | Lõi dữ liệu và web lên trong 13 phút |

**Chưa thử:** dựng trọn cả máy thật, gồm cài hệ điều hành, mạng riêng, tên miền và các khóa. Ước 2–3 giờ. Đây là ước, không phải số đo.

Trong lúc web dừng, người nhập ghi vào một file tạm rồi nhập lại; quy trình có sẵn.

## Lưới an toàn

Sao lưu cứu khỏi mất dữ liệu. Nó không cứu khỏi **dữ liệu sai được chép đều đặn**. Lưới an toàn ([`LUOI-AN-TOAN-01`](../decisions/luoi-an-toan-01.md)) kiểm sổ thật mỗi 15 phút, chỉ đọc, bốn điều:

1. **Phiếu thu chia đủ.** Các dòng phân bổ còn hiệu lực cộng đúng tiền phiếu; phiếu hủy không còn dòng nào.
2. **Số tổng khớp.** Số ở Tổng quan bằng tổng các sổ. Phần đọc trọn từng sổ chia tám lượt để không chậm web.
3. **Sổ không tự đổi.** Dữ liệu tiền khác lượt trước mà số phiên bản đứng yên nghĩa là có thay đổi ngoài đường lệnh: sửa tay, migration, phục hồi nhầm.
4. **Lịch sử chỉ thêm.** Dòng đã thấy không bị sửa, xóa hay chen.

Điều 3 và 4 so với lượt trước, nên bắt được cả thứ mà ràng buộc trong DB không bắt được: một người có quyền cao sửa thẳng bảng.

## Máy canh

[`v7_watchdog.py`](../../cong-no-web-handoff/tools/v7_watchdog.py) chạy mỗi 15 phút, kiểm nhiều nhóm, và báo ra dịch vụ ngoài healthchecks.io ([`CANH-BAO-01`](../decisions/canh-bao-01.md)).

```mermaid
flowchart LR
  W["Máy canh, 15 phút"] --> G1["Tiền"]
  W --> G2["Lưới an toàn"]
  W --> G3["Sao lưu, ổ đĩa"]
  W --> G4["Zalo, bảo hiểm"]
  W --> G5["WeChat"]
  W --> G6["PC và container"]
  W --> G7["Bản thử"]
  W --> G8["Nhịp sống"]
  G1 --> HC["healthchecks.io"]
  G2 --> HC
  G3 --> HC
  G4 --> HC
  G5 --> HC
  G6 --> HC
  G7 --> HC
  G8 --> HC
  HC -->|"đổi trạng thái, hoặc im quá hạn"| M["Email"]
```

**Im lặng là báo động.** Máy chủ mất điện thì không gửi được gì. Vì vậy dịch vụ ngoài chờ **nhịp**, và gửi email khi nhịp không tới. Không có phép này, hỏng nặng nhất lại là lần không ai được báo.

**Kiểm kết quả, không kiểm tiến trình.** Một job "đang chạy" vẫn có thể không làm gì. Máy canh nhìn dấu vết để lại:

| Nhóm | Ví dụ điều được kiểm |
| --- | --- |
| Tiền | Web đọc được DB; bản chụp booking không cũ quá 60 phút; booking vẫn có chuyến mới; Việc cần làm không lỗi liền hai lượt, không cũ quá 90 phút |
| Sao lưu | Bản giờ, bản ngày, bản nền, bản khóa, lần PC kéo, lần phục hồi thử đều đủ mới; ổ còn trên 10%; ổ cứng không tự báo hỏng |
| Zalo, bảo hiểm | Kênh còn đăng nhập; bộ não còn nhịp; giấy được nhập và ghi đều |
| PC và container | Job trên PC không lỗi liền hai lượt, trong giờ làm việc |

**Chống báo nhầm.** Nhiều phép chỉ báo ở lượt lỗi thứ hai, vì lỗi mạng lẻ tự lành. Job tắt có chủ ý được khai trong danh mục. Email báo nhầm nhiều thì người ta thôi đọc, và lần thật cũng bị bỏ qua.

**Nội dung báo chỉ có mã và số đếm**, không tên khách, không số tiền, vì email và dịch vụ báo là bên ngoài.

## Tắt nhanh từng phần

| Muốn dừng | Cách | Phần còn chạy |
| --- | --- | --- |
| Máy tự ghi sổ | Bỏ trống cờ `WEBDEBIT_AUTO_SHEET` | Người vẫn nhập, mọi việc hiện ở Việc cần làm |
| Ghi phí bảo hiểm | Tắt dòng cron | Giấy hiện cho người bấm |
| Bot | Dừng dịch vụ | Web và sổ không đổi |
| Mọi thứ ghi sổ | Dừng API | Không gì; ghi vào file tạm |

Lệnh cụ thể ở [vận hành](../van-hanh.md#dừng-mọi-máy-ghi-tiền).

## Giới hạn

1. **Một máy, một ổ.** Hỏng là dừng cho tới khi dựng lại. Không tự chuyển sang máy khác.
2. **Mất điện là dừng.** Máy không có pin. PostgreSQL tự phục hồi khi máy lên lại; ngày 28/11/2026 đã xảy ra và DB phục hồi sạch.
3. **Check đang đỏ thì lỗi mới cùng nhóm không có email mới.** Dịch vụ chỉ báo khi trạng thái đổi. Người xem phải mở trang chi tiết.
4. **Khóa giải mã là điểm chung.** Mất khóa age và mật khẩu kho thì mọi bản sao vô dụng. Chúng được giữ ngoài máy chủ.
5. **Lưới an toàn kiểm luật, không kiểm sự thật.** Một phiếu thu gõ sai số tiền nhưng chia đúng luật vẫn qua. Phần đó thuộc về [Thu chi](doi-xe-thu-chi-bao-cao.md#thu-chi) và người đối chiếu.
