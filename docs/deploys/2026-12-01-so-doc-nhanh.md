# Mở sổ lớn tính nợ tháng một lần (SO-DOC-NHANH) lên hao (1/12/2026)

**ĐÃ CHẠY trên `hao` lúc 12:19 UTC (19:19 giờ VN) ngày 1/12/2026**, ngay sau khi merge. Theo
[`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md) và [runbook](../v7-deploy-runbook.md) mục "Mở sổ lớn tính nợ tháng
một lần (SO-DOC-NHANH)". Người dùng duyệt sửa trong đóng băng `DONG-BANG-01` (chat 1/12/2026).

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#742, merge `d309eec6` qua merge queue; release tay `d309eec6` |
| Migration | `2026-12-01-v7-so-doc-nhanh.sql`, SHA-256 `b9e9db9a5ae3258f…`, trùng bản trong commit merge và bản đã thử |
| Checker / bảng băm | `v7_post_deploy_check.sql` `befaed234138…`, `v7_catalog_manifest.json` `444100f3413d…` (commit merge) |
| Ghi tiền | Không. Chỉ thay thân hàm đọc `get_ledger`; dữ liệu trước = sau |

## Thử trên bản sao

- Dump `webdebit_v7`, khôi phục vào DB thử, thu `CONNECT`, `ANALYZE`; áp migration hai lượt.
- `get_ledger` 253 sổ trùng từng byte trước/sau; dấu vân tiền trùng; rollback rồi áp lại cũng trùng từng byte.
- Thời gian (mỗi sổ lấy nhỏ nhất của 3 lần): sổ 82 (sổ có VAT, nhiều tháng) 841 → 383 ms; các sổ khác gần như không đổi;
  cả 253 sổ một lượt 19,3 s → 19,1 s. Sổ lớn nhất (79) ~480 ms, chủ yếu dựng JSON và ~3.500 lần `_legacy_current`.
- Checker trên DB thử báo view `v_vat_row_legacy` lệch bảng băm; DB thật trùng bảng băm (cùng md5 với manifest), nên lệch
  này do dump/khôi phục, không do migration. Đã xóa DB thử.

## DB thật (12:19:16–12:19:57 UTC)

- Hàm đọc nên không dừng API; 0 phiên khác đang chạy lúc bắt đầu.
- Dump ngay trước (SHA-256 `043d13deab847603…`), áp với `ON_ERROR_STOP`: 133 ms.
- Dấu vân trùng trước/sau (không có ghi chen); `get_ledger` 253 sổ trùng từng byte; checker đạt.
- Sau áp, sổ 82 ra khỏi nhóm 5 sổ chậm nhất; sổ chậm nhất ~520 ms.

## Release

- Release tay `d309eec6` bằng gói `scripts/deploy/release-paths.txt` của commit merge qua `webdebit-release.sh deploy` dưới
  `webdebit-deploy`: `current` và `.release-sha` = `d309eec6`, `/healthz` 200, API `active`. Cảnh báo không dọn được vài
  release cũ có file của user khác (có từ trước).
- `Deploy hao` của `d309eec6` dừng ở cổng SQL là chủ ý.

Bằng chứng ngoài Git: `/srv/v7/backup-20261201-so-doc-nhanh/` trên `hao` (thư mục 700): dump, dấu vân, ảnh `get_ledger`
trước/sau của bản sao và DB thật, checker, kịch bản `thu.sh`, `ap.sh`, `do-so.sql`.

## Rollback

- **DB:** `2026-12-01-v7-so-doc-nhanh.rollback.sql` (trả `get_ledger` bản `vat-so-goc`, đã thử trên bản sao).
- **Code:** `webdebit-release.sh deploy 7abf93ea15ce9779da8d9ad795c09e25726339a8` (release trước). Lùi DB thì lùi code cùng
  lúc (bảng băm hàm).

## Còn mở

- Sổ lớn nhất vẫn ~0,5 s mỗi lần đọc lại sau ghi; muốn nhanh hơn phải gộp lần gọi `_legacy_current` và view nợ (đổi lớn
  hơn, chưa làm).
