"""SK-001 chặng 5, NHAP-LIEU-01 (12): hai máy cùng sửa. Một ô xung đột chỉ chặn ô đó; chuyến bị chuyển tháng hay xóa thì không ghi.

Mỗi khối ghi "Đỏ khi" là lỗi mà khối đó bắt. Run only through disposable test_pg_v7_backend.py harness."""

from __future__ import annotations

import json

from pg_v7_harness import (
    SO_DA_THAY_MIGRATION,
    Pg,
    assert_allocations,
    call,
    fixture_open_month,
    lit,
    reject_call,
    require,
    version,
)
from test_pg_v7_backend_khoa_chu import _legacy, _lock
from test_pg_v7_backend_so_da_thay import (
    FEB,
    JAN,
    _book,
    _commit,
    _date,
    _lines,
    _on_page,
    _price,
    _refused,
    _sessions,
    _wait_blocked,
    seen,
)
from test_pg_v7_backend_xoa_dong import _footprint

OLD, NEW = JAN[:7], FEB[:7]


def _sql(name: str, *args) -> str:
    return f"SELECT sokhach.{name}({','.join('NULL' if x is None else lit(x) for x in args)})"


def _after(pg: Pg, tag: str, first: str, second: str) -> tuple[str, str]:
    """first ghi và giữ khóa sổ, second phải chờ, rồi commit first. Trả (kết quả của second, lỗi của second): một trong hai rỗng."""
    with _sessions(pg, tag) as (a, b, pid_a, pid_b):
        a.send(first)
        a.line()
        b.send(second)
        _wait_blocked(pg, pid_a, pid_b)
        _commit(a)
        line = b.lines.get(timeout=10)   # None là psql đã thoát vì lệnh lỗi
        if line is not None:
            _commit(b)
            return line, ""
        b.proc.wait(timeout=10)
        return "", b.proc.stderr.read() if b.proc.stderr else ""


def _kind(pg: Pg, key: str) -> int:
    return call(pg, "add_fee_type", key, f"FAKE {key}", "service")["id"]


def _line(pg: Pg, column: str, row: int, kind: int) -> int:
    return int(pg.value(f"SELECT id FROM sokhach.trip_fee_line WHERE {column}={row} AND fee_type_id={kind} AND voided_by_event IS NULL"))


def _domestic(pg: Pg, column: str, row: int) -> str:
    return pg.value(f"SELECT domestic_vnd FROM sokhach.trip_domestic_rev WHERE {column}={row} ORDER BY id DESC LIMIT 1")


def _one_conflict_only(pg: Pg) -> None:
    """Đỏ khi: một ô xung đột làm ba ô khác của cùng người bị từ chối (còn so cả sổ), hoặc ô nào ghi hai lần."""
    c, trips = _book(pg, "SAWI", "1000", "2000", "3000", "4000")
    v = version(pg, c)
    _, error = _after(pg, "one", _sql("edit_trip_price", c, v, "sawi-theirs", trips[1], 2100, None, seen(2000)),
                      _sql("edit_trip_price", c, v, "sawi-mine-1", trips[1], 2200, None, seen(2000)))
    require("CELL_CHANGED" in error, f"second writer of the same cell: {error[-500:]}")
    sent = [(f"sawi-mine-{n}", trips[n], 1000 * n + 1100, seen(1000 * n + 1000)) for n in (0, 2, 3)]
    results = [call(pg, "edit_trip_price", c, v, key, trip, price, None, saw) for key, trip, price, saw in sent]
    require([_price(pg, t) for t in trips] == ["1100/null", "2100/null", "3100/null", "4100/null"], "an independent cell was not saved")
    require(version(pg, c) == v + 4, f"expected four writes: {version(pg, c) - v}")
    footprint = _footprint(pg, c)
    for (key, trip, price, saw), result in zip(sent, results, strict=True):
        require(call(pg, "edit_trip_price", c, v, key, trip, price, None, saw) == result, f"{key}: retry lost its result")
    require(_footprint(pg, c) == footprint, "a retry wrote again")


def _overwrite(pg: Pg) -> None:
    """Đỏ khi: ghi đè bằng số người kia (saw mới) bị từ chối, hoặc người kia đổi tiếp trong lúc chờ mà vẫn bị đè."""
    c, (trip,) = _book(pg, "SAWV", "1000")
    v = version(pg, c)
    call(pg, "edit_trip_price", c, v, "sawv-theirs", trip, 1100, None, seen(1000))
    _refused(pg, c, "edit_trip_price", v, "sawv-mine", trip, 1200, None, seen(1000), error="CELL_CHANGED")
    call(pg, "edit_trip_price", c, v, "sawv-over", trip, 1200, None, seen(1100))
    require(_price(pg, trip) == "1200/null", "overwrite with the colleague number was not saved")

    v = version(pg, c)
    _, error = _after(pg, "over", _sql("edit_trip_price", c, v, "sawv-again", trip, 1300, None, seen(1200)),
                      _sql("edit_trip_price", c, v, "sawv-late", trip, 1400, None, seen(1200)))
    require("CELL_CHANGED" in error, f"overwrite crossed a newer change: {error[-500:]}")
    require((_price(pg, trip), version(pg, c)) == ("1300/null", v + 1), "the refused overwrite wrote something")
    # Lệnh bị từ chối không để lại khóa chống trùng: gửi lại vẫn bị từ chối chứ không nhận kết quả nào.
    _refused(pg, c, "edit_trip_price", v, "sawv-late", trip, 1400, None, seen(1200), error="CELL_CHANGED")


def _moved_trip(pg: Pg) -> None:
    """Đỏ khi: chuyến đã sang tháng khác mà lệnh gõ ở tháng cũ vẫn ghi, ROW_MOVED xếp sau khóa tháng, ngày so với tháng sau khi
    sửa, hoặc gửi lại cùng khóa sau khi chuyến chuyển tháng không trả kết quả đã lưu."""
    service, extra = _kind(pg, "sawmv-type"), _kind(pg, "sawmv-extra")
    c, (trip,) = _book(pg, "SAWMV", "1000")
    target, many = json.dumps({"trip_id": trip}), json.dumps([{"trip_id": trip}])
    call(pg, "set_trip_fee_type", c, version(pg, c), "sawmv-fee", target, service, 70)
    call(pg, "set_trip_domestic", c, version(pg, c), "sawmv-domestic", trip, 400)
    line = _line(pg, "trip_id", trip, service)
    v = version(pg, c)
    call(pg, "edit_trip_info", c, v, "sawmv-move", trip, "event_date", "2026-02-03", seen("2026-01-01", cell="date"))
    require(_date(pg, trip) == "2026-02-03/2026-02-01", f"fixture did not move the trip: {_date(pg, trip)}")

    old_fee = seen(70, cell="fee")
    stale = (
        ("edit_trip_price", (trip, 1100, None, seen(1000))),
        ("set_trip_fee_type", (target, service, 80, old_fee)),
        ("add_trip_fees", (many, extra, 5, None, seen(cell="fee"))),
        ("replace_trip_fee", (line, service, 90, None, old_fee)),
        ("void_trip_fee", (line, old_fee)),
        ("set_trip_domestic", (trip, 500, seen(400))),
        ("edit_trip_info", (trip, "event_date", "2026-01-09", seen("2026-01-01", cell="date"))),
    )
    for n, (name, args) in enumerate(stale):
        _refused(pg, c, name, v, f"sawmv-stale-{n}", *args, error="ROW_MOVED")
    # ROW_MOVED đứng trước khóa tháng: người còn gõ ở tháng cũ không bị báo khóa của tháng mới.
    _lock(pg, c, FEB)
    for month, code in ((OLD, "ROW_MOVED"), (NEW, "MONTH_LOCKED")):
        _refused(pg, c, "edit_trip_price", v, f"sawmv-lock-price-{month}", trip, 1100, None, seen(1000, month=month), error=code)
        _refused(pg, c, "set_trip_fee_type", v, f"sawmv-lock-fee-{month}", target, service, 80,
                 seen(70, cell="fee", month=month), error=code)
    fixture_open_month(pg, c, FEB)

    # Cùng số gửi lại với tháng mới, vẫn bản sổ cũ: lưu.
    price = (trip, 1100, None, seen(1000, month=NEW))
    domestic = (trip, 500, seen(400, month=NEW))
    priced = call(pg, "edit_trip_price", c, v, "sawmv-price", *price)
    call(pg, "replace_trip_fee", c, v, "sawmv-replace", line, service, 90, None, seen(70, cell="fee", month=NEW))
    call(pg, "set_trip_fee_type", c, v, "sawmv-set", target, service, 80, seen(90, cell="fee", month=NEW))
    add = (many, extra, 5, None, seen(cell="fee", month=NEW))
    added = call(pg, "add_trip_fees", c, v, "sawmv-add", *add)
    call(pg, "void_trip_fee", c, v, "sawmv-void", _line(pg, "trip_id", trip, extra), seen(5, cell="fee", month=NEW))
    shared = call(pg, "set_trip_domestic", c, v, "sawmv-domestic-new", *domestic)
    call(pg, "edit_trip_info", c, v, "sawmv-date", trip, "event_date", "2026-01-09", seen("2026-02-03", cell="date"))
    require((_price(pg, trip), _date(pg, trip), _domestic(pg, "trip_id", trip)) == ("1100/80", "2026-01-09/2026-01-01", "500"),
            f"moved trip after resend: {_price(pg, trip)} {_date(pg, trip)} {_domestic(pg, 'trip_id', trip)}")

    # Chuyến lại vừa đổi tháng sau khi lệnh đã ghi: gửi lại cùng khóa vẫn trả kết quả đầu, không ghi.
    footprint = _footprint(pg, c)
    for name, key, args, result in (("edit_trip_price", "sawmv-price", price, priced), ("add_trip_fees", "sawmv-add", add, added),
                                    ("set_trip_domestic", "sawmv-domestic-new", domestic, shared)):
        require(call(pg, name, c, v, key, *args) == result, f"{name}: retry after a move did not return the saved result")
    require(_footprint(pg, c) == footprint, "a retry after a move wrote again")
    assert_allocations(pg, c)

    call(pg, "delete_trip", c, version(pg, c), "sawmv-delete", trip)
    line = _line(pg, "trip_id", trip, service)
    gone = (
        ("edit_trip_price", (trip, 1200, None, seen(1100))),
        ("set_trip_fee_type", (target, service, 95, seen(80, cell="fee"))),
        ("add_trip_fees", (many, extra, 5, None, seen(cell="fee"))),
        ("replace_trip_fee", (line, service, 95, None, seen(80, cell="fee"))),
        ("void_trip_fee", (line, seen(80, cell="fee"))),
        ("set_trip_domestic", (trip, 600, seen(500))),
        ("edit_trip_info", (trip, "event_date", "2026-01-12", seen("2026-01-09", cell="date"))),
    )
    for n, (name, args) in enumerate(gone):
        _refused(pg, c, name, version(pg, c), f"sawmv-gone-{n}", *args, error="TRIP_NOT_FOUND")


def _moved_original(pg: Pg) -> None:
    """Đỏ khi: như trên cho dòng sổ gốc, vì tháng của nó nằm ở bản sửa dòng chứ không ở bảng chuyến."""
    service, extra = _kind(pg, "sawg-type"), _kind(pg, "sawg-extra")
    c, _ = _book(pg, "SAWG")
    row = _legacy(pg, c, {"container": "SAWG-L", "date": "2026-01-05", "from": "KHO A", "to": "CANG B",
                          "carrier": "HT", "unit_price": "100"}, 63)
    target, many = json.dumps({"legacy_row_id": row}), json.dumps([{"legacy_row_id": row}])
    call(pg, "set_trip_fee_type", c, version(pg, c), "sawg-fee", target, service, 70)
    call(pg, "edit_legacy_trip", c, version(pg, c), "sawg-domestic", row, "domestic_vnd", "40")
    line = _line(pg, "legacy_row_id", row, service)

    def total() -> str:
        return _on_page(pg, c, row)[0]

    v = version(pg, c)
    call(pg, "edit_legacy_trip", c, v, "sawg-move", row, "event_date", "2026-02-03", seen("2026-01-05", cell="date"))
    month = pg.value(f"SELECT sokhach._legacy_current({row})->>'month'")
    require(month == FEB, f"fixture did not move the original row: {month}")

    old_fee = seen(70, total(), cell="fee")
    stale = (
        ("edit_legacy_trip", (row, "unit_price_vnd", "200", seen(100, total()))),
        ("set_trip_fee_type", (target, service, 80, old_fee)),
        ("add_trip_fees", (many, extra, 5, None, seen(counted=total(), cell="fee"))),
        ("replace_trip_fee", (line, service, 90, None, old_fee)),
        ("void_trip_fee", (line, old_fee)),
        ("edit_legacy_trip", (row, "domestic_vnd", "50", seen(40))),
        ("edit_legacy_trip", (row, "event_date", "2026-01-09", seen("2026-01-05", cell="date"))),
    )
    for n, (name, args) in enumerate(stale):
        _refused(pg, c, name, v, f"sawg-stale-{n}", *args, error="ROW_MOVED")

    call(pg, "replace_trip_fee", c, v, "sawg-replace", line, service, 90, None, seen(70, total(), cell="fee", month=NEW))
    call(pg, "set_trip_fee_type", c, v, "sawg-set", target, service, 80, seen(90, total(), cell="fee", month=NEW))
    call(pg, "add_trip_fees", c, v, "sawg-add", many, extra, 5, None, seen(counted=total(), cell="fee", month=NEW))
    call(pg, "void_trip_fee", c, v, "sawg-void", _line(pg, "legacy_row_id", row, extra), seen(5, total(), cell="fee", month=NEW))
    call(pg, "edit_legacy_trip", c, v, "sawg-price", row, "unit_price_vnd", "200", seen(100, total(), month=NEW))
    call(pg, "edit_legacy_trip", c, v, "sawg-domestic-new", row, "domestic_vnd", "50", seen(40, month=NEW))
    call(pg, "edit_legacy_trip", c, v, "sawg-date", row, "event_date", "2026-01-09", seen("2026-02-03", cell="date"))
    require((total(), _on_page(pg, c, row)[1], _domestic(pg, "legacy_row_id", row)) == ("280", "2026-01-09", "50"),
            f"original row after resend: {total()} {_on_page(pg, c, row)[1]} {_domestic(pg, 'legacy_row_id', row)}")
    assert_allocations(pg, c)

    shown = total()
    call(pg, "delete_legacy_trip", c, version(pg, c), "sawg-delete", row)
    gone = (
        ("edit_legacy_trip", (row, "unit_price_vnd", "300", seen(200, shown))),
        ("edit_legacy_trip", (row, "domestic_vnd", "60", seen(50))),
        ("edit_legacy_trip", (row, "event_date", "2026-01-12", seen("2026-01-09", cell="date"))),
        ("set_trip_fee_type", (target, service, 95, seen(80, shown, cell="fee"))),
        ("add_trip_fees", (many, extra, 5, None, seen(counted=shown, cell="fee"))),
    )
    for n, (name, args) in enumerate(gone):
        _refused(pg, c, name, version(pg, c), f"sawg-gone-{n}", *args, error="LEGACY_NOT_FOUND")


def _same_fee_twice(pg: Pg) -> None:
    """Đỏ khi: hai người thêm cùng một loại phí đều thành công (cộng hai lần), hoặc hai loại khác nhau lại chặn nhau."""
    kinds = [_kind(pg, f"sawa-type-{n}") for n in range(3)]
    c, (trip, other) = _book(pg, "SAWA", "1000", "2000")
    many = json.dumps([{"trip_id": trip}])
    v = version(pg, c)

    def add(key: str, kind: int) -> str:
        return _sql("add_trip_fees", c, v, key, many, kind, 70, None, seen(cell="fee"))

    _, error = _after(pg, "same", add("sawa-first", kinds[0]), add("sawa-second", kinds[0]))
    require("CELL_CHANGED" in error, f"the same fee was added twice: {error[-500:]}")
    require(([row["amount"] for row in _lines(pg, trip)], version(pg, c)) == (["70"], v + 1), f"one line expected: {_lines(pg, trip)}")
    v = version(pg, c)
    saved, error = _after(pg, "two", add("sawa-third", kinds[1]), add("sawa-fourth", kinds[2]))
    require(error == "" and saved != "", f"different fee types blocked each other: {error[-500:]}")
    require(sorted(row["type"] for row in _lines(pg, trip)) == sorted(kinds), f"two types expected: {_lines(pg, trip)}")
    # Đang có khoản của loại thì saw là tổng đang hiện.
    _refused(pg, c, "add_trip_fees", version(pg, c), "sawa-missing", many, kinds[0], 5, None, seen(cell="fee"), error="CELL_CHANGED")
    call(pg, "add_trip_fees", c, v, "sawa-more", many, kinds[0], 5, None, seen(70, cell="fee"))

    # Thêm cho nhiều dòng không nhận saw và vẫn so cả sổ.
    both = json.dumps([{"trip_id": trip}, {"trip_id": other}])
    _refused(pg, c, "add_trip_fees", version(pg, c), "sawa-many", both, kinds[1], 5, None, seen(cell="fee"), error="INVALID_COMMAND")
    reject_call(pg, "add_trip_fees", c, v, "sawa-many-stale", both, kinds[1], 5, None, error="VERSION_CONFLICT")
    assert_allocations(pg, c)


def _domestic_beside_price(pg: Pg) -> None:
    """Đỏ khi: nội địa hay ngày của dòng sổ gốc còn so Thành tiền, nên người khác sửa giá là chúng bị chặn oan."""
    c, _ = _book(pg, "SAWD")
    row = _legacy(pg, c, {"container": "SAWD-L", "date": "2026-01-05", "from": "KHO A", "to": "CANG B",
                          "carrier": "HT", "unit_price": "100"}, 64)
    shown = _on_page(pg, c, row)[0]
    v = version(pg, c)
    saved, error = _after(pg, "domestic", _sql("edit_legacy_trip", c, v, "sawd-theirs", row, "unit_price_vnd", "150", seen(100, shown)),
                          _sql("edit_legacy_trip", c, v, "sawd-mine", row, "domestic_vnd", "40", seen()))
    require(error == "" and saved != "", f"domestic was blocked by a price change: {error[-500:]}")
    call(pg, "edit_legacy_trip", c, v, "sawd-date", row, "event_date", "2026-01-06", seen("2026-01-05", cell="date"))
    _refused(pg, c, "edit_legacy_trip", v, "sawd-price", row, "unit_price_vnd", "160", seen(100, shown), error="CELL_CHANGED")
    require(_domestic(pg, "legacy_row_id", row) == "40", "domestic was not saved")


def _locked_month(pg: Pg) -> None:
    """Đỏ khi: saw đi vòng khóa tháng của máy, khóa một tháng chặn cả tháng khác, hoặc người (login có @) bị chặn."""
    c, (january, february) = _book(pg, "SAWQ", "1000", "2000")
    call(pg, "edit_trip_info", c, version(pg, c), "sawq-move", february, "event_date", "2026-02-03")
    v = version(pg, c)
    _lock(pg, c, JAN)
    _refused(pg, c, "edit_trip_price", v, "sawq-machine", january, 1100, None, seen(1000), error="MONTH_LOCKED")
    call(pg, "edit_trip_price", c, v, "sawq-other-month", february, 2100, None, seen(2000, month=NEW))
    human = "nhap@fake.test"
    call(pg, "edit_trip_price", c, v, "sawq-human-jan", january, 1100, None, seen(1000), actor=human)
    call(pg, "edit_trip_price", c, v, "sawq-human-feb", february, 2200, None, seen(2100, month=NEW), actor=human)
    require((_price(pg, january), _price(pg, february)) == ("1100/null", "2200/null"), "locked-month results wrong")


def check_so_da_thay_hai_may(pg: Pg) -> str:
    pg.sql(SO_DA_THAY_MIGRATION.read_text(encoding="utf-8"))
    _one_conflict_only(pg)
    _overwrite(pg)
    _moved_trip(pg)
    _moved_original(pg)
    _same_fee_twice(pg)
    _domestic_beside_price(pg)
    _locked_month(pg)
    return "one conflict blocks one cell; moved or deleted rows refused; same fee added once; locked month only for machines"
