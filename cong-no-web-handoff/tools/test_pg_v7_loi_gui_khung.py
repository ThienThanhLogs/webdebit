"""Khung ô Khác trên trang, API và PostgreSQL thật: đồng nghiệp đổi khoản trong lúc số còn nằm ở ô nhập, chưa Enter (NHAP-LIEU-01 chặng 4,
specs/so-khach-loi-nhap.md mục 4 điểm 12 và mục 10). Dùng lại bộ dựng của test_pg_v7_nhap_lieu.py, cùng tham số --ca, --vai.

    python cong-no-web-handoff/tools/test_pg_v7_loi_gui_khung.py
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
    kieu, _, ma = hang.partition("-")
    ra = ca.pg.value(f"SELECT coalesce(string_agg(amount_vnd::text,',' ORDER BY amount_vnd),'') FROM sokhach.trip_fee_line "
                     f"WHERE {'trip_id' if kieu == 'trip' else 'legacy_row_id'}={ma} AND fee_type_id={loai} AND voided_by_event IS NULL")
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
    # Khoản người khác vừa thay: khung chỉ có hai nút sau khi đọc xong Lịch sử, lượt đọc mà "yen" không đợi. Chờ đúng cái nút, có hạn.
    _cho_ve(ca, f'{KHUNG} button:has-text("{GIU}")')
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


def _chua_ro(ca, so_lenh: int, cho: str) -> None:
    """Một trả lời đã mất: khung nói chưa rõ, số gõ sau đó đã rời ô nhập thành dòng đợi, và chưa lệnh nào đi thêm."""
    if len(gui := ca.gui()) != so_lenh:
        ca.sai.append(f"chưa rõ mà đã gửi {len(gui)} lệnh, phải là {so_lenh}")
    if not _dem(ca, f'{KHUNG}:has-text("chưa rõ")'):
        ca.sai.append("khung không nói lệnh vừa gửi chưa rõ đã lưu")
    if cho and not _dem(ca, f'{KHUNG} tr.fee-sent:has-text("{cho}")'):
        ca.sai.append(f"số {cho} gõ lúc chưa rõ không được nhận thành dòng đợi")


def _thu_lai_khung(ca) -> None:
    ca.go([{"bam": ".retry-command"}])
    ca.tay("yen")
    chu = ca.tay("man")["chu"].lower()
    ca.sai += [f"bấm Thử lại xong mà màn còn câu {cau!r}" for cau in ("chưa lưu", "chưa rõ") if cau in chu]


def khac_mot_chuyen_tich_mat_tra_loi(ca) -> list[str]:
    """Đỏ khi: tích đúng một chuyến, khoản thêm mất trả lời, số gõ sau bị chặn, mất, hay một trong hai số vào sổ hai lần."""
    hang, loai = f"trip-{ca.so.chuyen[3]}", ca.so.loai["Khác"]
    ca.go([{"bam": f'tr[data-row="{hang}"] .row-pick'}, {"bam": ".fee-batch"}])
    ca.tay("mang", kieu=[{"kieu": "mat-tra-loi"}])
    ca.go([*_go_khoan(loai, 30_000), {"phim": "Enter"}])
    ca.tay("cho", chu="Thử lại")
    ca.go([*_go_khoan(loai, 70_000), {"phim": "Enter"}, {"cho": 500}])
    _chua_ro(ca, 1, "70.000")
    _thu_lai_khung(ca)
    ca.so.dat(hang, loai, 30_000)
    ca.so.dat(hang, loai, 100_000)
    if _khoan(ca, hang, loai) != [30_000, 70_000]:
        ca.sai.append(f"DB: khoản {hang} là {_khoan(ca, hang, loai)}, phải là [30000, 70000]")
    return ca.xong()


def khac_so_goc_khoan_hai_mat_tra_loi(ca) -> list[str]:
    """Đỏ khi: dòng sổ gốc lệch phép cộng, khoản thứ hai (đợi khoản đầu) mất trả lời mà khung báo chưa lưu, số thứ ba bị chặn, hay số nào vào sổ
    hai lần."""
    hang, loai = f"legacy-{ca.so.goc}", ca.so.loai["Khác"]
    # Thành tiền sổ gốc khác đơn giá + phụ phí: thêm một bản dòng sổ (bảng chỉ thêm, không sửa) với đơn giá thấp hơn 750.000, Thành tiền giữ nguyên
    # nên nợ đang ghi vẫn đúng. Ghi thẳng bảng, không qua API, thì API còn dùng lại dấu bộ nhớ đọc trong 1 giây (STAMP_REUSE_S): đợi qua nhịp đó.
    cot = "legacy_row_id,customer_id,debt_month,event_date,container,carrier,shipper,origin,destination,other_fee_vnd,counted_vnd,deleted,created_by_event"
    ca.pg.sql(f"INSERT INTO sokhach.legacy_trip_rev ({cot},unit_price_vnd) SELECT {cot},unit_price_vnd-750000 FROM sokhach.legacy_trip_rev "
              f"WHERE legacy_row_id={ca.so.goc} ORDER BY id DESC LIMIT 1")
    ca.so.hang[hang]["gia"] -= 750_000
    time.sleep(1.5)
    ca.mo("A")
    ca.go(_mo_khung(hang))
    ca.tay("mang", kieu=[{"kieu": "cham", "ms": 2500}, {"kieu": "mat-tra-loi"}])
    ca.go([*_go_khoan(loai, 30_000), {"phim": "Enter"}, {"bam": ".fee-confirm .fee-yes"}, *_go_khoan(loai, 70_000), {"phim": "Enter"}])
    ca.tay("cho", chu="Thử lại")
    ca.go([*_go_khoan(loai, 50_000), {"phim": "Enter"}, {"cho": 500}])
    _chua_ro(ca, 2, "50.000")
    _thu_lai_khung(ca)
    for tong in (30_000, 100_000, 150_000):
        ca.so.dat(hang, loai, tong)
    if _khoan(ca, hang, loai) != [30_000, 50_000, 70_000]:
        ca.sai.append(f"DB: khoản {hang} là {_khoan(ca, hang, loai)}, phải là [30000, 50000, 70000]")
    return ca.xong()


def khac_doi_loai_mat_tra_loi_roi_ghi_chu(ca) -> list[str]:
    """Đỏ khi: lệnh đổi loại mất trả lời, ghi chú gõ ngay sau bị chặn hay mất, khoản vào sổ hai lần, hay Lịch sử không đủ đúng hai lần sửa khoản."""
    hang, loai, neo = f"trip-{ca.so.chuyen[3]}", ca.so.loai["Khác"], ca.so.loai["Neo"]
    ca.go([*_mo_khung(hang), *_go_khoan(loai, 50_000), {"phim": "Enter"}])
    ca.tay("yen")
    ca.ca_so = {"/api/v7/trips/fees/replace"}   # đổi loại và ghi chú sau nó đi luật so cả sổ
    ca.gui()
    ca.tay("mang", kieu=[{"kieu": "mat-tra-loi"}])
    ca.go([{"chon": f"{KHUNG} .fee-line-type", "gia": str(neo)}])
    ca.tay("cho", chu="Thử lại")
    ca.go([{"bam": f"{KHUNG} .fee-line-note"}, {"chu": "cho hóa đơn"}, {"phim": "Enter"}, {"cho": 500}])
    _chua_ro(ca, 1, "")
    _thu_lai_khung(ca)
    ca.so.dat(hang, loai, 50_000)
    ca.so.dat(hang, loai, None)
    ca.so.dat(hang, neo, 50_000)
    khoan = ca.pg.value(f"SELECT coalesce(string_agg(fee_type_id||':'||amount_vnd||':'||coalesce(note,''),',' ORDER BY id),'') "
                        f"FROM sokhach.trip_fee_line WHERE trip_id={ca.so.chuyen[3]} AND voided_by_event IS NULL")
    if khoan != f"{neo}:50000:cho hóa đơn":
        ca.sai.append(f"DB: khoản còn hiệu lực là {khoan}, phải là {neo}:50000:cho hóa đơn")
    so_sua = ca.pg.value(f"SELECT count(*) FROM sokhach.event WHERE customer_id={ca.so.id} AND id>{ca.so.moc} AND kind='replace_trip_fee'")
    if int(so_sua) != 2:
        ca.sai.append(f"Lịch sử: {so_sua} lần sửa khoản, phải là 2 (đổi loại, ghi chú)")
    return ca.xong()


CA = {"sua-khoan-ve-truoc-enter": sua_khoan_ve_truoc_enter, "khac-go-khi-dang-luu": khac_go_khi_khoan_truoc_dang_luu, "khac-hai-khoan-cung-dung": khac_hai_khoan_cung_dung}
CA |= {"khac-mot-chuyen-tich-mat-tra-loi": khac_mot_chuyen_tich_mat_tra_loi, "khac-so-goc-khoan-hai-mat-tra-loi": khac_so_goc_khoan_hai_mat_tra_loi,
       "khac-doi-loai-mat-tra-loi-roi-ghi-chu": khac_doi_loai_mat_tra_loi_roi_ghi_chu}
CA |= {f"{ten}-{kieu}": partial(ham, nut=nut) for ten, ham in (("khac-cung-loai", khac_cung_loai), ("khac-sua-khoan", khac_sua_khoan), ("khac-ve-truoc-enter", khac_ve_truoc_enter)) for kieu, nut in (("giu", GIU), ("ghi", GHI))}

if __name__ == "__main__":
    sys.exit(trang.main(CA))
