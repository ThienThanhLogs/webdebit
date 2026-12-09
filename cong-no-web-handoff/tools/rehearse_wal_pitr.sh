#!/usr/bin/env bash
# WAL-PITR-01 (ĐỀ XUẤT): diễn tập lưu WAL liên tục bằng pgBackRest trong Docker. Không đụng hao, không dữ liệu thật.
#
#   bash cong-no-web-handoff/tools/rehearse_wal_pitr.sh        (PC có Docker qua Git Bash, hoặc máy Linux có Docker)
#   KEEP=1 bash ...                                            (giữ container để xem, tự xóa bằng nhãn codex.test sau)
#
# Dựng một kho S3 giả (SeaweedFS, TLS tự ký, mạng Docker nội bộ không ra Internet) đứng thay Cloudflare R2, và một
# PostgreSQL 18 + pgBackRest trên Ubuntu 26.04 như hao, hai kho: kho 1 S3 mã hóa aes-256-cbc phía máy, kho 2 thư mục.
# Kiểm: stanza, bản nền full ở hai kho, WAL được đẩy; dữ liệu ra kho 1 đã mã hóa (đối tượng bắt đầu "Salted__", chữ đánh
# dấu không có trong kho S3); mật khẩu sai không đọc được kho; phục hồi về một thời điểm (PITR) và phục hồi tới cuối từ
# kho 1 vào máy mới; file trạng thái cho máy canh không chứa khóa và v7_wal_watch im khi mọi thứ ổn. In số đo: cỡ bản
# nền, tỉ lệ nén WAL và ước lượng mỗi ngày, giây phục hồi. Khóa và mật khẩu kho sinh ngẫu nhiên cho riêng lượt này.
# Xong thì xóa container, mạng, volume; ảnh Docker giữ lại cho lượt sau. MinIO không kéo được ảnh (8/12/2026) nên dùng
# SeaweedFS; cả hai chỉ là API S3, pgBackRest không phân biệt.
set -euo pipefail
export MSYS_NO_PATHCONV=1 PYTHONIOENCODING=utf-8   # Git Bash: không đổi đường dẫn trong lệnh docker; python in tiếng Việt

here=$(cd "$(dirname "$0")" && pwd)
label=codex.test=webdebit-wal-rehearsal
image=webdebit-pgbackrest-test:26.04
s3_image=${S3_IMAGE:-chrislusf/seaweedfs@sha256:ac75168c58bd25cb9a01ae7e41647373c53a20894ed5696f3aa2d17f12a29e6f}
run=walr-$$
net=$run-net certs=$run-certs s3=$run-s3 src=$run-src pitr=$run-pitr last=$run-last
work=$(mktemp -d)
py=
for candidate in python3 python; do
    if "$candidate" -c "import sys" >/dev/null 2>&1; then py=$candidate; break; fi
done
[ -n "$py" ] || { echo "Cần python (đọc JSON, chạy v7_wal_watch)." >&2; exit 2; }

say() { printf '== %s\n' "$*"; }
fail() { printf 'HỎNG: %s\n' "$*" >&2; exit 1; }
expect() { [ "$2" = "$3" ] || fail "$1: được '$2', cần '$3'"; say "đạt: $1 ($2)"; }
as_pg() { local box=$1; shift; docker exec -i "$box" runuser -u postgres -- "$@"; }
sql() { local box=$1; shift; as_pg "$box" psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
host_path() { if command -v cygpath >/dev/null 2>&1; then cygpath -m "$1"; else printf '%s' "$1"; fi; }

cleanup() {
    local code=$?
    if [ "${KEEP:-0}" = 1 ]; then
        say "giữ lại: $s3 $src $pitr $last, mạng $net, volume $certs (nhãn $label)"
    else
        docker rm -f "$s3" "$src" "$pitr" "$last" >/dev/null 2>&1 || true
        docker network rm "$net" >/dev/null 2>&1 || true
        docker volume rm "$certs" >/dev/null 2>&1 || true
    fi
    rm -f "$work"/*.json
    rmdir "$work" 2>/dev/null || true
    exit "$code"
}
trap cleanup EXIT

say "ảnh PostgreSQL 18 + pgBackRest trên Ubuntu 26.04"
docker build -q -t "$image" --label "$label" - >/dev/null <<'DOCKERFILE'
FROM ubuntu:26.04
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends postgresql-18 pgbackrest openssl ca-certificates && rm -rf /var/lib/apt/lists/*
DOCKERFILE
docker run --rm --network none "$image" sh -c 'pgbackrest version; psql --version'

key=$(docker run --rm --network none "$image" openssl rand -hex 10)
secret=$(docker run --rm --network none "$image" openssl rand -hex 20)
cipher=$(docker run --rm --network none "$image" openssl rand -base64 48 | tr -d '/+=' | cut -c1-48)

say "kho S3 giả (mạng nội bộ, TLS tự ký)"
docker network create --internal --label "$label" "$net" >/dev/null
docker volume create --label "$label" "$certs" >/dev/null
docker run --rm --network none -v "$certs:/certs" "$image" sh -c \
    'openssl req -x509 -newkey rsa:2048 -nodes -keyout /certs/private.key -out /certs/public.crt -days 2 -subj /CN=s3 -addext subjectAltName=DNS:s3 2>/dev/null && chmod 644 /certs/private.key /certs/public.crt'
printf '{"identities":[{"name":"pgbackrest","credentials":[{"accessKey":"%s","secretKey":"%s"}],"actions":["Admin","Read","Write","List","Tagging"]}]}' \
    "$key" "$secret" | docker run --rm -i --network none -v "$certs:/certs" "$image" sh -c 'cat > /certs/s3.json && chmod 644 /certs/s3.json'
docker run -d --name "$s3" --label "$label" --network "$net" --network-alias s3 -v "$certs:/certs:ro" "$s3_image" \
    server -dir=/data -s3 -s3.port=8333 -s3.port.https=8443 -s3.config=/certs/s3.json \
    -s3.cert.file=/certs/public.crt -s3.key.file=/certs/private.key >/dev/null
buckets=
for _ in $(seq 1 90); do
    docker exec "$s3" sh -c 'echo "s3.bucket.create -name webdebit-wal" | weed shell' >/dev/null 2>&1 || true
    buckets=$(docker exec "$s3" sh -c 'echo "s3.bucket.list" | weed shell' 2>/dev/null || true)
    case $buckets in *webdebit-wal*) break ;; esac
    sleep 1
done
case $buckets in *webdebit-wal*) ;; *) fail "không tạo được bucket" ;; esac

pgbackrest_conf() {
    # Như /etc/pgbackrest.conf của hao trong runbook, trừ đầu mối kho 1 (R2 thật: <tài khoản>.r2.cloudflarestorage.com, kiểm TLS).
    cat <<CONF
[global]
repo1-type=s3
repo1-path=/webdebit
repo1-s3-bucket=webdebit-wal
repo1-s3-endpoint=s3
repo1-storage-port=8443
repo1-s3-region=auto
repo1-s3-uri-style=path
repo1-s3-key=$key
repo1-s3-key-secret=$secret
repo1-storage-verify-tls=n
repo1-cipher-type=aes-256-cbc
repo1-cipher-pass=$cipher
repo1-retention-full=2
repo2-type=posix
repo2-path=/var/lib/pgbackrest
repo2-retention-full=2
compress-type=zst
archive-async=y
spool-path=/var/spool/pgbackrest
archive-push-queue-max=4GiB
process-max=1
start-fast=y
log-level-console=warn
log-level-file=info

[main]
pg1-path=/var/lib/postgresql/18/main
CONF
}

new_box() {
    docker run -d --name "$1" --label "$label" --network "$net" "$image" sleep infinity >/dev/null
    pgbackrest_conf | docker exec -i "$1" sh -c 'cat > /etc/pgbackrest.conf && chown root:postgres /etc/pgbackrest.conf && chmod 640 /etc/pgbackrest.conf'
    docker exec "$1" install -d -o postgres -g postgres -m 750 /var/lib/pgbackrest /var/spool/pgbackrest /var/log/pgbackrest
}

wait_primary() {
    for _ in $(seq 1 180); do
        if [ "$(as_pg "$1" psql -X -At -c 'SELECT pg_is_in_recovery()' 2>/dev/null)" = f ]; then return 0; fi
        sleep 1
    done
    fail "$1 không ra khỏi phục hồi sau 180 giây"
}

wait_archived() {
    for _ in $(seq 1 180); do
        done_wal=$(as_pg "$src" psql -X -At -c "SELECT coalesce(last_archived_wal, '') FROM pg_stat_archiver")
        if [ -n "$done_wal" ] && { [ "$done_wal" = "$1" ] || [[ "$done_wal" > "$1" ]]; }; then return 0; fi
        sleep 1
    done
    fail "đoạn WAL $1 chưa được đẩy sau 180 giây"
}

repo1_wal_bytes() {
    as_pg "$src" pgbackrest --stanza=main --repo=1 repo-ls --recurse --output=json archive/main | "$py" -c '
import json, sys
print(sum(v.get("size", 0) for k, v in json.load(sys.stdin).items() if v.get("type") == "file" and k.rsplit("/", 1)[-1][:1] == "0"))'
}

repo2_wal_bytes() {
    docker exec "$src" sh -c 'find /var/lib/pgbackrest/archive -type f -name "0*" -exec cat {} + | wc -c'
}

say "máy nguồn: archive_mode=on, archive_timeout=300, stanza, bản nền full ở hai kho"
new_box "$src"
printf '%s\n' "archive_mode = on" "archive_command = 'pgbackrest --stanza=main archive-push %p'" "archive_timeout = 300" |
    docker exec -i "$src" sh -c 'cat > /etc/postgresql/18/main/conf.d/wal.conf'
docker exec "$src" pg_ctlcluster 18 main start
as_pg "$src" pgbackrest --stanza=main stanza-create
as_pg "$src" pgbackrest --stanza=main check
for repo in 1 2; do
    started=$(date +%s)
    as_pg "$src" pgbackrest --stanza=main --repo="$repo" --type=full backup
    say "bản nền full kho $repo: $(( $(date +%s) - started )) giây"
done

say "ghi dữ liệu giả: 1000 dòng trước mốc, 500 dòng sau mốc, xóa 10 dòng sau mốc"
sql "$src" -c "CREATE TABLE drill (id int PRIMARY KEY, phase text, note text)" \
    -c "INSERT INTO drill SELECT g, 'before', 'webdebit-marker-before-' || g FROM generate_series(1, 1000) g"
sleep 2
target=$(sql "$src" -c "SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS.US') || '+00'")
sleep 2
sql "$src" -c "INSERT INTO drill SELECT g, 'after', 'webdebit-marker-after-' || g FROM generate_series(1001, 1500) g" \
    -c "DELETE FROM drill WHERE id <= 10"
switched=$(sql "$src" -c "SELECT pg_walfile_name(pg_switch_wal())")
wait_archived "$switched"
say "mốc PITR $target, đoạn $switched đã đẩy"
# Đoạn có chữ đánh dấu còn nguyên trong pg_wal lúc này (chưa bị tái dùng): thấy ở pg_wal mà không thấy trong kho S3.
plain_hits=$(docker exec "$src" sh -c 'grep -rl webdebit-marker /var/lib/postgresql/18/main/pg_wal | wc -l')
s3_hits=$(docker exec "$s3" sh -c 'grep -rl webdebit-marker /data 2>/dev/null | wc -l')
[ "$plain_hits" -gt 0 ] || fail "pg_wal không có chữ đánh dấu: phép kiểm không có nghĩa"
expect "chữ đánh dấu trong kho S3" "$s3_hits" 0

say "đo WAL: 450 000 dòng giả rồi sửa một phần năm"
before1=$(repo1_wal_bytes) before2=$(repo2_wal_bytes)
lsn0=$(sql "$src" -c "SELECT pg_current_wal_lsn()")
sql "$src" -c "CREATE TABLE load (id bigint, customer int, amount bigint, note text, at timestamptz DEFAULT now())" \
    -c "INSERT INTO load SELECT g, g % 300, (g::bigint * 7919) % 100000000, 'phiếu thu ' || md5(g::text), now() FROM generate_series(1, 450000) g" \
    -c "UPDATE load SET amount = amount + 1 WHERE id % 5 = 0"
wal_bytes=$(sql "$src" -c "SELECT pg_wal_lsn_diff(pg_current_wal_lsn(), '$lsn0')::bigint")
switched=$(sql "$src" -c "SELECT pg_walfile_name(pg_switch_wal())")
wait_archived "$switched"
after1=$(repo1_wal_bytes) after2=$(repo2_wal_bytes)
"$py" - "$wal_bytes" "$((after1 - before1))" "$((after2 - before2))" <<'PY'
import sys
wal, enc, plain = (int(value) for value in sys.argv[1:])
mib = 1048576
print(f"== WAL sinh ra {wal / mib:.1f} MiB; kho 1 (zstd + mã hóa) {enc / mib:.1f} MiB; kho 2 (zstd) {plain / mib:.1f} MiB; "
      f"tỉ lệ {enc / wal:.2f}")
print(f"== ước lượng: hao sinh khoảng 100 MiB WAL mỗi ngày thì kho 1 nhận khoảng {100 * enc / wal:.0f} MiB mỗi ngày, chưa kể bản nền")
PY

say "kho 1 đã mã hóa"
objects=$(as_pg "$src" pgbackrest --stanza=main --repo=1 repo-ls --recurse --output=json archive/main | "$py" -c '
import json, sys
print(" ".join(k for k, v in json.load(sys.stdin).items() if v.get("type") == "file" and k.rsplit("/", 1)[-1][:1] == "0"))')
checked=0
for object in $objects; do
    # head đóng ống sau 8 byte: lỗi ghi của docker (Windows in "pipe is being closed") là bình thường, bỏ.
    head=$( { as_pg "$src" pgbackrest --stanza=main --repo=1 repo-get --raw "archive/main/$object" 2>/dev/null || true; } | head -c 8)
    [ "$head" = "Salted__" ] || fail "đối tượng WAL $object trong kho 1 không mang đầu mã hóa"
    checked=$((checked + 1))
done
[ "$checked" -gt 0 ] || fail "kho 1 không có đoạn WAL nào"
say "đạt: $checked đoạn WAL trong kho 1 đều bắt đầu bằng Salted__"
wrong=$(docker exec "$src" runuser -u postgres -- env PGBACKREST_REPO1_CIPHER_PASS=wrong-pass pgbackrest --stanza=main --repo=1 \
    --output=json info || true)
case $wrong in *FormatError*) ;; *) fail "mật khẩu sai mà vẫn đọc được kho 1" ;; esac
say "đạt: mật khẩu sai không đọc được kho 1"

say "phục hồi về mốc $target từ kho 1 vào máy mới"
new_box "$pitr"
docker exec "$pitr" find /var/lib/postgresql/18/main -mindepth 1 -delete
started=$(date +%s)
as_pg "$pitr" pgbackrest --stanza=main --repo=1 --type=time "--target=$target" --target-action=promote restore
docker exec "$pitr" pg_ctlcluster 18 main start
wait_primary "$pitr"
say "PITR: $(( $(date +%s) - started )) giây"
expect "dòng trước mốc" "$(sql "$pitr" -c "SELECT count(*) FROM drill WHERE phase = 'before'")" 1000
expect "dòng sau mốc" "$(sql "$pitr" -c "SELECT count(*) FROM drill WHERE phase = 'after'")" 0
expect "bảng load chưa có" "$(sql "$pitr" -c "SELECT to_regclass('load') IS NULL")" t
expect "timeline mới" "$(sql "$pitr" -c "SELECT substr(pg_walfile_name(pg_current_wal_lsn()), 1, 8)")" 00000002

say "phục hồi tới cuối từ kho 1 vào máy mới"
new_box "$last"
docker exec "$last" find /var/lib/postgresql/18/main -mindepth 1 -delete
started=$(date +%s)
as_pg "$last" pgbackrest --stanza=main --repo=1 restore
docker exec "$last" pg_ctlcluster 18 main start
wait_primary "$last"
say "phục hồi tới cuối: $(( $(date +%s) - started )) giây"
summary="SELECT (SELECT count(*) FROM drill) || '|' || (SELECT count(*) FROM load) || '|' || (SELECT sum(amount) FROM load)"
expect "số dòng và tổng như máy nguồn" "$(sql "$last" -c "$summary")" "$(sql "$src" -c "$summary")"

say "file trạng thái cho máy canh"
docker exec -i "$src" sh -c 'cat > /usr/local/sbin/webdebit-wal-status && chmod 755 /usr/local/sbin/webdebit-wal-status' < "$here/webdebit-wal-status.sh"
docker exec "$src" install -d -o postgres -g postgres -m 755 /var/lib/webdebit-wal
as_pg "$src" /usr/local/sbin/webdebit-wal-status
for name in archiver.json info.json; do
    docker exec "$src" cat "/var/lib/webdebit-wal/$name" > "$work/$name"
    for value in "$key" "$secret" "$cipher"; do
        if grep -qF -- "$value" "$work/$name"; then fail "$name chứa khóa hoặc mật khẩu kho"; fi
    done
done
alerts=$("$py" - "$(host_path "$here")" "$(host_path "$work")" <<'PY'
import sys
import time
sys.path.insert(0, sys.argv[1])
import v7_wal_watch
print(v7_wal_watch.check(time.time(), folder=sys.argv[2]))
PY
)
expect "máy canh lưu WAL im khi ổn" "$alerts" "[]"

as_pg "$src" pgbackrest --stanza=main info
say "XONG: mọi bước đạt"
