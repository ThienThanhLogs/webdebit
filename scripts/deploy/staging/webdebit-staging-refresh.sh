#!/usr/bin/env bash
# Chạy TRÊN hao bằng root (v7-staging-refresh.service, mỗi đêm; cài tại /usr/local/sbin/webdebit-staging-refresh): làm mới DB
# của bản thử (staging) từ bản sao lưu mới nhất đã niêm phong, rồi chép danh sách login của máy thật cho bản thử.
# Cách cài và lý do: docs/hao-auto-deploy.md#bản-thử-staging.
#
# Không chạm DB thật: chỉ đọc thư mục sao lưu. Phục hồi bằng `v7_backup.py restore` (bản ghim của sao lưu) vào DB tạm
# `<DB>_moi`, chỉ đổi tên thành `<DB>` khi bản phục hồi khớp MANIFEST (MATCH). Hỏng ở bước nào thì DB bản thử cũ giữ nguyên.
# Mỗi đêm cũng là một lượt phục hồi thử bản sao lưu ngay trên hao.
set -euo pipefail

DB=${STAGING_DB:-webdebit_v7_staging}
SOURCE_DB=${STAGING_SOURCE_DB:-webdebit_v7}   # DB thật: chỉ đọc quyền cấp DB (datacl) để chép sang
ROOTS=${STAGING_BACKUP_ROOTS:-/srv/v7-backup-hourly /srv/v7-backup-daily}
BACKUP_TOOL=${STAGING_BACKUP_TOOL:-/opt/webdebit-backup/cong-no-web-handoff/tools/v7_backup.py}
ACCESS_SRC=${STAGING_ACCESS_SRC:-/var/lib/webdebit-sheet-sync/access/access.json}
ACCESS_DST=${STAGING_ACCESS_DST:-/var/lib/webdebit-staging/access/access.json}
APP_USER=${STAGING_APP_USER:-v7app}
APP_GROUP=${STAGING_APP_GROUP:-$APP_USER}
UNIT=${STAGING_UNIT:-v7-ledger-api-staging.service}
LOCK=${STAGING_LOCK:-/run/lock/webdebit-staging-refresh.lock}
# Kết nối tối đa vào DB bản thử. hao đặt max_connections = 30 (3 giữ cho superuser): API thật tới 12, timer khoảng 3, loader 1.
# API bản thử chỉ dùng 1 (WEBDEBIT_DB_CONNECTIONS=1 trong unit); chỗ thứ hai cho người kiểm bằng psql.
CONN_LIMIT=${STAGING_CONN_LIMIT:-2}

# Chặn tên DB: chỉ DB có chữ "staging", không bao giờ là DB thật.
[[ $DB =~ ^[a-z_][a-z0-9_]{0,40}$ && $DB == *staging* ]] || { echo "tên DB bản thử không hợp lệ: $DB" >&2; exit 2; }
[[ $CONN_LIMIT =~ ^[1-9][0-9]?$ ]] || { echo "STAGING_CONN_LIMIT không hợp lệ" >&2; exit 2; }
[[ $SOURCE_DB =~ ^[a-z_][a-z0-9_]{0,40}$ && $SOURCE_DB != "$DB" ]] || { echo "STAGING_SOURCE_DB không hợp lệ" >&2; exit 2; }
NEW=${DB}_moi

exec 9>"$LOCK"
flock -n 9 || { echo "đang có lượt làm mới khác" >&2; exit 3; }

# Bản mới nhất có MANIFEST.json (bản lỗi không có) trong các thư mục sao lưu; tên v7-YYYYMMDD-HHMMSS so theo chữ là theo giờ.
latest=
for root in $ROOTS; do
  for dir in "$root"/v7-*/; do
    [[ -f ${dir}MANIFEST.json ]] || continue
    name=$(basename "$dir")
    [[ $name =~ ^v7-[0-9]{8}-[0-9]{6}$ ]] || continue
    if [[ -z $latest || $name > $(basename "$latest") ]]; then latest=${dir%/}; fi
  done
done
[[ -n $latest ]] || { echo "không thấy bản sao lưu nào có MANIFEST.json trong: $ROOTS" >&2; exit 4; }
echo "bản sao lưu: $(basename "$latest")"

as_postgres() { runuser -u postgres -- env PGHOST=/var/run/postgresql "$@"; }
sql() { as_postgres psql -X -qAt -v ON_ERROR_STOP=1 -d postgres -c "$1"; }
sql_on() { as_postgres psql -X -qAt -v ON_ERROR_STOP=1 -d "$1" -c "$2"; }

# Quyền cấp DB (CONNECT, TEMPORARY, CREATE) chép đúng theo DB thật, không ghi cứng: pg_dump một DB không mang datacl. Thiếu
# TEMPORARY thì migration dùng bảng tạm chạy được trên máy thật mà bị từ chối trên bản thử (9/12/2026). Mỗi dòng là một câu
# GRANT do PostgreSQL in ra (format %I), cả mặc định khi datacl NULL; ai vào được bản thử vẫn do pg_hba quyết (chỉ v7_app).
# DB thật không có thì dừng trước khi tạo gì, DB bản thử cũ giữ nguyên.
grants=$(sql "SELECT format('GRANT %s ON DATABASE %I TO %s%s', a.privilege_type, '$NEW',
    CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE quote_ident(r.rolname) END,
    CASE WHEN a.is_grantable THEN ' WITH GRANT OPTION' ELSE '' END)
  FROM pg_database d CROSS JOIN LATERAL aclexplode(coalesce(d.datacl, acldefault('d', d.datdba))) a
  LEFT JOIN pg_roles r ON r.oid = a.grantee WHERE d.datname = '$SOURCE_DB' ORDER BY 1")
[[ -n $grants ]] || { echo "không đọc được quyền của DB thật $SOURCE_DB: DB bản thử cũ giữ nguyên" >&2; exit 7; }

sql "DROP DATABASE IF EXISTS $NEW WITH (FORCE)"
sql "CREATE DATABASE $NEW TEMPLATE template0"
sql "REVOKE ALL ON DATABASE $NEW FROM PUBLIC"
while IFS= read -r grant; do sql "$grant" < /dev/null; done <<< "$grants"
echo "quyền DB chép theo $SOURCE_DB: $(wc -l <<< "$grants") mục"

# restore in MATCH/MISMATCH rồi từng dòng đếm và tổng từng sổ: journal chỉ giữ hai dòng đầu (số bảng, số sổ), không số tiền.
rc=0
out=$(as_postgres python3 -I -B "$BACKUP_TOOL" restore --from "$latest" --target-db "$NEW" 2>&1) || rc=$?
first=$(head -n 1 <<< "$out")
if [[ $rc -ne 0 || $first != MATCH ]]; then
  lech=$(grep -cE '^(table_row_counts|customer_totals|[a-z]+_row_counts)\.' <<< "$out" || true)
  echo "phục hồi KHÔNG ĐẠT (mã $rc, ${first:0:60}; $lech dòng lệch): DB bản thử cũ giữ nguyên, $NEW để lại cho xem" >&2
  grep -E '^ERROR' <<< "$out" | head -n 3 | cut -c1-300 >&2 || true
  exit 5
fi
echo "phục hồi khớp MANIFEST: $(sed -n 2p <<< "$out")"

# MIGRATION-BAN-THU-01: migration áp lên bản thử trước rồi mới lên máy thật. Bản phục hồi lấy từ máy thật, nên migration mà
# bản thử có còn máy thật chưa có sẽ mất khi thay DB, trong khi code bản thử lại cần nó. Gặp vậy (hay không đọc được bảng ghi)
# thì giữ DB bản thử cũ, unit failed: áp lên máy thật, hoặc lùi trên bản thử bằng `v7_migrate.py rollback`, rồi chạy lại.
# Đọc bằng postgres: superuser không vướng CONNECTION LIMIT của DB bản thử.
recorded() {  # "tên sha256" từng dòng; DB chưa có bảng ghi thì rỗng; lỗi đọc thì mã khác 0
  local has
  has=$(sql_on "$1" "SELECT to_regclass('sokhach.schema_migration') IS NOT NULL") || return 1
  [[ $has == t ]] || return 0
  sql_on "$1" "SELECT file_name || ' ' || sha256 FROM sokhach.schema_migration WHERE NOT before_table ORDER BY 1"
}
exists=$(sql "SELECT count(*) FROM pg_database WHERE datname = '$DB'")   # lỗi đọc: set -e dừng, DB cũ giữ nguyên
if [[ $exists == 1 ]]; then
  old=$(recorded "$DB") || { echo "không đọc được bảng ghi migration của $DB: DB bản thử cũ giữ nguyên" >&2; exit 6; }
  new=$(recorded "$NEW") || { echo "không đọc được bảng ghi migration của $NEW: DB bản thử cũ giữ nguyên" >&2; exit 6; }
  only_staging=$(LC_ALL=C comm -23 <(LC_ALL=C sort <<< "$old") <(LC_ALL=C sort <<< "$new") | cut -d' ' -f1 | tr '\n' ' ')
  if [[ -n ${only_staging// /} ]]; then
    echo "bản thử có migration máy thật chưa có (hay khác SHA-256): ${only_staging% }. DB bản thử cũ giữ nguyên;" \
      "áp lên máy thật hoặc lùi trên bản thử rồi chạy lại" >&2
    exit 6
  fi
fi

# pg_restore không chạy ANALYZE: chưa có thống kê thì bộ lập kế hoạch đoán mò (9/12/2026: tổng 255 sổ 55–60 giây trên bản vừa
# phục hồi, 17 giây trên DB thật). Chạy trước khi đổi tên, để API bản thử mở lại là có thống kê ngay.
sql_on "$NEW" "ANALYZE"

sql "ALTER DATABASE $NEW CONNECTION LIMIT $CONN_LIMIT"
sql "DROP DATABASE IF EXISTS $DB WITH (FORCE)"
sql "ALTER DATABASE $NEW RENAME TO $DB"
echo "đã thay $DB bằng bản $(basename "$latest") (giới hạn $CONN_LIMIT kết nối)"

# Bản thử chỉ cho QUẢN LÝ vào: người nhập lỡ gõ phiếu hay giá vào bản thử thì đêm sau mất sạch. Chép file trang Người dùng
# nhưng chỉ giữ người vai trò quản lý, bỏ lịch sử; danh sách cố định của unit bản thử cũng chỉ là danh sách quản lý. File nguồn
# hỏng thì giữ bản chép cũ (cũng chỉ có quản lý). Sửa trên bản thử chỉ ghi vào bản chép, đêm sau bị đè lại.
if [[ -f $ACCESS_SRC ]]; then
  install -d -o "$APP_USER" -g "$APP_GROUP" -m 700 "$(dirname "$ACCESS_DST")"
  install -o "$APP_USER" -g "$APP_GROUP" -m 600 /dev/null "$ACCESS_DST.tmp"
  if python3 -I -c '
import json, sys
doc = json.load(open(sys.argv[1], encoding="utf-8"))
users = [u for u in doc["users"] if isinstance(u, dict) and u.get("role") == "admin"]
json.dump({"version": doc["version"], "users": users, "history": []}, open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(len(users))' "$ACCESS_SRC" "$ACCESS_DST.tmp" > "$ACCESS_DST.n"; then
    mv -f "$ACCESS_DST.tmp" "$ACCESS_DST"
    echo "đã chép danh sách login: $(cat "$ACCESS_DST.n") quản lý (người nhập không được vào bản thử)"
  else
    rm -f "$ACCESS_DST.tmp"
    echo "cảnh báo: đọc $ACCESS_SRC lỗi, giữ danh sách login cũ của bản thử" >&2
  fi
  rm -f "$ACCESS_DST.n"
else
  echo "cảnh báo: không có $ACCESS_SRC, bản thử chỉ nhận login quản lý cố định" >&2
fi

# Bộ nhớ đọc của API còn số của DB cũ: khởi động lại nếu đang chạy (không chạy thì thôi).
systemctl try-restart "$UNIT"
echo "xong"
