#!/usr/bin/env python3
"""Bốn cửa của lệnh không qua lõi (chu, doiLoai, xoaNhieu, themNhieu) với API thật và PostgreSQL thật (NHAP-LIEU-01 chặng 6).

Mỗi ca: cửa dựng lệnh, api.js gửi đúng đường trang đang dùng, trả lời bị mất, bấm "Thử lại". So dòng đã lưu (chỉ đúng chỗ đó đổi), Lịch sử
(ai, trước → sau), bản sổ tăng đúng một. Sau đó phá từng cửa trong bản chép tạm: ca phải đỏ. Dữ liệu bịa.

    uv run --python 3.14 python cong-no-web-handoff/tools/test_pg_v7_loi_gui_cua.py
    … --ca chu-chuyen,doi-loai        … --khong-pha   bỏ lượt phá        … --vai postgres   khi thử trên PostgreSQL 17
"""

from __future__ import annotations

import argparse
import contextlib
import io
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "cong-no-web-handoff" / "web"))  # tools dùng được tầng web, không có chiều ngược lại
sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_pg_v7_nhap_lieu as nhap_lieu  # noqa: E402
from pg_v7_harness import HarnessError, Pg, disposable_database, require, version  # noqa: E402
from pg_v7_loi_gui_so import NGUOI, THANG, Cau  # noqa: E402
from test_pg_v7_loi_gui_so import So  # noqa: E402

Khoan = tuple[str, int, int, str | None]   # (hàng, loại, số, ghi chú)


def chup(so: So) -> dict:
    """Mọi thứ một lệnh có thể đụng: ô của từng chuyến và dòng sổ gốc, mọi khoản còn hiệu lực, mốc Lịch sử và bản sổ."""
    c = so.id
    return json.loads(so.pg.value(
        "SELECT jsonb_build_object("
        "'o',(SELECT jsonb_object_agg(k,v) FROM ("
        f" SELECT 'trip-'||t.id AS k, to_jsonb(t) AS v FROM sokhach.v_trip_current t WHERE t.customer_id={c}"
        f" UNION ALL SELECT 'legacy-'||l.id, sokhach._legacy_current(l.id) FROM sokhach.legacy_row l WHERE l.customer_id={c} AND l.kind='trip') q),"
        "'khoan',(SELECT coalesce(jsonb_agg(jsonb_build_array(coalesce('trip-'||trip_id,'legacy-'||legacy_row_id),fee_type_id,amount_vnd,note)),'[]')"
        f" FROM sokhach.trip_fee_line WHERE customer_id={c} AND voided_by_event IS NULL),"
        f"'moc',(SELECT coalesce(max(id),0) FROM sokhach.event WHERE customer_id={c}),'ban',(SELECT version FROM sokhach.customer WHERE id={c}))"))


def khoan_db(so: So, hang: str) -> list[dict]:
    """Các khoản đang có ở một dòng, theo thứ tự ghi, đúng hình trang đưa cho cửa."""
    ten = "trip_id" if hang.startswith("trip") else "legacy_row_id"
    return json.loads(so.pg.value("SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'fee_type_id',fee_type_id,'amount_vnd',amount_vnd::text,'note',note) "
                                  f"ORDER BY id),'[]') FROM sokhach.trip_fee_line WHERE {ten}={int(hang.partition('-')[2])} AND voided_by_event IS NULL"))


def doi_o(truoc: dict, sau: dict) -> set[tuple]:
    """Sửa dòng sổ gốc là ghi một bản mới, nên mã bản và sự kiện tạo nó đổi theo; đó không phải ô."""
    return {(hang, cot, truoc["o"][hang].get(cot), sau["o"][hang].get(cot)) for hang in truoc["o"] for cot in truoc["o"][hang]
            if truoc["o"][hang].get(cot) != sau["o"][hang].get(cot) and not (hang.startswith("legacy") and cot in ("id", "created_by_event"))}


def bot_them(truoc: list, sau: list) -> tuple[list, list]:
    a, b = Counter(map(tuple, truoc)), Counter(map(tuple, sau))
    return sorted((a - b).elements(), key=repr), sorted((b - a).elements(), key=repr)


def khoan_su_kien(ben: dict) -> list:
    return [(f"trip-{t['trip_id']}" if t.get("trip_id") else f"legacy-{t['legacy_row_id']}", int(x["fee_type_id"]), int(x["amount_vnd"]), x.get("note"))
            for t in ben["targets"] for x in t["fee_lines"]]


class Ca:
    def __init__(self, so: So, cau: Cau, goc: dict[str, str]):
        self.so, self.cau, self.goc, self.sai = so, cau, goc, []

    def gui(self, cua: str, doi: list, nen: bool) -> tuple[dict, dict, list]:
        """Gọi cửa, làm mất trả lời, Thử lại. Trả (trước, sau, sự kiện Lịch sử mới)."""
        # Mở máy sau khi ca đã ghi sẵn các khoản: ghi thẳng xuống DB không xóa bộ nhớ đọc của API.
        self.cau("mo", "A", goc=self.goc["A"], so=self.so.id, thang=THANG)
        truoc = chup(self.so)
        self.cau("cua", "A", cua=cua, doi=doi, nen=nen)
        dau = self.cau("nhin", "A")["ghi"]
        require(dau is not None, f"cửa {cua} không gửi lệnh nào")
        ma = self.cau("tha", "A", kieu="mat-tra-loi")["ma"]
        if ma != 200:
            self.sai.append(f"máy chủ trả {ma} cho {dau['duong']} {dau['than']}")
        giua = version(self.so.pg, self.so.id)
        self.cau("lai", "A")
        lai = self.cau("nhin", "A")["ghi"]
        if ma == 200 and (lai is None or lai["than"] != dau["than"]):
            self.sai.append(f"Thử lại gửi khác thân hay khác khóa: {dau} → {lai}")
        if lai is not None:
            ma = self.cau("tha", "A")["ma"]
            if ma != 200 and not self.sai:
                self.sai.append(f"Thử lại bị trả {ma}")
        sau = chup(self.so)
        xem = self.cau("xem", "A")
        if xem["cho"] or xem["pending"]:
            self.sai.append(f"sau Thử lại còn lệnh chờ: {self.cau('nhin', 'A')}")
        self.sai += [f"lỗi JS: {x}" for x in xem["loiJs"]]
        if (sau["ban"], giua) != (truoc["ban"] + 1, truoc["ban"] + 1):
            self.sai.append(f"bản sổ {truoc['ban']} → {giua} → {sau['ban']}, mỗi lệnh phải tăng đúng một, Thử lại không tăng thêm")
        su = json.loads(self.so.pg.value("SELECT coalesce(jsonb_agg(jsonb_build_array(kind,actor,\"before\",\"after\") ORDER BY id),'[]') FROM sokhach.event "
                                         f"WHERE customer_id={self.so.id} AND id>{truoc['moc']} AND kind<>'reallocation'"))
        if len(su) != 1 or su[0][1] != f"dev:{NGUOI['A']}":
            self.sai.append(f"Lịch sử phải có đúng một sự kiện của người máy A, có {[(x[0], x[1]) for x in su]}")
        return truoc, sau, su

    def o_chu(self, truoc: dict, sau: dict, su: list, loai: str, hang: str, cot: str, cu: str, moi: str) -> None:
        if (doi := doi_o(truoc, sau)) != {(hang, cot, cu, moi)}:
            self.sai.append(f"DB đổi {sorted(doi, key=repr)}, phải chỉ đổi {(hang, cot, cu, moi)}")
        if bot_them(truoc["khoan"], sau["khoan"]) != ([], []):
            self.sai.append("DB: khoản phí đổi theo một ô chữ")
        for kind, _, before, after in su[:1]:
            ten = "trip" if loai == "trip_edit" else "legacy"
            a, b = before.get(ten, {}), after.get(ten, {})
            thay = (kind, a.get("value"), b.get("value")) if ten == "trip" else (kind, a.get(cot), b.get(cot))
            if thay != (loai, cu, moi) or b.get("field") != cot:
                self.sai.append(f"Lịch sử ghi {thay} ở ô {b.get('field')}, phải là {(loai, cu, moi)} ở ô {cot}")

    def phi(self, truoc: dict, sau: dict, su: list, loai: str, bot: list[Khoan], them: list[Khoan]) -> None:
        phai = sorted(bot, key=repr), sorted(them, key=repr)
        if (db := bot_them(truoc["khoan"], sau["khoan"])) != phai:
            self.sai.append(f"DB bớt/thêm {db}, phải là {phai}")
        for kind, _, before, after in su[:1]:
            thay = bot_them(khoan_su_kien(before), khoan_su_kien(after)) if "targets" in before else None
            if (kind, thay) != (loai, phai):
                self.sai.append(f"Lịch sử ghi {kind} bớt/thêm {thay}, phải là {loai} {phai}")


def chu_chuyen(ca: Ca) -> None:
    hang = f"trip-{ca.so.chuyen[3]}"
    ca.o_chu(*ca.gui("chu", [{"kind": "trip", "id": ca.so.chuyen[3]}, "carrier", "FAKE-MOI"], True), "trip_edit", hang, "carrier", "FAKE", "FAKE-MOI")


def chu_dong_goc(ca: Ca) -> None:
    hang = ca.so.o_goc
    ca.o_chu(*ca.gui("chu", [{"kind": "legacy", "id": ca.so.goc}, "destination", "FAKE-C"], True), "legacy_edit", hang, "destination", "FAKE-B", "FAKE-C")


def _ba_khoan(ca: Ca) -> tuple[str, list[dict]]:
    """Ba khoản ghi liền nhau ở một chuyến: đụng nhầm khoản đứng trước là thấy ngay."""
    hang = f"trip-{ca.so.chuyen[3]}"
    for so, ghi_chu in ((110_001, "một"), (120_003, "hai"), (130_007, "ba")):
        ca.so.them_san(hang, ca.so.neo, so, ghi_chu)
    return hang, khoan_db(ca.so, hang)


def doi_loai(ca: Ca) -> None:
    hang, lines = _ba_khoan(ca)
    neo, moi = ca.so.neo, ca.so.loai["Khác"]
    ca.phi(*ca.gui("doiLoai", [lines[1], moi, "125009", "đổi loại"], False), "replace_trip_fee",
           [(hang, neo, 120_003, "hai")], [(hang, moi, 125_009, "đổi loại")])


def xoa_nhieu(ca: Ca) -> None:
    hang, lines = _ba_khoan(ca)
    neo = ca.so.neo
    ca.phi(*ca.gui("xoaNhieu", [lines[1:]], True), "void_trip_fee", [(hang, neo, 120_003, "hai"), (hang, neo, 130_007, "ba")], [])


def them_nhieu(ca: Ca) -> None:
    hai = ca.so.chuyen[3:5]
    loai = ca.so.loai["Khác"]
    ca.phi(*ca.gui("themNhieu", [[{"trip_id": i} for i in hai], loai, "140011", "hai chuyến"], False), "add_trip_fees",
           [], [(f"trip-{i}", loai, 140_011, "hai chuyến") for i in hai])


CA = {"chu-chuyen": chu_chuyen, "chu-dong-goc": chu_dong_goc, "doi-loai": doi_loai, "xoa-nhieu": xoa_nhieu, "them-nhieu": them_nhieu}

# Mỗi dòng phá một cửa trong bản chép tạm: (tên, ca phải đỏ, chỗ sửa, thay bằng).
PHA = [
    ("chu gửi nhầm ô của chuyến", "chu-chuyen", "trip_id: Number(rowId), field, value: text", "trip_id: Number(rowId), field: 'shipper', value: text"),
    ("chu gửi nhầm ô của dòng sổ gốc", "chu-dong-goc", "legacy_row_id: Number(rowId), field, value: text",
     "legacy_row_id: Number(rowId), field: 'origin', value: text"),
    ("doiLoai đổi nhầm khoản đứng trước", "doi-loai", "fee_line_id: line.id, fee_type_id: typeId", "fee_line_id: line.id - 1, fee_type_id: typeId"),
    ("xoaNhieu xóa nhầm khoản đứng trước", "xoa-nhieu", "from + 500).map(line => Number(line.id))", "from + 500).map(line => Number(line.id) - 1)"),
    ("themNhieu bỏ mất dòng thứ hai", "them-nhieu", "return ['feeAdd', { targets, fee_type_id", "return ['feeAdd', { targets: targets.slice(0, 1), fee_type_id"),
]


def mot_ca(pg: Pg, goc: dict[str, str], ten: str, sua: list[dict] | None = None) -> list[str]:
    so, cau = So(pg), Cau(sua)
    try:
        ca = Ca(so, cau, goc)
        try:
            CA[ten](ca)
        except (HarnessError, KeyError, IndexError, TypeError) as exc:
            ca.sai.append(f"{type(exc).__name__}: {str(exc)[-800:]}")
        return ca.sai
    finally:
        cau.dong()


def main() -> int:
    for stream in (sys.stdout, sys.stderr):  # Windows chuyển hướng ra file thì mặc định cp1252
        reconfigure = getattr(stream, "reconfigure", None)
        if reconfigure:
            reconfigure(encoding="utf-8", errors="backslashreplace")
    ap = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    ap.add_argument("--ca", help="chỉ các ca này, cách nhau bằng dấu phẩy")
    ap.add_argument("--khong-pha", action="store_true", help="bỏ lượt phá từng cửa")
    ap.add_argument("--vai", default="v7_app", help="role của API; chỉ đổi khi thử trên PostgreSQL 17")
    args = ap.parse_args()
    chon = args.ca.split(",") if args.ca else list(CA)
    if la := [ten for ten in chon if ten not in CA]:
        ap.error(f"không có ca {la}; các ca: {', '.join(CA)}")
    report: dict = {"result": "fail", "cleanup": "not_started"}
    hong = 0
    nhap_lieu.NGUOI.update(NGUOI)
    try:
        # redirect_stderr: nhật ký từng yêu cầu của máy chủ API không đổ ra màn.
        with disposable_database(report) as pg, nhap_lieu.may_chu(pg, args.vai) as goc, contextlib.redirect_stderr(io.StringIO()):
            for ten in chon:
                sai = mot_ca(pg, goc, ten)
                hong += bool(sai)
                print(f"{'HỎNG' if sai else 'ĐẠT '} {ten}", *(f"     - {x[:600]}" for x in sai[:8]), sep="\n", flush=True)
            for ten, ca_ten, tim, thay in [] if args.khong_pha else PHA:
                if ca_ten not in chon:
                    continue
                sai = mot_ca(pg, goc, ca_ten, [{"file": "so-khach-v7-loi-gui.js", "tim": tim, "thay": thay}])
                bat = [x for x in sai if x.startswith(("DB ", "Lịch sử ghi"))]   # đỏ vì lý do khác thì chưa chứng minh được gì
                hong += not bat
                print(f"{'ĐỎ  ' if bat else 'HỎNG'} phá «{ten}» ({ca_ten})", *(f"     - {x[:300]}" for x in (bat or sai)[:3] or ["ca vẫn đạt"]),
                      sep="\n", flush=True)
        report["result"] = "fail" if hong else "pass"
    except (HarnessError, OSError, ValueError, KeyError) as exc:
        report["error"] = f"{type(exc).__name__}: {str(exc)[-3000:]}"
    print(json.dumps({k: report.get(k) for k in ("result", "cleanup", "error")}, ensure_ascii=False))
    return int(report["result"] != "pass" or report["cleanup"] != "verified_and_removed")


if __name__ == "__main__":
    sys.exit(main())
