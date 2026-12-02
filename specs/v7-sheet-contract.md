# V7: hợp đồng đọc Sheet ↔ web (giai đoạn 1)

Trạng thái: giai đoạn 1 **ĐÃ TRIỂN KHAI trên `hao` và CHAU_HAO 29/10/2026** (người dùng cho làm cả A, B, C trong chat; [nhật ký](../docs/deploys/2026-10-29-sheet-contract.md)). Đề xuất ban đầu của Claude cùng ngày, theo yêu cầu đề xuất kiến trúc nối CHAU_HAO với web. Nguồn đơn giá đã chốt ở [`GIA-NGUON-01`](../docs/decisions/gia-nguon-01.md). Giai đoạn 2a (đọc `CONT_NGUON`) **ĐÃ TRIỂN KHAI trên `hao` 30/10/2026** sau khi đối chiếu hai bản chụp giống hệt phần READY ([nhật ký](../docs/deploys/2026-10-30-cont-nguon.md)). Giai đoạn 2b (đọc thẳng file booking): code merge 2/12/2026 (ThienThanhLogs/webdebit#751); **nguồn mặc định từ 2/12/2026** sau khi đối chiếu hai nguồn giống hệt ([nhật ký](../docs/deploys/2026-12-02-nguon-booking.md)) ([mục 2b](#giai-đoạn-2b-đọc-thẳng-file-booking-của-đối-tác-2122026)). Giai đoạn 3 chỉ là hướng.

## Bối cảnh: CHAU_HAO đang chạy thế nào (đọc 29/10/2026, chỉ đọc)

Bộ lập bill CHAU_HAO là chuỗi công thức `LET`/`REDUCE`/`IMPORTRANGE`, không có bước lưu giữa:

```
File booking của đối tác (tab "THÁNG mm/yyyy") ─IMPORTRANGE─► BOOKING_DATA ─┐
DANH_MUC_KHACH (chuẩn hóa tên chủ hàng) ───────────────────────────────────┤
File PS (tab "CHI PHI PS THANG n", 3 kiểu cột) ─IMPORTRANGE─► PS_DATA ─────┼─► CONT_MASTER (1 dòng / cont|ngày đóng)
NHAP_GIA, GIA_WECHAT (đơn giá cho bill) ───────────────────────────────────┤      ├─► WEBDEBIT_EXPORT
BILL_DA_GUI (bill đã chốt, Apps Script ghi) ───────────────────────────────┘      └─► LOC_CONT → DEBIT NOTE, CI_DATA, các tab soát
```

`CAU_HINH` giữ ID hai file nguồn và danh sách tab theo tháng; thêm tháng mới thì thêm một dòng ở đó.

Web chỉ đọc, qua ba runner trên `hao` (mỗi 15 phút và khi bấm "↻ Làm mới"):

| Runner | File | Tab / dải | Kiểm cấu trúc |
|---|---|---|---|
| đồng bộ chuyến (`sheet_sync_runner.py`) | CHAU_HAO | `WEBDEBIT_EXPORT!A1:E`, `BOOKING_DATA!A1:O`, `WEB_GHEP_KHACH!A1:F` (trước 29/10: `REVIEW_KHACH_2026-10-24`) | So nguyên dòng tiêu đề, lệch thì dừng |
| bảng PS (`v7_ps_snapshot.py`) | CHAU_HAO | `CONT_MASTER!A2:AC`, tab ghép khách | Tìm cột theo tên |
| giá (`v7_price_snapshot.py`) | sổ gốc | mọi tab khách | Theo cấu trúc tab khách |

## Vấn đề giai đoạn 1 xử lý

1. **Runner đồng bộ chuyến trên `hao` chạy bản cài tay ở `/opt/webdebit-sheet-sync`**, không theo release. Bản `webdebit_export_connector.py` ở đó dừng ở 24/10. Nó thiếu phần phân loại sầu riêng cảng/bộ từ cột Tên hàng (#123) và chỉ đọc `BOOKING_DATA` tới cột K, nên tính năng đó chưa chạy thật. Sửa code đồng bộ trong repo cũng không tự lên `hao`.
2. **Tab ghép tên khách mang tên như tab tạm** (`REVIEW_KHACH_2026-10-24`). Người dọn Sheet dễ xóa hoặc đổi tên, làm cả đồng bộ chuyến lẫn bảng PS hỏng.
3. **Không có gì trên Sheet báo cho người sửa biết tab hoặc cột nào web đang đọc.** Chèn cột vào `WEBDEBIT_EXPORT`, đổi chữ tiêu đề `BOOKING_DATA` hay `CONT_MASTER` thì runner dừng (đúng thiết kế), nhưng người sửa Sheet không biết vì sao.

## Thay đổi

**A. Runner đồng bộ chạy từ release** (code + `hao`, không đụng Sheet)

- Đổi `webdebit-sheet-sync.service` sang `WorkingDirectory`/`ExecStart` trong `/srv/v7/auto-releases/current/cong-no-web-handoff/tools/`, như hai runner kia. Giữ `/opt/webdebit-sheet-sync` một tuần để quay lại, rồi xóa.
- Sau khi đổi, kiểm lượt đồng bộ đọc đủ 15 cột `BOOKING_DATA`. Đếm chuyến sầu riêng có `durian_type` ≠ NULL trong bản chụp, chỉ ghi số đếm vào nhật ký.
- Ghi bước này vào runbook mục đồng bộ Sheet, nhật ký trong `docs/deploys/`.

**B. Đổi tên tab ghép khách** (code + Sheet, cần người dùng cho phép ghi Sheet)

- Code đọc `WEB_GHEP_KHACH`; nếu không có thì đọc tên cũ `REVIEW_KHACH_2026-10-24` và ghi cảnh báo vào log runner. Merge và deploy code trước, rồi mới đổi tên trên Sheet, nên không có lúc nào runner hỏng.
- Đổi tên tab trên Sheet (giữ nguyên `sheetId`, dữ liệu, dòng tiêu đề). Sau một lượt đồng bộ đạt thì bỏ đường đọc tên cũ ở PR sau.

**C. Đánh dấu các chỗ web đọc trên Sheet** (Sheet, cần người dùng cho phép)

- Thêm vùng bảo vệ **chỉ cảnh báo** (`warningOnly`, không chặn ai) lên dòng tiêu đề của `WEBDEBIT_EXPORT`, `CONT_MASTER` (dòng 1–2) và `WEB_GHEP_KHACH`. Khi làm: `BOOKING_DATA` đã khóa cứng cả tab nên không thêm; `WEB_GHEP_KHACH` chỉ khóa dòng 1 vì người nhập điền cột F hằng ngày. Lời nhắn: "Web đọc dòng/tab này theo tên cột. Đổi tiêu đề hoặc chèn cột thì đồng bộ lên web dừng. Hỏi trước khi sửa."
- Không đổi công thức, không thêm tab khác.

## Ngoài phạm vi giai đoạn 1

- Không đổi nguồn đơn giá ([`GIA-NGUON-01`](../docs/decisions/gia-nguon-01.md)): web vẫn lấy giá từ sổ gốc.
- Không đụng chuỗi `IMPORTRANGE`, Apps Script menu BILL, các tab in bill và tab soát.
- Không đổi luật tiền, không migration.

## Tiêu chí xong

- `webdebit-sheet-sync.service` chạy từ release; lượt đầu `success`, số dòng bằng lượt trước ±0 chuyến mới. `BOOKING_DATA` đọc tới cột O; có `durian_type` trên chuyến sầu riêng có Tên hàng nhận ra.
- Tab `WEB_GHEP_KHACH` tồn tại, tên cũ không còn. Hai runner CHAU_HAO đọc được, log không còn cảnh báo tên cũ.
- Bốn vùng cảnh báo có trên Sheet, đọc lại qua API thấy `warningOnly: true`.
- `npm run check` xanh, test mới cho đường đọc tên tab (tên mới, tên cũ, không có tab nào → lỗi rõ).

## Giai đoạn 2a: đọc một bảng trung tâm `CONT_NGUON` (30/10/2026)

**Bối cảnh:** ngày 30/10/2026 phía giữ file CHAU_HAO (một phiên AI khác do người dùng giao, không phải bên thứ ba) đề xuất tái cấu trúc tầng nhập và dựng tab `CONT_NGUON`: một dòng một lần đóng cont, khóa `cont|ngày đóng`, tiêu đề ở dòng 1, có Booking, Chủ hàng (chuẩn/gốc), Shipper, Hãng tàu, Kho, Cảng đến, Tên hàng, Mặt hàng, Bảo hiểm, Loại (`BIỂN`/`BỘ`), Tab nguồn, Dòng nguồn, Cờ lỗi. Tab `DOI_CHIEU_NGUON` của họ đối chiếu với `BOOKING_DATA`: 5.576 dòng, 11 tab, 0 lệch. Web trả lời (trong chat, cùng ngày): giữ nguyên các tab đang đọc cho tới khi web đổi nguồn và báo lại; lỗi dữ liệu chỉ gắn cờ, sửa ở file booking gốc; không archive hay dọn chuỗi lập bill vì web đã có debit note ([`DEBIT-NOTE-01`](../docs/decisions/debit-note-01.md)).

**Vì sao đổi:** đường cũ ghép `WEBDEBIT_EXPORT` với `BOOKING_DATA` bằng đúng 5 trường (cont, ngày, hãng tàu, nơi đi, nơi đến); lệch một khoảng trắng hay một tên cảng là mất booking và chủ hàng. Một tab, đọc theo tên cột, bỏ được phép ghép đó và hai tab sẽ bị xóa.

**Thay đổi code (PR này):**
- `webdebit_export_connector.read_source` / `parse_source_values`: đọc `CONT_NGUON!A1:Z`, tìm 14 cột theo tên tiêu đề (thêm hoặc đảo cột không sao, đổi chữ tiêu đề thì dừng với `CONT_NGUON header mismatch`). Luật trạng thái **giữ y đường cũ**: `INVALID` khi thiếu cont/ngày/hãng/nơi đi/nơi đến, `DUPLICATE` khi trùng cont + ngày, `NO_CUSTOMER` khi trống chủ hàng chuẩn. Cờ lỗi của Sheet giữ nguyên văn ở `source_flag`, không đổi trạng thái. Chỉ lấy `Loại = BIỂN`. Chuyến bộ đi đường riêng từ 3/11/2026: tab `CONT_BO` vào `road.json`, sổ chọn theo tab khách trên Sheet ([`NGUON-CHUYEN-01`](../docs/decisions/nguon-chuyen-01.md), [spec](v7-chuyen-theo-nguon.md)).
- `sheet_sync_runner.py --source export|cont_nguon` (env `WEBDEBIT_SHEET_SOURCE`); mặc định `export` ở PR #204, đổi sang `cont_nguon` ở PR kế sau khi đối chiếu trên `hao` đạt; bản chụp ghi `runner.source`. Đường `export` chỉ còn để quay lại; bỏ khi phía Sheet đã xóa `BOOKING_DATA`.
- `v7_sheet_source_diff.py OLD NEW [--detail]`: so hai bản chụp theo chuyến (cont, ngày, hãng, nơi đi, nơi đến), không theo số dòng; in số đếm, chi tiết (có tên khách) ghi ra file ngoài Git. Mã thoát 0 khi tập dòng `READY` và booking/chủ hàng/shipper/loại sầu riêng của chúng giống hệt.
- `v7_sheet_queue.project_customer`: quyết định "Giữ web" (`sheet_conflict_resolved`) khóa theo đích + trường, không theo số dòng Sheet, vì số dòng đổi khi đổi tab (trên `hao` có 69 quyết định như vậy tới 30/10). Mọi chỗ khác đã ghép theo cont + ngày từ trước (`get_ledger` không trả `source_ref` từ 22/10).

**Đã thử trên dữ liệu thật (PC, chỉ đọc, 30/10/2026):** `CONT_NGUON` 5.576 dòng → `READY` 5.381 (bằng bản chụp đường cũ trên `hao` cùng ngày), `INVALID` 195 (đường cũ 23: 172 dòng thiếu số cont bị công thức `FILTER` của `WEBDEBIT_EXPORT` bỏ từ trước, nay thấy được và đều có Cờ lỗi); sầu riêng 980 đông / 196 tươi.

**Đối chiếu trên `hao` 30/10/2026 (runbook, mục "Đổi nguồn đồng bộ chuyến sang CONT_NGUON"):** bản chụp thử từ `CONT_NGUON` so với `snapshot.json` đường cũ cách nhau 10 phút: `identical_ready: true`, READY 5.381 = 5.381, không dòng READY nào chỉ có ở một bên; khác nhau chỉ ở dòng INVALID (195 so với 23, đều có Cờ lỗi) và 23 dòng INVALID nay có thêm booking/chủ hàng/shipper vì không còn qua phép ghép. Sau đó PR đổi `DEFAULT_SOURCE`. `WEBDEBIT_EXPORT` và `CONT_MASTER` vẫn giữ (PS đọc `CONT_MASTER`).

**CÒN MỞ:** bỏ đường `export` trong code khi phía Sheet đã xóa `BOOKING_DATA`; `WEBDEBIT_EXPORT` bỏ được cùng lúc (API không đọc tab này).

**Không đổi:** luật tiền, DB, nút duyệt, hợp đồng `WEB_GHEP_KHACH` (tiêu đề cột A vẫn "Chủ hàng từ BOOKING_DATA"), `CONT_MASTER` cho PS, nguồn đơn giá.

## Nguồn mất nhiều dòng cùng lúc: không báo "Sheet đã xóa" (2/12/2026)

**Sự cố:** chiều 2/12/2026 các dòng booking cuối tháng 11 nằm ở tab `THÁNG 12/2026` của file booking, mà `CONT_NGUON` chưa lấy được
tab đó (14:15 tới khoảng 16:50). Lượt chụp 14:15 mất 63 dòng (5.920 → 5.857). Bộ dò "Sheet đã xóa" (`v7_sheet_queue.removed_trips`)
chỉ im khi bản chụp trống hẳn, nên báo 66 chuyến thật ở khoảng 20 sổ; người dùng xóa 16 chuyến của một sổ trước khi nguồn đọc lại
được. Máy dán lại 16 chuyến lúc 17:03 (chưa giá), Claude ghi lại giá cũ ([nhật ký](../docs/deploys/2026-12-02-chuyen-mat-nguon.md)).

**Luật (sửa lỗi, không đổi quy tắc tiền):**
- `sheet_sync_runner.run_once` so bản chụp mới với bản đang nằm trên đĩa, cùng `runner.source` (`tools/sheet_source_drop.py`). Một
  lượt mất từ 10 cặp (container, ngày) của dòng `READY` trở lên thì ghi `source_drop` = `{since, until, count, missing}` vào bản chụp;
  `until` là 72 giờ sau lần mất gần nhất. Lượt sau giữ các cặp còn mất; cặp có lại thì bỏ; hết cặp hoặc quá `until` thì bỏ hẳn.
  Mất dưới 10 cặp là sửa thường, không ghi.
- `build_queue` chuyển `source_drop` vào hàng chờ; `removed_trips` coi mỗi cặp trong `missing` như một dòng nguồn còn đó (cùng luật
  ghép: cùng container, ngày lệch không quá 3 ngày, mọi sổ), nên chuyến đó không vào Việc cần làm. Dòng mất lẻ vẫn được báo.
- Máy canh (`check_source_drop`, nhóm tiền) báo khi bản chụp còn `source_drop`: số dòng, giờ mất, giờ hết giữ (giờ VN).
- Quá 72 giờ mà dòng chưa về thì chuyến được báo lại như thường: người xem file nguồn trước khi xóa.

**Kiểm:** `tests/test_sheet_source_drop.py`, ca mới trong `test_sheet_sync_runner.py`, `test_sheet_queue.py`
(`RemovedSheetTripTests`), `test_v7_watchdog.py` (`SourceTests`).

## Giai đoạn 2b: đọc thẳng file booking của đối tác (2/12/2026)

**Bối cảnh:** 2/12/2026 người dùng nhờ so CHAU_HAO với file booking tháng 11 (0 lệch), rồi hỏi nên tái cấu trúc thế nào. Claude đề xuất 2b và nêu vướng đóng băng ([`DONG-BANG-01`](../docs/decisions/dong-bang-01.md)): "Bạn chọn hướng nào: xin quyền đọc booking để làm 2b sau đóng băng, hay giữ CHAU_HAO làm trạm và chỉ gia cố?". Người dùng trả lời "Xin quyền, làm 2b". Vì câu hỏi nói "sau đóng băng", Claude để PR ở dạng nháp và hỏi lại; người dùng trả lời "Bỏ đóng băng, merge" (18:38, ghi ở `DONG-BANG-01`). PR đó chỉ thêm đường đọc, mặc định vẫn `cont_nguon`. Tối 2/12 người dùng báo "đã add vào" (đã chia sẻ quyền); đối chiếu đạt nên Claude đổi mặc định bằng PR thứ hai, trong phạm vi ngoại lệ đóng băng đã ghi.

**Vì sao đổi:** chuyến của web đi qua một trạm: chuỗi `IMPORTRANGE` của CHAU_HAO (tab tháng → `CONT_NGUON`, `CONT BỘ` → `CONT_BO`). Công thức hỏng, mất quyền `IMPORTRANGE` hay quên thêm tab tháng mới vào `CAU_HINH` là web thiếu chuyến mà không biết. Chiều 2/12/2026 đã xảy ra đúng như vậy (mục trên): `CONT_NGUON` chưa lấy được tab `THÁNG 12/2026` khoảng 2,5 giờ, web báo nhầm "Sheet đã xóa". Đọc thẳng file booking bỏ trạm đó cho cả chuyến biển lẫn chuyến bộ; phần chặn báo nhầm (`source_drop`) vẫn chạy với nguồn mới.

**Điều kiện:** chủ file booking chia sẻ quyền **Xem** cho tài khoản dịch vụ của `hao`. Chiều 2/12/2026 tài khoản này bị 403; tối cùng ngày đã đọc được.

**Đo trước khi viết code (2/12/2026, chỉ đọc):**
- Công thức `CONT_NGUON` đọc qua API (`valueRenderOption=FORMULA`). Nó tìm cột theo tên ở dòng 1, giữ dòng có số cont, chủ hàng hoặc ngày đóng, rồi làm sạch chủ hàng bằng `TRIM(CLEAN())`. Mặt hàng lấy theo từ khóa ở `CAU_HINH` cột X:Y (12 dòng), cột bảo hiểm đổi thành "CÓ"/trống. Dòng nguồn là số dòng trên tab.
- `DANH_MUC_KHACH` rỗng, nên "Chủ hàng (chuẩn)" bằng chữ gốc ở mọi dòng. `CONT_BO` là `IMPORTRANGE` của `'CONT BỘ'!A1:X`.
- File booking có đúng 13 tab tháng 12/2025–12/2026 như `CAU_HINH`, tab nào cũng đủ cột theo tên. Tab 12/2025 lệch vị trí một cột. Tab 12/2025–04/2026 ghi "TEM/VENT", các tab sau ghi "TEMP/VENT".

**Thay đổi code (PR này):**
- `tools/booking_file_source.py`:
  - `read_booking` cho ra `snapshot.json` cùng khóa và cùng luật trạng thái với `read_source`; luật trạng thái nằm ở hàm chung `mark_source_statuses`.
  - `read_booking_road` cho ra `road.json` qua đúng `parse_road_values`.
  - Hai lượt `values:batchGet` cho mọi tab tháng. Ô đọc chữ hiển thị, vì `IMPORTRANGE` mang cả định dạng số sang: ô chữ mà Sheet tự hiểu thành ngày (nhiệt độ gõ "7/30", chủ hàng gõ như ngày) hiện ở `CONT_NGUON` y như ở file booking. Riêng cột "NGÀY…" đọc giá trị gốc (số ngày) rồi đổi ra dd/mm/yyyy như cột ngày của `CONT_NGUON`, kể cả số 0 thành 30/12/1899 ở bảng đếm cuối tab. Bản đầu chỉ đọc giá trị gốc nên lượt đối chiếu đầu lệch đúng các ô đó (nhật ký).
  - `source_row` đánh như số dòng `CONT_NGUON`: cùng bộ lọc, cùng thứ tự tab.
  - Ghép tên khách vẫn đọc `WEB_GHEP_KHACH` trên CHAU_HAO. Đây là tab người dùng điền, không qua `IMPORTRANGE`.
- `sheet_sync_runner.py --source booking --booking-id` (env `WEBDEBIT_BOOKING_SHEET_ID`, đặt trong `/etc/webdebit/sheet-sync.env`, không ghi ID vào repo). Nguồn `booking` đọc luôn chuyến bộ từ tab `CONT BỘ` của cùng file, `runner.source = booking`; nguồn khác giữ `CONT_BO`. `DEFAULT_SOURCE` là `booking` từ PR đổi mặc định (2/12/2026).
- `v7_sheet_source_diff.py` so thêm các trường sau. Thiếu ở cả hai bên thì coi là trống:
  - mặt hàng (chọn sổ, `V7-MH`);
  - tab và dòng nguồn;
  - năm cột đội xe và giá chữ;
  - trường chuyến bộ (số xe, cửa khẩu, kho, chủ hàng).

**Sửa lỗi sau khi chạy (2/12/2026, PR sau PR đổi mặc định; không đổi quy tắc tiền):**
- **Hai lượt đọc lệch dòng.** Hai lượt `batchGet` cách nhau vài giây. Người nhập xóa, chèn hay xếp lại dòng giữa hai lượt thì ghép lại
  gán ngày của dòng này cho chuyến ở dòng khác, và máy tự dán chuyến mới với ngày sai. Giờ `read_grids` so cột "SỐ CONT" của hai lượt
  từng dòng (`moved_line`, chuẩn hóa như khóa chuyến). Lệch thì đọc lại cả hai lượt một lần; vẫn lệch thì dừng với
  `booking file changed between reads`, bản chụp trước giữ nguyên. Dòng thêm ở cuối không chặn. Đo trên file thật (chỉ đọc): 14 vùng
  khớp, không lượt nào phải đọc lại. Ô nhãn bảng đếm cuối tab hiện đệm dấu cách hai đầu (định dạng kiểu kế toán), nên phải so sau chuẩn
  hóa; so mọi ô chữ thì lệch nhầm khoảng 11 ô mỗi tab.
- **Tab tháng gõ tên khác.** `month_key` bỏ dấu, viết hoa, nhận số 0 đầu và "/", "-", "." ("Tháng 01/2027", "THANG 1-2027"). Tên khác
  hẳn (bản sao, tab tổng hợp) vẫn bỏ qua. Máy canh báo khi từ ngày 2 không có tab tháng hiện tại ([spec máy canh](v7-canh-bao.md)).
  Câu báo nguồn ngừng thêm chuyến hay mất dòng nêu "file booking" theo `runner.source`, không còn chỉ sang `CAU_HINH`.

**Khác `CONT_NGUON`, cố ý:**
- Tab tháng tự thấy, từ 12/2025 (`FIRST_MONTH`, như `WINDOW` biển của `v7_booking_check`). Không phải thêm dòng ở `CAU_HINH` mỗi tháng. Hai tab cùng tháng thì dừng.
- Thiếu cột bắt buộc thì dừng với `booking tab header mismatch: <tab>` và giữ bản chụp trước. `CONT_NGUON` lặng lẽ để trống cả cột. Tab chưa có dòng nào không phải lỗi.
- `source_flag` để trống: cờ lỗi của `CONT_NGUON` không đổi trạng thái chuyến và web không hiện.
- `source_date` luôn dd/mm/yyyy. `CONT_BO` hiện d/m/yyyy, nhưng `event_date` như nhau.
- Không đọc `DANH_MUC_KHACH` (rỗng) và cột bảo hiểm (web không dùng). Đổi tên khách cho web ghi ở `WEB_GHEP_KHACH`.

**Trình tự ([runbook](../docs/v7-deploy-runbook.md#đổi-nguồn-đồng-bộ-chuyến-sang-file-booking-giai-đoạn-2b-đã-chạy-2122026)):**
1. PR này, mặc định không đổi (merge 2/12/2026).
2. Có quyền đọc: chụp thử `--source booking` ra file tạm. So với `snapshot.json` và `road.json` đang dùng bằng `v7_sheet_source_diff.py`; đạt khi cả hai cặp `identical_ready: true` (đạt 2/12/2026, không lệch trường nào).
3. PR đổi `DEFAULT_SOURCE = "booking"` sau khi env đã có `WEBDEBIT_BOOKING_SHEET_ID` (2/12/2026). `cont_nguon` giữ làm đường quay lại.

**Tiêu chí xong:** `snapshot.json` và `road.json` có `runner.source = booking`, số `READY` bằng lượt `cont_nguon` trước đó (± chuyến mới); máy kiểm booking (`v7_booking_check`) không báo nhóm mới; một sổ khách có chuyến đồng bộ không có chuyến nào bị báo "không còn trên Sheet".

**CÒN MỞ:** bảng PS vẫn đọc `CONT_MASTER` của CHAU_HAO (`v7_ps_snapshot.py`). Khi nào báo phía CHAU_HAO bỏ `CONT_NGUON`/`CONT_BO` (sau khi `booking` chạy ổn và không cần đường quay lại).

## Hướng sau (chưa làm)
- **Giai đoạn 3 (sau ngày chuyển hẳn):** web là sổ chính. CHAU_HAO thu về công cụ in bill đọc từ web, hoặc bỏ hẳn vì web đã có debit note ([`DEBIT-NOTE-01`](../docs/decisions/debit-note-01.md)). Các tab soát chuyển thành màn hình kiểm trên web. Xét lại [`GIA-NGUON-01`](../docs/decisions/gia-nguon-01.md) cùng lúc.
- **CÒN MỞ:** chưa đọc Apps Script của menu BILL (Sheets API không đọc được). Cần trước giai đoạn 3.
