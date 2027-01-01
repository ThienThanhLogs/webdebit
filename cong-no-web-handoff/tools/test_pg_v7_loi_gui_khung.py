"""Khung ô Khác trên trang, API và PostgreSQL thật: đồng nghiệp đổi khoản trong lúc số còn nằm ở ô nhập, chưa Enter (NHAP-LIEU-01 chặng 4,
specs/so-khach-loi-nhap.md mục 4 điểm 12 và mục 10). Dùng lại bộ dựng của test_pg_v7_nhap_lieu.py, cùng tham số --loi, --ca, --vai.

    python cong-no-web-handoff/tools/test_pg_v7_loi_gui_khung.py --loi
"""

from __future__ import annotations

import sys
import time
from functools import partial

import test_pg_v7_nhap_lieu as trang

KHUNG = ".fee-drawer"
GHI, GIU = "Ghi số của tôi", "Giữ số đang có"


def _mo_khung(hang: str) -> list[dict]:
    return [{"bam": f'tr[data-row="{hang}"] td.fee-other'}]


def _go_khoan(loai: int, so: int) -> list[dict]:
    return [{"chon": ".fee-add-type", "gia": str(loai)}, {"bam": ".fee-add-amount"}, {"chu": str(so)}]


def _go_so_moi(so: int) -> list[dict]:
    return [{"bam": f"{KHUNG} tr[data-khoan] .fee-amt"}, {"phim": "Control+A"}, {"chu": str(so)}]


def _khoan(ca, hang: str, loai: int) -> list[int]:
    ra = ca.pg.value(f"SELECT coalesce(string_agg(amount_vnd::text,',' ORDER BY amount_vnd),'') FROM sokhach.trip_fee_line "
                     f"WHERE trip_id={hang.partition('-')[2]} AND fee_type_id={loai} AND voided_by_event IS NULL")
    return [int(x) for x in ra.split(",") if x]


def _dem(ca, chon: str) -> int:
    return ca.tay("dem", chon=chon)


def _cho_ve(ca, chon: str) -> bool:
    """Chờ có hạn cho màn A vẽ việc của B. Trang hoãn vẽ khi đang gõ dở thì thôi: vẫn bấm Enter, máy chủ phải chặn."""
    han = time.monotonic() + 12
    while time.monotonic() < han:
        if _dem(ca, chon):
            return True
        time.sleep(0.3)
    return False


def _sau_enter(ca, hang: str, loai: int, cua_ho: str, cua_toi: str, khoan: list[int]) -> None:
    """Sau Enter của A: sổ chỉ có số của B; khung nêu số của A, số của B và hai nút; chưa bấm gì thì không gửi thêm."""
    if _khoan(ca, hang, loai) != khoan:
        ca.sai.append(f"DB: khoản {hang} là {_khoan(ca, hang, loai)}, phải là {khoan}")
    if not _dem(ca, f'{KHUNG} .fee-refused:has-text("{cua_toi}")'):
        ca.sai.append(f"khung không nêu số chưa lưu {cua_toi}")
    if not _dem(ca, f'{KHUNG} tr[data-khoan]:has-text("{cua_ho}"), {KHUNG} .fee-refused:has-text("{cua_ho}")'):
        ca.sai.append(f"khung không nêu số của đồng nghiệp {cua_ho}")
    for nut in (GHI, GIU):
        if not _dem(ca, f'{KHUNG} button:has-text("{nut}")'):
            ca.sai.append(f"khung thiếu nút {nut}")
    if o_nhap := "".join(ca.tay("chu", chon=f"{KHUNG} .fee-add-amount")):
        ca.sai.append(f"số đang đụng còn ở ô nhập ({o_nhap}): một Enter là gửi lại mà không cần chọn")


def _tra_loi(ca, hang: str, loai: int, nut: str, khoan: list[int], so_lenh: int) -> None:
    if not _dem(ca, f'{KHUNG} button:has-text("{nut}")'):
        return
    ca.go([{"bam": f'{KHUNG} button:has-text("{nut}")'}])
    ca.tay("yen")
    time.sleep(0.5)
    ca.tay("yen")
    gui = ca.gui()
    if len(gui) != so_lenh:
        ca.sai.append(f"bấm {nut} thì gửi {len(gui)} lệnh, phải là {so_lenh}")
    if _khoan(ca, hang, loai) != khoan:
        ca.sai.append(f"DB sau khi bấm {nut}: {_khoan(ca, hang, loai)}, phải là {khoan}")
    if _dem(ca, f'{KHUNG} .fee-refused'):
        ca.sai.append(f"bấm {nut} rồi mà câu chưa lưu còn đó")


def khac_cung_loai(ca, nut: str) -> list[str]:
    """Đỏ khi: A gõ Khác 70.000 chưa Enter, B thêm đúng khoản đó, A Enter thì sổ có hai khoản."""
    hang, loai = f"trip-{ca.so.chuyen[3]}", ca.so.loai["Khác"]
    ca.go([*_mo_khung(hang), *_go_khoan(loai, 70_000)])
    ca.mo("B")
    ca.go([*_mo_khung(hang), *_go_khoan(loai, 70_000), {"phim": "Enter"}], may="B")
    ca.tay("yen", "B")
    print(f"     màn A đã vẽ khoản của B trước khi Enter: {_cho_ve(ca, f'{KHUNG} tr[data-khoan]')}", file=sys.stderr)
    ca.gui()
    ca.go([{"phim": "Enter"}])
    ca.tay("yen")
    print(f"     A gửi: {[(x['duong'].rsplit('/', 2)[-1], x['than'].get('saw'), x['ma']) for x in ca.gui()]}", file=sys.stderr)
    _sau_enter(ca, hang, loai, "70.000", "70.000", [70_000])
    _tra_loi(ca, hang, loai, nut, [70_000] if nut == GIU else [70_000, 70_000], 0 if nut == GIU else 1)
    return ca.sai


def khac_sua_khoan(ca, nut: str) -> list[str]:
    """Đỏ khi: A đang sửa số của một khoản, B đổi đúng khoản đó, A Enter thì số của B bị đè, hoặc số của A mất không hỏi."""
    hang, loai = f"trip-{ca.so.chuyen[3]}", ca.so.loai["Khác"]
    ca.go([*_mo_khung(hang), *_go_khoan(loai, 50_000), {"phim": "Enter"}])
    ca.tay("yen")
    ca.mo("B")
    ca.go(_mo_khung(hang), may="B")
    ca.go(_go_so_moi(80_000))
    ca.go([*_go_so_moi(60_000), {"phim": "Enter"}], may="B")
    ca.tay("yen", "B")
    print(f"     màn A đã vẽ số của B trước khi Enter: {_cho_ve(ca, f'{KHUNG} tr[data-khoan]:has-text(\"60.000\")')}", file=sys.stderr)
    ca.gui()
    ca.go([{"phim": "Enter"}])
    ca.tay("yen")
    print(f"     A gửi: {[(x['duong'].rsplit('/', 2)[-1], x['than'].get('saw'), x['ma']) for x in ca.gui()]}", file=sys.stderr)
    _sau_enter(ca, hang, loai, "60.000", "80.000", [60_000])
    _tra_loi(ca, hang, loai, nut, [60_000] if nut == GIU else [80_000], 0 if nut == GIU else 1)
    return ca.sai


def _gia_dang_ghi(ca, viec_cua_b) -> None:
    """A có một ô giá đang ghi chậm, gõ trước khi B làm việc của mình: lúc lệnh đó trả lời, A đọc lại sổ và vẽ việc của B, dù đang gõ ở khung."""
    ca.go([{"bam": f'tr[data-row="trip-{ca.so.chuyen[0]}"] td[data-field="unit_price_vnd"]'}, {"chu": "5000000"}])
    viec_cua_b()
    ca.tay("mang", kieu=[{"kieu": "cham", "ms": 4000}])
    ca.go([{"phim": "Enter"}])


def khac_ve_truoc_enter(ca, nut: str) -> list[str]:
    """Đỏ khi: khoản y hệt của B đã vẽ lên màn trong lúc A còn số ở ô nhập, A Enter thì sổ có hai khoản."""
    hang, loai = f"trip-{ca.so.chuyen[3]}", ca.so.loai["Khác"]
    ca.mo("B")

    def b_them() -> None:
        ca.go([*_mo_khung(hang), *_go_khoan(loai, 70_000), {"phim": "Enter"}], may="B")
        ca.tay("yen", "B")

    _gia_dang_ghi(ca, b_them)
    ca.go([*_mo_khung(hang), *_go_khoan(loai, 70_000)])
    if not _cho_ve(ca, f"{KHUNG} tr[data-khoan]"):
        ca.sai.append("chưa dựng được tình huống: màn A không vẽ khoản của B trước khi Enter")
    ca.tay("yen")
    ca.gui()
    ca.go([{"phim": "Enter"}])
    ca.tay("yen")
    print(f"     A gửi: {[(x['duong'].rsplit('/', 2)[-1], x['than'].get('saw'), x['ma']) for x in ca.gui()]}", file=sys.stderr)
    _sau_enter(ca, hang, loai, "70.000", "70.000", [70_000])
    _tra_loi(ca, hang, loai, nut, [70_000] if nut == GIU else [70_000, 70_000], 0 if nut == GIU else 1)
    return ca.sai


def sua_khoan_ve_truoc_enter(ca) -> list[str]:
    """Đỏ khi: A đang sửa một khoản, màn vẽ số B vừa đổi, A Enter thì số của B bị đè hay số của A mất không dấu vết."""
    hang, loai = f"trip-{ca.so.chuyen[3]}", ca.so.loai["Khác"]
    ca.go([*_mo_khung(hang), *_go_khoan(loai, 50_000), {"phim": "Enter"}])
    ca.tay("yen")
    ca.mo("B")

    def b_sua() -> None:
        ca.go([*_mo_khung(hang), *_go_so_moi(60_000), {"phim": "Enter"}], may="B")
        ca.tay("yen", "B")

    _gia_dang_ghi(ca, b_sua)
    ca.go([*_mo_khung(hang), *_go_so_moi(80_000)])
    if not _cho_ve(ca, f'{KHUNG} tr[data-khoan]:has-text("60.000")'):
        ca.sai.append("chưa dựng được tình huống: màn A không vẽ số của B trước khi Enter")
    ca.tay("yen")
    ca.gui()
    ca.go([{"phim": "Enter"}])
    ca.tay("yen")
    gui = ca.gui()
    print(f"     A gửi: {[(x['duong'].rsplit('/', 2)[-1], x['ma']) for x in gui]}", file=sys.stderr)
    if _khoan(ca, hang, loai) != [60_000]:
        ca.sai.append(f"DB: khoản {hang} là {_khoan(ca, hang, loai)}, phải là [60000]")
    # Khoản cũ mất thì ô đang sửa đi theo: số đã gõ phải còn được nêu, đúng trong ngoặc kép ("480.000" của Thành tiền không tính).
    chu = ca.tay("man")["chu"]
    if not ('"80000"' in chu or '"80.000"' in chu or {"80000", "80.000"} & set(ca.tay("chu", chon=f"{KHUNG} input"))):
        print(f"     màn A: {[d for d in chu.splitlines() if 'Chưa' in d]}", file=sys.stderr)
        ca.sai.append("số 80.000 A đã gõ không còn thấy ở đâu")
    return ca.sai


def khac_go_khi_khoan_truoc_dang_luu(ca) -> list[str]:
    """Đỏ khi: A thêm một khoản rồi gõ ngay khoản thứ hai cùng loại, khoản đầu lưu xong trước khi A Enter, thì khoản hai bị coi là đụng số người khác."""
    hang, loai = f"trip-{ca.so.chuyen[3]}", ca.so.loai["Khác"]
    ca.tay("mang", kieu=[{"kieu": "cham", "ms": 2500}])
    ca.go([*_mo_khung(hang), *_go_khoan(loai, 30_000), {"phim": "Enter"}, *_go_khoan(loai, 70_000)])
    ca.tay("yen")
    ca.go([{"phim": "Enter"}])
    ca.tay("yen")
    if _khoan(ca, hang, loai) != [30_000, 70_000]:
        ca.sai.append(f"DB: khoản {hang} là {_khoan(ca, hang, loai)}, phải là [30000, 70000]")
    if _dem(ca, f"{KHUNG} .fee-refused"):
        ca.sai.append("khung báo chưa lưu dù chỉ có một người gõ")
    return ca.sai


def khac_hai_khoan_cung_dung(ca) -> list[str]:
    """Đỏ khi: A gõ liền hai khoản 70.000, B vừa đổi tổng loại đó nên cả hai đứng lại, mà không ghi được đủ cả hai."""
    hang, loai = f"trip-{ca.so.chuyen[3]}", ca.so.loai["Khác"]
    ca.mo("B")
    ca.go([*_mo_khung(hang), *_go_khoan(loai, 70_000)])
    ca.go([*_mo_khung(hang), *_go_khoan(loai, 50_000), {"phim": "Enter"}], may="B")
    ca.tay("yen", "B")
    ca.tay("mang", kieu=[{"kieu": "cham", "ms": 2000}])
    ca.go([{"phim": "Enter"}, *_go_khoan(loai, 70_000), {"phim": "Enter"}])
    ca.tay("yen")
    if _khoan(ca, hang, loai) != [50_000]:
        ca.sai.append(f"DB trước khi chọn: {_khoan(ca, hang, loai)}, phải là [50000]")
    for lan, phai in enumerate(([50_000, 70_000], [50_000, 70_000, 70_000]), 1):
        if (so_nut := _dem(ca, f'{KHUNG} button:has-text("{GHI}")')) != 1:
            ca.sai.append(f"lần {lan}: có {so_nut} nút {GHI}, phải đúng một (số gõ sau cùng trước)")
            break
        ca.go([{"bam": f'{KHUNG} button:has-text("{GHI}")'}])
        ca.tay("yen")
        if _khoan(ca, hang, loai) != phai:
            ca.sai.append(f"DB sau lần {lan}: {_khoan(ca, hang, loai)}, phải là {phai}")
    if _dem(ca, f"{KHUNG} .fee-refused"):
        ca.sai.append("ghi cả hai rồi mà câu chưa lưu còn đó")
    return ca.sai


# Hai đường đều phải đạt.
CA = {"sua-khoan-ve-truoc-enter": sua_khoan_ve_truoc_enter, "khac-go-khi-dang-luu": khac_go_khi_khoan_truoc_dang_luu}
# Chỉ lõi mới có hai nút trong khung. Khi tắt, khac-ve-truoc-enter-giu vẫn ra hai khoản (chạy riêng bằng --ca): hành vi của trang đang chạy,
# chưa ai chốt đổi.
CA_LOI_MOI = {f"{ten}-{kieu}": partial(ham, nut=nut) for ten, ham in (("khac-cung-loai", khac_cung_loai), ("khac-ve-truoc-enter", khac_ve_truoc_enter))
              for kieu, nut in (("giu", GIU), ("ghi", GHI))} | {"khac-hai-khoan-cung-dung": khac_hai_khoan_cung_dung}

if __name__ == "__main__":
    trang.CA, trang.CA_CHANG_4, trang.CA_LOI_MOI, trang.CA_CHANG_4_LOI_MOI = CA, {}, CA_LOI_MOI, {}
    sys.exit(trang.main())
