"""Dòng bảng giá theo nơi, kỳ và loại; chênh lệch lấy từ kỳ trước của cùng tuyến và loại giá.

Giữ nguyên tên nơi trong nguồn (không suy tỉnh từ tên kho). NULL là chưa biết, giá 0 vẫn là giá.
Không so hai dòng cùng ngày bắt đầu hoặc hai kỳ chồng nhau vì không có kỳ trước rõ ràng.
"""

from __future__ import annotations

import datetime as dt

from . import verify


def _day(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    try:
        return dt.date.fromisoformat(value).isoformat() if len(value) == 10 else None
    except ValueError:
        return None


def rows(periods: object) -> list[dict]:
    """Flatten trước khi cắt kết quả, để giá kỳ trước không phụ thuộc trang đang xem."""
    if not isinstance(periods, list):
        return []
    grouped: dict[tuple, list[dict]] = {}
    for period in periods:
        if not isinstance(period, dict) or not isinstance(period.get("rates"), list):
            continue
        for rate in period["rates"]:
            if not isinstance(rate, dict):
                continue
            location, destination, tier = (rate.get(key) for key in ("location", "destination", "tier"))
            if not isinstance(location, str) or not isinstance(tier, str):
                continue
            destination = destination if isinstance(destination, str) else ""
            key = (location, destination, rate.get("any_destination") is True, tier)
            row = {"location": location, "destination": destination,
                   "loai": {"khach": "Giá khách", "tt": "Giá TT"}.get(tier, tier),
                   "tu_ngay": _day(period.get("valid_from")), "den_ngay": _day(period.get("valid_to")),
                   "unit_price_vnd": verify._as_vnd(rate.get("unit_price_vnd")),
                   "gia_truoc_vnd": None, "thay_doi_vnd": None}
            grouped.setdefault(key, []).append(row)
    out = []
    for group in grouped.values():
        group.sort(key=lambda row: row["tu_ngay"] or "")
        for index, row in enumerate(group):
            previous = group[index - 1] if index else None
            same_start = any(other is not row and other["tu_ngay"] == row["tu_ngay"] for other in group)
            if (previous and row["tu_ngay"] and previous["tu_ngay"] and not same_start
                    and previous["den_ngay"] and previous["den_ngay"] < row["tu_ngay"]
                    and sum(other["tu_ngay"] == previous["tu_ngay"] for other in group) == 1):
                row["gia_truoc_vnd"] = previous["unit_price_vnd"]
                if row["unit_price_vnd"] is not None and row["gia_truoc_vnd"] is not None:
                    row["thay_doi_vnd"] = row["unit_price_vnd"] - row["gia_truoc_vnd"]
            out.append(row)
    return out
