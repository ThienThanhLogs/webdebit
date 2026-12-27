"""Loại của từng trường trong kết quả công cụ: tiền, tên, ngày, số đếm, tỉ lệ (tách khỏi `verify.py` 27/12/2026)."""

from __future__ import annotations

# Trường trích được qua chỗ trống (theo tên khóa cuối của đường dẫn).
NAME_FIELDS = frozenset({"ten", "name", "display_name", "customer_name", "mat_hang", "van_chuyen",
                         # Q5 nới 5/12/2026: chữ nghiệp vụ do web, booking hay người nhập đặt (người làm, tài xế, xe, chuyến). Trích
                         # được qua chỗ trống; chép đúng như kết quả thì chữ số trong đó (biển số, số booking) không là số liệu.
                         "actor_name", "ten_day_du", "tai_xe", "bien_so", "so_xe", "container", "cont", "booking", "origin",
                         "destination", "shipper", "carrier", "noi_lay", "noi_ha", "kho", "khach",
                         # nơi của một dòng giá trong bảng giá (`bang_gia`); 7/12/2026 màn bảng giá báo «location» không lên màn được
                         "location",
                         # tên sổ ở từng thao tác của Lịch sử ghi sổ (`viec_da_lam`); 7/12/2026: 3 lần bản nháp bị trả lại vì thiếu
                         "customer",
                         # hình thức phiếu thu (THU TIỀN, CẤN TRỪ, ỨNG TRƯỚC, KHÁC): chữ cố định của web, lên được màn bot dựng
                         "method",
                         # chữ cố định do bot đặt (6/12/2026): cột và khu của thẻ việc (viec_web), vai trò người dùng (nguoi_dung_web),
                         # dịch vụ hay chi hộ của loại phụ phí (loai_phu_phi, 7/12/2026)
                         "cot", "khu", "vai_tro", "loai", "ly_do_xu_ly", "cach_hieu"})
# `last`, `next`: lượt chạy trước, sau của việc định kỳ (`may_chay`); 11/12/2026 bộ chấm thấy bot không nói được giờ lượt kiểm booking.
MONTH_FIELDS = frozenset({"thang", "month", "den_thang_no", "thang_no_cu_nhat"})   # cùng các trường `*_month`; giá trị có thể là ngày mùng 1
# `started`, `ended`: lần chạy của việc định kỳ (`may_chay`); `valid_from`, `valid_to`: hiệu lực dòng bảng giá (`bang_gia`). 12/12/2026: bản
# nháp trỏ các trường này bị trả lại "không trích được", Hermes phải viết lại lần hai.
DATE_FIELDS = frozenset({"thang", "ngay", "tu_ngay", "den_ngay", "den_thang_no", "tra_lan_cuoi", "chuyen_gan_nhat", "thang_no_cu_nhat", "luc",
                         "as_of", "month", "date", "day", "at", "checked_at", "finished_at", "started_at", "last", "next",
                         "started", "ended", "valid_from", "valid_to",
                         # ngày hủy phiếu thu (`bang_thu` `phieu_huy`, `so_khach_thang`): audit bot 18/12/2026
                         "voided_on"})
# Số đếm API đặt tên tiếng Anh (`tong_quan` hôm nay: chuyến, phiếu, phiếu hủy; `bang_thu` tháng: số khách trả). 7/12/2026: bản nháp
# trỏ `tong_thang.customers`, `hom_nay.trips` bị trả lại "không trích được", Hermes phải viết lại lần hai. Số chuyến theo booking, Sheet,
# web, số thiếu, số việc của Báo cáo tháng (`bao_cao_thang` `tong.ALL.web`): 11/12/2026 bộ chấm thấy bot không nói được số chuyến tháng.
COUNT_FIELDS = frozenset({"nam", "tong", "khach_id", "customer_id", "ma_chuyen", "ma_dong_goc", "count", "total", "ready_count", "reapply_count",
                          "customers", "trips", "receipts", "voids", "booking", "sheet", "web", "thieu", "issues",
                          # các cột còn lại của tổng Báo cáo tháng (`v7_month_report.summary`), đều là số chuyến (12/12/2026)
                          "khong_booking", "lech_ngay", "khong_ngay", "chep", "ngoai", "chi_web", "web_thieu", "web_chua", "thieu_web",
                          # số dòng chưa đưa ra ở cuối danh sách đã cắt (`tools.compact`)
                          "con_lai"})
# Số của máy, không phải số liệu của web: điểm khớp tên của `tim_khach`. Để lẫn vào thì "còn nợ 50" qua được vì có điểm khớp 50.
NOT_FIGURES = frozenset({"score"})


def field_kind(key: str) -> str | None:
    """Loại trường được trích qua chỗ trống: money | name | date | count | percent; None là không được trích."""
    if key.endswith("_vnd"):
        return "money"
    if key.startswith("tong_so_"):   # tổng của một số đếm (`so_cont_khach.tong_so_cont`)
        return "count"
    if key in NAME_FIELDS:
        return "name"
    if key in DATE_FIELDS or key.endswith(("_luc", "_at", "_date", "_month")) or key.startswith("ngay_"):
        return "date"
    if key.startswith("ti_le") or key.endswith("_pct"):
        return "percent"
    if key in COUNT_FIELDS or key.startswith(("so_", "dem_")) or key.endswith(("_count", "_days", "_so")):
        return "count"
    return None


def placeholder_kind(path: list[str]) -> str | None:
    """Loại trường của một chỗ trống theo đường dẫn. Phần tử của danh sách hay bảng tiền (`theo_han_vnd.3`, `theo_thang_vnd.11`)
    là tiền, như ô màn bot dựng (`man_khoi`); phần tử dưới khóa loại khác thì không trích được, để chữ trong một danh sách tên
    không đi qua chỗ trống mà né bộ kiểm số."""
    if path[-1].isdigit():
        key = next((part for part in reversed(path) if not part.isdigit()), "")
        return "money" if field_kind(key) == "money" else None
    return field_kind(path[-1])
