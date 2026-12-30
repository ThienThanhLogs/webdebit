# Kiến trúc: toàn cảnh

[← Thiết kế kỹ thuật](../architecture.md)

Trang này cho thấy mọi phần của hệ thống và đường nối giữa chúng. Đối chiếu với mã ở commit `208bdcd9`, ngày 31/12/2026. Mã lệch trang này thì tin mã.

## Bộ tài liệu

| Trang | Trả lời câu hỏi |
| --- | --- |
| **Toàn cảnh** (trang này) | Có những phần nào, phần nào nói với phần nào, dữ liệu nằm đâu |
| [Sổ nợ](../architecture.md) | Lệnh ghi tiền, bất biến, đồng thời, phân bổ nợ |
| [Web và API](web-va-api.md) | Một yêu cầu HTTP đi qua đâu, ai xem được gì, trình duyệt giữ gì |
| [Nguồn vào](nguon-vao.md) | Booking, phụ phí, giấy bảo hiểm, tin Zalo vào sổ thế nào |
| [Bot và AI](bot-va-ai.md) | Bot trả lời số nợ mà không bịa số bằng cách nào |
| [Đội xe, Thu chi, báo cáo](doi-xe-thu-chi-bao-cao.md) | Các phần dùng chung nền nhưng không thuộc sổ nợ |
| [Kiểm thử và triển khai](kiem-thu-va-trien-khai.md) | Một thay đổi phải qua những cổng nào trước khi tới người dùng |
| [Sao lưu và canh máy](sao-luu-va-canh-may.md) | Hỏng thì ai biết, phục hồi từ đâu |

Trang này không chép lại [danh sách job](../van-hanh.md#máy-và-việc), [quy tắc bảo mật](../bao-mat.md) hay [luật nghiệp vụ](../business-rules.md).

## Hệ thống và bên ngoài

```mermaid
flowchart LR
  NV["Nhân viên<br/>nhập sổ, thu nợ"]
  QL["Quản lý<br/>mọi màn"]
  subgraph SYS["Hệ thống công nợ"]
    WEB["Web, sổ, bot, job"]
  end
  BK["Google Sheet<br/>booking của đối tác"]
  PS["Google Sheet<br/>bảng phí phát sinh"]
  CT["Google Sheet<br/>thông tin công ty"]
  ZL["Zalo<br/>nhóm nội bộ, nhóm khách"]
  WC["WeChat<br/>qua iLink"]
  AN["Anthropic<br/>trả lời câu hỏi, tóm tắt"]
  GG["Google Gemini<br/>lọc tin, đọc ảnh đã che"]
  GH["GitHub<br/>mã, CI, triển khai"]
  R2["Cloudflare R2<br/>bản sao mã hóa"]
  HC["healthchecks.io<br/>email cảnh báo"]
  NV --> WEB
  QL --> WEB
  BK -->|"chỉ đọc"| WEB
  PS -->|"chỉ đọc"| WEB
  CT -->|"chỉ đọc"| WEB
  ZL <--> WEB
  WC <--> WEB
  WEB --> AN
  WEB --> GG
  GH -->|"đẩy bản mới"| WEB
  WEB --> R2
  WEB -->|"nhịp sống"| HC
```

Không có bên ngoài nào ghi thẳng vào sổ. Sheet, giấy và tin nhắn chỉ trở thành file trên máy chủ; mã của hệ thống quyết định có ghi hay không.

| Bên ngoài ngừng | Phần dừng | Phần vẫn chạy |
| --- | --- | --- |
| Google Sheet | Chuyến mới không tự vào; web giữ bản chụp cuối và báo cũ | Nhập tay, xem, thu nợ |
| Zalo, WeChat | Bot kênh đó, giấy bảo hiểm mới, chat mới | Sổ, Hỏi đáp trên web |
| Anthropic | Hỏi đáp, tóm tắt | Sổ và mọi màn khác |
| Gemini | Lọc tin nhóm chuyển sang model dự phòng; ảnh tiền chưa đọc | Sổ, hỏi riêng bot |
| GitHub | Không triển khai được bản mới | Web đang chạy |
| Cloudflare R2 | WAL xếp hàng trên máy chủ, lên sau | Sổ; bản kéo về PC |
| Tailscale | Không ai vào được web | Job trên máy chủ |

## Các phần chạy trên máy chủ và PC

```mermaid
flowchart TB
  subgraph EXT["Nguồn ngoài"]
    SH["Google Sheet"]
    ZA["Zalo"]
    WE["WeChat"]
    AI["Anthropic"]
  end
  subgraph PC["PC anhhao"]
    LS["live-sync Zalo<br/>ngoài repo"]
    AG["zalo_agent<br/>gói tin, OCR, che chữ"]
    PULL["Kéo bản sao<br/>diễn tập phục hồi"]
  end
  subgraph HAO["hao"]
    subgraph READ["Bộ đọc, chỉ ghi file"]
      SS["sheet_sync_runner<br/>v7_ps_snapshot"]
      SW["v7_sheet_watch"]
      INS["insurance_import"]
    end
    F[("File JSON<br/>bản chụp")]
    API["v7_ledger_api<br/>HTTP và máy ghi sổ"]
    POST["insurance_post"]
    REC["So sổ với booking<br/>doanh thu"]
    DB[("PostgreSQL 18<br/>sokhach, doixe")]
    subgraph BOT["Bot"]
      KZ["Kênh Zalo<br/>Node"]
      KW["Kênh WeChat"]
      BZ["Bộ não Zalo và web"]
      BW["Bộ não WeChat"]
      HE["Hermes web<br/>container"]
    end
    WD["v7_watchdog"]
    BA["Sao lưu, pgBackRest"]
  end
  SH --> SS --> F
  SH -.->|"giờ sửa"| SW -.->|"gọi chạy ngay"| SS
  ZA --> LS --> AG -->|"SSH"| F
  ZA <--> KZ <--> BZ
  KZ -->|"PDF"| INS --> F
  WE <--> KW <--> BW
  F --> API --> DB
  F --> POST --> DB
  F --> REC --> F
  REC -->|"đọc"| DB
  BZ -->|"chỉ GET"| API
  BW -->|"chỉ GET"| API
  API <-->|"socket Unix"| BZ
  BZ --> HE --> AI
  BZ --> AI
  BW --> AI
  WD -->|"chỉ đọc"| API
  WD -->|"chỉ đọc"| DB
  DB --> BA --> PULL
```

[`web/v7_jobs.json`](../../cong-no-web-handoff/web/v7_jobs.json) khai 56 job: 42 đang bật, 3 tắt có chủ ý, 11 đã nghỉ. Phần còn ghi sổ: API (người bấm), máy ghi sổ trong API, `insurance_post.py`, và hai job tạm đã hết lịch dùng để giữ mở rồi khóa lại tháng 11/2026.

### Bốn mẫu lặp lại

Hiểu bốn mẫu này thì đọc được phần lớn mã.

**1. Bộ đọc ghi file, không ghi sổ.** Mỗi nguồn ngoài có một chương trình riêng đọc rồi thay file JSON bằng đổi tên nguyên tử ([`v7_json_file.py`](../../cong-no-web-handoff/tools/v7_json_file.py)). Phần ghi sổ đọc file đó. Nguồn hỏng thì file cũ còn nguyên, không có trạng thái nửa vời; máy canh nhìn tuổi file là biết nguồn đứng.

**2. Mọi đường ghi tiền gọi hàm trong DB.** Người, máy và job bảo hiểm gọi cùng tập hàm `sokhach.*` với `expected_version` và `idempotency_key`. Máy không có đường tắt.

**3. Khi không chắc thì để người quyết.** Mỗi luật ghép có một đường ra "cần xem". Ví dụ: hai chuyến cùng nhận một giấy bảo hiểm thì không ghi vào chuyến nào.

**4. Tách phần tin được khỏi phần không tin được bằng tiến trình.** Kênh Zalo chạy thư viện của bên thứ ba thì không có khóa Anthropic và bị chặn mạng nội bộ. Bộ não có khóa thì không chạy thư viện đó. Hai bên chỉ trao đổi từng dòng JSON có hạn cỡ.

## Từ booking tới tiền về

Luồng chính của nghiệp vụ, đi qua hầu hết các phần.

```mermaid
sequenceDiagram
  autonumber
  participant S as Sheet booking
  participant R as Bộ đọc
  participant M as Máy ghi sổ
  participant D as PostgreSQL
  participant U as Người nhập
  participant K as Khách
  S->>R: sửa một dòng
  R->>R: hai lượt đọc giống nhau thì thay bản chụp
  M->>M: chờ bản chụp yên, ghép dòng với sổ
  alt chắc là chuyến mới của đúng một sổ
    M->>D: paste_trips, người làm "may-theo-sheet"
  else trùng, nhiều sổ, thiếu ngày
    M-->>U: hiện ở Việc cần làm
  end
  U->>D: gõ đơn giá, phụ phí
  D->>D: phân bổ lại, ghi Lịch sử
  U->>K: gửi debit note
  K-->>U: báo đã chuyển, trong Zalo
  U->>D: record_receipt
  D->>D: trả nợ cũ nhất trước
```

Chuyến chưa có giá thì chưa vào số nợ. Giá do người gõ hoặc lấy từ [bảng giá của sổ](nguon-vao.md#điền-giá-theo-bảng), không lấy từ booking.

## Dữ liệu nằm ở đâu

| Dữ liệu | Chỗ chứa | Ai ghi | Mất thì sao |
| --- | --- | --- | --- |
| Sổ nợ, giá, phiếu thu, Lịch sử, ảnh chứng từ | PostgreSQL, schema `sokhach`, 42 bảng | Hàm DB | Phục hồi từ [bản sao](sao-luu-va-canh-may.md) |
| Đội xe | PostgreSQL, schema `doixe`, 23 bảng | Hàm DB | Như trên |
| Sổ tiền | Schema `tien`, đóng băng | Không ai ([`SO-TIEN-01`](../decisions/so-tien-01.md)) | Như trên |
| Bản chụp Sheet, booking, PS, công ty | File JSON | Bộ đọc | Tự có lại ở lượt đọc sau |
| Kết quả so booking, doanh thu | File JSON | Job mỗi giờ | Tự tính lại |
| Danh sách người được vào, vai | File trên máy chủ | Trang Người dùng | Chỉ còn danh sách cố định trong cấu hình |
| Thẻ Theo dõi việc | File JSON ngoài DB | API, `the_viec.py` | Lấy từ bản sao cấu hình |
| Giấy bảo hiểm đã nhập | SQLite và PDF | Job nhập | Tải và đọc lại từ nhóm Zalo |
| Tin Zalo cho màn Chat | Gói file do PC đẩy lên | `zalo_agent` | Dựng lại từ kho trên PC |
| Nhật ký câu hỏi bot | File theo tháng, giữ 90 ngày | Bộ não bot | Mất lịch sử hỏi, không mất số |
| Ai đang xem, bộ nhớ đọc, câu đang hỏi | RAM của API | API | Khởi động lại là hết, không cần phục hồi |
| Chữ đang gõ, lệnh chờ gửi | RAM của tab | Trình duyệt | Đóng tab là mất; trang hỏi lại trước khi đóng |

Quy tắc chung: chỉ PostgreSQL là nơi tiền tồn tại. Mọi file JSON đều dựng lại được từ nguồn, trừ danh sách người dùng và thẻ việc, nên hai thứ này nằm trong bản sao cấu hình.

## Ai được làm gì

Mỗi tiến trình có user hệ điều hành và quyền riêng. Bảng này là lý do chia tiến trình như trên.

| Tiến trình | Đọc sổ | Ghi sổ | Ra Internet | Khóa đang giữ |
| --- | --- | --- | --- | --- |
| API | Qua role chỉ được gọi hàm | Có | Anthropic, GitHub cho Theo dõi việc | Khóa Anthropic, token GitHub |
| Bộ đọc Sheet | Không | Không | Google | Tài khoản dịch vụ chỉ đọc |
| `insurance_post` | Có | Chỉ dùng để thêm phí Bảo hiểm | Không | Không |
| Bộ não bot | Chỉ `GET` qua API, theo quyền người hỏi | Không | Anthropic, Gemini | Khóa model |
| Kênh Zalo | Không | Không | Zalo | Phiên đăng nhập Zalo |
| Hermes web | Chỉ qua công cụ của bộ não | Không | Chỉ `api.anthropic.com` | Khóa Anthropic |
| Máy canh | Hàm kiểm chỉ đọc | Không | healthchecks.io | Link báo |
| Sao lưu | Cả cụm DB | Không | R2 | Khóa kho, mật khẩu mã hóa |

## Độ lớn của mã

Đếm bằng `wc -l` ở commit trên, gồm dòng trống và chú thích.

| Phần | File | Dòng |
| --- | ---: | ---: |
| API và máy ghi sổ, `web/*.py` | 85 | 19.900 |
| Màn hình, `preview/*.js`, không tính test và gói gộp | 153 | 36.900 |
| Hàm tiền, `v7_backend_functions.sql` | 1 | 5.800 |
| Bot, `tools/zalo_bot` | | 19.200 |
| Xử lý tin Zalo ở PC, `tools/zalo_agent` | | 5.000 |
| Công cụ và job khác, `tools/*.py`, không tính test | 61 | 15.400 |
| Test Python, `tests/` | 196 | 56.800 |
| Test JavaScript, `preview/test-*` | 143 | 48.200 |
| Test trên PostgreSQL thật, `tools/test_pg_*.py` | 63 | 16.600 |

Test nhiều dòng hơn mã chạy, khoảng 122.000 so với 102.000. Số dòng không đo độ khó; nó cho biết phần nào tốn công giữ nhất khi sửa.

## Vì sao phần này khó hơn vẻ ngoài

Nhìn từ màn hình, đây là một bảng có ô gõ số. Phần khó nằm ở các chỗ sau, và mỗi chỗ có mã, test riêng.

| Vẻ ngoài | Điều phải đúng | Ở đâu |
| --- | --- | --- |
| Gõ một phiếu thu | Tiền chia vào nhiều tháng, hủy phiếu không kéo phiếu khác | [Phân bổ nợ](../architecture.md#6-phân-bổ-nợ) |
| Bấm Lưu | Mạng đứt sau khi lưu thì bấm lại không ghi hai lần | [Đồng thời](../architecture.md#5-đồng-thời-và-gửi-lại) |
| Chuyến tự hiện | Một container chạy nhiều lần, một khách có nhiều sổ, booking bị sửa và xóa | [Nguồn vào](nguon-vao.md) |
| Hỏi bot "khách này nợ bao nhiêu" | Model ngôn ngữ không được tự viết ra con số | [Bot và AI](bot-va-ai.md) |
| Bấm merge | Bản lỗi không được tới người dùng, và phải lùi được | [Triển khai](kiem-thu-va-trien-khai.md) |
| Web đang chạy | Máy hỏng lúc nào cũng phải dựng lại được số của hôm nay | [Sao lưu](sao-luu-va-canh-may.md) |

## Giới hạn chung

1. **Một máy chủ.** Mọi phần ở khung `hao` dừng cùng lúc khi máy hỏng. Đây là hiện trạng đã biết, chưa có quyết định đổi.
2. **Một tiến trình API gánh cả HTTP lẫn máy ghi sổ.** Đơn giản để vận hành, nhưng khởi động lại API là dừng cả hai, và lượt nền dùng chung kết nối DB với người dùng.
3. **Một phần chuỗi Zalo nằm trên PC văn phòng.** PC tắt thì màn Chat và Thu chi đứng ở tin cuối. Sổ và giấy bảo hiểm không phụ thuộc PC này.
4. **Vài phần nằm ngoài repo:** live-sync Zalo, cấu hình trên máy chủ. Bản sao cấu hình có lưu phần sau; phần đầu thì không được test ở đây.
