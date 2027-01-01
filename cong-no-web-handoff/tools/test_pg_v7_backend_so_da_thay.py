"""SK-001 chặng 5: máy chủ so "số đã thấy" (saw) trước khi ghi (specs/so-khach-loi-nhap.md mục 2, 4).

Mỗi khối ghi "Đỏ khi" là lỗi mà khối đó bắt. Run only through disposable test_pg_v7_backend.py harness."""

from __future__ import annotations

import json
import time
from contextlib import contextmanager

from pg_v7_harness import (
    SO_DA_THAY_MIGRATION,
    SO_DA_THAY_ROLLBACK,
    Pg,
    PsqlSession,
    assert_allocations,
    call,
    fixture_open_month,
    lit,
    new_book,
    reject_call,
    require,
    trip_json,
    vat_from,
    version,
)
from test_pg_v7_backend_khoa_chu import _legacy, _lock
from test_pg_v7_backend_xoa_dong import _footprint

JAN, FEB = "2026-01-01", "2026-02-01"


def seen(value: object = None, counted: str | None = None, *, cell: str = "price", month: str | None = None) -> str:
    """Trường saw của một ô: None là ô trống (giá, ngày: null; phụ phí: missing), khác None là số hoặc ngày đang hiện. Tháng của
    dòng mặc định là tháng 1, riêng ô ngày lấy theo ngày đang hiện."""
    if month is None:
        month = str(value)[:7] if cell == "date" and value is not None else JAN[:7]
    if value is None:
        saw = {"month": month, "state": "missing" if cell == "fee" else "null"}
    else:
        saw = {"month": month, "state": "value", "text" if cell == "date" else "vnd": str(value)}
    if counted is not None:
        saw["counted"] = counted
    return json.dumps(saw)


def _book(pg: Pg, key: str, *units: str | None) -> tuple[int, list[int]]:
    """Sổ mở hai tháng, mỗi đơn giá một chuyến đã xác nhận ngày 01/01/2026 (None là chuyến chưa có giá)."""
    c = new_book(pg, (JAN, 100))
    for month in (JAN, FEB):
        fixture_open_month(pg, c, month)
    trips = []
    for n, unit in enumerate(units):
        trips += call(pg, "paste_trips", c, version(pg, c), f"{key}-paste-{n}", JAN,
                      trip_json(unit, container=f"{key}-{n}"))["trip_ids"]
    return c, trips


def _price(pg: Pg, trip: int) -> str:
    return pg.value("SELECT coalesce(unit_price_vnd::text,'null')||'/'||coalesce(other_fee_vnd::text,'null') "
                    f"FROM sokhach.trip_price_rev WHERE trip_id={trip} ORDER BY id DESC LIMIT 1")


def _date(pg: Pg, trip: int) -> str:
    return pg.value(f"SELECT event_date||'/'||debt_month FROM sokhach.v_trip_current WHERE id={trip}")


def _lines(pg: Pg, trip: int) -> list[dict]:
    return json.loads(pg.value("SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'type',fee_type_id,'amount',amount_vnd::text,"
                               "'note',note) ORDER BY id),'[]'::jsonb) FROM sokhach.trip_fee_line "
                               f"WHERE trip_id={trip} AND voided_by_event IS NULL"))


def _refused(pg: Pg, customer: int, name: str, *args, error: str) -> None:
    """Lệnh bị từ chối đúng mã và không để lại gì: số tiền, phiên bản, sự kiện, khóa chống trùng."""
    before = _footprint(pg, customer)
    reject_call(pg, name, customer, *args, error=error)
    require(_footprint(pg, customer) == before, f"refused {name} ({error}) still wrote something")


@contextmanager
def _sessions(pg: Pg, tag: str):
    """Hai phiên psql thật; trả về (a, b, pid_a, pid_b), cả hai đã BEGIN."""
    a, b = PsqlSession(pg, f"v7_saw_a_{tag}"), PsqlSession(pg, f"v7_saw_b_{tag}")
    try:
        pids = []
        for session, actor in ((a, "first"), (b, "second")):
            session.send(f"BEGIN; SET LOCAL sokhach.actor='{actor}'; SELECT pg_backend_pid()")
            pids.append(int(session.line()))
        yield a, b, pids[0], pids[1]
    finally:
        a.close()
        b.close()


def _wait_blocked(pg: Pg, holder: int, waiter: int) -> None:
    probe = f"SELECT {holder}=ANY(pg_blocking_pids({waiter}))"
    deadline = time.monotonic() + 8
    while time.monotonic() < deadline and pg.value(probe) != "t":
        time.sleep(0.05)
    require(pg.value(probe) == "t", "second writer did not wait for the ledger lock")


def _commit(session: PsqlSession) -> None:
    session.send("COMMIT; SELECT 'done'")
    require(session.line() == "done", "commit failed")


def _pending_hash(pg: Pg) -> None:
    """Đỏ khi: lệnh không mang saw đổi băm (thêm khóa 'saw': null vào thân lệnh), đổi kết quả hay đổi mã lỗi. Tám lệnh ghi bằng
    hàm CŨ (hoàn tác migration), nâng lại rồi gửi lại cùng khóa: phải trả đúng kết quả đã lưu. Đỏ cả khi rollback không chạy được."""
    pg.sql(SO_DA_THAY_ROLLBACK.read_text(encoding="utf-8"))
    try:
        c, (trip,) = _book(pg, "SAWH", "1000")
        legacy = _legacy(pg, c, {"container": "SAWH-L", "date": "2026-01-05", "from": "KHO A", "to": "CANG B",
                                 "carrier": "HT", "unit_price": "100"}, 61)
        kind = call(pg, "add_fee_type", "sawh-type", "FAKE SAW HASH", "service")["id"]
        sent = []

        def old(name: str, *args) -> dict:
            v = version(pg, c)
            key = f"sawh-{len(sent)}"
            sent.append((name, v, key, args, call(pg, name, c, v, key, *args)))
            return sent[-1][4]

        old("edit_trip_price", trip, 1100, None)
        old("edit_trip_info", trip, "event_date", "2026-01-02")
        old("edit_legacy_trip", legacy, "unit_price_vnd", "150")
        old("set_trip_fee_type", json.dumps({"trip_id": trip}), kind, 200)
        line = _lines(pg, trip)[0]["id"]
        old("replace_trip_fee", line, kind, 300, "FAKE")
        old("void_trip_fee", _lines(pg, trip)[0]["id"])
        old("add_trip_fees", json.dumps([{"trip_id": trip}]), kind, 400, None)
        old("set_trip_domestic", trip, 50)
    finally:
        pg.sql(SO_DA_THAY_MIGRATION.read_text(encoding="utf-8"))
    footprint = _footprint(pg, c)
    for name, v, key, args, result in sent:
        require(call(pg, name, c, v, key, *args) == result, f"{name}: a command waiting across the deploy no longer matches its key")
    require(_footprint(pg, c) == footprint, "a replayed command wrote again")
    # Không saw thì bản sổ cũ vẫn bị từ chối, mỗi đường giữ mã của nó.
    stale = version(pg, c) - 1
    _refused(pg, c, "edit_trip_price", stale, "sawh-stale-1", trip, 1200, None, error="STALE_LEDGER")
    _refused(pg, c, "edit_legacy_trip", stale, "sawh-stale-2", legacy, "unit_price_vnd", "160", error="STALE_LEDGER")
    _refused(pg, c, "set_trip_fee_type", stale, "sawh-stale-3", json.dumps({"trip_id": trip}), kind, 5, error="VERSION_CONFLICT")
    _refused(pg, c, "add_trip_fees", stale, "sawh-stale-4", json.dumps([{"trip_id": trip}]), kind, 5, None, error="VERSION_CONFLICT")
    _refused(pg, c, "set_trip_domestic", stale, "sawh-stale-5", trip, 60, error="STALE_LEDGER")


def _two_clients(pg: Pg) -> None:
    """Đỏ khi: không so saw (người ghi sau đè số người trước), còn từ chối bản sổ cũ dù hai ô khác nhau, nhận bản sổ lớn hơn hiện
    hành, so sau idempotency sai thứ tự (gửi lại bị CELL_CHANGED), hay saw không vào băm."""
    c, (one, two) = _book(pg, "SAWT", "1000", "2000")
    v = version(pg, c)
    first = call(pg, "edit_trip_price", c, v, "sawt-a", one, 1100, None, seen(1000))
    _refused(pg, c, "edit_trip_price", v, "sawt-b", one, 1200, None, seen(1000), error="CELL_CHANGED")
    require(_price(pg, one) == "1100/null", f"first write lost: {_price(pg, one)}")
    # Ô khác của cùng bản sổ cũ: giá chuyến thứ hai và ngày của chuyến thứ nhất đều lưu.
    call(pg, "edit_trip_price", c, v, "sawt-other-trip", two, 2100, None, seen(2000))
    call(pg, "edit_trip_info", c, v, "sawt-other-cell", one, "event_date", "2026-01-02", seen("2026-01-01", cell="date"))
    require((_price(pg, two), _date(pg, one)) == ("2100/null", "2026-01-02/2026-01-01"), "a different cell was not saved")
    _refused(pg, c, "edit_trip_price", version(pg, c) + 1, "sawt-future", two, 2200, None, seen(2100), error="STALE_LEDGER")

    # Gửi lại cùng khóa sau khi ô đã đổi: kết quả cũ, không ghi.
    call(pg, "edit_trip_price", c, version(pg, c), "sawt-later", one, 1300, None, seen(1100))
    footprint = _footprint(pg, c)
    require(call(pg, "edit_trip_price", c, v, "sawt-a", one, 1100, None, seen(1000)) == first, "retry did not return the saved result")
    require(_footprint(pg, c) == footprint and _price(pg, one) == "1300/null", "retry wrote again")
    for saw in (seen(999), None):
        reject_call(pg, "edit_trip_price", c, v, "sawt-a", one, 1100, None, saw, error="IDEMPOTENCY_CONFLICT")
    require(_footprint(pg, c) == footprint, "conflicting retry wrote something")


def _overlap(pg: Pg) -> None:
    """Đỏ khi: đọc ô trước khi giữ khóa dòng sổ (người sau đọc số cũ, chờ khóa rồi đè). Hai phiên thật, phiên sau phải chờ."""
    kind = call(pg, "add_fee_type", "sawo-type", "FAKE SAW OVERLAP", "service")["id"]
    for tag, command in (
            ("price", lambda c, v, key, trip, n: f"SELECT sokhach.edit_trip_price({c},{v},'{key}',{trip},{n},NULL,{lit(seen(1000))})"),
            ("fee", lambda c, v, key, trip, n: f"SELECT sokhach.set_trip_fee_type({c},{v},'{key}',"
                                               f"{lit(json.dumps({'trip_id': trip}))},{kind},{n},{lit(seen(cell='fee'))})")):
        c, (trip,) = _book(pg, f"SAWO-{tag}", "1000")
        v = version(pg, c)
        with _sessions(pg, tag) as (a, b, pid_a, pid_b):
            a.send(command(c, v, f"sawo-{tag}-a", trip, 1100))
            require(json.loads(a.line())["version"] == v + 1, "first writer did not stage")
            b.send(command(c, v, f"sawo-{tag}-b", trip, 1200))
            _wait_blocked(pg, pid_a, pid_b)
            _commit(a)
            b.proc.wait(timeout=10)
            stderr = b.proc.stderr.read() if b.proc.stderr else ""
        require("CELL_CHANGED" in stderr, f"{tag}: second writer crossed the first: {stderr[-500:]}")
        require(version(pg, c) == v + 1, f"{tag}: second writer changed the book")
        require((_price(pg, trip) if tag == "price" else _lines(pg, trip)[0]["amount"])
                == ("1100/null" if tag == "price" else "1100"), f"{tag}: first write lost")

    # Hai ô khác nhau chạy chồng: người sau chờ khóa rồi vẫn lưu.
    c, (one, two) = _book(pg, "SAWO-two", "1000", "2000")
    v = version(pg, c)
    with _sessions(pg, "two") as (a, b, pid_a, pid_b):
        a.send(f"SELECT sokhach.edit_trip_price({c},{v},'sawo-two-a',{one},1100,NULL,{lit(seen(1000))})")
        a.line()
        b.send(f"SELECT sokhach.edit_trip_price({c},{v},'sawo-two-b',{two},2100,NULL,{lit(seen(2000))})")
        _wait_blocked(pg, pid_a, pid_b)
        _commit(a)
        require(json.loads(b.line())["version"] == v + 2, "other cell was refused after waiting")
        _commit(b)
    require((_price(pg, one), _price(pg, two)) == ("1100/null", "2100/null"), "an overlapping write was lost")


def _dated(shape: str) -> str:
    """Ghép tháng đúng vào một saw sai hình, để lệnh bị từ chối đúng vì chỗ sai đang thử chứ không phải vì thiếu tháng."""
    saw = json.loads(shape)
    return json.dumps({"month": JAN[:7], **saw}) if isinstance(saw, dict) else shape


def _blank_and_shapes(pg: Pg) -> None:
    """Đỏ khi: trống và 0 lẫn nhau (so bằng <>, coalesce), hoặc SQL nhận saw sai hình (dựa hết vào lớp Python)."""
    c, (blank,) = _book(pg, "SAWB", None)
    kind = call(pg, "add_fee_type", "sawb-type", "FAKE SAW BLANK", "service")["id"]
    target = json.dumps({"trip_id": blank})
    _refused(pg, c, "edit_trip_price", version(pg, c), "sawb-0-on-blank", blank, 5, None, seen(0), error="CELL_CHANGED")
    call(pg, "edit_trip_price", c, version(pg, c), "sawb-zero", blank, 0, None, seen())
    require(_price(pg, blank) == "0/null", "zero was not saved over a blank cell")
    _refused(pg, c, "edit_trip_price", version(pg, c), "sawb-blank-on-0", blank, 5, None, seen(), error="CELL_CHANGED")
    call(pg, "edit_trip_price", c, version(pg, c), "sawb-five", blank, 5, None, seen(0))
    _refused(pg, c, "set_trip_fee_type", version(pg, c), "sawb-fee-0", target, kind, 7, seen(0, cell="fee"), error="CELL_CHANGED")
    call(pg, "set_trip_fee_type", c, version(pg, c), "sawb-fee", target, kind, 7, seen(cell="fee"))
    _refused(pg, c, "set_trip_fee_type", version(pg, c), "sawb-fee-missing", target, kind, 9, seen(cell="fee"), error="CELL_CHANGED")

    line = _lines(pg, blank)[0]["id"]
    v = version(pg, c)
    common = ["null", "[]", "{}", '"5"', '{"state":1,"vnd":"5"}', '{"state":"value"}', '{"state":"value","vnd":5}',
              '{"state":"value","vnd":null}', '{"state":"value","vnd":"05"}', '{"state":"value","vnd":"5.0"}',
              '{"state":"value","vnd":"5","extra":"1"}']
    shapes = (
        ("edit_trip_price", (blank, 9, None), common + ['{"state":"missing"}', '{"state":"value","vnd":"-1"}',
                                                        '{"state":"null","vnd":"5"}', '{"state":"null","counted":"5"}']),
        ("edit_trip_info", (blank, "event_date", "2026-01-03"), [
            "null", '{"state":"missing"}', '{"state":"value","vnd":"2026-01-01"}', '{"state":"value","text":"01/01/2026"}',
            '{"state":"value","text":20260101}', '{"state":"value","text":"2026-01-01","counted":"0"}']),
        ("set_trip_fee_type", (target, kind, 9), common + ['{"state":"null"}', '{"state":"missing","vnd":"7"}']),
        ("replace_trip_fee", (line, kind, 9, None), ["null", '{"state":"null"}']),
        ("void_trip_fee", (line,), ["null", '{"state":"null"}']),
        ("add_trip_fees", (json.dumps([{"trip_id": blank}]), kind, 9, None), common + ['{"state":"null"}', '{"state":"missing","vnd":"7"}']),
        ("set_trip_domestic", (blank, 9), common + ['{"state":"missing"}', '{"state":"null","counted":"5"}']),
    )
    for name, args, bad in shapes:
        for n, saw in enumerate(bad):
            _refused(pg, c, name, v, f"sawb-bad-{name}-{n}", *args, _dated(saw), error="INVALID_COMMAND")
    # Tháng thiếu hay sai hình, mọi chỗ khác đúng với ô đang có.
    good = (
        ("edit_trip_price", (blank, 9, None), {"state": "value", "vnd": "5"}),
        ("edit_trip_info", (blank, "event_date", "2026-01-03"), {"state": "value", "text": "2026-01-01"}),
        ("set_trip_fee_type", (target, kind, 9), {"state": "value", "vnd": "7"}),
        ("add_trip_fees", (json.dumps([{"trip_id": blank}]), kind, 9, None), {"state": "value", "vnd": "7"}),
        ("replace_trip_fee", (line, kind, 9, None), {"state": "value", "vnd": "7"}),
        ("void_trip_fee", (line,), {"state": "value", "vnd": "7"}),
        ("set_trip_domestic", (blank, 9), {"state": "null"}),
    )
    wrong = ({}, {"month": "2026-1"}, {"month": "2026-13"}, {"month": "2026-01-01"}, {"month": 202601}, {"month": None})
    for name, args, saw in good:
        for n, month in enumerate(wrong):
            _refused(pg, c, name, v, f"sawb-month-{name}-{n}", *args, json.dumps({**saw, **month}), error="INVALID_COMMAND")
    # Ô không nhận saw, và lệnh giá có saw không nhận phụ phí (kể cả đúng số đang có).
    _refused(pg, c, "edit_trip_info", v, "sawb-text-cell", blank, "origin", "FAKE-C", seen("2026-01-01", cell="date"), error="INVALID_COMMAND")
    for n, other in enumerate((7, 0)):
        _refused(pg, c, "edit_trip_price", v, f"sawb-other-{n}", blank, 9, other, seen(5), error="INVALID_COMMAND")


def _fee_lines(pg: Pg) -> None:
    """Đỏ khi: đặt số so một khoản thay vì tổng của loại (từ chối sai hay nhận sai), sửa/xóa so tổng thay vì đúng khoản, khoản đã hủy
    đổi mã lỗi, đổi loại của khoản mà vẫn nhận saw, hoặc lệnh giá có saw hủy, gộp, đổi ghi chú các khoản phụ phí (kể cả khi chúng
    cộng lại bằng 0), không chia lại phiếu thu hay ghi Lịch sử mất phụ phí."""
    service = call(pg, "add_fee_type", "sawf-type", "FAKE SAW FEE", "service")["id"]
    discount = int(pg.value("SELECT id FROM sokhach.fee_type WHERE system_key='discount'"))
    c, (trip,) = _book(pg, "SAWF", "1000")
    target = json.dumps({"trip_id": trip})
    for n, amount in enumerate((70, 30)):
        call(pg, "add_trip_fees", c, version(pg, c), f"sawf-add-{n}", json.dumps([{"trip_id": trip}]), service, amount, f"FAKE {n}")
    big, small = (row["id"] for row in _lines(pg, trip))
    v = version(pg, c)
    _refused(pg, c, "set_trip_fee_type", v, "sawf-one-line", target, service, 500, seen(70, cell="fee"), error="CELL_CHANGED")
    _refused(pg, c, "replace_trip_fee", v, "sawf-sum-replace", big, service, 80, "FAKE 0", seen(100, cell="fee"), error="CELL_CHANGED")
    _refused(pg, c, "void_trip_fee", v, "sawf-sum-void", small, seen(100, cell="fee"), error="CELL_CHANGED")
    call(pg, "replace_trip_fee", c, v, "sawf-replace", big, service, 80, "FAKE 0", seen(70, cell="fee"))
    call(pg, "void_trip_fee", c, v, "sawf-void", small, seen(30, cell="fee"))
    # Khoản đã hủy hay đã thay: giữ mã hiện có, dù saw đúng hay sai.
    _refused(pg, c, "void_trip_fee", version(pg, c), "sawf-gone-void", small, seen(30, cell="fee"), error="FEE_LINE_NOT_FOUND")
    _refused(pg, c, "replace_trip_fee", version(pg, c), "sawf-gone-replace", big, service, 90, None, seen(1, cell="fee"),
             error="FEE_LINE_NOT_FOUND")
    call(pg, "set_trip_fee_type", c, version(pg, c), "sawf-set", target, service, 120, seen(80, cell="fee"))
    require([row["amount"] for row in _lines(pg, trip)] == ["120"], f"set total wrong: {_lines(pg, trip)}")

    # Hai khoản cùng loại: ô đang hiện tổng 100, đặt số khác vào ô đó phải được nhận.
    both, (pair,) = _book(pg, "SAWP", "1000")
    for n, amount in enumerate((70, 30)):
        call(pg, "add_trip_fees", both, version(pg, both), f"sawp-add-{n}", json.dumps([{"trip_id": pair}]), service, amount, None)
    call(pg, "set_trip_fee_type", both, version(pg, both), "sawp-set", json.dumps({"trip_id": pair}), service, 500, seen(100, cell="fee"))
    require([row["amount"] for row in _lines(pg, pair)] == ["500"], f"a cell showing two lines cannot be edited: {_lines(pg, pair)}")

    # Đổi loại của khoản: saw chỉ mang số của khoản cũ, không nói gì về loại mới (đồng nghiệp có thể vừa ghi loại đó). Không nhận saw,
    # nên lệnh vẫn so cả sổ và hai người cùng ghi một phí thì người sau bị hỏi.
    wanted = call(pg, "add_fee_type", "sawf-wanted", "FAKE SAW WANTED", "service")["id"]
    kind, (moved,) = _book(pg, "SAWK2", "1000")
    at = json.dumps([{"trip_id": moved}])
    call(pg, "add_trip_fees", kind, version(pg, kind), "sawk2-mine", at, service, 70, None)
    mine = _lines(pg, moved)[0]["id"]
    v = version(pg, kind)
    call(pg, "add_trip_fees", kind, v, "sawk2-theirs", at, wanted, 70, None, seen(cell="fee"))
    _refused(pg, kind, "replace_trip_fee", v, "sawk2-type-saw", mine, wanted, 70, None, seen(70, cell="fee"), error="INVALID_COMMAND")
    _refused(pg, kind, "replace_trip_fee", v, "sawk2-type-old", mine, wanted, 70, None, error="VERSION_CONFLICT")
    require(_price(pg, moved) == "1000/140", f"fixture type change: {_price(pg, moved)}")

    # Giá có saw giữ nguyên các khoản; hai khoản cộng lại bằng 0 cũng vậy.
    call(pg, "set_trip_fee_type", c, version(pg, c), "sawf-less", target, discount, -120, seen(cell="fee"))
    lines = _lines(pg, trip)
    require(len(lines) == 2 and _price(pg, trip) == "1000/0", f"fixture zero total: {lines} {_price(pg, trip)}")
    call(pg, "edit_trip_price", c, version(pg, c), "sawf-price-zero", trip, 1500, None, seen(1000))
    require(_lines(pg, trip) == lines and _price(pg, trip) == "1500/0", f"price with saw touched fee lines: {_lines(pg, trip)}")
    assert_allocations(pg, c)

    # Cùng tiền như gửi phụ phí hiện hành theo đường cũ: hai sổ giống nhau, một sổ dùng saw. Nợ 100 đầu kỳ; giá 1000 lên 3000, phí 100.
    # Phiếu 600 nhỏ hơn nợ; phiếu 2500 lớn hơn nợ cũ, nên không chia lại thì phần dôi nằm ở trả trước, tổng nợ vẫn đúng
    # mà tháng vẫn hiện còn nợ: phải đọc chính các dòng chia.
    for paid, owed in ((600, 2600), (2500, 700)):
        _price_money(pg, service, paid, owed)


def _price_money(pg: Pg, service: int, paid: int, owed: int) -> None:
    results = []
    for key, saw in ((f"SAWM{paid}", True), (f"SAWN{paid}", False)):
        book, (row,) = _book(pg, key, "1000")
        for n, amount in enumerate((70, 30)):
            call(pg, "add_trip_fees", book, version(pg, book), f"{key}-add-{n}", json.dumps([{"trip_id": row}]), service, amount, None)
        call(pg, "record_receipt", book, version(pg, book), f"{key}-pay", "2026-02-02", "THU TIỀN", paid)
        args = (row, 3000, None, seen(1000)) if saw else (row, 3000, 100)
        call(pg, "edit_trip_price", book, version(pg, book), f"{key}-price", *args)
        ledger = call(pg, "get_ledger", book)
        assert_allocations(pg, book)
        history = json.loads(pg.value("""SELECT jsonb_build_array("before"->'price'->'unit_price_vnd',"before"->'price'->'other_fee_vnd',"""
                                      """"after"->'price'->'unit_price_vnd',"after"->'price'->'other_fee_vnd') FROM sokhach.event """
                                      f"WHERE customer_id={book} AND idempotency_key='{key}-price' AND kind='price_edit'"))
        require(history == [1000, 100, 3000, 100], f"history of a price edit lost the fee: {history}")
        require(int(ledger["total_outstanding_vnd"]) == owed, f"debt after a price edit: {ledger['total_outstanding_vnd']}, want {owed}")
        split = json.loads(pg.value("SELECT jsonb_object_agg(kind,vnd) FROM (SELECT l.kind,sum(l.amount_vnd) AS vnd FROM sokhach.receipt_line l "
                                    f"WHERE l.customer_id={book} AND l.superseded_by_event IS NULL GROUP BY l.kind) x"))
        require(split == {"debt": paid}, f"receipt was not split again after a price edit: {split}, want all {paid} on the debt")
        results.append((ledger["total_outstanding_vnd"], ledger["months"], _price(pg, row),
                        [(line["type"], line["amount"], line["note"]) for line in _lines(pg, row)]))
    require(results[0] == results[1], f"price with saw computes different money: {results}")


def _on_page(pg: Pg, customer: int, row: int) -> tuple[str, str]:
    """(Thành tiền, ngày) trang Sổ khách vẽ cho dòng sổ gốc sửa được, đọc từ get_ledger như trang: current.counted_vnd + vat_vnd và
    current.event_date (preview/so-khach-v7-trips-ui.js countedCell, curDay; so-khach-v7-model.js legacyShown)."""
    item = next(r for r in call(pg, "get_ledger", customer)["legacy_rows"] if r["id"] == row)
    return str(int(item["current"]["counted_vnd"]) + int(item["vat_vnd"] or 0)), item["current"]["event_date"]


def _legacy_row(pg: Pg) -> None:
    """Đỏ khi: không so saw.counted (đơn giá giữ nguyên nhưng Thành tiền đã đổi vẫn ghi), so số trước VAT, nhận thiếu counted, hoặc
    số và ngày trang đang vẽ lệch số và ngày máy chủ đem so (khi đó mọi dòng sổ gốc đều bị từ chối)."""
    kind = call(pg, "add_fee_type", "sawl-type", "FAKE SAW LEGACY", "service")["id"]
    c, _ = _book(pg, "SAWL")
    row = _legacy(pg, c, {"container": "SAWL-L", "date": "2026-01-05", "from": "KHO A", "to": "CANG B",
                          "carrier": "HT", "unit_price": "100"}, 62)
    call(pg, "set_customer_vat", c, version(pg, c), "sawl-vat", vat_from(pg, JAN, "row"), True)
    target = json.dumps({"legacy_row_id": row})

    def current() -> str:
        return pg.value("SELECT (d->>'unit_price_vnd')||'/'||(d->>'counted_vnd')||'/'||(d->>'event_date') "
                        f"FROM (SELECT sokhach._legacy_current({row}) AS d) x")

    def drawn(total: str) -> str:
        """Trang đang vẽ đúng Thành tiền này thì gửi nó làm saw.counted."""
        shown = _on_page(pg, c, row)[0]
        require(shown == total, f"page draws {shown} for the original row, the case sends {total}")
        return total

    def day(value: str) -> str:
        shown = _on_page(pg, c, row)[1]
        require(shown == value, f"page draws date {shown} for the original row, the case sends {value}")
        return value

    v = version(pg, c)
    # Thành tiền đang hiện là 108 (100 cộng VAT 8%), không phải 100.
    _refused(pg, c, "edit_legacy_trip", v, "sawl-pretax", row, "unit_price_vnd", "200", seen(100, "100"), error="CELL_CHANGED")
    _refused(pg, c, "edit_legacy_trip", v, "sawl-no-counted", row, "unit_price_vnd", "200", seen(100), error="INVALID_COMMAND")
    _refused(pg, c, "edit_legacy_trip", v, "sawl-text", row, "carrier", "FAKE", seen(100, drawn("108")), error="INVALID_COMMAND")
    call(pg, "edit_legacy_trip", c, v, "sawl-price", row, "unit_price_vnd", "200", seen(100, drawn("108")))
    require(current() == "200/200/2026-01-05", f"legacy price not saved: {current()}")
    # Đơn giá đổi giữa chừng: người còn thấy đơn giá cũ bị chặn ở ô giá. Ô ngày và nội địa không làm Thành tiền đổi nên cấm counted.
    _refused(pg, c, "edit_legacy_trip", v, "sawl-old-price", row, "unit_price_vnd", "300", seen(100, "108"), error="CELL_CHANGED")
    _refused(pg, c, "edit_legacy_trip", v, "sawl-date-counted", row, "event_date", "2026-01-06",
             seen("2026-01-05", "216", cell="date"), error="INVALID_COMMAND")
    _refused(pg, c, "edit_legacy_trip", v, "sawl-domestic-counted", row, "domestic_vnd", "40", seen(counted="216"),
             error="INVALID_COMMAND")

    # Thêm phụ phí: đơn giá giữ nguyên nhưng Thành tiền đổi (216 → 270).
    v = version(pg, c)
    call(pg, "set_trip_fee_type", c, v, "sawl-fee", target, kind, 50, seen(counted=drawn("216"), cell="fee"))
    drawn("270")
    _refused(pg, c, "edit_legacy_trip", v, "sawl-old-total", row, "unit_price_vnd", "300", seen(200, "216"), error="CELL_CHANGED")
    _refused(pg, c, "set_trip_fee_type", v, "sawl-fee-old", target, kind, 60, seen(50, "216", cell="fee"), error="CELL_CHANGED")
    _refused(pg, c, "set_trip_fee_type", v, "sawl-fee-bare", target, kind, 60, seen(50, cell="fee"), error="INVALID_COMMAND")
    line = int(pg.value(f"SELECT id FROM sokhach.trip_fee_line WHERE legacy_row_id={row} AND voided_by_event IS NULL"))
    _refused(pg, c, "void_trip_fee", v, "sawl-void-old", line, seen(50, "216", cell="fee"), error="CELL_CHANGED")
    call(pg, "replace_trip_fee", c, v, "sawl-replace", line, kind, 100, None, seen(50, drawn("270"), cell="fee"))
    # Thành tiền đã đổi nhiều lần kể từ bản v, ô ngày vẫn như đã thấy nên lưu.
    call(pg, "edit_legacy_trip", c, v, "sawl-date", row, "event_date", "2026-01-06", seen(day("2026-01-05"), cell="date"))
    require(current() == "200/300/2026-01-06", f"legacy row after fee and date: {current()}")
    day("2026-01-06")
    assert_allocations(pg, c)


def _blockers_and_undo(pg: Pg) -> None:
    """Đỏ khi: saw đi vòng tháng khóa, chuyến chờ kiểm hay đã xóa; hoặc hoàn tác ngày đè ngày người khác vừa sửa."""
    kind = call(pg, "add_fee_type", "sawk-type", "FAKE SAW LOCK", "service")["id"]
    c, (trip, held, gone) = _book(pg, "SAWK", "1000", "2000", "3000")

    def day(value: str) -> str:
        return seen(value, cell="date")

    # Đổi ngày sang tháng khác rồi hoàn tác: saw của lượt hoàn tác là ngày vừa ghi.
    call(pg, "edit_trip_info", c, version(pg, c), "sawk-move", trip, "event_date", "2026-02-03", day("2026-01-01"))
    call(pg, "edit_trip_info", c, version(pg, c), "sawk-undo", trip, "event_date", "2026-01-01", day("2026-02-03"))
    require(_date(pg, trip) == "2026-01-01/2026-01-01", f"undo did not restore the date and month: {_date(pg, trip)}")
    v = version(pg, c)
    call(pg, "edit_trip_info", c, v, "sawk-mine", trip, "event_date", "2026-01-02", day("2026-01-01"))
    call(pg, "edit_trip_info", c, v, "sawk-theirs", trip, "event_date", "2026-01-03", day("2026-01-02"))
    _refused(pg, c, "edit_trip_info", v, "sawk-late-undo", trip, "event_date", "2026-01-01", day("2026-01-02"), error="CELL_CHANGED")

    pg.sql("INSERT INTO sokhach.trip_info_rev(trip_id,customer_id,debt_month,event_date,container,carrier,shipper,origin,destination,status,created_by_event) "
           "SELECT t.id,t.customer_id,t.debt_month,t.event_date,t.container,t.carrier,t.shipper,t.origin,t.destination,'pending_review',"
           f"(SELECT max(id) FROM sokhach.event WHERE customer_id={c}) FROM sokhach.v_trip_current t WHERE t.id={held}")
    call(pg, "delete_trip", c, version(pg, c), "sawk-delete", gone)
    for n, saw in enumerate((2000, 1)):
        _refused(pg, c, "edit_trip_price", version(pg, c), f"sawk-pending-{n}", held, 9, None, seen(saw), error="TRIP_PENDING_REVIEW")
        _refused(pg, c, "set_trip_fee_type", version(pg, c), f"sawk-pending-fee-{n}", json.dumps({"trip_id": held}), kind, 9,
                 seen(saw, cell="fee"), error="TRIP_PENDING_REVIEW")
    _refused(pg, c, "edit_trip_price", version(pg, c), "sawk-deleted", gone, 9, None, seen(3000), error="TRIP_NOT_FOUND")
    _refused(pg, c, "edit_trip_info", version(pg, c), "sawk-deleted-date", gone, "event_date", "2026-01-03", day("2026-01-01"),
             error="TRIP_NOT_FOUND")

    _lock(pg, c, JAN)   # người làm không có @ (máy) bị khóa tháng chặn
    for n, saw in enumerate((1000, 1)):
        _refused(pg, c, "edit_trip_price", version(pg, c), f"sawk-locked-{n}", trip, 9, None, seen(saw), error="MONTH_LOCKED")
        _refused(pg, c, "set_trip_fee_type", version(pg, c), f"sawk-locked-fee-{n}", json.dumps({"trip_id": trip}), kind, 9,
                 seen(saw, cell="fee"), error="MONTH_LOCKED")
    _refused(pg, c, "edit_trip_info", version(pg, c), "sawk-locked-date", trip, "event_date", "2026-01-04", day("2026-01-03"),
             error="MONTH_LOCKED")
    assert_allocations(pg, c)


def check_so_da_thay(pg: Pg) -> None:
    # Ca trước chạy lại migration cũ làm chữ ký cũ sống lại bên cạnh chữ ký mới: chạy lại bản này trước. Cũng là kiểm chạy hai lần.
    pg.sql(SO_DA_THAY_MIGRATION.read_text(encoding="utf-8"))
    pg.sql(SO_DA_THAY_MIGRATION.read_text(encoding="utf-8"))
    _pending_hash(pg)
    _two_clients(pg)
    _overlap(pg)
    _blank_and_shapes(pg)
    _fee_lines(pg)
    _legacy_row(pg)
    _blockers_and_undo(pg)
