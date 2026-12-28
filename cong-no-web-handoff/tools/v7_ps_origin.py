"""Đối chiếu nguồn PS độc lập. Không dùng số đọc ở đây để lập bill hay ghi sổ."""
import datetime as dt
import json
import re
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path

import v7_ps_snapshot as ps
import v7_sheet_http

# Sơ đồ CAU_HINH. Tháng 7 có hai cột Điện, PS_DATA ưu tiên Q rồi W.
LAYOUT = {
    "T5_T6": (4, "D", "LMNOP", "combined neo ghep dien khac", ""),
    "T7": (3, "E", "NOPQRUVW", "khac khac khac dien khac neo ghep dien", "ST"),
    "T8_PLUS": (3, "E", "QRSTUVW", "neo ghep dien khac khac khac khac", "OP"),
}
HEAD = {"neo": "NEO", "ghep": "GHÉP", "dien": "ĐIỆN", "combined": "HEALH"}
FIELDS = ("neo", "dien", "ghep", "combined", "khac")


class TabError(ValueError):
    """Tên tab công khai, không đưa mã file hay lỗi HTTP vào phản hồi."""


def cell(row, col):
    i = 26 if col == "AA" else ord(col) - 65
    return row[i] if i < len(row) else ""


def ranges(book, areas, token):
    if not re.fullmatch(r"[A-Za-z0-9_-]{20,100}", book):
        raise ValueError("book")
    query = urllib.parse.urlencode({"ranges": areas, "valueRenderOption": "UNFORMATTED_VALUE"}, doseq=True)
    req = urllib.request.Request(ps.API + book + "/values:batchGet?" + query, headers={"Authorization": "Bearer " + token})
    stage = "config_data" if areas[0].startswith("CAU_HINH!") else "monthly_tabs"
    result = v7_sheet_http.read_json(req, urllib.request.urlopen, stage)["valueRanges"]
    if len(result) != len(areas):
        raise ValueError("missing range")
    return [r.get("values", []) for r in result]


def money(raw):
    return ps.amount(raw)[0] or 0


def extra_cells(layout, header, row):
    """Các cột ngoài PS_DATA chỉ dùng để kiểm tra, không tham gia phép so tiền."""
    expected = {"X": "CLOSINGTIME", "Y": "DÁN LẠI TEM", "Z": "RỆP", "AA": "KÉO HÀNG RA KHỎI CẢNG"}
    cols = expected.keys() if layout == "T7" else ("X",) if layout == "T8_PLUS" else ()
    result = []
    for col in cols:
        raw = cell(row, col)
        amount, error = ps.amount(raw)
        title = ps.text(cell(header, col))
        known = title.upper() == expected[col]
        if amount is None and (not error or not ps.text(raw) or not known):
            continue
        result.append({"col": col, "name": title or "Chưa có tiêu đề", "amount": amount,
                       "field": "outside", "unverified": not known})
    return result


def parse(tab, layout, values, imported):
    first, cont, cols, fields, flags = LAYOUT[layout]
    header = values[first-2]
    if "CONT" not in ps.text(cell(header, cont)).upper() or "CHỦ HÀNG" not in ps.text(cell(header, "G")).upper():
        raise ValueError("header")
    labels = {k: ps.text(cell(header, k)) for k in cols}
    for k, field in zip(cols, fields.split(), strict=True):
        if not labels[k] or not labels[k].upper().startswith(HEAD.get(field, "")):
            raise ValueError("fee header")
    if flags and ("HEALTH" not in ps.text(cell(header, flags[0])).upper() or "KIỂM" not in ps.text(cell(header, flags[1])).upper()):
        raise ValueError("flag header")
    rows = []
    for num, row in enumerate(values[first-1:], first):
        parts, issues = [], []
        for k, field in zip(cols, fields.split(), strict=True):
            value, error = ps.amount(cell(row, k))
            if value is not None or error:
                parts.append({"col": k, "name": labels[k], "field": field, "amount": value})
                if error:
                    issues.append(f"{k}{num} sai số tiền")
        marks = [ps.flag(cell(row, k)) for k in flags] if flags else [False, False]
        extra = extra_cells(layout, header, row)
        if not parts and not any(marks) and not extra:
            continue
        container = "".join(ps.text(cell(row, cont)).upper().split())
        compared = parts
        if layout == "T7" and cell(row, "Q") != "" and any(p["col"] == "W" for p in parts):
            issues.append("Hai cột Điện, PS_DATA ưu tiên Q")
            compared = [p for p in parts if p["col"] != "W"]
        totals = {key: sum(p["amount"] or 0 for p in compared if p["field"] == key) for key in FIELDS}
        matches = imported.get((tab, str(num)), [])
        if not parts and not any(marks):
            pass  # Không có cột thuộc PS_DATA để so.
        elif len(matches) != 1:
            issues.append("Thiếu hoặc trùng ở PS_DATA")
        else:
            line = matches[0]
            if ("".join(ps.text(cell(line, "B")).upper().split()) != container
                    or [money(cell(line, k)) for k in "CDEFI"] != list(totals.values())
                    or [ps.flag(cell(line, k)) for k in "GH"] != marks):
                issues.append("Lệch PS_DATA")
        rows.append({"num": num, "container": container, "booking": ps.text(cell(row, "C")) if first == 3 else "",
                         "owner": ps.text(cell(row, "G")), "date": ps.day(cell(row, "I")), "parts": parts + extra,
                         "marks": marks, "totals": totals, "issues": issues})
    return rows


def collect(book, token):
    config, data = ranges(book, ["CAU_HINH!A1:J100", "PS_DATA!A1:L"], token)
    imported = defaultdict(list)
    for line in data[1:]:
        imported[ps.text(cell(line, "A")), ps.text(cell(line, "J"))].append(line)
    tabs = {}
    for row in config[11:41]:
        date = ps.day(cell(row, "F"))
        if not date:
            continue
        tab, layout = ps.text(cell(row, "G")), ps.text(cell(row, "I"))
        if not tab or layout not in LAYOUT or date[:7] in tabs or any(x["tab"] == tab for x in tabs.values()):
            raise ValueError("config")
        tabs[date[:7]] = {"tab": tab, "layout": layout}
    if not tabs:
        raise ValueError("empty config")
    end = {"T7": "AA", "T8_PLUS": "X", "T5_T6": "W"}
    areas = ["'" + x["tab"].replace("'", "''") + "'!A1:" + end[x["layout"]] for x in tabs.values()]
    values = ranges(config[4][1], areas, token)
    for item, lines in zip(tabs.values(), values, strict=True):
        try:
            item["rows"] = parse(item["tab"], item["layout"], lines, imported)
        except (ValueError, IndexError) as exc:
            raise TabError("Kiểm tra tiêu đề và sơ đồ cột " + item["tab"]) from exc
    return tabs


def record(output: Path, snapshot, book, credentials, *, token=None):
    status = output.with_suffix(".audit-status.json")
    now = dt.datetime.now(dt.UTC).isoformat()
    try:
        if snapshot is None:
            raise ValueError("master")
        token = token or ps.runner.exchange_token(ps.runner.load_credentials(credentials))
        tabs = collect(book, token)
        ps.write({"tabs": tabs, "created": now, "digest": snapshot["sha256"]}, output.with_suffix(".audit.json"))
        ps.write({"attempt": now, "error": ""}, status)
    except (OSError, ValueError, KeyError, IndexError, TypeError, RuntimeError) as exc:
        # Bản nguồn cũ vẫn đọc được. Lỗi chẩn đoán không được làm hỏng bộ lập bill.
        reason = "CONT_MASTER" if snapshot is None else type(exc).__name__
        if isinstance(exc, TabError):
            reason = str(exc)
        ps.write({"attempt": now, "error": reason}, status)
        print(json.dumps({"ps_audit_error": reason}))
