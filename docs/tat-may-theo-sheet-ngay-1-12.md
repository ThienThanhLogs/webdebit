# Ngày 1/12/2026: tắt máy theo Sheet sổ nợ (bản cho agent chạy)

**Bước 1–7 đã chạy và đạt sáng 1/12/2026**, xem [nhật ký](deploys/2026-12-01-tat-may-theo-sheet.md). Không chạy lại. Lệnh
bước 4, bước 6 và lùi bước 4 dưới đây đã sửa theo lượt chạy đó.

Người dùng chốt 29/11/2026 (chat): từ tối 29/11 không còn dùng Claude. Ngày 1/12 người dùng giao Codex, hoặc một người biết
dòng lệnh, chạy đúng file này. Nội dung lấy từ [runbook](v7-deploy-runbook.md#tắt-máy-theo-sheet-sổ-nợ-ngày-1122026-web-chinh-01--chưa-chạy)
và [nhật ký diễn tập 29/11](deploys/2026-11-29-dien-tap-duong-nhap-tien.md), nơi 7 bước đã được chạy thử trên bản sao dữ liệu
thật: tổng nợ 251/251 sổ không đổi. Lệnh dưới đây đã đối chiếu với cấu hình thật trên `hao` ngày 29/11/2026.

**Việc này làm gì:** theo [`WEB-CHINH-01`](decisions/web-chinh-01.md), từ 1/12 không ai gõ Sheet sổ nợ nữa, nên tắt mọi máy đọc
Sheet sổ nợ: máy chép giá, chép phiếu, đối soát so Sheet. **Giữ** mọi máy đọc file nguồn chuyến CHAU_HAO (chuyến biển, chuyến
bộ, bảng PS) và phép so sổ web với booking. Không đổi DB, không đổi bản mã đang chạy, không đụng tiền.

## Quy tắc khi chạy (đọc trước)

1. Làm đúng thứ tự, từng bước một. Mỗi bước có **Đạt khi**. Không đạt thì dừng, lùi đúng bước đó theo mục [Lùi lại](#lùi-lại),
   rồi báo người dùng. Không tự sửa mã, không đổi cách làm, không thử cách khác.
2. Không được làm: ghi hay sửa DB, chạy loader, đổi release, xóa `prices.json`, đổi tên tiêu đề trong runbook (link sẽ gãy),
   đụng dữ liệu sổ tiền (schema `tien`).
3. Không chép tên khách, số tiền, số container, IP, tên miền tailnet hay link ping vào repo hoặc báo cáo. Chỉ ghi số đếm.
4. Chạy lệnh trong **Git Bash** (`D:\Git\bin\bash.exe`), không chạy trong PowerShell: ở PowerShell, `bash` là WSL. Nếu chỉ gọi
   được PowerShell: chép từng khối lệnh vào một file, ví dụ `C:\temp\buoc-1.sh`, rồi chạy `& 'D:\Git\bin\bash.exe' C:\temp\buoc-1.sh`.
5. `ssh hao` đã cấu hình sẵn trên PC này (khóa SSH, `sudo -n` không hỏi mật khẩu). Giờ trên `hao` là UTC; giờ VN = UTC + 7.

## Khi nào chạy

- **Sau** lượt đối soát cuối có giá trị, 22:05 tối 30/11 (giờ VN). Trước 22:30 ngày 30/11 thì không chạy.
- Đẹp nhất là sáng 1/12, **trước 07:00**: máy đối soát chỉ chạy mỗi giờ phút :05, từ 7 tới 22 giờ.
- Muộn hơn vẫn được. Máy theo Sheet chỉ *thêm* cái web chưa có, không bao giờ ghi đè, nên chạy trễ vài giờ không hại số liệu.
  Nếu làm trong khoảng 7–22 giờ: chạy bước 2 tới bước 5 liền nhau, tránh mấy phút quanh phút :05.

## Sổ có VAT báo lệch là đúng (thêm 30/11/2026)

Sổ web đã cộng VAT được từ 30/11/2026 ([nhật ký](deploys/2026-11-30-vat-so.md), [`VAT-SO-01`](decisions/vat-so-01.md)). Sổ
bật VAT thì Còn nợ trên web gồm VAT còn Sheet sổ nợ không có, nên đối soát xếp sổ đó vào `LECH_TONG`.

- Lúc 10:35 ngày 30/11 chỉ sổ mã 82 có mốc VAT (từ tháng 11/2026, trên đơn giá, bật lúc 09:44). Ở lượt 10:05, độ lệch web −
  Sheet đúng bằng tổng VAT của sổ, và máy không ghi gì.
- Sổ có mốc VAT lệch ở lượt 22:05 và trong `reconcile.json.truoc` (bước 1) là dự kiến: không phải điều kiện dừng, không ghi
  hay điều chỉnh web cho khớp Sheet.
- Phiếu thu gõ trên Sheet cho sổ đó: máy đối soát chỉ ghi khi các thay đổi cộng lại đúng bằng độ lệch, nên gần như không tự
  ghi; người dùng nhập trên web. Giá gõ trên Sheet cho chuyến web chưa có giá vẫn được máy 15 phút chép như trước (tới bước
  3), VAT tự tính theo mốc của sổ.
- Xem sổ nào đang có mốc (chỉ đọc; dòng sau thay dòng trước cùng sổ, cùng tháng; `none` là đã tắt):

```bash
ssh hao 'sudo -n -u postgres psql -XAt -h /var/run/postgresql -d webdebit_v7 -c "SELECT customer_id, from_month, base FROM sokhach.customer_vat ORDER BY id"'
```

## Bước 0 — kiểm trước (chỉ đọc)

```bash
date
ssh hao 'bash -s' <<'EOF'
echo "release: $(cat /srv/v7/auto-releases/current/.release-sha)"
test -e /etc/webdebit/debt-sheet-off && echo "CONG TAC: DA CO" || echo "CONG TAC: CHUA CO"
curl -s -o /dev/null -w "healthz: %{http_code}\n" http://127.0.0.1:8780/healthz
echo "co --booking-only: $(grep -c -- '--booking-only' /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_reconcile_auto.py)"
echo "--- giu thang 11 mo (toi 30/11):"
journalctl -u webdebit-giu-mo-thang.service --since "2026-11-30 16:00" -o cat --no-pager | tail -3
EOF
```

**Đạt khi:**
- `healthz: 200`.
- `CONG TAC: CHUA CO`. Nếu `DA CO` thì việc này đã chạy rồi: dừng và báo người dùng.
- `co --booking-only: 1` trở lên.

Dòng "giữ tháng 11 mở" chỉ để ghi vào nhật ký, không chặn. Máy này tự chạy tối 30/11, không thuộc việc của file.

`hao` không trả lời: kiểm điện và mạng của máy (laptop không pin, mất điện là tắt hẳn), bật lại rồi làm lại bước 0.

## Bước 1 — ghi trạng thái trước

```bash
ssh hao 'sudo -n bash -s' <<'EOF'
set -euo pipefail
E=/srv/v7/backup-20261201-tat-may
install -d -m 700 "$E"
date -u +%FT%TZ > "$E/t1.txt"
systemctl list-timers --all --no-pager | grep -E 'reconcile|sheet|ps-snap' > "$E/timers-truoc.txt" || true
cp /etc/systemd/system/v7-ledger-api.service.d/auto-sheet.conf "$E/auto-sheet.conf.truoc"
systemctl cat v7-reconcile-auto.service > "$E/reconcile-unit-truoc.txt"
cp /var/lib/webdebit-sheet-sync/reconcile.json "$E/reconcile.json.truoc"
stat -c '%n %y' /var/lib/webdebit-sheet-sync/*.json > "$E/mtime-truoc.txt"
curl -s http://127.0.0.1:8780/healthz > "$E/healthz-truoc.json"
ls "$E"
echo "T1 = $(cat "$E/t1.txt")"
EOF
```

**Đạt khi:** thư mục có 7 file và in ra giờ T1. Ghi T1 lại cho nhật ký.

## Bước 2 — đợi lượt đối soát đang chạy xong

```bash
ssh hao 'for i in $(seq 1 120); do s=$(systemctl is-active v7-reconcile-auto.service); case "$s" in active|activating) sleep 10;; *) echo "OK: $s"; exit 0;; esac; done; echo "VAN CHAY SAU 20 PHUT"; exit 1'
```

**Đạt khi:** in `OK: inactive`. In `OK: failed` (lượt trước lỗi) thì ghi vào nhật ký rồi làm tiếp. Một lượt đầy đủ có thể
mất khoảng 11 phút, nên lệnh đợi tối đa 20 phút.

## Bước 3 — bỏ phần chép giá khỏi máy 15 phút trong API

Web tắt khoảng một giây khi API khởi động lại.

```bash
ssh hao 'sudo -n bash -s' <<'EOF'
set -euo pipefail
E=/srv/v7/backup-20261201-tat-may
printf '[Service]\nEnvironment=WEBDEBIT_AUTO_SHEET=text,trips,road,ps\n' > /etc/systemd/system/v7-ledger-api.service.d/auto-sheet.conf
systemctl daemon-reload
systemctl restart v7-ledger-api.service
date -u +%FT%TZ > "$E/t3.txt"
for i in $(seq 1 12); do
  if curl -sf http://127.0.0.1:8780/healthz -o /tmp/healthz-sau.json; then break; fi
  sleep 5
done
python3 -c 'import json; d=json.load(open("/tmp/healthz-sau.json")); print("ok:", d.get("ok"), "| co:", d.get("inbox", {}).get("auto_flags"))'
echo "T3 = $(cat "$E/t3.txt")"
EOF
```

**Đạt khi:** in `ok: True | co: text,trips,road,ps` và giờ T3. Nếu `co:` là `None` thì đợi 30 giây rồi chạy lại riêng dòng
`python3`. Sau một phút vẫn không đạt: lùi bước 3, dừng.

## Bước 4 — tắt máy chép giá và phiếu từ Sheet sổ nợ

```bash
ssh hao 'sudo -n bash -s' <<'EOF'
set -euo pipefail
D=/var/lib/webdebit-sheet-sync
E=/srv/v7/backup-20261201-tat-may
U=/etc/systemd/system/webdebit-sheet-prices.service
[ -f "$U" ] && [ ! -L "$U" ] || { echo "DUNG: file unit khong nhu mong doi"; exit 1; }
[ ! -e "$E/webdebit-sheet-prices.service.truoc" ] || { echo "DUNG: ban luu da co"; exit 1; }
systemctl disable --now webdebit-sheet-prices.timer
for i in $(seq 1 40); do case "$(systemctl is-active webdebit-sheet-prices.service || true)" in active|activating) sleep 10;; *) break;; esac; done
mv "$U" "$E/webdebit-sheet-prices.service.truoc"
systemctl daemon-reload
systemctl mask webdebit-sheet-prices.service
echo "trang thai: $(systemctl is-enabled webdebit-sheet-prices.service || true)"
p0=$(stat -c %Y "$D/prices.json"); s0=$(stat -c %Y "$D/snapshot.json")
systemctl start webdebit-sheet-refresh.service || true
sleep 150
p1=$(stat -c %Y "$D/prices.json"); s1=$(stat -c %Y "$D/snapshot.json")
echo "prices.json: $p0 -> $p1 (phai giu nguyen)"
echo "snapshot.json: $s0 -> $s1 (phai tang)"
EOF
```

Phải `mask`, không chỉ tắt timer: nút "↻ Làm mới" trên web kéo cả máy chép giá chạy lại. Lệnh `start webdebit-sheet-refresh`
làm đúng việc của nút đó. File unit là file thật nên phải chuyển đi trước, không thì `mask` báo file đã tồn tại.

**Đạt khi:**
- `trang thai: masked`;
- `prices.json` giữ nguyên số;
- `snapshot.json` tăng.

Nếu `snapshot.json` không tăng: đợi thêm 2 phút rồi kiểm lại hai dòng `stat`. Vẫn không tăng thì ghi kết quả của
`journalctl -u webdebit-sheet-sync.service -n 20 -o cat` vào nhật ký rồi làm tiếp. Bước này chỉ cần `prices.json` đứng yên. Nếu
`prices.json` đổi: lùi bước 4, dừng.

## Bước 5 — lượt mỗi giờ chỉ so sổ web với booking

```bash
ssh hao 'sudo -n bash -s' <<'EOF'
set -uo pipefail
D=/var/lib/webdebit-sheet-sync
r0=$(stat -c %Y "$D/reconcile.json")
printf '[Service]\nExecStart=\nExecStart=/usr/bin/python3 /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_reconcile_auto.py --booking-only\n' > /etc/systemd/system/v7-reconcile-auto.service.d/60-booking-only.conf
systemctl daemon-reload
systemctl start v7-reconcile-auto.service
echo "ket qua: $(systemctl show -p Result --value v7-reconcile-auto.service)"
journalctl -u v7-reconcile-auto.service -n 10 -o cat --no-pager | grep -E '"mode"|"ok"' | tail -2
r1=$(stat -c %Y "$D/reconcile.json")
echo "reconcile.json: $r0 -> $r1 (phai giu nguyen)"
stat -c '%n %y' "$D/booking-web.json" "$D/booking-report-web.json" 2>&1
EOF
```

`systemctl start` đợi tới khi lượt chạy xong. Trên `hao`, lượt chỉ so booking mất khoảng 30 giây đến 2 phút.

**Đạt khi:**
- `ket qua: success`;
- dòng log có `"mode": "booking-only"` và `"ok": true`;
- `reconcile.json` giữ nguyên số;
- `booking-web.json` có giờ sửa vừa xong.

`booking-report-web.json` (số cho Báo cáo tháng mới) chưa có ở bước này thì không sao: kiểm lại ở bước 7. Không đạt: lùi
bước 5, dừng.

## Bước 6 — bật công tắc "đã thôi dùng Sheet sổ nợ"

```bash
ssh hao 'sudo -n bash -s' <<'EOF'
set -euo pipefail
echo 2026-12-01 > /etc/webdebit/debt-sheet-off
chown v7app:v7app /etc/webdebit/debt-sheet-off
chmod 600 /etc/webdebit/debt-sheet-off
ls -l /etc/webdebit/debt-sheet-off
echo "--- may canh chay thu (khong gui email):"
systemd-run --wait --pipe --quiet -p User=v7app -p Group=v7app -p SupplementaryGroups=systemd-journal -p StateDirectory=v7-watchdog -p StateDirectoryMode=0700 -p EnvironmentFile=/etc/webdebit/alert.env /usr/bin/python3 /srv/v7/auto-releases/current/cong-no-web-handoff/tools/v7_watchdog.py --dry-run 2>&1 | tail -5
EOF
```

API và máy canh đọc file này mỗi lần, không cần khởi động lại.

**Đạt khi:**
- file có, chủ `v7app`, quyền `-rw-------`;
- máy canh chạy thử không còn dòng nào về `prices.json`, `receipts.json`, `webdebit-sheet-prices`, đối soát hay cờ. Dòng về Zalo
  là chuyện khác, bỏ qua.

**Người dùng tự xem trên web** (Codex không cần làm):
- Việc cần làm có dòng "Sheet sổ nợ đã thôi dùng từ 01/12/2026", không còn tab "Số nợ lệch".
- Máy chạy có dòng báo; không còn job "Giá Sheet".
- Bấm "↻ Làm mới" thì khoảng một phút sau hiện "Sheet vừa lấy lúc …", không báo "Chưa lấy được từ Sheet".
- Sổ khách không còn bảng chi tiết lấy từ Sheet.
- Báo cáo tháng chỉ còn Booking có, Web đã ghi, Booking có web chưa có; không còn cột Sheet.

## Bước 7 — kiểm sau ít nhất một lượt chạy theo lịch

Chạy sau lượt :05 kế tiếp (trong 7–22 giờ). Ví dụ làm bước 1–6 trước 07:00 thì chạy bước 7 sau 07:15. Codex có thể được người
dùng gọi lại riêng cho bước này.

```bash
ssh hao 'sudo -n bash -s' <<'EOF'
set -u
E=/srv/v7/backup-20261201-tat-may
T3=$(cat "$E/t3.txt")
echo "T3 = $T3"
echo "--- cac luot doi soat sau T3:"
journalctl -u v7-reconcile-auto.service --since "$T3" -o cat --no-pager | grep -E '"mode"|"ok"' | tail -4
echo "--- reconcile.json (phai giu nguyen tu buoc 1):"
stat -c '%y' /var/lib/webdebit-sheet-sync/reconcile.json
grep reconcile.json "$E/mtime-truoc.txt"
echo "--- bao cao thang moi:"
stat -c '%n %y' /var/lib/webdebit-sheet-sync/booking-report-web.json 2>&1
echo "--- may canh sau T3:"
journalctl -u v7-watchdog.service --since "$T3" -o cat --no-pager | grep -E '^\{|an toàn' | tail -4
echo "--- may con ghi gi lay tu Sheet so no sau T3 (phai rong):"
sudo -u postgres psql -XAt -d webdebit_v7 -c "SELECT kind, count(*) FROM sokhach.event WHERE actor = 'may-theo-sheet' AND at > '$T3' AND kind IN ('price_edit','receipt','sheet_conflict_resolved') GROUP BY kind"
echo "--- healthz:"
curl -s http://127.0.0.1:8780/healthz | python3 -c 'import json,sys; d=json.load(sys.stdin); print("ok:", d.get("ok"), "| co:", d.get("inbox", {}).get("auto_flags"))'
EOF
```

**Đạt khi:**
- có ít nhất một lượt theo lịch sau T3 với `"mode": "booking-only"` và `"ok": true`;
- `reconcile.json` giữ nguyên giờ như lúc bước 1;
- `booking-report-web.json` có giờ mới;
- máy canh: dòng "lưới an toàn" có `"pending": 0` và `"catalog": "khớp"`; danh sách lỗi không có gì về Sheet sổ nợ, đối soát
  hay cờ (lỗi Zalo bỏ qua);
- truy vấn "máy còn ghi gì lấy từ Sheet sổ nợ" **không ra dòng nào**;
- `ok: True | co: text,trips,road,ps`.

Không so tổng nợ trước và sau như runbook ghi. Từ sáng 1/12 người nhập ghi thật trên web, nên số dư đổi là đúng. Hai phép kiểm
đúng là: máy không còn ghi gì lấy từ Sheet sổ nợ, và lưới an toàn (15 phút một lượt) không thấy sổ nào đổi mà không có lệnh.
Máy `may-theo-sheet` vẫn được dán chuyến từ booking (`paste`), ghi phụ phí PS (`rewrite_trip_fees`) và mở–ghi–khóa tháng: các
việc đó đọc CHAU_HAO, không phải Sheet sổ nợ.

Truy vấn ra dòng: **không lùi**. Ghi kết quả vào nhật ký và báo người dùng; đây là việc cho người sửa mã.

## Lùi lại

Chỉ lùi bước không đạt, cùng các bước sau nó nếu đã làm. Các bước trước giữ nguyên: mỗi bước đứng một mình vẫn an toàn.

```bash
# Lùi bước 6
ssh hao 'sudo -n rm -f /etc/webdebit/debt-sheet-off'
# Lùi bước 5
ssh hao 'sudo -n rm -f /etc/systemd/system/v7-reconcile-auto.service.d/60-booking-only.conf && sudo -n systemctl daemon-reload'
# Lùi bước 4
ssh hao 'sudo -n bash -s' <<'EOF'
set -euo pipefail
f=/srv/v7/backup-20261201-tat-may/webdebit-sheet-prices.service.truoc
systemctl unmask webdebit-sheet-prices.service
if [ -f "$f" ]; then mv "$f" /etc/systemd/system/webdebit-sheet-prices.service; fi
systemctl daemon-reload
systemctl enable --now webdebit-sheet-prices.timer
EOF
# Lùi bước 3
ssh hao 'sudo -n cp /srv/v7/backup-20261201-tat-may/auto-sheet.conf.truoc /etc/systemd/system/v7-ledger-api.service.d/auto-sheet.conf && sudo -n systemctl daemon-reload && sudo -n systemctl restart v7-ledger-api.service'
```

Lùi xong, chạy lại bước 0 để thấy `healthz: 200`.

## Ghi nhật ký và đưa vào repo

1. Tạo nhánh riêng, không sửa thẳng checkout `D:\webdebit`:

   ```bash
   cd /d/webdebit && git fetch origin
   git worktree add ../worktrees/tat-may-1-12 -b codex/tat-may-1-12 origin/main
   cd ../worktrees/tat-may-1-12
   ```

2. Viết `docs/deploys/2026-12-01-tat-may-theo-sheet.md`. Ghi: giờ VN từng bước (T1, T3…), release đang chạy, kết quả "Đạt khi"
   của từng bước (chỉ số đếm và chữ đạt/không đạt), có lùi bước nào không. Mẫu: các file khác trong `docs/deploys/`.
3. Sửa trạng thái:
   - Trong runbook, thêm một dòng ngay dưới tiêu đề mục "Tắt máy theo Sheet sổ nợ ngày 1/12/2026": "ĐÃ CHẠY 1/12/2026, xem
     nhật ký …". **Không đổi chữ của tiêu đề.**
   - Trong `PLAN.md`, sửa trạng thái dòng P4.
4. Kiểm, rồi đưa lên:

   ```bash
   git add -A && node scripts/check-secrets.js && node scripts/check-doc-links.js
   uv run --no-project --python 3.14 --with-requirements requirements.txt --with-requirements requirements-dev.txt bash -c 'node scripts/check.js'
   git commit -m "Nhật ký triển khai: tắt máy theo Sheet sổ nợ ngày 1/12"
   git push -u origin codex/tat-may-1-12
   gh pr create --title "Nhật ký triển khai: tắt máy theo Sheet sổ nợ ngày 1/12" --body "Chạy theo docs/tat-may-theo-sheet-ngay-1-12.md; chỉ đổi tài liệu."
   gh pr merge --auto
   ```

   Lệnh `uv run …` chạy kiểm giống CI. Không chạy được vì thiếu công cụ trên PC thì vẫn mở PR: CI trên GitHub chạy đủ kiểm, và
   PR chỉ tự merge khi kiểm xanh. PR chỉ đổi tài liệu nên `Deploy hao` tự bỏ qua.

## Báo người dùng

Một đoạn ngắn:
- đã chạy chưa, bước nào đạt, bước nào lùi;
- giờ T1, T3;
- kết quả bước 7, hoặc giờ cần chạy bước 7;
- link PR nhật ký.

Không chép tên khách hay số tiền.

## Sau 1/12 (không gấp, không thuộc file này)

- **Máy Zalo (`msi`):** mở lại Zalo trên máy đó. Ngày 29/11 máy canh báo Zalo chưa mở đã hơn 40 giờ. Cập nhật agent Zalo lên bản
  có Pillow 13 bằng `cong-no-web-handoff/tools/zalo_agent_release.ps1`, chạy trên chính `msi` (spec `specs/zalo-agent.md`).
- **Ngày 16/12:** kiểm lượt tự khóa lại tháng 11. Lệnh `journalctl -u webdebit-khoa-lai-thang.service -n 20 -o cat` phải có lượt
  `--relock` với 0 lỗi. Máy này tự chạy theo lịch đã đặt.
- **Từ 4/12, nếu muốn:** gỡ mã theo Sheet sổ nợ theo đợt trong [`specs/go-ma-theo-sheet-so-no.md`](../specs/go-ma-theo-sheet-so-no.md),
  mỗi đợt một PR có test. Không gỡ cũng không sao: phần đó đã tắt.
- **Bảo trì nhỏ, nếu muốn:**
  - cổng của `.github/workflows/deploy-hao.yml` đang chặn nhầm khi chỉ xóa file `.sql`;
  - đo tốc độ trên `hao` (mục E6 của [checklist chuyển hẳn](chuyen-han-checklist.md)).
