#!/usr/bin/env python3
"""Nhập liệu Sổ khách suốt đường: trang thật → lõi → API thật → PostgreSQL thật → đọc lại → màn (NHAP-LIEU-01, chặng 3 và 5).

Test trình duyệt khác của repo chạy với máy chủ giả, nên không chứng minh được số vừa gõ nằm đúng chuyến trong PostgreSQL. Ở đây
`scripts/nhap-lieu-trang-that.js` chỉ gõ và đọc màn; file này dựng sổ giả, tính số phải ra bằng phép tính riêng, rồi so bốn chỗ:
ô và Thành tiền trong các bảng (không qua API), nợ cuối tháng, Lịch sử (mỗi số đúng một sự kiện, đúng người, trước → sau), và màn
hình lúc vừa yên cũng như sau khi tải lại. Dữ liệu bịa. Cần Docker, Node và Chromium của Playwright:

    uv run --python 3.14 python cong-no-web-handoff/tools/test_pg_v7_nhap_lieu.py                # mọi ca
    … --ca go-gia,mat-tra-loi        chỉ các ca này
    … --report <file>.json --anh <thư mục>   báo cáo, ảnh màn của ca đỏ
"""

from __future__ import annotations

import argparse
import itertools
import json
import subprocess
import sys
import threading
import time
from contextlib import contextmanager
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "cong-no-web-handoff" / "web"))  # tools dùng được tầng web, không có chiều ngược lại
import v7_ledger_api as api  # noqa: E402
from pg_v7_harness import (  # noqa: E402
    DATABASE,
    IMAGE,
    HarnessError,
    Pg,
    assert_allocations,
    call,
    cutover_book,
    disposable_database,
    import_data,
    require,
    vat_set,
    version,
)
from test_pg_v7_nhap_lieu_canh_bao import CA_CANH_BAO, dang_go, thay  # noqa: E402
from test_pg_v7_nhap_lieu_giao_nhau import (  # noqa: E402
    CA_GIAO_NHAU,
    go_cot,
    o_gia,
    o_phi,
)
from v7_api_server import ThreadingHTTPServer  # noqa: E402
from v7_psql import Psql  # noqa: E402

THANG = "2026-12-01"   # cố định và đã qua: không ngày nào rơi vào tương lai
NO_DAU = 5_000_000
GIA_GOC, PHI_GOC = 4_000_000, 250_000
THU = 27_000_000   # phiếu thu lớn hơn nợ lúc đầu một chút: giá đổi là phần trừ nợ và phần dư phải chia lại
SERIAL = itertools.count(1)


# ---- Sổ giả và số phải ra ----
class So:
    """Một sổ giả cùng bản tính riêng của nó: `hang` giữ số mong đợi, không đọc lại từ DB hay trang."""

    def __init__(self, pg: Pg, vat: bool = True, so_chuyen: int = 6, cuoc_tau: bool = False, cot_rieng: bool = True):
        self.pg, self.vat, self.cot_rieng = pg, vat, cot_rieng
        self.loai = {name: int(i) for i, name in (line.split("|", 1) for line in
                     pg.value("SELECT id||'|'||name FROM sokhach.fee_type WHERE active").splitlines())}
        self.id, cutover = cutover_book(pg, NO_DAU + GIA_GOC)
        goc = GIA_GOC
        opening, _, checks = import_data([NO_DAU] + [0] * 10 + [goc], charges=[NO_DAU] + [0] * 10 + [goc])
        legacy = json.dumps([{"debt_month": THANG, "kind": "trip", "source_total_vnd": goc, "source_tab": "FAKE", "source_row": 1,
                              "display": {"date": "2026-12-02", "container": "FAKE-GOC", "unit_price": str(GIA_GOC),
                                          "from": "FAKE-A", "to": "FAKE-B"}}])
        key = f"so-{self.id}"
        call(pg, "import_cutover", self.id, 0, f"{key}-nap", cutover, opening, legacy, checks, NO_DAU + goc, "a" * 64)
        call(pg, "verify_cutover_customer", self.id, cutover, version(pg, self.id), f"{key}-1", None)
        call(pg, "verify_cutover", cutover, f"{key}-2", "FAKE-SIGNOFF")
        call(pg, "activate_cutover", cutover, f"{key}-3", "FAKE-SIGNOFF")
        call(pg, "activate_cutover_customer", self.id, cutover, version(pg, self.id), f"{key}-4", "FAKE-SIGNOFF")
        pg.sql(f"INSERT INTO sokhach.baseline_trip_ref VALUES ({cutover},'FAKE-REF','FAKE-REF',NULL)")
        for thang in (THANG, "2026-11-01"):   # lệnh của "người khác" ở đây chạy dưới tên máy, khóa tháng chặn máy
            self.lenh("set_month_lock", thang, "false")
        trips = [{"container": f"FAKE-{n}", "carrier": "FAKE", "date": f"{n + 2:02d}/12/2026", "from": "FAKE-A", "to": "FAKE-B",
                  "unitPriceVnd": str(1_000_000 * n) if n > so_chuyen // 2 else None, "otherFeeVnd": None, "note": "", "src": "FAKE"}
                 for n in range(1, so_chuyen + 1)]
        self.chuyen = self.lenh("paste_trips", THANG, json.dumps(trips))["trip_ids"]
        if vat:
            self.lenh("set_customer_vat", json.dumps([{"month": THANG, "onward": True, **vat_set(pg, "row")}]), "true")
        if cuoc_tau:
            self.lenh("set_book_fee_columns", json.dumps([self.loai["Cước tàu"]]))
        self.hang: dict[str, dict] = {f"trip-{i}": {"gia": 1_000_000 * n if n > so_chuyen // 2 else None, "phi": {}, "ngay": f"2026-12-{n + 2:02d}"}
                                      for n, i in enumerate(self.chuyen, 1)}
        self.goc = int(pg.value(f"SELECT id FROM sokhach.legacy_row WHERE customer_id={self.id} AND kind='trip'"))
        # Khoản phí có sẵn ở dòng sổ gốc cũng làm cột Neo hiện trên màn (cột trống thì trang ẩn).
        # Sổ chỉ có cột Khác (cot_rieng=False) thì không có khoản đó: ở sổ như vậy Tab từ ô giá là sang ô Khác.
        if cot_rieng:
            self.lenh("set_trip_fee_type", json.dumps({"legacy_row_id": self.goc}), self.loai["Neo"], PHI_GOC)
        self.hang[f"legacy-{self.goc}"] = {"gia": GIA_GOC, "phi": {self.loai["Neo"]: PHI_GOC} if cot_rieng else {}, "ngay": "2026-12-02"}
        self.lenh("record_receipt", "2026-12-10", "THU TIỀN", THU)
        self.moc = int(pg.value(f"SELECT coalesce(max(id),0) FROM sokhach.event WHERE customer_id={self.id}"))
        self.ban = version(pg, self.id)
        self.su_kien: list[tuple] = []   # (người, hàng, ô, trước, sau) phải có trong Lịch sử, không kể thứ tự

    def lenh(self, name: str, *args) -> dict:
        """Lệnh của người khác, không qua trang. Trang đang lưu thì phiên bản sổ có thể nhảy giữa lúc đọc và lúc gọi: lệnh đó chưa ghi gì, làm lại."""
        for lan in range(5):
            try:
                return call(self.pg, name, self.id, version(self.pg, self.id), f"gia-{next(SERIAL)}", *args)
            except HarnessError as loi:
                if "STALE_LEDGER" not in str(loi) or lan == 4:
                    raise
        raise AssertionError("không tới đây")

    def dat(self, hang: str, o: str | int, so: int | None, may: str = "A") -> None:
        """Ghi vào bản tính riêng: người ngồi máy `may` vừa đặt ô này thành `so` (None là xóa trắng); việc đó có đúng một sự kiện, của đúng người ấy."""
        row = self.hang[hang]
        cu = row["gia"] if o == "gia" else row["phi"].get(o)
        self.su_kien.append((_nguoi(may), hang, str(o), cu, so))
        if o == "gia":
            row["gia"] = so
        elif so is None:
            row["phi"].pop(o, None)
        else:
            row["phi"][o] = so

    def doi_ngay(self, hang: str, ngay: str, may: str = "A") -> None:
        """Người dùng vừa đổi ngày trên trang. Chuyến sang tháng khác thì rời bảng đang xem nhưng nợ còn nguyên."""
        self.su_kien.append((_nguoi(may), hang, "ngay", self.hang[hang]["ngay"], ngay))
        self.hang[hang]["ngay"] = ngay

    def ben_ngoai(self, hang: str, name: str, kind: str, *args) -> None:
        """Người khác xóa hay chuyển chuyến, không qua trang nào: trang chỉ biết khi máy chủ trả lời. Chuyến rời khỏi bảng đang xem."""
        self.lenh(name, *args)
        self.hang.pop(hang)
        self.su_kien.append(("harness", kind, "?", None, None))

    def thanh_tien(self, hang: str) -> int | None:
        row = self.hang[hang]
        if row["gia"] is None:
            return None
        mien = {self.loai["Bảo hiểm"], self.loai["Cước tàu trả hộ"]}
        chiu = row["gia"] + sum(v for k, v in row["phi"].items() if k not in mien)
        vat = (abs(chiu) * 8 + 50) // 100 * (1 if chiu >= 0 else -1) if self.vat and row["ngay"] >= THANG else 0   # VAT đặt từ tháng này về sau
        return row["gia"] + sum(row["phi"].values()) + vat

    def no(self) -> int:
        return NO_DAU + sum(self.thanh_tien(hang) or 0 for hang in self.hang) - THU

    def chia_phieu(self) -> dict[str, int]:
        """Phiếu thu trừ nợ cũ trước, từng tháng; còn lại là phần dư."""
        con, chia = THU, {}
        for thang, no in (("2026-01", NO_DAU), ("2026-11", self.phat_sinh("2026-11")), ("2026-12", self.phat_sinh("2026-12"))):
            if tru := min(con, no):
                chia[thang] = tru
                con -= tru
        return chia | ({"dư": con} if con else {})

    def phat_sinh(self, thang: str) -> int:
        return sum(self.thanh_tien(hang) or 0 for hang, row in self.hang.items() if row["ngay"][:7] == thang)

    # ---- So với DB, đọc thẳng bảng và view ----
    def sai_db(self) -> list[str]:
        sai, pg = [], self.pg
        for hang, row in self.hang.items():
            loai, _, ma = hang.partition("-")
            cot = "trip_id" if loai == "trip" else "legacy_row_id"
            gia = pg.value(f"SELECT unit_price_vnd FROM sokhach.trip_price_rev WHERE trip_id={ma} ORDER BY id DESC LIMIT 1") if loai == "trip" \
                else pg.value(f"SELECT sokhach._legacy_current({ma})->>'unit_price_vnd'")
            phi = json.loads(pg.value("SELECT coalesce(jsonb_object_agg(fee_type_id,tong),'{}') FROM (SELECT fee_type_id,sum(amount_vnd) tong "
                                      f"FROM sokhach.trip_fee_line WHERE {cot}={ma} AND voided_by_event IS NULL GROUP BY 1) x"))
            ngay = pg.value(f"SELECT event_date||'/'||debt_month FROM sokhach.v_trip_current WHERE id={ma} AND NOT deleted") if loai == "trip" \
                else f"{row['ngay']}/{row['ngay'][:7]}-01"
            if ngay != f"{row['ngay']}/{row['ngay'][:7]}-01":
                sai.append(f"DB: ngày/tháng nợ {hang} là {ngay or 'không thấy'}, phải là {row['ngay']}")
            if (int(gia) if gia else None) != row["gia"]:
                sai.append(f"DB: giá {hang} là {gia or 'trống'}, phải là {row['gia']}")
            if {int(k): int(v) for k, v in phi.items()} != row["phi"]:
                sai.append(f"DB: phụ phí {hang} là {phi}, phải là {row['phi']}")
            tien = pg.value(f"SELECT amount_vnd FROM sokhach.v_charge_computed WHERE trip_id={ma}") if loai == "trip" else pg.value(
                f"SELECT (sokhach._legacy_current({ma})->>'counted_vnd')::bigint + coalesce((SELECT vat_vnd FROM sokhach.v_charge_computed WHERE legacy_row_id={ma}),0)")
            if (int(tien) if tien else None) != self.thanh_tien(hang):
                sai.append(f"DB: Thành tiền {hang} là {tien or 'trống'}, phải là {self.thanh_tien(hang)}")
        no = pg.value(f"SELECT end_of_month_vnd FROM sokhach.v_month_chain WHERE customer_id={self.id} AND debt_month='{THANG}'")
        if int(no or 0) != self.no():
            sai.append(f"DB: nợ cuối tháng {no}, phải là {self.no()}")
        chia = json.loads(pg.value("SELECT jsonb_object_agg(k,vnd) FROM (SELECT CASE l.kind WHEN 'advance' THEN 'dư' ELSE to_char(l.debt_month,'YYYY-MM') END k,"
                                   "sum(l.amount_vnd) vnd FROM sokhach.receipt_line l JOIN sokhach.receipt r ON r.id=l.receipt_id "
                                   f"WHERE r.customer_id={self.id} AND l.superseded_by_event IS NULL GROUP BY 1) x"))
        if chia != self.chia_phieu():
            sai.append(f"DB: phiếu thu chia {chia}, phải là {self.chia_phieu()}")
        try:
            assert_allocations(pg, self.id)
        except HarnessError as exc:
            sai.append(f"DB: {exc}")
        return sai

    def sai_lich_su(self) -> list[str]:
        """Mỗi số đã vào sổ có đúng một sự kiện, của đúng người, số trước → sau đúng; không sự kiện nào thừa; bản sổ tăng đúng số lệnh."""
        rows = json.loads(self.pg.value("SELECT coalesce(jsonb_agg(jsonb_build_array(kind,actor,\"before\",\"after\") ORDER BY id),'[]') FROM sokhach.event "
                                        f"WHERE customer_id={self.id} AND id>{self.moc} AND kind<>'reallocation'"))
        sai, thay = [], []
        for kind, actor, before, after in rows:   # việc ben_ngoai làm bằng tên máy, không qua trang nên chỉ so loại việc
            thay += [(actor, *viec) for viec in ([(kind, "?", None, None)] if actor == "harness" else _doi(kind, before, after))]
        so = lambda ds: sorted(ds, key=repr)  # noqa: E731
        if so(thay) != so(self.su_kien):
            thieu, thua = list(self.su_kien), []
            for item in thay:
                if item in thieu:
                    thieu.remove(item)
                else:
                    thua.append(item)
            sai.append(f"Lịch sử: thiếu {thieu}, thừa {thua}")
        if version(self.pg, self.id) != self.ban + len(self.su_kien):
            sai.append(f"Bản sổ tăng {version(self.pg, self.id) - self.ban}, phải đúng {len(self.su_kien)}")
        return sai

    def sai_man(self, man: dict, luc: str) -> list[str]:
        sai, neo = [], str(self.loai["Neo"])
        for hang, row in self.hang.items():
            thay = man["hang"].get(hang)
            if row["ngay"][:7] != man["xem"]:   # đổi sang tháng khác thì trang đi theo chuyến
                if thay is not None:
                    sai.append(f"Màn {luc}: {hang} của tháng {row['ngay'][:7]} mà hiện ở bảng tháng {man['xem']}")
                continue
            if thay is None:
                sai.append(f"Màn {luc}: không có hàng {hang}")
                continue
            if self.cot_rieng and man["xem"] == THANG[:7] and neo not in thay["phi"]:   # dòng sổ gốc có khoản Neo nên cột này luôn phải hiện ở tháng 12
                sai.append(f"Màn {luc}: mất cột Neo ở {hang}")
            for ten, co, phai in (("giá", thay["gia"], row["gia"]), ("Thành tiền", thay["thanhTien"], self.thanh_tien(hang)),
                                  *((f"phí {k}", v, row["phi"].get(int(k))) for k, v in thay["phi"].items() if k.isdigit()),
                                  ("ô Khác", thay["khac"], sum(v for k, v in row["phi"].items() if str(k) not in thay["phi"]) or None)):
                if co != ("" if phai is None else str(phai)):
                    sai.append(f"Màn {luc}: {ten} {hang} là {co or 'trống'}, phải là {phai}")
        if man["thang"] != str(self.phat_sinh(man["xem"])):
            sai.append(f"Màn {luc}: tổng tháng {man['thang']}, phải là {self.phat_sinh(man['xem'])}")
        if man["tongNo"] != str(self.no()):
            sai.append(f"Màn {luc}: tổng còn nợ {man['tongNo']}, phải là {self.no()}")
        return sai


def _nguoi(may: str) -> str:
    return f"dev:{NGUOI[may]}"


def _so(value) -> int | None:
    return None if value is None else int(value)


def _doi(kind: str, before: dict, after: dict) -> list[tuple]:
    """Sự kiện Lịch sử → (hàng, ô, trước, sau). Loại lạ hay hình lạ thì giữ nguyên để lộ ra là thừa."""
    if kind == "price_edit":
        return [(f"trip-{after['price']['trip_id']}", "gia", _so(before["price"]["unit_price_vnd"]), _so(after["price"]["unit_price_vnd"]))]
    if kind == "trip_edit" and after["trip"]["field"] == "event_date":
        return [(f"trip-{after['trip']['id']}", "ngay", before["trip"]["value"], after["trip"]["value"])]
    if kind == "legacy_edit":
        cu, moi = before["legacy"], after["legacy"]
        return [(f"legacy-{moi['legacy_row_id']}", "gia", _so(cu.get("unit_price_vnd")), _so(moi.get("unit_price_vnd")))]
    if kind in ("set_trip_fee_type", "add_trip_fees", "replace_trip_fee", "void_trip_fee", "rewrite_trip_fees"):
        ra = []
        for cu, moi in zip(before["targets"], after["targets"], strict=True):
            hang = f"trip-{moi['trip_id']}" if moi.get("trip_id") else f"legacy-{moi['legacy_row_id']}"
            tong = [{}, {}]
            for n, ben in enumerate((cu, moi)):
                for line in ben["fee_lines"]:
                    tong[n][int(line["fee_type_id"])] = tong[n].get(int(line["fee_type_id"]), 0) + int(line["amount_vnd"])
            ra += [(hang, str(k), tong[0].get(k), tong[1].get(k)) for k in sorted({*tong[0], *tong[1]}) if tong[0].get(k) != tong[1].get(k)]
        return ra
    return [(kind, "?", None, None)]


# ---- Trang ----
class Tay:
    """Tiến trình Node giữ trình duyệt; mỗi lệnh một dòng JSON đi, một dòng về."""

    def __init__(self) -> None:
        self.proc = subprocess.Popen(["node", str(ROOT / "scripts" / "nhap-lieu-trang-that.js")], cwd=ROOT, text=True, encoding="utf-8",
                                     stdin=subprocess.PIPE, stdout=subprocess.PIPE)

    def __call__(self, lenh: str, may: str = "A", **tham_so) -> dict:
        assert self.proc.stdin is not None and self.proc.stdout is not None
        self.proc.stdin.write(json.dumps({"lenh": lenh, "may": may, **tham_so}) + "\n")
        self.proc.stdin.flush()
        line = self.proc.stdout.readline()
        require(bool(line), "tiến trình trình duyệt đã dừng")
        ket = json.loads(line)
        require("ok" in ket, f"trang, lệnh {lenh}: {ket.get('loi')}")
        return ket["ok"]

    def dong(self) -> None:
        assert self.proc.stdin is not None
        self.proc.stdin.close()
        try:
            self.proc.wait(timeout=20)
        except subprocess.TimeoutExpired:
            self.proc.kill()


NGUOI = {"A": "nhap-a@fake.test", "B": "nhap-b@fake.test"}


@contextmanager
def may_chu(pg: Pg, vai: str):
    """API thật, mỗi người một cổng (chế độ dev chỉ có một người mỗi máy chủ); chung bộ nhớ đọc và người đang xem như một tiến trình thật."""
    pg.sql("CREATE ROLE v7_app LOGIN IN ROLE sokhach_app")
    db, servers, goc = Psql(pg.name, DATABASE, vai), [], {}
    try:
        for ten, nguoi in NGUOI.items():
            handler = type(f"Handler{ten}", (api.Handler,), {"runner": db, "default_actor": nguoi, "dev_actor_mode": True})
            server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
            handler.port = server.server_address[1]
            threading.Thread(target=server.serve_forever, daemon=True).start()
            servers.append(server)
            goc[ten] = f"http://127.0.0.1:{handler.port}"
        yield goc
    finally:
        for server in servers:
            server.shutdown()
            server.server_close()


class Ca:
    """Những gì một ca cần: sổ mới, máy A (và B khi ca mở), và phép so cuối ca."""

    def __init__(self, pg: Pg, tay: Tay, goc: dict[str, str]):
        self.pg, self.tay, self.goc = pg, tay, goc
        self.so: So = So(pg)
        self.lenh: dict[str, list[dict]] = {"A": [], "B": []}
        self.sai: list[str] = []   # thấy sai giữa ca: giữ lại kể cả khi bước sau không làm tiếp được
        self.da_mo: set[str] = set()
        self.ca_so: set[str] = set()   # lệnh ca này cố ý thử theo luật so cả sổ (specs/so-khach-loi-nhap.md mục 4 điểm 10, 11): không có saw
        self.mo("A")

    def mo(self, may: str, thang: str = THANG[:7]) -> None:
        self.tay("mo", may, goc=self.goc[may], so=self.so.id, thang=thang)
        if may not in self.da_mo:   # máy dùng lại từ ca trước: lệnh ca đó gửi muộn không được đếm vào ca này
            self.da_mo.add(may)
            self.tay("lenh", may)

    def so_khac(self, **kieu) -> None:
        """Đổi sang một sổ giả kiểu khác (tham số của So) trước khi ca bắt đầu gõ."""
        self.so = So(self.pg, **kieu)
        self.mo("A")

    def go(self, chuoi: list[dict], may: str = "A", nhip: int = 0) -> None:
        self.tay("go", may, chuoi=chuoi, nhip=nhip)

    def gui(self, may: str = "A") -> list[dict]:
        ket = self.tay("lenh", may)
        require(not ket["loiJs"], f"lỗi JS trên trang: {ket['loiJs']}")
        self.lenh[may] += ket["lenh"]
        return ket["lenh"]

    def con_lai(self) -> list[str]:
        """Sau mọi ca, kể cả ca không gọi xong(): trang không có lỗi JS, và mọi lệnh ở đường mới mang số đã thấy."""
        for may in sorted(self.da_mo):
            self.gui(may)
        return [f"lệnh {x['duong']} không có số đã thấy (saw)" for may in self.lenh.values() for x in may
                if "saw" not in x["than"] and x["duong"] not in self.ca_so]

    def xong(self, *mays: str) -> list[str]:
        """Máy đã yên: so màn, DB, Lịch sử; tải lại rồi so cả ba lần nữa (mở lại trang không được ghi thêm gì)."""
        sai = []
        for may in mays or ("A",):
            self.tay("yen", may)
            thay = self.so.sai_man(self.tay("man", may), f"{may} vừa yên")
            # Máy thứ hai chỉ đang xem: việc của người kia tới bằng tin đẩy, không kịp ngay lúc này. Chờ có hạn; máy vừa gõ thì không được chờ.
            han = time.monotonic() + 15
            while thay and may != (mays or ("A",))[0] and time.monotonic() < han:
                time.sleep(0.3)
                thay = self.so.sai_man(self.tay("man", may), f"{may} sau 15 giây")
            sai += thay
            self.gui(may)
        sai += self.so.sai_db() + self.so.sai_lich_su()
        for may in mays or ("A",):
            self.mo(may)
            self.tay("yen", may)
            sai += self.so.sai_man(self.tay("man", may), f"{may} sau khi tải lại")
            if them := self.gui(may):
                sai.append(f"Trang {may} tự gửi lệnh lúc mở lại: {them}")
        return sai + [f"Sau khi tải lại, {x}" for x in self.so.sai_db() + self.so.sai_lich_su() if x not in sai]


# ---- Các ca. Mỗi ca ghi "Đỏ khi": lỗi mà ca đó bắt. ----
def go_gia(ca: Ca) -> list[str]:
    """Đỏ khi: gõ nhanh cột giá làm một số vào nhầm chuyến, mất, ghi hai lần, hoặc Thành tiền/nợ/Lịch sử không theo."""
    hang = [f"trip-{i}" for i in ca.so.chuyen]
    gia = [3_100_007 + 10_001 * n for n in range(len(hang))]   # số lẻ để VAT phải làm tròn
    ca.go([{"bam": o_gia(hang[0])}, *go_cot(gia)])
    for h, so in zip(hang, gia, strict=True):
        ca.so.dat(h, "gia", so)
    return ca.xong()


def go_phi(ca: Ca) -> list[str]:
    """Đỏ khi: số gõ nhanh ở cột phí vào nhầm chuyến hay nhầm loại, hoặc đổi một khoản có sẵn thành cộng thêm."""
    loai, hang = ca.so.loai["Neo"], [f"trip-{i}" for i in ca.so.chuyen[3:]]
    ca.go([{"bam": o_phi(hang[0], loai)}, *go_cot([120_000, 130_000, 140_000])])
    for h, so in zip(hang, (120_000, 130_000, 140_000), strict=True):
        ca.so.dat(h, loai, so)
    ca.tay("yen")
    ca.go([{"bam": o_phi(hang[1], loai)}, *go_cot([99_000])])
    ca.so.dat(hang[1], loai, 99_000)
    return ca.xong()


def gia_co_phi(ca: Ca) -> list[str]:
    """Đỏ khi: đặt giá ở chuyến đã có phụ phí mà máy chủ từ chối vì lệnh không mang phí đang có, hay khoản phí mất theo lệnh giá."""
    hang, loai = f"trip-{ca.so.chuyen[3]}", ca.so.loai["Neo"]
    ca.go([{"bam": o_phi(hang, loai)}, *go_cot([120_000]), {"bam": o_gia(hang)}, *go_cot([4_750_000])])
    ca.so.dat(hang, loai, 120_000)
    ca.so.dat(hang, "gia", 4_750_000)
    return ca.xong()


def bam_ra_ngoai(ca: Ca) -> list[str]:
    """Đỏ khi: gõ xong số rồi bấm ra chỗ khác thay vì Enter mà số mất, không ai báo."""
    hang, loai = f"trip-{ca.so.chuyen[0]}", ca.so.loai["Neo"]
    ca.go([{"bam": o_gia(hang)}, {"chu": "3900000"}, {"bam": ".book-head"}])
    ca.tay("yen")
    ca.go([{"bam": o_phi(f"trip-{ca.so.chuyen[4]}", loai)}, {"chu": "170000"}, {"bam": ".book-head"}])
    ca.so.dat(hang, "gia", 3_900_000)
    ca.so.dat(f"trip-{ca.so.chuyen[4]}", loai, 170_000)
    return ca.xong()


def mang_cham(ca: Ca) -> list[str]:
    """Đỏ khi: trả lời về chậm, sổ vẽ lại giữa lúc gõ mà số đang gõ bị cắt, sang chuyến khác hay mất."""
    hang = [f"trip-{i}" for i in ca.so.chuyen]
    gia = [4_200_000 + 10_000 * n for n in range(len(hang))]
    ca.tay("mang", kieu=[{"kieu": "cham", "ms": 700}] * len(hang))
    ca.go([{"bam": o_gia(hang[0])}, *go_cot(gia)], nhip=60)
    for h, so in zip(hang, gia, strict=True):
        ca.so.dat(h, "gia", so)
    return ca.xong()


def mat_tra_loi(ca: Ca) -> list[str]:
    """Đỏ khi: máy chủ đã ghi mà trả lời mất, bấm Thử lại ghi thêm lần nữa; hoặc các số gõ sau bị mất."""
    hang = [f"trip-{i}" for i in ca.so.chuyen[:3]]
    ca.tay("mang", kieu=[{"kieu": "thuong"}, {"kieu": "mat-tra-loi"}])
    ca.go([{"bam": o_gia(hang[0])}, *go_cot([5_100_000, 5_200_000, 5_300_000])])
    ca.tay("cho", chu="Thử lại")
    truoc = ca.gui()
    require([x["than"].get("unit_price_vnd") for x in truoc] == ["5100000", "5200000"], f"gửi tiếp khi chưa biết kết quả: {truoc}")
    ca.go([{"bam": 'button:has-text("Thử lại")'}])
    for h, so in zip(hang, (5_100_000, 5_200_000, 5_300_000), strict=True):
        ca.so.dat(h, "gia", so)
    sai = ca.xong()
    lai = ca.lenh["A"][2]
    if lai["than"] != truoc[1]["than"]:
        sai.append("lệnh gửi lại khác thân hay khác khóa với lệnh mất trả lời")
    return sai


def dong_goc(ca: Ca) -> list[str]:
    """Đỏ khi: dòng sổ gốc đổi giá mà Thành tiền (gồm VAT) hay nợ không theo, hoặc mất khoản phí chép từ Sheet."""
    hang = f"legacy-{ca.so.goc}"
    ca.go([{"bam": o_gia(hang)}, *go_cot([4_400_000])])
    ca.so.dat(hang, "gia", 4_400_000)
    return ca.xong()


def dong_nghiep_o_khac(ca: Ca) -> list[str]:
    """Đỏ khi: đồng nghiệp sửa ô khác, sổ vẽ lại giữa lúc mình gõ, mà số của mình đi lạc; hoặc ai đó đè lên ai."""
    a, b = [f"trip-{i}" for i in ca.so.chuyen[:3]], f"trip-{ca.so.chuyen[5]}"
    ca.mo("B")
    ca.go([{"bam": o_gia(a[0])}, {"chu": "61"}])
    ca.go([{"bam": o_gia(b)}, *go_cot([6_900_000])], may="B")
    ca.tay("yen", "B")
    ca.so.dat(b, "gia", 6_900_000, "B")
    ca.go([{"cho": 1500}, {"chu": "00000"}, {"phim": "Enter"}, *go_cot([6_200_000, 6_300_000])])
    for h, so in zip(a, (6_100_000, 6_200_000, 6_300_000), strict=True):
        ca.so.dat(h, "gia", so)
    return ca.xong("A", "B")


def dong_goc_nhanh(ca: Ca) -> list[str]:
    """Đỏ khi: giá rồi phí gõ liền trên cùng dòng sổ gốc, lệnh sau mang Thành tiền cũ nên bị từ chối vô cớ hay tính sai."""
    hang, loai = f"legacy-{ca.so.goc}", ca.so.loai["Neo"]
    ca.tay("mang", kieu=[{"kieu": "cham", "ms": 500}] * 2)
    ca.go([{"bam": o_gia(hang)}, {"chu": "4500000"}, {"phim": "Tab"}, {"chu": "260000"}, {"phim": "Enter"}])
    ca.so.dat(hang, "gia", 4_500_000)
    ca.so.dat(hang, loai, 260_000)
    return ca.xong()


# ---- Chỉ lõi mới: quyết định (11), (12) của NHAP-LIEU-01. Đường đang chạy dừng cả hàng đợi nên các ca này đỏ ở đó. ----
def _con_nguyen(ca: Ca, b_ghi: int, *cau: str) -> None:
    """Số chưa vào sổ không được biến mất hay tự gửi đi: qua một lần đồng nghiệp ghi ô khác làm bảng vẽ lại, qua việc xem tháng khác rồi
    quay về, và đóng tab thì trang phải hỏi. `cau` là những gì người dùng phải còn thấy."""
    ca.gui()
    hang = f"trip-{ca.so.chuyen[b_ghi]}"
    ca.go([{"bam": o_gia(hang)}, *go_cot([5_123_000])], may="B")
    ca.tay("yen", "B")
    ca.so.dat(hang, "gia", 5_123_000, "B")
    ca.tay("cho", chu="5.123.000")
    ca.tay("yen")
    ca.sai += [f"sau khi đồng nghiệp ghi ô khác: {x}" for x in thay(ca, *cau)]
    ca.go([{"bam": '.month-chip[data-month="2026-11"]'}, {"doi": '.month-chip[data-month="2026-11"][aria-current]'},
           {"bam": '.month-chip[data-month="2026-12"]'}, {"doi": o_gia(hang)}])
    ca.tay("yen")
    ca.sai += [f"sau khi xem tháng khác rồi quay về: {x}" for x in thay(ca, *cau)]
    if gui := ca.gui():
        ca.sai.append(f"số đang dừng tự gửi đi: {gui}")
    if not ca.tay("roiTrang"):
        ca.sai.append("đóng tab lúc còn số chưa lưu mà trang không hỏi")


def xung_dot(ca: Ca) -> list[str]:
    """Đỏ khi: số đồng nghiệp bị đè; ô khác không được lưu đúng một lần; số của mình mất hay tự gửi lại; việc ở ô khác làm mất
    cảnh báo; hoặc "Ghi số của tôi" không so lại với số đồng nghiệp đang hiện."""
    ca.mo("B")

    def b_go(hang: str) -> None:
        ca.go([{"bam": o_gia(hang)}, *go_cot([6_666_000])], may="B")
        ca.tay("yen", "B")
        ca.so.dat(hang, "gia", 6_666_000, "B")

    hang = dang_go(ca, b_go)
    ca.tay("yen")
    ca.sai += ca.so.sai_db() + thay(ca, "7.200.000", "6.666.000", "chưa lưu", "Ghi số của tôi", "Giữ số đang có")
    gui = [x for x in ca.gui() if x["than"].get("unit_price_vnd") == "7200000"]
    if [(x["ma"], x["than"].get("saw", {}).get("state")) for x in gui] != [(409, "null")]:
        ca.sai.append(f"lệnh ở ô xung đột phải gửi đúng một lần, so với ô trống lúc bắt đầu gõ: {gui}")
    # Việc khác về sau (của đồng nghiệp và của mình) không được xóa cảnh báo hay làm số tự gửi lại.
    ca.go([{"bam": o_gia(f"trip-{ca.so.chuyen[4]}")}, *go_cot([5_550_000])], may="B")
    ca.so.dat(f"trip-{ca.so.chuyen[4]}", "gia", 5_550_000, "B")
    ca.go([{"bam": o_gia(f"trip-{ca.so.chuyen[3]}")}, *go_cot([4_440_000])])
    ca.so.dat(f"trip-{ca.so.chuyen[3]}", "gia", 4_440_000)
    ca.tay("yen", "B")
    ca.tay("yen")
    ca.sai += ca.so.sai_db() + thay(ca, "7.200.000", "6.666.000", "chưa lưu")
    _con_nguyen(ca, 5, "7.200.000", "6.666.000", "chưa lưu", "Ghi số của tôi")
    ca.go([{"bam": 'button:has-text("Ghi số của tôi")'}])
    ca.so.dat(hang[1], "gia", 7_200_000)
    return ca.xong("A", "B")


def _ve_khay(ca: Ca, *ben_ngoai) -> list[str]:
    name, kind, *args = ben_ngoai
    dang_go(ca, lambda hang: ca.so.ben_ngoai(hang, name, kind, hang.partition("-")[2], *args))
    ca.tay("yen")
    ca.sai += ca.so.sai_db() + thay(ca, "Chưa vào ô nào", "7.200.000")
    ca.mo("B")
    _con_nguyen(ca, 5, "Chưa vào ô nào", "7.200.000")
    dich = f"trip-{ca.so.chuyen[3]}"
    ca.go([{"bam": o_gia(dich)}, {"bam": 'button:has-text("7.200.000")'}, {"phim": "Enter"}])
    ca.so.dat(dich, "gia", 7_200_000)
    return ca.xong()


def chuyen_bi_xoa(ca: Ca) -> list[str]:
    """Đỏ khi: chuyến bị xóa lúc đang gõ mà số mất, nhảy sang chuyến kế, làm các số khác dừng, hoặc không chọn lại ô được."""
    return _ve_khay(ca, "delete_trip", "trip_delete")


def chuyen_sang_thang(ca: Ca) -> list[str]:
    """Đỏ khi: như trên, với chuyến vừa bị chuyển sang tháng khác: số gõ ở tháng cũ không được vào tháng mới."""
    return _ve_khay(ca, "edit_trip_info", "trip_edit", "event_date", "2026-11-05")


def mat_quyen(ca: Ca) -> list[str]:
    """Đỏ khi: mất quyền giữa chừng mà trang gửi tiếp các số sau, mất số nào, hoặc Gửi tiếp ghi sai chỗ hay ghi hai lần."""
    hang = [f"trip-{i}" for i in ca.so.chuyen[:3]]
    ca.tay("mang", kieu=[{"kieu": "thuong"}, {"kieu": "tu-choi", "ma": 403, "loi": "LOGIN_NOT_ALLOWED"}])
    ca.go([{"bam": o_gia(hang[0])}, *go_cot([8_100_000, 8_200_000, 8_300_000])])
    ca.tay("yen")
    ca.sai += thay(ca, "Gửi tiếp", "chưa lưu")
    if [x["ma"] for x in ca.gui()] != [200, 403]:
        ca.sai.append(f"phải dừng sau lệnh bị từ chối: {ca.lenh['A']}")
    ca.mo("B")
    _con_nguyen(ca, 5, "Gửi tiếp", "chưa lưu", "8.200.000", "8.300.000")
    ca.go([{"bam": 'button:has-text("Gửi tiếp")'}])
    for h, so in zip(hang, (8_100_000, 8_200_000, 8_300_000), strict=True):
        ca.so.dat(h, "gia", so)
    return ca.xong()


def tu_choi_khac(ca: Ca) -> list[str]:
    """Đỏ khi: máy chủ từ chối một số vì lý do khác (không phải đồng nghiệp đổi ô) mà số đó biến mất không dấu vết, kéo các số khác dừng theo,
    tự gửi lại, hay gõ lại đúng ô mà vẫn còn báo chưa lưu."""
    hang = [f"trip-{i}" for i in ca.so.chuyen[:3]]
    ca.tay("mang", kieu=[{"kieu": "thuong"}, {"kieu": "tu-choi", "ma": 422, "loi": "INVALID_COMMAND"}])
    ca.go([{"bam": o_gia(hang[0])}, *go_cot([8_100_000, 8_200_000, 8_300_000])])
    ca.tay("yen")
    for h, so in ((hang[0], 8_100_000), (hang[2], 8_300_000)):
        ca.so.dat(h, "gia", so)
    if [x["ma"] for x in ca.gui()] != [200, 422, 200]:
        ca.sai.append(f"chỉ số bị từ chối được dừng: {ca.lenh['A']}")
    ca.sai += ca.so.sai_db() + thay(ca, "chưa lưu", "8.200.000")
    ca.mo("B")
    _con_nguyen(ca, 5, "chưa lưu", "8.200.000")
    ca.go([{"bam": o_gia(hang[1])}, *go_cot([8_250_000])])
    ca.so.dat(hang[1], "gia", 8_250_000)
    ca.tay("yen")
    if "chưa lưu" in ca.tay("man")["chu"]:
        ca.sai.append("đã lưu lại mà màn còn báo chưa lưu")
    return ca.xong()


def doc_chua_ve(ca: Ca) -> list[str]:
    """Đỏ khi: trang đã đọc số mới của đồng nghiệp nhưng chưa vẽ (đang có ô mở), người dùng gõ ngay vào ô đó, và số đồng nghiệp bị đè vì trang
    khai là người dùng đã thấy nó."""
    hang = [f"trip-{i}" for i in ca.so.chuyen[:3]]
    ca.mo("B")
    # Ô đang mở thì trang không đọc sổ ở nền; chỉ lệnh của chính mình vừa xong mới đọc lại. Nên lệnh đầu về chậm, đồng nghiệp ghi trong lúc đó.
    ca.tay("mang", kieu=[{"kieu": "cham", "ms": 4000}])
    ca.go([{"bam": o_gia(hang[0])}, *go_cot([7_100_000]), {"chu": "72"}])
    ca.so.dat(hang[0], "gia", 7_100_000)
    ca.go([{"bam": o_gia(hang[2])}, *go_cot([6_666_000])], may="B")
    ca.tay("yen", "B")
    ca.so.dat(hang[2], "gia", 6_666_000, "B")
    ca.go([{"cho": 5000}, {"chu": "00000"}])
    require(ca.tay("man")["hang"][hang[2]]["gia"] == "", "trang đã vẽ số của đồng nghiệp trong lúc ô đang mở: ca này không còn thử được gì")
    ca.go([{"lien": ["Enter", "7"]}, {"chu": "300000"}, {"phim": "Enter"}])
    ca.so.dat(hang[1], "gia", 7_200_000)
    ca.tay("yen")
    ca.sai += ca.so.sai_db() + thay(ca, "7.300.000", "6.666.000", "chưa lưu", "Giữ số đang có")
    ca.go([{"bam": 'button:has-text("Giữ số đang có")'}])
    return ca.xong("A", "B")


CA = {"go-gia": go_gia, "go-phi": go_phi, "gia-co-phi": gia_co_phi, "bam-ra-ngoai": bam_ra_ngoai, "mang-cham": mang_cham, "mat-tra-loi": mat_tra_loi, "dong-goc": dong_goc,
      "dong-goc-nhanh": dong_goc_nhanh, "dong-nghiep-o-khac": dong_nghiep_o_khac, "xung-dot": xung_dot, "chuyen-bi-xoa": chuyen_bi_xoa, "chuyen-sang-thang": chuyen_sang_thang,
      "mat-quyen": mat_quyen, "tu-choi-khac": tu_choi_khac, "doc-chua-ve": doc_chua_ve, **CA_CANH_BAO, **CA_GIAO_NHAU}


def ca_bo_sot(danh_sach: dict) -> list[str]:
    """Hàm ca (tham số đầu là `ca`) của các file trong danh sách mà không danh sách nào chứa và không hàm nào cùng file gọi: viết ra rồi không bao giờ chạy."""
    def ten_goi(ma) -> set[str]:
        return set(ma.co_names).union(*(ten_goi(x) for x in ma.co_consts if hasattr(x, "co_names")))

    trong = {getattr(ham, "func", ham) for ham in danh_sach.values()}
    sot = []
    for ten_file in {ham.__module__ for ham in trong}:
        cua_file = [h for h in vars(sys.modules[ten_file]).values() if getattr(h, "__module__", None) == ten_file and hasattr(h, "__code__")]
        goi = set().union(*(ten_goi(h.__code__) for h in cua_file))
        sot += [h.__name__ for h in cua_file if h.__code__.co_varnames[:1] == ("ca",) and h not in trong and h.__name__ not in goi]
    return sorted(sot)


def main(ca_cua_file: dict = CA) -> int:
    """`ca_cua_file`: file khác mượn máy chủ và bộ gõ này với bộ ca riêng."""
    for stream in (sys.stdout, sys.stderr):  # Windows chuyển hướng ra file thì mặc định cp1252
        reconfigure = getattr(stream, "reconfigure", None)
        if reconfigure:
            reconfigure(encoding="utf-8", errors="backslashreplace")
    ap = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    ap.add_argument("--ca", help="chỉ các ca này, cách nhau bằng dấu phẩy")
    ap.add_argument("--vai", default="v7_app", help="role của API; chỉ đổi khi thử trên PostgreSQL 17, bản này từ chối trigger hoãn của v7_app")
    ap.add_argument("--report", type=Path, help="ghi báo cáo JSON")
    ap.add_argument("--anh", type=Path, help="thư mục lưu ảnh màn của ca đỏ")
    args = ap.parse_args()
    if sot := ca_bo_sot(ca_cua_file):
        ap.error(f"hàm ca không nằm trong danh sách nào: {', '.join(sot)}")
    chon = args.ca.split(",") if args.ca else list(ca_cua_file)
    if la := [ten for ten in chon if ten not in ca_cua_file]:
        ap.error(f"không có ca {la}; các ca: {', '.join(ca_cua_file)}")
    report: dict = {"image": IMAGE, "vai": args.vai, "ca": {}, "result": "fail", "cleanup": "not_started"}
    started = time.monotonic()
    try:
        with disposable_database(report) as pg, may_chu(pg, args.vai) as goc:
            tay = Tay()
            try:
                for ten in chon:
                    luc = time.monotonic()
                    ca = Ca(pg, tay, goc)
                    try:
                        sai = ca_cua_file[ten](ca) + ca.con_lai()
                    except (HarnessError, KeyError, IndexError) as exc:   # trang không làm như ca mong đợi: ca này đỏ, ca sau vẫn chạy
                        sai = [f"{type(exc).__name__}: {str(exc)[-1500:]}"]
                    sai = ca.sai + sai
                    if sai and args.anh:
                        args.anh.mkdir(parents=True, exist_ok=True)
                        tay("anh", file=str((args.anh / f"{ten}.png").resolve()))
                    report["ca"][ten] = {"sai": sai, "giay": round(time.monotonic() - luc, 1)}
                    print(f"{'HỎNG' if sai else 'ĐẠT '} {ten} ({report['ca'][ten]['giay']} giây)", *(f"     - {x}" for x in sai), sep="\n", file=sys.stderr, flush=True)
            finally:
                tay.dong()
        if all(not ca["sai"] for ca in report["ca"].values()):
            report["result"] = "pass"
    except (HarnessError, OSError, ValueError, KeyError) as exc:
        report["error"] = f"{type(exc).__name__}: {str(exc)[-3000:]}"
    report["seconds"] = round(time.monotonic() - started, 1)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return int(report["result"] != "pass" or report["cleanup"] != "verified_and_removed")


if __name__ == "__main__":
    sys.exit(main())
