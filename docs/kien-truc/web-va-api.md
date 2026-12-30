# Kiến trúc: web và API

[← Toàn cảnh](toan-canh.md)

Phần từ phím bấm tới cửa vào PostgreSQL. Bên trong PostgreSQL ở [trang sổ nợ](../architecture.md). Đối chiếu với mã ở commit `208bdcd9`, ngày 31/12/2026.

## Lựa chọn nền

- **Máy chủ:** Python, thư viện chuẩn, `ThreadingHTTPServer`. Không framework. Phụ thuộc ngoài duy nhất lúc chạy là `psycopg` cho pool đọc, và mất nó thì API lùi về `psql`.
- **Trình duyệt:** HTML, CSS, JavaScript thuần, không framework, không bước build bắt buộc. Riêng Sổ khách được gộp thành một file.
- **Lý do rút từ mã, không có quyết định riêng ghi lại:** ít người dùng, một máy, một người giữ. Ít phụ thuộc nghĩa là ít thứ phải vá và dựng lại máy nhanh hơn. Đổi lại, dự án phải tự viết và tự test những gì framework cho sẵn: giữ kết nối, giới hạn thân, nén, hàng đợi gửi, vẽ lại từng phần.

## Đường đi của một yêu cầu

```mermaid
flowchart TB
  B["Trình duyệt"]
  subgraph NET["Hai cổng nghe"]
    L["Loopback, HTTP<br/>sau Tailscale Serve"]
    T["Địa chỉ tailnet, HTTPS<br/>tên miền riêng, giữ kết nối"]
  end
  H["Handler<br/>v7_api_http.py"]
  G["handle<br/>v7_api_handle.py"]
  ID["Danh tính, vai<br/>v7_identity, v7_access, v7_role"]
  subgraph RT["Bảng route"]
    PG["Trang và file tĩnh"]
    RD["Đường đọc"]
    WR["Lệnh ghi sổ<br/>validate"]
    HN["Xử lý riêng<br/>Sheet, bot, Đội xe, báo cáo"]
  end
  C["Bộ nhớ đọc<br/>v7_read_cache.py"]
  PO["Pool chỉ đọc<br/>v7_db_pool.py"]
  PS["psql mỗi lệnh<br/>v7_psql.py"]
  D[("PostgreSQL")]
  B --> L --> H
  B --> T --> H
  H --> G --> ID --> RT
  RD --> C --> PS
  RD --> PO --> D
  WR --> PS --> D
  HN --> PS
  WR -->|"bỏ dấu, báo trang, đánh thức luồng tính sẵn"| C
```

Các lượt kiểm trước khi chạm DB, rồi việc làm sau lệnh ghi:

1. `Host` phải là tên đã khai. Chặn trang ngoài trỏ tên miền của họ về máy này.
2. `POST` phải có `Origin` của chính web. Chặn trang khác gửi lệnh bằng danh tính của người đang mở web.
3. Kiểu nội dung và cỡ thân. Trần cỡ khác nhau theo route, vì chỉ route ảnh cần lớn.
4. Danh tính, giải một lần rồi dùng cho cả yêu cầu. Sau đó mới tới vai và route.
5. `validate`: đúng tập trường, đúng kiểu, tiền là chuỗi số nguyên trong hạn. Trường lạ bị từ chối, không bỏ qua.
6. Gọi một hàm DB. Lỗi DB đổi thành mã lỗi API kèm câu tiếng Việt.
7. Sau lệnh ghi: bỏ dấu bộ nhớ đọc, báo các trang đang mở, đánh thức luồng tính sẵn.

Bảng route ở [`v7_api_tables.py`](../../cong-no-web-handoff/web/v7_api_tables.py) và [`v7_api_routes.py`](../../cong-no-web-handoff/web/v7_api_routes.py). Ở commit này: 41 lệnh ghi sổ sinh SQL từ bảng khai, 42 `POST` xử lý riêng, 17 `POST` không đụng số nợ, 25 đường đọc gọi thẳng hàm DB, 34 đường đọc xử lý riêng. Lệnh ghi mới chỉ thêm dòng vào bảng khai và luật kiểm; câu SQL không viết tay.

### Hai cổng nghe

| | Sau Tailscale Serve | HTTPS trực tiếp |
| --- | --- | --- |
| Ai kết nối | `tailscaled` trên cùng máy, qua loopback | Trình duyệt, qua địa chỉ tailnet |
| Danh tính | Header do Serve gắn, chỉ tin khi đầu kia là tiến trình của `root` | Hỏi `tailscaled` "địa chỉ này là ai" |
| Giao thức | HTTP/1.0, mỗi yêu cầu một kết nối | HTTP/1.1, giữ kết nối 30 giây; TLS 1.2 trở lên |

Cổng thứ hai có vì [tên miền riêng](../../specs/v7-tailnet-custom-domain.md). Nó giữ kết nối vì ở đó phần mở kết nối tốn hơn phần xử lý: đo 3/12/2026, một file tĩnh nhỏ từ trung vị 17 ms còn 4 ms ([spec](../../specs/v7-api-giu-ket-noi.md)). Mỗi cổng có trần 96 luồng. Hết suất thì một kết nối đang rảnh bị đóng để nhường chỗ.

### Chống kết nối treo

Máy chủ một-luồng-một-kết-nối dễ bị giữ hết luồng bởi kết nối chậm. Vì vậy có hạn cho từng giai đoạn: bắt tay TLS 5 giây, đọc xong phần đầu 10 giây, thân phải tới ít nhất 16 KB mỗi giây. Header `Content-Length` lặp hoặc mâu thuẫn thì từ chối và đóng, để hai yêu cầu không bị đọc lẫn vào nhau trên kết nối giữ lại.

### Khởi động lại không rớt kết nối

Mỗi lần triển khai là một lần khởi động lại API. `systemd` giữ cổng nghe trong lúc đó: tiến trình cũ ngừng nhận, làm nốt việc đang dở, trao cổng cho tiến trình mới. Yêu cầu tới giữa chừng nằm chờ trong hàng của hệ điều hành thay vì bị từ chối ([`v7_api_restart.py`](../../cong-no-web-handoff/web/v7_api_restart.py), [spec](../../specs/v7-api-khoi-dong-lai.md)).

## Ai xem được gì

Danh tính là login Tailscale. Không có mật khẩu, cookie hay phiên đăng nhập trong web.

| Lớp | Luật | Hỏng thì |
| --- | --- | --- |
| Được vào | Login nằm trong danh sách cố định của cấu hình, hoặc trong file mà trang Người dùng ghi | File hỏng: chỉ còn danh sách cố định, và không cho ghi đè file |
| Vai | Quản lý nếu có trong danh sách quản lý, còn lại là nhân viên | Chưa khai danh sách đó thì mọi login là quản lý; đây là chế độ cho máy dev, máy thật có khai |
| Màn | Nhân viên chỉ mở được các trang trong `USER_PAGES` | Quên khai trang mới thì chỉ quản lý thấy |
| Dữ liệu | Nhóm API quản lý chặn theo tiền tố đường dẫn, không dựa vào nút ẩn | Trả 403. Thêm nhóm API quản lý thì phải khai tiền tố cùng PR |
| Bot | User hệ điều hành của bot chỉ được `GET`, và mang tên người hỏi | |

Vai **không** chia quyền ghi sổ: nhân viên sửa được mọi sổ, mọi tháng ([`QUYEN-01`](../decisions/quyen-01.md)). Dấu vết nằm ở Lịch sử.

### Các màn

| Màn | Vai | Việc | Nguồn số |
| --- | --- | --- | --- |
| Tổng quan | Mọi người | Tổng nợ, tuổi nợ, khách, tháng | Hàm Tổng quan, qua bộ nhớ đọc |
| Công nợ theo tháng | Mọi người | Ma trận khách × tháng | `get_receivables_matrix` |
| Sổ khách | Mọi người | Nhập và sửa một sổ | `get_ledger` và tám phần chiếu |
| Bảng thu | Mọi người | Mọi phiếu thu theo ngày | `receipt-book` |
| Đối chiếu | Mọi người | Chuyến lệch giữa booking và web | Bản chụp mỗi giờ |
| Chat Zalo | Mọi người | Đọc nhóm khách, đánh dấu hứa trả | Gói từ PC |
| Lịch sử ghi sổ | Mọi người | Ai đổi gì | `event` |
| Hỏi đáp, Nối WeChat | Mọi người | Hỏi bot | [Bot](bot-va-ai.md) |
| Việc cần làm | Quản lý | Hàng chờ máy không tự quyết | Hộp việc trong RAM |
| Đòi nợ | Quản lý | Ai cần nhắc, đã nhắc chưa | `reminders` |
| Đội xe, Bảng kê | Quản lý | [Đội xe](doi-xe-thu-chi-bao-cao.md#đội-xe) | Schema `doixe` |
| Doanh thu, Thu chi | Quản lý | [Báo cáo](doi-xe-thu-chi-bao-cao.md) | File JSON, tin Zalo |
| Máy chạy, Theo dõi việc, Bot Zalo | Quản lý | Tình trạng máy, việc phần mềm, bot | File trạng thái |
| Người dùng, Khách, Loại phụ phí, Thông tin cty | Quản lý | Danh mục | DB và file |

## Đọc: vì sao có ba tầng bộ nhớ

`get_ledger` dựng cả sổ bằng một hàm SQL lớn, và Tổng quan đọc mọi sổ. Ổ đĩa của máy chủ chậm, nên đọc lại từ đầu mỗi lần mở màn thì người dùng thấy rõ.

| Tầng | Giữ gì | Khi nào sai được |
| --- | --- | --- |
| Bộ nhớ đọc, tối đa 96 MB | Kết quả của 7 hàm nặng, khóa theo **dấu** của dữ liệu | Lệnh ghi từ ngoài API: chậm thêm tối đa một giây |
| Bộ nhớ chiếu | Tám phần ghép sổ với booking, PS, bảo hiểm | Theo dấu sổ và dấu các file nguồn |
| Tính sẵn (`WARMER`, `BOOKS`) | Tổng quan, và tối đa 12 sổ vừa mở trong 30 phút | Chỉ là chạy trước, không giữ số riêng |

**Dấu** là một chuỗi băm mà DB tính rất nhanh từ phiên bản sổ và những thứ ảnh hưởng tới kết quả. API hỏi dấu trước; dấu chưa đổi thì trả bản đang giữ. Cách này không cần đoán hạn hết hiệu lực: dữ liệu đổi thì dấu đổi.

Lệnh ghi đi qua API bỏ dấu ngay, nên người vừa ghi luôn đọc thấy bản mới. Lệnh ghi và máy ghi sổ không bao giờ đọc qua bộ nhớ này.

Bộ nhớ giữ chữ JSON chứ không giữ đối tượng Python. Mỗi lượt dựng lại một bản mới, nên nơi gọi sửa kết quả cũng không làm hỏng bản đang giữ.

### Nhiều câu trong một lượt đọc

Một `GET` có thể gồm nhiều câu SQL. Ở mức cô lập mặc định, một phiếu thu commit giữa hai câu sẽ làm tổng nợ và danh sách phiếu lệch nhau trong cùng một trả lời. Vì vậy các lượt đọc này chạy `REPEATABLE READ, READ ONLY`: mọi câu thấy cùng một ảnh dữ liệu.

### Kết nối tới PostgreSQL

Đường đọc nhẹ đi qua pool `psycopg` chỉ đọc, tối đa 4 kết nối. Lệnh ghi và lượt đọc nặng mở một tiến trình `psql` mỗi lần. Cả hai dùng chung trần 12. Câu lệnh có hạn 15 giây, chờ khóa có hạn 12 giây. Vì sao đường ghi không dùng pool: [trade-off](../architecture.md#phương-án-đã-loại).

## Báo cho trang khác biết

Một luồng SSE (máy chủ đẩy sự kiện qua kết nối giữ mở) mang hai loại tin: ai đang ở đâu, và sổ nào vừa đổi. Tin chỉ nói **mã sổ đã đổi**, không mang số tiền. Trang nhận tin thì tự gọi đọc lại qua đường thường, nên quyền xem và tính nhất quán vẫn do đường đọc giữ.

- Cả trình duyệt chỉ giữ một luồng: một tab giữ, chuyển tin cho các tab khác.
- Trần 40 luồng toàn máy, 4 luồng mỗi người. Luồng đóng sau 10 phút rồi trang nối lại.
- Mất luồng thì trang hỏi định kỳ. Hỏng phần này không ảnh hưởng tới ghi sổ.

## Trong trình duyệt

### Bố cục mã

Mỗi màn có một trang HTML nạp file theo thứ tự thẻ. Quy ước chung: `*-model.js` là hàm thuần, chạy được trong Node và có test riêng; `*-ui.js` vẽ và nhận sự kiện. Lint `ARCH-03` cấm cộng trừ tiền trong file `*-ui.js`.

Sổ khách lớn nhất: 71 file JavaScript và 17 file CSS gộp theo [`so-khach-v7-live.pack.json`](../../cong-no-web-handoff/preview/so-khach-v7-live.pack.json). Các phần không gọi thẳng nhau mà qua đối tượng `ctx`. File [`so-khach-v7-ctx.js`](../../cong-no-web-handoff/preview/so-khach-v7-ctx.js) khai từng trường: ai ghi, ai đọc, đọc lúc cài hay lúc chạy. Thiếu, thừa hoặc sai thứ tự thì trang dừng ngay khi mở kèm tên trường, và một test so bản khai với mã thật.

### Hàng đợi ghi

Người nhập gõ xuống một cột giá nhanh hơn máy chủ trả lời. Chờ từng ô thì chậm hơn Excel; gửi song song thì lệnh sau mang phiên bản cũ và bị từ chối. Cách làm ở [`so-khach-v7-api.js`](../../cong-no-web-handoff/preview/so-khach-v7-api.js):

```mermaid
stateDiagram-v2
  state "Hiện ngay" as HienNgay
  state "Chờ gửi" as ChoGui
  state "Đang gửi" as DangGui
  state "Đã lưu" as DaLuu
  state "Từ chối" as TuChoi
  state "Chưa rõ" as ChuaRo
  [*] --> HienNgay: gõ xong một ô
  HienNgay --> ChoGui: vá bản sổ trên màn, vào hàng đợi
  ChoGui --> DangGui: tới lượt, mang phiên bản lệnh trước trả về
  DangGui --> DaLuu: máy chủ nhận
  DangGui --> TuChoi: máy chủ từ chối
  DangGui --> ChuaRo: mất mạng
  ChuaRo --> DangGui: bấm Thử lại, cùng mã lệnh
  DaLuu --> [*]: hết hàng thì đọc lại sổ một lần
  TuChoi --> [*]: bỏ các ô sau, về bản đã xác nhận, nêu tên từng ô chưa lưu
```

Trang giữ hai bản sổ. **Bản đã xác nhận** là những gì máy chủ gửi, cộng các ô nó đã nhận. **Bản đang hiện** là bản đó cộng các ô còn chờ. Khi có lệnh bị từ chối, màn quay về bản đã xác nhận, vì mọi ô chờ phía sau được gõ dựa trên một giả định vừa sai.

Bốn luật giữ cho hàng đợi không ghi nhầm:

1. **Một cửa.** Lệnh không phải ô đang gõ (phiếu thu, xóa, dán) chờ hàng đợi trống. Nếu trong lúc chờ sổ bị người khác đổi thì không gửi, để người dùng xem lại.
2. **Từ chối ô của dòng chưa vẽ lại.** Người khác vừa đổi đúng dòng đó mà màn chưa cập nhật thì ô bị trả lại, không ghi đè số chưa ai thấy.
3. **Số đi kèm lấy lúc gửi, không lấy lúc gõ.** Lệnh giá mang cả phụ phí. Lấy lúc gõ thì khoản phụ phí vừa thêm sẽ bị xóa.
4. **Lượt đọc cũ về muộn thì bỏ.** Bản đọc bắt đầu trước một bản đã cài, hoặc có phiên bản nhỏ hơn, không được cài.

Ô chưa lưu được giữ tên và số tiền trong câu báo tới khi chính ô đó lưu được hoặc người dùng đóng câu. Đó là chỗ duy nhất còn số vừa gõ.

### Bản mới trong lúc đang mở

Máy chủ gắn mã bản giao diện vào trang và vào mọi phản hồi. Trang thấy mã khác thì hiện nút "Tải lại trang", không tự tải lại, vì tự tải lại sẽ mất chữ đang gõ ([spec](../../specs/v7-ban-moi.md)). Lệnh từ trang cũ vẫn chạy nếu còn hợp lệ, nên đổi API phải giữ tương thích với bản trước.

### Lỗi ở phía người dùng

Lượt đọc đi qua `cong-no-net.js`, nơi mất mạng và thân hỏng thành câu tiếng Việt thống nhất. Lệnh ghi tiền **cố ý không dùng** file này: ở đó "mất mạng" phải thành "chưa rõ kết quả" kèm mã lệnh để gửi lại, không phải một câu lỗi. Câu báo chặn thao tác ở Sổ khách được gửi về nhật ký máy chủ, số dài đổi thành `#`, để tra khi người nhập báo "sửa không được" ([`GHI-CAU-BAO-01`](../decisions/ghi-cau-bao-01.md)).

## Luồng chạy nền trong API

| Luồng | Việc | Dừng thì |
| --- | --- | --- |
| Hộp việc và máy ghi sổ | [Nguồn vào](nguon-vao.md#máy-ghi-sổ) | Chuyến mới không tự vào; `/healthz` báo tuổi |
| Tính sẵn Tổng quan, sổ vừa mở | Chạy trước lượt đọc | Mở màn chậm hơn |
| Nhật ký, Theo dõi việc | Đọc GitHub, tóm tắt | Màn đó cũ đi |
| Báo Telegram | Tắt mặc định | |

## Xuất dữ liệu

Nút xuất tạo một file `.xlsx` có mọi sổ, bằng bộ ghi riêng ([`v7_xlsx_writer.py`](../../cong-no-web-handoff/web/v7_xlsx_writer.py)). Mỗi lúc chỉ một lượt. API đọc lại chính file vừa ghi rồi chạy sáu phép kiểm. Lệch thì vẫn trả file, nhưng tên file và tab KIỂM nói rõ ([`XUAT-SO-01`](../decisions/xuat-so-01.md)).

## Giới hạn

1. **Con trỏ và số đang gõ chưa có một chủ.** Đây là lỗi nặng nhất của lớp trình duyệt. Chi tiết và hướng sửa: [giới hạn 1 của trang sổ nợ](../architecture.md#giới-hạn-đang-có).
2. **Chữ đang chờ chỉ nằm trong RAM của tab.** Trình duyệt treo hoặc máy tắt thì mất. Trang chỉ kịp hỏi lại khi người dùng tự đóng.
3. **Phần giữ mã lệnh để gửi lại được cài riêng ở từng màn**: Sổ khách, Việc cần làm, Đội xe và vài hộp nhỏ. Cùng nguyên tắc nhưng mã khác nhau, nên sửa một chỗ không tự sửa chỗ kia.
4. **Bộ nhớ và hiện diện nằm trong một tiến trình.** Chạy hai tiến trình API song song thì hai bên không báo được cho nhau. Muốn mở rộng theo hướng đó phải đưa phần này ra ngoài trước.
5. **Không có chế độ mất mạng.** Dùng [sổ ghi tạm](../ghi-tam-khi-web-dung.md).
