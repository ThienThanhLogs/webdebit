# Kiến trúc: kiểm thử và triển khai

[← Toàn cảnh](toan-canh.md)

Một thay đổi đi từ máy người viết tới web thật qua những cửa nào, và mỗi cửa bắt loại lỗi gì. Đối chiếu với mã ở commit `208bdcd9`, ngày 31/12/2026. Lệnh hằng ngày: [cẩm nang phát triển](../development.md), [tự động triển khai](../hao-auto-deploy.md).

## Bài toán

Hệ thống sống chỉ có một máy, và mỗi thay đổi mã đã merge tự lên chỗ người ta đang nhập tiền. Không có đội kiểm thử. Vì vậy mỗi loại lỗi phải có một cửa tự động bắt được nó, và bản hỏng phải tự lùi.

```mermaid
flowchart LR
  A["Máy người viết<br/>check:may"] --> B["PR<br/>Tests, ci-ok"]
  B --> C["Hàng đợi merge<br/>Tests lại trên bản đã gộp"]
  C --> D["main"]
  D --> E{"Có SQL hay loader?"}
  E -->|"không"| F["Bản thử<br/>DB bản sao"]
  E -->|"có"| G["Dừng, làm tay theo runbook"]
  F -->|"kiểm sống, đọc thử sổ"| H["Máy thật"]
  H -->|"kiểm sống, đọc thử sổ"| I["Xong"]
  H -->|"hỏng"| J["Tự lùi bản trước"]
  F -->|"hỏng"| K["Dừng, máy thật chưa đổi"]
```

## Các lớp test

Mỗi lớp tồn tại vì lớp rẻ hơn nó không bắt được một loại lỗi.

| Lớp | Bắt được | Không bắt được |
| --- | --- | --- |
| Luật nghiệp vụ viết thành lint ([`business-rules.js`](../../scripts/business-rules.js)) | Tính tiền bằng số thực, dùng giờ máy thay giờ Việt Nam, phụ thuộc sai chiều | Hành vi |
| Test đơn vị JS và Python | Một hàm trả sai | Hai phần đúng riêng, sai khi ghép |
| Trình duyệt với máy chủ giả | Phím, con trỏ, vẽ lại, mất mạng, trả lời tới trễ | SQL |
| Harness PostgreSQL thật | Khóa, quyền, trigger, phân bổ, gửi lặp | Giao diện |
| Chuỗi lệnh ngẫu nhiên so với mô hình | Tổ hợp thao tác không ai nghĩ ra | Lỗi có ở cả mô hình lẫn mã |
| Bản sao dữ liệu thật ở PC | Dữ liệu cũ kỳ lạ | Tải nhiều người cùng lúc |

### Đáp án phải đến từ nơi khác

Test tiền viết bằng cách chép kết quả của mã thì luôn xanh. Vì vậy phân bổ nợ cũ trước có **một bản thứ hai**, viết riêng bằng Python từ luật chứ không dịch từ SQL ([`v7_fifo_model.py`](../../cong-no-web-handoff/tools/v7_fifo_model.py)). Harness sinh chuỗi lệnh ngẫu nhiên, chạy lên PostgreSQL thật, rồi so từng tháng với mô hình. Trên PR hạt giống cố định, để một PR không đỏ vì chuỗi mới không liên quan; muốn tìm rộng hơn thì chạy tay với hạt giống ngẫu nhiên. Hạt giống luôn được in ra, nên chuỗi đỏ chạy lại được.

### PostgreSQL thật, không giả

Harness dựng PostgreSQL 18 mới trong container cho mỗi lượt. Bộ giả DB không có khóa dòng, không có quyền role, không có `SECURITY DEFINER`, mà đó đúng là những thứ hệ thống dựa vào. Riêng một harness diễn tập nâng cấp: dựng schema cũ, áp từng migration, rồi so với schema dựng mới.

### Trình duyệt

Sổ khách là phần khó test nhất. Lỗi ở đây là **thứ tự**: Enter rồi gõ tiếp khi lượt lưu trước chưa về, máy dán thêm chuyến giữa lúc gõ, bản mới tới khi còn ô nháp.

- Máy chủ giả giữ một sổ thật trong RAM, có phiên bản, độ trễ và lỗi theo kịch bản.
- Test chờ trang **yên** (không còn yêu cầu, không còn việc chờ) thay vì chờ một số mili giây.
- [Bộ kiểm nhập liệu](../../specs/kiem-nhap-lieu.md) chấm theo bảy bất biến, như "số không bao giờ vào ô khác ô người gõ định", thay vì theo cách mã đang chạy.
- Mỗi đêm bộ này còn chạy với các **lỗi cài sẵn**: cố tình làm hỏng mã rồi xem bộ kiểm có đỏ không. Bộ kiểm không đỏ khi mã hỏng thì vô dụng.

## CI

Workflow [`test.yml`](../../.github/workflows/test.yml) chạy ở mỗi PR và một lần nữa trong hàng đợi merge.

| Nhóm job | Nội dung |
| --- | --- |
| `python` | Ubuntu với ba bản Python, cộng Windows |
| `postgres-v7-*` (tám job), `postgres-doixe` | Chạy khi diff có thể đụng DB |
| `javascript` | Lint, test đơn vị, trình duyệt chia hai phần, trên Ubuntu và Windows |
| `ai-framework` | Quy trình làm việc trong repo |
| `review-tien` | PR đổi mã tiền phải có một phiên riêng đọc, trên **đúng** bản đang merge |
| `ci-ok` | Gom tất cả. Là check bắt buộc duy nhất |

**Vì sao một check gom.** GitHub coi job bị bỏ qua là đạt. `ci-ok` luôn chạy và chỉ nhận "đạt" hoặc "bỏ qua có chủ ý", nên một job bị hủy không lọt thành xanh.

**Vì sao hàng đợi merge.** Hai PR đều xanh riêng vẫn có thể hỏng khi gộp. Hàng đợi chạy test trên đúng bản sẽ thành `main`, và lượt triển khai đòi thấy lượt xanh đó trên đúng SHA ([`MERGE-QUEUE-01`](../decisions/merge-queue-01.md)).

**Ban đêm** có hai lượt thêm: chạy lặp test trình duyệt để tìm test lúc đỏ lúc xanh, và bộ kiểm nhập liệu bản dài. Một lần "test chập chờn" trước đây hóa ra là lỗi thật của trang, nên chập chờn được xử như lỗi.

**Lượt đọc của máy** ([`REVIEW-MAY-01`](../decisions/review-may-01.md)) ghi nhận xét lên PR đụng tiền, DB hay triển khai. Nó không chặn và không thay phiên review riêng.

## Triển khai mã

[`deploy-hao.yml`](../../.github/workflows/deploy-hao.yml) chạy khi có commit mới trên `main`.

1. **Xác nhận** lượt Tests xanh trên đúng SHA. Không thấy thì đỏ, không im lặng bỏ qua.
2. **So diff với bản đang chạy.** Có SQL, migration hay loader thì dừng. SHA cũ hơn bản đang chạy thì bỏ qua: không triển khai lùi.
3. **Đóng gói theo danh sách cho phép.** Gói không mang SQL, migration hay test trình duyệt.
4. **Vào máy qua mạng riêng** bằng khóa SSH chỉ chạy được một lệnh. Khóa này không mở được shell.
5. **Bản thử**, rồi **máy thật**, cùng một script [`hao-release.sh`](../../scripts/deploy/hao-release.sh).

Trên máy, script làm theo thứ tự: khóa để không có hai lượt cùng lúc; từ chối bản mà bản thử chưa chạy; giải nén ra thư mục mới; đổi một liên kết `current` (thao tác nguyên tử); khởi động lại; kiểm.

### Hai phép kiểm sau khi lên

- **Kiểm sống:** trong 30 giây phải trả 200, và phải đọc được DB bằng đúng đường của ứng dụng.
- **Đọc thử sổ:** gọi các đường mà màn hình dùng, rồi kiểm bất biến trên chính câu trả lời. Cần phép này vì kiểm sống chỉ chứng minh tiến trình chạy và DB trả lời, không chứng minh sổ đọc được.

Không đạt thì đổi liên kết về bản trước và khởi động lại. Năm bản gần nhất được giữ.

### Bản thử

Một API thứ hai trên cùng máy, có DB riêng, chỉ quản lý vào được, không ra mạng, không có máy ghi sổ, và bị giới hạn bộ nhớ để không giành tài nguyên của máy thật. DB của nó dựng lại lúc 4:30 mỗi sáng **từ bản sao lưu mới nhất**. Vì vậy đêm nào cũng có một lần phục hồi thật; hỏng thì máy canh báo.

## Triển khai database

Mã lùi được bằng cách đổi liên kết. Dữ liệu thì không, nên SQL đi đường khác, làm tay ([`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md), [`MIGRATION-BAN-THU-01`](../decisions/migration-ban-thu-01.md)).

```mermaid
sequenceDiagram
  autonumber
  participant O as Người làm
  participant S as Bản thử
  participant P as Máy thật
  O->>S: v7_migrate apply (DB bản thử)
  O->>S: release mã
  S-->>O: kiểm sống, đọc thử
  Note over O,S: Hỏng ở đây thì máy thật chưa đổi gì
  O->>P: sao lưu, chụp tổng nợ từng khách
  O->>P: v7_migrate apply, ghi băm trong cùng giao dịch
  O->>P: đối soát tổng nợ, chạy checker catalog
  O->>P: release mã
```

- **[`v7_migrate.py`](../../cong-no-web-handoff/tools/v7_migrate.py)** ghi tên file và mã băm vào `sokhach.schema_migration` trong cùng giao dịch với migration. Nhờ đó biết chắc file nào đã áp, và file đã áp bị sửa thì lộ.
- **Tổng nợ từng khách** phải bằng nhau trước và sau, trừ khi migration cố ý đổi số.
- **Checker catalog** so quyền, chủ sở hữu, thân hàm, trigger của DB thật với bản khai trong repo. Nó bắt được hàm sửa tay hay quyền cấp thừa.
- **Tương thích hai chiều trong lúc chuyển.** Trong khoảng giữa hai bước, DB mới chạy với mã cũ. Migration vì vậy phải chịu được mã cũ; bỏ một cột là hai đợt.

## Giới hạn

1. **Triển khai là khởi động lại một tiến trình.** Yêu cầu tới lúc đó phải chờ, không bị từ chối ([khởi động lại](web-va-api.md#khởi-động-lại-không-rớt-kết-nối)); các bộ nhớ trong RAM mất và phải làm ấm lại.
2. **Bản thử nằm cùng máy.** Nó không bắt được lỗi do hệ điều hành hay ổ đĩa của máy thật.
3. **Đọc thử sổ chỉ xem một sổ mẫu và tổng chung.** Quét mọi sổ là việc của [lưới an toàn](sao-luu-va-canh-may.md#lưới-an-toàn) sau đó.
4. **Hermes web, kênh Zalo và bản sao lưu không theo lượt triển khai này.** Chúng chạy bản ghim, đổi bằng tay.
5. **Chuỗi lệnh ngẫu nhiên trên PR luôn là cùng một bộ.** Tìm chuỗi mới là việc chạy tay.
6. **Không có thử tải định kỳ.** Số đo tốc độ là từng lần, trên dữ liệu của ngày đo.
7. **Test không thay người dùng.** Chúng kiểm luật đã viết ra. Luật hiểu sai thì mọi lớp đều xanh.
