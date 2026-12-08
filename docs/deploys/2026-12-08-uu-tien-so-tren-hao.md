# Ưu tiên sổ trên `hao`: dừng êm giữ lệnh đang chạy, ổ và RAM cho sổ, log câu chậm (8/12/2026)

**ĐÃ CHẠY trên `hao` 8/12/2026, khoảng 16:55–18:10 giờ VN.** Không migration, không đổi DB, không ghi tiền, không ghi Sheet.
Chỉ đổi cấu hình systemd, bộ lập lịch ổ và cấu hình log của PostgreSQL. Claude làm theo [`TU-LAM-01`](../decisions/tu-lam-01.md)
sau lượt rà ổn định tuần đầu web là nơi nhập duy nhất; người dùng cho chạy ("Làm luôn", chat 8/12/2026).

| Mục | Nội dung |
| --- | --- |
| Bằng chứng | `/srv/v7/backup-20261208-uu-tien/` (700 root): `systemctl cat`/`show` của API, PostgreSQL và hai slice, bộ lập lịch ổ, `conf.d` cũ (trống), `pg_settings` log, `oom_score_adj` trước khi đổi |
| Release | Không đổi; API chạy mã của `main` như trước |

## Vì sao

- **Dừng êm không giữ được lệnh đang chạy.** Unit API để `KillMode=control-group` mặc định: SIGTERM tới cả các tiến trình psql
  con, nên lệnh đọc dở bị cắt ngay giây `Stopping`. Từ 1/12 có 14 dòng `psql lỗi get_ledger: không có stderr` (thêm
  `get_read_stamp`, `list_legacy_trip_refs`) đúng giây khởi động lại, và 98 lần dừng êm có trung vị 0 giây: không còn yêu cầu
  nào để chờ vì psql đã chết. [Spec KHOI-DONG-LAI-01](../../specs/v7-api-khoi-dong-lai.md) hứa lệnh đang chạy không bị cắt.
- **Sổ chậm khi `hao` thiếu RAM.** 12:30–12:50 cùng ngày: iowait 49–59%, swap-out tới 628 trang/giây, ổ bận 72% (sar); 59 yêu
  cầu chậm hoặc 503, một lệnh ghi phụ phí bị PostgreSQL hủy (`57014`), máy canh báo web không trả lời lúc 12:48. Bộ nhớ đã cam
  kết 125–128% của RAM + swap; PostgreSQL có 41 MB bị đẩy ra swap. Ổ HDD dùng `mq-deadline` nên mọi việc tranh ổ ngang nhau.
- **Không tra được câu chậm.** `log_min_duration_statement` và `log_lock_waits` tắt.

## Đã làm

Mọi file mới, không sửa file nào đang có. Mỗi file có chú thích dẫn về trang này và cách gỡ.

1. `/etc/systemd/system/v7-ledger-api.service.d/dung-em.conf`: `KillMode=mixed`. SIGTERM chỉ tới tiến trình chính; psql của
   yêu cầu đang chạy chạy hết trong lúc dừng êm (tối đa 25 giây). Tiến trình chính thoát thì systemd SIGKILL phần còn lại
   (psql của lượt nền hộp việc), như trước. `daemon-reload`, không khởi động lại.
2. Ưu tiên ổ và RAM cho sổ:
   - `/etc/systemd/system/v7-ledger-api.service.d/uu-tien.conf`: `IOWeight=10000`, `MemoryLow=256M`, `OOMScoreAdjust=-500`
     (tiến trình đang chạy đổi ngay bằng `choom -n -500`).
   - `/etc/systemd/system/postgresql@18-main.service.d/webdebit-uu-tien.conf`: `IOWeight=10000`, `MemoryLow=512M`. Không đổi
     OOM của PostgreSQL: unit gốc đã để postmaster `-900`, các backend `0`.
   - `/etc/systemd/system/system-postgresql.slice.d/webdebit-uu-tien.conf`: `IOWeight=10000`, `MemoryLow=512M`;
     `/etc/systemd/system/system.slice.d/webdebit-uu-tien.conf`: `MemoryLow=768M`. Cần vì `memory.low` của một cgroup chỉ có
     tác dụng trong phần bảo vệ của cgroup cha (cgroup v2, `memory_recursiveprot`).
   - Ổ quay dùng BFQ: `/etc/udev/rules.d/60-webdebit-bfq.rules` (lúc khởi động), `/etc/modules-load.d/webdebit-bfq.conf`,
     `modprobe bfq` rồi ghi `bfq` vào `/sys/block/sda/queue/scheduler` (ngay). `mq-deadline` không theo `IOWeight`.
     `udevadm verify` đạt.
   - `IOWeight=1000` lúc đầu chỉ thành `io.bfq.weight` 181 (systemd đổi thang 1–10000 sang 1–1000 của BFQ); đã nâng lên 10000 →
     1000, gấp 10 lần mỗi việc khác cùng cấp (container, dịch vụ khác). BFQ chia theo tỉ lệ, việc khác vẫn có phần.
3. `/etc/postgresql/18/main/conf.d/webdebit-log-cham.conf` (644 `postgres`): `log_min_duration_statement = 2000`,
   `log_lock_waits = on` (chờ khóa quá `deadlock_timeout` 1 giây). `pg_file_settings` không lỗi, `systemctl reload
   postgresql@18-main`; `pg_settings` nguồn `configuration file`, không cần khởi động lại. Câu chậm ghi cả nội dung lệnh (có
   payload sổ) vào `/var/log/postgresql/` (640 `postgres:adm`), như các dòng lỗi vẫn ghi; một lệnh gắn ảnh phiếu chậm quá 2 giây sẽ
   ghi cả ảnh base64 vào log.

## Kiểm

- Sau khi áp: `KillMode=mixed`; `io.bfq.weight` 1000 ở API, slice và unit PostgreSQL; `memory.low` 768M/512M/512M/256M đúng
  từng cấp; `oom_score_adj` API -500; bộ lập lịch `[bfq]`; `/healthz` 200; PostgreSQL `active`, log ghi `parameter ... changed`.
- **Dừng êm giữ lệnh đang chạy (18:09 giờ VN).** Từ PC qua cổng 8443, ba luồng gọi liên tục `GET /api/v7/ledger/events` của một
  sổ đang dùng (hàm không qua bộ nhớ đọc, mỗi lần một psql), `systemctl restart v7-ledger-api` một lần giữa chừng: 193/193 lần
  200, lâu nhất 2,4 giây. Journal: `dừng êm xong sau 0.5 giây` (API chờ yêu cầu dở, trước đây 0,0), không dòng `psql lỗi`; log
  PostgreSQL không `connection to client lost` hay `Broken pipe` quanh lần đó. Lần thử đầu (17:34) gửi sai tên tham số, mọi lần
  422, không tính; nó vẫn làm API khởi động lại một lần.
- Ưu tiên ổ/RAM chưa có lượt tải nặng để đo; xem mục CÒN MỞ.

## Rollback

- Dừng êm: xóa `dung-em.conf`, `daemon-reload`.
- Ưu tiên: xóa ba file `webdebit-uu-tien.conf`, `uu-tien.conf` của API, `daemon-reload`; `echo mq-deadline >
  /sys/block/sda/queue/scheduler`, xóa `60-webdebit-bfq.rules` và `webdebit-bfq.conf`.
- Log: xóa `webdebit-log-cham.conf`, `systemctl reload postgresql@18-main`.

## Gói cấu hình

Hai drop-in của API và file `conf.d` nằm trong gói cấu hình (`/etc/systemd/system/v7-*`, `/etc/postgresql/18/main`). Drop-in của
PostgreSQL, hai slice, luật udev và `modules-load.d` **không** nằm trong gói: [dựng lại máy](../rebuild-hao.md) bước 20 dẫn về
trang này.

## CÒN MỞ

- Đo lại lần `hao` thiếu RAM tiếp theo (sar iowait/swap cùng lúc với số yêu cầu chậm, 503 trong journal API) để biết ưu tiên có
  giữ được sổ nhanh không. Không giải quyết gốc: `hao` 7,3 GB RAM, một HDD, chạy cả các dịch vụ không phải sổ.
- Đọc câu chậm: `sudo grep duration: /var/log/postgresql/postgresql-18-main.log`; nếu log quá ồn thì nâng ngưỡng.
