"""Đối chiếu các cột có số trên PS. Không tạo lệnh ghi từ chênh lệch."""
import re
from collections import Counter

from v7_api_validate import ApiError
from v7_book_match import container_key


def compare_types(fees, lines, ids, labels):
    totals = Counter()
    for line in lines:
        totals[line["fee_type_id"]] += int(line["amount_vnd"])
    return [{"name": labels[field], "fee_type_id": ids[field], "sheet": str(amount),
             "web": str(totals[ids[field]]), "delta": str(amount - totals[ids[field]])}
            for field, amount in fees.items() if amount is not None and ids.get(field) is not None]


def describe(parts, discount, money):
    notes = []
    for part in parts:
        delta = int(part["delta"])
        if delta:
            direction = "thiếu" if delta > 0 else "thừa"
            notes.append(f"{part['name']} · Sheet {money(int(part['sheet']))}, sổ {money(int(part['web']))}, "
                         f"sổ {direction} {money(abs(delta))}")
    if discount is not None:
        notes.append(f"Giảm trừ riêng {money(int(discount))}")
    return " · ".join(notes)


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
            if row.get("customer"):
                row.update(primary_state=row["state"], state="check")
            row["issues"].append("Ngoài vùng đồng bộ, chỉ đối chiếu")
            if any(p["unverified"] for p in outside):
                row["issues"].append("Chưa xác nhận tên phí, không cộng vào tổng")
        if row.get("customer"):
            continue
        cont = container_key(row["container"])
        if not re.fullmatch("[A-Z0-9]{4,20}", cont):
            row["issues"].append("Kiểm tra số cont ở Sheet")
            continue
        if cont not in seen:
            if len(seen) >= 40:
                row["issues"].append("Chưa tra được sổ do quá nhiều dòng, tra cont thủ công")
                continue
            try:
                seen[cont] = runner.run("find_container", {"q": cont}, actor)
            except ApiError as exc:
                if exc.status != 503:
                    raise
                row["issues"].append("Chưa tra được sổ, vui lòng tải lại")
                continue
        result = seen[cont]
        ids = {x["customer_id"] for x in result["items"] if container_key(x["container"]) == cont}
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
                if t["booking"] and row["booking"] and t["booking"] != container_key(row["booking"]):
                    signals.append("Khác booking")
                if t["pending"]:
                    signals.append("Chuyến chờ kiểm")
                fees = [{"name": labels.get(x["fee_type_id"], "Chưa rõ loại"), "amount": str(x["amount_vnd"])}
                        for x in t["lines"]]
                hits.append({"customer": customer, "book": names[customer], "kind": t["kind"], "target": t["id"],
                             "month": t["month"], "date": date, "booking": t["booking"], "reasons": signals, "fees": fees})
        if len(hits) > 1:
            row["issues"].append("Nhiều chuyến cùng cont")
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
