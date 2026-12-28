"""Read-only PS evidence. Never put recovered sources in the split or approval queue."""
import re

import v7_ps_queue as ps


def is_external(row):
    return bool(row["parts"]) and all(p["field"] == "outside" for p in row["parts"]) and not any(row["marks"])


def recover(rows, runner, actor, customers, types, book, owner_ids):
    """Cross-check the full container in the ledger. A search hit alone is never a match."""
    names = {c["id"]: c["name"] for c in customers}
    labels = {t["id"]: t["name"] for t in types}
    seen = {}
    for row, _ in rows:
        outside = [p for p in row["parts"] if p["field"] == "outside"]
        if outside:
            row["outside"] = True
            row["issues"].append("Ngoài vùng đồng bộ, chỉ đối chiếu")
            if any(p["unverified"] for p in outside):
                row["issues"].append("Chưa xác nhận tên phí, không cộng vào tổng")
        if row.get("customer"):
            continue
        cont = ps.container_key(row["container"])
        if not re.fullmatch("[A-Z0-9]{4,20}", cont):
            row["issues"].append("Kiểm tra số cont ở Sheet")
            continue
        if cont not in seen:
            if len(seen) >= 40:
                row["issues"].append("Chưa tra được sổ do quá nhiều dòng, tra cont thủ công")
                continue
            seen[cont] = runner.run("find_container", {"q": cont}, actor)
        result = seen[cont]
        ids = {x["customer_id"] for x in result["items"] if ps.container_key(x["container"]) == cont}
        truncated = result.get("more") or not ids.issubset(names) or len(ids) > 8
        allowed = set(owner_ids(row["owner"])) if row["owner"] else set()
        hits = []
        for customer in sorted(ids.intersection(names))[:8]:
            for t in book(customer)[0]:
                if t["container"] != cont:
                    continue
                date = t["date"].isoformat() if t["date"] else ""
                signals = []
                if not date or date != row["date"]:
                    signals.append("Khác hoặc thiếu ngày")
                if customer not in allowed:
                    signals.append("Chưa xác nhận chủ hàng")
                if row["has_booking"] and (not row["booking"] or not t["booking"]):
                    signals.append("Thiếu booking")
                if t["booking"] and row["booking"] and t["booking"] != ps.container_key(row["booking"]):
                    signals.append("Khác booking")
                if t["pending"]:
                    signals.append("Chuyến chờ kiểm")
                fees = [{"name": labels.get(x["fee_type_id"], "Chưa rõ loại"), "amount": str(x["amount_vnd"])}
                        for x in t["lines"]]
                hits.append({"customer": customer, "book": names[customer], "kind": t["kind"], "target": t["id"],
                             "month": t["month"], "date": date, "booking": t["booking"], "reasons": signals, "fees": fees})
        if truncated:
            row["issues"].append("Danh sách chuyến chưa đầy đủ")
        if len(hits) == 1 and not truncated and not hits[0]["reasons"]:
            hit = hits[0]
            row.update({k: hit[k] for k in ("customer", "book", "kind", "target", "month", "fees")})
            row.update(state="recovered", recovered=True)
            row["issues"].append("Đã tìm thấy chuyến trên sổ. Kiểm tra phí đã ghi trước khi xử lý.")
        elif hits:
            row.update(candidates=hits, state="candidate")
            row["issues"].append("Chưa gán sổ. Đối chiếu từng chuyến bên cạnh.")
        else:
            row["issues"].append("Chưa tìm thấy chuyến cùng cont")
