# Thiết kế kỹ thuật web công nợ

Mô tả hệ thống đang chạy, đối chiếu với mã ở commit `208bdcd9` ngày 31/12/2026. Phần chưa làm ghi rõ **ĐỀ XUẤT**. Mã và [sổ quyết định](decisions.md) lệch trang này thì tin mã và quyết định.

Trang này là phần **sổ nợ**, lõi của hệ thống. Các phần khác có trang riêng, bắt đầu từ [toàn cảnh](kien-truc/toan-canh.md): [web và API](kien-truc/web-va-api.md), [nguồn vào](kien-truc/nguon-vao.md), [bot và AI](kien-truc/bot-va-ai.md), [Đội xe, Thu chi, báo cáo](kien-truc/doi-xe-thu-chi-bao-cao.md), [kiểm thử và triển khai](kien-truc/kiem-thu-va-trien-khai.md), [sao lưu và canh máy](kien-truc/sao-luu-va-canh-may.md).

Người đọc: kỹ sư mới vào dự án, người review. Luật nghiệp vụ ở [business-rules.md](business-rules.md), vận hành ở [van-hanh.md](van-hanh.md), chỗ sửa theo loại việc ở [sổ tay bảo trì](so-tay-bao-tri.md).

| Mục | Trả lời câu hỏi |
| --- | --- |
| [1. Bối cảnh](#1-bối-cảnh-và-ràng-buộc) | Hệ thống phục vụ ai, lớn cỡ nào, không làm gì |
| [2. Kiến trúc](#2-kiến-trúc) | Có những phần nào, một lệnh đi qua đâu |
| [3. Dữ liệu](#3-mô-hình-dữ-liệu) | Cái gì được lưu, cái gì được tính ra |
| [4. Bất biến](#4-bất-biến) | Điều gì phải luôn đúng, chặn và kiểm ở đâu |
| [5. Đồng thời](#5-đồng-thời-và-gửi-lại) | Hai người cùng ghi, mất mạng giữa chừng |
| [6. Phân bổ nợ](#6-phân-bổ-nợ) | Tiền thu trả vào tháng nào, vì sao |
| [7. Lỗi và phục hồi](#7-lỗi-và-phục-hồi) | Hỏng gì, ai biết, mất bao nhiêu |
| [8. Trade-off](#8-trade-off-và-nợ-kỹ-thuật) | Đã đánh đổi gì, còn yếu ở đâu |

## 1. Bối cảnh và ràng buộc

Web nội bộ của một công ty vận tải, thay Google Sheet làm sổ công nợ. Theo [`WEB-CHINH-01`](decisions/web-chinh-01.md), từ 1/12/2026 web là nơi nhập duy nhất, nên không thể dựa vào Sheet cũ để phát hiện số sai.

**Quy mô**, đo trên máy thật ngày 18/11/2026 ([lưới an toàn](../specs/v7-luoi-an-toan.md), [đo mở sổ](../specs/v7-bat-bien-tien.md)): 242 sổ khách, 913 tháng nợ, 10.486 dòng Lịch sử. Mở một sổ mất trung vị 66 ms, p95 217 ms, lớn nhất 663 ms. Dữ liệu nhỏ; phần khó là tính đúng, không phải tải.

**Thứ tự ưu tiên** ([bảo mật](bao-mat.md)): số tiền đúng và có dấu vết, rồi dữ liệu khách, khóa, cuối cùng mới là sổ luôn mở được. Vì vậy khi không chắc, hệ thống từ chối ghi thay vì đoán.

**Ràng buộc**

- Một máy chủ (`hao`) trong mạng riêng Tailscale, không có trang công khai.
- Tiền là VND nguyên. Trống khác 0: chuyến chưa có giá thì chưa vào số nợ.
- Người sửa được mọi tháng, không có bước duyệt thứ hai ([`V6`](decisions/v6.md), [`BO-KHOA-THANG-01`](decisions/bo-khoa-thang-01.md)). Bù lại, mọi thay đổi tiền phải có Lịch sử.
- Máy cũng ghi tiền, theo booking, phụ phí và giấy bảo hiểm. Nó dùng chung đường ghi với người, nhưng bị giới hạn chặt hơn.

**Không nhắm tới:** tự chuyển sang máy dự phòng, nhập khi mất mạng (dùng [sổ ghi tạm](ghi-tam-khi-web-dung.md)), nhiều công ty trên một hệ thống.

## 2. Kiến trúc

```mermaid
flowchart LR
  subgraph PC["Máy người dùng"]
    B["Trình duyệt<br/>HTML và JS thuần"]
  end
  subgraph H["hao, trong mạng Tailscale"]
    T["Tailscale Serve<br/>HTTPS"]
    A["API<br/>v7_ledger_api.py"]
    I["Nhịp nền trong API<br/>v7_inbox.py"]
    P["Tầng DB<br/>v7_psql.py"]
    D[("PostgreSQL 18<br/>hàm và bảng sokhach")]
    J["insurance_post.py"]
    W["Máy canh<br/>v7_watchdog.py"]
    S["Đọc Google Sheet<br/>sheet_sync_runner.py"]
  end
  G["Google Sheet booking"]
  K[("Bản sao ngoài máy")]
  B -->|"lệnh, đọc"| T --> A --> P --> D
  G --> S -->|"file JSON"| I --> P
  J -->|"phiên psql riêng"| D
  W -->|"chỉ đọc"| P
  D -->|"WAL, pg_dump mã hóa"| K
```

Sơ đồ chỉ vẽ đường của sổ nợ và một cổng vào. API có thêm cổng nghe thứ hai cho tên miền riêng ([web và API](kien-truc/web-va-api.md)); mọi tiến trình khác ở [toàn cảnh](kien-truc/toan-canh.md#các-phần-chạy-trên-máy-chủ-và-pc).

### Các lớp

| Lớp | Mã | Trách nhiệm | Không được làm |
| --- | --- | --- | --- |
| Màn hình | `preview/*-ui.js` | Vẽ, nhận phím | Tính tiền |
| Phép tính ở trình duyệt | `preview/*-model.js` | Số tạm tính để xem trước | Là số cuối cùng: server tính lại |
| API | [`web/v7_ledger_api.py`](../cong-no-web-handoff/web/v7_ledger_api.py) và các module `web/v7_*.py` | Danh tính, vai, kiểm dữ liệu gửi lên | Tự viết câu ghi vào bảng tiền |
| Tầng DB | [`web/v7_psql.py`](../cong-no-web-handoff/web/v7_psql.py) | Mở giao dịch, đặt người làm, đổi lỗi DB thành lỗi API | Chứa luật tiền |
| Luật tiền | [`tools/v7_backend_functions.sql`](../cong-no-web-handoff/tools/v7_backend_functions.sql) | Khóa, kiểm, ghi, phân bổ, Lịch sử | |

Ranh giới lớp được lint giữ: `ARCH-01` chỉ cho tầng DB gọi PostgreSQL (công cụ ngoại lệ phải khai kèm lý do), `ARCH-02` cấm web import ngược `tools/`, `ARCH-03` giữ phép tính tiền trong model ([bảng luật](development.md#lint-và-lệnh-check)). Bố cục từng module: [API](development.md#bố-cục-api-v7-web-từ-31102026), [Sổ khách](development.md#bố-cục-mã-sổ-khách-v7-từ-29102026).

`so-khach-v7.html` là bản fixture của Sổ khách cho test trình duyệt, không có API ghi. `tools/pg_ledger_schema.sql` là sổ cũ trước V7, chỉ còn làm DB cũ giả cho diễn tập triển khai.

### Ranh giới tin cậy

Mỗi ranh giới không tin phía trước nó đã kiểm.

1. **Mạng tới API.** Danh tính lấy từ Tailscale, không lấy từ nội dung gửi lên ([`v7_identity.py`](../cong-no-web-handoff/web/v7_identity.py)). Login phải có trong danh sách; thiếu danh sách thì API không khởi động ([`ACCESS-01`](decisions/access-01.md)). Lệnh ghi phải có `Origin` của chính web, chặn trang khác gửi lệnh thay người dùng.
2. **API tới DB.** Role `v7_app` chỉ có quyền chạy từng hàm được cấp, không đọc hay ghi bảng trực tiếp. Lỗi ở API vì vậy không ghi thẳng được vào bảng; nó vẫn gọi được những hàm đã cấp. [`test_pg_v7_grants.py`](../cong-no-web-handoff/tools/test_pg_v7_grants.py) so đúng tập quyền, thừa hay thiếu đều đỏ.
3. **Hàm tới bảng.** Hàm chạy với quyền chủ sở hữu (`SECURITY DEFINER`) và khóa `search_path`. Ràng buộc và trigger ở bảng vẫn chặn khi chính hàm sai.
4. **Chữ từ ngoài.** Tin nhắn, tên khách, ô Sheet là dữ liệu. Payload vào SQL bằng chuỗi dollar-quote có thẻ ngẫu nhiên (`sql_literal`), không ghép chữ vào câu lệnh. Bot hỏi đáp chỉ có công cụ đọc.

Vai quản lý và nhân viên chỉ chia màn hình; cả hai đều ghi được sổ ([`QUYEN-01`](decisions/quyen-01.md)).

### Đường đi của một lệnh ghi

1. Trình duyệt tạo mã lệnh (`idempotency_key`), gửi kèm mã sổ và phiên bản sổ đang thấy.
2. API kiểm Host, Origin, danh tính, vai, cỡ và kiểu dữ liệu. Số tiền quá 1.000 tỷ bị từ chối (`VND_TOO_LARGE`).
3. Tầng DB lấy một chỗ kết nối, chạy `BEGIN`, đặt `sokhach.actor`, gọi đúng một hàm, `COMMIT`.
4. Hàm khóa sổ, kiểm gửi lặp, kiểm phiên bản, ghi dữ liệu và Lịch sử, phân bổ lại, kiểm bất biến, tăng phiên bản.
5. API bỏ dấu của bộ nhớ đọc và báo các trình duyệt đang mở sổ đó đọc lại.

Mỗi lệnh ghi của API là một tiến trình `psql` riêng. Lượt đọc nhẹ đi qua pool chỉ đọc ([`DOC-POOL-01`](decisions/doc-pool-01.md)). Lượt đọc của người dùng chạy `REPEATABLE READ, READ ONLY`, nên tổng nợ và danh sách phiếu luôn thuộc cùng một thời điểm.

### Các đường ghi tiền

| Đường | Ai | Giới hạn thêm |
| --- | --- | --- |
| API | Người dùng | Không |
| Nhịp nền trong API, bật bằng cờ `WEBDEBIT_AUTO_SHEET` | Máy, theo booking và phụ phí | Khóa tháng; luật khớp chuyến. Ghi chuyến, ngày, ô chữ và phụ phí, xóa chuyến chưa có tiền mà booking đã bỏ, điền giá theo bảng giá của sổ; không chép giá hay phiếu thu từ Sheet ([nguồn vào](kien-truc/nguon-vao.md#máy-ghi-sổ)) |
| [`insurance_post.py`](../cong-no-web-handoff/tools/insurance_post.py) | Máy, theo giấy bảo hiểm | Khóa tháng; luật khớp riêng. Gọi cùng hàm DB, nhưng qua phiên `psql` của nó: một giao dịch `SERIALIZABLE` cho cả lượt, mỗi giấy một savepoint |
| Hai job giữ mở rồi khóa lại tháng 11/2026 | Máy, theo lịch một lần | Chỉ mở, khóa tháng; không đổi số tiền. Đã hết lịch từ 18/12/2026 |

Danh sách đầy đủ, nhịp chạy và cách dừng: [van-hanh.md](van-hanh.md), sinh từ [`web/v7_jobs.json`](../cong-no-web-handoff/web/v7_jobs.json). Thêm một đường máy ghi tiền thì cần quyết định riêng.

### Triển khai

Merge vào `main` → `Tests` xanh → `Deploy hao` đưa lên bản thử → kiểm đạt → máy thật → kiểm lại, hỏng thì tự quay về bản trước. Gói chỉ gồm file trong [`release-paths.txt`](../scripts/deploy/release-paths.txt). Diff có SQL hay migration thì job dừng, áp tay theo [runbook](v7-deploy-runbook.md). Chi tiết: [hao-auto-deploy.md](hao-auto-deploy.md).

## 3. Mô hình dữ liệu

Phần lõi, lược bớt cột. Schema đầy đủ: [`v7_schema_current.pgsql`](../cong-no-web-handoff/schema/v7_schema_current.pgsql) (file sinh, 42 bảng). Module Đội xe nằm ở schema `doixe` riêng ([trang Đội xe](kien-truc/doi-xe-thu-chi-bao-cao.md#đội-xe)).

```mermaid
erDiagram
  customer ||--o{ trip : "có"
  customer ||--o{ receipt : "có"
  customer ||--o{ opening_balance : "nợ đầu kỳ"
  customer ||--o{ adjustment : "điều chỉnh"
  customer ||--o{ event : "Lịch sử"
  customer ||--o{ idempotency : "lệnh đã nhận"
  customer ||--o{ customer_vat : "VAT theo tháng"
  trip ||--o{ trip_price_rev : "bản giá"
  trip ||--o{ trip_fee_line : "phụ phí"
  receipt ||--|{ receipt_line : "chia vào tháng"
  event ||--o{ receipt_line : "tạo, đóng"
  receipt ||--o| offset_pair : "phiếu đích cấn trừ"
  customer {
    bigint id PK
    bigint version "tăng 1 mỗi lệnh"
  }
  trip {
    date debt_month "kỳ nợ"
    date event_date "ngày chạy, trống được"
    text container "không phải khóa"
    text status "confirmed, pending_review, rejected"
  }
  trip_price_rev {
    bigint unit_price_vnd "trống được"
  }
  receipt {
    text pid UK "duy nhất trong sổ"
    date date "ngày thu"
    bigint amount_vnd "lớn hơn 0"
    date voided_on "trống là còn hiệu lực"
  }
  receipt_line {
    date debt_month
    text kind "debt, advance"
    bigint amount_vnd
    bigint superseded_by_event "trống là hiện hành"
  }
  event {
    text kind
    text actor
    timestamptz at
    jsonb before
    jsonb after
  }
  idempotency {
    text key PK
    text request_hash
    jsonb result
  }
```

### Dữ liệu gốc và dữ liệu suy ra

| Loại | Ở đâu | Quy tắc |
| --- | --- | --- |
| Gốc | `trip`, `trip_price_rev`, `adjustment`, `opening_balance`, `event`… | Chỉ thêm. 17 bảng có trigger `reject_immutable_change` chặn sửa và xóa |
| Gốc, đổi có kiểm soát | `receipt`, `offset_pair` | Trigger chỉ cho đổi đúng cột, kèm sự kiện tương ứng; không xóa được |
| Suy ra nhưng phải lưu | `receipt_line` | Có phiên bản: đóng dòng cũ, thêm dòng mới. [Vì sao phải lưu](#vì-sao-phải-lưu-kết-quả-phân-bổ) |
| Suy ra, không lưu | Số nợ từng tháng, tổng nợ, thành tiền, VAT | View tính lúc đọc |

Tổng nợ không có cột nào để lưu. Vì vậy không có hai nơi giữ cùng một tổng rồi lệch nhau. Đổi lại, mỗi lượt mở sổ phải tính lại; [bộ nhớ đọc](../specs/hieu-nang-01.md) chỉ giữ kết quả khi dấu của dữ liệu chưa đổi.

Hai view số nợ theo tháng, dễ nhầm:

- `v_outstanding_month_raw`: số thô, tháng âm giữ nguyên. Phân bổ theo số này.
- `v_outstanding_month`: đã lấy tháng âm cấn vào tháng nợ cũ nhất, để hiển thị ([`CAN-DU-01`](decisions/can-du-01.md)). Tổng của hai view bằng nhau.

### Bốn ngày khác nhau

| Ngày | Cột | Dùng để |
| --- | --- | --- |
| Ngày chạy | `trip.event_date` | Khớp booking; có thể trống với dòng chỉ có phụ phí |
| Kỳ nợ | `trip.debt_month` | Cộng nợ. Là cột riêng, không suy từ ngày chạy |
| Ngày thu | `receipt.date` | Thứ tự phân bổ |
| Lúc ghi | `event.at` | Dấu vết. Không tham gia phép tính nào |

Một chuyến chạy tháng 11, ghi tháng 12, tính vào nợ tháng 11 là bình thường. Gộp hai trong bốn ngày này là làm sai số nợ.

### Khóa ngoại theo cặp

Bảng con trỏ tới `event` bằng cặp `(event_id, customer_id)`, không chỉ `event_id`. DB vì vậy tự chặn việc gắn dòng của sổ này vào Lịch sử của sổ khác. Số container không làm khóa, vì một container chạy nhiều chuyến.

## 4. Bất biến

Mỗi điều được bảo vệ ở nhiều lớp. "Soi sổ thật" là [lưới an toàn](../specs/v7-luoi-an-toan.md) chạy 15 phút một lượt trên dữ liệu thật, chỉ đọc.

Tên test viết tắt: **BB** là [`test_pg_v7_bat_bien.py`](../cong-no-web-handoff/tools/test_pg_v7_bat_bien.py), **FIFO** là [`test_pg_v7_fifo_ngau_nhien.py`](../cong-no-web-handoff/tools/test_pg_v7_fifo_ngau_nhien.py), **RC** là [`test_pg_v7_backend_receipts.py`](../cong-no-web-handoff/tools/test_pg_v7_backend_receipts.py), **CT** là [`test_pg_v7_backend_offset.py`](../cong-no-web-handoff/tools/test_pg_v7_backend_offset.py).

| Mã | Phải luôn đúng | Chặn ở đâu | Test | Soi sổ thật |
| --- | --- | --- | --- | --- |
| INV-1 | Nợ = số dư đầu + phát sinh có giá + điều chỉnh + cấn trừ − thu | Không lưu tổng; `v_outstanding_month_raw` cộng từ dữ liệu gốc | BB `so-du` | Có: Tổng quan và từng sổ phải ra cùng tổng |
| INV-2 | Phiếu còn hiệu lực được chia hết, đúng bằng tiền phiếu; phiếu hủy không còn dòng nào | `_check_allocations` → `ALLOCATION_INVARIANT` | BB `fifo`, RC `check_invariant_rejections` | Có |
| INV-3 | Tiền trả dư chỉ nằm ở tháng phát sinh cuối | `_check_allocations` → `ADVANCE_MONTH_INVARIANT` | BB `fifo` | Có |
| INV-4 | Mỗi dòng phân bổ khớp sự kiện đã tạo và sự kiện đã đóng nó | `_check_allocations` → `ALLOCATION_EVENT_INVARIANT` | BB `lich-su` | Có |
| INV-5 | Sau mỗi lần phân bổ lại, tiền trả tháng cũ trước | `reallocate` | FIFO, BB `fifo` | **Không** |
| INV-6 | Hủy phiếu không đổi phần chia của phiếu khác | `void_receipt`, `_void_receipt` không gọi `reallocate` | BB `huy-phieu` | **Không** |
| INV-7 | Lịch sử chỉ thêm | Trigger `event_immutable`; role app không có quyền bảng | [`test_pg_v7_grants.py`](../cong-no-web-handoff/tools/test_pg_v7_grants.py) | Có: so với lượt trước |
| INV-8 | Lệnh bị từ chối không để lại gì; gửi lặp không ghi thêm | Một lệnh một giao dịch; bảng `idempotency` | BB `nguyen-tu`, RC `check_idempotency`, `check_atomic` | Không áp dụng |
| INV-9 | Cấn trừ không đổi tổng của hai sổ | Hai vế trong một giao dịch; trigger `check_offset_pair` kiểm lúc `COMMIT` | BB `can-tru`, CT | Gián tiếp, qua INV-1 |
| INV-10 | Trống không thành 0; chuyến chờ kiểm ở ngoài số nợ | View bỏ dòng `NULL` và chuyến chưa `confirmed` | BB `null`, `pending` | Không |
| INV-11 | Dữ liệu tiền đổi thì `customer.version` tăng | `_finish_command`, `_finish_offset` | BB `lich-su` | Có: bắt được cả sửa tay vào DB |
| INV-12 | Máy không sửa tháng đã khóa | `_month_open` → `MONTH_LOCKED` khi người làm không có `@` | BB `thang-khoa` | Không |

**INV-1 có hai nơi cộng.** `reallocate` không đọc view trên mà tự cộng phát sinh từ cùng các view nguồn, vì nó cần số trước khi trừ phiếu. Thêm một loại phát sinh mới thì phải sửa cả hai.

**INV-10 có một ngoại lệ đã chốt:** chuyến có đơn giá mà trống phụ phí thì phụ phí tính là 0, nhưng giá trị lưu vẫn trống ([`V7-BE`](decisions/v7-be.md)).

**INV-6 khi hủy cấn trừ:** luật áp cho sổ đích, nơi có phiếu bị hủy. Sổ nguồn mất một khoản cấn trừ nên tiền tháng đổi, và được phân bổ lại (`_change_offset`).

**INV-12 không chặn** phiếu thu và chuyến mới có ngày. Sửa chuyến có sẵn thì chặn, trừ bốn ô chữ của [`KHOA-CHU-01`](decisions/khoa-chu-01.md). Riêng máy theo booking được phép tự mở tháng, ghi rồi khóa lại, từ tháng 10/2026 trở đi; điền ngày còn trống thì ở mọi tháng ([`MAY-KHOA-01`](decisions/may-khoa-01.md)); mỗi lần đều có Lịch sử. Khóa tháng vì vậy chặn ghi nhầm, không phải lớp phân quyền.

### Vì sao tin được các test này

- **BB** sinh chuỗi 25 lệnh trên ba sổ giả, chạy trên PostgreSQL thật, kiểm sau từng lệnh. CI chạy 200 chuỗi mỗi lượt; lượt nghiệm thu ngày 18/11/2026 chạy 1.000 chuỗi. Gặp lỗi thì tự rút về chuỗi ngắn nhất.
- **FIFO** so kết quả với một [mô hình phân bổ viết lại độc lập](../cong-no-web-handoff/tools/v7_fifo_model.py), nên lỗi trong SQL không tự xác nhận chính nó.
- **Lỗi cài ngược:** cả hai có chế độ cố ý làm hỏng hàm SQL rồi đòi test phải đỏ. Test không bao giờ đỏ thì không chứng minh được gì.

Các test này không phủ: nhiều người ghi cùng lúc trong chuỗi ngẫu nhiên, và số tiền gần trần `bigint`. Ghi đồng thời có bài viết tay riêng ở [mục 5](#bằng-chứng).

## 5. Đồng thời và gửi lại

**Mô hình:** một sổ là một đơn vị xếp hàng. Hai lệnh cùng sổ chạy lần lượt, khác sổ chạy song song. Mọi lệnh tiền trên sổ đi qua `_begin_command` và `_finish_command`; cấn trừ hai sổ dùng cặp `_begin_offset`, `_finish_offset`. Lệnh danh mục (loại phí, tạo sổ, ghi chú liên hệ) không đi qua cặp này.

Ba cơ chế, mỗi cái chặn một lỗi khác nhau:

| Cơ chế | Chặn |
| --- | --- |
| Khóa dòng `customer` (`FOR NO KEY UPDATE`) | Hai lệnh chạy xen nhau, cùng tính trên số cũ |
| `expected_version` | Người dùng quyết định trên màn hình đã cũ |
| Mã lệnh (`idempotency_key`) và băm nội dung | Gửi lại một lệnh đã lưu thành hai lần ghi |

### Ghi thường

```mermaid
sequenceDiagram
  participant B as Trình duyệt
  participant A as API
  participant D as PostgreSQL
  B->>A: ghi phiếu, mã K, version 7
  A->>D: BEGIN, đặt người làm, gọi record_receipt
  D->>D: khóa sổ, K chưa có, version đúng 7
  D->>D: ghi phiếu và Lịch sử, phân bổ lại, kiểm bất biến
  D->>D: version = 8, lưu kết quả theo K
  D-->>A: COMMIT, kết quả
  A-->>B: đã lưu, version 8
```

### Sổ đã đổi từ lúc người dùng mở

```mermaid
sequenceDiagram
  participant A as Người A
  participant D as Sổ ở PostgreSQL
  participant B as Người B
  Note over A,B: Cả hai đang thấy version 7
  A->>D: sửa giá, version 7
  B->>D: ghi phiếu, version 7
  Note over D: Lệnh của B chờ khóa sổ
  D-->>A: đã lưu, version 8
  D-->>B: STALE_LEDGER, không ghi gì
  B->>D: đọc lại sổ
  D-->>B: số mới, version 8
```

Khóa chỉ giữ trong một giao dịch, không giữ trong lúc người dùng nhìn màn hình. Không ai khóa sổ của người khác bằng cách mở nó.

### Đã lưu nhưng mất câu trả lời

```mermaid
sequenceDiagram
  participant B as Trình duyệt
  participant A as API
  participant D as PostgreSQL
  B->>A: ghi phiếu, mã K, version 7
  A->>D: gọi record_receipt
  D-->>A: COMMIT, version 8
  A--xB: mất mạng
  Note over B: Chưa rõ kết quả.<br/>Giữ nguyên lệnh và mã K, hiện Thử lại
  B->>A: gửi lại y nguyên, mã K, version 7
  A->>D: gọi record_receipt
  D->>D: K đã có, băm nội dung khớp
  D-->>A: trả kết quả cũ, không ghi
  A-->>B: đã lưu, version 8
```

**Thứ tự kiểm là phần quyết định:** `_begin_command` tra mã lệnh trước khi so phiên bản. Nếu làm ngược lại, lần gửi lại sẽ gặp `STALE_LEDGER`, vì chính lần đầu đã tăng phiên bản. Người dùng tưởng chưa lưu, gõ lại, và phiếu vào sổ hai lần.

Cùng mã mà khác nội dung thì bị từ chối bằng `IDEMPOTENCY_CONFLICT`, không trả nhầm kết quả của lệnh khác.

### Trình duyệt được tự gửi lại khi nào

| Trả lời | Đã chạm DB chưa | Trình duyệt làm gì |
| --- | --- | --- |
| `DB_BUSY` | Chắc chắn chưa: API trả trước khi mở kết nối | Tự gửi lại cùng mã, tối đa hai lần, sau 1 giây rồi 3 giây |
| `RESULT_UNKNOWN`, mất mạng | Không biết | Giữ mã, hiện Thử lại |
| 409, 422 | Đã có câu trả lời của sổ | Báo từ chối, kết thúc lệnh |
| `DB_UNAVAILABLE` ngay lần đầu | Thường là chưa, nhưng không chắc | Báo chưa lưu, bỏ mã. **Còn mở**, xem [mục 8](#giới-hạn-đang-có) |

Luật đầy đủ của hàng đợi: [`HANG-DOI-GIU-SO-01`](decisions/hang-doi-giu-so-01.md). Mã: `post`, `sendOnce` trong [`so-khach-v7-api.js`](../cong-no-web-handoff/preview/so-khach-v7-api.js).

### Cấn trừ giữa hai sổ

`_begin_offset` khóa cả hai sổ theo mã tăng dần. Hai người cấn trừ ngược chiều nhau cùng lúc vẫn khóa theo cùng thứ tự, nên không chờ vòng nhau (deadlock). Cả hai phiên bản đều được so, và mã lệnh lưu riêng ở `offset_command`.

### Giới hạn tài nguyên

API giữ tối đa 12 kết nối tới DB, chung cho `psql` và pool. Lượt thừa chờ 10 giây rồi nhận `DB_BUSY`. Một câu lệnh bị DB hủy sau 15 giây, tiến trình bị giết sau 25 giây. DB hủy trước để phần lớn lượt quá giờ có kết quả rõ ràng, thay vì "chưa rõ".

### Bằng chứng

Bài thử dùng hai phiên PostgreSQL thật và hỏi `pg_blocking_pids` để chắc rằng phiên sau đang chờ, không chỉ tình cờ chạy sau:

- RC `check_concurrent`: hai phiếu khác mã, phiếu sau nhận `STALE_LEDGER`; hai phiếu cùng mã, cả hai nhận một kết quả và sổ có đúng một phiếu.
- CT `ct_contend`: hai cấn trừ ngược chiều, không deadlock, một khoản dư không bị dùng hai lần.

## 6. Phân bổ nợ

**Bài toán:** mỗi phiếu thu trả vào những tháng nào. Luật: xếp phiếu theo ngày thu rồi mã phiếu; mỗi phiếu trả tháng còn nợ cũ nhất trước; phần dư nằm ở tháng phát sinh cuối.

```text
reallocate(sổ):
  nợ[tháng] = số dư đầu + phát sinh có giá + điều chỉnh + cấn trừ đi    # tháng tăng dần
  với mỗi phiếu chưa hủy, theo (ngày, mã):
    còn = tiền phiếu
    với mỗi tháng, từ cũ tới mới, khi còn > 0:
      nếu nợ[tháng] > 0:                      # tháng âm bỏ qua, giữ nguyên số âm
        lấy = min(còn, nợ[tháng])
        nợ[tháng] -= lấy;  còn -= lấy
    nếu còn > 0: ghi phần dư (advance) vào tháng cuối
    khác bộ dòng cũ thì: ghi sự kiện, đóng dòng cũ, thêm dòng mới
  kiểm INV-2, INV-3, INV-4; sai thì hủy cả giao dịch
```

Mọi lệnh làm đổi tiền của tháng hoặc đổi tập phiếu đều gọi hàm này, trừ hủy phiếu thu ([`V7-SO`](decisions/v7-so.md), [`SOAT-TIEN-01`](decisions/soat-tien-01.md)). Phiếu không đổi phần chia thì không sinh sự kiện, nên Lịch sử không đầy dòng vô nghĩa.

### Vì sao phải lưu kết quả phân bổ

Ví dụ số giả: tháng 9 nợ 100, tháng 10 nợ 50.

| Bước | PH-001 (120) | PH-002 (40) | PH-003 (5) | Tháng 9 còn | Tháng 10 còn |
| --- | --- | --- | --- | ---: | ---: |
| Ghi hai phiếu | T9: 100, T10: 20 | T10: 30, dư T10: 10 | | 0 | −10 |
| Hủy PH-001 | đã hủy | **giữ nguyên** | | 100 | 10 |
| Ghi PH-003 | đã hủy | T9: 40 | T9: 5 | 55 | 50 |

Ở bước hai, chỉ nhìn các phiếu còn sống thì sẽ tính ra PH-002 trả tháng 9. Nhưng luật đã chốt là hủy một phiếu không kéo phiếu khác đi theo, nên kết quả đúng phụ thuộc vào thứ tự các lệnh đã chạy. Nó là trạng thái, không phải hàm của dữ liệu hiện có, nên phải lưu ([lý do gốc](../specs/v7-backend/thiet-ke.md)).

Tổng nợ sau bước hai là 110, sau bước ba là 105: phân bổ lại chuyển nợ giữa các tháng, không đổi tổng.

### Độ phức tạp

Với `P` phiếu chưa hủy và `M` tháng, vòng chia là `O(P × M)`. Ở quy mô hiện tại (913 tháng nợ trên 242 sổ, trung bình khoảng 4 tháng một sổ) phần này không đáng kể.

Phần tăng theo thời gian nằm ở chỗ khác. `_check_allocations` kiểm INV-4 trên **mọi** dòng từng có của sổ, kể cả dòng đã đóng, và mỗi lần phân bổ lại có thể thêm tới một bộ dòng cho mỗi phiếu. Sổ càng nhiều lần sửa thì mỗi lệnh càng đắt hơn. Đây là suy từ mã, chưa đo trên sổ thật.

### Ca biên

| Ca | Xử lý |
| --- | --- |
| Tháng âm (khách trả trước, điều chỉnh giảm) | Không nhận tiền, giữ số âm. View hiển thị cấn vào nợ cũ nhất |
| Trả dư | Dòng `advance` ở tháng cuối; có tháng mới thì lần phân bổ sau tự chuyển |
| Hai phiếu cùng ngày | Xếp theo mã phiếu, `COLLATE "C"` để thứ tự không đổi theo cài đặt ngôn ngữ của máy |
| Sổ chưa có tháng nào | Từ chối, `NO_MONTH_FOR_RECEIPT` |
| Phiếu ngày tương lai | Từ chối, `FUTURE_RECEIPT_DATE`; "hôm nay" theo giờ Việt Nam |
| Đổi số tiền của phiếu | Trigger đòi sự kiện `receipt_edit` ghi đúng số cũ và số mới |
| Tràn số nguyên | `INVALID_VND`, hủy cả giao dịch |

## 7. Lỗi và phục hồi

| Hỏng | Người dùng thấy | Ai phát hiện | Phục hồi | Mất tối đa |
| --- | --- | --- | --- | --- |
| Mất mạng giữa lúc ghi | "Chưa rõ", nút Thử lại | Người dùng | Gửi lại cùng mã ([mục 5](#đã-lưu-nhưng-mất-câu-trả-lời)) | Không |
| PostgreSQL khởi động lại | Báo tạm không truy cập được | Máy canh | Tự chạy lại; API không cần khởi động lại | Không, với lệnh đã `COMMIT` |
| Bản mới lỗi | Thường là không thấy gì | Bản thử, kiểm sau deploy | Tự quay về bản trước | Không |
| Lỗi mã làm sai phân bổ | Lệnh bị từ chối | `_check_allocations` trong giao dịch | Giao dịch tự hủy | Không |
| Số sai lọt qua, hoặc sửa tay vào DB | Có thể không thấy gì | Lưới an toàn, 15 phút; tổng từng sổ tối đa 2 giờ | Điều tra theo Lịch sử; cần thì phục hồi về một thời điểm | Tùy ca |
| Mất điện | Không vào được web | healthchecks.io, vì máy canh ngừng báo | Bật lại máy; PostgreSQL tự phục hồi | Không, với lệnh đã `COMMIT` |
| Hỏng ổ, mất máy | Không vào được web | healthchecks.io | [Dựng lại từ bản sao](rebuild-hao.md) | Xem bảng dưới |

Máy canh báo qua email khi một nhóm kiểm đổi trạng thái. Nhóm đang đỏ thì lỗi mới cùng nhóm không có email mới ([van-hanh.md](van-hanh.md#ai-biết-khi-có-chuyện)).

### Mất bao nhiêu khi mất cả máy

| Đường phục hồi | Mất tối đa | Bằng chứng gần nhất |
| --- | --- | --- |
| WAL trên Cloudflare R2, mã hóa ([`WAL-PITR-01`](decisions/wal-pitr-01.md)) | Khoảng 5 phút khi mạng và việc đẩy WAL chạy bình thường | [10/12/2026](deploys/2026-12-10-wal-r2.md): phục hồi từ R2 lên cụm tạm, số dòng 6 bảng lớn nhất khớp |
| Bản `pg_dump` mà PC đã kéo | Khoảng 1 giờ 45 phút trong 6–22 giờ; ngoài giờ là bản 02:40 | Diễn tập tự động hằng tuần ([`PHUC-HOI-THU-01`](decisions/phuc-hoi-thu-01.md)) |
| Bản khóa 35 ngày trên R2, máy chủ không xóa được ([`BAN-SAO-KHOA-01`](decisions/ban-sao-khoa-01.md)) | Khoảng nửa ngày | Xem quyết định |

**Thời gian dựng lại:** phần dữ liệu đo được 13 phút trên máy trống ([25/11/2026](deploys/2026-11-25-dien-tap-dung-lai-hao.md)). Cả máy thật ước 2–3 giờ, **chưa từng làm trọn**. Trong lúc đó người nhập dùng [sổ ghi tạm](ghi-tam-khi-web-dung.md).

### Hai loại kiểm khác nhau

- **Trước khi ghi** (ràng buộc, trigger, `_check_allocations`): sai thì không vào sổ. Chỉ bắt được điều đã nghĩ tới.
- **Sau khi ghi** (lưới an toàn): bắt cả thay đổi không đi qua lệnh nào, như sửa tay hay nạp dữ liệu. Chậm hơn, và chỉ báo, không tự sửa.

## 8. Trade-off và nợ kỹ thuật

### Phương án đã loại

| Chọn | Loại | Vì sao | Giá phải trả |
| --- | --- | --- | --- |
| Luật tiền ở hàm PostgreSQL | Luật ở Python | Khóa, kiểm và ghi nằm trong một giao dịch; đường ghi nào cũng qua cùng luật | Đổi luật cần migration áp tay; SQL dài, khó đọc |
| Khóa và phiên bản theo cả sổ | Theo từng ô | Mọi lệnh đều có thể đổi phân bổ của cả sổ; dễ chứng minh đúng | Hai người sửa hai ô khác nhau vẫn chặn nhau |
| Lưu phân bổ có phiên bản | Tính lại lúc đọc | Hủy phiếu làm kết quả phụ thuộc lịch sử ([mục 6](#vì-sao-phải-lưu-kết-quả-phân-bổ)) | Nhiều dòng cũ, phải kiểm khớp sự kiện |
| Mỗi lệnh ghi một tiến trình `psql` | Pool cho đường ghi | Đo 8/12/2026: chỉ nhanh hơn 7–13% mỗi lệnh, mà phải định nghĩa lại "chưa rõ kết quả" ([`DOC-POOL-01`](decisions/doc-pool-01.md)) | Chi phí mở tiến trình mỗi lần |
| pgBackRest | wal-g | Có gói apt, hai kho trong một cấu hình ([`WAL-PITR-01`](decisions/wal-pitr-01.md)) | Thêm một công cụ phải canh |
| Một máy và bản sao ngoài máy | Máy dự phòng chạy sẵn | Hiện trạng, không phải quyết định đã ghi | Hỏng máy thì dừng tới khi dựng lại xong |

Hai dòng đầu là lý do rút từ [thiết kế gốc](../specs/v7-backend/thiet-ke.md) và mã; repo không có quyết định riêng so sánh từng phương án.

### Giới hạn đang có

1. **Nhập liệu trên Sổ khách còn lỗi đã biết.** Con trỏ và số đang gõ chưa có một chủ duy nhất, nên khi sổ vẽ lại giữa hai phím, số có thể vào nhầm chuyến hoặc mất. Lớp SQL không bắt được: với nó, đó là một lệnh hợp lệ. Danh sách lỗi và thẻ: [ma trận phủ](../specs/kiem-nhap-lieu.md#7-ma-trận-phủ).
   Hướng đã chốt là một lõi nhập liệu thuần, và máy chủ so số người gõ đã thấy ở từng ô ([`NHAP-LIEU-01`](decisions/nhap-lieu-01.md)). Đã có bộ kiểm (chặng 0) và phần đầu của chặng 1, tức chặn thiệt hại trên mã cũ. Lõi mới và phép so ở máy chủ (chặng 2–6) là **ĐỀ XUẤT**.
2. **`DB_UNAVAILABLE` ở lần gửi đầu được báo là "chưa lưu".** Nếu đứt kết nối đúng lúc `COMMIT` thì câu đó có thể sai ([`HANG-DOI-GIU-SO-01`](decisions/hang-doi-giu-so-01.md), mục còn mở). Phiên bản sổ là lớp chặn thứ hai: gõ lại trên màn cũ sẽ nhận `STALE_LEDGER`, vì lần đầu đã tăng phiên bản.
3. **Lưới an toàn không soi thứ tự phân bổ** (INV-5, INV-6). Hai điều này chỉ được chứng minh bằng test trên sổ giả.
4. **`event`, `idempotency` và dòng phân bổ đã đóng chỉ tăng**, chưa có chính sách lưu trữ. Ảnh hưởng tới tốc độ lệnh ghi ở [mục 6](#độ-phức-tạp), chưa đo.
5. **Một điểm hỏng duy nhất.** API, DB và máy canh cùng nằm trên một máy. Chỉ healthchecks.io và bản sao là ở ngoài.
6. **Job bảo hiểm giữ khóa nhiều sổ trong một giao dịch**, theo thứ tự giấy chứ không theo mã sổ tăng dần. Về lý thuyết nó có thể chờ vòng với một lệnh cấn trừ, hoặc làm người đang ghi cùng sổ phải chờ. PostgreSQL sẽ hủy một bên nên số tiền không sai, nhưng người dùng có thể gặp lỗi phải làm lại. Suy từ mã, chưa tái hiện.
7. **Migration áp tay.** Có bản thử, bảng `schema_migration` và lệnh kiểm sau khi áp, nhưng vẫn phụ thuộc người làm theo runbook.

### Khi nào phải xem lại thiết kế

| Dấu hiệu | Phần cần xem |
| --- | --- |
| Người nhập hay gặp `STALE_LEDGER` khi sửa các ô khác nhau | Phiên bản theo sổ; chặng 5 của `NHAP-LIEU-01` |
| `DB_BUSY` xuất hiện trong giờ nhập | Trần kết nối, đường ghi qua `psql` |
| Lệnh ghi ở sổ lớn chậm dần theo tháng | `_check_allocations` quét cả dòng đã đóng |
| Không chấp nhận được 2–3 giờ dừng | Máy dự phòng |

### Cập nhật trang này

Sửa cùng PR khi đổi: đường ghi tiền, thứ tự khóa, bất biến ở mục 4, luật phân bổ, đường phục hồi. Số đo ghi kèm ngày và nguồn. Trạng thái còn mở nằm ở [sổ quyết định](decisions.md); nguồn dữ liệu ở [source-register.md](source-register.md).

- [ ] Kiểm lại 2027-01-31: đếm số PR từ 31/12/2026 đổi đường ghi tiền, bất biến hoặc luật phân bổ (`git log -- cong-no-web-handoff/tools/v7_backend_functions.sql`) mà không sửa trang này; có thì sửa cho khớp.
