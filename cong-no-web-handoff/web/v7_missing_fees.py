"""Chuyến có thể thiếu phí, mỗi chuyến một dòng chữ ở Việc cần làm (BAO-THIEU-PHI-01). Chỉ đọc: không cộng tiền, không ghi gì.

Hai nguồn:
1. Giấy bảo hiểm Zalo mà chuyến của nó chưa có khoản Bảo hiểm (`papers`). Ở đây được ghép theo container và ngày tàu chạy, vì chỉ
   để nhắc người; job ghi phí vẫn đòi khớp booking (BAO-HIEM-ZALO-01).
2. Chuyến web đã có giá mà thiếu khoản sổ đó thường thu (`usual`). Giá thường gõ cuối tháng nên chuyến chưa giá không nhắc.
"""

from __future__ import annotations

import datetime as dt
import sys
import threading
import time
from collections.abc import Callable
from typing import Any

from v7_book_match import iso
from v7_insurance_queue import NO_CHARGE_BOOKS, ContainerIndex, evaluate
from v7_ps_queue import fee_type_ids, pool

INSURANCE = "Bảo hiểm"
# Đo 30/12/2026 trên 75 giấy: chuyến đi trước ngày tàu chạy 2 tới 13 ngày; cùng container quay lại sổ sớm nhất chừng 8 tới 10 ngày.
BEFORE_DAYS, AFTER_DAYS = 14, 3
UNDATED_DAYS = 120   # giấy không đọc được ngày: xét các chuyến cùng container trong chừng này ngày
# "Thường thu": có ở ít nhất 9/10 số chuyến có giá liền trước (tối đa 10, tối thiểu 5 chuyến). Mức 6/10 báo cả Neo, Điện thu tùy chuyến.
LOOK_BACK, MIN_TRIPS = 10, 5


def _day(value: Any) -> dt.date | None:
    """Ngày trên giấy: máy đọc giấy ghi dd/mm/yyyy."""
    try:
        return iso(value) or dt.datetime.strptime(str(value or ""), "%d/%m/%Y").date()
    except ValueError:
        return None


def _row(customer: Any, container: str, day: dt.date | None, month: str, fee: str) -> dict:
    return {"customer_id": customer, "container": container, "date": day.isoformat() if day else None,
            "month": month or (day.isoformat()[:7] if day else ""), "fee": fee}


def _key(trip: dict) -> tuple:
    return trip["customer_id"], trip["kind"], trip["id"]


def _around(trips: list[dict], sail: dt.date | None) -> list[dict]:
    """Các chuyến cùng container có thể là chuyến của giấy. Chuyến không ngày thì so theo tháng. Giấy không ngày thì không biết là
    chuyến nào: lấy mọi chuyến trong UNDATED_DAYS trước chuyến mới nhất."""
    if sail is None:
        last = max((t["date"] for t in trips if t["date"]), default=None)
        return [t for t in trips if t["date"] and (last - t["date"]).days <= UNDATED_DAYS] if last else []
    months = {(sail - dt.timedelta(days=BEFORE_DAYS)).isoformat()[:7], sail.isoformat()[:7]}
    return [t for t in trips if (-BEFORE_DAYS <= (t["date"] - sail).days <= AFTER_DAYS if t["date"] else t["month"] in months)]


def _nearest(trips: list[dict], sail: dt.date | None) -> list[dict]:
    """Chuyến gần ngày tàu chạy nhất (giấy không ngày: chuyến mới nhất); hai sổ cùng một chuyến thì trả cả hai."""
    def far(trip: dict) -> int:
        if not trip["date"]:
            return BEFORE_DAYS + 1
        return abs((trip["date"] - sail).days) if sail else -trip["date"].toordinal()
    best = min(map(far, trips), default=None)
    return sorted((t for t in trips if far(t) == best), key=_key)


def papers(snapshot: dict, index: ContainerIndex) -> list[dict]:
    """Giấy bảo hiểm chưa thành phí trong sổ. Chưa đọc đủ mọi sổ thì chưa tính được (ValueError)."""
    if not index.complete:
        raise ValueError("Insurance container index incomplete")
    results = evaluate(snapshot["rows"], index.lookup, True)
    # Chuyến đã khớp đủ với giấy của nó thì không phải chuyến của giấy khác.
    settled = {_key(t) for r in results if r["status"] == "DONE" for t in r["targets"]}
    out = []
    for result in results:
        cert = result["cert"]
        if result["status"] in ("DONE", "NOT_CHARGED") or not result["container"]:
            continue

        def paid(trip: dict, cert: int | None = cert) -> bool:
            """Đúng số giấy đã nằm trong chuyến, ở khoản Bảo hiểm hay khoản Khác."""
            return cert is not None and (trip["insured"] == cert or cert in trip["plain"])
        sail = _day(result["row"].get("depart_date")) or _day(result["row"].get("issue_date"))
        around = result["targets"] or _around(index.lookup(result["container"]), sail)
        if not around:
            if sail:   # giấy không ngày thì chờ chuyến vào sổ mới báo: không có ngày nên dòng sẽ không bao giờ tự hết
                out.append(_row(None, result["container"], sail, "", INSURANCE))
            continue
        near = _nearest([t for t in around if _key(t) not in settled], sail)
        # "Đã thu" xét cả chuyến đã khớp giấy riêng: file thứ hai cho chuyến đó thường là giấy gửi lại hoặc đọc lỗi.
        # Chuyến gần nhất có Bảo hiểm khác số giấy thì "Bảo hiểm cần xem" của sổ lo. Giấy không ngày: một chuyến đã có là đủ.
        if any(map(paid, around)) or any(t["insured"] is not None for t in (near if sail else around)):
            continue
        out += [_row(t["customer_id"], t["container"], t["date"], t["month"], INSURANCE)
                for t in [t for t in near if t["customer_id"] not in NO_CHARGE_BOOKS][:1]]
    return out


def usual(ledger: dict, fee_types: list[dict]) -> list[dict]:
    """Chuyến web đã có giá mà thiếu khoản sổ này thường thu. Bảo hiểm không tính ở đây: khoản đó nhắc theo giấy."""
    ids = fee_type_ids(fee_types)
    names = {t["id"]: t["name"] for t in fee_types
             if t.get("active") and not t.get("system_key") and t["id"] not in ids["freight"] and t["id"] != ids["bao_hiem"]}
    # "Health + KĐ" gộp hai khoản: chuyến ghi rời Health cert hay Kiểm định thì không coi là thiếu khoản gộp, và ngược lại.
    combined, parts = ids["combined"], {ids["health"], ids["kd"]} - {None}
    trips = sorted((t for t in pool(ledger) if t["price"] is not None and t["date"] and not t["pending"]),
                   key=lambda t: (t["date"], t["kind"], t["id"]))
    charged = [{line["fee_type_id"] for line in t["lines"] if int(line["amount_vnd"]) > 0} for t in trips]
    out = []
    for i, trip in enumerate(trips):
        before = charged[max(0, i - LOOK_BACK):i]
        if trip["kind"] != "trip" or len(before) < MIN_TRIPS:
            continue
        have = charged[i] | (parts if combined in charged[i] else set()) | ({combined} if charged[i] & parts else set())
        out += [_row(ledger.get("customer_id"), trip["container"], trip["date"], trip["month"], name)
                for fee_id, name in names.items()
                if fee_id not in have and sum(fee_id in fees for fees in before) * 10 >= len(before) * 9]
    return out


def lines(paper_rows: list[dict], usual_rows: list[dict], today: dt.date) -> list[dict]:
    """Dòng cho màn, mới trước. Màn không có nút tắt nên dòng cũ phải tự hết: khoản thường thu và giấy chưa có chuyến chỉ báo trong
    tháng này và tháng trước. Giấy đã thấy chuyến thì báo tới khi sổ có phí."""
    first = (today.replace(day=1) - dt.timedelta(days=1)).isoformat()[:7]
    kept = [r for r in paper_rows if r["customer_id"] is not None or r["month"] >= first]
    kept += [r for r in usual_rows if r["month"] >= first]
    trips: dict[tuple, dict] = {}   # mỗi chuyến một dòng, kể cả khi thiếu hai khoản hay có hai giấy
    for row in sorted(kept, key=lambda r: r["fee"]):
        line = trips.setdefault((row["customer_id"], row["container"], row["date"]),
                                {k: row[k] for k in ("customer_id", "container", "date")} | {"fees": []})
        if row["fee"] not in line["fees"]:
            line["fees"].append(row["fee"])
    return sorted(trips.values(), key=lambda r: (r["date"] or "", r["customer_id"] or 0, r["container"]), reverse=True)


class MissingFees:
    """Chuyến thiếu khoản thường thu nhớ trong RAM theo sổ: hộp việc đọc sổ nào (lượt nền, hay sổ vừa ghi) thì gọi `note` sổ đó.
    Phần theo giấy tính lúc trả, từ bảng container của mọi sổ mà hộp việc cũng vừa đọc lại."""

    def __init__(self, snapshot: Callable[[], dict], index: ContainerIndex, clock: Callable[[], float] = time.time):
        self.snapshot, self.index, self.clock = snapshot, index, clock
        self.lock = threading.Lock()
        self.by_customer: dict[Any, list[dict]] = {}

    def note(self, runner: Any, ledger: dict, actor: str) -> None:
        """Tính hỏng thì giữ kết quả trước và in một dòng journal: phần nhắc không được làm hỏng hộp việc."""
        customer = ledger.get("customer_id")
        try:
            found = usual(ledger, runner.run("get_fee_types", {}, actor).get("fee_types", []))
        except Exception as exc:  # noqa: BLE001
            print(f"Phí thiếu: không tính được sổ {customer} ({type(exc).__name__})", file=sys.stderr, flush=True)
            return
        with self.lock:
            self.by_customer[customer] = found

    def view(self) -> dict[str, Any]:
        """Dòng cho màn; `unavailable` khi chưa đọc được giấy bảo hiểm (dòng của khoản khác vẫn có)."""
        paper, unavailable = [], False
        try:
            paper = papers(self.snapshot(), self.index)
        except Exception as exc:  # noqa: BLE001  thiếu bản chụp, chưa đọc đủ mọi sổ, hay dữ liệu sai hình dạng
            unavailable = True
            if not isinstance(exc, ValueError):
                print(f"Phí thiếu: không so được giấy bảo hiểm ({type(exc).__name__})", file=sys.stderr, flush=True)
        with self.lock:
            found = [row for rows in self.by_customer.values() for row in rows]
        today = dt.datetime.fromtimestamp(self.clock(), dt.timezone(dt.timedelta(hours=7))).date()
        return {"unavailable": unavailable, "items": lines(paper, found, today)}
