# Cột Cước tàu, Nội địa (COT-CUOC-TAU-01) lên hao và chép số sổ 149 theo Excel (16/12/2026)

**ĐÃ TRIỂN KHAI trên `hao` lúc 08:57–09:02 UTC, ĐÃ GHI SỐ lúc 09:05–09:08 UTC ngày 16/12/2026 (16:08 giờ VN), ĐÃ KIỂM CHỨNG (bảng
dưới).** Người dùng giao trong chat cùng ngày: làm sổ 149 khớp file Excel của người lập sổ, sửa cả các cột để người đó điền như
Excel. Claude làm theo [`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md), [`TU-LAM-01`](../decisions/tu-lam-01.md) và
[runbook](../v7-deploy-runbook.md#cột-cước-tàu-nội-địa-cot-cuoc-tau-01--nâng-db-đang-có).

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#1043 (merge `02b5fd2a`); release tay lên bản thử rồi máy thật. Trước đó: `57474ce5` |
| Vì sao làm tay | Diff có migration nên `Deploy hao` dừng ở cổng SQL, đúng thiết kế |
| Migration | `2026-12-16-v7-cot-cuoc-tau.sql`, SHA-256 `59890946c9dbb711…`; trùng giữa commit và `hao`, cả bảng băm |
| Kiểm trước | Danh mục chưa có loại tên "Cước tàu"; `v7_migrate.py status` hai DB chỉ có file này "chưa áp", bốn file cũ không rõ như đã biết |
| Phiên khác | Không có phiên điều phối hay lượt `v7_migrate.py`, release nào đang chạy |

## Triển khai

- **Bản thử:** áp 150 ms, `CHECKER đạt`; release `kiểm sau deploy ĐẠT`.
- **DB thật:** `--dry-run` mã 0; sao lưu đọc lại được (dump SHA-256 `197e308d17ce9ac1…`); áp 721 ms; `TỔNG KHÁCH trước/sau: trùng
  (257 sổ)`; `CHECKER đạt`. Chỉ đổi số dòng của danh mục loại phí, bảng ghi migration và bảng mới.
- **Release máy thật:** 09:02 UTC; `current` = `02b5fd2a`; API và bot active; `/healthz` 200; journal không có Traceback.

## Chép số sổ 149

Kịch bản chạy dưới `v7app`, dùng đúng các lệnh web dùng, người làm `claude`. Chạy thử trọn vẹn trên DB bản thử trước, sau đó sao lưu
(`v7-backup-hourly`, thành công) rồi chạy trên máy thật.

1. Mở khóa tháng 10 và 11, sửa đơn giá 24 chuyến (2 và 22) bằng cột tổng của Excel, khóa lại.
2. Thêm loại phụ phí "Phí phát sinh"; sổ 149 có hai cột riêng: Phí phát sinh, Cước tàu.
3. Tháng 12: ghi Nội địa cho 5 chuyến và Cước tàu cho 2 chuyến Excel đã có số.
4. Bật VAT 8% trên cả chuyến từ tháng 12/2026. Tháng 11 trở về trước đơn giá đã gồm VAT nên không bật.

| Kiểm (đọc lại sổ sau khi ghi, so từng container với Excel) | Kết quả |
| --- | --- |
| Chuyến web có trong Excel với đủ số | 49 chuyến, lệch tối đa 2 đồng mỗi chuyến |
| Chuyến Excel chưa điền cước tàu | 3; Excel đang tính thiếu phần dịch vụ hải quan, web đang tính cả cước tàu |
| Chuyến chỉ web có | 10 |
| Phí bảo hiểm chỉ web có | 13 chuyến |
| Phần chênh tổng còn lại | Bằng đúng 5 container web để ở sổ 148, lệch làm tròn 5 đồng |
| Tổng các sổ khác | 257 sổ, chỉ sổ 149 đổi |
| Khóa tháng | Như trước khi ghi |

## Bằng chứng và rollback

- `/srv/v7/backup-20261216-cot-cuoc-tau/` (dump ngay trước migration, log) và `/srv/v7/backup-20261216-kk-149/` (kịch bản, kế hoạch
  từng chuyến, sổ 149 và tổng mọi sổ trước và sau, log). Thư mục 700 trên `hao`, ngoài Git.
- **Số:** giá cũ từng chuyến nằm trong kế hoạch và Lịch sử sổ; đặt lại bằng lệnh sửa giá, tắt VAT từ tháng 12, xóa trắng ô Cước tàu.
- **DB, code:** `2026-12-16-v7-cot-cuoc-tau.rollback.sql` chỉ chạy được khi không còn khoản Cước tàu; lùi DB thì lùi code cùng lúc.

## Còn mở

- Mười chuyến chỉ web có và ba chuyến thiếu cước tàu: người lập sổ điền tiếp tiền. Danh sách container giữ theo booking, không thêm
  bớt theo Excel (người dùng chốt 16/12/2026), gồm cả năm container web để ở sổ 148.
- Bảo hiểm: người dùng đã chốt bỏ, xem mục cuối.

## Bỏ bảo hiểm ở sổ 149 (09:37–09:38 UTC cùng ngày)

Người dùng chốt "Bỏ bảo hiểm" cho sổ này ([`BAO-HIEM-ZALO-01`](../decisions/bao-hiem-zalo-01.md)): Excel của người lập sổ không tính khoản đó.

1. Chạy thử trọn vẹn trên DB bản thử, rồi sao lưu (`v7-backup-hourly`, thành công) và chạy thử không ghi trên máy thật.
2. Hủy 13 khoản Bảo hiểm do job giấy Zalo thêm (7 khoản tháng 11, 6 khoản tháng 12) bằng lệnh `void_trip_fee` của web, người làm
   `claude`. Tháng 11 mở lúc hủy rồi khóa lại.
3. Kiểm sau khi ghi: sổ không còn khoản Bảo hiểm; nợ giảm đúng bằng tổng 13 khoản; 256 sổ còn lại không đổi tổng; khóa tháng như
   trước. 49 container có ở cả hai bên bằng Excel từng đồng. Phần còn lệch là container chỉ có ở một bên và ba container Excel chưa
   điền cước tàu.

Bằng chứng: `/srv/v7/backup-20261216-kk-149-bao-hiem/`. Máy thôi ghi phí và thôi nhắc ở sổ này theo `NO_CHARGE_BOOKS`.

**Thấy thêm, chưa sửa:** bản `insurance_post.py` chép tay trong `~/webdebit-insurance/tools/` còn nhập `v7_price_queue`, module đã gỡ
ngày 11/12/2026 (ThienThanhLogs/webdebit#988). Bước nhập giấy và bước ghi phí dừng ở dòng nhập đó từ bản này, cho mọi sổ. Máy canh có
báo. Trong hộp tải chưa có PDF nào mới hơn 11/12/2026. Cách sửa: chép lại file từ repo, bản trong repo đã đổi.
