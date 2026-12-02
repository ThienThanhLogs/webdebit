# Dấu dữ liệu theo từng sổ (HIEU-NANG-03) lên hao (2/12/2026)

**ĐÃ CHẠY trên `hao` lúc 02:16 UTC (09:16 giờ VN) ngày 2/12/2026**, sau khi PR merge qua merge queue. Theo
[`DEPLOY-CLAUDE-01`](../decisions/deploy-claude-01.md) và [runbook](../v7-deploy-runbook.md) mục "Dấu dữ liệu theo từng sổ
(HIEU-NANG-03)". Người dùng bỏ đóng băng `DONG-BANG-01` cho phạm vi này (chat 1/12/2026); [spec](../../specs/hieu-nang-03.md).

| Mục | Kết quả |
| --- | --- |
| PR / release | ThienThanhLogs/webdebit#744, merge `054e8d23` qua merge queue; release tay `054e8d23` |
| Migration | `2026-12-01-v7-dau-theo-so.sql`, SHA-256 `4379d548cfc6ac0f…`, trùng bản trong commit merge và bản đã thử |
| Checker / bảng băm | `v7_post_deploy_check.sql` `61c92921cec6…`, `v7_catalog_manifest.json` `c602b725708e…` (commit merge) |
| Ghi tiền | Không. Chỉ thêm hàm đọc `get_ledger_stamp(bigint)`; dữ liệu trước = sau |

## Thử trên bản sao (1/12/2026)

- Dump `webdebit_v7`, khôi phục vào DB thử, thu `CONNECT`, `ANALYZE`; áp migration ba lượt (chạy lại được).
- `get_ledger_stamp` trả md5 cho 253/253 sổ, giống nhau giữa hai lần gọi; 222 dấu khác nhau (dấu trùng chỉ ở các sổ rỗng; khóa
  bộ nhớ có mã sổ nên không lẫn). Dấu vân tiền trùng trước/sau. Rollback bỏ được hàm, áp lại được.
- Mỗi lần lấy dấu một sổ trung bình 8,1 ms, chậm nhất 13 ms (dấu chung 67 ms).
- Checker trên DB thử chỉ báo view `v_vat_row_legacy` lệch bảng băm, giống đợt SO-DOC-NHANH (do dump/khôi phục); DB thật đạt.
  Đã xóa DB thử.

## DB thật (02:16:28–02:16:30 UTC)

- Hàm đọc nên không dừng API; 0 phiên khác đang chạy lúc bắt đầu.
- Dump ngay trước (SHA-256 `f00b5740e9777628…`), áp với `ON_ERROR_STOP`: 103 ms.
- Dấu vân (số sổ, nợ theo tháng, tổng theo khách, event, version) trùng trước/sau: không có ghi chen. Dấu ra đủ 253/253 sổ, đúng
  dạng md5. Checker đạt (`OK catalog_manifest`).
- Lấy dấu cả 253 sổ (mỗi sổ nhỏ nhất của 3 lần): trung bình 8,4 ms, chậm nhất 14,9 ms.

## Release

- Release tay `054e8d23` bằng gói `scripts/deploy/release-paths.txt` của commit merge qua `webdebit-release.sh deploy` dưới
  `webdebit-deploy` (release trước `d309eec6`): `auto-releases/current` và `.release-sha` = `054e8d23`, API `active` lại lúc
  02:16:52 UTC, `/healthz` 200. Journal không có dòng "dấu theo sổ không dùng được" hay Traceback. Cảnh báo không dọn được vài
  release cũ có file của user khác (có từ trước).
- `Deploy hao` của `054e8d23` dừng ở cổng SQL là chủ ý (hai lượt).

## Đo lại

`curl` qua Tailscale tới cổng 8443, cùng cách đo trong spec. Bảng trước lấy từ spec (1/12/2026, bản `fd27fa3`).

Sau triển khai: vòng đọc 10 phút (02:21–02:31 UTC, 193 vòng, mỗi vòng 5 lượt đọc). Trong lúc đo, người dùng ghi 3 lệnh phụ
phí chuyến vào sổ 107 (02:24:24, 02:24:59, 02:26:35); trước đó lúc 02:17 có 3 lượt dán vào sổ 79, 149, 155 ghi thẳng DB.

| Đọc | Trước: trúng / sau lệnh ghi bất kỳ | Sau: lúc yên (trung vị, p90) | Sau: lượt đầu sau lệnh ghi ở sổ khác |
| --- | --- | --- | --- |
| Sổ lớn `?book=1` (104, 155) | 0,12–0,19 s / 0,79–0,96 s | 0,16 s, 0,19 s | 0,15–0,23 s (vẫn trúng) |
| Sổ lớn đầy đủ (79, có phần chiếu) | 0,14–0,18 s / 0,92–2,03 s | 0,18 s, 0,26 s | 0,60–0,72 s (tính lại phần chiếu) |
| `dashboard` | 0,06–0,07 s / 0,71–1,25 s | 0,12 s, 0,13 s | 1,34–1,45 s nếu đọc trong ~3 s sau lệnh ghi |
| `dashboard/debt` | 0,06–0,07 s / 0,71–1,25 s | 0,06 s, 0,12 s | 0,64–0,68 s trong ~2 s; 0,18 s ở lần thứ ba (đã tính sẵn) |

- Bộ nhớ theo sổ chạy đúng: ghi vào sổ 107 không làm sổ 104, 155 phải tính lại.
- Sổ đầy đủ chỉ còn tính lại phần chiếu (dấu chung), `get_ledger` của sổ đó và các sổ khác lấy từ bộ nhớ: 0,6–0,7 s thay vì
  0,9–2 s.
- Tổng quan: luồng nền tính sẵn sau lệnh ghi (lần thứ ba `dashboard/debt` đã trúng), nhưng chậm hơn 2 giây dự kiến. Nguyên nhân
  đo được trên `hao`: trang gửi `POST /api/v7/presence` khoảng 0,77 lần/giây (231 lượt trong 5 phút, khi có một người mở web), mỗi
  lượt đánh thức lại luồng tính sẵn và bỏ dấu đọc đang dùng lại, nên luồng nền không có 2 giây yên (chờ tới mốc 15 giây), và lượt
  trúng lúc yên phải lấy lại dấu chung (0,12 s thay vì 0,06 s). Sửa trong PR mang nhật ký này: presence chỉ ghi RAM nên không bỏ dấu,
  không đánh dấu hộp ngoại lệ, không đánh thức luồng nền. Bản sửa không có SQL, tự triển khai qua `Deploy hao`.

Bằng chứng ngoài Git: `/srv/v7/backup-20261201-dau-theo-so/` trên `hao` (thư mục 700): dump, dấu vân, dấu 253 sổ của bản sao và
DB thật, log checker, kịch bản `thu.sh`, `ap.sh`, `do-dau.sql`.

## Rollback

- **DB:** `2026-12-01-v7-dau-theo-so.rollback.sql` (bỏ hàm; đã thử trên bản sao).
- **Code:** `webdebit-release.sh deploy d309eec615dd5169f83d2077a42cf8755f83d1d1` (release trước). Lùi DB thì lùi code cùng lúc
  (bảng băm hàm); chỉ lùi code thì DB thừa hàm, không hại.

## Còn mở

- Đo lại Tổng quan sau khi bản sửa presence lên `hao`: lượt đầu sau lệnh ghi hơn 2 giây phải trúng.
- Sổ đầy đủ vẫn khóa phần chiếu theo dấu chung, nên lượt mở sổ đầu tiên sau lệnh ghi ở bất kỳ sổ nào tính lại phần chiếu
  (0,6–0,7 s ở sổ lớn; lượt đọc ngay sau lệnh ghi dùng `?book=1` nên không chờ phần này). Đợt gỡ mã theo Sheet sổ nợ
  ([spec](../../specs/go-ma-theo-sheet-so-no.md), A4) giữ bốn phần chiếu `text,trips,road,ps` vì chúng đọc CHAU_HAO, nên chỗ này
  không tự hết sau đợt gỡ.
