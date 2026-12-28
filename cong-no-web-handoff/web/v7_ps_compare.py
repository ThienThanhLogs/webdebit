"""Đối chiếu các cột có số trên PS. Không tạo lệnh ghi từ chênh lệch."""
from collections import Counter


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
