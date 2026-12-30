# V7: đối chiếu phí Bảo hiểm với giấy chứng nhận trong group Zalo

Trạng thái: **ĐÃ CHỐT** (người dùng, chat 19/11/2026: "Chốt theo đề xuất" cho Q1–Q4 ở cuối spec), **điều chỉnh sau P0** cùng ngày ([mục riêng](#điều-chỉnh-sau-p0-đã-chốt-19112026)); đường đẩy và phía đọc đã chạy trên `hao` từ 19/11/2026, giao diện chưa làm. **Q4 chốt 8/12/2026:** `hao` tự ghi phí Bảo hiểm theo giấy ([mục Q4](#q4-hao-tự-ghi-phí-bảo-hiểm-chốt-8122026)). Quyết định đi kèm: [`BAO-HIEM-ZALO-01`](../docs/decisions/bao-hiem-zalo-01.md).

<!-- du-lieu-gia: MAUU1234567 -->

## Vì sao không "tự điền" tiền

Người dùng hỏi (chat 19/11/2026) web đã tự điền phí bảo hiểm từ giấy chứng nhận trong group Zalo chưa. Câu trả lời của spec này là **web không cộng tiền theo giấy**, giống cách web xử lý bảng PS. Có ba lý do, đều từ quyết định đã chốt:

- [`SONG-SONG-01`](../docs/decisions/song-song-01.md) và [`CHUYEN-HAN-01`](../docs/decisions/chuyen-han-01.md): Sheet vẫn là sổ chính thức; người nhập vẫn ghi Sheet.
- [`MAY-DOI-SOAT-01`](../docs/decisions/may-doi-soat-01.md): máy đưa tổng từng khách trên web về đúng tổng Sheet mỗi giờ. Một khoản web tự cộng mà Sheet không có sẽ thành lệch, hoặc thành "web đi trước" mà không ai giải thích.
- [`MAY-PS-01`](../docs/decisions/may-ps-01.md): "PS có tiền mà web chưa có" là câu hỏi có thu thêm hay không, nên để người xem. Giấy chứng nhận cũng là một nguồn phụ như PS.

Giấy chứng nhận vẫn có ích theo ba cách, không đổi tổng tiền:

1. **Nhắc:** chuyến có giấy mà Sheet/web chưa có phí bảo hiểm thì hiện "cần ghi Bảo hiểm vào Sheet".
2. **Phân loại:** chuyến có đúng một khoản chưa phân loại bằng đúng số trên giấy thì đổi loại khoản đó thành Bảo hiểm, tổng giữ nguyên.
3. **Chứng cứ:** khoản Bảo hiểm khớp giấy được gắn số giấy, bấm vào thì mở giấy.

Khi chuyển hẳn khỏi Sheet, câu "web tự ghi tiền theo giấy" sẽ được xét lại trong một quyết định riêng ([Q4](#câu-hỏi-đã-chốt)). Người dùng chốt Q4 ngày 8/12/2026, sau khi web thành sổ chính thức: [mục Q4](#q4-hao-tự-ghi-phí-bảo-hiểm-chốt-8122026).

## Người dùng và luồng (bước 1)

**Người thao tác:** người nhập (màn 1280×720) và chủ sổ. Người nhập ghi Sheet hằng ngày; chủ sổ xem Việc cần làm. Mỗi lần ghi mang tên người bấm hoặc "Máy (theo Sheet)" ([`V7-ID`](../docs/decisions/v7-id.md)).

**Bối cảnh:** công ty bảo hiểm gửi giấy chứng nhận bảo hiểm hàng xuất (PDF, phần lớn là bản scan) vào một group Zalo. Mỗi giấy ghi số giấy, container, số vận đơn, ngày tàu chạy, phí, VAT và tổng có VAT. Người dùng chốt ngày 19/11/2026 rằng số thu khách là **tổng có VAT**, không cộng thêm. Hiện người nhập phải mở từng PDF và gõ tay vào cột `BẢO HIỂM` của tab khách.

**Luồng:**

1. Ở máy có Zalo, job `insurance_sync.py` của dự án `zalo-audit-viewer` đã chạy 15 phút một lần (đọc group, tải PDF, OCR, kiểm phép cộng) và ghi `insurance-snapshot.json`. Spec này thêm một bước đẩy bản gọn của file đó lên `hao` (mục [Nguồn](#nguồn-và-đường-đẩy-lên-hao)).
2. Mở sổ khách. Đầu sổ, cạnh "PS cần xem", có **"Bảo hiểm cần xem: K"** khi sổ có giấy cần người xem.
3. Bấm vào thì mở danh sách ngay dưới đầu sổ. Mỗi dòng gồm container, booking, số giấy, ngày tàu chạy, "Giấy X · Web Y", lý do, việc cần làm và nút **Mở giấy**.
4. Giấy chưa gắn được vào sổ nào (không có booking, chưa có chuyến) nằm trong tab **Việc cần làm**, nhóm "Giấy bảo hiểm chưa có chuyến". **Thay 30/12/2026** bằng một dòng chữ cho mỗi chuyến thiếu phí, không nút ([BAO-THIEU-PHI-01](../docs/decisions/bao-thieu-phi-01.md)).
5. Khoản đổi loại do máy làm vào Lịch sử: "Đổi loại theo giấy bảo hiểm số …: Khác → Bảo hiểm, tổng không đổi".

**Trạng thái của một giấy:**

| Mã | Khi nào | Hiện ở | Ai làm gì |
| --- | --- | --- | --- |
| `DONE` | Chuyến có khoản Bảo hiểm bằng đúng số giấy | Không hiện; khoản có số giấy và nút Mở giấy | — |
| `CLASSIFY` | Chuyến có đúng một khoản Khác/Phụ phí ban đầu bằng đúng số giấy, chưa có khoản Bảo hiểm | Bảo hiểm cần xem (khi máy đổi loại còn hoãn) | Người đổi loại bằng nút sửa loại phí; sau này máy đổi loại ([Q2](#câu-hỏi-đã-chốt)); tổng không đổi |
| `SHEET_MISSING` | Chuyến tìm được, web không có khoản nào bằng số giấy | Bảo hiểm cần xem | Người nhập ghi số vào cột `BẢO HIỂM` của tab khách; máy đối soát đưa lên, lượt sau thành `CLASSIFY` hoặc `DONE` |
| `AMOUNT_DIFF` | Chuyến đã có khoản Bảo hiểm khác số giấy | Bảo hiểm cần xem | Xem lại Sheet hoặc giấy; không tự sửa |
| `NO_BOOKING` | Giấy không có booking trong tin Zalo | Việc cần làm | Người xem; container và ngày chỉ là gợi ý, không gắn tự động |
| `AMBIGUOUS` | Booking + container khớp hơn một chuyến | Bảo hiểm cần xem của từng sổ | Người xem |
| `NOT_FOUND` | Có booking + container mà chưa có chuyến web nào | Việc cần làm | Thường là chuyến chưa lên Sheet; lượt sau tự xét lại |
| `CERT_REVIEW` | Giấy chưa qua kiểm phép cộng, có nhiều container (số NULL) hoặc có cảnh báo khi đọc | Việc cần làm | Người xem giấy; không dùng số |
| `MONTH_LOCKED` | Như `CLASSIFY` nhưng tháng khóa | Như `CLASSIFY` | Máy mở, ghi, khóa lại như [`MAY-KHOA-01`](../docs/decisions/may-khoa-01.md) ([Q2](#câu-hỏi-đã-chốt)) |
| `NOT_CHARGED` | Chuyến chưa có phí Bảo hiểm, thuộc sổ không thu bảo hiểm (`NO_CHARGE_BOOKS`, [16/12/2026](../docs/decisions/bao-hiem-zalo-01.md)) | Không hiện | Không ai; job ghi phí bỏ qua |

**Không bao giờ:** cộng hay trừ tiền, sửa đơn giá, gắn giấy vào chuyến chỉ theo container và ngày, ghi Sheet.

## Đầu ra

Sổ khách và Việc cần làm cho biết chuyến nào có giấy bảo hiểm mà chưa thu, chuyến nào lệch giấy. Khoản Khác bằng đúng số giấy được đổi loại thành Bảo hiểm mà tổng còn nợ không đổi. Mỗi khoản Bảo hiểm khớp giấy mở được giấy gốc.

## Đối chiếu dữ liệu và code hiện có (bước 2)

**Nguồn: `insurance-snapshot.json` của `zalo-audit-viewer`** (đo 19/11/2026 ở máy có Zalo; chỉ ghi số đếm, dữ liệu ngoài Git):

- `schema_version` 1, `amount_basis` "certificate total incl. VAT". Mỗi dòng một giấy: `sha256` (của PDF), `cert_no`, `container`, `amount_vnd`, `cert_premium_vnd`, `cert_vat_vnd`, `cert_total_vnd`, `containers_on_cert`, `bl_no`, `vessel`, `depart_date`, `issue_date`, `sent_at`, `status`, `warnings`, `chat_bookings`, `seals`, cùng tên và mã số thuế người mua bảo hiểm và người được bảo hiểm.
- `amount_vnd` chỉ có số khi giấy qua mọi phép kiểm (phí + VAT = tổng, mã container đúng ISO 6346) và có đúng một container. Còn lại là NULL, không phải 0.
- 16 giấy, cả 16 `ok`, mỗi giấy một container; tàu chạy tháng 10 (6 giấy) và 11/2026 (10 giấy). 10 giấy có đúng một booking lấy từ tin điều xe trong Zalo, 6 giấy không có. 3 giấy có cảnh báo khi đọc. Người mua bảo hiểm có 3 tên khác nhau, người được bảo hiểm có 4; 5 giấy hai tên trùng nhau.
- Tổng tiền 16 giấy và từng số không ghi ở đây.

**Có sẵn, dùng lại:**

- Mẫu bản chụp → kế hoạch → cần xem của PS: `web/v7_ps_queue.py` (`load_ps_snapshot`, `pool`, `match`, `project_ps`), bản chụp có `sha256`, thiếu bản chụp thì `{unavailable: true}`.
- Lệnh `rewrite_trip_fees` (đổi các khoản của một chuyến, **tổng phải bằng tổng cũ**, lệch → `FEE_TOTAL_CHANGED`; `expected_line_ids` lệch → `FEE_LINES_CHANGED`). `source` là object tự do ≤ 2.000 ký tự, nên `{kind: 'insurance', cert_no, sha256, snapshot_sha256}` dùng được **không cần sửa SQL**.
- Loại phí "Bảo hiểm" và cột debit note `INSURANCE 保险` đã có ([`COT-PHU-PHI-01`](../docs/decisions/cot-phu-phi-01.md)). Cột `BẢO HIỂM` của tab khách đã vào đúng loại theo [`TACH-PHI-TIEU-DE-01`](../docs/decisions/tach-phi-tieu-de-01.md), nhưng đó là công cụ chạy một lần; phí Sheet mới vẫn có thể vào Khác.
- Đường đẩy dữ liệu từ máy có Zalo lên `hao`: kênh ssh + Task Scheduler của [Group Zalo trên web](v7-zalo-group-web.md) mục G5.
- Mã chuyến = booking + container ([TRIP-KEY](../docs/decisions.md)); container không là khóa duy nhất ([`NEWTRIP-01`](../docs/decisions/newtrip-01.md)).

**Còn thiếu:** bản gọn của snapshot trên `hao`, module ghép `web/v7_insurance_queue.py`, trường mới trong `get_ledger`, nhóm mới trong Việc cần làm, máy đổi loại, route mở PDF.

## Nguồn và đường đẩy lên `hao`

**Bản gọn.** Trên máy có Zalo, một bước mới sau `insurance_sync.py` ghi `insurance-web.json` chỉ gồm các trường ghép và kiểm cần: `cert_no`, `sha256`, `container`, `bookings` (từ `chat_bookings`), `amount_vnd`, `cert_premium_vnd`, `cert_vat_vnd`, `cert_total_vnd`, `containers_on_cert`, `depart_date`, `issue_date`, `status`, `warnings`. **Không** gửi tên, mã số thuế, số vận đơn hay tin nhắn (từ 24/12/2026, bước nhập trên `hao` để phần sau bốn chữ của số vận đơn vào `bookings`) ([Q1](#câu-hỏi-đã-chốt): không so tên). File có `created_at`, `sha256` tính trên các dòng, `row_count`.

**Đẩy.** Dùng lại kênh G5: Task Scheduler 15 phút, `pythonw`, một tar qua ssh tới `hao:/srv/v7/insurance/`, ghi file tạm rồi `mv` để server không đọc file dở. PDF (để Mở giấy) chỉ gửi giấy chưa có trên `hao`, tên file là `sha256`. Người dùng đã đồng ý mở đường này ([Q3](#câu-hỏi-đã-chốt)); cài đặt vẫn theo runbook và ghi nhật ký triển khai như G5.

**Chuyển vào máy Zalo (ZALO-AGENT-01 PR-3, 20/11/2026).** Dựng bản gọn và đẩy nay là bộ xử lý `insurance` của `zalo_agent` ([spec](zalo-agent.md#phần-2-một-kênh-đẩy-chung)) chạy trong cùng tiến trình nền với gói chat, qua kênh đẩy chung. Hợp đồng `insurance-web.json` và bố cục `hao:/srv/v7/insurance` **không đổi** (cùng trường, cùng thứ tự, cùng cách tính `sha256`), nên phía đọc dưới đây không đụng. Task `ZaloInsurancePush` và worktree `claude/bao-hiem-web` hết cần khi bộ xử lý được bật (cần người dùng đồng ý trước khi tắt task cũ); `insurance_sync.py` của `zalo-audit-viewer` vẫn là nơi ghi `insurance-snapshot.json`.

**Đọc.** `WEBDEBIT_INSURANCE_SNAPSHOT_PATH` (mặc định `/srv/v7/insurance/insurance-web.json`). Đọc lỗi, sai `schema_version` hoặc sai hash → `{unavailable: true}`, sổ vẫn mở bình thường.

## Ghép và kế hoạch

1. Giấy có `status` khác `ok`, `amount_vnd` NULL hoặc có cảnh báo **không** bắt đầu bằng `info:` → `CERT_REVIEW`. Cảnh báo `info:` vẫn hiện kèm mục, không chặn (điều chỉnh sau P0).
2. Không có booking → `NO_BOOKING`. Chỉ có booking mà không có container thì cũng là `NO_BOOKING`.
3. Tìm chuyến theo mã chuyến (booking + container, viết hoa, bỏ khoảng trắng) trong mọi sổ, gồm chuyến web và dòng sổ gốc có booking. Không có → `NOT_FOUND`; hơn một → `AMBIGUOUS`. Không dùng cửa sổ ngày để chọn giữa nhiều chuyến.
4. Một chuyến: so `amount_vnd` với các khoản hiệu lực của chuyến.
   - Có khoản loại Bảo hiểm: bằng → `DONE`; khác → `AMOUNT_DIFF`. Nhiều khoản Bảo hiểm thì so tổng của chúng.
   - Không có Bảo hiểm, có **đúng một** khoản Khác hoặc Phụ phí ban đầu bằng đúng số giấy → `CLASSIFY` (hoặc `MONTH_LOCKED`). Hai khoản cùng bằng → `SHEET_MISSING` kèm câu "hai khoản cùng số, chọn tay".
   - Còn lại → `SHEET_MISSING`.
5. Kế hoạch `CLASSIFY`: giữ mọi khoản khác, thay đúng khoản đó bằng một khoản Bảo hiểm cùng số, giữ ghi chú. Dòng sổ gốc: ô TOTAL không đổi vì tổng phụ phí không đổi (giống `MAY-PS-01`).
6. Một chuyến không nhận hai giấy: hai giấy cùng ghép một chuyến → cả hai `AMBIGUOUS`.
7. **Khớp theo container chỉ để hiện** (điều chỉnh sau P0): giấy ra `NO_BOOKING` hoặc `NOT_FOUND` ở bước 2–3 thì xét theo container trong mọi sổ (chuyến web và dòng sổ gốc). Có **đúng một** chuyến và tổng khoản Bảo hiểm hiệu lực của chuyến **bằng đúng** số giấy → `DONE` với `match: "container"`: gắn số giấy và nút Mở giấy, không ghi gì. Mọi trường hợp khác giữ trạng thái cũ; khớp theo container không bao giờ sinh `CLASSIFY`, `MONTH_LOCKED`, `SHEET_MISSING` hay `AMOUNT_DIFF`. Khớp ở bước 3 ghi `match: "booking"`.

## Giao tiếp frontend–backend (bước 5, ĐỀ XUẤT)

- `get_ledger` trả thêm `insurance: {snapshot_sha256, review: [...], done: [...], review_count}`. Mỗi mục: `cert_no`, `sha256`, `container`, `booking`, `depart_date`, `target_kind`, `target_id`, `month`, `cert_vnd`, `web_vnd`, `status`, `message`. Thiếu bản chụp thì `{unavailable: true}`.
- Việc cần làm thêm nhóm "Giấy bảo hiểm chưa có chuyến" (`NO_BOOKING`, `NOT_FOUND`, `CERT_REVIEW`), không gắn sổ.
- `GET /api/v7/insurance/cert/<sha256>`: trả PDF (`application/pdf`, `X-Content-Type-Options: nosniff`), chỉ khi `sha256` có trong bản chụp hiện tại và file trên đĩa băm ra đúng giá trị đó; quyền như mọi route V7 (Tailscale).
- Máy đổi loại: chạy trong lượt của máy theo Sheet (cùng chỗ máy PS), bật bằng `WEBDEBIT_AUTO_SHEET` có `insurance`, mặc định tắt. Mỗi chuyến một lệnh `rewrite_trip_fees` với `source: {kind: 'insurance', cert_no, sha256, snapshot_sha256}`; server tính lại kế hoạch từ bản chụp đúng hash. Lỗi giữ câu có sẵn (`FEE_LINES_CHANGED`, `FEE_TOTAL_CHANGED`, `MONTH_LOCKED`, `VERSION_CONFLICT`).
- Câu thông báo (ví dụ, dữ liệu giả): "MAUU1234567 · giấy bảo hiểm có, Sheet chưa ghi Bảo hiểm. Ghi tổng có VAT trên giấy vào cột BẢO HIỂM của tab khách."

## Nguồn quyết định

- Người dùng, chat 19/11/2026: số thu khách là tổng có VAT trên giấy; hỏi "đã tự điền bảo hiểm vô được chưa", rồi "Viết spec".
- [`SONG-SONG-01`](../docs/decisions/song-song-01.md), [`CHUYEN-HAN-01`](../docs/decisions/chuyen-han-01.md), [`MAY-DOI-SOAT-01`](../docs/decisions/may-doi-soat-01.md): Sheet là sổ chính thức, web theo Sheet.
- [`MAY-PS-01`](../docs/decisions/may-ps-01.md), [`PHU-PHI-01`](../docs/decisions/phu-phi-01.md): nguồn phụ chỉ phân loại, không cộng tiền.
- [`TACH-PHI-TIEU-DE-01`](../docs/decisions/tach-phi-tieu-de-01.md), [`COT-PHU-PHI-01`](../docs/decisions/cot-phu-phi-01.md): loại và cột Bảo hiểm.
- [`MAY-KHOA-01`](../docs/decisions/may-khoa-01.md): máy mở, ghi, khóa lại tháng.
- Người dùng, chat 19/11/2026: "Chốt theo đề xuất" cho Q1–Q4 (mục [Câu hỏi đã chốt](#câu-hỏi-đã-chốt)).

## Hành vi và bất biến

- **Giấy không bao giờ đổi tiền.** Tổng phụ phí từng chuyến, tổng tháng, tổng khách và ô TOTAL dòng sổ gốc giữ nguyên tới từng đồng; không phân bổ lại phiếu thu.
- Không gắn giấy vào chuyến chỉ theo container, ngày hay tên. Thiếu booking là việc của người.
- `amount_vnd` NULL không phải 0; giấy nhiều container không chia đều.
- VND `bigint`; không làm tròn.
- `hao` không lưu tên, mã số thuế hay chữ tin Zalo trong phạm vi spec này. Từ [F2](#f2-hao-đọc-booking-từ-nhóm-zalo-giao-8122026), `hao` chỉ lưu cặp container–booking tách từ tin; trình duyệt Zalo Web trên `hao` vẫn giữ tin như mọi Zalo Web.
- Không ghi Sheet, không ghi vào kho `zalo-audit-viewer`.

## Tiêu chí nghiệm thu

- [ ] P0 (chỉ đọc, trước khi code giao diện): đếm trạng thái của 16 giấy hiện có trên dữ liệu `hao` bằng một lệnh đọc; báo người dùng số `DONE` / `CLASSIFY` / `SHEET_MISSING` / `AMOUNT_DIFF` / còn lại. Không ghi gì.
- [ ] Unit ghép (dữ liệu giả): mỗi trạng thái của bảng bước 1 có ít nhất một ca; booking viết thường/có khoảng trắng vẫn khớp; hai khoản Khác cùng số → `SHEET_MISSING`; hai giấy một chuyến → `AMBIGUOUS`; `amount_vnd` NULL → `CERT_REVIEW`; dòng sổ gốc giữ `counted_vnd`.
- [ ] Unit bản gọn: không chứa tên, mã số thuế, số vận đơn; hash ổn định khi đọc lại; sai `schema_version` → `unavailable`.
- [ ] API: chỉ `CLASSIFY`/`MONTH_LOCKED` được ghi; hash đổi → tính lại, không ghi theo kế hoạch cũ; Mở giấy từ chối `sha256` không có trong bản chụp hoặc file băm sai.
- [ ] Playwright 1280×720, máy chủ giả: "Bảo hiểm cần xem: K" đúng số; danh sách đủ trạng thái; Mở giấy mở tab mới; bàn phím; thiếu bản chụp thì sổ vẫn mở.
- [ ] `npm run check` xanh.
- [ ] Trên `hao`: số dư từng khách trước = sau một lượt máy đổi loại.
- [ ] Người dùng tự đi hết luồng trên bản thử và xác nhận.

## Phạm vi agent

- Agent: claude (`CLAUDE-ALL-01`). Review: opus (đường ghi phụ phí, dòng sổ gốc).
- Tách PR:
  - **PR-0 (P0, không code trong repo):** lệnh đọc một lần, kết quả báo trong chat; không lưu số thật vào repo.
  - **PR-1 (đọc):** `web/v7_insurance_queue.py`, trường `insurance` trong `get_ledger`, nhóm Việc cần làm, route Mở giấy, test. Không SQL.
  - **PR-2 (giao diện):** "Bảo hiểm cần xem" trong sổ khách, Mở giấy, test Playwright.
  - **PR-3 (máy đổi loại):** bước `insurance` trong máy theo Sheet, gọi `rewrite_trip_fees` có sẵn; không SQL mới.
  - Phía máy có Zalo (bản gọn + đẩy ssh) nằm ở repo `zalo-audit-viewer`.
- Ngân sách diff: mỗi PR ≤ 600 dòng logic.
- Lệnh kiểm: `npm run check`.
- Cấm: cộng hoặc đổi tiền theo giấy; gắn giấy theo container/ngày; đổi quy tắc khóa tháng, phân bổ, opening; ghi Sheet; mở đường ghi trên `hao` ngoài runbook; đưa số giấy, container, tên, mã số thuế hay PDF thật vào repo.

## Hoàn tác

PR-1/PR-2: revert, không đụng dữ liệu. PR-3: tắt `insurance` trong `WEBDEBIT_AUTO_SHEET`; khoản đã đổi loại đổi lại bằng nút sửa loại phí có sẵn, tổng không đổi nên không cần dòng điều chỉnh. Đường đẩy: tắt task trên máy có Zalo, xóa `/srv/v7/insurance`.

## Bằng chứng

Số đếm ở bước 2 đo trên `insurance-snapshot.json` ở máy có Zalo ngày 19/11/2026, không phải dữ liệu `hao`.

**P0 (19/11/2026, chỉ đọc):** 16 giấy so với 244 sổ trên `hao`, đọc qua `GET /api/v7/customers`, `/fee-types`, `/ledger?customer=`; không ghi gì. Theo luật bản chốt đầu: 1 `DONE`, 6 `SHEET_MISSING`, 6 `NO_BOOKING`, 3 `CERT_REVIEW`; `CLASSIFY`, `MONTH_LOCKED`, `AMOUNT_DIFF`, `NOT_FOUND`, `AMBIGUOUS` đều 0. Phát hiện:

- 0/11.395 dòng `legacy_rows` trong JSON sổ có booking; chỉ chuyến web có (300/536). Giấy thuộc chuyến sổ gốc không ghép được theo booking.
- Theo container, mỗi giấy có đúng một chuyến ứng viên; 5 giấy (`NO_BOOKING` hoặc `CERT_REVIEW`) đã có khoản Bảo hiểm bằng đúng số giấy.
- 3 giấy `CERT_REVIEW` chỉ vì cảnh báo `info:` (số vận đơn không suy ra từ booking), là chuyện bình thường.
- Giấy tháng 11 là chuyến chưa có phí nào, giấy tháng 10 đã đúng hoặc nằm ở sổ gốc, nên `CLASSIFY` = 0. Không khoản web nào bằng phí chưa VAT; 5 khoản Bảo hiểm đã có đều bằng tổng có VAT.
- Booking trong Zalo và trên web cùng dạng; chỉ 2 giấy có số vận đơn trùng booking, nên vẫn không dùng số vận đơn. (Từ 24/12/2026 có dùng, xem bước nhập ở [Q4](#q4-hao-tự-ghi-phí-bảo-hiểm-chốt-8122026).)

Số tiền, số giấy và container thật chỉ báo trong chat.

## Điều chỉnh sau P0 (ĐÃ CHỐT 19/11/2026)

Người dùng chọn cả ba đề xuất của Claude sau khi xem P0 (chat 19/11/2026):

1. **Khớp theo container chỉ để hiện:** chỉ khi đúng một chuyến và khoản Bảo hiểm bằng đúng số giấy thì thành `DONE` (gắn giấy, không ghi); mọi việc khác vẫn theo booking + container ([bước 7](#ghép-và-kế-hoạch)).
2. **Chỉ cảnh báo không phải `info:` mới chặn** ([bước 1](#ghép-và-kế-hoạch)).
3. **Hoãn PR-3 (máy đổi loại) và cổng bật trên `hao`:** dữ liệu thật chưa có ca `CLASSIFY`, và từ [`TACH-PHI-TIEU-DE-01`](../docs/decisions/tach-phi-tieu-de-01.md) cột `BẢO HIỂM` của Sheet đã vào đúng loại. Trong thời gian hoãn, `CLASSIFY` và `MONTH_LOCKED` hiện trong "Bảo hiểm cần xem" với câu "Khoản Khác bằng đúng số giấy: đổi loại thành Bảo hiểm bằng nút sửa loại phí, tổng không đổi"; không đường nào ghi tiền. Làm PR-3 khi hàng chờ có ca `CLASSIFY` thật.

## Tiến độ

| Bước | PR / commit | Ngày | Trạng thái |
| --- | --- | --- | --- |
| Spec | FinanceBullkk/webdebit#526 | 19/11/2026 | Đã merge |
| P0 đo | không có PR (chỉ đọc) | 19/11/2026 | Xong, kết quả ở [Bằng chứng](#bằng-chứng) |
| Điều chỉnh sau P0 | FinanceBullkk/webdebit#530 | 19/11/2026 | Đã merge, `Deploy hao` xanh |
| PR-1 đọc | FinanceBullkk/webdebit#531 (`ad35c6b`) | 19/11/2026 | Đã merge, `Deploy hao` xanh |
| PR-2 giao diện | — | — | Chưa bắt đầu |
| Phía máy Zalo | repo `zalo-audit-viewer`, nhánh `claude/bao-hiem-web` | 19/11/2026 | Đang chạy từ worktree, chưa gộp `main` của repo đó |
| PR-3 máy đổi loại | — | — | Hoãn |
| Cài đường đẩy trên `hao` (cổng B) | [nhật ký](../docs/deploys/2026-11-19-bao-hiem-zalo.md) | 19/11/2026 | ĐÃ TRIỂN KHAI, đã kiểm (hash, không tên/MST, PDF mở được, 16 giấy chia đủ) |
| Người dùng đi hết luồng (cổng D) | — | — | Chờ PR-2 |
| Q4: `hao` tự ghi phí, sửa sau review | ThienThanhLogs/webdebit#900 | 8/12/2026 | ĐÃ TRIỂN KHAI trên `hao` ([nhật ký](../docs/deploys/2026-12-08-bao-hiem-zalo-hao.md)); chạy một mình từ khi tắt task Windows ngày 9/12/2026 |
| F2: `hao` đọc nhóm booking | ThienThanhLogs/webdebit#914 | 8/12/2026 | ĐÃ TRIỂN KHAI trên `hao` ([nhật ký](../docs/deploys/2026-12-08-bao-hiem-zalo-f2.md)), lần ghé đầu khớp bản Windows; (a) (b) (c) đạt ngày 9/12/2026 |
| Container đọc extension, native host từ thư mục gắn | ThienThanhLogs/webdebit#924 | 9/12/2026 | ĐÃ TRIỂN KHAI trên `hao` ([nhật ký](../docs/deploys/2026-12-09-bao-hiem-zalo-gan-thu-muc.md)); dựng lại container không mất extension, native host và cấu hình |
| F3: cảnh báo khi job đứng | ThienThanhLogs/webdebit#921 | 9/12/2026 | ĐÃ TRIỂN KHAI trên `hao` ([nhật ký](../docs/deploys/2026-12-09-canh-bao-bao-hiem-zalo-f3.md)); lượt máy canh thật đầu tiên không báo gì, nhóm Zalo ổn |
| Thử tắt task Windows | [nhật ký](../docs/deploys/2026-12-09-thu-tat-task-windows-bao-hiem-zalo.md) | 9/12/2026 | Tắt 19:54, bật lại 20:07 giờ VN vì `msi` đè snapshot bằng bản cũ |
| Tắt đường `msi`, tắt task Windows | [nhật ký](../docs/deploys/2026-12-09-tat-day-bao-hiem-msi.md) | 9/12/2026 | `msi` thôi đẩy giấy từ 20:43 giờ VN; snapshot hết bị đè, task Windows tắt sau khi các lượt ổn |

## Q4: hao tự ghi phí Bảo hiểm (chốt 8/12/2026)

Người dùng chốt ngày 8/12/2026 ([quyết định](../docs/decisions/bao-hiem-zalo-01.md)): chỉ thêm tổng phí có VAT khi booking và container khớp đúng một chuyến, chuyến chưa có phí Bảo hiểm và tháng đang mở; bỏ qua ca trùng, lệch hoặc mơ hồ. Mục [Vì sao không "tự điền" tiền](#vì-sao-không-tự-điền-tiền) là lý do cũ, hết hiệu lực từ khi web là sổ chính thức.

**Đường chạy trên `hao`.** Code ở `cong-no-web-handoff/tools/`, chép tay vào `~/webdebit-insurance/`, không vào gói release.

1. Container Chromium `webdebit-zalo-web` mở Zalo Web; extension `insurance-browser/` bấm tải từng PDF trong group đã gán (id phần tử và tên group chỉ có trong `group-config.js` trên `hao`). Extension cho Zalo Web tự tải nhiều file (`contentSettings.automaticDownloads`): thiếu bước này Chromium chỉ cho tải một file mỗi lần nạp trang. `status.json` ghi giá trị đang hiệu lực ở khóa `autoDownloads`.
2. Native host `insurance_native.py` (Chromium gọi qua launcher, xem đoạn Container dưới đây) kiểm file vừa tải và đặt một liên kết cứng vào hộp `Downloads/webdebit-insurance/pdf/`.
3. Cron 5 phút `insurance_import_downloads.py` (giữ `job.lock`): đọc lớp chữ hoặc OCR, ghép bản gọn vào snapshot bằng bộ nhận chung với task Windows (`insurance_receive.py`). Mỗi PDF đọc riêng: PDF đọc lỗi chờ 1, 2, 4… giờ (tối đa một ngày) rồi đọc lại và không chặn PDF khác; PDF không phải giấy được nhớ trong `import-state.json`, chỉ đọc lại khi code đọc đổi. Còn PDF lỗi hoặc đang chờ thì lệnh trả mã 1. Giấy scan đọc ở 200 dpi; chỉ giấy không qua phép kiểm của chính nó (thiếu số, phí cộng VAT không ra tổng, thiếu container) mới đọc lại một lần ở 300 dpi, và chỉ nhận lần hai khi nó qua đủ phép kiểm, kể cả phép lần đầu trượt, cùng số giấy, không trái container và tổng của lần đầu. Lần hai hết giờ, hỏng hay không đủ điều kiện thì giữ lần đầu cho người xem. Giấy đã lưu mà còn `review` được đọc lại một lần cho mỗi bản code đọc. Không đọc hết ở 300 dpi: đo 24/12/2026 trên 60 PDF đã lưu, đổi hẳn sang 300 dpi đọc thêm được số của một giấy nhưng làm mất số của hai giấy đang đọc đúng; đọc lại khi cần thì từ 55 lên 58 giấy đạt, không giấy nào kém đi. Hai PDF còn lại là hóa đơn VAT bị nhận nhầm là giấy; phép kiểm vẫn chặn, không ghi phí.
4. Cron 15 phút `insurance_post.py --apply` (giữ `job.lock`): trong một phiên psql serializable, đọc mọi sổ đang hoạt động, chọn giấy đủ điều kiện (kết quả `SHEET_MISSING`, khớp booking, chưa có khoản cùng số, số giấy và PDF không trùng, container chỉ có một chuyến thì không còn giấy đạt nào khác cùng container mà chưa ghép được chuyến, một container, tổng có VAT bằng phí cộng VAT, chuyến không khóa, không chờ kiểm, không có khoản chưa phân loại; sổ trong `NO_CHARGE_BOOKS` ra `NOT_CHARGED` nên bị bỏ qua), ghi bằng `add_trip_fees` (người làm `zalo-insurance`, khóa `insurance-<sha256 số giấy>`) rồi đọc lại sổ để chắc khoản Bảo hiểm bằng đúng số giấy. SQLite `certificates.sqlite3` giữ chỗ giấy → chuyến trước khi ghi và đánh dấu `posted` sau COMMIT.
5. Task Windows `WebDebitInsuranceSync` (`insurance_sync_job.py`) đẩy giấy kèm booking đọc từ tin nhắn rồi gọi bước 4. Tắt (`Disable`, không xóa) từ 9/12/2026; `Enable-ScheduledTask` là chạy lại.

**Đường đẩy cũ trên `msi` (đo rồi tắt ngày 9/12/2026).** Bộ xử lý `insurance` của `zalo_agent` trên `msi` (đoạn "Chuyển vào máy Zalo" ở trên) không được tắt khi chuyển sang Q4: task `ZaloAgent` còn chạy với `--insurance-target` tới 9/12/2026.
- Bộ dòng của nó đứng ở 37 dòng từ 25/11/2026, vì `msi` không còn thấy giấy mới.
- Cứ 15 phút, thấy bản trên `hao` khác bản của mình, nó `mv` đè `insurance-web.json` bằng bản đó và xóa mọi PDF không thuộc bản đó.
- Sau mỗi lần đè, bước nhập đọc lại từng giấy bị mất (20–35 giây một giấy) và giữ `job.lock` nhiều phút. Bước ghi theo cron và bước đẩy của task Windows chỉ chờ khóa 60 giây, nên hay bỏ lượt.
- Bước ghi lượt :00/:15/:30/:45 chạy bốn phút sau mỗi lần đè, nên gần như luôn chỉ thấy bản cũ hoặc không lấy được khóa.

Người dùng cho tắt ngày 9/12/2026 ("Tắt đường MSI"): bỏ `--insurance-target` khỏi task `ZaloAgent` rồi khởi động lại agent, và tắt `ZaloInsuranceSync`. Sau đó snapshot không còn bị đè, bước nhập không phải đọc lại giấy, bước ghi và task Windows không bỏ lượt; task Windows tắt cùng ngày ([nhật ký phát hiện](../docs/deploys/2026-12-09-thu-tat-task-windows-bao-hiem-zalo.md), [nhật ký tắt](../docs/deploys/2026-12-09-tat-day-bao-hiem-msi.md)). Muốn bật lại đường này thì bộ dòng của `msi` phải mới lại trước, không thì lại đè như cũ.

**Chịu lỗi (8/12/2026).** Mỗi giấy ghi dưới một savepoint: PostgreSQL từ chối (lệch phiên bản sổ, tháng khóa, xung đột chống lặp, quá giờ) hoặc đọc lại lệch thì chỉ giấy đó quay lại và thử ở lượt sau, giấy khác vẫn COMMIT; lệnh trả mã 1. psql chạy không `ON_ERROR_STOP`: sau mỗi câu lệnh job đọc `ERROR` và `SQLSTATE` của psql, và chạy `SELECT 1` trước COMMIT vì COMMIT của giao dịch đã hỏng chỉ lặng lẽ thành ROLLBACK. Giấy đã COMMIT ở lượt trước mà chưa kịp ghi `posted` (máy dừng giữa chừng) thì PostgreSQL trả lại kết quả cũ theo khóa chống lặp, không ghi gì: job nhận ra qua phiên bản sổ trong kết quả, chỉ đánh dấu `posted` và không so lại khoản (người có thể đã sửa tay). Giấy đã giữ chỗ cho một chuyến khác với lượt này thì đếm `held`, không ghi.

**Đổi code extension.** Chromium giữ bản worker đã lưu trong hồ sơ trình duyệt: chép file mới vào rồi khởi động lại container thì manifest mới đã nạp nhưng worker cũ vẫn chạy; đổi tên file mà giữ version thì không worker nào chạy. Worker chỉ được nạp lại khi cả tên file lẫn version đều đổi (thử trên Chromium 156, cùng bản với `hao`, ngày 8/12/2026; trên `hao` worker 1.1.0 vẫn chạy sau khi đã chép bản 1.2.0). Vì vậy worker tên `download-worker-<version>.js`, còn `tests/test_zalo_insurance_browser.py` khóa nội dung của nó: sửa worker thì phải tăng version và đổi tên theo. Kiểm sau triển khai: `status.json` có `autoDownloads` bằng `allow` thì worker mới đang chạy (worker cũ không có khóa này). Content script (`group.js`, `group-config.js`) thì khác: khởi động lại là chạy bản mới trên đĩa, không cần đổi version (cùng lần thử).

**Container `webdebit-zalo-web` (9/12/2026).** Ảnh `lscr.io/linuxserver/chromium`. Hồ sơ Chromium nằm ở `~/webdebit-zalo-browser`, gắn vào `/config`: phiên đăng nhập Zalo, storage của extension (giấy đã tải, lần ghé nhóm booking) và hộp `Downloads/webdebit-insurance/` đều ở đó, nên dựng lại container không phải đăng nhập lại. Extension, native host và file khai native host không nằm trong lớp ghi của container mà gắn chỉ đọc từ `~/webdebit-insurance/` ([nhật ký](../docs/deploys/2026-12-09-bao-hiem-zalo-gan-thu-muc.md)):

```sh
docker run -d --name webdebit-zalo-web --restart unless-stopped --shm-size 1g -p 127.0.0.1:<cổng>:3000 \
  -e PUID=1000 -e PGID=1000 -e TZ=Asia/Ho_Chi_Minh -e CHROME_CLI=https://chat.zalo.me \
  -v ~/webdebit-zalo-browser:/config \
  -v ~/webdebit-insurance/insurance-browser:/usr/share/chromium/extensions/insurance-browser:ro \
  -v ~/webdebit-insurance/tools:/opt/webdebit-insurance/tools:ro \
  -v ~/webdebit-insurance/native-messaging-hosts:/etc/chromium/native-messaging-hosts:ro \
  lscr.io/linuxserver/chromium:latest
```

- Ảnh nạp mọi thư mục trong `/usr/share/chromium/extensions/` bằng cờ `--load-extension` (`/etc/chromium.d/extensions` của ảnh). Id của extension nạp kiểu này tính từ đường dẫn (32 ký tự đầu SHA-256 của đường tuyệt đối, đổi 0–f thành a–p), nên phải giữ đúng đường trên: đổi đường là đổi id, mất storage của extension và native host từ chối.
- `native-messaging-hosts/` có file khai `vn.webdebit.insurance.json` (`type` `stdio`, `path` `/etc/chromium/native-messaging-hosts/webdebit-insurance-native`, `allowed_origins` là id trên) và launcher `webdebit-insurance-native` (quyền 755) chạy `exec python3 /opt/webdebit-insurance/tools/insurance_native.py "$@"`, nên `insurance_native.py` không cần quyền chạy.
- Hồ sơ không được có file khai cấp người dùng `/config/.config/chromium/NativeMessagingHosts/vn.webdebit.insurance.json`: Chromium đọc file này trước file khai hệ thống. Ngày 9/12/2026 một file như vậy, còn từ lần thử 8/12 và trỏ tới đường cũ trong container, làm mọi lần gọi native host trả `Specified native messaging host not found`.
- Cập nhật: chép file vào `~/webdebit-insurance/insurance-browser/` hay `~/webdebit-insurance/tools/` là đủ, không chép vào container. Đổi extension thì khởi động lại container (luật tên và version worker ở trên vẫn giữ). Native host được chạy lại ở mỗi lần gọi nên không cần khởi động lại.
- Đổi ảnh hay dựng lại container: dừng container cũ, đổi tên và đặt `--restart=no` để giữ làm bản quay lại, rồi chạy lệnh trên với cổng cũ (`docker port webdebit-zalo-web`). Không chạy hai container cùng `/config`.

**Phép thử:** `tests/test_zalo_insurance_post.py`, `tests/test_zalo_insurance_import.py`, `tests/test_zalo_insurance_receive.py`, `tests/test_zalo_insurance_browser.py`, dữ liệu giả.

**Trước khi tắt task Windows** (review 8/12/2026, xong 9/12/2026): bản `hao` chỉ lấy booking in trên giấy, trong khi 26/26 dòng giấy hiện có booking chỉ nhờ tin nhắn, nên tắt Windows thì giấy mới thiếu booking và không được ghi ([F2](#f2-hao-đọc-booking-từ-nhóm-zalo-giao-8122026) triển khai 8/12/2026, (a) (b) (c) đạt 9/12/2026); cảnh báo khi bộ tải, bộ đọc booking, bước nhập hay bước ghi đứng đã có từ 9/12/2026 ([F3](#f3-cảnh-báo-khi-job-đứng-giao-9122026)); đường đẩy cũ trên `msi` tắt 9/12/2026 (đoạn sau bước 5). Task Windows tắt cùng ngày.

## F2: hao đọc booking từ nhóm Zalo (giao 8/12/2026)

**Thay bằng [F4](#f4-kênh-bot-zalo-tải-giấy-chốt-16122026) từ 16/12/2026:** kênh bot Zalo đọc hai nhóm thay extension. Luật tách cặp (bước 3) và cách gắn booking (bước 4) giữ nguyên; phần còn lại của mục này là lịch sử.

Người dùng giao ngày 8/12/2026 (chat, "Đọc thêm nhóm booking", chọn cách đầu trong ba cách Claude nêu): extension trên `hao` đọc thêm nhóm Zalo có tin "Booking:", để `hao` tự có booking như task Windows và sau đó tắt được task này. Luật ghi phí giữ nguyên như [Q4](#q4-hao-tự-ghi-phí-bảo-hiểm-chốt-8122026): booking và container phải khớp đúng một chuyến.

**Số đo (8/12/2026, chỉ đếm, trên `messages.jsonl` của máy có Zalo).**

- Task Windows lấy booking từ tin có đúng một container và dòng `Booking:` (hoặc `Book:`), ở mọi hội thoại. 26/26 container có booking trong snapshot trên `hao` lấy từ cùng một nhóm, gọi là nhóm booking; tin nhóm bảo hiểm không nhắc container nào trong số đó.
- Trong 70 ngày, nhóm booking có 421 tin booking một container (khoảng 6 tin/ngày) giữa khoảng 95 tin/ngày, phần lớn là ảnh; bảy hội thoại khác cộng lại có 59 tin booking. Tin dồn nhiều nhất là 98 tin trong 10 phút và 244 tin trong 30 phút.
- Tin booking luôn đến trước giấy (25/25 container ghép được): sớm nhất 47 giờ, trung vị 127 giờ, muộn nhất 541 giờ.
- Kho IndexedDB của Zalo Web trên `hao` (65 MB) không có chữ tin dạng thô: 0 lần chữ "Booking", 0 lần các chữ tiếng Việt thường gặp. Vì vậy phải đọc trên giao diện.
- Zalo Web trên `hao` đăng nhập cùng tài khoản Zalo với máy có Zalo.

**Người dùng thấy gì khác.** Mỗi lần extension mở nhóm booking, Zalo tính là tài khoản này đã xem các tin mới của nhóm, trên mọi thiết bị, như nhóm bảo hiểm vẫn mở sẵn trên `hao` hiện nay. Muốn tránh thì `hao` cần một tài khoản Zalo riêng có trong cả hai nhóm; chưa làm.

**Đường chạy.**

1. `group.js` vẫn tải PDF ở nhóm bảo hiểm. Khi nhóm bảo hiểm đã mở ổn định 60 giây và lần ghé nhóm booking trước đã quá 15 phút, `booking-reader.js` mở nhóm booking: bấm dòng có id `bookingGroupElement` hoặc có tên `bookingGroupName` (cả hai chỉ có trong `group-config.js` trên `hao`); không thấy dòng thì gõ tên vào ô tìm kiếm; ô đã giữ đúng tên đó quá 10 giây mà vẫn không ra dòng thì xóa ô rồi gõ lại (cùng cách với nhóm bảo hiểm, xem mục dưới). Nó chờ tin hiện xong, đọc mọi tin `.chat-message` chưa đọc, rồi cuộn lên (mỗi lần khoảng 8 tin, cách 2 giây) tới khi gặp một tin đã đọc ở lần trước, tối đa 60 lần; lần đầu chưa có tin nào đã đọc thì cuộn 30 lần. Xong thì cuộn về cuối và mở lại nhóm bảo hiểm. Id của 5.000 tin đọc gần nhất nằm trong `chrome.storage.local`.
2. Chữ của tin lấy từ `.text-message__container`, bỏ phần trích dẫn tin khác. Chỉ tin có chữ "book" và một cụm 4 chữ hoa + 7 chữ số mới được gửi đi, theo lô dưới 12 KB, qua worker 1.3.1 tới native host. Tin chỉ được tính là đã đọc khi native host báo đã lưu.
3. `insurance_native.py` tách cặp bằng đúng luật của task Windows (`insurance_link.build_chat_index`): tin có đúng một container `(?<![A-Z0-9])[A-Z]{4}\d{7}(?![A-Z0-9])`; lấy dòng `Booking:` đầu tiên, không có thì dòng `Book:` (không phân biệt hoa thường, đầu dòng được có ký tự không phải chữ hay số); booking là cụm `[A-Z0-9]{6,}` đầu tiên của phần sau dấu hai chấm, đã viết hoa. Cặp được hợp vào `Downloads/webdebit-insurance/bookings.json` (`{pairs: {container: [booking…]}, texts, updated}`, quyền 600, ghi qua file tạm rồi đổi tên; bộ đọc chờ native host trả lời từng lô rồi mới gửi lô sau, nên không có hai lượt ghi cùng lúc). Chữ tin không được ghi ra đĩa.
4. Bước nhập dựng chỉ mục chat từ `bookings.json` và `~/webdebit-insurance/bookings-seed.json` (nếu có), hợp mọi booking của một container như Windows, rồi gọi `link([giấy], chỉ mục)`; booking in trên giấy vẫn được cộng thêm. **Số vận đơn (24/12/2026):** số vận đơn dạng bốn chữ mã hãng rồi từ 8 chữ, số trở lên thì phần sau bốn chữ cũng được cộng vào `bookings`. Nó chỉ là một booking để tra: vẫn phải có đúng một chuyến trùng cả container lẫn booking mới ghép, nên số hãng tự đánh thì không khớp chuyến nào. Đo trên 60 PDF đã lưu và 30 giấy đã biết chuyến: đọc được số vận đơn ở 14 PDF, luật này tìm đúng chuyến của 3 giấy, không giấy nào ra sai chuyến; 5 giấy COSCO khác booking ở chữ số cuối nên không nhận. Không ghép bằng container và ngày. Booking từ Zalo gắn với container nên hai giấy cùng container luôn cùng có nó; số vận đơn chỉ thuộc một giấy, nên bước ghi phí giữ lại khi còn giấy đạt khác cùng container chưa ghép được (bước 4 ở trên). Giấy đã lưu và đã đạt không tự đọc lại vì luật này: cần thì chạy tay `extract()` và `add()` của bản đã cài cho đúng PDF đó, giữ `job.lock`, sao lưu trước. Với giấy đã có trong snapshot mà PDF nằm trong hộp của `hao`: chỉ mục có booking mà dòng giấy chưa có thì đọc lại giấy một lần để gắn. Tập booking đã thử được nhớ trong `import-state.json`, nên không đọc lại hai lần cho cùng một tập và không giành qua lại với task Windows.
5. `status.json` thêm khóa `booking`: giờ lần ghé cuối, mở được nhóm hay không, số lần cuộn, số tin mới, số tin gửi, `gap` (đã cuộn hết mức mà chưa gặp tin đọc lần trước) và lỗi ngắn. Khóa `open` cho biết trang đang ở đâu so với nhóm bảo hiểm, chỉ số đếm: số dòng hội thoại, số dòng đang chọn, số dòng đang chọn là của nhóm, số dòng mang tên nhóm, có dòng của nhóm (đúng id) không, có ô tìm không, ô tìm có đang giữ tên nhóm không.

**Mở lại sau khi khởi động lại (8/12/2026).** Lần khởi động lại container lúc 15:36 UTC, nhóm bảo hiểm không có sẵn trong danh sách nên extension gõ tên vào ô tìm kiếm, nhưng Zalo Web chưa tải xong nên không ra dòng nào. Tên còn nằm trong ô, và ô không tìm lại khi chữ không đổi, nên bản 1.3.0 chờ mãi (bản 1.2.1 cũng chỉ gõ khi ô trống). `conversation.js` từ bản 1.3.1: ô đã giữ đúng tên quá 10 giây mà chưa ra dòng thì xóa ô rồi gõ lại. Lần khởi động lại sau đó (16:06 UTC) cho thấy thêm: trang mở sẵn một hội thoại khác, không có dòng mang id nhóm bảo hiểm, mà ô tìm vẫn trống. Bước tìm dòng của bản 1.3.0 nhận cả dòng trùng tên hay một chữ trùng tên ở chỗ khác, còn bước kiểm đã mở chỉ nhận đúng id, nên có thể bấm mãi một dòng không bao giờ được tính là đã mở và không gõ tên. Từ đó, khi đã gắn id thì bước tìm dòng chỉ nhận đúng id (kết quả tìm kiếm mang cùng id), không thấy thì gõ tên tìm; chỉ khi không gắn id mới nhận dòng theo tên.

**Khác task Windows.** `hao` chỉ đọc nhóm booking, còn Windows đọc mọi hội thoại (59 tin booking ở bảy hội thoại khác trong 70 ngày). Tin bị thu hồi sau khi đã đọc thì cặp vẫn giữ. Lịch sử trước khi bộ đọc chạy được lấy một lần từ máy có Zalo: `bookings-seed.json` gồm các cặp container–booking tách bằng chính `insurance_link`, cách làm ghi trong nhật ký triển khai.

**Phép thử.** `tests/test_zalo_insurance_native.py` (luật tách, gộp cặp, khóa `booking` của status), `tests/test_zalo_insurance_import.py` (chỉ mục, gắn booking, đọc lại một lần), `preview/test-zalo-insurance-booking-browser.js` (trang Zalo giả: ghé đúng lúc, cuộn tới tin đã đọc, `gap`, gửi đúng chữ, quay về nhóm bảo hiểm, vẫn tải PDF), `tests/test_zalo_insurance_browser.py` (worker 1.3.1). Trang giả cũng thử ca khởi động lại: lần tìm đầu không ra dòng, ô không tìm lại chữ không đổi.

**Trước khi tắt task Windows**, hai bên chạy song song cho tới khi: (a) mọi tin booking một container của nhóm booking từ lúc bộ đọc chạy đều có cặp trong `bookings.json` (so với kết quả tách trên `messages.jsonl`, chỉ đếm); (b) mọi giấy mới trong thời gian đó có cùng tập booking ở bản `hao` và bản Windows; (c) `status.json` cho thấy các lần ghé đều đặn và không có `gap`. Cảnh báo khi bộ đọc đứng: [F3](#f3-cảnh-báo-khi-job-đứng-giao-9122026).

**Kết quả kiểm ngày 9/12/2026** (chỉ đọc, số đếm, [nhật ký](../docs/deploys/2026-12-09-thu-tat-task-windows-bao-hiem-zalo.md)):
- (a) 7/7 tin có cặp.
- (b) 3/3 giấy mới cùng tập cặp; bản Windows dựng cô lập, không đẩy.
- (c) ghé đều, không `gap`.

Lần thử tắt đầu tiên phải bật lại task Windows vì `msi` còn đè snapshot (đoạn sau bước 5 ở mục Q4). Tắt đường đó xong, task Windows tắt cùng ngày ([nhật ký](../docs/deploys/2026-12-09-tat-day-bao-hiem-msi.md)).

## F3: cảnh báo khi job đứng (giao 9/12/2026)

Phiên rà việc tắt task Windows giao ngày 9/12/2026. Lần khởi động lại container ngày 8/12/2026 làm extension không mở lại được nhóm bảo hiểm từ 15:36 tới 16:12 UTC mà không gì báo ([nhật ký F2](../docs/deploys/2026-12-08-bao-hiem-zalo-f2.md)); task Windows vẫn đẩy giấy nên không mất gì, nhưng khi đã tắt Windows thì lỗi như vậy là giấy mới không vào web. Job vào máy canh có sẵn (`v7_watchdog.py`, [`CANH-BAO-01`](../docs/decisions/canh-bao-01.md)), nhóm **bảo hiểm** (`baohiem`, check riêng `webdebit giấy bảo hiểm`, biến `WEBDEBIT_ALERT_PING_URL_BAOHIEM`; lúc đầu đi chung nhóm Zalo, xem mục Check riêng bên dưới), canh cả ngày đêm vì job chạy 24/7 (máy Zalo ở PC chỉ canh 7–20 giờ).

**Đường đọc.** Máy canh chạy dưới `v7app` với `ProtectHome=true`, còn hai log của job nằm trong `~/webdebit-insurance/` và `status.json` nằm trong `/srv/v7/zalo-giay` của kênh bot (từ F4; trước đó trong thư mục 700 của extension). Không nới quyền nhà của `aohanh` (ở đó còn `certificates.sqlite3`, seed booking, cấu hình khác) và không đổi sandbox của unit. Thay vào đó `insurance_watch_copy.sh` chạy dưới `aohanh` (crontab `1-59/5`, một phút trước mỗi lượt máy canh) chép `status.json`, `import-last.log`, `post-last.log` sang `/srv/v7/insurance/watch/`. Thư mục cha `/srv/v7/insurance` (`aohanh:v7app`, setgid) đã là chỗ `hao` giữ snapshot và PDF cho API đọc. Bản chép giữ giờ sửa của file gốc, quyền 640, ghi qua file tạm rồi đổi tên; file rỗng thì bỏ qua (shell cắt log ở đầu lượt, và lượt mất khóa để log rỗng), nên bản chép của log luôn là lượt gần nhất có số đếm. Script không theo symlink, kể cả ở thư mục cha, mở file bằng `O_NOFOLLOW` và lấy tối đa 1 MiB: user kênh bot ghi được thư mục giấy (trước F4 là container Zalo), nên một symlink ở đó có thể bắt `aohanh` chép file khác của mình ra chỗ `v7app` đọc được (cùng lý do `is_symlink` và trần cỡ file ở bước nhập); file bị bỏ thì bản chép thiếu hoặc cũ dần và máy canh báo theo bảng dưới. Hai log chỉ chép khi không lượt nhập hay ghi phí nào giữ `job.lock`: lượt đang chạy có thể đã in dòng `failed` mà chưa in số đếm (in ở cuối lượt), chép lúc đó là báo nhầm "dừng giữa chừng"; lượt treo giữ khóa mãi thì bản chép cũ dần và thành ca "đứng". Chép xong thì chạm file `copied`. Script nằm cùng các tool khác ở `~/webdebit-insurance/tools/`, chép tay; không chạy mã của release dưới `aohanh`.

**Báo khi** (thư mục `watch/` chưa có là chưa cài: im):

| Ca | Đọc | Ngưỡng |
| --- | --- | --- |
| Bước chép dừng | giờ sửa `copied` | Cũ quá 20 phút hay chưa có. Khi đó chỉ báo câu này: các bản chép khác cũ theo, báo tiếp là báo sai chỗ |
| Kênh bot thôi đọc | `visit.at` | Cũ quá 45 phút (đọc lại 15 phút một lần khi đang nối): kênh ngắt, bị đá hay chưa quét QR. Không đọc được giờ thì báo không đọc được trạng thái |
| Lần đọc lỗi | `visit.error` | Khác rỗng. Chữ lỗi chỉ theo danh sách cố định (Zalo không trả tin cũ, không ghi được file), còn lại ghi "lỗi khác" |
| Sót tin | `visit.gap` | `true`: lần đọc cuối chưa tới tin đã đọc lần trước |
| Giấy chưa tải được | `waiting` | Lớn hơn 0 |
| Bước nhập đứng | giờ sửa bản chép `import-last.log` | Cũ quá 30 phút hay chưa có (cron 5 phút; lượt trùng phút với bước ghi thường mất khóa) |
| Bước nhập lỗi | dòng cuối bản chép | Không phải số đếm (dừng giữa chừng), hoặc `failed` + `waiting` lớn hơn 0. PDF lỗi chỉ đếm `failed` ở lượt đọc lại, các lượt chờ giữa (1, 2, 4… giờ) đếm `waiting`: chỉ xét `failed` thì báo rồi tự hết sau một lượt |
| Bước ghi đứng | giờ sửa bản chép `post-last.log` | Cũ quá 45 phút hay chưa có (cron 15 phút; một lượt mất khóa sau một lượt nhập dài là bình thường) |
| Bước ghi lỗi | dòng cuối bản chép | Không phải số đếm, hoặc `failed` lớn hơn 0 |

Lượt ghi phí 20:45 UTC ngày 8/12/2026 chạy 19 giây (giờ sửa `post-last.log`); bước nhập không có PDF mới chạy vài giây.

**Nội dung báo** chỉ có giờ, số đếm và trạng thái, mỗi câu mở đầu bằng "Giấy bảo hiểm Zalo:". Không tên hay id nhóm, không chữ lỗi tự do, không số giấy, container hay tiền.

**Giới hạn.**

- Lần đọc lỗi và `gap` chỉ nằm trong `status.json` tới lần đọc sau (khoảng 15 phút): thường có email báo rồi email hết lỗi ở lượt kế. Tin đã sót vẫn sót, phải so với máy có Zalo như tiêu chí (a) của F2.
- Chép 5 phút một lần, máy canh 15 phút một lần, healthchecks.io chỉ gửi email khi đổi trạng thái: email chậm nhất khoảng ngưỡng cộng 20 phút. Check đang đỏ vì một ca thì ca mới không có email mới (giới hạn chung của `CANH-BAO-01`), nên job có check riêng, không đi chung nhóm Zalo (mục dưới).
- Không báo `held` của bước ghi: giấy đã giữ chỗ cho chuyến khác không phải là máy đứng.

**Check riêng (bổ sung 9/12/2026).** Người dùng chọn "Tách check riêng" ngày 9/12/2026 (chat, qua phiên rà việc tắt task Windows), sau khi Claude báo nhóm Zalo đỏ suốt 7–20 giờ (máy Zalo ở PC im từ 4/12/2026, kênh bot không nối với bộ não): ban ngày lỗi mới của job không có email. Máy canh thêm nhóm `baohiem`, báo về check `webdebit giấy bảo hiểm` (biến `WEBDEBIT_ALERT_PING_URL_BAOHIEM`; chu kỳ 15 phút, chờ 45 phút); chưa có biến thì đi chung check Zalo như lúc đầu, không có cả hai thì về check chính. Câu báo không đổi. `--test-fail baohiem` chỉ gửi thử check của nhóm, để thêm một check không làm các check khác (tiền, sao lưu) đỏ giả; `--test-fail` không kèm nhóm vẫn gửi mọi check. Hoàn tác: xóa dòng biến, job về lại check Zalo.

**Hoàn tác.** Xóa dòng crontab: `copied` cũ dần và máy canh báo bước chép dừng. Gỡ hẳn: xóa dòng crontab rồi xóa `/srv/v7/insurance/watch/`, máy canh coi là chưa cài và im.

**Phép thử.** `tests/test_v7_insurance_watch.py`: file giả và giờ giả cho từng ca ở bảng trên, chưa cài thì im, câu báo không mang chữ lỗi tự do; trên Linux chạy chính script chép (giữ giờ sửa, quyền 640, bỏ file rỗng, không chép log khi `job.lock` đang bị giữ, không theo symlink ở file hay thư mục, cắt ở 1 MiB, chạm `copied`) rồi máy canh đọc bản chép. `tests/test_v7_watchdog.py`: dòng về nhóm bảo hiểm, module hỏng chỉ thành một dòng; nhóm bảo hiểm về link riêng, chưa có thì về check Zalo rồi check chính; có link riêng thì câu bảo hiểm không vào check Zalo đang đỏ; `--test-fail baohiem` chỉ gửi một check, nhóm lạ không gửi gì.

**Tiêu chí nghiệm thu.**

- [x] Test trên đỏ khi chưa có code, xanh khi có; `npm run check` xanh (PR #921).
- [x] Trên `hao`: script chép, thư mục `watch/` và dòng crontab cài theo [runbook](../docs/v7-deploy-runbook.md#giấy-bảo-hiểm-zalo-bổ-sung-9122026--bước-chép-insurance_watch_copysh) (backup crontab trước); máy canh `--dry-run` trong sandbox của unit đọc được bản chép, không có câu "Giấy bảo hiểm Zalo" khi job đang chạy đúng; `--dry-run` với thư mục giả cũ báo đúng câu ([nhật ký](../docs/deploys/2026-12-09-canh-bao-bao-hiem-zalo-f3.md)).
- [x] Sau khi `Deploy hao` mang mã mới: một lượt máy canh thật không có dòng nào về giấy bảo hiểm (22:17 UTC ngày 8/12/2026).
- [x] Check riêng: test trên đỏ khi chưa có code, xanh khi có; `npm run check` xanh.
- [ ] Check riêng trên `hao`: dòng `WEBDEBIT_ALERT_PING_URL_BAOHIEM` trong `/etc/webdebit/alert.env` (backup trước, giữ `root:v7app` 640); lượt máy canh thật sau đó có `"checks"` hơn trước một; `--test-fail baohiem` chỉ gửi check mới; chủ sổ nhận email thử của `webdebit giấy bảo hiểm` và email hết lỗi ở lượt timer kế.

## F4: kênh bot Zalo tải giấy (chốt 16/12/2026)

Người dùng chọn "Cho bot tải luôn" ngày 16/12/2026 (chat), sau khi Claude báo Zalo Web trong container ngừng nhận tin từ lúc kênh bot đăng nhập cùng nick (11/12/2026 03:04 UTC) và nêu hai cách: bot tải luôn, hoặc nick Zalo thứ hai. Zalo chỉ giữ một phiên web mỗi nick, nên người giữ phiên phải là người tải.

**Người dùng thấy gì khác.** Giấy mới lại tự vào web và tự ghi phí như trước 11/12/2026. Zalo không còn tính nick này đã xem tin của hai nhóm. Kênh bot ngắt (bị phiên khác đá, chưa quét QR) thì giấy cũng ngừng về, có email của check bảo hiểm; kênh nối lại thì tự lấy bù.

**Đường chạy** (`tools/zalo_bot/kenh/giay.js`, kênh 0.7.0).

1. Hai mã nhóm khai ở `/srv/v7/zalo-kenh/nhom-giay.json` trên `hao`, không vào repo. Thiếu `ZALO_KENH_GIAY` hay file này thì phần giấy tắt, bot vẫn chạy.
2. Nhóm bảo hiểm: tin tệp có tên `.pdf` thì tải về `/srv/v7/zalo-giay/<24 ký tự SHA-256>-<tên>.pdf`. Chỉ tải qua https từ host tệp của Zalo, kiểm host ở từng chặng chuyển hướng (link thật đi hai chặng), tối đa 25 MB, phải mở đầu bằng `%PDF-` và khớp cỡ, MD5 Zalo ghi trong tin.
3. Nhóm booking: tách cặp container–booking bằng đúng luật của F2, gộp vào `bookings.json`. Chữ tin không ghi đĩa, không vào nhật ký, không gửi đi đâu.
4. Tin mới xử lý ngay. Khi đang nối, 15 phút một lần kênh đọc lại từng nhóm từ tin mới nhất tới tin đã đọc lần trước (`getCloudMessage`, 50 tin mỗi trang, tối đa 40 trang, cách 1 giây): lấy bù lúc kênh ngắt và tin do chính nick gửi, thứ kênh không nghe được. Lần đầu xin lùi 10 ngày; với nhóm booking, Zalo chỉ trả hơn 5 ngày (đo 16/12/2026), nên kênh ngắt lâu hơn thế thì có thể sót và báo `gap`.
5. Giấy chưa tải được thì thử lại mỗi lần đọc, khoảng một tuần rồi thôi. Link tệp của Zalo hết hạn sau khoảng hai tuần (đo 16/12/2026: tệp 8 ngày tuổi còn, 19 ngày đã mất).
6. Bước nhập đọc PDF và `bookings.json` ở `/srv/v7/zalo-giay` (chủ `v7zalokenh`, nhóm `aohanh`, 2750; file 640). OCR, ghép, ghi phí không đổi.

**Giới hạn giữ nguyên:** kênh chỉ chọn tin của hai nhóm đã khai; không model nào nhận tin hay giấy; bot không trả lời trong hai nhóm này. Đây là ngoại lệ của câu "bot không thu tin" ([`ZALO-THU-CHI-01`](../docs/decisions/zalo-thu-chi-01.md) mục 1).

**Phép thử.** `tools/zalo_bot/kenh/test-giay.js` (luật tách, tên tệp, chuyển hướng, tin mới, đọc lại, `gap`, thử lại, khởi động lại), `tests/test_zalo_insurance_import.py`, `tests/test_v7_insurance_watch.py`. Chạy tay ở PC 16/12/2026 trên bản đồng bộ tin thật, chỉ đếm: 19.526 tin chữ ra 544 cặp, không lệch cặp nào với `insurance_native.booking_pair`; 405/405 tệp PDF nhận đúng và đều có cỡ, MD5; ba giấy gần nhất tải về khớp MD5.

**Tiêu chí nghiệm thu.**

- [x] Trên `hao` ([nhật ký](../docs/deploys/2026-12-16-bao-hiem-zalo-chay-lai.md)): kênh 0.7.0 `online`; `status.json` có lần đọc lại không lỗi, không `gap`.
- [x] Giấy của mười ngày gần nhất có trong `/srv/v7/zalo-giay`, bước nhập đọc hết, `failed` 0; giấy đã có thì `known`.
- [x] Container `webdebit-zalo-web` dừng; máy canh `--dry-run` không có câu "Giấy bảo hiểm Zalo".
- [ ] Vài ngày ổn thì gỡ extension, native host và test của chúng khỏi repo.

**Hoàn tác.** Bỏ dòng `ZALO_KENH_GIAY` trong unit, khởi động lại kênh: bot như cũ, giấy thôi về. Quay lại Zalo Web cần một nick khác, không dùng chung nick với kênh.

## Câu hỏi đã chốt

Người dùng chốt cả bốn câu theo đề xuất (chat 19/11/2026, "Chốt theo đề xuất").

- **Q1 — Khách trả là ai?** Giấy ghi người mua bảo hiểm và người được bảo hiểm (5/16 giấy hai tên trùng nhau). **Chốt:** chuyến thuộc sổ nào thì sổ đó trả, không so tên, nên `hao` không nhận tên.
- **Q2 — Máy có được tự đổi loại Khác → Bảo hiểm khi bằng đúng số giấy, kể cả tháng khóa?** **Chốt:** có, như `MAY-PS-01`; tháng khóa thì máy mở, ghi, khóa lại. Số trên giấy là tổng có VAT, lẻ tới từng đồng, nên trùng ngẫu nhiên rất khó.
- **Q3 — Mở đường đẩy bản gọn và PDF từ máy có Zalo lên `hao`?** **Chốt:** đồng ý, làm như G5 (ssh, Task Scheduler 15 phút), cài theo runbook.
- **Q4 — Sau khi chuyển hẳn khỏi Sheet, web có tự ghi tiền theo giấy không?** **Chốt:** để sau; xét cùng `CHUYEN-HAN-01`, ngoài phạm vi spec này. **Chốt lại 8/12/2026:** có, theo [mục Q4](#q4-hao-tự-ghi-phí-bảo-hiểm-chốt-8122026).

## Câu hỏi mở

- (Agent hoặc reviewer ghi vào đây.)
