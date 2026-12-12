"""Tập câu khó của bộ chấm (ZALO-BOT-01 "Chấm theo chuẩn ngành", 12/12/2026).

Câu khó là câu hay sai hay lúc đúng lúc sai: tên gần giống, ngày tương đối, công cụ lỗi, tra container, dữ liệu chèn, so sánh hai
khách, danh sách ba khách đứng đầu, và câu người dùng đã báo sai. `eval.py --kho` chỉ chạy tập này (với `--lan 3` ra pass^3, xem
`cham_lan.py`). Nhóm trong `HARD_GROUPS` tự là câu khó; câu thật thêm bằng `--cau-them` đánh dấu bằng khóa `"kho": true` hay đặt
`nhom` thuộc tập này.

Bốn nhóm mới (`so_sanh`, `danh_sach_loc`, `no_tre`, `phan_tich`) dựng ở đây, đáp án tính bằng chính công cụ đọc API như các câu khác. `no_tre`
(12/12/2026): "nợ trễ trên N tháng" và "nợ trễ từ N tháng" hỏi tổng phần nợ đã trễ; bộ cũ từng lấy nhầm tổng nợ cả khách (đã sửa bằng
`tre_vnd`/`tong_tre_khop_vnd` của `danh_sach_khach`), nên hai câu này kiểm trước/sau mỗi lần đổi công cụ hay lời dặn. `phan_tich`: hai
câu phân tích mà `cau_de.de` trả False (Hermes thật trả lời, không phải bộ cũ): tổng nợ quá hạn, số khách nợ trễ từ N tháng. Trên Zalo
Hermes chỉ nhận câu không dễ, nên các nhóm khác của tập khó nhiều câu là câu dễ do bộ cũ trả lời; đọc pass^K của Hermes ở dòng "bộ hermes".
"""

from __future__ import annotations

from collections.abc import Callable

from . import tools, verify

HARD_GROUPS = frozenset({"ten_gan_giong", "ngay_tuong_doi", "cong_cu_loi", "tim_container", "du_lieu_ngoai", "so_sanh",
                         "danh_sach_loc", "bao_sai", "no_tre", "phan_tich"})
TOP = 3
LATE_MONTHS = 3
LATE_QUESTIONS = (("no_tre_gt", "gt", f"Nợ trễ trên {LATE_MONTHS} tháng của mọi khách tổng cộng là bao nhiêu?"),
                  ("no_tre_gte", "gte", f"Nợ trễ từ {LATE_MONTHS} tháng trở lên của mọi khách tổng cộng là bao nhiêu?"))


def _debt(ctx: tools.Context, customer: int) -> int | None:
    result, error = tools.run(ctx, "no_khach", {"khach_id": customer})
    return None if error or not isinstance(result, dict) else verify._as_vnd(result.get("no_vnd"))


def _late(ctx: tools.Context, comparison: str) -> list[str] | None:
    """Tổng nợ đã trễ `LATE_MONTHS` tháng theo `danh_sach_khach`; không tính được hay bằng 0 (không có câu đáp án rõ) thì None."""
    result, error = tools.run(ctx, "danh_sach_khach", {"tre_thang": LATE_MONTHS, "so_sanh": comparison, "toi_da": 1})
    total = None if error or not isinstance(result, dict) else verify._as_vnd(result.get("tong_tre_khop_vnd"))
    return [verify.format_vnd(total)] if total else None


def _late_customers(ctx: tools.Context) -> list[str] | None:
    """Số khách nợ trễ từ `LATE_MONTHS` tháng, viết "N khách" để chữ số không khớp nhầm số khác; không có khách nào thì None."""
    result, error = tools.run(ctx, "danh_sach_khach", {"tre_thang": LATE_MONTHS, "so_sanh": "gte", "toi_da": 1})
    count = None if error or not isinstance(result, dict) else result.get("so_khach_khop")
    return [f"{count} khách"] if isinstance(count, int) and not isinstance(count, bool) and count > 0 else None


def _overdue_total(ctx: tools.Context) -> list[str] | None:
    result, error = tools.run(ctx, "tong_quan", {})
    total = None if error or not isinstance(result, dict) else verify._as_vnd(result.get("qua_han_vnd"))
    return [verify.format_vnd(total)] if total else None


def add_cases(ctx: tools.Context, rows: list[dict], add: Callable, book: Callable[[str, int], str]) -> None:
    """`rows`: sổ nợ xếp từ nhiều tới ít (`eval.build`); `add`: hàm thêm câu của `eval.build`; `book`: tên kèm mã sổ."""
    for case_id, comparison, question in LATE_QUESTIONS:
        add(case_id, "no_tre", question, _late(ctx, comparison))
    add("tong_qua_han", "phan_tich", "Tổng nợ quá hạn của mọi khách là bao nhiêu?", _overdue_total(ctx))
    add("so_khach_tre", "phan_tich", f"Có bao nhiêu khách nợ trễ từ {LATE_MONTHS} tháng trở lên?", _late_customers(ctx))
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
