"""Đếm trước cho bot hai danh sách dài: cont theo khách (tháng hay ngày) và việc đã ghi trong một ngày (ZALO-BOT-01, 16/12/2026).

Model chỉ thấy phần đầu của danh sách đã cắt, nên "hôm qua đã điền khách nào" từng kể thiếu. Đếm trên đủ dòng ở đây rồi mới đưa model.
"""

from __future__ import annotations

import re
from collections.abc import Iterable

from . import verify

LISTS = ("khach", "theo_khach")      # danh sách khách trong kết quả công cụ
CONT_NOTE = ("so_cont đếm chuyến có số cont, theo ngày chuyến, đã vào sổ web (gồm so_cont_cho_kiem chưa tính tiền); không gồm dịch vụ lẻ "
             "không có cont. so_cont_booking_chua_vao_so: cont booking cả tháng báo mà sổ web chưa có, mọi khách. "
             "Kể từng khách thì mở đầu bằng tong_so_cont, so_khach; còn khách chưa kể thì cuối câu ghi so_khach_con_lai, so_cont_con_lai")
LISTED_FROM = 3                       # kể từ 3 khách mới là danh sách; ít hơn là nêu ví dụ
DROPPED_MAX = 2                       # rớt một hai khách cuối là kể thiếu; nhiều hơn là người hỏi chỉ xin vài khách đầu
LEFT_FIELD = re.compile(r"\{t\d+\.so_khach_con_lai\}")
LEFT = re.compile(r"(?:(?<=còn )|(?<=Còn ))\d+(?= khách\s*(?:nữa|khác|còn lại|[,.;:(]|$))|(?<!\d)\d+(?= khách còn lại)", re.MULTILINE)


def trips(item: dict, period: str) -> list[dict]:
    """Chuyến có số cont đã vào sổ web của một khách trong Báo cáo tháng; `period` là tháng "2026-12" hay ngày "2026-12-15"."""
    return [{"container": row.get("cont"), **({"cho_kiem": True} if web.get("status") == "pending_review" else {})}
            for row in item.get("rows") or [] if isinstance(web := row.get("web"), dict) and str(web.get("date", "")).startswith(period)]


def day_log(events: Iterable[dict]) -> dict:
    """Mọi thao tác của một ngày: số việc người, máy làm; gộp theo khách và theo người làm, nhiều việc trước."""
    books: dict[object, dict] = {}
    people: dict[str, int] = {}
    kinds: dict[str, int] = {}
    machine = 0
    for row in events:
        person = row.get("actor_name") or "Máy"
        machine += person == "Máy" or person.startswith("Máy (")   # "Máy (theo Sheet)", "Máy (theo bảng giá)": tên máy trên web
        people[person] = people.get(person, 0) + 1
        kinds[str(row.get("kind"))] = kinds.get(str(row.get("kind")), 0) + 1
        if row.get("customer_id") is not None:
            book = books.setdefault(row["customer_id"], {"khach_id": row["customer_id"], "ten": row.get("customer"), "so_viec": 0})
            book["so_viec"] += 1
    return {"theo_loai": kinds, "so_viec_nguoi_lam": sum(people.values()) - machine, "so_viec_may_lam": machine, "so_khach": len(books),
            "theo_khach": sorted(books.values(), key=lambda book: (-book["so_viec"], str(book["ten"]))),
            "theo_nguoi": [{"ten": name, "so_viec": count} for name, count in sorted(people.items(), key=lambda pair: (-pair[1], pair[0]))],
            "ghi_chu_bot": "theo_khach, theo_nguoi đếm đủ cả ngày; thao_tac chỉ là các thao tác đầu, không đếm từ đó. Hỏi hôm đó ghi khách nào: "
                           "kể hết theo_khach (tới 40), mỗi khách một dòng"}


def _add_rows(draft: str, path: str, skipped: list[int]) -> str:
    """Bản nháp thêm các khách bị rớt ở cuối danh sách: mỗi khách một dòng theo khuôn dòng của khách liền trước. Dòng đó có chữ số gõ tay
    hay nhiều khách thì không chép khuôn được, thêm một câu nêu tên."""
    lines, last = draft.split("\n"), f"{path}{skipped[0] - 1}."
    at = next(number for number in reversed(range(len(lines))) if last in lines[number])
    bare = verify.PLACEHOLDER.sub("", lines[at])
    if re.search(r"\d", bare) or lines[at].count(f"{{{path}") != lines[at].count(last):
        return f"{draft}\nCòn {len(skipped)} khách: " + ", ".join(f"{{{path}{number}.ten}}" for number in skipped) + "."
    return "\n".join([*lines[:at + 1], *(lines[at].replace(last, f"{path}{number}.") for number in skipped), *lines[at + 1:]])


def settle(draft: str, results: list[dict]) -> tuple[str, list[dict]]:
    """Cho danh sách khách trong bản nháp khớp phép cộng → (bản nháp, kết quả để điền chỗ trống). `results` không bị sửa.

    Model đếm nhẩm hay lệch một: kể thiếu khách cuối, hay ghi sai số khách chưa kể. Có ghi "còn N khách", "N khách còn lại" thì N và số cont
    còn lại tính lại theo đúng các khách kể trước chỗ đó (số của công cụ là cho đủ danh sách nó đưa); không ghi mà có nói tổng số khách thì
    thêm các khách bị rớt vào cuối danh sách."""
    fixed, out = list(results), draft
    said = LEFT.search(draft)
    place = said or LEFT_FIELD.search(draft)
    cited = [(int(match.group(1)), match.group(2).split(".")[1:])
             for match in verify.PLACEHOLDER.finditer(draft, 0, place.start() if place else len(draft))]
    for index, result in enumerate(results):
        for key in LISTS:
            rows = result.get(key) if isinstance(result, dict) else None
            told = {path[1] for number, path in cited if number == index + 1 and path[0] == key and len(path) > 1}
            if not isinstance(rows, list) or len(told) < LISTED_FROM:
                continue
            skipped = [number for number in range(len(rows)) if str(number) not in told]
            left = (result.get("so_khach_con_lai") or 0) + len(skipped)
            if place is None:
                total = re.search(rf"\{{t{index + 1}\.so_khach(?:_khop)?\}}|(?<!\d){len(rows)} khách", draft)
                if total and left == len(skipped) and 0 < left <= DROPPED_MAX and skipped[0] == len(told):
                    out = _add_rows(draft, f"t{index + 1}.{key}.", skipped)
                continue
            fixed[index] = {**result, "so_khach_con_lai": left}
            if "so_cont_con_lai" in result:
                fixed[index]["so_cont_con_lai"] = result["so_cont_con_lai"] + sum(rows[number]["so_cont"] for number in skipped)
            if said:
                out = f"{draft[:said.start()]}{left}{draft[said.end():]}"
    return out, fixed
