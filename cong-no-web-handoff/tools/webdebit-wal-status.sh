#!/bin/sh
# WAL-PITR-01: ghi trang thai luu WAL cho may canh (v7_wal_watch.py). Cai vao /usr/local/sbin/webdebit-wal-status (root, 755);
# chay duoi postgres boi webdebit-wal-status.service moi 15 phut (runbook). Chi doc: pg_stat_archiver va `pgbackrest info`
# (khong in khoa kho hay mat khau ma hoa). Ghi /var/lib/webdebit-wal/{archiver,info}.json, 644, cho v7app doc.
# Mot buoc loi thi file cu giu nguyen va cu dan: may canh bao "khong duoc doc lai" sau 1 gio. Khong chay ma cua release.
set -u
out=${WEBDEBIT_WAL_STATUS_DIR:-/var/lib/webdebit-wal}
umask 022
status=0
if psql -X -q -At -v ON_ERROR_STOP=1 -d postgres -c "SELECT json_build_object(
        'at', now(), 'archive_mode', current_setting('archive_mode'), 'archived_count', archived_count,
        'last_archived_wal', last_archived_wal, 'last_archived_time', last_archived_time, 'failed_count', failed_count,
        'last_failed_wal', last_failed_wal, 'last_failed_time', last_failed_time,
        'current_wal', CASE WHEN pg_is_in_recovery() THEN NULL ELSE pg_walfile_name(pg_current_wal_lsn()) END)
    FROM pg_stat_archiver" > "$out/archiver.json.tmp"; then
    mv -f "$out/archiver.json.tmp" "$out/archiver.json"
else
    status=1
fi
if timeout 300 pgbackrest --output=json info > "$out/info.json.tmp"; then
    mv -f "$out/info.json.tmp" "$out/info.json"
else
    status=1
fi
exit $status
