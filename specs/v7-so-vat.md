# Sổ web cộng VAT

Trạng thái: ĐỀ XUẤT (Claude, 30/11/2026). Người dùng muốn sổ web cũng cộng VAT (chat 29/11/2026, khi chốt
[`VAT-DEBIT-01`](../docs/decisions/vat-debit-01.md)). Đây là đổi quy tắc tiền: chưa code cho tới khi người dùng trả lời
mục [Câu hỏi cần chốt](#câu-hỏi-cần-chốt) và bỏ đóng băng ([`DONG-BANG-01`](../docs/decisions/dong-bang-01.md)) cho việc này.

## Người dùng và luồng

- **Người lập sổ** (kế toán công nợ): mở sổ khách → menu Cài đặt → chọn *VAT 8%*: `Không` / `Trên đơn giá` / `Trên cả
  chuyến (giá + phụ phí)`, kèm *Áp từ tháng* (mặc định tháng đang mở). Lưu thì Lịch sử ghi "Bật VAT 8% trên … từ tháng …,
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
   (Bảo hiểm — xem câu 4). Chuyến chưa có giá (đơn giá NULL): không có nợ, không có VAT (NULL không phải 0). Tròn nửa lên
   tới đồng, số âm đối xứng — giống debit note.
4. **Không áp VAT** cho: số dư đầu, dòng sổ gốc, điều chỉnh, phiếu thu, cấn trừ.
5. **Lệnh ghi** `set_customer_vat(customer_id, from_month, base, expected_version, idempotency_key)`: kiểm tháng mở,
   tăng `customer.version`, ghi event (trước → sau), rồi phân bổ lại các phiếu chưa hủy theo nợ cũ trước (như sửa giá).
6. **API/GET**: `get_ledger` trả thêm `vat` mỗi tháng và `vat_vnd` mỗi chuyến; debit note đọc từ đó.

## Nguồn quyết định

- [`VAT-DEBIT-01`](../docs/decisions/vat-debit-01.md) (VAT trên debit note, tròn từng dòng); [`V7-SO`](../docs/decisions/v7-so.md)
  và [khóa tháng 24/10/2026](../docs/decisions/khoa-thang-2026-10-24.md) (tháng khóa, Lịch sử, phân bổ lại);
  [`WEB-CHINH-01`](../docs/decisions/web-chinh-01.md) (từ 1/12 web là nơi nhập chính).
- CÒN MỞ: toàn bộ mục [Câu hỏi cần chốt](#câu-hỏi-cần-chốt).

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

## Câu hỏi cần chốt

1. **Khách nào chịu VAT?** Theo từng sổ (bật/tắt ở Cài đặt sổ, đề xuất) hay mọi khách?
2. **Cơ sở tính**: mỗi sổ chọn `Trên đơn giá` hay `Trên cả chuyến`, hay một cách chung cho mọi sổ?
3. **Từ tháng nào?** Chỉ từ tháng đang mở trở đi (đề xuất), hay được áp cả tháng cũ (phải mở khóa tháng đó trước)?
4. **Phụ phí đã gồm VAT** (Bảo hiểm theo giấy, có thể cả loại khác): loại trừ khỏi cơ sở `Trên cả chuyến`? Loại nào?
5. **Khách đang trả tiền có VAT** chưa? Nếu đã trả số có VAT mà sổ chưa cộng, các sổ đó đang dư thu — có cần đối soát/điều
   chỉnh tháng cũ khi bật không?
6. **Mức thuế** cố định 8% hay cần chọn (8%/10%)? Đề xuất lưu `rate_pct` nhưng màn chỉ cho 8% tới khi cần.
7. **Báo cáo** (Tổng quan, Bảng thu, Báo cáo tháng) cần tách số trước thuế / VAT không, hay chỉ số đã gồm VAT?
