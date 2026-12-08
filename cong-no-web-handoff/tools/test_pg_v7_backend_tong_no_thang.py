"""Tổng nợ cuối từng tháng của mọi sổ (TONG-NO-THANG-01), specs/bot-tra-cuu-du-viec.md.

Chỉ chạy qua harness V7 dùng một lần (test_pg_v7_backend.py), dữ liệu giả. Hàm chỉ đọc: không đổi version sổ.
DB harness dùng chung nên số tuyệt đối so với get_ledger của mọi sổ đang hoạt động; số của hai sổ mới so bằng hiệu trước/sau."""
import json
from itertools import pairwise

from pg_v7_harness import (
    actor_sql,
    call,
    fixture_open_month,
    lit,
    new_book,
    reject_call,
    require,
    version,
)

MONTH_SHIFT = "SELECT (date_trunc('month',now() AT TIME ZONE 'Asia/Ho_Chi_Minh') + interval '{} months')::date::text"
ACTIVE = ("FROM sokhach.customer c JOIN sokhach.cutover_customer cc ON cc.customer_id=c.id AND cc.status='active' "
          "JOIN sokhach.cutover x ON x.id=cc.cutover_id AND x.status='active' WHERE NOT c.archived")
FIELDS = ("prior_months_vnd", "charges_vnd", "received_vnd", "end_of_month_vnd", "receivable_vnd", "receivable_customers",
          "credit_vnd", "credit_customers")


def _ledger_end(months: list, month: str) -> int:
    """Còn nợ cuối `month` theo thanh tháng get_ledger: dòng muộn nhất không sau tháng đó; trước mọi dòng là nợ đầu của dòng đầu."""
    before = [row for row in months if row["month"] <= month]
    return int(before[-1]["end_of_month_vnd"]) if before else int(months[0]["prior_months_vnd"])


def _by_month(body: dict) -> dict:
    return {row["month"]: {key: int(row[key]) for key in FIELDS} for row in body["months"]}


def check_tong_no_thang(pg) -> None:
    current = pg.value(MONTH_SHIFT.format(0))
    prev2, prev1 = pg.value(MONTH_SHIFT.format(-2)), pg.value(MONTH_SHIFT.format(-1))
    before = _by_month(call(pg, "get_month_end_totals", None, None))

    # Sổ a nợ 1000 từ hai tháng trước; sổ b nợ 200 cùng tháng, tháng này trả 500 nên cuối tháng này dư 300.
    a = new_book(pg, (prev2, 1000))
    b = new_book(pg, (prev2, 200))
    fixture_open_month(pg, b, current)
    today = pg.value("SELECT (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date::text")
    call(pg, "record_receipt", b, version(pg, b), "tnt-thu", today, "THU TIỀN", 500, None)
    stamp = (version(pg, a), version(pg, b))
    body = call(pg, "get_month_end_totals", None, None)
    require((body["to"], body["current_month"], len(body["months"])) == (current, current, 12), f"default 12 months: {body['to']}")
    after = _by_month(body)
    zero = dict.fromkeys(FIELDS, 0)
    expected = {prev2: {**zero, "charges_vnd": 1200, "end_of_month_vnd": 1200, "receivable_vnd": 1200, "receivable_customers": 2},
                prev1: {**zero, "prior_months_vnd": 1200, "end_of_month_vnd": 1200, "receivable_vnd": 1200, "receivable_customers": 2},
                current: {**zero, "prior_months_vnd": 1200, "received_vnd": 500, "end_of_month_vnd": 700, "receivable_vnd": 1000,
                          "receivable_customers": 1, "credit_vnd": -300, "credit_customers": 1}}
    for month, row in after.items():
        delta = {key: row[key] - before[month][key] for key in FIELDS}
        require(delta == expected.get(month, zero), f"two new books change {month} by {delta}")

    # Mọi sổ đang hoạt động: từng tháng cộng đúng thanh tháng get_ledger của từng sổ (cả tháng sổ không có dòng).
    ledgers = json.loads(pg.value(actor_sql(
        f"SELECT coalesce(jsonb_agg(jsonb_build_array(c.id,sokhach.get_ledger(c.id)->'months') ORDER BY c.id),'[]') {ACTIVE}")))
    for month, row in after.items():
        ends = [_ledger_end(months, month) for _, months in ledgers]
        got = (row["end_of_month_vnd"], row["receivable_vnd"], row["receivable_customers"], row["credit_vnd"], row["credit_customers"])
        want = (sum(ends), sum(e for e in ends if e > 0), sum(e > 0 for e in ends), sum(e for e in ends if e < 0), sum(e < 0 for e in ends))
        require(got == want, f"{month} equals the sum of ledger month bars: {got} vs {want}")
        require(row["prior_months_vnd"] + row["charges_vnd"] - row["received_vnd"] == row["end_of_month_vnd"], f"identity {month}")
    months = sorted(after)
    for earlier, later in pairwise(months):
        require(after[later]["prior_months_vnd"] == after[earlier]["end_of_month_vnd"], f"{later} opens where {earlier} closed")

    # Tháng hiện tại: nợ là thẻ Tổng nợ của get_dashboard (sổ còn nợ > 0), khi không sổ nào có tháng sau tháng hiện tại.
    future = pg.value(f"SELECT EXISTS (SELECT 1 FROM sokhach.v_outstanding_month v WHERE v.debt_month>{lit(current)}::date "
                      f"AND v.customer_id IN (SELECT c.id {ACTIVE}))")
    if future == "f":
        dash = pg.value(f"SELECT coalesce(sum(t) FILTER (WHERE t>0),0)||','||count(*) FILTER (WHERE t>0) FROM (SELECT "
                        f"(SELECT coalesce(sum(v.outstanding_vnd),0) FROM sokhach.v_outstanding_month v WHERE v.customer_id=c.id) t {ACTIVE}) s")
        require(dash == f"{after[current]['receivable_vnd']},{after[current]['receivable_customers']}", f"dashboard receivable rule: {dash}")

    # Khoảng tháng: ngày đầu tháng, từ ≤ đến ≤ tháng hiện tại, tối đa 36 tháng.
    first36 = pg.value(MONTH_SHIFT.format(-35))
    require(len(call(pg, "get_month_end_totals", first36, current)["months"]) == 36, "36 months allowed")
    require([row["month"] for row in call(pg, "get_month_end_totals", prev1, prev1)["months"]] == [prev1], "single month")
    for bad in ((pg.value(MONTH_SHIFT.format(-36)), current), (current, pg.value(MONTH_SHIFT.format(1))), (current, prev1),
                (prev1[:8] + "15", current), (prev1, current[:8] + "02")):
        reject_call(pg, "get_month_end_totals", *bad, error="INVALID_MONTH")
    require((version(pg, a), version(pg, b)) == stamp, "month-end totals are read only")
