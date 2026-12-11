# Gỡ mã theo Sheet sổ nợ sau ngày thôi gõ Sheet

Trạng thái: ĐỀ XUẤT (Claude, 28/11/2026). Giai đoạn 1 là spec này: chỉ đọc mã `main` tại `d33abc1` và đọc `hao`, không xóa mã, không đổi gì trên `hao`. Giai đoạn 2 (gỡ): người dùng giao làm ngày 10/12/2026, bắt đầu từ đợt 1; đợt 1 và đợt 2 làm 10/12/2026, đợt 3 làm 11/12/2026; điều kiện ở mục [Điều kiện bắt đầu gỡ](#điều-kiện-bắt-đầu-gỡ).

Phạm vi là Sheet sổ nợ "2026 debit" (tab TONG và các tab khách, kể cả tab "CHI TIET …"), như [`WEB-CHINH-01`](../docs/decisions/web-chinh-01.md) khoanh. Không đụng file nguồn chuyến CHAU_HAO (`CONT_NGUON`, `CONT_BO`, bảng PS của bộ lập bill) và Sheet "thông tin khách hàng" (`THONG-TIN-CTY-01`).

## Người dùng và luồng (bước 1, bắt buộc với frontend)

Spec này không thêm luồng. Từ 1/12/2026 người nhập và chủ sổ nhập mọi thứ trên web ([`WEB-CHINH-01`](../docs/decisions/web-chinh-01.md)). Đêm 30/11 máy được tắt theo mục "Tắt máy theo Sheet sổ nợ ngày 1/12/2026" của [runbook triển khai](../docs/v7-deploy-runbook.md). Công tắc `/etc/webdebit/debt-sheet-off` làm rỗng các khối theo Sheet sổ nợ: hàng chờ giá và phiếu, tab Số nợ lệch, Sheet cần sửa. Nhưng mã, chữ, unit và file trung gian vẫn còn.

Gỡ là bỏ hẳn phần đã rỗng, từng đợt một. Người dùng không phải học gì mới. Họ chỉ thấy bớt khối và chữ nói về Sheet sổ nợ, cùng một vài câu hướng dẫn đổi từ "ghi trên Sheet" sang "nhập trên web".

Gỡ sai có thể gây năm hậu quả:

- chuyến bộ không vào sổ (mất lịch sử tab, xem [phụ thuộc 3](#phụ-thuộc-chéo-phải-tách-trước));
- mất lưới so sổ web với booking (phụ thuộc 1);
- Lịch sử cũ hiện sai nhãn (phụ thuộc 5);
- máy canh báo giả;
- Báo cáo tháng mất cột booking.

Các điểm còn chờ người dùng chốt ghi ở mục [Câu hỏi mở](#câu-hỏi-mở).

## Đầu ra

Hết đợt 5:

- Trên `hao` không còn unit, cờ, drop-in, file môi trường hay file trung gian đọc Sheet sổ nợ. API không còn mã hay biến môi trường nào để đọc Google Sheet.
- Trong repo, mã, test và chữ chỉ còn phần ghi "Giữ" ở các bảng dưới.
- Các đường sau chạy như trước: chuyến biển `CONT_NGUON`, chuyến bộ `CONT_BO`, bảng PS, chữ nơi đi/nơi đến, so sổ web với booking ([`DU-CHUYEN-01`](../docs/decisions/du-chuyen-01.md)), lưới an toàn ([`LUOI-AN-TOAN-01`](../docs/decisions/luoi-an-toan-01.md)), xuất sổ ([`XUAT-SO-01`](../docs/decisions/xuat-so-01.md)).
- Lịch sử cũ vẫn đọc đúng.

Mỗi đợt là một PR có test, `npm run check` xanh, có nhật ký trong `docs/deploys/` khi đổi `hao`.

## Phát hiện cần sửa trước hoặc ngay 1/12 (đợt 0)

Đọc mã ngày 28/11/2026. Các lỗi dưới đây xảy ra **ngay khi tắt máy theo runbook**, không chờ ai gỡ mã. Runbook và mục 1/12 của `WEB-CHINH-01` chưa nhắc tới chúng. Không lỗi nào đụng tiền: số dư, phân bổ, khóa tháng giữ nguyên. Hậu quả là chữ sai, báo lỗi giả và mất một góc nhìn. Chúng không thuộc giai đoạn 2 và nên sửa trước 1/12, hoặc trong ngày 1/12.

| # | Chỗ | Mã | Sau khi tắt máy | Cách sửa đề xuất |
| --- | --- | --- | --- | --- |
| R1 | Nút "↻ Làm mới" ở Sổ khách, Tổng quan, Việc cần làm; trường `sheet_snapshot_age_seconds` của `/healthz` | `web/v7_api_sheet.py` `refresh_sheet`, `web/v7_ledger_api.py` `healthz`: giờ tính theo file **cũ hơn** trong hai file `snapshot.json` và `prices.json` | `prices.json` đứng yên (runner giá bị mask ở bước 4). Nhãn kẹt giờ 30/11; bấm thì "Đang lấy từ Sheet…", 3 phút sau "Chưa lấy được từ Sheet, đang dùng bản lúc …": báo lỗi giả ở ba trang. Tuổi bản chụp ở `/healthz` tăng mãi (không máy nào báo theo số này) | Khi `debt_sheet_off()` thì chỉ tính `snapshot.json`. Một PR nhỏ, có test. **ĐÃ TRIỂN KHAI** 29/11/2026: [#704](https://github.com/ThienThanhLogs/webdebit/pull/704), `Deploy hao` xanh trên `3b8a518`; có tác dụng từ khi có file công tắc |
| R2 | Báo cáo tháng ([`BAO-CAO-THANG-01`](../docs/decisions/bao-cao-thang-01.md), [`-02`](../docs/decisions/bao-cao-thang-02.md)) và danh sách "booking có, web chưa có" của nó | `web/v7_month_report.py`, `web/v7_month_missing.py` đọc `booking-report.json`. File này do **phép kiểm Sheet ↔ booking** ghi (`run_safely` trong `tools/v7_booking_check.py`), còn chế độ `--booking-only` không ghi | Tháng 11 hiện mãi "Số Sheet và booking là của lượt …, cũ hơn một giờ". Từ tháng 12, trang vào trạng thái `outside`, báo sai lý do ("Tháng này trước khi có đủ hai bảng booking… nên chỉ có số web"), không còn cột Booking, danh sách thiếu chuyến rỗng. Lưới booking vẫn còn ở khối "Kiểm booking" phía Sổ web của Máy chạy và dòng mờ ở Sổ khách (`booking-web.json`), nên không mất kiểm, chỉ mất góc nhìn theo tháng | Dựng báo cáo tháng booking ↔ sổ web trong lượt `--booking-only`, cùng luật ghép của `evaluate_web`; bỏ cột Sheet. Đổi cột trên trang nên cần spec nhỏ riêng và người dùng chốt ([Câu hỏi mở](#câu-hỏi-mở) 1). **ĐÃ SỬA** 29/11/2026, người dùng đồng ý bỏ cột Sheet: [#713](https://github.com/ThienThanhLogs/webdebit/pull/713). Thiết kế ở [spec trang](v7-bao-cao-thang.md#sau-khi-thôi-sheet-sổ-nợ-chỉ-so-booking-với-web-r2-từ-1122026): lượt so sổ web mỗi giờ (cả trước 1/12) ghi `booking-report-web.json`, API đọc file này khi có file công tắc |
| R3 | Bảng chi tiết của sổ ([`SO-CHI-TIET-01`](../docs/decisions/so-chi-tiet-01.md)) | `web/v7_api_sheet.py` `detail_projection` không theo công tắc; `details.json` do runner giá ghi | Bảng kê đứng ở 30/11. Chuyến sửa trên web sau đó bị báo lệch, kèm câu "Nếu bảng kê đã cũ, dán lại trên Sheet" | Khi `debt_sheet_off()` thì không chiếu bảng (`unavailable`). Gỡ hẳn ở đợt 3 ([Câu hỏi mở](#câu-hỏi-mở) 2). **ĐÃ TRIỂN KHAI** 29/11/2026: [#705](https://github.com/ThienThanhLogs/webdebit/pull/705), `Deploy hao` xanh trên `bbba175`; có tác dụng từ khi có file công tắc |
| R4 | Hộp phụ phí PS ở ô Khác của Sổ khách (máy PS vẫn chạy: cờ `ps` giữ) | `preview/so-khach-v7-ps-ui.js` `SHEET_HOW` và hai câu `how` | Bấm "Tính khách…" hay "Theo bảng chi phí…" thì trang bảo "Ghi phụ phí trên tab khách ở Sheet; web tự cập nhật ở lần đọc Sheet sau". Từ 1/12 không máy nào chép từ Sheet nữa, nên câu này chỉ sai chỗ nhập | Đổi thành câu chỉ ô phụ phí của chuyến trên Sổ khách. Câu "Sửa trên bảng chi phí" của `PS_TYPO` đúng (bảng PS là CHAU_HAO), giữ. **ĐÃ TRIỂN KHAI** 29/11/2026: [#706](https://github.com/ThienThanhLogs/webdebit/pull/706), `Deploy hao` xanh trên `cc34ceb` (chỉ đổi chữ; đúng cả trước 1/12) |
| R5 | Trang Khách, tạo sổ (thấp) | `web/v7_api_khach.py` `sheet_history`: chặn `SHEET_TAB_HAS_HISTORY` với câu "Để máy tạo sổ theo Sheet" | Máy tạo sổ (`MAY-TAO-SO-01`) tắt cùng lượt đối soát nên câu này dẫn vào ngõ cụt. Đo 28/11 (`reconcile.json` lượt 22:15): 242 sổ khớp, 5 lệch tổng, 4 chỉ có web, **không khách nào "Chỉ có Sheet"** (`CHI_CO_SHEET`), nên hiếm khi có người vướng | **ĐÃ SỬA** 1/12/2026, người dùng chốt ([`KHACH-WEB-01`](../docs/decisions/khach-web-01.md)): khi `debt_sheet_off()` thì không chặn mà hỏi lại (`SHEET_TAB_NEEDS_CONFIRM`), nhắc nhập nợ cũ bằng "+ Điều chỉnh cả tháng" rồi mới tạo. Phần đọc tab gỡ ở đợt 4 |
| R6 | Máy chạy, khối "Kiểm booking", nút "Sheet sổ nợ" (thấp) | `web/v7_booking_view.py` đọc `booking-check.json` | Phía Sheet hiện số cũ kèm "đã lỡ các lượt sau". Phía mặc định "Sổ web" vẫn đúng | Gỡ phía Sheet ở đợt 2 |

Cập nhật 29/11/2026: người dùng giao sửa R1, R3, R4 trước 1/12 (mỗi chỗ một PR có test hồi quy). Sau đó người dùng đồng ý bỏ cột Sheet ở Báo cáo tháng, nên R2 cũng sửa trước 1/12. R5, R6 làm theo đợt gỡ. Cập nhật 1/12/2026: R5 được giao sửa ngay trong ngày 1/12; R6 vẫn theo đợt gỡ.

## Đối chiếu dữ liệu và code hiện có (bước 2, bắt buộc với frontend)

Kê theo nhóm. Cột "Đợt" trỏ tới [các đợt gỡ](#các-đợt-gỡ-giai-đoạn-2). "1/12" là việc của runbook tắt máy, không phải của spec này.

### A. Unit, cờ, cấu hình trên `hao` (đọc ngày 28/11/2026)

| # | Thứ | Đọc / làm | Quyết định | Vì sao | Đợt |
| --- | --- | --- | --- | --- | --- |
| A1 | `webdebit-sheet-prices.timer` + `.service` (15 phút, `tools/v7_price_snapshot.py`, nạp `sheet-sync.env` rồi `sheet-prices.env`) | Mọi tab khách và tab "CHI TIET …" → `prices.json`, `receipts.json`, `details.json` | Gỡ | Giá, phụ phí, phiếu nhập trên web từ 1/12 | 1/12: `disable --now` + `mask`. Xóa unit file: 5 |
| A2 | `v7-reconcile-auto.timer` + `.service`, chế độ đầy đủ (`--source-dir /srv/v7/so-goc-20261020 --fix`, nạp `sheet-sync.env` + `sheet-prices.env`) | Tải xlsx Sheet sổ nợ, đối soát, tự ghi, tạo sổ, KIEM-TONG-01, KIEM-BOOKING-01, Báo cáo tháng; DU-CHUYEN-01 chạy trong cùng lượt | Giữ unit và tên (máy canh, Máy chạy, runbook đều dùng tên này); gỡ phần Sheet | Lưới booking chạy ở đây | 1/12: drop-in `60-booking-only.conf`. Đổi `ExecStart` sang entry đã tách và bỏ `sheet-prices.env`: 1 |
| A3 | `webdebit-sheet-refresh.service` (`Wants=` sheet-sync, sheet-prices, ps-snapshot) và `.path` | Nút Làm mới kéo ba runner | Giữ; bỏ `webdebit-sheet-prices.service` khỏi `Wants=` | Hai runner CHAU_HAO vẫn cần nút | 1/12: mask là đủ. Sửa `Wants=`: 5 |
| A4 | Drop-in API `auto-sheet.conf`: `WEBDEBIT_AUTO_SHEET=text,trips,prices,road,ps,headers` | `prices`, `headers` đọc `prices.json`; `text`, `trips` đọc `CONT_NGUON`; `road` đọc `CONT_BO`; `ps` đọc bảng PS | Bỏ `prices`, `headers`; **giữ** `text,trips,road,ps` | Bốn cờ kia là CHAU_HAO | 1/12: sửa drop-in. Gỡ mã hai cờ: 3 |
| A5 | Drop-in API `sheet-region.conf` (nạp `sheet-prices.env`, đặt `WEBDEBIT_GOOGLE_CREDENTIALS`) | API đọc sống một vùng ô Sheet sổ nợ khi mở "Sheet cần sửa" | Gỡ | Chỉ `web/v7_sheet_region.py` dùng; gỡ rồi thì API không còn biến trỏ tới khóa tài khoản dịch vụ | 5, sau khi gỡ mã ở 2 |
| A6 | `/etc/webdebit/sheet-prices.env` (một biến `WEBDEBIT_SHEET_ID` = Sheet sổ nợ, ghi đè biến cùng tên của `sheet-sync.env`) và bản thừa `sheet-prices.env.save` | Mã Sheet sổ nợ cho runner giá, đối soát, API | Gỡ, sau khi chép vào thư mục bằng chứng | Sau đợt 1 và 5 không còn unit nào nạp | 5 |
| A7 | Biến `WEBDEBIT_EDIT_LOG_ID` trong `sheet-sync.env`; Apps Script ghi vết sửa Sheet (`scripts/sheet-capture/`, [`SHEET-LOG-01`](../docs/decisions/sheet-log-01.md)) | Log sửa Sheet sổ nợ | Gỡ biến; người dùng tắt trigger Apps Script trên Google | Sheet không còn ai gõ; trigger quét cả file mỗi ngày vẫn tốn hạn mức | Mã: 2. Biến và trigger: 5 |
| A8 | `/etc/webdebit/debt-sheet-off` | Công tắc API và máy canh | Giữ tới khi mã không còn đọc, rồi xóa | Sau đợt 5 không còn nhánh "chưa tắt" | 5 |
| A9 | Máy canh `v7-watchdog` | Khi chưa tắt: canh `prices.json`, `receipts.json`, timer giá, `reconcile.json`, cờ có `prices,headers`. Khi tắt: canh `booking-web.json` | Giữ máy; bỏ các canh theo Sheet và nhánh công tắc | Công tắc 1/12 đã tắt các canh này; gỡ là làm nó thành mặc định | 2 (đối soát), 3 (giá), 5 (công tắc) |
| A10 | Drop-in API `anthropic-key.conf`, `/etc/webdebit/anthropic.key` | Khóa API của nút "giải thích lệch" ([spec](v7-ai-explain.md)) | Gỡ, trừ khi người dùng muốn giữ khóa cho việc khác | Chỉ `web/v7_ai_explain.py` đọc khóa | Mã: 2. Khóa: 5 ([Câu hỏi mở](#câu-hỏi-mở) 5) |
| Giữ | `webdebit-sheet-sync`, `webdebit-ps-snapshot`, `webdebit-company-info`, `webdebit-giu-mo-thang`, `webdebit-khoa-lai-thang`, `sheet-sync.env` (trừ A7), `google-sheet*-reader.json` | `CONT_NGUON`/`CONT_BO`, bảng PS, Sheet thông tin khách hàng; lệnh ổ khóa sổ | Giữ | Không đọc Sheet sổ nợ. Lịch giữ tháng 11 chạy tới 18/12 | — |

### B. File trung gian trong `/var/lib/webdebit-sheet-sync/` (lượt 22:15 ngày 28/11/2026)

| File | Ghi / đọc | Quyết định | Đợt |
| --- | --- | --- | --- |
| `prices.json` (253 tab, 10.831 dòng) | Runner giá ghi. Đọc: hàng chờ giá, máy `prices` và `headers`, hàng chờ chuyến bộ (lịch sử tab), trang Khách, luật container dùng lại, `/healthz`, Làm mới, đối soát, audit chuyển hẳn | Đóng băng từ 1/12, **không xóa**. Xóa sau đợt 4, chép vào thư mục bằng chứng trước | 4, 5 |
| `receipts.json`, `details.json` | Runner giá ghi; hàng chờ phiếu, bảng chi tiết, đối chiếu đọc | Chép bằng chứng, xóa | 5 |
| `reconcile.json`, `reconcile-log.jsonl`, `reconcile-run.json`, `reconcile-run-history.jsonl`, `reconcile-work/` | Lượt đối soát ghi. Đọc: Việc cần làm, Máy chạy, Hermes, bot Zalo, nút giải thích, máy canh | Lượt cuối đã chép theo runbook bước 1. Xóa | 5 |
| `booking-check.json` | Phép kiểm Sheet ↔ booking ghi; nút "Sheet sổ nợ" ở Máy chạy đọc | Xóa | 5 |
| `booking-report.json` | Phép kiểm Sheet ↔ booking ghi; Báo cáo tháng đọc | Thay bằng bản booking ↔ web (R2); file đứng yên tới khi thay | 0 |
| `export/` (bản xlsx Sheet sổ nợ) | `v7_sheet_export_xlsx.py` ghi; đối soát và audit đọc | Giữ bản cuối 30/11 trong thư mục bằng chứng, xóa thư mục | 5 |
| Giữ: `snapshot.json`, `road.json`, `ps.json`, `baseline-refs.json`, `booking-web.json`, `company-info.json`, `refresh.request`, `access/`, `office/`, `nhat-ky/` | CHAU_HAO, mốc 20/10, DU-CHUYEN-01, Thông tin cty, Làm mới, quyền, Hermes, nhật ký | Giữ | — |

Thư mục bằng chứng: `/srv/v7/backup-20261201-tat-may/` (mode 700, runbook bước 1). File ở đó có tên khách và số tiền; không đưa ra khỏi `hao`.

### C. Mã máy (`cong-no-web-handoff/tools/`)

| # | File | Đọc | Quyết định | Vì sao | Đợt |
| --- | --- | --- | --- | --- | --- |
| C1 | `v7_price_snapshot.py` | Sheets API mọi tab | Gỡ; hàm ghi file nguyên tử `write` chuyển sang module dùng chung của tools | Runner giá. `v7_booking_check` chỉ mượn `write` | Tách `write`: 1. Gỡ: 3 |
| C2 | `v7_sheets_api_reader.py` | Đọc tab qua Sheets API | Gỡ | Chỉ runner giá và C5 dùng | 3 |
| C3 | `v7_tab_health.py` ([KIEM-TAB-01](v7-kiem-tab-truoc-khi-ghi.md)) | Sức khỏe tab, chặn ghi theo tab hỏng | Gỡ | Chỉ runner giá | 3 |
| C4 | `v7_fee_headers.py` ([`TACH-PHI-TIEU-DE-01`](../docs/decisions/tach-phi-tieu-de-01.md)) | Ô phí theo tên cột tab khách | Gỡ | Runner giá và C5 | 3 |
| C5 | `v7_split_fee_by_header.py` | Tách phụ phí theo tên cột, công cụ một lần | Gỡ | Đã chạy; nguồn là tab Sheet | 3 |
| C6 | `v7_price_match.py` ([spec](v7-price-match.md)) | Báo cáo ghép giá từ xlsx | Gỡ | Đo trước khi có hàng chờ giá; runner giá mượn luật | 3 |
| C7 | `v7_reconcile_auto.py` ([`MAY-DOI-SOAT-01`](../docs/decisions/may-doi-soat-01.md), [`KIEM-TONG-01`](../docs/decisions/kiem-tong-01.md), [`MAY-TAO-SO-01`](../docs/decisions/may-tao-so-01.md)) | Xlsx, đối soát, tự ghi, tạo sổ, so tab TONG | Gỡ phần Sheet. `booking_only` và `read_web` sang entry riêng | DU-CHUYEN-01 ([phụ thuộc 1](#phụ-thuộc-chéo-phải-tách-trước)) | Tách: 1. Gỡ: 2 |
| C8 | `v7_sheet_export_xlsx.py` | Tải xlsx Sheet sổ nợ | Gỡ | Chỉ đối soát dùng | 2 |
| C9 | `v7_sheet_log.py` (SHEET-LOG-01) | Log Apps Script | Gỡ | | 2 |
| C10 | `v7_reconcile_hints.py` ([`CHAN-DOAN-LECH-01`](../docs/decisions/chan-doan-lech-01.md)) | Đoán vì sao lệch Sheet | Gỡ | | 2 |
| C11 | `v7_run_trace.py` | Tín hiệu từng bước của lượt đối soát cho Máy chạy | Gỡ | Lượt booking không cần dòng bước | 2 |
| C12 | `v7_cutover_audit.py` ([spec](v7-cutover-audit.md)) | Audit chuyển hẳn, kiểu "khớp Sheet" | Gỡ sau lượt chạy cuối cho đối soát tháng 11 có nhật ký | `WEB-CHINH-01`: sau lượt đó thôi dùng | 2 |
| C13 | `v7_booking_check.py` ([`KIEM-BOOKING-01`](../docs/decisions/kiem-booking-01.md) + DU-CHUYEN-01) | Phần Sheet (`check`, `evaluate`, `run_safely`, `alongside`, `finish`, `month_report` theo Sheet) và phần web (`evaluate_web`, `run_web_safely`, `web_rows`, `book_ids`) | Giữ phần web, gỡ phần Sheet | | Tách: 1. Gỡ: 2 |
| C14 | `v7_trip_source_match.py` | Luật ghép booking (giữ); `--xlsx` đọc Sheet | Giữ luật; đường ghép thôi nạp `v7_load_real_copy` (chuyển `normalized` sang `web/v7_normalize.py`); bỏ `--xlsx` | Lưới booking dùng luật này | 1, 2 |
| Giữ | `v7_load_real_copy.py`, `v7_load_direct.py`, `v7_load_baseline_refs.py`, `v7_export_clean.py`, `v7_reconcile_sheet.py`, `v7_reconcile_real_copy.py`, `v7_sheet_direct.py`, `v7_profile_xlsx.py`, `rehearse_v7_deploy.py` | Bản xuất 20/10 đã đóng băng (mốc) hoặc xlsx tải tay, không đọc Sheet sống | Giữ, ngoài phạm vi | Harness PostgreSQL (`test_pg_v7_backend.py`) và CI (`rehearse_v7_deploy.py --strict`) nạp loader; đổi `tools/v7_load*` thì `Deploy hao` dừng ở cổng | — |
| Giữ | `v7_fill_fee_gap.py` ([`PHU-PHI-BU-01`](../docs/decisions/phu-phi-bu-01.md)) | Dòng sổ gốc trong DB, không đọc Sheet | Giữ, ngoài phạm vi | | — |
| Giữ | `sheet_sync_runner.py`, `webdebit_export_connector.py`, `v7_ps_snapshot.py`, `v7_company_info_snapshot.py`, `v7_sheet_source_diff.py`, `v7_giu_mo_thang.py`, `v7_safety_net.py` | CHAU_HAO, bảng PS, Sheet thông tin khách hàng, so hai bản chụp CHAU_HAO, ổ khóa, lưới an toàn | Giữ | `webdebit_export_connector.py` dùng chung với máy chụp CHAU_HAO | — |

### D. Mã API (`cong-no-web-handoff/web/`) và máy dùng kết quả

| # | File | Đọc | Quyết định | Vì sao | Đợt |
| --- | --- | --- | --- | --- | --- |
| D1 | `v7_price_queue.py` ([spec](v7-price-queue.md), [`MAY-GIA-01`](../docs/decisions/may-gia-01.md)) | `prices.json` → hàng chờ giá; công tắc `debt_sheet_off` | Gỡ hàng chờ. Hàm dùng chung chuyển sang module trung lập trong `web/`: `container_key`, `iso`, `name_key`, `owners`, `targets`, `DATE_WINDOW_DAYS`, `XLSX_DROPPED`; `book_rows` và `load_price_snapshot` giữ tới đợt 4 cho D14–D16; `debt_sheet_off` chuyển theo, gỡ ở đợt 5. `customer_health`, `adds_only`, `snapshot_stale` chỉ đường Sheet dùng: gỡ theo | `v7_road_queue`, `v7_ps_queue`, `v7_insurance_queue`, `v7_api_khach` đang nhập từ đây (`book_rows` của xuất sổ là hàm khác cùng tên, không liên quan) | 3 |
| D2 | `v7_receipt_queue.py` ([spec](v7-receipt-queue.md), [`THU-SHEET-01`](../docs/decisions/thu-sheet-01.md), [`THAY-PHIEU-SHEET-01`](../docs/decisions/thay-phieu-sheet-01.md)) | `receipts.json` → hàng chờ phiếu | Gỡ hàng chờ. Giữ `pay_date`, `reference`, `review_reference` (và `NO_DATE_NOTE` của D5) ở module nhỏ | Phiếu đã ghi mang tham chiếu này; SQL `_legacy_pay_date` và Bảng thu ([`BANG-THU-01`](../docs/decisions/bang-thu-01.md)) phải đọc ngày giống hệt (`tests/test_v7_bang_thu.py`, `tools/test_pg_v7_backend_bang_thu.py`) | 3 |
| D3 | `v7_detail_queue.py` (SO-CHI-TIET-01) | `details.json` | Gỡ | Chỉ để xem, không vào sổ | 0 (chặn), 3 (gỡ) |
| D4 | `v7_header_fees.py` | `sheet_fees` trong `prices.json` | Gỡ | Cờ `headers` | 3 |
| D5 | `v7_sheet_fix.py` (MAY-DOI-SOAT-01) | Tổ hợp việc Sheet để tổng web bằng tổng Sheet | Gỡ; `NO_DATE_NOTE` chuyển theo D2 | | 2 |
| D6 | `v7_api_doi_chieu.py` ([`VIEC-DOI-CHIEU-01`](../docs/decisions/viec-doi-chieu-01.md)); route `/api/v7/sheet/doi-chieu`, `/doi-chieu/ghi`, `/doi-chieu/giu`, `/doi-chieu/hoan-tac`, `/api/v7/sheet/batch/undo` | Số nợ web ± khoản Sheet chờ = số nợ Sheet | Gỡ | | 2 |
| D7 | `v7_sheet_region.py` ([spec](v7-sheet-can-sua.md)); route `/api/v7/sheet/vung-o` | Đọc sống Sheet sổ nợ | Gỡ | | 2 |
| D8 | `v7_ai_explain.py`; route `/api/v7/ai/explain`, `/api/v7/ai/preview` | Kết quả đối soát và bảng đối chiếu | Gỡ | | 2 |
| D9 | `v7_inbox.py` | Cờ `prices`, `headers`; `reconcile_result`; phần giá và phiếu trong `summarize` | Giữ module (chữ, chuyến, chuyến bộ, PS, mở–ghi–khóa `in_month` của [`MAY-KHOA-01`](../docs/decisions/may-khoa-01.md)); gỡ phần Sheet sổ nợ | | 2 (đối soát), 3 (giá, phiếu, headers) |
| D10 | `v7_machine.py` ([`MAY-CHAY-01`](../docs/decisions/may-chay-01.md)) | `reconcile-run*.json(l)`, job "Giá Sheet", `OPEN_REASONS`, `summary()` cho Hermes | Giữ trang; gỡ phần đối soát Sheet và job giá | | 2, 3 |
| D11 | `v7_booking_view.py` | `booking-check.json` (Sheet) và `booking-web.json` | Gỡ phía Sheet, giữ `web_check` | | 2 |
| D12 | `v7_month_report.py`, `v7_month_missing.py` | `booking-report.json` | Đổi nguồn sang booking ↔ web (R2) | | 0 |
| D13 | `v7_api_sheet.py` | Mọi hàng chờ Sheet/PS, Làm mới | Giữ chuyến, chuyến bộ, PS, bảo hiểm, Làm mới. Gỡ giá, phiếu, chi tiết, header, `require_writable`/`tab_broken` | | 0 (Làm mới), 3 |
| D14 | `v7_api_khach.py` ([`KHACH-WEB-01`](../docs/decisions/khach-web-01.md)) | `prices.json`: chặn `SHEET_TAB_HAS_HISTORY` hay hỏi lại `SHEET_TAB_NEEDS_CONFIRM`, gợi ý tên tab, `owner_books`, `_tab_index` | Bỏ phần dựa vào tab sau khi có đường dự phòng | [Phụ thuộc 3](#phụ-thuộc-chéo-phải-tách-trước) | 4 |
| D15 | `v7_road_queue.py` ([`NGUON-CHUYEN-01`](../docs/decisions/nguon-chuyen-01.md), [`CHUYEN-BO-CHU-HANG-01`](../docs/decisions/chuyen-bo-chu-hang-01.md)) | Lịch sử tab trong `prices.json` | Bỏ đọc tab sau khi có đường dự phòng | Phụ thuộc 3 | 4 |
| D16 | `v7_sheet_queue.py` `project_customer(tab_rows)` và `v7_api_sheet.tab_rows_of_book` ([`CONTAINER-DUNG-LAI-01`](../docs/decisions/container-dung-lai-01.md)) | Dòng tab của sổ để nhận container dùng lại | Bỏ `tab_rows` | Từ tháng 10/2026 luật booking `_booking_has_own_row` ([`DU-CHUYEN-01`](../docs/decisions/du-chuyen-01.md)) đã quyết; tháng cũ hơn đã khóa, chuyến chỉ hiện để xem | 4 |
| D17 | `v7_sheet_task_keep.py` | Dấu việc đã xem: `price`, `ps`, `trip`, `removed`, `source` | Giữ; gỡ phần `price` | PS và chuyến vẫn dùng | 3 |
| D18 | `v7_ledger_api.py`, `v7_api_tables.py`, `v7_api_validate.py` | Route, bảng lệnh SQL, mã lỗi | Gỡ route và mã lỗi của phần đã gỡ; `/healthz` chỉ tính `snapshot.json` | | 0 (healthz), 2, 3 |
| D19 | `v7_sheet_refresh.py` | Giờ hai bản chụp | Giữ nút; chỉ tính bản chụp CHAU_HAO | | 0 |
| D20 | `tools/zalo_bot/` (công cụ `doi_soat` ở `tools.py`, chân "khớp Sheet" ở `model.py`, ca ở `eval.py`), [spec](zalo-bot.md) | Khối `reconcile` của `/api/v7/inbox` | Gỡ công cụ và chân | Bot chưa chạy trên `hao` (không có unit `v7-zalo-*`) | 2 |
| D21 | `scripts/hermes-office/SOUL.md` | Mô tả lượt đối soát cho Hermes | Sửa chữ | | 2 |

### E. Giao diện và chữ (`cong-no-web-handoff/preview/`)

Chữ "Sheet" trên màn chỉ hai nguồn khác nhau. Chỉ phần nói về Sheet sổ nợ bị gỡ. Phần nói về nguồn booking CHAU_HAO giữ chức năng; đổi chữ hay không do người dùng chốt ([Câu hỏi mở](#câu-hỏi-mở) 7).

| # | Chỗ | Nguồn | Quyết định | Đợt |
| --- | --- | --- | --- | --- |
| E1 | Sổ khách: khối "Giá từ Sheet cần xem", nút "Ghi … giá từ Sheet", chọn rồi "Đổi sang giá Sheet" / "Giữ giá web" (`so-khach-v7-sheet-ui.js`, `so-khach-v7-ui.js`) | Sheet sổ nợ | Gỡ | 3 |
| E2 | Sổ khách: "Phiếu thu từ Sheet cần xem", "Ghi … phiếu thu từ Sheet", "Sửa ngày trên Sheet" (`so-khach-v7-receipt-ui.js`, `so-khach-v7-month-ui.js`) | Sheet sổ nợ | Gỡ | 3 |
| E3 | Sổ khách: bảng chi tiết, "dán lại trên Sheet", "Chờ giá từ Sheet" (`so-khach-v7-detail-ui.js`) | Sheet sổ nợ (tab "CHI TIET …") | Gỡ | 0 (ẩn), 3 |
| E4 | Sổ khách: câu hướng dẫn hộp PS (`so-khach-v7-ps-ui.js`) | Chỉ chỗ nhập là Sheet sổ nợ | Đổi chữ (R4) | 0 |
| E5 | Việc cần làm: tab Số nợ lệch, bảng đối chiếu, nút giải thích, khối "Sheet cần sửa" (`viec-can-lam-doi-chieu*.js`, `viec-can-lam-sheet-can-sua.js`, phần tương ứng ở `viec-can-lam.js`, `viec-can-lam-table.js`, `viec-can-lam.html`) | Sheet sổ nợ | Gỡ; nhánh `sheetOff` thành mặc định | 2 |
| E6 | Việc cần làm: cột phiếu thu từ Sheet, việc giá Sheet, "Giữ giá web" (`viec-can-lam-table.js`, `viec-can-lam.js`) | Sheet sổ nợ | Gỡ | 3 |
| E7 | Máy chạy: lượt đối soát, khách lệch, dòng "Tải Sheet", job "Giá Sheet", nút "Sheet sổ nợ" ở Kiểm booking (`may-chay-*.js`, `may-chay.html`) | Sheet sổ nợ | Gỡ; giữ job "Bản chụp Sheet" (CHAU_HAO) và phía "Sổ web" | 2, 3 |
| E8 | Bảng thu: dải "Còn … trên Sheet chưa ghi vào web" (`bang-thu-*.js`); Đòi nợ: "Chưa kiểm được phiếu thu từ Sheet chờ ghi" (`doi-no.js`) | Hàng chờ phiếu Sheet | Gỡ. Giữ nhãn "tháng ghi trên Sheet" của khoản sổ gốc | 3 |
| E9 | Báo cáo tháng: cột "Sheet", "Tiền trên Sheet", các trạng thái "Sheet chưa ghi", "Tự hết khi Sheet ghi" (`bao-cao-thang-*.js`) | Sheet sổ nợ | Bỏ theo R2 | 0 |
| E10 | Trang Khách: "Chưa đọc được bản chụp giá Sheet: chưa gợi ý tab…" (`khach-ui.js`) | `prices.json` | Gỡ | 4 |
| E11 | Lịch sử: câu cho `sheet_conflict_resolved` ("Giữ giá web", "Lấy Sheet / Giữ web"), `task_price`, người làm "Máy (theo Sheet)" (`so-khach-v7-lich-su-cau.js`) | Sự kiện cũ | **Giữ** | — |
| E12 | Sổ khách: chuyến chờ duyệt, "Lấy Sheet / Giữ web" ở chi tiết chuyến, "Chuyến mới từ Sheet", "Mặt hàng trên Sheet khác sổ này", "Sheet không còn dòng này"; nhãn nút Làm mới | `CONT_NGUON` (CHAU_HAO) | Giữ chức năng; đổi chữ nếu người dùng chốt | — |
| E13 | Dán từ Sheet (giá, chuyến, phiếu), chép ra Sheet, Thông tin cty, Đội xe, nhãn "sổ gốc (Sheet)" của dòng mốc | Bảng tính bất kỳ, Sheet khác, mốc 20/10 | Giữ | — |

Test trình duyệt và fixture đi cùng file giao diện của từng đợt: `test-so-khach-v7-sheet-browser.js`, `test-so-khach-v7-price-*`, `test-so-khach-v7-receipt-browser.js`, `test-so-khach-v7-detail-browser.js`, `test-viec-can-lam-doi-chieu*`, `test-viec-can-lam-sheet-can-sua*`, `test-viec-can-lam-hints-browser.js`, `test-viec-can-lam-tong*`, `test-may-chay-*`, `test-bao-cao-thang-*`, `test-bang-thu-*`, `test-khach-browser.js`, cùng phần tương ứng trong `so-khach-v7-browser-world.js` và `so-khach-v7-fixture.js`.

### F. Hàm SQL và bảng (schema `sokhach`)

| Hàm | Ai gọi | Quyết định | Vì sao |
| --- | --- | --- | --- |
| `apply_sheet_price` | `/api/v7/sheet/tasks/price` | Giữ hàm, gỡ đường gọi (đợt 3) | Gỡ hàm là migration, harness và triển khai tay mà không thêm an toàn. Bất biến "Lịch sử chỉ thêm" không cần hàm còn chạy |
| `create_book_from_sheet` | Lượt đối soát (MAY-TAO-SO-01) | Giữ hàm, gỡ đường gọi (đợt 2) | Như trên |
| `undo_sheet_batch` | `/api/v7/sheet/batch/undo` (hoàn tác đối chiếu) | Giữ hàm, gỡ đường gọi (đợt 2) | Như trên |
| `keep_sheet_task` | Giữ chuyến, PS, nguồn (`task_kind` `removed`, `ps`, `source`) và giá (`price`) | Giữ; sau đợt 3 không còn ai gọi với `price` | PS và chuyến vẫn dùng |
| `resolve_sheet_conflict`, `assign_sheet_trip`, `list_sheet_trip_refs`, `guard_sheet_cross_customer`, `paste_trips`, `record_receipt`, `rewrite_trip_fees`, `_legacy_pay_date`, bảng `trip_price_source` | Chuyến `CONT_NGUON`, máy chữ, PS, Bảng thu, đường ghi chung | Giữ | Không riêng Sheet sổ nợ |

Thu quyền `EXECUTE` ba hàm đầu khỏi role app là tùy chọn: chặn gọi nhầm, nhưng đổi quyền thì cần harness và triển khai tay. Spec này không đề xuất ([Câu hỏi mở](#câu-hỏi-mở) 4).

### G. Tài liệu phải sửa cùng đợt

Mỗi PR gỡ sửa tài liệu của phần nó gỡ. Không mở PR tài liệu riêng.

- Đợt nào cũng phải sửa: `docs/van-hanh.md`, `docs/architecture.md`, `docs/rebuild-hao.md`, runbook (`docs/v7-deploy-runbook.md`) và `MAP.md` khi đổi cấu trúc.
  - Runbook gồm các mục: Ghi giá từ Sheet (P1–P5), Nút Làm mới (R1–R3), Máy tự đối soát, Log sửa Sheet, KIEM-TAB đợt 3c/4, Máy tạo sổ, Máy tự ghi giá Sheet, Máy canh, Đối soát tổng khách cuối ngày, Đối soát cuối tháng.
  - `MAP.md` có dòng `scripts/sheet-capture/` ở đợt 2.
  - `docs/hao-auto-deploy.md` có trường `/healthz` ở đợt 0.
  - Thêm `docs/ux-luong-du-lieu.md`, `docs/song-song-checklist.md` và `contexte/` (con trỏ).
- Spec của tính năng đã gỡ: thêm dòng trạng thái "đã gỡ từ …", không xóa spec.
- Quyết định (`docs/decisions/*.md`) của MAY-GIA-01, THU-SHEET-01, THAY-PHIEU-SHEET-01, MAY-DOI-SOAT-01, KIEM-TONG-01, MAY-TAO-SO-01, KIEM-BOOKING-01, SHEET-LOG-01, SO-CHI-TIET-01, VIEC-DOI-CHIEU-01, TACH-PHI-TIEU-DE-01, CHAN-DOAN-LECH-01, `SONG-SONG-02`: thêm dòng hết hiệu lực. PR đồng bộ trạng thái quyết định (ThienThanhLogs/webdebit#698) đã merge ngày 28/11/2026, nên giai đoạn 2 sửa được các file này.
- `docs/chuyen-han-checklist.md`, `docs/so-tay-bao-tri.md`, `docs/README.md`, `PLAN.md`: phiên khác đang giữ (28/11/2026). Sửa ở giai đoạn 2 sau khi các phiên đó xong.

## Phụ thuộc chéo phải tách trước

1. **Lưới booking nạp cả mã Sheet.** `tools/v7_reconcile_auto.py` nạp ngay đầu file mọi module Sheet: loader, runner giá, audit, sửa sổ, log sửa, gợi ý. Chế độ `--booking-only` vì thế vẫn kéo theo cả chuỗi đó.
   - `tools/v7_booking_check.py` nạp `v7_load_real_copy` (chỉ để lấy `LoadError`) và `v7_price_snapshot` (chỉ để lấy `write`).
   - `tools/v7_trip_source_match.py` nạp `v7_load_real_copy` cho `normalized`. `v7_load_real_copy` lại nạp harness `test_pg_v7_backend` và `v7_ledger_api`.
   - Vì vậy `scripts/deploy/release-paths.txt` còn phải mang harness lên `hao` (dòng "CÒN MỞ" trong file đó).
   - Đợt 1 tách lưới booking ra một entry không nạp gì của Sheet sổ nợ. Có test chứng minh nạp entry không kéo theo loader.
2. **Báo cáo tháng ăn theo phép kiểm Sheet** (R2): phải có nguồn booking ↔ web trước khi gỡ phần Sheet của `v7_booking_check.py`.
3. **`prices.json` là lịch sử tab.** `build_road_queue` xếp chuyến bộ vào sổ theo dòng tab cùng container. Không có tab thì theo chủ hàng: tên booking gán trên web ([`KHACH-WEB-01`](../docs/decisions/khach-web-01.md)), hoặc chủ hàng đã có từ 3 chuyến tab xếp cùng một sổ. Chuyến lửng (`AMBIGUOUS_TAB`, `TAB_FAR`) thì người chọn sổ.
   - Sau 1/12 file đứng yên, nên nhóm tab nhạt dần: `AMBIGUOUS_TAB` hết sau 3 ngày, `TAB_FAR` hết sau 31 ngày, `learned` không thêm.
   - Thiếu file thì từ 25/11 mã không lỗi, chỉ còn tên booking gán trên web. Đo trên `hao` 25/11, sau khi ghi tên 24 chủ hàng: cả 250 chuyến bộ từ 10/2026 vẫn vào đúng sổ cũ.
   - Trang Khách dùng cùng file cho `owner_books` (không cho gán tên kho hay tên đang vào sổ khác), gợi ý tên tab, và hỏi lại `SHEET_TAB_NEEDS_CONFIRM` sau khi thôi dùng Sheet sổ nợ (trước đó chặn `SHEET_TAB_HAS_HISTORY`).
   - Luật container dùng lại dùng `tab_rows` cho tháng trước 10/2026.
   - **Đường dự phòng trước khi gỡ (đợt 4):**
     - (a) nút chọn sổ cho chuyến bộ `NO_TAB` như `AMBIGUOUS_TAB` / `TAB_FAR` (CÒN MỞ trong runbook, thuộc phiên kiểm đường nhập web);
     - (b) `owner_books` học từ chuyến đã nằm trong sổ web, thay vì từ tab;
     - (c) đo lại trên bản sao: bỏ `prices.json` thì mọi chuyến bộ từ 10/2026 vẫn vào đúng sổ, và nhóm `NO_TAB` của 7 ngày gần nhất đều có nút chọn sổ.
   - Chưa đủ (a)–(c) thì giữ file đóng băng, chỉ đọc. Không có gì ghi vào nó nữa nên không hại.
4. **Hàm dùng chung nằm trong module sẽ gỡ:**
   - `v7_price_queue` (D1);
   - `v7_receipt_queue` (D2);
   - `v7_sheet_fix.NO_DATE_NOTE` (D5);
   - `v7_price_snapshot.write` (C1);
   - `v7_load_real_copy.normalized` (C14).
   Chuyển trước rồi mới gỡ. Lớp `web/` không được nhập `tools/` (luật `ruleWebNoToolsImport` của `npm run check`), nên hàm web dùng phải nằm trong `web/`.
5. **Lịch sử chỉ thêm.** Sự kiện cũ phải còn hiện đúng câu: `sheet_conflict_resolved` có `decision` `use_sheet`/`keep_web`, `task_price`, sổ do "Máy tạo sổ" tạo, người làm "Máy (theo Sheet)". Giữ phần đó của `so-khach-v7-lich-su-cau.js` và test của nó (E11).
6. **Máy canh và API đọc cùng công tắc.** Bỏ nhánh "chưa tắt" ở cả hai trong cùng đợt 5, không thì máy canh báo giả. Danh sách timer, bản chụp và cờ phải có cũng sửa cùng PR (`CANH-BAO-01`).
7. **Cổng `Deploy hao`.** Diff có `tools/v7_load*`, file `.sql`, `tools/migrations/` hay `specs/v7-backend/` thì không tự triển khai. Các đợt 1–5 không cần đổi loader hay SQL. Đổi unit hay drop-in trên `hao` thì làm tay theo runbook, có nhật ký.

## Các đợt gỡ (giai đoạn 2)

Mỗi đợt một nhánh, một PR. Test của phần bị gỡ xóa cùng mã; phần giữ phải còn test, thêm test nếu đường đi của nó đổi. `npm run check` (Git Bash) và `node scripts/check-secrets.js` xanh. Merge vào `main` là tự triển khai mã; đổi `hao` ngoài release thì có nhật ký `docs/deploys/`. Thứ tự dưới đây là thứ tự an toàn: mỗi đợt chỉ gỡ phần mà sau các đợt trước không còn ai dùng.

**Đợt 0 — trước hoặc ngay 1/12, không chờ điều kiện của giai đoạn 2.** R1, R3, R4 là chỉ sửa app, mỗi chỗ một test. R2 cần spec nhỏ riêng. R5, R6 để đợt 4, đợt 2. Đợt 0 không phải gỡ mã: nó làm cho màn đúng khi máy đã tắt. Trạng thái từng chỗ ở bảng đợt 0.

**Đợt 1 — tách lưới booking (không đổi hành vi).**

- Entry mới cho lượt mỗi giờ: `booking_only`, `read_web`, phần web của `v7_booking_check` và luật ghép của `v7_trip_source_match`. Không nạp `v7_load_real_copy`, runner giá, audit hay sửa sổ.
- `write` sang module chung của `tools/`; `normalized` sang `web/v7_normalize.py`.
- Trên `hao`: drop-in `v7-reconcile-auto` trỏ `ExecStart` sang entry mới và thôi nạp `sheet-prices.env`. Runbook ghi `ExecStart` mới, để `test_release_paths` theo.
- Kiểm: journal in `"mode": "booking-only"`, `"ok": true`; `booking-web.json` có `checked_at` mới; số đếm như lượt trước.
- Làm 10/12/2026: entry `tools/v7_booking_web_hourly.py` (cờ `--booking-only` cũ của `v7_reconcile_auto.py` chuyển sang nó tới khi
  drop-in đổi; gỡ cùng file ở đợt 2), `write` ở `tools/v7_json_file.py`. `normalized` được **chép** sang `web/v7_normalize.py`, không
  chuyển: loader sổ gốc giữ bản của nó vì đổi `tools/v7_load*` thì `Deploy hao` dừng ở cổng; test giữ hai bản cho cùng kết quả. Luật ghép
  chỉ nạp loader ở đường xlsx (`_sheet_loader`), `web_rows` lấy biển/bộ theo tên sổ bằng `mode_by_name`. Drop-in trên `hao`: mục "Lượt mỗi
  giờ chạy file riêng" của runbook. **ĐÃ TRIỂN KHAI** trên `hao` 10/12/2026: ThienThanhLogs/webdebit#956, drop-in đổi lúc 11:33 giờ VN
  ([nhật ký](../docs/deploys/2026-12-10-go-sheet-dot-1.md)).

**Đợt 2 — gỡ đối soát theo Sheet và mọi thứ ăn `reconcile.json`.**

- Gỡ C7 (phần Sheet), C8–C13 (phần Sheet), C14 (`--xlsx`).
- Gỡ D5–D8, D10 (phần đối soát), D11 (phía Sheet), D18 (route đối chiếu, vùng ô, giải thích, `batch/undo`), D20, D21, phần đối soát của D9 và A9.
- Gỡ E5, E7 (phần đối soát, nút "Sheet sổ nợ"), `scripts/sheet-capture/` (MAP.md cùng PR).
- Không đổi SQL.
- Điều kiện riêng: lượt audit chuyển hẳn cuối tháng 11 đã chạy và có nhật ký. Đã chạy 10/12/2026 ([nhật ký](../docs/deploys/2026-12-10-audit-chuyen-han-thang-11.md)).
- Chờ chủ sổ rà đối soát tháng 11 ([PLAN](../PLAN.md) P2) rồi mới merge đợt 2 (người dùng chốt 10/12/2026, chat: "Chờ rà P2"). P2 xong
  cùng ngày: web là số đúng từ 1/12, không đối chiếu Sheet nữa ([kết luận](../docs/deploys/2026-12-10-audit-chuyen-han-thang-11.md)).
- Mã làm 10/12/2026 (PR để nháp tới khi rà xong P2). Xóa C7–C12 và phía
  Sheet của C13, C14; ở web xóa `v7_sheet_fix`, `v7_api_doi_chieu`, `v7_sheet_region`, `v7_ai_explain`, phần đối soát của `v7_inbox`,
  `v7_machine`, `v7_booking_view`, máy canh; ở trang xóa tab Số nợ lệch, bảng đối chiếu, khối Sheet cần sửa, phần lượt đối soát và nút
  "Sheet sổ nợ" ở Máy chạy; bản tóm tắt cho quản lý job (Hermes) chỉ còn tình trạng job. Lệch so với bảng D:
  - `/api/v7/sheet/batch/undo` **giữ**: Việc cần làm còn dùng để hoàn tác lần máy ghi giá (`inbox.undo`), không riêng đối chiếu.
  - Khóa Anthropic (A10) **giữ**: trang Nhật ký và Theo dõi việc dùng; hàm đọc khóa chuyển sang `web/v7_nhat_ky.py`.
  - `SQL["create_book_from_sheet"]` bỏ khỏi bảng lệnh API (không route nào gọi); hàm SQL giữ.
  Lên `hao` bằng `Deploy hao`, không đổi unit (mục "Gỡ đối soát theo Sheet sổ nợ (đợt 2…)" của runbook). **ĐÃ TRIỂN KHAI** trên
  `hao` 10/12/2026: ThienThanhLogs/webdebit#962 (`3bb8f613`, merge 22:50 giờ VN); kiểm sau triển khai và lượt so booking chạy tay
  thoát 0 ([nhật ký](../docs/deploys/2026-12-10-go-sheet-dot-2.md)).

**Đợt 3 — gỡ đường giá, phiếu, phụ phí theo tên cột, bảng chi tiết.**

- Gỡ C1–C6, D1–D4 (giữ hàm dùng chung), phần giá, phiếu, header của D9 và D13, phần `price` của D17, route `/api/v7/sheet/prices`, `/prices/conflicts`, `/receipts`, `/receipts/review`, `/tasks/price`.
- Gỡ cờ `prices`, `headers` khỏi `AUTO_KINDS`.
- Gỡ E1–E3, E6, E8; phần giá của A9 và E7.
- Giữ một hàm đọc `prices.json` tối thiểu (chỉ `rows`) cho D14–D16 tới đợt 4.
- Mã làm 11/12/2026, sau khi người dùng chốt bảng chi tiết (chat: "Gỡ hẳn, làm đợt 3"). Xóa C1–C6, `v7_price_queue`,
  `v7_detail_queue`, `v7_header_fees`, phần giá, phiếu, header của `v7_inbox` (bản lưu hộp việc lên phiên bản 2), job `prices` ở Máy
  chạy, nhóm phiếu và giá từ Sheet ở bot (`viec_can_lam`); ở trang xóa giá và phiếu từ Sheet ở Sổ khách, Bảng chi tiết, ô phiếu và giá
  ở Việc cần làm, chip phiếu Sheet ở Bảng thu và Đòi nợ, dòng "Giá Sheet" ở Máy chạy. Lệch so với kế hoạch:
  - Hàm dùng chung (đọc `prices.json` chỉ `rows`, `book_rows`, `targets`, công tắc `debt_sheet_off`) chuyển sang `web/v7_book_match.py`.
  - Máy canh bỏ công tắc `debt-sheet-off` ngay ở đợt này (kế hoạch: đợt 5): nhánh "chưa tắt" chỉ canh runner giá, `prices.json`,
    `receipts.json` và cờ `prices`, `headers`, đều đã gỡ. API vẫn đọc công tắc tới đợt 5.
  - `/api/v7/sheet/batch/undo` vẫn giữ: Việc cần làm dùng để hoàn tác lần ghi giá theo tuyến.
  - Cờ `prices`, `headers` còn trong `WEBDEBIT_AUTO_SHEET` trên `hao` thành cờ lạ, máy bỏ qua; xóa khỏi drop-in ở đợt 5.
  Không đổi SQL, unit hay drop-in; lên `hao` bằng `Deploy hao` (mục "Gỡ đường giá, phiếu… (đợt 3…)" của runbook).

**Đợt 4 — thay lịch sử tab (đủ đường dự phòng ở [phụ thuộc 3](#phụ-thuộc-chéo-phải-tách-trước)).**

- Gỡ đọc `prices.json` ở D14, D15, D16; gỡ E10, R5.
- Kiểm trên bản sao trước rồi mới merge: hàng chờ chuyến bộ ra đúng như trước cho mọi chuyến từ 10/2026, khác biệt chỉ nằm ở chuyến có nút chọn sổ.

**Đợt 5 — dọn `hao` và công tắc.**

- Trên `hao`, chép bằng chứng trước rồi:
  - xóa unit file `webdebit-sheet-prices.*`;
  - sửa `Wants=` của `webdebit-sheet-refresh.service`;
  - xóa drop-in `sheet-region.conf`, `/etc/webdebit/sheet-prices.env` và `.save`, biến `WEBDEBIT_EDIT_LOG_ID`, file trung gian ở bảng B, `debt-sheet-off`;
  - xóa khóa Anthropic nếu người dùng đồng ý.
- Trong mã: bỏ công tắc `debt_sheet_off` ở API, giao diện, máy canh (nhánh "đã tắt" thành mặc định).
- `release-paths.txt`: nếu không unit nào còn nạp loader thì bỏ bốn dòng harness; `test_release_paths` phải xanh.
- Người dùng làm trên Google:
  - tắt trigger Apps Script ghi vết;
  - (tùy chọn) bỏ chia sẻ Sheet sổ nợ cho tài khoản dịch vụ, chỉ khi Sheet CHAU_HAO không nằm cùng file.

**Đợt SQL — không đề xuất.** Xem bảng F. Nếu người dùng muốn gỡ hàm: migration riêng, harness PostgreSQL (`tools/test_pg_*.py`), triển khai tay theo runbook (backup trước, `ON_ERROR_STOP`, `v7_post_deploy_check.sql`, đối soát tổng khách), nhật ký.

### Điều kiện bắt đầu gỡ

1. Có nhật ký tắt máy ngày 1/12 trong `docs/deploys/` (runbook mục "Tắt máy theo Sheet sổ nợ ngày 1/12/2026").
2. Từ giờ tắt máy, ít nhất 3 ngày máy canh không báo lỗi:
   - `journalctl -u v7-watchdog --since "<giờ tắt>"` không có lượt `fail`, không có ping `/fail`;
   - `v7-reconcile-auto` mọi lượt thoát 0 ở chế độ `booking-only`;
   - số dư mọi sổ không đổi ngoài thao tác của người.
3. Đợt 0: ít nhất R1, R3, R4 đã lên `hao`.

PR ThienThanhLogs/webdebit#698 (dòng trạng thái quyết định) đã merge ngày 28/11/2026, không còn chặn việc sửa `docs/decisions/`.

Ngày dự kiến sớm nhất: **4/12/2026**, nếu tắt máy đúng đêm 30/11 và ba ngày 1–3/12 sạch.

Kiểm 10/12/2026, chỉ đọc `hao`: (1) có nhật ký tắt máy; (3) R1–R4 đã lên từ 29/11. (2) Từ giờ tắt máy (07:16 ngày 1/12) tới lượt 11:05
ngày 10/12, `v7-reconcile-auto` chạy 143 lượt `booking-only`, lượt nào cũng `"ok": true`, journal không có lỗi. Máy canh 1–4/12 có lượt
`fail`, nhưng mọi lượt đều về máy Zalo (`msi` im lặng, Zalo chưa mở) và nguồn `CONT_NGUON` không có chuyến mới đầu tháng; không lượt nào
về Sheet sổ nợ, đối soát hay lượt so booking. Số dư từng sổ không đo lại ở lần kiểm này.

## Nguồn quyết định

- [`WEB-CHINH-01`](../docs/decisions/web-chinh-01.md): web là sổ chính thức (ĐÃ CHỐT 25/11/2026); thôi gõ Sheet từ 1/12/2026 (người dùng chốt 25/11/2026); nguyên tắc 1–5, bảng đường chép và mục "Tắt máy ngày 1/12" là ĐỀ XUẤT của Claude.
- Runbook triển khai, mục "Tắt máy theo Sheet sổ nợ ngày 1/12/2026" (CHƯA CHẠY lúc viết).
- [`DU-CHUYEN-01`](../docs/decisions/du-chuyen-01.md), [`LUOI-AN-TOAN-01`](../docs/decisions/luoi-an-toan-01.md), [`XUAT-SO-01`](../docs/decisions/xuat-so-01.md): lưới an toàn sau khi bỏ Sheet, giữ nguyên.
- [`NGUON-CHUYEN-01`](../docs/decisions/nguon-chuyen-01.md): CHAU_HAO là nguồn chuyến, giữ nguyên.
- [`CANH-BAO-01`](../docs/decisions/canh-bao-01.md): máy canh sửa cùng lúc danh sách timer, bản chụp, cờ.
- Spec này không đổi quy tắc tiền. Gỡ các tính năng chỉ còn là mã chết theo các quyết định trên là ĐỀ XUẤT. Thứ tự đợt và từng mục "Giữ/Gỡ" là ĐỀ XUẤT của Claude, chờ người dùng xem.

## Hành vi và bất biến

- Không đợt nào ghi, sửa hay xóa tiền; số dư mọi sổ trước và sau triển khai phải giống hệt.
- VND nguyên, NULL không phải 0, khóa tháng, phân bổ theo nợ cũ trước giữ nguyên. Không đụng đường ghi tiền chung (`paste_trips`, `record_receipt`, `rewrite_trip_fees`, `set_month_lock`).
- Lịch sử chỉ thêm: sự kiện cũ do đường Sheet sinh ra vẫn đọc được và hiện đúng câu.
- Đường CHAU_HAO, lưới booking, lưới an toàn, máy canh, sao lưu chạy liên tục qua mọi đợt. Nếu lượt mỗi giờ hay máy canh lỗi sau một đợt thì dừng, lùi đợt đó.
- Không ghi gì lên Google Sheet. Không xóa file trên `hao` khi chưa chép vào thư mục bằng chứng.
- Không chép tên khách, số tiền hay mã Sheet vào repo, nhật ký hay PR. Chỉ ghi số đếm.

## Tiêu chí nghiệm thu

Giai đoạn 1:

- [x] `specs/go-ma-theo-sheet-so-no.md` theo `specs/_template.md`, trạng thái ĐỀ XUẤT.
- [x] Mỗi thứ đọc Sheet sổ nợ có: gỡ hay giữ, vì sao, đợt nào. Gồm file, hàm, test, unit, timer, cờ `WEBDEBIT_AUTO_SHEET` (`prices`, `headers`), giao diện và chữ, máy canh, tài liệu.
- [x] Ghi rõ phần giữ theo `WEB-CHINH-01`: đường đọc CHAU_HAO, `DU-CHUYEN-01`, lưới an toàn, `webdebit_export_connector.py`, đường dự phòng cho `prices.json`.
- [x] Chỉ đọc mã và `hao`; không xóa mã, không đổi `hao`.
- [x] `npm run check` (Git Bash) và `node scripts/check-secrets.js` xanh trên nhánh của PR.

Mỗi đợt của giai đoạn 2:

- [ ] Test của phần giữ xanh. Đợt 1 thêm test chứng minh entry lượt mỗi giờ không nạp `v7_load_real_copy`. Đợt 4 thêm test hàng chờ chuyến bộ không có `prices.json`.
- [ ] `npm run check` (Git Bash), `node scripts/check-secrets.js` xanh; các check bắt buộc trên GitHub xanh.
- [ ] Đổi `hao`: nhật ký trong `docs/deploys/` với trạng thái trước, lệnh, kiểm sau, số dư mọi sổ không đổi (tổng đếm, không ghi số tiền).
- [ ] Sau triển khai: `Deploy hao` xanh; lượt `v7-reconcile-auto` kế tiếp thoát 0; máy canh lượt kế không gửi email; ba trang Sổ khách, Việc cần làm, Máy chạy mở được trên `hao` (cổng 8443) và không còn khối của phần đã gỡ.
- [ ] Giao diện: không còn chữ chỉ người dùng ghi trên Sheet sổ nợ; nhãn Lịch sử cũ hiện như trước.

## Phạm vi agent

Mục này là hợp đồng với agent thực hiện.

- Agent: claude (từ 29/10/2026 theo [`CLAUDE-ALL-01`](../docs/decisions/claude-all-01.md)).
- Review: opus. Đợt 2–4 chạm đường ghi tiền theo Sheet và phân bổ (gỡ, không thêm).
- Được sửa:
  - giai đoạn 1: chỉ `specs/go-ma-theo-sheet-so-no.md`;
  - giai đoạn 2: file của đúng đợt theo bảng A–G, mỗi đợt một PR.
- Ngân sách diff: giai đoạn 1 một file. Mỗi đợt: xóa không giới hạn; thêm hoặc sửa ≤ 400 dòng (không tính test bị xóa).
- Lệnh kiểm (từ gốc worktree, Git Bash, `VIRTUAL_ENV` trỏ venv của checkout chính, `ruff` đúng bản ghim ở `requirements-dev.txt` đứng đầu PATH):
  - `npm run check`
  - `node scripts/check-secrets.js`
  - đợt có SQL (không đề xuất): harness PostgreSQL `tools/test_pg_*.py` liên quan.
- Cấm:
  - Thêm dependency, framework, layer mới.
  - Đổi quy tắc tiền, schema, quyền, `tools/v7_load*`.
  - Gỡ đường đọc CHAU_HAO, `DU-CHUYEN-01`, lưới an toàn, `webdebit_export_connector.py`.
  - Xóa test của phần giữ.
  - Ghi Google Sheet. Xóa dữ liệu trên `hao` chưa chép bằng chứng. Chạm schema `tien`.
  - Sửa tài liệu phiên khác đang giữ (mục G).
- Khi cần vượt phạm vi: dừng, ghi câu hỏi vào mục dưới.

## Hoàn tác

- Giai đoạn 1: revert PR, không đụng dữ liệu.
- Mỗi đợt: revert PR (mã về như cũ, `Deploy hao` tự triển khai lại). Thay đổi trên `hao` lùi theo nhật ký của đợt: trả drop-in, unit, file môi trường từ thư mục bằng chứng, `daemon-reload`, restart.
- Lùi cả việc tắt máy (người nhập quay lại gõ Sheet) theo mục "Lùi lại" của runbook tắt máy. Chỉ làm trọn được trước đợt 2. Sau đó phải revert PR của các đợt đã gỡ trước: đợt 2 bỏ mã đối soát, đợt 3 bỏ mã đọc giá và phiếu.

## Bằng chứng

Giai đoạn 1, ngày 28/11/2026, chỉ đọc:

- Mã: `main` tại `d33abc1`. Dò import (`grep` theo `import`/`from` cho từng module), route trong `web/v7_ledger_api.py`, chữ "Sheet" trong `preview/*.js` (trừ test), hàm trong `schema/v7_schema_current.pgsql`.
- `hao`, qua `ssh`, không in giá trị bí mật:
  - Timer và unit: `systemctl list-timers --all`, `list-units`, `list-unit-files` cho `v7-*` và `webdebit-*`.
  - Định nghĩa unit: `systemctl cat` cho runner giá, Làm mới, đối soát, máy canh, hai runner CHAU_HAO.
  - Drop-in của API: tên file, nội dung `auto-sheet.conf`, `sheet-region.conf`, `sheet-refresh.conf` (giá trị biến che).
  - Tên biến (không giá trị) trong `sheet-sync.env`, `sheet-prices.env`, `alert.env`.
  - Danh sách `/var/lib/webdebit-sheet-sync/` và `/etc/webdebit/` (tên, chủ, cỡ, giờ).
  - Số đếm từ `reconcile.json` lượt 22:15 (242 khớp, 5 lệch tổng, 4 chỉ có web) và `prices.json` (253 tab, 10.831 dòng).
- Không có unit `v7-zalo-*` trên `hao` (bot Zalo chưa chạy).
- Fixture, tích hợp, live: chưa chạy gì. Mọi kết luận "sau khi tắt máy" (R1–R6) là đọc mã, chưa kiểm trên bản thử.
- Kiểm của PR (28/11/2026, Git Bash, nhánh đã rebase lên `da26ea0`): `npm run check` xanh, `exit=0`. Gồm lint, 2138 unittest (19 bỏ qua), 366 test JS, 637 test trình duyệt. `node scripts/check-secrets.js` sạch, cả diff đã stage lẫn `--all`.

## Câu hỏi mở

1. ~~Báo cáo tháng sau 1/12 (R2)~~: người dùng đồng ý 29/11/2026 bỏ cột Sheet, chỉ so booking với web ([`BAO-CAO-THANG-01`](../docs/decisions/bao-cao-thang-01.md)). Cột và chữ ở spec trang; người dùng xem lại trên `hao` sau 1/12.
2. ~~Bảng chi tiết (SO-CHI-TIET-01, R3)~~: người dùng chốt gỡ hẳn 11/12/2026 (chat: "Gỡ hẳn, làm đợt 3"); gỡ ở đợt 3.
3. `prices.json` (phụ thuộc 3): ĐỀ XUẤT gỡ ở đợt 4 khi có nút chọn sổ cho `NO_TAB` và đo lại đủ. Cách khác: giữ đóng băng lâu dài.
4. Ba hàm SQL chỉ phục vụ Sheet (bảng F): ĐỀ XUẤT giữ, không thu quyền.
5. ~~Khóa Anthropic (A10)~~: không còn là câu hỏi; từ khi có trang Nhật ký và Theo dõi việc, khóa có việc khác, giữ (10/12/2026).
6. Trigger Apps Script ghi vết và chia sẻ Sheet sổ nợ cho tài khoản dịch vụ: người dùng làm trên Google; Claude không có quyền. Ngày khóa Sheet chỉ xem vẫn CÒN MỞ ở `WEB-CHINH-01`, ngoài spec này.
7. Chữ "Sheet" chỉ nguồn booking CHAU_HAO (E12, ví dụ "Lấy Sheet / Giữ web" ở chi tiết chuyến): `WEB-CHINH-01` nói đổi chữ theo nguyên tắc 3. Đổi thành gì ("booking", "file nguồn", "CONT_NGUON")? Chức năng giữ.
