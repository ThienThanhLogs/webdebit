"""pass@1 và pass^k của bộ chấm (ZALO-BOT-01 "Chấm theo chuẩn ngành", 12/12/2026).

Model không trả lời giống nhau mỗi lần, nên một lượt chạy mỗi câu (như trước) che mất câu lúc đúng lúc sai. `eval.py --lan K` hỏi
mỗi câu K lần, rồi tính theo từng nhóm (chuẩn tau-bench):

- pass@1: tỷ lệ lượt `dung` trên mọi lượt (một người hỏi một lần thì gặp đúng bấy nhiêu phần);
- pass^K: tỷ lệ câu mà cả K lượt đều `dung` (người hỏi cùng câu nhiều lần, hay nhiều người hỏi cùng câu, đều gặp đúng).

Chỉ tính câu máy chấm được: `xem_tay` (câu thật chưa có đáp án) và `bo_qua` không vào mẫu số. Con số là số đếm nguyên, không
tên khách; tên câu (mã) chỉ nằm ở file kết quả trên hao.

Kèm tốc độ và tiền (đo model rẻ hơn trên câu dễ, 12/12/2026): trung vị thời gian trả lời của các lượt `answered` và tiền trung bình
một lượt (cả câu trả lời, nhưng không gồm tiền chấm văn phong).

Theo bộ trả lời thật (12/12/2026): khi chấm `--bo hermes`, câu dễ (`cau_de.de`) do bộ cũ trả lời, nên dòng "chung" và "tập khó" lẫn hai
bộ (đo 12/12: 19-20 trên 26 lượt của tập khó do bộ cũ trả lời). `theo_bo` tách pass@1 và pass^K theo `engine` của từng lượt: pass^K của
một bộ chỉ tính câu mà cả K lượt đều do bộ đó trả lời; số của Hermes thật là dòng "bộ hermes".
"""

from __future__ import annotations

NOT_GRADED = ("xem_tay", "bo_qua")
BO_NAME = {"bot": "cũ", "hermes": "hermes"}   # `Answer.engine` → tên đọc trên màn hình


def usd(nano: int) -> str:
    """nano-USD → "1,23" (USD, hai chữ số thập phân), số nguyên để không có số thực ở đường tính tiền."""
    cents = (nano + 5_000_000) // 10_000_000
    return f"{cents // 100},{cents % 100:02d}"


def usd4(nano: int) -> str:
    """nano-USD → "0,0123" (USD, bốn chữ số thập phân): tiền một câu của model rẻ chỉ vài phần nghìn USD, hai chữ số hiện toàn 0,00."""
    units = (nano + 50_000) // 100_000
    return f"{units // 10_000},{units % 10_000:04d}"


def tenth(value: int, divisor: int) -> str:
    """Số nguyên chia `divisor`, một chữ số thập phân, không dùng số thực: 3250, 1000 → "3,3"."""
    units = (value * 10 + divisor // 2) // divisor
    return f"{units // 10},{units % 10}"


def median(values: list[int]) -> int:
    """Trung vị số nguyên (hai số giữa thì lấy trung bình làm tròn xuống); danh sách trống là 0."""
    ordered = sorted(values)
    middle = len(ordered) // 2
    return 0 if not ordered else ordered[middle] if len(ordered) % 2 else (ordered[middle - 1] + ordered[middle]) // 2


def percent(part: int, whole: int) -> int:
    """Phần trăm làm tròn nửa lên, số nguyên (không dùng số thực)."""
    return (part * 200 + whole) // (2 * whole) if whole else 0


def _bucket(by_case: dict[str, list[str]]) -> dict:
    return {"cau": len(by_case), "luot": sum(len(scores) for scores in by_case.values()),
            "dung_luot": sum(scores.count("dung") for scores in by_case.values()),
            "dung_ca_k": sum(1 for scores in by_case.values() if all(score == "dung" for score in scores))}


def _engine_bucket(rows: list[dict], lan: int) -> dict:
    """Các lượt một bộ đã trả lời (`row["engine"]`): pass@1 trên các lượt đó, pass^K trên câu mà cả `lan` lượt đều của bộ này."""
    by_case: dict[str, list[dict]] = {}
    for row in rows:
        by_case.setdefault(row["id"], []).append(row)
    whole = [items for items in by_case.values() if len(items) >= lan]
    return {"luot": len(rows), "dung_luot": sum(row["score"] == "dung" for row in rows), "cau_du_k": len(whole),
            "dung_ca_k": sum(all(row["score"] == "dung" for row in items) for items in whole),
            "trung_vi_ms": median([row.get("latency_ms", 0) for row in rows if row["outcome"] == "answered"]),
            "nano_moi_luot": sum(row.get("cost_nano_usd", 0) for row in rows) // len(rows)}


def summarize(rows: list[dict], lan: int, engine: str = "bot") -> dict:
    """Các dòng kết quả của `eval.run` (mỗi lượt một dòng, có `id`, `group`, `hard`, `score`, `outcome`, `engine`) → tổng hợp.
    `engine`: bộ được hỏi ("bot" hay "hermes"); lượt do bộ khác trả lời (Hermes bận hay đang nghỉ thì bộ cũ trả lời thay) đếm ở `khac_bo`."""
    graded = [row for row in rows if row["score"] not in NOT_GRADED]
    scores: dict[str, list[str]] = {}
    for row in graded:
        scores.setdefault(row["id"], []).append(row["score"])
    meta = {row["id"]: row for row in graded}

    def pick(keep) -> dict[str, list[str]]:
        return {case: results for case, results in scores.items() if keep(meta[case])}

    groups = sorted({row["group"] for row in graded})
    spoken = [row.get("latency_ms", 0) for row in rows if row["outcome"] == "answered"]
    return {"lan": lan, "chung": _bucket(scores), "kho": _bucket(pick(lambda row: row["hard"])),
            "trung_vi_ms": median(spoken), "nano_moi_luot": sum(row.get("cost_nano_usd", 0) for row in rows) // len(rows) if rows else 0,
            "theo_nhom": {group: _bucket(pick(lambda row, group=group: row["group"] == group)) for group in groups},
            "theo_bo": {name: _engine_bucket([row for row in graded if row["engine"] == name], lan)
                        for name in sorted({row["engine"] for row in graded})},
            "xem_tay": sum(1 for row in rows if row["score"] == "xem_tay"),
            "het_han_muc": sum(1 for row in rows if row["outcome"] == "over_budget"),
            "khac_bo": sum(1 for row in rows if row["outcome"] == "answered" and row["engine"] != engine),
            "sai_han": sorted(case for case, results in scores.items() if "dung" not in results),
            "lung_lay": sorted(case for case, results in scores.items() if "dung" in results and not all(s == "dung" for s in results))}


def _line(label: str, bucket: dict, lan: int) -> str:
    return (f"  {label}: pass@1 {bucket['dung_luot']}/{bucket['luot']} lượt ({percent(bucket['dung_luot'], bucket['luot'])}%), "
            f"pass^{lan} {bucket['dung_ca_k']}/{bucket['cau']} câu ({percent(bucket['dung_ca_k'], bucket['cau'])}%)")


def render(summary: dict) -> list[str]:
    """Các dòng in ra màn hình: chỉ số đếm và tên nhóm, không tên khách, không mã câu."""
    lan = summary["lan"]
    out = [_line("chung", summary["chung"], lan)]
    if summary["kho"]["cau"]:
        out.append(_line("tập khó", summary["kho"], lan))
    out += [_line(group, bucket, lan) for group, bucket in summary["theo_nhom"].items()]
    if len(summary.get("theo_bo", {})) > 1:   # một bộ trả lời hết thì dòng "chung" đã là số của bộ đó
        for name, bucket in summary["theo_bo"].items():
            out.append(f"  bộ {BO_NAME.get(name, name)} trả lời: pass@1 {bucket['dung_luot']}/{bucket['luot']} lượt ({percent(bucket['dung_luot'], bucket['luot'])}%), "
                       f"pass^{lan} {bucket['dung_ca_k']}/{bucket['cau_du_k']} câu đủ {lan} lượt ({percent(bucket['dung_ca_k'], bucket['cau_du_k'])}%), "
                       f"trung vị {tenth(bucket['trung_vi_ms'], 1000)} giây, {usd4(bucket['nano_moi_luot'])} USD một lượt")
    if summary.get("trung_vi_ms") or summary.get("nano_moi_luot"):
        out.append(f"  trung vị {tenth(summary['trung_vi_ms'], 1000)} giây một câu trả lời được; tiền trung bình {usd4(summary['nano_moi_luot'])} USD một lượt")
    out.append(f"  sai cả {lan} lần: {len(summary['sai_han'])} câu; lúc đúng lúc sai: {len(summary['lung_lay'])} câu; "
               f"chưa chấm máy được (xem tay): {summary['xem_tay']} lượt")
    if summary["het_han_muc"] or summary["khac_bo"]:
        out.append(f"  CHÚ Ý: {summary['het_han_muc']} lượt hết hạn mức ngày, {summary['khac_bo']} lượt do bộ khác trả lời thay: dòng chung lẫn hai bộ, đọc các dòng \"bộ … trả lời\"")
    return out
