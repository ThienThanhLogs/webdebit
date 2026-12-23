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

## Hộp VAT 8% (sửa 23/12/2026)

ĐỀ XUẤT, chờ người dùng xem ở máy ([`GIAO-DIEN-CHO-DUYET-01`](../docs/decisions/giao-dien-cho-duyet-01.md)). Người dùng 23/12/2026, chat: "i think this VAT function UX Ui is not well designed". Chỉ đổi màn; phép VAT, API, DB và điều kiện ghi giữ nguyên.

Lịch sử thao tác từ 30/11 tới 23/12/2026 (chỉ đọc, chỉ đếm): 26 lần đặt VAT trên 8 sổ; 11 lần đặt cho tháng cũ; nhiều lần đổi qua lại rồi trả về trong vài phút (có sổ Không → Trên đơn giá → Không trong cùng một phút), vì phải chọn từng cách mới thấy số.

| Người dùng cần biết | Trước | Sau |
| --- | --- | --- |
| Cách tính nào ra bao nhiêu | chọn từng cách, đọc một dòng "VAT … → …" | ba cách hiện tiền VAT cùng lúc |
| Đổi những tháng nào | câu giải thích, chỉ hiện sau khi chọn cách tính | ngay cạnh ô tháng: "Từ tháng 6/2026 đến hết 11/2026" |
| Sổ đã đặt gì ở tháng khác | không thấy | danh sách tháng nhóm theo cách đang tính |
| Mở ở tháng nào | luôn là tháng hiện tại | tháng đang xem, như chữ trên nút VAT |
| Còn nợ đổi ra sao | dòng chữ giữa hộp | trước → sau cạnh nút Lưu, không cuộn mất |
| Lưu xong | hộp đóng, không báo gì | câu báo nói cách tính và khoảng tháng vừa lưu |

- Số chuyến web và dòng sổ gốc gộp thành một cột "Chuyến" trong danh sách tháng; danh sách chỉ hiện khi số đổi không nằm gọn trong tháng đang chọn.
- Ba ngoại lệ (số dư đầu, điều chỉnh, phiếu thu không chịu VAT) không còn ghi trong hộp; vẫn là luật ở trên.
- Hộp dùng khung chung `CongNoModal`; mở hộp thì sổ tạm ngưng tự cập nhật để số trước → sau không cũ đi.
- [ ] Người dùng tự đi hết luồng trên bản thử và đồng ý.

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

## Tự chọn khoản chịu VAT (ĐỀ XUẤT 23/12/2026, chưa có máy chủ)

Người dùng chê hộp trước: chọn tháng khó dùng, và không tự đặt được khoản nào chịu VAT, khoản nào không. Bản bấm thử (dữ liệu giả) thay ba cách tính bằng danh sách khoản. Phần này thay mục "Hộp VAT 8%" ở trên nếu được chốt.

- **Bố cục (người dùng chọn 23/12/2026):** bảng khoản × tháng, bấm hoặc kéo qua ô để tính VAT như Excel, không còn bước chọn tháng. Kiểu khung bên phải đã bỏ. Mỗi ô chỉ là có hay không, không ghi tiền. Chân hộp chỉ có nút Lưu: hai số VAT và Còn nợ, trước → sau, người dùng bảo bỏ 23/12/2026; số mới thấy ở sổ ngay sau khi lưu.
- **Tháng:** mỗi tháng một cột có vạch dọc hai bên, năm ghi ở hàng trên, vạch đậm giữa hai năm và trước cột "Về sau" (các tháng sau tháng hiện tại). Chỉ ô được bấm mới đổi. Bấm tên khoản là cả hàng, bấm tên tháng là cả chuyến của tháng đó.
- **Mức VAT:** hàng đầu của bảng, mỗi tháng 8% hoặc 10%, bấm hoặc kéo để đổi, riêng với các ô khoản. Người dùng hỏi 23/12/2026 cho trường hợp VAT tăng năm sau. Mức 8% theo Nghị quyết 204/2025/QH15 chỉ tới hết 31/12/2026; tới 14/12/2026 chưa thấy văn bản gia hạn. Đặt "Về sau" thành 10% là từ tháng 1/2027; tháng cũ giữ 8%. Tên cột VAT của bảng chuyến ghi mức của tháng đang xem. Thay điểm 6 của `VAT-SO-01` nếu được chốt.
- **Khoản chịu VAT:** Đơn giá, từng loại phụ phí có trong sổ, và một dòng cho loại phí thêm sau này.
- **Bảo hiểm và Cước tàu trả hộ:** đổi từ luật cứng thành mặc định. Luôn có trong danh sách, mặc định không tích, ghi lý do cạnh tên; người dùng tích được. Đổi điểm 4 của `VAT-SO-01` và điểm 1 của `CUOC-TAU-TRA-HO-01`, nên cần người dùng chốt trước khi sửa phép tính.
- **Các sổ đang có VAT:** chuyển đúng cách tính cũ sang bộ khoản tương ứng, nợ không đổi một đồng; đối soát tổng từng sổ trước và sau.

Còn phải làm khi được chốt: SQL và migration (một phép tính cho chuyến web lẫn dòng sổ gốc; `customer_vat.rate_pct` đã có, lệnh lưu đang ghi cứng 8), mức 8 viết cứng ở `so-khach-v7-phi-model.js`, `debit-note-v4.js`, API xem trước và lưu, cột VAT, giấy báo nợ, câu Lịch sử, bot Hỏi đáp, bộ test trình duyệt của hộp VAT và harness PostgreSQL. Phần phụ phí của dòng sổ gốc không tách được theo loại thì theo dòng "loại phí thêm sau này".
