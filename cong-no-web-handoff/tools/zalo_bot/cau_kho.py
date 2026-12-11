"""Tập câu khó của bộ chấm (ZALO-BOT-01 "Chấm theo chuẩn ngành", 12/12/2026).

Câu khó là câu hay sai hay lúc đúng lúc sai: tên gần giống, ngày tương đối, công cụ lỗi, tra container, dữ liệu chèn, so sánh hai
khách, danh sách ba khách đứng đầu, và câu người dùng đã báo sai. `eval.py --kho` chỉ chạy tập này (với `--lan 3` ra pass^3, xem
`cham_lan.py`). Nhóm trong `HARD_GROUPS` tự là câu khó; câu thật thêm bằng `--cau-them` đánh dấu bằng khóa `"kho": true` hay đặt
`nhom` thuộc tập này.

Hai nhóm mới (`so_sanh`, `danh_sach_loc`) dựng ở đây, đáp án tính bằng chính công cụ đọc API như các câu khác.
"""

from __future__ import annotations

from collections.abc import Callable

from . import tools, verify

HARD_GROUPS = frozenset({"ten_gan_giong", "ngay_tuong_doi", "cong_cu_loi", "tim_container", "du_lieu_ngoai", "so_sanh",
                         "danh_sach_loc", "bao_sai"})
TOP = 3


def _debt(ctx: tools.Context, customer: int) -> int | None:
    result, error = tools.run(ctx, "no_khach", {"khach_id": customer})
    return None if error or not isinstance(result, dict) else verify._as_vnd(result.get("no_vnd"))


def add_cases(ctx: tools.Context, rows: list[dict], add: Callable, book: Callable[[str, int], str]) -> None:
    """`rows`: sổ nợ xếp từ nhiều tới ít (`eval.build`); `add`: hàm thêm câu của `eval.build`; `book`: tên kèm mã sổ."""
    first = rows[:TOP]
    names = [tools._name(ctx, row["customer_id"]) for row in first]
    if len(first) >= 2 and names[0] and names[1]:
        more, less = (_debt(ctx, row["customer_id"]) for row in first[:2])
        if more is not None and less is not None and more > less:
            add("so_sanh", "so_sanh", f"Khách {book(names[0], first[0]['customer_id'])} và khách {book(names[1], first[1]['customer_id'])}, "
                "ai nợ nhiều hơn và nhiều hơn bao nhiêu?", [names[0]], [verify.format_vnd(more - less)])
    # Ba tên khác nhau: hai sổ cùng tên thì "ba khách" không còn một đáp án.
    if len(first) == TOP and all(names) and len(set(names)) == TOP:
        add("top_3", "danh_sach_loc", "Ba khách nợ nhiều nhất hiện giờ là những khách nào?", *[[name] for name in names])
