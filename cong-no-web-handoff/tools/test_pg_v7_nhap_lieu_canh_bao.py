"""Số chưa vào sổ thì người dùng phải còn thấy, và lời trên màn phải đúng (NHAP-LIEU-01 (11), (12)). Chạy qua test_pg_v7_nhap_lieu.py --loi:
trang, API và PostgreSQL thật. Các ca này từ hai lượt review độc lập 1/1/2027 (bản 2bccc1d và 36b034e), mỗi ca đỏ ở bản đó. Mỗi ca ghi "Đỏ khi": lỗi mà ca đó bắt."""

from __future__ import annotations

from test_pg_v7_nhap_lieu_giao_nhau import go_cot, o_gia, o_phi, xoa_trang

GIU = 'button:has-text("Giữ số đang có")'


def dang_go(ca, giua) -> list[str]:
    """Ba giá liền nhau; `giua` xảy ra sau khi số thứ hai đã có hai chữ số. Trả ba hàng đầu."""
    hang = [f"trip-{i}" for i in ca.so.chuyen[:3]]
    ca.go([{"bam": o_gia(hang[0])}, *go_cot([7_100_000]), {"chu": "72"}])
    giua(hang[1])
    ca.go([{"chu": "00000"}, {"phim": "Enter"}, *go_cot([7_300_000])])
    for h, so in ((hang[0], 7_100_000), (hang[2], 7_300_000)):
        ca.so.dat(h, "gia", so)
    return hang


def thay(ca, *cau: str, khong: tuple[str, ...] = ()) -> list[str]:
    chu = ca.tay("man")["chu"].lower()
    return [f"Màn không có chữ {c!r}" for c in cau if c.lower() not in chu] + [f"Màn không được có chữ {c!r}" for c in khong if c.lower() in chu]


def b_ghi(ca, hang: str, so: int = 6_666_000) -> None:
    ca.go([{"bam": o_gia(hang)}, *go_cot([so])], may="B")
    ca.tay("yen", "B")
    ca.so.dat(hang, "gia", so, "B")


def tu_khay(ca, so: str, hang: str, o: str, khoa: str | int) -> None:
    """Bấm chọn ô, bấm số đang nằm ở khay, Enter: số vào đúng ô đó."""
    ca.go([{"bam": o}, {"bam": f'button:has-text("{so}")'}, {"phim": "Enter"}])
    ca.so.dat(hang, khoa, int(so.replace(".", "")))


def xung_dot_loc(ca) -> list[str]:
    """Đỏ khi: đang lọc Cần xử lý (cách thường dùng để điền giá), đồng nghiệp vừa ghi đúng chuyến đó, và số của mình bị từ chối rồi biến mất cùng
    dòng vì chuyến đã có giá; hoặc xem tháng khác thì không còn gì nói có số chưa lưu."""
    ca.mo("B")
    ca.go([{"bam": ".todo-filter"}])
    hang = [f"trip-{i}" for i in ca.so.chuyen[:2]]   # chuyến thứ ba để trống: hết việc thì trang tự bỏ lọc, ca này không còn thử được gì
    ca.go([{"bam": o_gia(hang[0])}, *go_cot([7_100_000]), {"chu": "72"}])
    b_ghi(ca, hang[1])
    ca.go([{"chu": "00000"}, {"phim": "Enter"}])
    ca.so.dat(hang[0], "gia", 7_100_000)
    ca.tay("yen")
    ca.go([{"cho": 800}])
    if not ca.tay("dem", chon='.todo-filter[aria-pressed="true"]'):
        ca.sai.append("trang đã tự bỏ lọc: ca này không còn thử được gì")
    ca.sai += ca.so.sai_db() + [f"đang lọc: {x}" for x in thay(ca, "7.200.000", "6.666.000", "chưa lưu", "Ghi số của tôi", "Giữ số đang có")]
    ca.go([{"bam": '.month-chip[data-month="2026-11"]'}, {"doi": '.month-chip[data-month="2026-11"][aria-current]'}])
    ca.sai += [f"xem tháng khác: {x}" for x in thay(ca, "chưa lưu")]
    ca.go([{"bam": '.month-chip[data-month="2026-12"]'}, {"bam": ".todo-filter"}, {"bam": GIU}])
    return ca.xong("A", "B")


def khay_sau_esc(ca) -> list[str]:
    """Đỏ khi: số của chuyến bị xóa đang chờ ở khay mà một phím Esc ở cuối cột xóa luôn nó: chỉ × hay đưa vào ô mới được lấy số ra khỏi khay."""
    dang_go(ca, lambda hang: ca.so.ben_ngoai(hang, "delete_trip", "trip_delete", hang.partition("-")[2]))
    con_lai = [f"trip-{i}" for i in ca.so.chuyen[3:]]
    ca.go([*go_cot([7_400_000, 7_500_000, 7_600_000]), {"phim": "Escape"}, {"phim": "Escape"}])
    for h, so in zip(con_lai, (7_400_000, 7_500_000, 7_600_000), strict=True):
        ca.so.dat(h, "gia", so)
    ca.tay("yen")
    ca.sai += ca.so.sai_db() + thay(ca, "Chưa vào ô nào", "7.200.000")
    tu_khay(ca, "7.200.000", con_lai[0], o_gia(con_lai[0]), "gia")
    return ca.xong()


def doc_cham_xung_dot(ca) -> list[str]:
    """Đỏ khi: máy chủ đã từ chối mà sổ mới chưa đọc về, trang nói số đang có trong sổ là bao nhiêu (sai) hay cho bấm chọn giữa hai số khi
    người dùng chưa thấy số thật."""
    hang = f"trip-{ca.so.chuyen[0]}"
    ca.mo("B")
    ca.go([{"bam": o_gia(hang)}, {"chu": "72"}])
    b_ghi(ca, hang)
    ca.tay("docCham", ms=4000)
    ca.go([{"chu": "00000"}, {"phim": "Enter"}, {"cho": 1500}])
    ca.sai += [f"chưa đọc được sổ: {x}" for x in thay(ca, "7.200.000", "chưa lưu", khong=("6.666.000", "sổ đang có", "Giữ số đang có", "Ghi số của tôi"))]
    ca.tay("docCham", ms=0)
    ca.tay("yen")
    ca.sai += [f"đọc xong: {x}" for x in thay(ca, "7.200.000", "6.666.000", "chưa lưu", "Ghi số của tôi")]
    ca.go([{"bam": GIU}])
    return ca.xong("A", "B")


def phi_het_hang(ca) -> list[str]:
    """Đỏ khi: gõ phí xuống quá hàng cuối mà số dư ra biến mất, không ô nào và không câu nào có nó."""
    neo = ca.so.loai["Neo"]
    hang = [f"trip-{i}" for i in (ca.so.chuyen[0], *ca.so.chuyen[4:])]
    ca.go([{"bam": o_phi(hang[1], neo)}, *go_cot([110_000, 120_000, 130_000])])
    for h, so in zip(hang[1:], (110_000, 120_000), strict=True):
        ca.so.dat(h, neo, so)
    ca.tay("yen")
    ca.sai += ca.so.sai_db() + thay(ca, "chưa ghi", "130.000")   # hết cột thì giấy vẫn chắc: câu ở dòng tổng như trang hôm nay, gõ lại chứ không bấm
    ca.go([{"bam": o_phi(hang[0], neo)}, *go_cot([130_000])])
    ca.so.dat(hang[0], neo, 130_000)
    return ca.xong()


def ctrl_bam(ca) -> list[str]:
    """Đỏ khi: Ctrl + bấm vào ô số mở ô nhập của đường cũ, ghi mà không khai số đã thấy."""
    hang = f"trip-{ca.so.chuyen[0]}"
    for o in (o_gia(hang), o_phi(hang, ca.so.loai["Neo"])):
        ca.go([{"ctrl": o}, {"cho": 200}])
        if cu := ca.tay("dem", chon="tr[data-row] td input:not([data-loi]):not([type=checkbox])"):
            ca.sai.append(f"Ctrl + bấm {o} mở {cu} ô nhập của đường cũ")
        ca.go([{"phim": "Escape"}])
    ca.go([{"bam": o_gia(hang)}, *go_cot([7_200_000])])
    ca.so.dat(hang, "gia", 7_200_000)
    return ca.xong()


def xoa_phi_esc(ca) -> list[str]:
    """Đỏ khi: ghé câu hỏi xóa phí rồi Esc, ô còn sáng mà lõi đã dừng: số gõ đầu bị số gõ sau đè mất, không câu nào nói."""
    hang, neo = f"trip-{ca.so.chuyen[3]}", ca.so.loai["Neo"]
    o = o_phi(hang, neo)
    ca.go([{"bam": o}, *go_cot([150_000])])
    ca.so.dat(hang, neo, 150_000)
    ca.tay("yen")
    ca.go([*xoa_trang(o, o_gia(f"trip-{ca.so.chuyen[0]}")), {"bam": o}, {"phim": "Escape"}, *go_cot([160_000, 170_000]), {"cho": 800}])
    ca.sai += thay(ca, "160.000", "170.000")
    if ca.tay("dem", chon=f'{o}:has-text("170.000")'):
        ca.sai.append("số gõ sau nằm ở ô của số gõ trước")
    if ca.tay("dem", chon=f'{o}:has-text("160.000")') and not ca.tay("dem", chon=f'{o}:has-text("chưa lưu")'):
        ca.so.dat(hang, neo, 160_000)
    return ca.sai + ca.so.sai_db()


CA_CANH_BAO = {"xung-dot-loc": xung_dot_loc, "khay-sau-esc": khay_sau_esc, "doc-cham-xung-dot": doc_cham_xung_dot, "phi-het-hang": phi_het_hang,
               "ctrl-bam": ctrl_bam, "xoa-phi-esc": xoa_phi_esc}
