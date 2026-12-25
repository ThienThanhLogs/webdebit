"""Công nợ theo mặt hàng như khối "Công nợ theo mặt hàng" của Tổng quan (DASH-07), cho công cụ `tong_quan` của bot (ZALO-BOT-01).

Số này trang tính trong trình duyệt (`preview/dashboard-v7-model.js`: `commodityKey`, `debtors`, `totalsMatch`, `commodities`),
không phải `by_commodity` của máy chủ: chỉ sầu riêng tách cảng/bộ; mặt hàng có tổng còn phải thu
dưới 1% tổng nợ gộp vào "Khác"; thiếu mặt hàng hoặc sầu riêng chưa ghi cảng/bộ là "Chưa phân loại". Theo luật ARCH-03, bản Python
này chép đúng phép tính đó và có test so với chính model JS trên cùng dữ liệu giả (`tests/golden/tong-quan-mat-hang.json`).

Như trang, khối chỉ có khi tổng từng khách khớp năm nhóm hạn trả; bot còn đòi ba mức rủi ro khớp `summary` của máy chủ, vì bot
vẫn trả lời theo mức rủi ro (trang bỏ từ DASH-11). Không khớp (hoặc tiền trong API sai khuôn) thì trả None, bot không có số theo mặt hàng. Tiền là số nguyên VND, trả dạng chuỗi trong trường `*_vnd`.
Thứ tự nhóm như trang: nhiều tiền trước, "Khác" rồi "Chưa phân loại" cuối; hai nhóm bằng tiền xếp theo tên đã bỏ dấu (trang xếp
theo `localeCompare` tiếng Việt, có thể khác ở ca hiếm này, số không đổi).
"""

from __future__ import annotations

import re
import unicodedata

UNSORTED = "Chưa phân loại"
OTHER = "Khác"
TIERS = ("not_due", "due_this_month", "late_1_2", "late_3_6", "late_over_6")
RISKS = ("high", "watch", "ok")
MONEY = re.compile(r"-?[0-9]+")
TRANSPORT = {"CANG": "cảng", "CẢNG": "cảng", "BO": "bộ", "BỘ": "bộ"}


def fold(value: object) -> str:
    """Như `CongNoFormat.fold`: bỏ dấu, đ → d, chữ thường, gộp ký tự ngoài a–z/0–9 thành một khoảng trắng."""
    text = unicodedata.normalize("NFKD", "" if value is None else str(value))
    text = "".join(ch for ch in text if not 0x300 <= ord(ch) <= 0x36F).replace("đ", "d").replace("Đ", "d").lower()
    return re.sub(r"[^a-z0-9]+", " ", text).strip()


def transport_text(mode: object) -> str:
    if mode in TRANSPORT:
        return TRANSPORT[mode]
    return str(mode).lower() if mode else ""


def commodity_key(commodity: object, mode: object) -> str:
    """Chỉ sầu riêng tách cảng/bộ; thiếu mặt hàng, hoặc sầu riêng chưa ghi cảng/bộ, là "Chưa phân loại"."""
    if not commodity:
        return UNSORTED
    if fold(commodity) != "sau rieng":
        return str(commodity)
    return f"{commodity} {transport_text(mode)}" if transport_text(mode) else UNSORTED


def commodity_text(commodity: object, mode: object) -> str:
    if not commodity:
        return UNSORTED
    return f"{commodity} · {transport_text(mode)}" if transport_text(mode) else str(commodity)


def matches(query: str, commodity: object, mode: object) -> bool:
    """Khách có mặt hàng đang hỏi (`danh_sach_khach`): chữ hỏi nằm trong tên mặt hàng, hoặc là tên mặt hàng kèm cảng/bộ như khối của
    Tổng quan ("Sầu riêng cảng", "sầu riêng đường bộ"). So cảng/bộ theo từ, để "bơ" không thành "bộ"."""
    want, goods, by = fold(query), fold(commodity), fold(transport_text(mode))
    return bool(want) and (want in goods or bool(goods and by and want.startswith(goods + " ") and want.split()[-1] == by))


def _big(value: object) -> int:
    if not isinstance(value, str) or not MONEY.fullmatch(value):
        raise ValueError("money")
    return int(value)


def _rows(debt: dict) -> list[dict]:
    rows = [{"total": _big(item["outstanding_vnd"]), "tiers": [_big(value) for value in item["tiers_vnd"]],
             "overdue": _big(item["overdue_vnd"]), "long": _big(item["long_overdue_vnd"]), "risk": item.get("risk"),
             "commodity": item.get("commodity"),
             "mode": item.get("transport_mode"), "com": commodity_key(item.get("commodity"), item.get("transport_mode"))}
            for item in debt["customers"]]
    receivable = _big(debt["receivable_vnd"])
    by_com: dict[str, int] = {}
    for row in rows:
        by_com[row["com"]] = by_com.get(row["com"], 0) + row["total"]
    for row in rows:
        if row["com"] != UNSORTED and by_com[row["com"]] * 100 < receivable:
            row["com"] = OTHER
    return rows


def _ready(rows: list[dict], debt: dict) -> bool:
    """`totalsMatch` và `riskMatches` của trang: lệch thì trang không vẽ khối, bot cũng không trả số."""
    if sum(row["total"] for row in rows) != _big(debt["receivable_vnd"]):
        return False
    if not isinstance(debt.get("due_tiers"), list):
        return False
    tiers = {}
    for item in debt["due_tiers"]:
        if isinstance(item, dict):
            tiers.setdefault(item.get("tier"), item)            # như `find` của trang: dòng đầu của mỗi nhóm
    for index, tier in enumerate(TIERS):
        if sum(row["tiers"][index] for row in rows) != _big((tiers.get(tier) or {}).get("receivable_vnd", "0")):
            return False
    summary = debt.get("summary")
    if not isinstance(summary, dict):
        return False
    groups = {key: [row for row in rows if row["risk"] == key] for key in RISKS}
    high, watch = groups["high"], groups["watch"]
    if not all(isinstance(summary.get(key), int) and not isinstance(summary.get(key), bool) for key in ("high_customers", "overdue_customers")):
        return False
    return (len(high) == summary.get("high_customers") and sum(row["overdue"] for row in high) == _big(summary.get("high_overdue_vnd"))
            and len(high) + len(watch) == summary.get("overdue_customers")
            and sum(row["overdue"] for rows_ in groups.values() for row in rows_) == _big(summary.get("overdue_vnd")))


def by_commodity(debt: object) -> list[dict] | None:
    """Các dòng của khối Công nợ theo mặt hàng, như trang vẽ khi chưa lọc gì: mặt hàng, số khách, còn phải thu, quá hạn (phần
    dương), các mặt hàng đã gộp vào "Khác". None khi trang không vẽ khối (thiếu dữ liệu, tiền sai khuôn, tổng không khớp)."""
    try:
        if not isinstance(debt, dict) or not isinstance(debt.get("customers"), list):
            return None
        rows = _rows(debt)
        if not rows or not _ready(rows, debt):
            return None
    except (KeyError, TypeError, ValueError):
        return None
    groups = []
    for key in dict.fromkeys(row["com"] for row in rows):
        members = [row for row in rows if row["com"] == key]
        overdue = sum(row["overdue"] for row in members)
        groups.append({"mat_hang": key, "so_khach": len(members), "con_phai_thu_vnd": str(sum(row["total"] for row in members)),
                       "qua_han_vnd": str(max(overdue, 0)),
                       "gom": sorted({commodity_text(row["commodity"], row["mode"]) for row in members}, key=lambda name: (fold(name), name))
                       if key == OTHER else []})
    grey = (OTHER, UNSORTED)
    groups.sort(key=lambda item: (item["mat_hang"] in grey, item["mat_hang"] == UNSORTED, -int(item["con_phai_thu_vnd"]),
                                  fold(item["mat_hang"]), item["mat_hang"]))
    return groups
