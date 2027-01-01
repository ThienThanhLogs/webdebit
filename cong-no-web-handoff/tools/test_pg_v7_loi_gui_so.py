"""Sổ riêng và tay lái máy cho test_pg_v7_loi_gui.py: bản tính số phải ra và phép so cuối ca. Chạy qua file đó, không chạy riêng.

Sổ riêng làm lại phần "máy chủ phải trả gì" (mục 4 của specs/so-khach-loi-nhap.md) từ dữ liệu của chính nó; số phải ra không bao giờ đọc
lại từ API. Tách khỏi file test để mỗi file không quá 600 dòng. Tên test_ vì đây là mã dựng test mượn lớp của file test khác. Dữ liệu bịa.
"""

from __future__ import annotations

import json
from collections import Counter
from collections.abc import Callable

import test_pg_v7_nhap_lieu as nhap_lieu
from pg_v7_harness import HarnessError, Pg, assert_allocations, require, version
from pg_v7_loi_gui_so import NGUOI, THANG, TRUOC, Cau

PHI_KIEU = {"set_trip_fee_type", "add_trip_fees", "replace_trip_fee", "void_trip_fee"}
O_SU = {"price": "gia", "date": "ngay", "fee:domestic": "noi"}
O_GOC = {"unit_price_vnd": "price", "event_date": "date", "domestic_vnd": "fee:domestic"}


def so_hoac_trong(value) -> int | None:
    return None if value is None else int(value)


class So(nhap_lieu.So):
    """Sổ giả của coordinator cộng bản tính riêng đủ chi tiết: ngày, tháng, nội địa, từng khoản phụ phí kèm ghi chú."""

    def __init__(self, pg: Pg):
        super().__init__(pg, cuoc_tau=True)
        self.neo, self.bh = self.loai["Neo"], self.loai["Bảo hiểm"]
        self.mien = {self.bh, self.loai["Cước tàu trả hộ"]}
        self.dong = {f"trip-{i}": {"thang": THANG, "ngay": f"2026-12-{n + 2:02d}", "gia": 1_000_000 * n if n > 3 else None, "noi": None, "dong": []}
                     for n, i in enumerate(self.chuyen, 1)}
        self.o_goc = f"legacy-{self.goc}"
        self.dong[self.o_goc] = {"thang": THANG, "ngay": "2026-12-02", "gia": nhap_lieu.GIA_GOC, "noi": None, "dong": [[self.neo, nhap_lieu.PHI_GOC, None]]}
        self.khoa: set[str] = set()
        self.da: dict[str, dict] = {}   # khóa đã ghi → thân lệnh
        self.n, self.cuoi = 0, None
        self.chot()

    def chot(self) -> None:
        """Mốc Lịch sử và bản sổ: những gì sau đây phải khớp từng sự kiện. Vừa so bảng xong thì lấy luôn số của lượt so đó."""
        if self.cuoi is None:
            self.cuoi = (int(self.pg.value(f"SELECT coalesce(max(id),0) FROM sokhach.event WHERE customer_id={self.id}")), version(self.pg, self.id))
        (self.moc, self.ban), self.cuoi, self.dem, self.su = self.cuoi, None, 0, []

    def so_moi(self, nen: int = 100_000) -> int:
        """Số lẻ, không lặp trong một sổ: để VAT phải làm tròn và mỗi số gõ tìm lại được."""
        self.n += 1
        return nen + 1_009 * self.n

    # ---- số phải ra ----
    def tong(self, hang: str, loai: int) -> int | None:
        ds = [so for kieu, so, _ in self.dong[hang]["dong"] if kieu == loai]
        return sum(ds) if ds else None

    def o(self, hang: str, col: str) -> str | None:
        value = self.dong[hang][O_SU[col]] if col in O_SU else self.tong(hang, int(col[4:]))
        return None if value is None else str(value)

    def tien(self, hang: str) -> int | None:
        row = self.dong[hang]
        if row["gia"] is None:   # chuyến chưa giá chưa tính nợ; dòng sổ gốc xóa trắng giá thì tính 0
            return 0 if hang.startswith("legacy") else None
        chiu = row["gia"] + sum(so for loai, so, _ in row["dong"] if loai not in self.mien)
        return row["gia"] + sum(so for _, so, _ in row["dong"]) + ((chiu * 8 + 50) // 100 if row["thang"] >= THANG else 0)

    def khoan(self, ma: int) -> tuple[str, int, int] | None:
        """Mã khoản → (hàng, loại, số). Chỉ để biết khoản nào; số phải ra vẫn lấy từ sổ riêng."""
        ra = self.pg.value("SELECT coalesce('trip-'||trip_id,'legacy-'||legacy_row_id)||'|'||fee_type_id||'|'||amount_vnd FROM sokhach.trip_fee_line "
                           f"WHERE id={int(ma)} AND customer_id={self.id} AND voided_by_event IS NULL")
        if not ra:
            return None
        hang, loai, so = ra.split("|")
        return hang, int(loai), int(so)

    # ---- người khác, không qua máy nào ----
    def lenh(self, name: str, *args) -> dict:
        self.cuoi = None
        return super().lenh(name, *args)

    def ngoai(self, name: str, *args) -> None:
        self.lenh(name, *args)
        self.dem += 1

    def them_san(self, hang: str, loai: int, so: int, ghi_chu: str) -> None:
        loai_hang, _, ma = hang.partition("-")
        self.ngoai("add_trip_fees", json.dumps([{"trip_id" if loai_hang == "trip" else "legacy_row_id": int(ma)}]), loai, so, ghi_chu)
        self.dong[hang]["dong"].append([loai, so, ghi_chu])
        self.chot()

    def xoa_chuyen(self, hang: str) -> None:
        self.ngoai("delete_trip", hang.partition("-")[2])
        del self.dong[hang]
        self.su.append(("harness", hang, "xoa", None, None))

    def chuyen_thang(self, hang: str, ngay: str) -> None:
        self.lenh("edit_trip_info", hang.partition("-")[2], "event_date", ngay)
        self._dat("harness", hang, "date", ngay)

    def khoa_thang(self, khoa: bool) -> None:
        self.ngoai("set_month_lock", f"{THANG}-01", "true" if khoa else "false")
        self.khoa ^= {THANG}

    # ---- máy chủ phải làm gì ----
    def _dat(self, actor: str, hang: str, col: str, value: str | None) -> None:
        row, ten = self.dong[hang], O_SU[col]
        cu, moi = row[ten], value if col == "date" else so_hoac_trong(value)
        row[ten] = moi
        if col == "date" and value is not None:
            row["thang"] = value[:7]
        self.su.append((actor, hang, ten, cu, moi))
        self.dem += 1

    def _phi(self, actor: str, hang: str, loai: int, dong: list) -> None:
        cu = self.tong(hang, loai)
        self.dong[hang]["dong"] = dong
        self.su.append((actor, hang, str(loai), cu, self.tong(hang, loai)))
        self.dem += 1

    def xet(self, actor: str, duong: str, than: dict) -> tuple[str | None, Callable[[], None] | None, str | None]:
        """(mã lỗi phải ra hay None, hàm áp vào sổ riêng hay None nếu là gửi lại, số đang có ở đúng ô)."""
        khoa = than["idempotency_key"]
        gui = {k: v for k, v in than.items() if k != "expected_version"}
        if khoa in self.da:
            return (None if self.da[khoa] == gui else "IDEMPOTENCY_CONFLICT"), None, None
        path, line = duong.removeprefix("/api/v7/"), None
        if path in ("trips/fees/replace", "trips/fees/void"):
            line = self.khoan(than["fee_line_id"])
            if line is None:
                return "FEE_LINE_NOT_FOUND", None, None
            hang, col, value = line[0], f"fee:{line[1]}", than.get("amount_vnd")
        elif path.startswith("trips/fees/"):
            target = than["target"] if path.endswith("set") else than["targets"][0]
            hang = f"trip-{target['trip_id']}" if "trip_id" in target else f"legacy-{target['legacy_row_id']}"
            col, value = f"fee:{than['fee_type_id']}", than["amount_vnd"]
        elif path == "legacy/edit":
            hang, col, value = f"legacy-{than['legacy_row_id']}", O_GOC[than["field"]], than["value"] or None
        else:
            hang = f"trip-{than['trip_id']}"
            col, value = {"trips/price": ("price", than.get("unit_price_vnd")), "trips/info": ("date", than.get("value")),
                          "trips/domestic": ("fee:domestic", than.get("domestic_vnd"))}[path]
        goc, phi = hang.startswith("legacy"), path.startswith("trips/fees/")
        if hang not in self.dong:
            return ("LEGACY_NOT_FOUND" if goc else "TRIP_NOT_FOUND"), None, None
        row, saw = self.dong[hang], than.get("saw")
        hien = str(line[2]) if line else self.o(hang, col)
        if saw is None and than["expected_version"] != self.ban + self.dem:
            return "STALE_LEDGER", None, hien
        if saw is not None and saw["month"] != row["thang"]:
            return "ROW_MOVED", None, hien
        if "@" not in actor and row["thang"] in self.khoa:
            return "MONTH_LOCKED", None, hien
        if phi and goc and row["gia"] is None:
            return "LEGACY_NO_UNIT_PRICE", None, hien
        if saw is not None:
            trong = "missing" if col.startswith("fee:") and col != "fee:domestic" else "null"
            if saw["state"] not in ("value", trong):
                return "INVALID_COMMAND", None, hien
            da_thay = saw.get("text" if col == "date" else "vnd") if saw["state"] == "value" else None
            tien = col not in ("date", "fee:domestic")
            if da_thay != hien or (goc and tien and saw.get("counted") != str(self.tien(hang))):
                return "CELL_CHANGED", None, hien
        if not phi and value == hien:
            return "NO_CHANGE", None, hien

        def ap() -> None:
            self.da[khoa] = gui
            if not phi:
                self._dat(actor, hang, col, value)
                return
            loai, dong = int(col[4:]), row["dong"]
            if line:
                cu = next(x for x in dong if x[0] == loai and x[1] == line[2])
                moi = [x for x in dong if x is not cu] + ([] if value is None else [[loai, int(value), cu[2]]])
            elif path.endswith("set"):
                ghi = "; ".join(dict.fromkeys(x[2] for x in dong if x[0] == loai and x[2])) or None
                moi = [x for x in dong if x[0] != loai] + ([] if value is None else [[loai, int(value), ghi]])
            else:
                moi = [*dong, [loai, int(str(value)), None]]
            self._phi(actor, hang, loai, moi)
        return None, ap, hien

    # ---- so với bảng ----
    def doc_db(self) -> dict:
        c = self.id
        return json.loads(self.pg.value(
            "SELECT jsonb_build_object("
            "'dong',(SELECT jsonb_object_agg(k,v) FROM ("
            " SELECT 'trip-'||t.id AS k, jsonb_build_object('thang',to_char(t.debt_month,'YYYY-MM'),'ngay',t.event_date,"
            "  'gia',(SELECT unit_price_vnd::text FROM sokhach.trip_price_rev p WHERE p.trip_id=t.id ORDER BY id DESC LIMIT 1),"
            "  'noi',(SELECT domestic_vnd::text FROM sokhach.trip_domestic_rev d WHERE d.trip_id=t.id ORDER BY id DESC LIMIT 1),"
            "  'tien',(SELECT amount_vnd::text FROM sokhach.v_charge_computed x WHERE x.trip_id=t.id)) AS v"
            f" FROM sokhach.v_trip_current t WHERE t.customer_id={c} AND NOT t.deleted"
            " UNION ALL SELECT 'legacy-'||l.id, jsonb_build_object('thang',left(d.v->>'month',7),'ngay',d.v->>'event_date','gia',d.v->>'unit_price_vnd',"
            "  'noi',(SELECT domestic_vnd::text FROM sokhach.trip_domestic_rev r WHERE r.legacy_row_id=l.id ORDER BY id DESC LIMIT 1),"
            "  'tien',((d.v->>'counted_vnd')::bigint+coalesce((SELECT vat_vnd FROM sokhach.v_charge_computed x WHERE x.legacy_row_id=l.id),0))::text)"
            f" FROM sokhach.legacy_row l CROSS JOIN LATERAL (SELECT sokhach._legacy_current(l.id) AS v) d WHERE l.customer_id={c} AND l.kind='trip') q),"
            "'khoan',(SELECT coalesce(jsonb_agg(jsonb_build_array(coalesce('trip-'||trip_id,'legacy-'||legacy_row_id),fee_type_id,amount_vnd::text,note)),'[]')"
            f" FROM sokhach.trip_fee_line WHERE customer_id={c} AND voided_by_event IS NULL),"
            f"'no',(SELECT jsonb_object_agg(to_char(debt_month,'YYYY-MM'),end_of_month_vnd::text) FROM sokhach.v_month_chain WHERE customer_id={c}),"
            "'su',(SELECT coalesce(jsonb_agg(jsonb_build_array(kind,actor,\"before\",\"after\") ORDER BY id),'[]') FROM sokhach.event"
            f" WHERE customer_id={c} AND id>{self.moc} AND kind<>'reallocation' AND kind NOT LIKE '%lock%'),"
            f"'ban',(SELECT version FROM sokhach.customer WHERE id={c}),"
            f"'moc',(SELECT coalesce(max(id),0) FROM sokhach.event WHERE customer_id={c}))"))

    def sai_dong(self, noi: str, thay: dict, khoan: dict[str, list]) -> list[str]:
        """So một bộ dòng (bảng hay bản sổ máy đang giữ) với sổ riêng."""
        sai = []
        if set(thay) != set(self.dong):
            sai.append(f"{noi}: có các dòng {sorted(thay)}, phải là {sorted(self.dong)}")
        for hang, row in self.dong.items():
            co = thay.get(hang)
            if co is None:
                continue
            ra = (co["thang"], co["ngay"], so_hoac_trong(co["gia"]), so_hoac_trong(co["noi"]), so_hoac_trong(co["tien"]))
            phai = (row["thang"], row["ngay"], row["gia"], row["noi"], self.tien(hang))
            if ra != phai:
                sai.append(f"{noi}: {hang} (tháng, ngày, giá, nội địa, Thành tiền) là {ra}, phải là {phai}")
            ra_k, phai_k = sorted(((int(t), int(s), g) for t, s, g in khoan.get(hang, [])), key=repr), sorted(map(tuple, row["dong"]), key=repr)
            if ra_k != phai_k:
                sai.append(f"{noi}: khoản phí {hang} là {ra_k}, phải là {phai_k}")
        return sai

    def sai_bang(self) -> list[str]:
        db = self.doc_db()
        khoan: dict[str, list] = {}
        for hang, *con in db["khoan"]:
            khoan.setdefault(hang, []).append(con)
        sai = self.sai_dong("DB", db["dong"], khoan)
        for thang in (TRUOC, THANG):
            phai = nhap_lieu.NO_DAU + sum(self.tien(h) or 0 for h, r in self.dong.items() if r["thang"] <= thang) - nhap_lieu.THU
            phai = phai if thang == THANG else max(phai, 0)   # phiếu thu dư chỉ hiện âm ở tháng cuối
            if int(db["no"].get(thang) or 0) != phai:
                sai.append(f"DB: nợ cuối tháng {thang} là {db['no'].get(thang)}, phải là {phai}")
        thay = []
        for kind, actor, before, after in db["su"]:
            thay += [(actor, *x) for x in su_kien(kind, before, after)]
        if sorted(thay, key=repr) != sorted(self.su, key=repr):
            thua, thieu = list(thay), []
            for item in self.su:
                if item in thua:
                    thua.remove(item)
                else:
                    thieu.append(item)
            sai.append(f"Lịch sử: thiếu {thieu}, thừa {thua}")
        self.cuoi = (db["moc"], db["ban"])
        if db["ban"] != self.ban + self.dem:
            sai.append(f"Bản sổ tăng {db['ban'] - self.ban}, phải đúng {self.dem}")
        try:
            assert_allocations(self.pg, self.id)
        except HarnessError as exc:
            sai.append(f"DB: {exc}")
        return sai


def su_kien(kind: str, before: dict, after: dict) -> list[tuple]:
    """Sự kiện Lịch sử → (hàng, ô, trước, sau). Loại lạ giữ nguyên để lộ ra là thừa."""
    if kind == "price_edit":
        return [(f"trip-{after['price']['trip_id']}", "gia", so_hoac_trong(before["price"]["unit_price_vnd"]), so_hoac_trong(after["price"]["unit_price_vnd"]))]
    if kind == "legacy_edit":
        cu, moi = before["legacy"], after["legacy"]
        field = moi["field"]
        ten = O_SU[O_GOC[field]]
        doi = (lambda v: v) if ten == "ngay" else so_hoac_trong
        return [(f"legacy-{moi['legacy_row_id']}", ten, doi(cu.get(field)), doi(moi.get(field)))]
    if kind == "trip_edit":
        ten, doi = ("ngay", lambda v: v) if before["trip"]["field"] == "event_date" else ("noi", so_hoac_trong)
        return [(f"trip-{before['trip']['id']}", ten, doi(before["trip"]["value"]), doi(after["trip"]["value"]))]
    if kind == "trip_delete":
        return [(f"trip-{before['trip']['id']}", "xoa", None, None)]
    if kind in PHI_KIEU:
        return nhap_lieu._doi(kind, before, after)
    return [(kind, "?", None, None)]


class Ca:
    """Một sổ, vài máy, và mọi số đã gõ."""

    def __init__(self, pg: Pg, cau: Cau, goc: dict[str, str], so: So | None = None):
        self.cau, self.goc, self.so = cau, goc, so or So(pg)
        self.mays: list[str] = []
        self.sai: list[str] = []
        self.y: dict[str, dict] = {}   # id lệnh → số đã gõ, theo thứ tự gõ
        self.ghi: dict[str, int] = {}
        self.cung: set[str] = set()    # NO_CHANGE: sổ đã có đúng số đó
        self.bo_di: set[str] = set()
        self.cho_lai: dict[str, dict] = {}   # máy → thân lệnh chưa rõ kết quả
        self.ra: Counter = Counter()   # đếm lệnh đã cho đi theo kết quả và kiểu mạng

    def t(self, n: int) -> str:
        return f"trip-{self.so.chuyen[n - 1]}"

    def mo(self, *mays: str) -> None:
        for may in mays:
            self.cau("mo", may, goc=self.goc[may], so=self.so.id, thang=THANG)
            self.mays.append(may)

    def xem(self, may: str) -> dict:
        x = self.cau("xem", may)
        self.sai += [f"lỗi JS ở máy {may}: {loi}" for loi in x["loiJs"]]
        if x["cho"] > 1:
            self.sai.append(f"máy {may} có {x['cho']} lệnh đi cùng lúc")
        return x

    def _nho(self, may: str, ket: dict, hang: str, col: str, so: int | str | None, add: bool = False) -> str | None:
        if ket["id"]:
            self.y[ket["id"]] = {"may": may, "hang": hang, "col": col, "so": None if so is None else str(so), "thay": ket["thay"], "add": add}
        return ket["id"]

    def go(self, may: str, hang: str, col: str, so: int | str | None, khoan: tuple[int, int] | None = None) -> str | None:
        ket = self.cau("go", may, row=hang, col=col, chu="" if so is None else str(so), **({"khoan": [khoan[0], str(khoan[1])]} if khoan else {}))
        return self._nho(may, ket, hang, f"line:{khoan}" if khoan else col, so)

    def them(self, may: str, hang: str, loai: int, so: int) -> str | None:
        return self._nho(may, self.cau("them", may, row=hang, loai=loai, chu=str(so)), hang, f"fee:{loai}", so, add=True)

    def tha(self, may: str, kieu: str = "thuong") -> str:
        """Cho lệnh đang chờ đi; trả '' (ghi được) hay mã lỗi. Lệch với sổ riêng thì ghi lại."""
        ghi = self.cau("nhin", may)["ghi"]
        require(ghi is not None, f"máy {may} không có lệnh nào đang chờ")
        duong, than = ghi["duong"], ghi["than"]
        cu = self.cho_lai.pop(may, None)   # lệnh trước chưa rõ kết quả thì lệnh kế của máy đó phải là đúng nó, cùng thân, cùng khóa
        if cu is not None and than != cu:
            self.sai.append(f"thử lại gửi khác thân hay khác khóa: {cu} → {than}")
        if kieu.startswith("mat-"):
            self.cho_lai[may] = than
        if kieu == "mat-lenh":
            self.cau("tha", may, kieu=kieu)
            self.ra["mạng mat-lenh"] += 1
            return "mat-lenh"
        loi, ap, hien = ("CROSS_SITE", None, None) if kieu == "khac-trang" else self.so.xet(f"dev:{NGUOI[may]}", duong, than)
        khoa = than["idempotency_key"]
        if ap and "saw" in than:
            y = self.y.get(khoa)
            if y is None:
                self.sai.append(f"lệnh không ai gõ: {duong} {than}")
            elif not y["add"] and y["thay"] != hien:
                self.sai.append(f"đè số người dùng chưa thấy ở {y['hang']} {y['col']}: lúc gõ thấy {y['thay']}, sổ đang là {hien}: {than}")
        ket = self.cau("tha", may, kieu=kieu)
        that = None if ket["ma"] == 200 else ket["traLoi"].get("error")
        self.ra[that or ("ghi" if ap else "gửi lại, trả kết quả cũ")] += 1
        if kieu != "thuong":
            self.ra[f"mạng {kieu}"] += 1
        if that != loi:
            self.sai.append(f"máy chủ trả {ket['ma']} {that}, sổ riêng tính {loi or 200}: {duong} {than} → {ket['traLoi']}")
        elif ap:
            ap()
            self.ghi[khoa] = self.ghi.get(khoa, 0) + 1
        elif loi == "NO_CHANGE":
            self.cung.add(khoa)
        return that or ""

    def ky(self, may: str, phai: str = "", kieu: str = "thuong") -> None:
        ra = self.tha(may, kieu)
        if ra != phai:
            self.sai.append(f"máy {may}: lệnh phải ra {phai or 200}, ra {ra or 200}")

    def khong_cho(self, may: str, vi_sao: str) -> None:
        if self.xem(may)["cho"]:
            self.sai.append(f"máy {may} còn gửi lệnh {vi_sao}: {self.cau('nhin', may)['ghi']}")
            self.tha(may)   # cho đi luôn để thấy hậu quả trong sổ

    def cau_bao(self, may: str, khoa: str) -> dict | None:
        return next((c for c in self.xem(may)["cau"] if c["id"] == khoa), None)

    def bo(self, may: str, khoa: str) -> None:
        self.cau("bo", may, id=khoa)
        self.bo_di.add(khoa)

    def mine(self, may: str, khoa: str) -> str | None:
        y = self.y[khoa]
        return self._nho(may, self.cau("mine", may, id=khoa), y["hang"], y["col"], y["so"], y["add"])

    def lam(self, may: str, hang: str, col: str, so: int | str | None, khoan: tuple[int, int] | None = None, phai: str = "") -> None:
        self.go(may, hang, col, so, khoan)
        self.ky(may, phai)

    def xong(self, cuoi: str = "A") -> list[str]:
        """Mọi máy đã yên: bảng, Lịch sử, bản sổ từng máy giữ, và từng số đã gõ. `cuoi`: máy ghi sau cùng, không đọc lại hộ."""
        self.sai += self.so.sai_bang()
        xem = {}
        for may in self.mays:
            self.khong_cho(may, "khi đã hết việc")
            if may != cuoi:
                self.cau("tai", may)
            x = xem[may] = self.xem(may)
            thay = x["ban"]["dong"]
            self.sai += self.so.sai_dong(f"máy {may} giữ", thay, {h: r["dong"] for h, r in thay.items()})
            if x["pending"] or x["dangGui"]:
                self.sai.append(f"máy {may} còn báo đang gửi hay chưa rõ kết quả")
        thu_tu = list(self.y)
        for n, (khoa, y) in enumerate(self.y.items()):
            lan = self.ghi.get(khoa, 0)
            if lan == 1 or khoa in self.cung or khoa in self.bo_di:
                continue
            x = xem[y["may"]]
            con = any(d["id"] == khoa for d in x["doi"]) or any(c["value"] == y["so"] and c.get("row") in (None, y["hang"]) for c in x["cau"])
            thay_sau = any(self.ghi.get(k) and (self.y[k]["may"], self.y[k]["hang"], self.y[k]["col"]) == (y["may"], y["hang"], y["col"])
                           for k in thu_tu[n + 1:])
            if lan > 1 or not (con or thay_sau):
                self.sai.append(f"số {y['so']} máy {y['may']} gõ ở {y['hang']} {y['col']}: vào sổ {lan} lần, {'còn' if con else 'không còn'} trên màn")
        return self.sai
