"""Việc cần làm · kiểm từ file PS gốc, không phát lệnh ghi hay dùng số nguồn để tính nợ."""
import datetime as dt
import json
import re
from pathlib import Path

import v7_ps_queue as ps
from v7_api_sheet import PS_SNAPSHOT_PATH, named_rows
from v7_api_validate import bad
from v7_booking_name_match import Matcher
from v7_booking_name_split import Routes
from v7_ps_compare import is_external, recover

STATUS = {"WEB_NO_FEE": "wait", "DONE": "done", "READY": "split"}
NOTES = {"TOTAL_DIFF": "Lệch tổng", "TYPED_CONFLICT": "Khác loại phí", "AMBIGUOUS": "Trùng chuyến hoặc dòng",
         "NEED_HEALTH": "Health chưa có giá", "NEED_KD": "Kiểm định chưa có giá", "PENDING_REVIEW": "Chuyến chờ kiểm"}


def compare(row, master):
    issues = row["issues"]
    for field, label in [("container", "cont"), ("date", "ngày"), ("owner", "chủ hàng")]:
        if not row[field]:
            issues.append("Thiếu " + label)
    if row["has_booking"] and not row["booking"]:
        issues.append("Thiếu booking")
    if not master:
        issues.append("Thiếu ở CONT_MASTER")
        return
    if master.get("source_error") or master.get("problems") or master.get("ps_match_count") != 1:
        issues.append("Nguồn lỗi hoặc trùng")
    if any(ps._name(row[k]) != ps._name(master[k]) for k in ("container", "owner", "date", "booking") if row[k]):
        issues.append("Khác thông tin chuyến")
    fees = ps.row_fees(master)
    if any(str(fees.get(k) or 0) != str(v) for k, v in row["totals"].items()):
        issues.append("Lệch tiền nguồn")
    for mark, key, name in zip(row["marks"], ("health", "kd"), ("Health", "kiểm định"), strict=True):
        if mark != bool(master.get(key)):
            issues.append("Lệch cờ " + name)


def resolve(rows, snapshot, runner, actor):
    customers = named_rows(runner.run("list_customers", {}, actor)["customers"])
    types = runner.run("get_fee_types", {}, actor)["fee_types"]
    aliases = {**{ps._name(k): v for k, v in snapshot["customer_aliases"].items()}, **ps.web_aliases(customers)}
    names = ps.customer_names(customers)
    matcher = Matcher(customers, aliases)
    routes = Routes(customers, snapshot["customer_aliases"], matcher)
    cache = {}

    def book(i):
        if i not in cache:
            ledger = runner.run("get_ledger", {"customer_id": i}, actor)
            report = ps.project_ps(snapshot, ledger, customers, types)
            cache[i] = ps.pool(ledger), report
        return cache[i]

    def owner_ids(owner):
        ids = routes.split_books(owner)
        if ids:
            return ids
        i = ps.customer_of(owner, aliases, names)
        if i is None and owner:
            key = ps._name(owner)
            variant = matcher.variant_book(ps._name(aliases.get(key, owner)))
            i = variant["id"] if variant else None
        return [i] if i is not None else []

    for row, master in rows:
        row["state"] = "missing"
        if is_external(row):
            continue
        compare(row, master)
        if not master or not row["container"] or row["container"] != master["container"] or not master.get("date"):
            continue
        ids = owner_ids(master["owner"])
        hits = [(i, t, basis) for i in ids for found, basis in [ps.match(master, book(i)[0])] for t in found]
        if len(hits) != 1:
            row["issues"].append("Nhiều chuyến" if hits else "Chưa khớp chuyến" if ids else "Chưa khớp khách")
            continue
        i, target, basis = hits[0]
        if basis != "exact_date":
            row["issues"].append("Khớp gần ngày")
        if target["booking"] and row["booking"] and ps.container_key(row["booking"]) != target["booking"]:
            row["issues"].append("Booking khác sổ")
        report = book(i)[1]
        name = next(c["name"] for c in customers if c["id"] == i)
        row.update(book=name, customer=i, kind=target["kind"], target=target["id"], month=target["month"])
        questions = [z for z in report["review"] + report["ready"] if z["source_row"] == master["source_row"]]
        status = next((z["status"] for z in questions if z["status"] not in ("NEED_HEALTH", "NEED_KD")), None)
        row["issues"].extend((z["message"] if z.get("comparison") else NOTES[z["status"]]) for z in questions if z["status"] in NOTES)
        if status is None and any(z["target_kind"] == target["kind"] and z["target_id"] == target["id"] for z in report["waived"]):
            row["state"] = "waived"
        elif status is None and not master.get("problems") and row["parts"]:
            # Chỉ gọi đã khớp khi sổ thực sự chứa các loại tiền tương ứng.
            outcome, _ = ps.plan(master, target, ps.fee_type_ids(types))
            row["state"] = "done" if outcome == "DONE" else "check"
        else:
            row["state"] = STATUS.get(status or "", "check")
        if row["issues"] and any(n not in ("Health chưa có giá", "Kiểm định chưa có giá", "Lệch cờ Health",
                                            "Lệch cờ kiểm định") for n in row["issues"]):
            row["state"] = "check"

    recover(rows, runner, actor, customers, types, book, owner_ids)


def audit(parts, runner, actor):
    if parts.query != "status" and parts.query and not re.fullmatch(r"month=\d{4}-(0[1-9]|1[0-2])", parts.query):
        bad()
    path = Path(PS_SNAPSHOT_PATH)
    result = {}
    try:
        result.update(json.loads(path.with_suffix(".audit-status.json").read_text("utf8")))
        audit_data = json.loads(path.with_suffix(".audit.json").read_text("utf8"))
        snapshot = ps.load_ps_snapshot(path)
    except (OSError, ValueError):
        return 200, dict(result, unavailable=True)
    tabs = audit_data["tabs"]
    now = dt.datetime.now(dt.UTC)
    current = (now + dt.timedelta(hours=7)).strftime("%Y-%m")
    month = (parts.query[6:] if parts.query != "status" else "") or (current if current in tabs else max(tabs))
    result.update(month=month, months=sorted(tabs, reverse=True), created=audit_data["created"],
                  master=snapshot["runner"]["created_at"], missing_month=current not in tabs,
                  stale=(now - dt.datetime.fromisoformat(audit_data["created"])).total_seconds() > 3600)
    if month not in tabs:
        bad()
    item = tabs[month]
    if item.get("error") or audit_data["digest"] != snapshot["sha256"]:
        return 200, dict(result, unavailable=True, reason=item.get("error") or "Hai bản đọc khác phiên, hãy tải lại")
    source = {}
    for master in snapshot["rows"]:
        source.setdefault(master.get("ps_source"), []).append(master)
    pairs = []
    for row in item["rows"]:
        for part in row["parts"]:
            if part["amount"] is not None:
                part["amount"] = str(part["amount"])
        row["has_booking"] = item["layout"] != "T5_T6"
        matches = [] if is_external(row) else source.pop(f"{item['tab']} · dòng {row['num']}", [])
        if len(matches) > 1:
            row["issues"].append("Trùng ở CONT_MASTER")
        pairs.append((row, matches[0] if len(matches) == 1 else None))
    orphan = [key for key in source if key and key.startswith(item["tab"] + " ·")]
    if parts.query == "status":
        return 200, dict(result, absent=sum(not m and not is_external(r) for r, m in pairs), count=len(pairs),
                         outside=sum(any(p["field"] == "outside" for p in r["parts"]) for r, _ in pairs))
    resolve(pairs, snapshot, runner, actor)
    return 200, dict(result, tab=item["tab"], rows=item["rows"], orphan=orphan)

def add_hints(report, runner, ledger, actor, path):
    """Read-only projection. Never replace the approval queue on audit failure."""
    try:
        file = Path(path).with_suffix(".audit.json")
        status = json.loads(Path(path).with_suffix(".audit-status.json").read_text("utf8"))
        if status.get("error"):
            report["hints_unavailable"] = True
            return
        data = json.loads(file.read_text("utf8"))
        age = (dt.datetime.now(dt.UTC) - dt.datetime.fromisoformat(data["created"])).total_seconds()
        snapshot = ps.load_ps_snapshot(path)
        if data["digest"] != report["snapshot_sha256"] or snapshot["sha256"] != data["digest"] or age > 3600:
            report["hints_unavailable"] = True
            return
        report["hints"] = ledger_hints(data, snapshot, runner, ledger, actor, report)
    except Exception:  # noqa: BLE001 separate optional read
        report["hints_unavailable"] = True


def ledger_hints(data, snapshot, runner, ledger, actor, report):
    targets = {(t["kind"], t["id"]): t["container"] for t in ps.pool(ledger)}
    containers = set(targets.values()) - {""}
    linked = {}
    for master in snapshot["rows"]:
        linked.setdefault(master.get("ps_source"), []).append(master)
    pairs = []
    for tab in data["tabs"].values():
        if tab.get("error"):
            report["hints_unavailable"] = True
            continue
        for row in tab["rows"]:
            if ps.container_key(row["container"]) not in containers:
                continue
            matches = linked.get(f"{tab['tab']} · dòng {row['num']}", [])
            if row["parts"]:
                item = {**row, "issues": [], "tab": tab["tab"], "has_booking": tab["layout"] != "T5_T6"}
                pairs.append((item, matches[0] if len(matches) == 1 and not is_external(item) else None))
    if not pairs:
        return []
    resolve(pairs, snapshot, runner, actor)
    ids = ps.fee_type_ids(runner.run("get_fee_types", {}, actor)["fee_types"])
    busy = {(r["target_kind"], r["target_id"]) for key in ("review", "ready", "waived")
            for r in report.get(key, []) if r.get("target_kind")}
    hints = []
    for row, _ in pairs:
        if row["state"] == "missing" or "Danh sách chuyến chưa đầy đủ" in row["issues"]:
            report["hints_unavailable"] = True
        for match in row.get("candidates", [row]):
            target = match.get("kind"), match.get("target")
            if match.get("customer") != ledger["customer_id"] or targets.get(target) != ps.container_key(row["container"]):
                continue
            for part in row["parts"]:
                field = part["field"]
                if field != "outside" and row["state"] not in ("recovered", "candidate"):
                    continue
                name = "Chưa rõ loại" if part.get("unverified") else ps.FEE_NAMES.get(field, part["name"])
                type_id = ids.get(field) if field not in ("khac", "outside") else None
                verify = (not row.get("recovered") or bool(match.get("fees")) or target in busy
                          or field == "outside" or part["amount"] is None)
                hints.append({"target_kind": target[0], "target_id": target[1], "month": match["month"],
                                  "verify": verify, "reasons": match.get("reasons", []) + row["issues"], "container": row["container"],
                                  "source": f"{row['tab']} · {part['col']}{row['num']} · {part['name']}",
                                  "pending_fees": [{"fee_type_id": type_id, "name": name,
                                                     "amount": None if part["amount"] is None else str(part["amount"])}]})
    return hints
