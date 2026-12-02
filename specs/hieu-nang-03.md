# Tải nhanh hơn sau mỗi lệnh ghi: chiếu Sheet không so lồng, bộ nhớ đọc theo từng sổ, tính sẵn Tổng quan (HIEU-NANG-03)

Trạng thái: ĐÃ CHỐT, ĐÃ TRIỂN KHAI trên `hao` 2/12/2026 ([nhật ký](../docs/deploys/2026-12-02-dau-theo-so.md)). Người dùng bỏ đóng băng cho phạm vi này lúc 21:55 ngày 1/12/2026 qua chat
([`DONG-BANG-01`](../docs/decisions/dong-bang-01.md), mục Ngoại lệ đã chốt). Cách làm do Claude chọn theo
[`CLAUDE-ALL-01`](../docs/decisions/claude-all-01.md). Phạm vi: tầng đọc của API và một hàm SQL chỉ đọc mới. Không đổi luật tiền, thân hàm SQL có sẵn, bảng, dữ liệu hay bố cục màn. Phần 3 (304) đã bỏ, lý do ở dưới.

Tiếp [HIEU-NANG-01](hieu-nang-01.md) (bộ nhớ đọc theo dấu dữ liệu), [HIEU-NANG-02](hieu-nang-02.md) (JIT) và SO-DOC-NHANH
(1/12/2026, `get_ledger` tính nợ tháng một lần).

## Người dùng và luồng

Từ 1/12/2026 mọi đầu vào sổ nợ do người gõ trên web ([`WEB-CHINH-01`](../docs/decisions/web-chinh-01.md)), nên lệnh ghi dày
hơn. Người nhập mở Sổ khách, Tổng quan, Việc cần làm nhiều lần trong ngày; trang tự đọc lại mỗi 60 giây. Màn hình không đổi gì:
chỉ nhanh hơn ở lượt đầu sau một lệnh ghi.

## Số đo trước khi làm

`hao` 1/12/2026 21:40–22:30, bản `fd27fa3`, chỉ đọc. Trình duyệt: `curl` qua Tailscale. Server: script chỉ đọc chạy dưới `v7app`
với môi trường của API.

| Đọc | Trúng bộ nhớ | Phải tính lại |
| --- | ---: | ---: |
| Sổ lớn (104, 79, 155), `?book=1` | 0,12–0,19 s | 0,79–0,96 s |
| Sổ lớn, đầy đủ (có phần chiếu) | 0,14–0,18 s | 0,92–2,03 s |
| Sổ thường (176) | 0,03–0,07 s | 0,22–0,25 s |
| `dashboard/debt`, `dashboard` | 0,06–0,07 s | 0,71–1,25 s |

Thân sổ lớn nhất 616 KB, nén còn 46 KB: mạng không phải chỗ chậm.

Phần chiếu của một sổ (đo từng phần, mỗi phần một lần):

| Sổ | `get_ledger` | Chiếu Sheet (`sheet_sync`) | Trong đó đọc DB | Chiếu đường bộ |
| --- | ---: | ---: | --- | ---: |
| 104 | 518 ms | 1.063 ms | `get_ledger` sổ khác 201 ms | 143 ms |
| 79 | 693 ms | 101 ms | | 559 ms (`get_ledger` sổ khác 492 ms) |
| 155 | 600 ms | 1.691 ms | `get_ledger` 2 sổ khác 631 ms | 4 ms |

`cProfile` sổ 155: `project_customer` gọi chuẩn hóa container 376.441 lần (so mọi dòng nguồn với mọi dòng sổ), chiếm khoảng
80% phần Python của phép chiếu.

## Nguyên nhân

1. **Chiếu Sheet so lồng.** `v7_sheet_queue.project_customer` chuẩn hóa container của mọi dòng sổ cho mỗi dòng nguồn.
2. **Một lệnh ghi xóa bộ nhớ của mọi sổ.** Dấu của HIEU-NANG-01 là một dấu cho cả schema: ghi ở sổ A (người hay máy 15 phút) thì
   lượt mở sổ B và Tổng quan kế tiếp tính lại từ đầu. Lấy dấu quét mọi dòng mọi bảng (67 ms đo 1/12, tăng theo dữ liệu).
3. **Phép chiếu đọc `get_ledger` sổ khác thẳng DB** (kiểm container ở sổ khác), không qua bộ nhớ.
4. **Tổng quan chỉ tính lại khi có người mở**, nên người mở đầu tiên sau mỗi lệnh ghi chờ 0,7–1,25 s.

## Đầu ra

### Phần 1: chiếu Sheet không so lồng

- `project_customer` nhóm dòng sổ theo khóa container một lần (giữ thứ tự), vòng ghép chỉ duyệt nhóm cùng container.
- `_container` nhớ kết quả theo giá trị và kiểu (`lru_cache(typed=True)`); ô không băm được thì tính thẳng.
- Kết quả trùng từng byte. Bằng chứng: trên `hao` 1/12/2026, chạy cả mã cũ lẫn mã mới cho 253/253 sổ, cùng bản sổ và cùng bản
  chụp: 253 khớp, 0 khác; tổng thời gian chiếu Sheet 36,2 s → 16,6 s; sổ 155: 1.741 → 811 ms (phần còn lại là đọc sổ khác,
  phần 2 xử lý).

### Phần 2: bộ nhớ đọc theo từng sổ, tính sẵn Tổng quan

- Hàm SQL chỉ đọc `sokhach.get_ledger_stamp(customer_id)` trả `{"as_of", "stamp"}`. `stamp` là md5 của (số dòng, tổng xmin)
  đúng các dòng mà `get_ledger` của sổ đó đọc, theo đúng đường `get_ledger` đọc (xem Hành vi), cộng catalog hàm/view/bảng
  của schema như `get_read_stamp`.
- `v7_read_cache.ReadCache`: `get_ledger` khóa theo dấu của sổ; bốn hàm còn lại (Tổng quan, ma trận, khách theo tháng) giữ dấu
  chung. Bản giữ không bị xóa khi dấu khác đổi: mỗi khóa (hàm, tham số) giữ một bản kèm dấu của nó, lượt đọc so dấu.
- Phép chiếu ở đường GET đọc `get_ledger` sổ khác qua bộ nhớ theo sổ. Bộ nhớ phần chiếu vẫn khóa theo dấu chung, vì phần chiếu
  đọc danh sách khách và chuyến của mọi sổ.
- Luồng nền tính sẵn `get_dashboard`, `get_dashboard_debt` qua bộ nhớ: 2 giây sau mỗi lệnh ghi của API (gom lệnh dồn dập), và mỗi
  60 giây nếu dấu chung đã đổi (máy khác ghi thẳng DB). Lượt nền và lượt của người dùng cùng khóa thì chỉ chạy một lần.
- DB chưa có hàm mới (release chạy trước migration): `get_ledger` dùng dấu chung như hôm nay, journal ghi một dòng.
- `POST /api/v7/presence` (chỉ giữ trong RAM, trang gửi gần mỗi giây khi có người mở) không bỏ dấu đọc, không đánh dấu hộp
  ngoại lệ, không đánh thức luồng tính sẵn. Thêm 2/12/2026 sau khi đo trên `hao`: 231 lượt presence trong 5 phút làm luồng nền
  không có 2 giây yên, Tổng quan phải chờ mốc 15 giây.

### Phần 3: 304 cho lượt tự đọc lại — BỎ

Đề xuất trong chat, bỏ sau khi đọc mã (Claude, 1/12/2026): `so-khach-v7-api.js` đã không dựng lại sổ khi thân không đổi
(so chữ JSON với bản đang hiện), thân sổ lớn nhất nén còn 46 KB, và trang vẫn phải `JSON.parse` thân đã giữ để chạy đúng các
nhánh lệnh đang chờ. 304 chỉ bớt truyền 46 KB và vài mili giây nén mỗi phút mỗi tab, mà thêm một đường mã ở luồng đọc sổ.

## Đối chiếu dữ liệu và code hiện có

- `get_ledger` đọc (trực tiếp và qua `_ledger_events`, `_fee_columns`, `_fee_lines`, `_vat_at`, `_trip_total`, `_trip_vat`,
  `_vat_exempt`, `_vat_exempt_legacy`, `_legacy_current`, các view `v_outstanding_month*`, `v_trip_current`, `v_charge_computed`,
  `v_vat_row_*`, `v_adjustment_current`, `v_receipt_line_active`, `v_offset_outgoing`): `customer`, `cutover`,
  `cutover_customer`, `cutover_month_check`, `opening_balance`, `trip`, `trip_info_rev`, `trip_price_rev`, `trip_fee_line`,
  `fee_type`, `legacy_row`, `legacy_trip_rev`, `adjustment`, `receipt`, `receipt_line`, `offset_pair`, `event`, `month_state`,
  `customer_vat`, `book_fee_column`. Tên sổ đối tác cấn trừ đọc từ `customer` của sổ khác.
- Khóa ngoại ghép (`trip_info_rev`, `receipt_line`, mọi `created_by_event`) buộc dòng con cùng khách với cha. `trip_price_rev`,
  `trip_fee_line`, `legacy_trip_rev`, `adjustment.reverses_adjustment_id`, `adjustment.legacy_row_id` không có ràng buộc đó; trên
  `hao` 1/12/2026 không dòng nào khác khách với cha, nhưng dấu vẫn lấy theo cha như `get_ledger` đọc, không dựa vào số đo này.
- Không hàm nào UPDATE hay DELETE `event`.
- Đo trên `hao` (chỉ đọc, câu thử cùng thân): dấu theo sổ 8–23 ms; dấu chung 67 ms.
- Phép chiếu đọc `list_customers`, `get_fee_types`, `list_sheet_trip_refs`, `list_legacy_trip_refs` và `get_ledger` sổ khác
  (`v7_api_sheet.other_book_checks`, `road_projection`).

## Nguồn quyết định

- Không đụng quyết định nghiệp vụ nào. Số dư vẫn đọc từ server, `no-store` giữ nguyên ([MO-SO-NHANH-01](mo-so-nhanh-01.md)).
- Migration chỉ thêm một hàm đọc; tự triển khai theo [`DEPLOY-CLAUDE-01`](../docs/decisions/deploy-claude-01.md).

## Hành vi và bất biến

- **Dấu theo sổ phải đổi khi `get_ledger` của sổ đổi.** Dòng tính vào dấu của sổ X:
  - `customer` dòng X (cả `version`); `id`, `name` của mọi sổ (tên đối tác cấn trừ);
  - theo `customer_id = X`: `trip`, `event`, `receipt`, `opening_balance`, `cutover_customer`, `cutover_month_check`,
    `month_state`, `customer_vat`, `book_fee_column`;
  - theo cha của X: `trip_info_rev`, `trip_price_rev` (chuyến của X), `legacy_trip_rev` (dòng sổ gốc của X), `trip_fee_line`
    (của X, chuyến của X hoặc dòng sổ gốc của X), `receipt_line` (của X hoặc phiếu của X), `adjustment` (của X hoặc đảo dòng của
    X), `legacy_row` (của X hoặc dòng mà điều chỉnh của X trỏ tới), `offset_pair` (X là nguồn hoặc đích);
  - cả bảng: `cutover`, `fee_type`;
  - catalog hàm, view, bảng của schema; ngày giờ VN (`as_of`).
- Đổi `get_ledger` hay hàm/view nó gọi mà đọc thêm bảng hay đường khác thì sửa `get_ledger_stamp` cùng lúc. Test tĩnh chặn trường
  hợp đọc thêm bảng chưa có trong dấu.
- Các bất biến của HIEU-NANG-01 giữ nguyên: lấy dấu trước và sau khi đọc, chỉ giữ khi trùng; lệnh ghi của API bỏ dấu dùng chung;
  lỗi không được giữ; mỗi lượt trả dict mới.
- Lượt nền tính sẵn không ghi gì, không giữ kết quả khi dấu đổi trong lúc tính, lỗi chỉ ghi journal một dòng.

## Tiêu chí nghiệm thu

- [x] Phần 1: `tests/test_sheet_queue.py` xanh; test mới: ô container khác dạng (khoảng trắng, chữ thường, mã ISO kèm chữ, số dạng
  khoa học) vẫn ghép đúng dòng; `True` và `1` không lẫn khóa; ô không băm được vẫn chạy.
- [x] Phần 1 trên `hao`: so mã cũ và mới 253/253 sổ trùng (đã làm 1/12/2026, số ở trên).
- [x] Phần 2, harness `tools/test_pg_v7_backend_read_stamp.py`: dấu sổ đứng yên khi chỉ đọc; đổi sau mỗi loại lệnh ghi lên sổ
  (phiếu thu, chuyến, giá, phụ phí, điều chỉnh và đảo, sửa/xóa dòng sổ gốc, khóa tháng, VAT, cột phụ phí, cấn trừ ở cả hai sổ,
  đổi tên loại phí, đổi tên sổ đối tác); không đổi khi ghi sổ khác không liên quan; quyền như `get_read_stamp`.
- [x] Phần 2, test tĩnh: mọi bảng `sokhach` mà `get_ledger` đọc (qua hàm và view) có trong thân `get_ledger_stamp`.
- [x] Phần 2, `tests/test_v7_read_cache.py`: `get_ledger` khóa theo dấu sổ; ghi sổ khác không làm trượt; dấu sổ đổi thì đọc lại;
  thiếu hàm dấu sổ thì dùng dấu chung; hàm khác giữ dấu chung; bản cũ không bị xóa hàng loạt; lượt nền tính sẵn chạy sau lệnh
  ghi, gom lệnh dồn dập, không chạy trùng.
- [x] `npm run check` xanh; `node scripts/check-secrets.js` sạch; `test_pg_v7_backend.py --migration-test` xanh.
- [x] Sau triển khai trên `hao`: đo lại bảng trên cùng cách, ghi vào nhật ký triển khai.

## Phạm vi agent

- Agent: claude (`CLAUDE-ALL-01`)
- Review: opus (đường đọc số dư cho mọi màn)
- Được sửa: spec này; `docs/decisions/dong-bang-01.md`, `docs/decisions.md`; `web/v7_sheet_queue.py`, `web/v7_read_cache.py`,
  `web/v7_api_sheet.py`, `web/v7_ledger_api.py`, `web/v7_api_tables.py`, `web/v7_read_warm.py` (mới);
  `tools/v7_backend_functions.sql`, `tools/migrations/2026-12-01-v7-dau-theo-so*.sql`, `tools/v7_post_deploy_check.sql`,
  `schema/v7_schema_current.pgsql` (sinh lại); test tương ứng; `docs/v7-deploy-runbook.md`; nhật ký trong `docs/deploys/`.
- Cấm: đổi thân hàm SQL có sẵn; giữ kết quả ở đường ghi hay máy; thêm phụ thuộc; giữ số dư ở trình duyệt ngoài bộ nhớ của trang.

## Hoàn tác

- Phần 1: revert PR.
- Phần 2: revert PR (API quay về dấu chung). DB: `DROP FUNCTION sokhach.get_ledger_stamp(bigint);` — không dữ liệu nào phụ
  thuộc; release mới khi đó tự dùng dấu chung.
