"""Dump→restore không đổi định nghĩa view và bảng băm catalog (diễn tập phục hồi 9/12/2026).

PostgreSQL lưu view dưới dạng cây đã phân tích; `pg_dump` in lại cây đó thành chữ, `pg_restore` phân tích lại. Có cú pháp
không đi vòng được: so sánh hàng `(a,b)=(c,d)` đứng trước `AND x` lưu thành `((a=c AND b=d) AND x)`, phân tích lại thành
`(a=c AND b=d AND x)`, nên `pg_get_viewdef` và bảng băm `sokhach._catalog_manifest()` của bản phục hồi khác DB gốc dù kết
quả view như nhau. Phép kiểm chạy đúng đường của bản sao lưu (`pg_dump -Fc`, `pg_restore --exit-on-error
--single-transaction` như `v7_backup.py`) trong cùng container, rồi so mọi view của mọi schema và toàn bộ bảng băm.
"""

from __future__ import annotations

import json

from pg_v7_harness import DATABASE, Pg, require, run

RESTORED = "webdebit_v7_restore_check"
DUMP = "/tmp/webdebit_v7_restore_check.dump"

# Mọi view và materialized view ngoài schema hệ thống, theo tên đủ.
VIEWS = r"""
SELECT coalesce(json_object_agg(c.oid::regclass::text, pg_get_viewdef(c.oid) ORDER BY c.oid::regclass::text), '{}')
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind IN ('v', 'm') AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg\_%'
"""
MANIFEST = "SELECT sokhach._catalog_manifest()"


def _read(pg: Pg, sql: str, database: str) -> dict:
    return json.loads(pg.sql(sql, database=database).stdout.strip())


def _changed(before: dict, after: dict) -> list[str]:
    """Tên các mục chỉ có ở một bên hoặc khác giá trị, sắp theo tên."""
    return sorted(k for k in before.keys() | after.keys() if before.get(k) != after.get(k))


def _manifest_changes(before: dict, after: dict) -> list[str]:
    """`phần.tên` của các mục lệch trong bảng băm; `level` so riêng."""
    found = [] if before.get("level") == after.get("level") else ["level"]
    for part in sorted(k for k in before.keys() | after.keys() if k != "level"):
        found += [f"{part}.{name}" for name in _changed(before.get(part) or {}, after.get(part) or {})]
    return found


def check_dump_restore(pg: Pg) -> str:
    views, manifest = _read(pg, VIEWS, DATABASE), _read(pg, MANIFEST, DATABASE)
    require(len(views) >= 10, f"catalog query found {len(views)} views, expected the 10 sokhach views at least")
    pg.sql(f"DROP DATABASE IF EXISTS {RESTORED}", database="postgres")
    pg.sql(f"CREATE DATABASE {RESTORED}", database="postgres")
    try:
        run(["docker", "exec", *pg.env, pg.name, "pg_dump", "-U", "postgres", "-w", "-Fc", "-f", DUMP, DATABASE],
            timeout=240)
        run(["docker", "exec", *pg.env, pg.name, "pg_restore", "-U", "postgres", "-w", "--exit-on-error",
             "--single-transaction", "-d", RESTORED, DUMP], timeout=240)
        restored_views, restored_manifest = _read(pg, VIEWS, RESTORED), _read(pg, MANIFEST, RESTORED)
    finally:
        run(["docker", "exec", pg.name, "rm", "-f", DUMP], check=False)
        pg.sql(f"DROP DATABASE IF EXISTS {RESTORED}", database="postgres")
    view_drift, manifest_drift = _changed(views, restored_views), _manifest_changes(manifest, restored_manifest)
    require(not view_drift and not manifest_drift,
            "dump/restore changes pg_get_viewdef of [" + ", ".join(view_drift) + "] and the catalog manifest at ["
            + ", ".join(manifest_drift) + "]; write a row comparison followed by AND as plain a=c AND b=d")
    return (f"{len(views)} views keep pg_get_viewdef and the catalog manifest ({len(manifest['functions'])} functions, "
            f"{len(manifest['indexes'])} indexes, {len(manifest['constraints'])} constraints) is equal after pg_dump -Fc "
            "and pg_restore --single-transaction")
