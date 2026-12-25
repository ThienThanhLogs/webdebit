# Sổ web cộng VAT

Trạng thái: ĐÃ CHỐT hướng làm theo [`VAT-SO-01`](../docs/decisions/vat-so-01.md) (Claude chọn theo ủy quyền của người
dùng, 30/11/2026), từ yêu cầu "sổ web cũng cộng VAT" khi chốt [`VAT-DEBIT-01`](../docs/decisions/vat-debit-01.md). Bước 1
(gom công thức, thiết kế điểm 2) đã code: migration `2026-11-30-v7-gom-no-chuyen.sql`, không đổi số. Bước 2 (VAT) đã code:
migration `2026-11-30-v7-vat-so.sql`. ĐÃ TRIỂN KHAI trên `hao` ngày 30/11/2026 (người dùng chốt trong chat, thay "sau ngày
1/12/2026"), hai bước cùng một đợt ([nhật ký](../docs/deploys/2026-11-30-vat-so.md)); chưa đặt VAT cho sổ nào.

Khác thiết kế ban đầu khi code: nợ chuyến = `_trip_amount` (trước thuế, giữ nguyên từ bước 1) + `_trip_vat`, gói trong
`_trip_total`; mốc lấy qua `_vat_at(sổ, tháng)` trong `LEFT JOIN LATERAL`. Lịch sử dùng loại có sẵn `customer_attr` (trường
`vat` trước → sau), không thêm loại sự kiện. `adjust_trip` so với Thành tiền đã gồm VAT; sửa theo ô đơn giá/phụ phí của lệnh
này (chỉ dùng ở tháng khóa, mà tháng khóa đã bị chặn) trả `INVALID_ADJUSTMENT` ở tháng có VAT. Ảnh chụp Lịch sử khi xóa chuyến
giữ số trước thuế. Việc cần làm vẫn tính trước số tạm khi sửa giá bằng phép không VAT; sổ đọc lại số máy chủ ngay sau đó.

**Sửa đổi VAT-SO-02 (30/11/2026, [quyết định](../docs/decisions/vat-so-02.md)), thay các đoạn dưới khi mâu thuẫn:** dòng
chuyến sổ gốc cũng chịu VAT; mọi số nợ đọc view `sokhach.v_charge_computed`, phép VAT chỉ ở `sokhach._row_vat`; khung đặt VAT
lấy số trước → sau từ `preview_customer_vat` (`GET /api/v7/books/vat/preview`), ghi rõ khoảng áp tới trước mốc kế tiếp,
tháng đang khóa và dòng đã có khoản đúng bằng 8% đơn giá (phải xác nhận, `confirm_typed`); tháng áp và mọi tháng trong
khoảng có dòng chuyến phải đang mở. Migration `2026-11-30-v7-vat-so-goc.sql` giữ mốc đã đặt, cộng VAT dòng sổ gốc ngay
khi áp và phân bổ lại phiếu chưa hủy của sổ có mốc trong cùng giao dịch. Tháng đang khóa, hoặc dòng còn khoản đúng bằng
8% đơn giá, thì cả lượt bị hủy. Có file `.rollback.sql` (cũng dừng nếu tháng đang khóa, rồi phân bổ lại theo số cũ).

Tiêu chí thêm (ca harness `VAT-SO.02`, `test-so-khach-v7-vat-browser.js`):

- [x] Dòng sổ gốc: VAT trên đơn giá và cả dòng (trừ Bảo hiểm), sửa giá thì VAT theo, xóa dòng thì mất cả hai, chưa giá
  thì trống.
- [x] Số xem trước bằng đúng số lệnh ghi; sổ, kỳ nợ và khách theo tháng cùng số; phiếu phân bổ lại theo nợ cũ trước.
- [x] Thiếu xác nhận tính hai lần hoặc có tháng khóa trong khoảng thì không ghi; mốc sau đè thì tháng sau không bị đổi.
- [x] Diễn tập trên bản sao DB `hao` trước migration; đối soát tổng mọi sổ trước/sau ([nhật ký](../docs/deploys/2026-11-30-vat-so-goc.md)).
- [ ] Người dùng đặt VAT cho sổ cần bật trên `hao` và xác nhận số.

**Sửa đổi VAT-SO-03 (23/12/2026, [quyết định](../docs/decisions/vat-so-03.md)), thay các đoạn dưới khi mâu thuẫn:** mỗi tháng một mức 8% hoặc 10% và một bộ khoản chịu VAT, xem [mục cuối](#tự-chọn-khoản-chịu-vat-vat-so-03).

## Người dùng và luồng

- **Người lập sổ** (kế toán công nợ): mở sổ khách → nút **VAT** trên thanh chuyến (trước 4/12/2026: menu Cài đặt) → chọn *VAT 8%*: `Không` / `Trên đơn giá` / `Trên cả
  chuyến (giá + phụ phí)`, kèm *Từ tháng* (mặc định tháng đang xem). Lưu thì Lịch sử ghi "Bật VAT 8% trên … từ tháng …,
  trước → sau". Tháng áp phải đang mở; tháng khóa thì báo "Mở khóa tháng MM/YYYY trước" như các thao tác tiền khác.
- **Trên bảng tháng**: chuyến của tháng có VAT có thêm cột `VAT` (chỉ đọc) trước `Thành tiền`; `Thành tiền` = trước thuế +
  VAT. Dòng Tổng tháng, Phát sinh, Còn nợ, tuổi nợ, nhắc nợ, Tổng quan, Bảng thu, Báo cáo tháng đều dùng số đã có VAT.
- **Debit note v4**: sổ có VAT thì cột VAT lấy theo sổ, ô chọn VAT trong hộp xuất bị khóa theo cài đặt sổ; ACCOUNT STATUS
  in lại được vì số sổ và chứng từ khớp nhau (bỏ khóa ở điểm 4 của `VAT-DEBIT-01`). Sổ không VAT giữ ô chọn như hiện nay.
- **Bị chặn**: đổi cài đặt cho tháng đã khóa; tắt VAT ở tháng đã có phiếu thu phân bổ thì vẫn cho (phân bổ lại theo nợ cũ
  trước như khi sửa giá), không chặn.

## Đầu ra

Sổ có bật VAT: nợ mỗi chuyến của các tháng từ *Áp từ tháng* = trước thuế + VAT 8% (tròn từng chuyến), mọi số tổng trên web
và debit note bằng nhau tới từng đồng; sổ không bật thì không đổi một đồng nào.

## Đối chiếu dữ liệu và code hiện có

- Nợ một chuyến web hiện **không lưu**, tính lúc đọc: `unit_price_vnd + coalesce(other_fee_vnd,0)` (chuyến chỉ phụ phí:
  `other_fee_vnd`) từ bản giá mới nhất `trip_price_rev`. Công thức này lặp **8 chỗ** trong
  `cong-no-web-handoff/tools/v7_backend_functions.sql` (`v_outstanding_month_raw`, `v_adjustment_current`, `get_ledger`
  `charges_vnd`, Tổng quan, báo cáo…), và ở model JS (`so-khach-v7-model.js`) cho số hiện trên màn.
- `other_fee_vnd` = tổng các dòng `trip_fee_line` (phụ phí nhiều loại, `PHU-PHI-01`).
- Dòng sổ gốc (`legacy_row`, `legacy_trip_rev`) và số dư đầu (`opening_balance`) là số chốt từ Sheet, đã là số cuối.
- Điều chỉnh (`adjustment`) là số tiền cuối do người nhập.
- Bảo hiểm theo giấy Zalo đã là **tổng có VAT** (`BAO-HIEM-ZALO-01`): tính VAT "trên cả chuyến" sẽ đánh thuế hai lần.
- Debit note v4 (`debit-note-v4.js`) đã có cột VAT, tròn từng dòng, cơ sở `price`/`row` (`VAT-DEBIT-01`): dùng lại phép
  tính, chỉ đổi nguồn lựa chọn.

## Thiết kế đề xuất

1. **Bảng mới `sokhach.customer_vat`** (`customer_id`, `from_month`, `base` ∈ {`none`,`price`,`row`}, `rate_pct` = 8,
   `created_by_event`): mỗi dòng là một mốc; tháng M dùng mốc có `from_month` lớn nhất ≤ M. Không lưu VAT từng chuyến: tính
   lúc đọc như nợ chuyến hiện nay, nên sửa giá/phụ phí thì VAT tự theo.
2. **Một hàm SQL duy nhất** `sokhach._trip_amount(unit, other_fee, container, base, rate)` trả nợ chuyến đã gồm VAT;
   thay cả 8 chỗ lặp công thức bằng hàm này (một PR riêng trước, không đổi số — harness so tổng trước/sau bằng nhau), rồi
   PR VAT chỉ đổi thân hàm và nối `customer_vat`.
3. **Phép tính**: `price` → VAT = tròn(8% × đơn giá); `row` → tròn(8% × (đơn giá + phụ phí)), trừ phụ phí loại đã gồm VAT
   (Bảo hiểm, câu 4). Chuyến chưa có giá (đơn giá NULL): không có nợ, không có VAT (NULL không phải 0). Tròn nửa lên
   tới đồng, số âm đối xứng — giống debit note.
4. **Không áp VAT** cho: số dư đầu, dòng sổ gốc, điều chỉnh, phiếu thu, cấn trừ.
5. **Lệnh ghi** `set_customer_vat(customer_id, from_month, base, expected_version, idempotency_key)`: kiểm tháng mở,
   tăng `customer.version`, ghi event (trước → sau), rồi phân bổ lại các phiếu chưa hủy theo nợ cũ trước (như sửa giá).
6. **API/GET**: `get_ledger` trả thêm `vat` mỗi tháng và `vat_vnd` mỗi chuyến; debit note đọc từ đó.

## Nguồn quyết định

- [`VAT-DEBIT-01`](../docs/decisions/vat-debit-01.md) (VAT trên debit note, tròn từng dòng); [`V7-SO`](../docs/decisions/v7-so.md)
  và [khóa tháng 24/10/2026](../docs/decisions/khoa-thang-2026-10-24.md) (tháng khóa, Lịch sử, phân bổ lại);
  [`WEB-CHINH-01`](../docs/decisions/web-chinh-01.md) (từ 1/12 web là nơi nhập chính).
- CÒN MỞ: toàn bộ mục [Các câu đã chốt](#các-câu-đã-chốt-vat-so-01).

## Hành vi và bất biến

- VND nguyên; VAT là BigInt/bigint, không số thực. NULL không phải 0.
- Sổ không có dòng `customer_vat` → mọi số y như trước (harness so toàn DB bản sao trước/sau: bằng nhau tới từng đồng).
- Tổng tháng = tổng nợ chuyến (đã gồm VAT) + điều chỉnh; Còn nợ = mọi phát sinh − thu; phân bổ nợ cũ trước giữ nguyên.
- Debit note của sổ có VAT: Total = Phát sinh của tháng trên sổ (phép 5–6 lại chạy).
- Đổi cài đặt VAT chỉ cho tháng mở; có ghi Lịch sử; không sửa ngầm tháng khóa.

## Tiêu chí nghiệm thu

- [ ] Harness PostgreSQL (`tools/test_pg_*.py`): ca `price`, `row`, chuyến chỉ phụ phí, chuyến chưa giá, số lẻ tròn
  (8% của 60000007 là 4800000,56, tròn 4800001), mốc đổi giữa năm, tắt VAT, tháng khóa trả `MONTH_LOCKED`, phân bổ lại phiếu sau khi bật.
- [ ] Harness: sổ không VAT trên bản sao DB `hao` cho tổng khách, từng tháng, tuổi nợ y như trước PR.
- [ ] Unit JS: model hiện cột VAT và Thành tiền đúng; debit note lấy VAT theo sổ, ACCOUNT STATUS khớp.
- [ ] Trình duyệt: Cài đặt sổ bật VAT, bảng có cột VAT, tổng đổi, Lịch sử có câu; bàn phím, bấm lặp, tháng khóa.
- [ ] Diễn tập trên bản sao (giờ giả) trước khi chạy migration trên `hao`; đối soát tổng khách trước/sau.
- [ ] Người dùng bật VAT cho một sổ thật trên bản thử và xác nhận số.

## Phạm vi agent

- Agent: claude (`CLAUDE-ALL-01`)
- Review: opus (ghi tiền, phân bổ)
- Được sửa: `cong-no-web-handoff/tools/v7_backend_functions.sql`, migration mới trong `cong-no-web-handoff/tools/migrations/`,
  `specs/v7-backend/schema-draft.sql`, API Python của sổ, `so-khach-v7-model.js`, `so-khach-v7*.js` (Cài đặt sổ, bảng),
  `debit-note-v4.js`, `so-khach-v7-debit-ui.js`, test tương ứng, `docs/decisions/`.
- Ngân sách diff: PR 1 (gom công thức) ~150 dòng; PR 2 (VAT) ~500 dòng.
- Cấm: ghi schema `tien` (`SO-TIEN-01`); áp VAT ngược vào tháng khóa hay số dư đầu; đổi Sheet.

## Hoàn tác

Xóa các dòng `customer_vat` (hoặc thêm mốc `none`) đưa số về như cũ vì VAT không lưu theo chuyến; revert PR; migration có
file `.rollback.sql` bỏ bảng và hàm.

## Các câu đã chốt (VAT-SO-01)

1. Theo từng sổ, mặc định tắt.
2. Mỗi sổ chọn `Trên đơn giá` (mặc định) hoặc `Trên cả chuyến`.
3. Chỉ từ tháng đang mở; tháng khóa phải mở khóa trước.
4. Bảo hiểm không chịu VAT khi tính trên cả chuyến; loại khác chịu.
5. Không tự đối soát tháng cũ khi bật (giả định chưa kiểm: chưa rõ khách nào đã trả số có VAT).
6. Cố định 8%; DB lưu `rate_pct` để đổi sau.
7. Báo cáo chỉ dùng số đã gồm VAT; cột VAT riêng chỉ ở bảng tháng của sổ và debit note.

## Tự chọn khoản chịu VAT (VAT-SO-03)

ĐÃ CHỐT và ĐÃ TRIỂN KHAI 23/12/2026 ([nhật ký](../docs/deploys/2026-12-23-vat-tung-khoan.md)); người dùng đã xem bản chạy ở máy và đồng ý đưa lên web (chat 23/12/2026, [`GIAO-DIEN-CHO-DUYET-01`](../docs/decisions/giao-dien-cho-duyet-01.md)).

**Vấn đề.** Hộp cũ bắt chọn tháng rồi chọn một trong ba cách tính; không đặt được khoản nào chịu VAT, khoản nào không; mức 8% viết cứng, mà mức này chỉ tới hết 31/12/2026. Lịch sử từ 30/11 tới 23/12/2026 (chỉ đọc, chỉ đếm): 26 lần đặt trên 8 sổ, 11 lần cho tháng cũ, nhiều lần đổi qua lại trong vài phút.

**Màn**

- Bảng khoản × tháng, mỗi ô là có hay không. Bấm hoặc kéo qua ô để đổi, như Excel. Bấm tên khoản là cả hàng, bấm tên tháng là cả chuyến của tháng đó.
- Mỗi tháng một cột có vạch dọc hai bên, năm ghi ở hàng trên, vạch đậm giữa hai năm và trước cột "Về sau" (từ tháng liền sau tháng hiện tại trở đi). Mở ở tháng đang xem.
- Hàng đầu là mức VAT, 8% hoặc 10%. Kéo ở hàng này chỉ đổi mức, kéo ở các khoản không đụng mức.
- Không có số tiền trong hộp (người dùng bỏ 23/12/2026); số mới thấy ở sổ ngay sau khi lưu. Tên cột VAT của bảng chuyến ghi mức của tháng đang xem.
- Bảo hiểm và Cước tàu trả hộ luôn có hàng khi sổ có khoản đó, mặc định không tích.

**Dữ liệu.** `sokhach.customer_vat` thêm `tax_price`, `tax_other`, `tax_except`; `base` nhận thêm `custom`. Mốc cũ không sửa, view `v_vat_mark` suy ra bộ khoản của ba cách cũ. Bộ trùng một cách cũ thì ghi bằng tên cách đó. `except` là các loại ngược với `other` (phụ phí nói chung), nên loại thêm sau này và tiền không tách được loại đều theo `other`.

**API**

- `GET /api/v7/books/vat/preview?customer=&settings=`: `settings` là mảng JSON, được rỗng. Trả danh sách khoản của sổ, số chuyến nghi có VAT gõ tay, phần nợ đổi.
- `POST /api/v7/books/vat`: `settings` gồm `{month, onward, rate_pct, price, other, except}`; `onward` là từ tháng đó trở đi, đè mọi mốc sau. `confirm_typed` như trước.
- `GET` sổ: mỗi mốc trong `vat` có thêm `rate_pct, price, other, except`; thêm `vat_exempt` là mã hai loại mặc định không chịu VAT.
- Lịch sử: `vat.ranges` trước và sau, mỗi khoảng tháng một bộ. Sự kiện cũ vẫn đọc được.

**Tiêu chí**

- [x] Migration không đổi một đồng: so từng dòng trước và sau trong cùng giao dịch, lệch thì hủy cả lượt (`VAT_AMOUNT_CHANGED`). Áp hai lần, lùi, áp lại đều đúng.
- [x] 40 bộ ngẫu nhiên trên 16 dòng, 5 tháng khớp phép tính viết riêng trong test (ca `VAT-SO.04`).
- [x] Đặt một tháng không đổi tháng khác; "Về sau" đè các mốc sau; bộ không đổi gì thì `NO_CHANGE`.
- [x] Chưa xác nhận khoản đúng bằng 8% hay 10% đơn giá thì không ghi.
- [x] Phiếu thu phân bổ lại theo nợ cũ trước trong cùng lệnh.
- [x] Trình duyệt với máy chủ giả: kéo ô, mức 10%, bàn phím, nháp, mất mạng, debit note theo sổ (`test-so-khach-v7-vat-browser.js`).
- [x] Diễn tập trên bản sao DB `hao` ngày 23/12/2026 (chỉ đếm): 260 sổ, nội dung sổ trước và sau migration trùng hoàn toàn, lùi rồi áp lại cũng trùng; đặt thử bộ ngẫu nhiên trên 30 sổ, tính lại riêng 3.392 dòng, không dòng nào lệch; 8 sổ đang có VAT chuyển 10% từ 1/2027 thì nợ tới nay không đổi. Cùng ngày, chạy API thật và màn thật trên bản sao: mở hộp ở 43 sổ, không lỗi; lưu 10% từ 1/2027 trên 8 sổ đó, đọc lại đúng, nợ không đổi.
- [ ] Người dùng xem ở máy và đồng ý.

## Bỏ VAT của riêng một chuyến (VAT-MOT-CHUYEN-01)

[Quyết định](../docs/decisions/vat-mot-chuyen-01.md) 25/12/2026. **Vấn đề.** Trong một tháng có VAT, có container khách trả riêng, không lấy hóa đơn, nên không tính VAT. Hộp VAT đặt theo cả tháng, không tách được một chuyến.

**Màn.** Chuột phải ở ô VAT hoặc menu ⋯ của dòng: "Không tính VAT chuyến này", bấm lại là "Tính lại VAT chuyến này". Ô VAT ghi "Không VAT" chữ mờ. Không có mục này ở tháng không VAT, chuyến chờ kiểm, và khi máy chủ chưa có phần này. Ghi nền như sửa đơn giá; bị từ chối thì ô về số cũ kèm câu báo.

Ví dụ: chuyến có đơn giá 100 phần, VAT 8% thì Thành tiền 108 phần. Bỏ VAT thì Thành tiền còn 100, nợ của sổ giảm đúng 8.

**Dữ liệu.** Bảng chỉ thêm `sokhach.vat_skip_rev` (chuyến web hoặc dòng sổ gốc, `skip`, sự kiện); dòng mới nhất có hiệu lực. `_vat_skip` là một chỗ đọc, dùng trong `_trip_vat`, `v_charge_computed`, `_vat_by_set`. Chuyến bỏ VAT có VAT bằng 0; chưa có giá thì vẫn NULL.

**API.** `POST /api/v7/trips/vat` với `{target: {trip_id} | {legacy_row_id}, skip: true | false}`, gọi `set_row_vat`. `GET` sổ thêm `vat_skip` cho mỗi chuyến và dòng sổ gốc. Tháng không VAT trả `VAT_NOT_SET`; không đổi gì trả `NO_CHANGE`. Lịch sử là `trip_edit` hoặc `legacy_edit` với `field` là `vat_vnd`.

**Tiêu chí**

- [x] Migration không đổi một đồng (`VAT_AMOUNT_CHANGED`); áp hai lần, lùi, áp lại đều đúng.
- [x] Nợ giảm đúng số VAT của chuyến, dòng khác không đổi, phiếu thu phân bổ lại trong cùng lệnh; sửa giá, phụ phí, mức VAT sau đó vẫn không có VAT; 24 lượt bật tắt ngẫu nhiên khớp phép tính viết riêng (ca `VAT-SO.05`).
- [x] Người dùng đồng ý bản chạy ở máy (chat 25/12/2026).
- [x] Trình duyệt với máy chủ giả: chuột phải, menu ⋯, tính lại, dòng sổ gốc, tháng không VAT, máy chủ từ chối, Lịch sử, debit note (`test-so-khach-v7-vat-mot-chuyen-browser.js`).
- [x] Phiên riêng review phần tính tiền (25/12/2026): không thấy sai tổng.
- [x] Người dùng xem câu báo khi bấm bỏ VAT lúc còn thao tác chưa rõ kết quả và đồng ý (chat 25/12/2026).
