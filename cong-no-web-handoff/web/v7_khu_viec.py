"""THEO-DOI-02 điểm 8: nhóm việc theo màn trên menu (khu) và loại việc, dùng chung cho Nhật ký, bảng Theo dõi việc và tab Hôm nay.

Khu do máy xếp theo file code PR đã sửa (`area_of`, đọc sẵn khi đo mức phức tạp): mỗi file khớp luật đầu tiên trong `AREA_RULES`
bỏ một phiếu bằng số dòng đổi; khu nhiều dòng nhất thắng. File dùng chung cho mọi màn (menu, màu, định dạng, file gom đường API)
không khớp luật nào nên không bỏ phiếu; không file nào bỏ phiếu (`""`) hay PR chưa đo (chưa đọc file) thì đoán theo tên
(`v7_nhat_ky.lane_of`). Loại việc do Claude chọn cùng lượt viết câu vì sao (`v7_muc_phuc_tap`).

Trước 4/12/2026 mảng là sáu mã trộn hai cách chia (khu nghiệp vụ và loại việc); mã cũ còn trong store đổi sang khu mới qua `LEGACY`.
"""

from __future__ import annotations

import re

LANES = ("so-khach", "bao-cao", "doi-xe", "quan-tri", "he-thong")
NAMES = {"so-khach": "Sổ khách", "bao-cao": "Tổng quan & báo cáo", "doi-xe": "Đội xe", "quan-tri": "Quản trị", "he-thong": "Hệ thống"}
FALLBACK = "he-thong"
# Mã mảng cũ → khu mới (thẻ, PR và câu tóm tắt ngày đã lưu): Báo cáo & theo dõi → Tổng quan & báo cáo; Giá & debit note phần lớn
# là giá chuyến, phụ phí, debit note trong sổ; Tự động hóa và Ổn định & bảo mật là phần không có màn.
LEGACY = {"quan-ly": "bao-cao", "gia": "so-khach", "may": "he-thong", "an-toan": "he-thong"}
# Mô tả khu cho lời nhắc Claude (tóm tắt ngày, tên thẻ máy thêm)
GUIDE = ("so-khach (Sổ khách: sổ, phiếu thu, chuyến, phụ phí, debit note), bao-cao (Tổng quan, Công nợ theo tháng, Bảng thu, "
         "Báo cáo tháng, Lịch sử), doi-xe (Đội xe), quan-tri (Người dùng, Khách, Loại phụ phí, Thông tin cty, Thu chi, Việc cần "
         "làm, Theo dõi việc, Máy chạy), he-thong (phần không có màn: đồng bộ Sheet, sao lưu, triển khai, quyền, bot hỏi đáp)")

# Luật đầu tiên khớp đường file (chữ thường) thì thắng. Thứ tự: Đội xe trước Sổ khách ("doi-xe" ở trang Thu chi xe), Sổ khách trước
# Báo cáo (tab Tình hình nằm trong Sổ khách).
AREA_RULES = (
    ("doi-xe", re.compile(r"doi[-_]?xe|chi[-_]phi[-_]xe")),
    ("so-khach", re.compile(r"so[-_]khach|header_fees|debit|xuat[-_]so|book_export|tim[-_]cont|price_table")),
    ("bao-cao", re.compile(r"dashboard|tong[-_]quan|cong[-_]no[-_]theo[-_]thang|bang[-_]thu|bao[-_]cao|month_(report|missing)"
                           r"|lich[-_]su[-_]ghi[-_]so|doi[-_]no|tinh[-_]hinh")),
    ("quan-tri", re.compile(r"nguoi[-_]dung|(^|/)khach(-ui)?\.(js|html|css)$|api_khach|loai[-_]phu[-_]phi|thong[-_]tin[-_]cty"
                            r"|company_info|thu[-_]chi|cash_chat|viec[-_]can[-_]lam|inbox|todo_badge|_queue\.py$|theo[-_]doi"
                            r"|the_viec|nhat[-_]ky|muc_phuc_tap|khu_viec|may[-_]chay|v7_machine|booking|sheet_fix|sheet_task"
                            r"|last_seen")),
    ("he-thong", re.compile(r"^\.github/|(^|/)(tools|scripts|schema)/|telegram|presence|identity|v7_access|v7_role|psql"
                            r"|read_(cache|warm)|client_log|restart|hoi[-_]dap|v7_hoi|ai_explain|zalo|sheet[-_]?refresh"
                            r"|sheet_region|api_sheet|normalize|eslint|ruff\.toml|package\.json|requirements"
                            r"|\.(sh|service|timer)$")),
)

# Loại việc: Claude chọn khi viết câu vì sao (PR merge trong 14 ngày)
TYPES = ("moi", "sua", "cai-thien", "bao-tri")
TYPE_GUIDE = ("moi (làm được việc mới: màn, nút, số, luồng mới), sua (sửa chỗ sai: số sai, màn vỡ, báo lỗi), cai-thien (cái đã có "
              "làm tốt hơn: gọn, nhanh, dễ đọc, đúng ý hơn), bao-tri (người dùng không thấy khác: sao lưu, triển khai, kiểm tra, dọn "
              "code, nâng thư viện)")


def lane_id(value) -> str:
    """Khu của một mã đã lưu: mã mới giữ nguyên, mã cũ đổi theo LEGACY, mã lạ vào Hệ thống."""
    value = LEGACY.get(value, value)
    return value if value in LANES else FALLBACK


def area_of_file(name: str) -> str | None:
    """Khu của một file; file dùng chung (không khớp luật nào) thì None: không bỏ phiếu."""
    low = name.lower()
    return next((lane for lane, rule in AREA_RULES if rule.search(low)), None)


def area_of(files: list[tuple[str, int]]) -> str:
    """Khu của PR từ các cặp (file code, số dòng đổi): khu nhiều dòng nhất; bằng nhau thì theo thứ tự LANES; không file nào bỏ
    phiếu thì "" (đã đo, để trang đoán theo tên)."""
    votes = dict.fromkeys(LANES, 0)
    voted = False
    for name, lines in files:
        lane = area_of_file(name)
        if lane:
            votes[lane] += max(1, int(lines))     # file đổi 0 dòng (đổi tên) vẫn tính một phiếu nhỏ
            voted = True
    return max(LANES, key=lambda lane: (votes[lane], -LANES.index(lane))) if voted else ""
