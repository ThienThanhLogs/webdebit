#!/usr/bin/env python3
"""Tầng gửi của lõi nhập liệu với API thật và PostgreSQL thật, không trang, không DOM (NHAP-LIEU-01 chặng 3).

`scripts/loi-gui-that.js` chạy đúng file sản phẩm trong Node và giữ mọi lệnh ghi lại cho tới khi kịch bản cho đi. Sổ riêng
(test_pg_v7_loi_gui_so.py) tính trước máy chủ phải trả gì, rồi so bảng, Thành tiền, nợ tháng, Lịch sử, bản sổ máy đang giữ và từng số đã gõ.
Dữ liệu bịa. Cần Docker và Node:

    uv run --python 3.14 python cong-no-web-handoff/tools/test_pg_v7_loi_gui.py
    … --ca cung-o,mat-tra-loi   chỉ các ca này        … --chuoi 0   bỏ chuỗi ngẫu nhiên        … --khong-go   bỏ lượt gỡ bảo vệ
"""

from __future__ import annotations

import argparse
import contextlib
import io
import json
import random
import sys
import threading
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "cong-no-web-handoff" / "web"))  # tools dùng được tầng web, không có chiều ngược lại
sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_pg_v7_nhap_lieu as nhap_lieu  # noqa: E402
from pg_v7_harness import IMAGE, HarnessError, Pg, disposable_database  # noqa: E402
from pg_v7_loi_gui_so import NGUOI, THANG, Cau  # noqa: E402
from test_pg_v7_loi_gui_so import Ca, So  # noqa: E402


# ---- Các ca. Mỗi ca ghi "Đỏ khi": lỗi mà ca đó bắt. ----
def lenh_chuyen(ca: Ca) -> list[str]:
    """Đỏ khi: một loại lệnh trên chuyến đi sai đường hay sai thân, API thật từ chối hay ghi vào ô khác."""
    so = ca.so
    so.them_san(ca.t(6), so.neo, 210_001, "ghi chú A")
    so.them_san(ca.t(6), so.bh, 150_001, "ghi chú B")
    ca.mo("A")
    for hang, col, value in ((ca.t(4), "price", 4_100_007), (ca.t(4), "price", None), (ca.t(5), f"fee:{so.neo}", 120_011),
                             (ca.t(5), f"fee:{so.neo}", 130_013), (ca.t(5), f"fee:{so.neo}", None), (ca.t(5), "fee:domestic", 90_007),
                             (ca.t(5), "fee:domestic", None)):
        ca.lam("A", hang, col, value)
    ca.them("A", ca.t(5), so.bh, 50_021)
    ca.ky("A")
    ca.them("A", ca.t(5), so.neo, 60_013)   # hai khoản cùng loại gõ liền, chưa đợi
    ca.them("A", ca.t(5), so.neo, 70_019)
    ca.ky("A")
    ca.ky("A")
    ca.lam("A", ca.t(6), "line", 220_001, (so.neo, 210_001))   # sửa khoản: ghi chú phải còn
    ca.go("A", ca.t(6), "line", 230_003, (so.bh, 150_001))   # sửa rồi sửa lại đúng khoản đó
    ca.go("A", ca.t(6), "line", 240_007, (so.bh, 150_001))
    ca.ky("A")
    ca.ky("A")
    ca.lam("A", ca.t(6), "line", None, (so.neo, 220_001))   # xóa khoản
    ca.lam("A", ca.t(3), "date", "2026-12-20")
    ca.lam("A", ca.t(2), "date", "2026-11-09")   # sang tháng khác
    return ca.xong()


def lenh_dong_goc(ca: Ca) -> list[str]:
    """Đỏ khi: một loại lệnh trên dòng sổ gốc mang saw hay counted sai, hoặc Thành tiền, nợ tháng không theo."""
    so, hang = ca.so, ca.so.o_goc
    so.them_san(hang, so.bh, 33_001, "ghi chú gốc")
    ca.mo("A")
    ca.lam("A", hang, "price", 4_400_011)
    ca.lam("A", hang, "price", None)
    ca.lam("A", hang, f"fee:{so.neo}", 255_001, phai="LEGACY_NO_UNIT_PRICE")   # dòng chưa có đơn giá: không nhận phụ phí
    for col, value in (("price", 4_500_013), (f"fee:{so.neo}", 260_017), (f"fee:{so.neo}", None),
                       (f"fee:{so.neo}", 270_019), ("fee:domestic", 80_021), ("fee:domestic", None)):
        ca.lam("A", hang, col, value)
    ca.them("A", hang, so.neo, 61_001)
    ca.them("A", hang, so.neo, 62_003)
    ca.ky("A")
    ca.ky("A")
    ca.go("A", hang, "line", 34_003, (so.bh, 33_001))
    ca.go("A", hang, "line", 35_005, (so.bh, 33_001))
    ca.ky("A")
    ca.ky("A")
    ca.lam("A", hang, "line", None, (so.neo, 61_001))
    ca.lam("A", hang, "date", "2026-12-15")
    ca.lam("A", hang, "date", "2026-11-15")
    return ca.xong()


def goc_gia_phi_gia(ca: Ca) -> list[str]:
    """Đỏ khi: giá, phí, giá gõ liền trên dòng sổ gốc mà lệnh sau mang Thành tiền cũ, hay Thành tiền gồm VAT sai ở một bước."""
    hang = ca.so.o_goc
    ca.mo("A")
    ca.go("A", hang, "price", 4_600_007)
    ca.go("A", hang, f"fee:{ca.so.neo}", 280_009)
    ca.go("A", hang, "price", 4_700_011)
    for _ in range(3):
        ca.ky("A")
        ca.sai += ca.so.sai_bang()
    return ca.xong()


def cung_o(ca: Ca) -> list[str]:
    """Đỏ khi: số người kia bị đè, số của mình mất hay tự gửi lại, "Ghi số của tôi" không so lại, "Giữ số đang có" vẫn gửi."""
    ca.mo("A", "B")
    hang = ca.t(4)
    dau = ca.go("A", hang, "price", 4_200_001) or ""
    ca.lam("B", hang, "price", 4_300_003)
    ca.ky("A", "CELL_CHANGED")
    ca.khong_cho("A", "sau khi bị từ chối")
    ca.lam("B", hang, "price", 4_310_009)   # đổi lần ba lúc câu xung đột còn mở
    ca.cau("tai", "A")
    if not (ca.cau_bao("A", dau) or {}).get("doc"):
        ca.sai.append("số bị từ chối không còn ở ô kèm số người kia")
    lan_hai = ca.mine("A", dau) or ""
    ca.lam("B", hang, "price", 4_320_011)
    ca.ky("A", "CELL_CHANGED")   # "Ghi số của tôi" vẫn so lại
    ca.mine("A", lan_hai)
    ca.ky("A")
    hang = ca.t(5)
    mot = ca.go("A", hang, "price", 5_200_013) or ""
    ca.go("A", hang, "price", 5_200_017)   # số sau ở cùng ô dừng theo
    ca.lam("B", hang, "price", 5_300_019)
    ca.ky("A", "CELL_CHANGED")
    ca.khong_cho("A", "ở ô đang xung đột")
    for c in ca.xem("A")["cau"]:
        ca.bo("A", c["id"])
    ca.bo_di.add(mot)
    ca.khong_cho("A", "sau khi chọn giữ số đang có")
    return ca.xong()


def khac_o(ca: Ca) -> list[str]:
    """Đỏ khi: đổi một ô khác của cùng chuyến mà bị chặn; dòng sổ gốc thì Thành tiền đã khác nên phải hỏi, ô Nội địa vẫn đi."""
    so = ca.so
    ca.mo("A", "B")
    ca.go("A", ca.t(4), "price", 4_200_021)
    ca.go("B", ca.t(4), f"fee:{so.neo}", 190_023)
    ca.ky("A")
    ca.ky("B")
    ca.go("A", so.o_goc, "price", 4_800_027)
    ca.go("B", so.o_goc, f"fee:{so.neo}", 290_029)
    ca.ky("A")
    ca.ky("B", "CELL_CHANGED")
    ca.lam("B", so.o_goc, "fee:domestic", 81_031)
    return ca.xong("B")


def cung_loai_phi(ca: Ca) -> list[str]:
    """Đỏ khi: hai người cùng cộng một loại phí mà khoản bị ghi hai lần không hỏi."""
    ca.mo("A", "B")
    ca.them("A", ca.t(4), ca.so.bh, 51_001)
    ca.them("B", ca.t(4), ca.so.bh, 51_001)
    ca.ky("A")
    ca.ky("B", "CELL_CHANGED")
    return ca.xong("B")


def xep_hang_doc_lai(ca: Ca) -> list[str]:
    """Đỏ khi: lệnh đang đợi lấy số đã thấy từ bản sổ mới đọc lúc gửi, nên đè số người kia mà người gõ chưa hề thấy."""
    ca.mo("A", "B")
    ca.go("A", ca.t(4), "price", 4_200_033)
    ca.go("A", ca.t(5), "price", 5_200_035)
    ca.lam("B", ca.t(5), "price", 5_300_037)
    ca.cau("tai", "A")
    ca.ky("A")
    ca.ky("A", "CELL_CHANGED")
    return ca.xong()


def _roi_di(ca: Ca, ben_ngoai, phai: str) -> list[str]:
    ca.mo("A")
    ca.go("A", ca.t(4), "price", 4_200_041)
    ca.go("A", ca.t(5), "price", 5_200_043)
    ca.go("A", ca.t(5), f"fee:{ca.so.neo}", 190_047)
    ca.go("A", ca.t(6), "price", 6_200_049)
    ben_ngoai(ca.t(5))
    ca.ky("A")
    ca.ky("A", phai)
    ca.ky("A")
    return ca.xong()


def chuyen_bi_xoa(ca: Ca) -> list[str]:
    """Đỏ khi: chuyến bị xóa lúc còn lệnh đợi mà số mất, vẫn gửi, hay chặn cả chuyến khác."""
    return _roi_di(ca, ca.so.xoa_chuyen, "TRIP_NOT_FOUND")


def chuyen_sang_thang(ca: Ca) -> list[str]:
    """Đỏ khi: như trên, với chuyến vừa bị chuyển sang tháng khác: số gõ ở tháng cũ không được vào tháng mới."""
    return _roi_di(ca, lambda h: ca.so.chuyen_thang(h, "2026-11-05"), "ROW_MOVED")


def khoa_thang(ca: Ca) -> list[str]:
    """Đỏ khi: tháng khóa mà vẫn gửi tiếp, mở khóa thì tự gửi, hay bấm Gửi tiếp ghi sai. Chỉ máy (không phải người đăng nhập) gặp."""
    ca.mo("M")
    ca.go("M", ca.t(4), "price", 4_200_051)
    ca.go("M", ca.t(5), "price", 5_200_053)
    ca.so.khoa_thang(True)
    ca.ky("M", "MONTH_LOCKED")
    ca.khong_cho("M", "của tháng đang khóa")
    ca.so.khoa_thang(False)
    ca.cau("tai", "M")
    ca.khong_cho("M", "khi chưa bấm Gửi tiếp")
    ca.cau("tiep", "M")
    ca.ky("M")
    ca.ky("M")
    return ca.xong("M")


def mat_quyen(ca: Ca) -> list[str]:
    """Đỏ khi: bị 403 mà gửi tiếp các số sau, mất số, hay Gửi tiếp ghi hai lần."""
    ca.mo("A")
    for n, value in ((4, 4_200_061), (5, 5_200_063), (6, 6_200_067)):
        ca.go("A", ca.t(n), "price", value)
    ca.ky("A")
    ca.ky("A", "CROSS_SITE", kieu="khac-trang")
    ca.khong_cho("A", "sau khi mất quyền")
    ca.cau("tiep", "A")
    ca.ky("A")
    ca.ky("A")
    return ca.xong()


def _gui_lai(ca: Ca, kieu: str) -> None:
    truoc = ca.cau("nhin", "A")["ghi"]
    ca.tha("A", kieu)
    ca.khong_cho("A", "khi chưa biết kết quả lệnh trước")
    ca.cau("thu", "A")
    lai = ca.cau("nhin", "A")["ghi"]
    if not lai or lai["than"] != truoc["than"]:
        ca.sai.append(f"thử lại gửi khác thân hay khác khóa: {truoc} → {lai}")
    ca.ky("A")


def mat_tra_loi(ca: Ca) -> list[str]:
    """Đỏ khi: máy chủ đã ghi mà trả lời mất, Thử lại ghi thêm lần nữa hay đổi khóa; lệnh khác đi xen."""
    ca.mo("A")
    ca.go("A", ca.t(4), "price", 4_200_071)
    ca.them("A", ca.t(4), ca.so.bh, 52_001)
    ca.go("A", ca.t(5), "price", 5_200_073)
    _gui_lai(ca, "mat-tra-loi")
    _gui_lai(ca, "mat-tra-loi")
    ca.ky("A")
    return ca.xong()


def mat_lenh(ca: Ca) -> list[str]:
    """Đỏ khi: lệnh chưa tới máy chủ mà bị coi là đã lưu, hay Thử lại không ghi."""
    ca.mo("A")
    ca.go("A", ca.t(4), "price", 4_200_081)
    ca.them("A", ca.t(4), ca.so.bh, 53_001)
    _gui_lai(ca, "mat-lenh")
    _gui_lai(ca, "mat-lenh")
    return ca.xong()


def thu_lai_so_da_doi(ca: Ca) -> list[str]:
    """Đỏ khi: Thử lại sau khi người khác đã ghi tiếp thì ghi đè họ, ghi lần hai, hay máy còn giữ số cũ."""
    ca.mo("A", "B")
    ca.go("A", ca.t(4), "price", 4_200_091)
    truoc = ca.cau("nhin", "A")["ghi"]["than"]
    ca.ky("A", kieu="mat-tra-loi")
    ca.cau("tai", "B")
    ca.lam("B", ca.t(4), "price", 4_300_093)
    ca.lam("B", ca.t(5), "price", 5_300_097)
    ca.cau("thu", "A")
    if ca.cau("nhin", "A")["ghi"]["than"] != truoc:
        ca.sai.append("thử lại gửi khác thân hay khác khóa")
    ca.ky("A")
    return ca.xong()


def cu_va_moi(ca: Ca) -> list[str]:
    """Đỏ khi lúc đang triển khai: trang cũ được ghi trên sổ đã đổi, trang mới bị chặn vì trang cũ vừa ghi, hay một bên đè bên kia."""
    ca.mo("A", "B")

    def cu(n: int, value: int, phai: str) -> None:
        ca.cau("cu", "A", viec="price", than={"trip_id": ca.so.chuyen[n - 1], "unit_price_vnd": str(value), "other_fee_vnd": None})
        ca.ky("A", phai)

    ca.lam("B", ca.t(4), "price", 4_300_101)
    cu(5, 5_100_103, "STALE_LEDGER")
    cu(5, 5_100_103, "")
    ca.go("B", ca.t(6), "price", 6_300_107)   # B gõ cả hai lúc còn giữ sổ trước lượt ghi của A (gửi xong hết thì B đọc lại sổ)
    ca.go("B", ca.t(5), "price", 5_300_109)
    ca.ky("B")                                  # ô khác vẫn đi
    ca.ky("B", "CELL_CHANGED")                  # đúng ô A vừa ghi mà B chưa thấy
    cu(6, 6_100_113, "STALE_LEDGER")
    return ca.xong("B")


def so_nhay(ca: Ca) -> list[str]:
    """Đỏ khi: trả lời nhảy quá một bước mà ô chữ (không có số đã thấy) đang đợi, hay bấm trước lượt vẽ, vẫn ghi."""
    ca.mo("A", "B")
    chuyen = ca.so.chuyen[0]   # không máy nào sửa gì khác ở chuyến này, nên so từng dòng không giữ được lệnh
    hang_tau = f"SELECT coalesce(carrier,'') FROM sokhach.v_trip_current WHERE id={int(chuyen)}"
    cu = ca.so.pg.value(hang_tau)

    def da_di(vi_sao: str) -> bool:
        """Ô chữ lọt đi thì cho nó ghi rồi dừng ca: sổ riêng không tính ô chữ nên không so tiếp được."""
        if not ca.xem("A")["cho"]:
            return False
        ca.cau("tha", "A")
        ca.sai.append(f"ô chữ vẫn đi dù người bấm chưa thấy sổ mới ({vi_sao}), sổ ghi hãng tàu «{ca.so.pg.value(hang_tau)}»")
        return True

    ca.cau("ve", "A", bat=False)   # đang gõ dở ô khác: trang hoãn vẽ
    ca.lam("B", ca.t(5), "price", 5_300_111)
    ca.lam("B", ca.t(6), "price", 6_300_113)
    ca.go("A", ca.t(4), "price", 4_200_115)
    ca.cau("chu", "A", chuyen=chuyen, value="đang đợi")
    ca.ky("A")
    if da_di("đợi sau lệnh ô"):
        return ca.sai
    ca.cau("chu", "A", chuyen=chuyen, value="trước lượt vẽ")
    if da_di("bấm trước lượt vẽ"):
        return ca.sai
    ca.sai += ca.so.sai_bang()
    if ca.so.pg.value(hang_tau) != cu:
        ca.sai.append("hãng tàu đã đổi dù chưa được bấm lại")
    ca.cau("ve", "A", bat=True)
    ca.cau("chu", "A", chuyen=chuyen, value="bấm lại")
    ma = ca.cau("tha", "A")["ma"] if ca.xem("A")["cho"] else "không gửi"
    if ma != 200 or ca.so.pg.value(hang_tau) != "bấm lại":
        ca.sai.append(f"thấy sổ mới rồi bấm lại mà không ghi được: {ma}")
    return ca.sai


def so_nhay_lenh_thuong(ca: Ca) -> list[str]:
    """Đỏ khi: lệnh đường thường bấm trước lúc sổ nhảy vẫn ghi dù màn đã kịp vẽ, hay chưa đọc được sổ mà câu báo bảo xem số mới."""
    ca.mo("A", "B")
    chuyen = ca.so.chuyen[0]
    hang_tau = f"SELECT coalesce(carrier,'') FROM sokhach.v_trip_current WHERE id={int(chuyen)}"
    cu = ca.so.pg.value(hang_tau)

    def bam(value: str) -> None:
        ca.cau("cua", "A", cua="chu", doi=[{"kind": "trip", "id": chuyen}, "carrier", value], nen=False)

    def giu_lai(value: str, gia: int, cau: str) -> bool:
        """Đồng nghiệp ghi hai ô, A gõ một giá, bấm ô chữ lúc giá đang đi. Ô chữ phải ở lại kèm đúng câu; lọt đi thì dừng ca."""
        ca.lam("B", ca.t(5), "price", gia + 1_000_111)
        ca.lam("B", ca.t(6), "price", gia + 2_000_113)
        ca.go("A", ca.t(4), "price", gia)
        bam(value)
        ca.ky("A")
        may = ca.xem("A")
        if may["cho"]:
            ca.cau("tha", "A")
            ca.sai.append(f"ô chữ vẫn đi dù người bấm chưa thấy sổ mới, sổ ghi hãng tàu «{ca.so.pg.value(hang_tau)}»")
            return False
        if ca.so.pg.value(hang_tau) != cu:
            ca.sai.append("hãng tàu đã đổi dù chưa được bấm lại")
        if not any(chu.startswith(cau) for chu in may["noi"]):
            ca.sai.append(f"câu báo phải mở đầu «{cau}», máy báo {may['noi']}")
        return True

    if not giu_lai("trước khi sổ nhảy", 4_200_117, "Lệnh vừa bấm chưa ghi vì sổ vừa đổi. Xem lại số mới"):
        return ca.sai
    ca.cau("matDoc", "A", bat=True)
    if not giu_lai("lúc chưa đọc được", 4_200_119, "Lệnh vừa bấm chưa ghi: sổ vừa đổi mà chưa đọc được sổ mới."):
        return ca.sai
    ca.cau("matDoc", "A", bat=False)
    ca.cau("tai", "A")
    ca.sai += ca.so.sai_bang()
    bam("bấm lại")
    ma = ca.cau("tha", "A")["ma"] if ca.xem("A")["cho"] else "không gửi"
    if ma != 200 or ca.so.pg.value(hang_tau) != "bấm lại":
        ca.sai.append(f"đọc được sổ rồi bấm lại mà không ghi được: {ma}")
    return ca.sai


CA = {"lenh-chuyen": lenh_chuyen, "lenh-dong-goc": lenh_dong_goc, "goc-gia-phi-gia": goc_gia_phi_gia, "cung-o": cung_o, "khac-o": khac_o,
      "cung-loai-phi": cung_loai_phi, "xep-hang-doc-lai": xep_hang_doc_lai, "chuyen-bi-xoa": chuyen_bi_xoa, "chuyen-sang-thang": chuyen_sang_thang,
      "khoa-thang": khoa_thang, "mat-quyen": mat_quyen, "mat-tra-loi": mat_tra_loi, "mat-lenh": mat_lenh, "thu-lai-so-da-doi": thu_lai_so_da_doi,
      "cu-va-moi": cu_va_moi, "so-nhay": so_nhay, "so-nhay-lenh-thuong": so_nhay_lenh_thuong}

# ---- Gỡ một lớp bảo vệ trong bản chép tạm: ca phải đỏ, đúng lý do. (tên, file, chỗ sửa, thay bằng, ca, chữ phải thấy) ----
GUI, API = "so-khach-v7-loi-gui.js", "so-khach-v7-api.js"
GUI_LENH = "command = lenh(y, line);"
PHI_TONG = "amount_vnd: c.value, note:"   # số của khoản đang chờ trong tổng ô Khác, lệnh cộng kế lấy số đã thấy từ đó
GO = [
    ("thử lại bằng khóa mới", API, "...fields } };\n", "...fields } };\n        if (sent.unsure) sent.body.idempotency_key += '-lai';\n",
     "mat-tra-loi", "thử lại gửi khác thân hay khác khóa"),
    ("làm mới số đã thấy trước khi gửi", GUI, GUI_LENH, GUI_LENH + " { const now = rowOf(channel.data(), y.cell.row); if (y.cell.col === 'price' && "
     "y.cell.row.kind === 'trip' && now?.unit_price_vnd != null) command.body.saw = { state: 'value', vnd: now.unit_price_vnd, month: y.saw.month }; }",
     "xep-hang-doc-lai", "đè số người dùng chưa thấy"),
    ("cộng số của mình hai lần vào tổng", GUI, PHI_TONG, "amount_vnd: String(BigInt(c.value) * 2n), note:",
     "lenh-chuyen", "lệnh phải ra 200, ra CELL_CHANGED"),
    ("tự gửi lại số xung đột", GUI, "await read(channel);   // số của người kia", "await read(channel); if (code === 'CELL_CHANGED') core.on.mine(y.id);   //",
     "cung-o", "lệnh không ai gõ"),
    ("ô chữ đang đợi vẫn đi khi sổ nhảy", API, "if (from === null) strayed(version);", "", "so-nhay", "đợi sau lệnh ô"),
    ("ô chữ bấm trước lượt vẽ vẫn đi", API, "if (unpainted || unseen.size", "if (unseen.size", "so-nhay", "bấm trước lượt vẽ"),
    ("lần sổ nhảy không được đếm", API, "strays += 1; unpainted = Math.max", "unpainted = Math.max", "so-nhay-lenh-thuong", "ô chữ vẫn đi"),
    ("chưa đọc được sổ vẫn bảo xem số mới", API, "text = heldText[+unread()]", "text = heldText[0]", "so-nhay-lenh-thuong", "câu báo phải mở đầu"),
]


# ---- Chuỗi ngẫu nhiên ----
VIEC = (["gia"] * 5 + ["phi"] * 4 + ["noi"] + ["them"] * 2 + ["goc-gia"] * 2 + ["goc-phi"] * 2 + ["xoa-phi"] + ["tha"] * 14
        + ["thu"] * 3 + ["tai"] * 3 + ["mine"] * 2 + ["bo"])
KIEU = ["thuong"] * 12 + ["cham", "mat-tra-loi", "mat-tra-loi", "mat-lenh", "khac-trang"]


def sinh_chuoi(hat: int, dai: int = 10) -> list[tuple[str, str, int, str]]:   # 10 việc: đủ chỗ trộn lỗi mạng mà cả lượt dưới 4 phút
    rng = random.Random(hat)
    mays = ["A", "B", "C"][: 2 + hat % 2]
    return [(rng.choice(VIEC), rng.choice(mays), rng.choice((4, 5)), rng.choice(KIEU)) for _ in range(dai)]


def chay_chuoi(ca: Ca, chuoi: list[tuple[str, str, int, str]]) -> list[str]:
    so = ca.so
    ca.mo(*sorted({may for _, may, _, _ in chuoi}))
    for viec, may, n, kieu in chuoi:
        x = ca.xem(may)
        chua_ro = any(d["state"] == "unsure" for d in x["doi"])
        xung = [c for c in x["cau"] if c["kind"] == "xung-dot" and c["id"] in ca.y]
        if viec == "gia":
            ca.go(may, ca.t(n), "price", so.so_moi(1_000_000))
        elif viec == "phi":
            ca.go(may, ca.t(n), f"fee:{so.neo}", so.so_moi())
        elif viec == "xoa-phi":
            ca.go(may, ca.t(n), f"fee:{so.neo}", None)
        elif viec == "noi":
            ca.go(may, ca.t(n), "fee:domestic", so.so_moi())
        elif viec == "them":
            ca.them(may, ca.t(n), so.bh, so.so_moi())
        elif viec == "goc-gia":
            ca.go(may, so.o_goc, "price", so.so_moi(4_000_000))
        elif viec == "goc-phi":
            ca.go(may, so.o_goc, f"fee:{so.neo}", so.so_moi())
        elif viec == "tha" and x["cho"]:
            ca.tha(may, kieu)
        elif viec == "thu" and chua_ro:
            ca.cau("thu", may)
        elif viec == "tai":
            ca.cau("tai", may)
        elif viec == "mine" and (duoc := [c for c in xung if c["doc"]]):
            ca.mine(may, duoc[-1]["id"])
        elif viec == "bo" and xung:
            ca.bo(may, xung[0]["id"])
    for _ in range(200):   # cho đi hết
        con = False
        for may in ca.mays:
            x = ca.xem(may)
            if x["cho"]:
                ca.tha(may)
            elif any(d["state"] == "unsure" for d in x["doi"]):
                ca.cau("thu", may)
            elif x["chan"]:
                ca.cau("tiep", may)
            else:
                continue
            con = True
        if not con:
            break
    else:
        ca.sai.append("không yên sau 200 lượt")
    return ca.xong("")


def thu(ca: Ca, viec) -> list[str]:
    try:
        return viec(ca)
    except (HarnessError, KeyError, IndexError, TypeError) as exc:
        return [*ca.sai, f"{type(exc).__name__}: {str(exc)[-1500:]}"]


KHOA_SO = threading.Lock()   # lập sổ mới lần lượt: vài câu lệnh của hai sổ chen nhau dễ khóa chéo


def mot_ca(pg: Pg, goc: dict[str, str], ten: str, sua: list[dict] | None = None) -> list[str]:
    """Một ca trên sổ mới, tiến trình Node riêng."""
    with KHOA_SO:
        so = So(pg)
    cau = Cau(sua)
    try:
        return thu(Ca(pg, cau, goc, so), CA[ten])
    finally:
        cau.dong()


def cac_ca(pg: Pg, goc: dict[str, str], chon: list[str], go: list, luong: int) -> tuple[dict, dict]:
    """Ca cố định và lượt gỡ bảo vệ. Khóa tháng là khóa chung mọi sổ nên ca đó chạy một mình, trước; còn lại chạy song song."""
    ket = {ten: mot_ca(pg, goc, ten) for ten in chon if ten == "khoa-thang"}
    with ThreadPoolExecutor(luong) as ho:
        viec = {ten: ho.submit(mot_ca, pg, goc, ten) for ten in chon if ten not in ket}
        hong = [(ten, ca_ten, chu, ho.submit(mot_ca, pg, goc, ca_ten, [{"file": file, "tim": tim, "thay": thay}]))
                for ten, file, tim, thay, ca_ten, chu in go]
        ket.update({ten: x.result() for ten, x in viec.items()})
        do = {}
        for ten, ca_ten, chu, x in hong:
            sai = x.result()
            dung = [y for y in sai if chu in y]
            do[ten] = {"ca": ca_ten, "do_dung_ly_do": bool(dung), "thay": (dung or sai)[:1]}
    for ten in chon:
        print(f"{'HỎNG' if ket[ten] else 'ĐẠT '} {ten}", *(f"     - {x[:900]}" for x in ket[ten][:8]), sep="\n", flush=True)
    for ten, x in do.items():
        print(f"{'ĐỎ  ' if x['do_dung_ly_do'] else 'HỎNG'} gỡ «{ten}» ({x['ca']}): {(x['thay'] or ['vẫn đạt'])[0][:300]}", flush=True)
    return {ten: ket[ten] for ten in chon}, do


CUM = 10   # số chuỗi liền nhau chung một sổ (Lịch sử dài làm mỗi lần đọc sổ chậm dần)


def chuoi_tren_so(pg: Pg, goc: dict[str, str], cau: Cau, so: So, hat: int, dai: int | None = None) -> tuple[Ca, list[str]]:
    ca, chuoi = Ca(pg, cau, goc, so), sinh_chuoi(hat)[:dai]
    sai = thu(ca, lambda c: chay_chuoi(c, chuoi))
    return ca, sai


def nhieu_chuoi(pg: Pg, goc: dict[str, str], args) -> dict:
    """Chuỗi ngẫu nhiên, mỗi cụm CUM hạt liền nhau một sổ, các cụm chạy song song. Trạng thái sổ lúc bắt đầu một chuỗi chỉ tùy các chuỗi
    trước nó trong cụm, nên cùng hạt là chạy lại y hệt. Chuỗi hỏng thì dừng và tìm đoạn đầu ngắn nhất, dựng lại sổ theo đúng thứ tự đó."""
    het = args.hat + args.chuoi
    cum, hong, dem = iter(range(args.hat, het, CUM)), [], Counter()
    luc = time.monotonic()

    def tho() -> None:
        cau = Cau()
        try:
            while not hong:
                with KHOA_SO:
                    dau = next(cum, None)
                    so = None if dau is None else So(pg)
                if dau is None or so is None:
                    return
                for hat in range(dau, min(dau + CUM, het)):
                    so.chot()
                    ca, sai = chuoi_tren_so(pg, goc, cau, so, hat)
                    with KHOA_SO:
                        dem.update(ca.ra)
                        dem["số đã gõ"] += len(ca.y)
                        dem["chuỗi đạt"] += not sai
                        if sai:
                            hong.append((dau, hat, sai))
                    if hong:
                        return
        except (HarnessError, KeyError, ValueError) as exc:
            hong.append((None, None, [f"{type(exc).__name__}: {str(exc)[-1500:]}"]))
        finally:
            cau.dong()

    luong = [threading.Thread(target=tho) for _ in range(args.luong)]
    for x in luong:
        x.start()
    for x in luong:
        x.join()
    ket = {"yeu_cau": args.chuoi, "dat": dem.pop("chuỗi đạt", 0), "dem": dict(sorted(dem.items())), "giay": round(time.monotonic() - luc, 1)}
    if not hong:
        return ket
    dau, hat, sai = hong[0]
    ngan = None
    if dau is not None:
        cau = Cau()
        try:
            for dai in range(1, len(sinh_chuoi(hat)) + 1):
                so = So(pg)
                for truoc in range(dau, hat):
                    so.chot()
                    chuoi_tren_so(pg, goc, cau, so, truoc)
                so.chot()
                if chuoi_tren_so(pg, goc, cau, so, hat, dai)[1]:
                    ngan = sinh_chuoi(hat)[:dai]
                    break
        finally:
            cau.dong()
    chay_lai = f"--ca cung-o --khong-go --hat {dau} --chuoi {hat - dau + 1}" if dau is not None else None
    ket["hong"] = {"hat": hat, "ngan_nhat": ngan or "không lặp lại", "chay_lai": chay_lai, "sai": sai[:8]}
    print(f"HỎNG chuỗi hạt {hat} (chạy lại: {chay_lai}), đoạn đầu ngắn nhất: {ket['hong']['ngan_nhat']}",
          *(f"     - {x[:900]}" for x in sai[:8]), sep="\n", flush=True)
    return ket


def khoa_psql(pg: Pg) -> None:
    """Nhiều luồng dùng chung một kết nối psql giữ sẵn của harness: cho đi lần lượt. Máy chủ API vẫn chạy song song."""
    khoa, sql, value = threading.RLock(), pg.sql, pg.value

    def mot(goc_ham):
        def chay(*args, **kwargs):
            with khoa:
                return goc_ham(*args, **kwargs)
        return chay
    pg.sql, pg.value = mot(sql), mot(value)


def main() -> int:
    for stream in (sys.stdout, sys.stderr):  # Windows chuyển hướng ra file thì mặc định cp1252
        reconfigure = getattr(stream, "reconfigure", None)
        if reconfigure:
            reconfigure(encoding="utf-8", errors="backslashreplace")
    ap = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    ap.add_argument("--ca", help="chỉ các ca này, cách nhau bằng dấu phẩy")
    ap.add_argument("--chuoi", type=int, default=200, help="số chuỗi ngẫu nhiên")
    ap.add_argument("--hat", type=int, default=1, help="hạt của chuỗi đầu")
    ap.add_argument("--luong", type=int, default=12, help="số sổ chạy song song (máy chủ API giữ tối đa 12 kết nối)")
    ap.add_argument("--khong-go", action="store_true", help="bỏ lượt gỡ bảo vệ")
    ap.add_argument("--vai", default="v7_app", help="role của API; chỉ đổi khi thử trên PostgreSQL 17")
    ap.add_argument("--report", type=Path, help="ghi báo cáo JSON")
    args = ap.parse_args()
    chon = args.ca.split(",") if args.ca else list(CA)
    if la := [ten for ten in chon if ten not in CA]:
        ap.error(f"không có ca {la}; các ca: {', '.join(CA)}")
    report: dict = {"image": IMAGE, "vai": args.vai, "thang": THANG, "ca": {}, "go_bao_ve": {}, "chuoi": {}, "result": "fail", "cleanup": "not_started"}
    started = time.monotonic()
    nhap_lieu.NGUOI.update(NGUOI)
    try:
        with disposable_database(report) as pg, nhap_lieu.may_chu(pg, args.vai) as goc, contextlib.redirect_stderr(io.StringIO()):
            khoa_psql(pg)   # nhật ký từng yêu cầu của máy chủ API đi vào stderr đã chặn ở trên
            report["ca"], report["go_bao_ve"] = cac_ca(pg, goc, chon, [] if args.khong_go else GO, args.luong)
            report["chuoi"] = nhieu_chuoi(pg, goc, args)
        if (all(not sai for sai in report["ca"].values()) and all(x["do_dung_ly_do"] for x in report["go_bao_ve"].values())
                and report["chuoi"].get("dat") == args.chuoi):
            report["result"] = "pass"
    except (HarnessError, OSError, ValueError, KeyError) as exc:
        report["error"] = f"{type(exc).__name__}: {str(exc)[-3000:]}"
    report["seconds"] = round(time.monotonic() - started, 1)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: report.get(k) for k in ("result", "seconds", "cleanup", "error", "chuoi")}
                     | {"ca_dat": sum(not s for s in report["ca"].values()), "ca": len(report["ca"]),
                        "go_do": sum(x["do_dung_ly_do"] for x in report["go_bao_ve"].values()), "go": len(report["go_bao_ve"])}, ensure_ascii=False, indent=2))
    return int(report["result"] != "pass" or report["cleanup"] != "verified_and_removed")


if __name__ == "__main__":
    sys.exit(main())
