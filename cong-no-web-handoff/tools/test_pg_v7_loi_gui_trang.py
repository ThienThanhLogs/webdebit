"""Ba việc của khung ô Khác khi người khác vừa ghi trước cú bấm, trên trang thật, API thật, PostgreSQL dùng một lần: thêm một khoản cho
nhiều chuyến, đổi loại một khoản, và sửa số một khoản.

Hai việc đầu đi hàng việc của khung, không mang số đã thấy: máy chủ so cả sổ (HANG-DOI-GIU-SO-01 (4)). Việc thứ ba là ý định của lõi,
máy chủ so đúng khoản đó. Cả ba: số người khác còn nguyên, màn nói số của mình chưa lưu. Chạy bằng main() của test_pg_v7_nhap_lieu.py
(cùng sổ giả, cùng phép so DB, Lịch sử và màn), dữ liệu bịa.

    uv run --python 3.14 python cong-no-web-handoff/tools/test_pg_v7_loi_gui_trang.py --loi
"""
from __future__ import annotations

import sys

import test_pg_v7_nhap_lieu as trang
from test_pg_v7_nhap_lieu import Ca
from test_pg_v7_nhap_lieu_giao_nhau import CHAM, go_cot, o_gia, o_khac, o_phi

KHUNG = ".fee-drawer"
KHONG_SAW = "không có số đã thấy"


def _man(ca: Ca) -> tuple[str, list[str]]:
    return str(ca.tay("man")["chu"]), [str(o) for o in ca.tay("chu", chon=f"{KHUNG} input")]


def _co(ca: Ca, *cau: str) -> list[str]:
    """Mỗi câu phải đọc được trên màn, trong chữ hay trong một ô nhập của khung."""
    chu, o = _man(ca)
    return [f"Màn không có {c!r}. Ô của khung: {o}. Chữ khung: {chu[-700:]!r}" for c in cau if c.lower() not in chu.lower() and c not in o]


def _them_khoan(ca: Ca, hang: str, loai: int, so: int) -> None:
    """Máy A thêm một khoản ở khung ô Khác rồi đóng khung."""
    ca.go([{"bam": o_khac(hang)}, {"chon": f"{KHUNG} .fee-add-type", "gia": str(loai)}, {"bam": f"{KHUNG} .fee-add-amount"}, {"chu": str(so)}, {"phim": "Enter"}])
    ca.tay("yen")
    ca.so.dat(hang, loai, so)
    ca.go([{"bam": f"{KHUNG} .fee-close"}])
    ca.gui()


def _b_sua(ca: Ca, hang: str, loai: int, so: int) -> None:
    """Máy B sửa số của khoản duy nhất trong khung chuyến đó."""
    ca.go([{"bam": o_khac(hang)}, {"bam": f"{KHUNG} .fee-amt"}, {"chu": str(so)}, {"phim": "Enter"}], may="B")
    ca.tay("yen", "B")
    ca.so.dat(hang, loai, so, "B")


def _bi_tu_choi(ca: Ca, duong: str) -> list[str]:
    """Lệnh của A đi đúng một lần và bị từ chối."""
    gui = [(x["duong"], x["ma"]) for x in ca.gui()]
    return [] if gui == [(duong, 409)] else [f"phải gửi đúng một lần {duong} và bị từ chối: {gui}"]


def _doi_chieu_sau_tai_lai(ca: Ca) -> list[str]:
    """Câu từ chối theo cả sổ bảo tải lại, tới lúc đó khung còn số cũ (như trang đang chạy): so màn với sổ sau khi tải lại."""
    ca.mo("A")
    return ca.xong()


def khung_nhieu_chuyen(ca: Ca) -> list[str]:
    """Đỏ khi: thêm một khoản cho nhiều chuyến vẫn ghi dù người khác vừa ghi vào một chuyến đó sau lúc người dùng gõ số, hoặc không ghi mà im."""
    ba, bon = (f"trip-{i}" for i in ca.so.chuyen[3:5])
    neo = ca.so.loai["Neo"]
    ca.mo("B")
    ca.go([*({"bam": f'.row-pick[data-row-target="{h.replace("-", ":")}"]'} for h in (ba, bon)), {"bam": ".fee-batch"},
           {"chon": f"{KHUNG} .fee-add-type", "gia": str(neo)}, {"bam": f"{KHUNG} .fee-add-amount"}, {"chu": "300000"}])
    ca.go([{"bam": o_phi(ba, neo)}, *go_cot([111_000])], may="B")
    ca.tay("yen", "B")
    ca.so.dat(ba, neo, 111_000, "B")
    ca.go([{"phim": "Enter"}, {"cho": 1500}])
    ca.tay("yen")
    ca.sai += ca.so.sai_db() + _co(ca, "chưa lưu Neo 300.000 cho 2 chuyến")
    ca.sai += _bi_tu_choi(ca, "/api/v7/trips/fees/add")
    return _doi_chieu_sau_tai_lai(ca)


def doi_loai(ca: Ca) -> list[str]:
    """Đỏ khi: đổi loại một khoản ghi đè số người khác vừa sửa, hoặc không ghi mà khung vẫn hiện số cũ hay im."""
    hang, cu, moi = f"trip-{ca.so.chuyen[3]}", ca.so.loai["Bảo hiểm"], ca.so.loai["Cước tàu trả hộ"]
    _them_khoan(ca, hang, cu, 250_000)
    ca.mo("B")
    ca.go([{"bam": o_khac(hang)}, {"doi": f"{KHUNG} select.fee-line-type"}])
    _b_sua(ca, hang, cu, 60_000)
    ca.go([{"chon": f"{KHUNG} select.fee-line-type", "gia": str(moi)}, {"cho": 1500}])
    ca.tay("yen")
    ca.sai += ca.so.sai_db() + _co(ca, "chưa lưu loại Cước tàu trả hộ") + _bi_tu_choi(ca, "/api/v7/trips/fees/replace")
    return _doi_chieu_sau_tai_lai(ca)


def sua_so_bi_tu_choi(ca: Ca) -> list[str]:
    """Đỏ khi: sửa số một khoản ghi đè số người khác vừa sửa, khung không hiện số người khác, hoặc số đã gõ mất không dấu vết."""
    hang, loai = f"trip-{ca.so.chuyen[3]}", ca.so.loai["Bảo hiểm"]
    _them_khoan(ca, hang, loai, 250_000)
    ca.mo("B")
    ca.go([{"bam": o_khac(hang)}, {"bam": f"{KHUNG} .fee-amt"}, {"chu": "70000"}])
    _b_sua(ca, hang, loai, 60_000)
    ca.go([{"phim": "Enter"}, {"cho": 1500}])
    ca.tay("yen")
    ca.sai += ca.so.sai_db() + _co(ca, "chưa lưu Bảo hiểm 70.000") + _bi_tu_choi(ca, "/api/v7/trips/fees/replace")
    if not ca.loi:
        return _doi_chieu_sau_tai_lai(ca)
    ca.sai += _co(ca, "60.000")   # đường nhập mới đọc lại sổ sau lời từ chối: khung hiện ngay số người khác
    ca.go([{"bam": f"{KHUNG} .fee-close"}])
    return ca.xong()


def xoa_roi_them(ca: Ca) -> list[str]:
    """Đỏ khi: xóa một khoản rồi gõ khoản cùng loại lúc lệnh xóa còn đang đi (mạng chậm) mà khoản mới bị từ chối hay mất."""
    hang, loai = f"trip-{ca.so.chuyen[3]}", ca.so.loai["Khác"]   # loại khung chọn sẵn khi mở từ ô Khác
    _them_khoan(ca, hang, loai, 250_000)
    ca.mo("A")
    # Trả lời lệnh xóa về chậm: bấm xóa rồi gõ ngay, như người gõ liền tay.
    ca.tay("mang", kieu=[{"kieu": "cham", "ms": 4000}])
    ca.go([{"bam": o_khac(hang)}, {"bam": f"{KHUNG} .fee-del"}, {"chu": "300000"}, {"phim": "Enter"}, {"cho": 6000}])
    ca.tay("yen")
    ca.so.dat(hang, loai, None)
    ca.so.dat(hang, loai, 300_000)
    gui = [(x["duong"].rsplit("/v7/", 1)[-1], x["ma"]) for x in ca.gui()]
    dung = [("trips/fees/void" if ca.loi else "trips/fees/void-many", 200), ("trips/fees/add", 200)]
    sai = ([] if gui == dung else [f"lệnh đã gửi: {gui}"])
    ca.go([{"bam": f"{KHUNG} .fee-close"}])
    return sai + ca.xong()


def _dat_cot(ca: Ca, khoa: str, cot: str) -> None:
    """Đổi bộ cột phụ phí chung mọi sổ. Các ca sau dùng chung DB này nên ca đổi phải trả lại."""
    ca.so.pg.sql(f"BEGIN; SET LOCAL sokhach.actor='fake-cai-dat'; SELECT sokhach.set_fee_columns('{khoa}', (SELECT coalesce(jsonb_agg(id "
                 "ORDER BY default_position),'[]') FROM sokhach.fee_type WHERE default_position IS NOT NULL), "
                 f"'{cot}'); COMMIT")


def go_theo_hang(ca: Ca) -> list[str]:
    """Đỏ khi: sổ chỉ có cột Khác, gõ giá và phí theo hàng lúc mạng chậm mà phí mất, vào nhầm chuyến, hay giá kế thành phí (NHAP-LIEU-01 mục 8)."""
    cu = ca.so.pg.value("SELECT coalesce(jsonb_agg(id ORDER BY default_position),'[]') FROM sokhach.fee_type WHERE default_position IS NOT NULL")
    _dat_cot(ca, f"fake-an-cot-{ca.so.id}", "[]")
    try:
        return _go_theo_hang(ca)
    finally:
        _dat_cot(ca, f"fake-tra-cot-{ca.so.id}", cu)


def _go_theo_hang(ca: Ca) -> list[str]:
    so = ca.so
    goc, loai = f"legacy-{so.goc}", so.loai["Khác"]
    # Xóa khoản Neo duy nhất như người dùng làm: sổ chỉ còn cột Khác.
    ca.go([{"bam": o_phi(goc, so.loai["Neo"])}, {"phim": "Control+A"}, {"phim": "Delete"}, {"phim": "Enter"}, {"cho": 500}])
    ca.tay("yen")
    so.dat(goc, so.loai["Neo"], None)
    mot, hai, ba = (f"trip-{i}" for i in so.chuyen[:3])
    ca.mo("A")
    ca.tay("mang", kieu=[CHAM] * 12)
    ca.go([{"bam": o_gia(mot)}, {"phim": "Tab"}, {"chu": "304000"}, {"phim": "Enter"},
           *go_cot([4_200_000]), {"chu": "4300000"}, {"phim": "Tab"}, {"chu": "200000"}, {"phim": "Enter"}, {"cho": 3500}])
    ca.tay("yen")
    so.dat(mot, loai, 304_000)
    so.dat(hai, "gia", 4_200_000)
    so.dat(ba, "gia", 4_300_000)
    so.dat(ba, loai, 200_000)
    man = ca.tay("man")["hang"]   # phép so màn chung đòi cột Neo, nên tự so ba hàng vừa gõ
    thay = [(man[h]["gia"], man[h]["khac"]) for h in (mot, hai, ba)]
    phai = [("", "304000"), ("4200000", ""), ("4300000", "200000")]
    gui = [(x["duong"].rsplit("/v7/", 1)[-1], x["ma"]) for x in ca.gui()]   # đọc cả để ca sau không thấy lệnh của ca này
    dung = [("trips/fees/set", 200), ("trips/fees/add", 200), ("trips/price", 200), ("trips/price", 200), ("trips/fees/add", 200)]
    return (so.sai_db() + so.sai_lich_su() + ([] if thay == phai else [f"Màn: ba hàng (giá, ô Khác) là {thay}, phải là {phai}"])
            + ([] if gui == dung else [f"lệnh đã gửi: {gui}"]))


CA = {"khung-nhieu-chuyen": khung_nhieu_chuyen, "doi-loai": doi_loai, "sua-so-bi-tu-choi": sua_so_bi_tu_choi}
GO_HANG = {"go-theo-hang": go_theo_hang, "xoa-roi-them": xoa_roi_them}   # cả hai đường


def _bo_saw(ham):
    """Hai việc đầu theo luật cả sổ, không mang số đã thấy: bỏ riêng câu kiểm đó của test nhập liệu, giữ mọi phép so khác."""
    return lambda ca: [x for x in ham(ca) if KHONG_SAW not in x]


def main() -> int:
    trang.CA, trang.CA_CHANG_4, trang.CA_CHANG_4_LOI_MOI, trang.CON_DO = {}, {}, {}, ()
    trang.CA = dict(GO_HANG)
    trang.CA_LOI_MOI = {ten: _bo_saw(ham) if ten != "sua-so-bi-tu-choi" else ham for ten, ham in CA.items()} | GO_HANG
    return trang.main()


if __name__ == "__main__":
    sys.exit(main())
