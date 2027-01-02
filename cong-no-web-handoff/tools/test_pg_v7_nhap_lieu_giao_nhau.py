"""Chỗ giao nhau giữa các thao tác nhập liệu (NHAP-LIEU-01 chặng 4, specs/so-khach-loi-nhap.md mục 9). Chạy qua
test_pg_v7_nhap_lieu.py: trang, API và PostgreSQL thật. Mỗi ca nhận kiểu mạng: thường, "cham" (trả lời tới sau thao tác kế), "mat" (máy
chủ đã ghi mà trả lời mất, người dùng bấm Thử lại). Mỗi ca ghi "Đỏ khi": lỗi mà ca đó bắt."""

from __future__ import annotations

import json
from collections.abc import Callable
from functools import partial

CHAM = {"kieu": "cham", "ms": 700}
MAT = {"kieu": "mat-tra-loi"}
THUONG = {"kieu": "thuong"}
GHI_DAN = ".paste-review .paste-write"
# Đổi ngày sang tháng khác thì trang đi theo chuyến; dòng mờ có nút Hoàn tác nằm ở tháng cũ.
HOAN_TAC = [{"doi": '.month-chip[data-month="2026-11"][aria-current]'}, {"bam": '.month-chip[data-month="2026-12"]'}, {"doi": ".ghost-undo"}]


def o_gia(hang: str) -> str:
    return f'tr[data-row="{hang}"] td[data-field="unit_price_vnd"]'


def o_phi(hang: str, loai: int) -> str:
    return f'tr[data-row="{hang}"] td.fee.own[data-fee-type="{loai}"]'


def o_khac(hang: str) -> str:
    return f'tr[data-row="{hang}"] td.fee-other'


def o_ngay(hang: str) -> str:
    return f'tr[data-row="{hang}"] [data-field="event_date"]'


def go_cot(so_lieu: list[int]) -> list[dict]:
    """Gõ liền nhau xuống một cột: số, Enter, số, Enter…"""
    return [buoc for so in so_lieu for buoc in ({"chu": str(so)}, {"phim": "Enter"})]


def dan(hang: str, so_lieu: list[int]) -> list[dict]:
    """Bấm ô giá, dán một cột, đọc khung xem lại. Chưa bấm Ghi."""
    return [{"bam": o_gia(hang)}, {"phim": "Escape"}, {"dan": "\n".join(map(str, so_lieu))}, {"doi": GHI_DAN}]


def doi_ngay(hang: str, ngay: str, sang_thang: bool = True) -> list[dict]:
    nam, thang, ngay_ = ngay.split("-")
    hoi = [{"doi": ".move-ask"}, {"cho": 650}, {"bam": ".move-yes"}] if sang_thang else []   # nút Chuyển chỉ nhận bấm sau nửa giây
    return [{"bam": o_ngay(hang)}, {"phim": "Control+A"}, {"chu": f"{ngay_}/{thang}/{nam}"}, {"phim": "Enter"}, *hoi]


def xoa_trang(o: str, sang: str) -> list[dict]:
    """Xóa trắng ô rồi bấm sang ô khác: ô chờ "xóa?", bấm lại ô đó thì câu hỏi mở (PHI-ROI-O-01)."""
    return [{"bam": o}, {"phim": "Control+A"}, {"phim": "Delete"}, {"bam": sang}, {"bam": o}, {"doi": ".price-ask .price-yes"}, {"cho": 650}]


def _mang(ca, kieu: str, truoc: int = 0) -> None:
    """truoc: số lệnh đi bình thường trước khi một trả lời bị mất."""
    ca.tay("mang", kieu={"": [], "cham": [CHAM] * 12, "mat": [THUONG] * truoc + [MAT]}[kieu])


def _thu_lai(ca, kieu: str) -> None:
    if kieu == "mat":
        ca.tay("cho", chu="Thử lại")
        ca.go([{"bam": 'button:has-text("Thử lại")'}])


def dan_de(ca, kieu: str = "") -> list[str]:
    """Đỏ khi: dán đè lên số vừa gõ chưa lưu mà mất số nào, sai thứ tự (số gõ đè lại số dán), hay ghi hai lần."""
    a = [f"trip-{i}" for i in ca.so.chuyen[:3]]
    _mang(ca, kieu, 3)
    ca.go([{"bam": o_gia(a[0])}, *go_cot([5_110_000, 5_220_000, 5_330_000]), *dan(a[1], [6_200_000, 6_300_000]), {"bam": GHI_DAN}])
    _thu_lai(ca, kieu)
    for h, so in zip((*a, a[1], a[2]), (5_110_000, 5_220_000, 5_330_000, 6_200_000, 6_300_000), strict=True):
        ca.so.dat(h, "gia", so)
    return ca.xong()


def dan_chua_ro(ca) -> list[str]:
    """Đỏ khi: còn lệnh chưa rõ kết quả mà lượt dán đã gửi, hay bấm Thử lại xong thì bảng vừa dán mất (v446)."""
    a = [f"trip-{i}" for i in ca.so.chuyen[:3]]
    _mang(ca, "mat")
    ca.go([{"bam": o_gia(a[0])}, *go_cot([5_110_000])])
    ca.tay("cho", chu="Thử lại")
    ca.go([*dan(a[1], [6_200_000, 6_300_000]), {"bam": GHI_DAN}, {"cho": 400}])
    if len(ca.gui()) != 1:
        ca.sai.append("gửi lệnh khác trong lúc chưa rõ kết quả lệnh trước")
    ca.go([{"bam": 'button:has-text("Thử lại")'}, {"cho": 400}])
    ca.tay("yen")
    if ca.tay("dem", chon=GHI_DAN):   # còn khung xem lại thì bấm Ghi lần nữa; tự ghi tiếp cũng được, miễn không mất
        ca.go([{"bam": GHI_DAN}])
    for h, so in zip(a, (5_110_000, 6_200_000, 6_300_000), strict=True):
        ca.so.dat(h, "gia", so)
    return ca.xong()


def xoa_phi(ca, kieu: str = "") -> list[str]:
    """Đỏ khi: gõ phí rồi xóa trắng ngay mà lệnh xóa đi trước lệnh ghi, xóa không hỏi, hay phí còn nằm lại."""
    hang, loai = f"trip-{ca.so.chuyen[3]}", ca.so.loai["Neo"]
    _mang(ca, kieu, 1)
    ca.go([{"bam": o_phi(hang, loai)}, *go_cot([150_000]), *xoa_trang(o_phi(hang, loai), o_gia(f"trip-{ca.so.chuyen[0]}")), {"bam": ".price-ask .price-yes"}])
    _thu_lai(ca, kieu)
    ca.so.dat(hang, loai, 150_000)
    ca.so.dat(hang, loai, None)
    return ca.xong()


def xoa_dong_nghiep(ca) -> list[str]:
    """Đỏ khi: câu hỏi xóa đang mở, đồng nghiệp đổi đúng ô đó, mà bấm đồng ý vẫn xóa mất số người dùng chưa từng thấy."""
    hang, loai = f"trip-{ca.so.chuyen[3]}", ca.so.loai["Neo"]
    ca.go([{"bam": o_phi(hang, loai)}, *go_cot([150_000])])
    ca.so.dat(hang, loai, 150_000)
    ca.tay("yen")
    ca.mo("B")
    ca.go(xoa_trang(o_phi(hang, loai), o_gia(f"trip-{ca.so.chuyen[0]}")))
    ca.go([{"bam": o_phi(hang, loai)}, {"phim": "Control+A"}, *go_cot([300_000])], may="B")
    ca.tay("yen", "B")
    ca.so.dat(hang, loai, 300_000, "B")
    if ca.tay("dem", chon=".price-ask .price-yes"):   # trang có thể đã đọc số mới và bỏ câu hỏi cũ
        ca.go([{"bam": ".price-ask .price-yes"}])
    ca.tay("yen")
    ca.sai += ca.so.sai_db()
    if "300.000" not in ca.tay("man")["chu"]:
        ca.sai.append("màn không hiện số đồng nghiệp vừa ghi")
    if ca.tay("dem", chon='button:has-text("Giữ số đang có")'):
        ca.go([{"bam": 'button:has-text("Giữ số đang có")'}])
    return ca.xong("A", "B")


def gia_roi_ngay(ca, kieu: str = "") -> list[str]:
    """Đỏ khi: giá còn đang lưu mà chuyến đã đổi sang tháng khác thì giá mất, vào chuyến khác, hay ngày không đổi."""
    hang = f"trip-{ca.so.chuyen[1]}"
    _mang(ca, kieu)
    ca.go([{"bam": o_gia(hang)}, *go_cot([5_210_000]), *doi_ngay(hang, "2026-11-05")])
    _thu_lai(ca, kieu)
    ca.so.dat(hang, "gia", 5_210_000)
    ca.so.doi_ngay(hang, "2026-11-05")
    return ca.xong()


def hoan_tac(ca, kieu: str = "") -> list[str]:
    """Đỏ khi: Hoàn tác đổi ngày không đưa chuyến về đúng tháng, đúng ngày cũ, hay ghi hai lần."""
    hang = f"trip-{ca.so.chuyen[4]}"
    cu = ca.so.hang[hang]["ngay"]
    _mang(ca, kieu, 1)
    ca.go([*doi_ngay(hang, "2026-11-05"), *HOAN_TAC, {"bam": ".ghost-undo"}])
    _thu_lai(ca, kieu)
    ca.so.doi_ngay(hang, "2026-11-05")
    ca.so.doi_ngay(hang, cu)
    return ca.xong()


def hoan_tac_hai_lan(ca, kieu: str = "") -> list[str]:
    """Đỏ khi: ngày được sửa thêm lần nữa ở tháng mới mà Hoàn tác ở dòng mờ đưa về ngày giữa chừng, không phải ngày dòng đó in: nợ nằm lại sai tháng."""
    hang = f"trip-{ca.so.chuyen[4]}"
    cu = ca.so.hang[hang]["ngay"]
    _mang(ca, kieu)
    ca.go([*doi_ngay(hang, "2026-11-05"), HOAN_TAC[0], *doi_ngay(hang, "2026-11-07", sang_thang=False)])
    ca.tay("yen")
    ca.go([*HOAN_TAC, {"bam": ".ghost-undo"}])
    for ngay in ("2026-11-05", "2026-11-07", cu):
        ca.so.doi_ngay(hang, ngay)
    return ca.xong()


def _hoan_tac_sau(ca, b_lam: Callable[[str], None]) -> str:
    hang = f"trip-{ca.so.chuyen[4]}"
    ca.go([*doi_ngay(hang, "2026-11-05"), *HOAN_TAC])
    ca.so.doi_ngay(hang, "2026-11-05")
    ca.tay("yen")
    b_lam(hang)
    ca.tay("yen", "B")
    ca.go([{"bam": ".ghost-undo"}])
    ca.tay("yen")
    return hang


def hoan_tac_dong_nghiep(ca) -> list[str]:
    """Đỏ khi: đồng nghiệp đã đổi chính ngày đó mà Hoàn tác vẫn đè ngày của họ."""
    def b_lam(hang: str) -> None:
        ca.mo("B", thang="2026-11")
        ca.go(doi_ngay(hang, "2026-11-06", sang_thang=False), may="B")
        ca.so.doi_ngay(hang, "2026-11-06", "B")

    _hoan_tac_sau(ca, b_lam)
    return ca.xong()


def hoan_tac_o_khac(ca) -> list[str]:
    """Đỏ khi: đồng nghiệp chỉ đổi một ô không liên quan mà Hoàn tác bị từ chối (quyết định 12)."""
    cu = ca.so.hang[f"trip-{ca.so.chuyen[4]}"]["ngay"]

    def b_lam(_hang: str) -> None:
        khac = f"trip-{ca.so.chuyen[0]}"
        ca.mo("B")
        ca.go([{"bam": o_gia(khac)}, *go_cot([6_660_000])], may="B")
        ca.so.dat(khac, "gia", 6_660_000, "B")

    ca.so.doi_ngay(_hoan_tac_sau(ca, b_lam), cu)
    return ca.xong()


def khac_hai_khoan(ca, kieu: str = "") -> list[str]:
    """Đỏ khi: thêm hai khoản cùng loại liền tay ở khung ô Khác mà thiếu khoản, hay một khoản ghi hai lần."""
    hang, loai = f"trip-{ca.so.chuyen[3]}", ca.so.loai["Khác"]
    _mang(ca, kieu)
    ca.go([{"bam": o_khac(hang)}, {"chon": ".fee-add-type", "gia": str(loai)}, {"bam": ".fee-add-amount"}, *go_cot([70_000])])
    _thu_lai(ca, kieu)
    ca.go([{"chon": ".fee-add-type", "gia": str(loai)}, {"bam": ".fee-add-amount"}, *go_cot([30_000])])
    ca.so.dat(hang, loai, 70_000)
    ca.so.dat(hang, loai, 100_000)
    return ca.xong()


def khac_chuyen_bi_xoa(ca) -> list[str]:
    """Đỏ khi: khung ô Khác đang mở, chuyến bị xóa, mà số đang gõ mất không dấu vết hay vào chuyến khác."""
    hang = f"trip-{ca.so.chuyen[3]}"
    ca.go([{"bam": o_khac(hang)}, {"chon": ".fee-add-type", "gia": str(ca.so.loai["Khác"])}, {"bam": ".fee-add-amount"}, {"chu": "80000"}])
    ca.so.ben_ngoai(hang, "delete_trip", "trip_delete", hang.partition("-")[2])
    ca.go([{"phim": "Enter"}])
    ca.tay("yen")
    chu = ca.tay("man")["chu"] + " ".join(ca.tay("chu", chon=".fee-add-amount"))
    if not any(x in chu for x in ("80.000", "80000")):
        ca.sai.append("số đang gõ ở khung ô Khác không còn thấy ở đâu trên màn")
    return ca.xong()


def _go_hang(ca, sua: Callable[[str], None], truoc: bool = False) -> list[str]:
    """Gõ theo hàng ở sổ chỉ có cột Khác (giá, Tab, phụ phí, Enter) cho ba chuyến đầu, không nhìn màn. Chuyến thứ ba bị người khác đụng tới lúc khoản phí
    đầu còn chờ trả lời. truoc: người gõ dừng tay chờ khoản đầu xong rồi mới gõ tiếp, vẫn không nhìn màn."""
    ca.so_khac(cot_rieng=False)
    a, loai = [f"trip-{i}" for i in ca.so.chuyen[:3]], ca.so.loai["Khác"]
    so = list(zip(a, (4_100_000, 4_200_000, 4_300_000), (304_000, 150_000, 160_000), strict=True))
    go = [[{"chu": str(gia)}, {"phim": "Tab"}, {"chu": str(phi)}, {"phim": "Enter"}] for _, gia, phi in so]
    ca.tay("mang", kieu=[THUONG, {"kieu": "cham", "ms": 3000}])
    ca.go([{"bam": o_gia(a[0])}, *go[0], *([] if truoc else go[1] + go[2])])
    sua(a[2])
    ca.go([{"cho": 3200}])
    ca.tay("yen")
    ca.go([{"cho": 500}, *(go[1] + go[2] if truoc else [])])
    ca.tay("yen")
    ca.go([{"cho": 1500}])
    for h, gia, phi in so[:2]:
        ca.so.dat(h, "gia", gia)
        ca.so.dat(h, loai, phi)
    ca.tay("yen")
    chu = ca.tay("man")["chu"]
    ca.sai += [f"số {x} của chuyến thứ ba không được nêu ở đâu" for x in ("4.300.000", "160.000") if x not in chu]
    return ca.xong()


def go_hang_bi_xoa(ca, truoc: bool = False) -> list[str]:
    """Đỏ khi: chuyến giữa lượt gõ theo hàng bị xóa mà giá và phụ phí của nó vào chuyến dưới, đè số đang có."""
    return _go_hang(ca, lambda hang: ca.so.ben_ngoai(hang, "delete_trip", "trip_delete", hang.partition("-")[2]), truoc)


def go_hang_bi_chen(ca) -> list[str]:
    """Đỏ khi: chuyến mới chen vào giữa lượt gõ theo hàng mà giá và phụ phí vào chuyến mới."""
    def chen(hang: str) -> None:
        moi = [{"container": "FAKE-CHEN", "carrier": "FAKE", "date": "04/12/2026", "from": "FAKE-A", "to": "FAKE-B", "unitPriceVnd": None,
                "otherFeeVnd": None, "note": "", "src": "FAKE"}]
        ngay = ca.so.hang[hang]["ngay"]
        ids = ca.so.lenh("paste_trips", "2026-12-01", json.dumps(moi))["trip_ids"]
        ca.so.hang[f"trip-{ids[0]}"] = {"gia": None, "phi": {}, "ngay": "2026-12-04"}
        ca.so.su_kien.append(("harness", "paste", "?", None, None))
        assert ngay > "2026-12-04", "chuyến mới phải đứng trước chuyến thứ ba"

    return _go_hang(ca, chen)


def _ba_mang(ten: str, ca) -> dict:
    return {ten: ca, f"{ten}-cham": partial(ca, kieu="cham"), f"{ten}-mat": partial(ca, kieu="mat")}


CA_GIAO_NHAU = {**_ba_mang("dan-de", dan_de), "dan-chua-ro": dan_chua_ro, **_ba_mang("xoa-phi", xoa_phi), "xoa-dong-nghiep": xoa_dong_nghiep,
                **_ba_mang("gia-roi-ngay", gia_roi_ngay), **_ba_mang("hoan-tac", hoan_tac), "hoan-tac-dong-nghiep": hoan_tac_dong_nghiep,
                "hoan-tac-hai-lan": hoan_tac_hai_lan, "hoan-tac-hai-lan-cham": partial(hoan_tac_hai_lan, kieu="cham"),
                "hoan-tac-o-khac": hoan_tac_o_khac, **_ba_mang("khac-hai-khoan", khac_hai_khoan), "khac-chuyen-bi-xoa": khac_chuyen_bi_xoa,
                "go-hang-bi-xoa": go_hang_bi_xoa, "go-hang-bi-xoa-cho": partial(go_hang_bi_xoa, truoc=True), "go-hang-bi-chen": go_hang_bi_chen}
