"""GĐ 2b (specs/v7-sheet-contract.md): đọc thẳng file booking ra bản chụp cùng dạng CONT_NGUON / CONT_BO. Dữ liệu giả."""

import datetime as dt
import json
import re
import sys
import unittest
import urllib.parse
from pathlib import Path

# Append, not insert: tools/ also has test_pg_v7_grants.py, and discovery must keep loading tests/'s copy.
sys.path.append(str(Path(__file__).parents[1] / "tools"))
import booking_file_source as booking
import webdebit_export_connector as connector

MAPPING = [["Chủ hàng từ BOOKING_DATA", "", "", "", "", "Khách chuẩn trên hao (bạn điền)"], ["Khách A", "", "", "", "", "KHÁCH A"]]
# Tab mới (11/2026): cột như file thật từ 01/2026. Tab 12/2025 lệch một cột và ghi "TEM/VENT".
NEW_HEADER = ["STT", "", "TT", "BK", "GIÁ + NEO +\n ĐIỆN + GHÉP", "BOOKING", "CẢNG ĐẾN", "TÊN TÀU", "ETD", "ETA", "CHECK TEM",
              "MÃ VƯỜN / TEM", "HOLD - NHẢ", "TEMP/VENT", "HÃNG TÀU", "SỐ CONT", "SỐ SEAL", "KHO", "CHỦ HÀNG", "SHIPPER",
              "CONSIGNEE", "NOTIFY", "Ngày đóng hàng", "NHÀ XE", "TEN HANG", "SO LUONG", "BRAND", "ĐƠN GIÁ/DATE HD", "CUS",
              "BẢO HIỂM"]
OLD_HEADER = ["", "", "NOTE TT", "HOLD - NHẢ", " ", "GIÁ + NEO +\n ĐIỆN + GHÉP", "BOOKING", "CẢNG ĐẾN", "TÊN TÀU", "ETD", "ETA",
              "MÃ VƯỜN / TEMP", "DOI CHIEU TEM VOI KHO", "TEM/VENT", "HÃNG TÀU", "SỐ CONT", "SỐ SEAL", "KHO", "CHỦ HÀNG",
              "SHIPPER", "CONSIGNEE", "NOTIFY", "Ngày đóng hàng", "NHÀ XE", "TEN HANG", "SO LUONG", "BRAND", "USD/KG", "CUS",
              "BẢO HIỂM"]
ROAD_HEADER = ["STT", "GIÁ", "NOTE", "CỬA KHẨU", "XE", "MÃ TEM", "DC", "SỐ CONT", "SỐ XE", "SỐ MOOC", "KHO", "CHỦ HÀNG", "SHIPPER",
               "CONSIGNEE", "NOTIFY", "NGÀY ĐÓNG HÀNG", "NGÀY KHỞI HÀNH", "NHÀ XE", "TEN HANG", "SO LUONG", "BRAND",
               "SO HD - INV", "NGÀY HĐ-INV", "CUS"]


def serial(day: str) -> int:
    return (dt.date.fromisoformat(day) - dt.date(1899, 12, 30)).days


class Shown:
    """Ô mà chữ hiển thị khác giá trị gốc, như ô chữ "7/30" Sheet tự hiểu thành ngày."""

    def __init__(self, raw, text):
        self.raw, self.text = raw, text


class Struck:
    """Ô bị gạch ngang (BOOKING-GACH-01); chữ và giá trị gốc như ô bên trong."""

    def __init__(self, cell):
        self.cell = cell


def strike(row, *columns):
    """Gạch ngang mọi ô của dòng, hoặc chỉ các ô ở `columns`."""
    return [Struck(cell) if not columns or index in columns else cell for index, cell in enumerate(row)]


def plain(cell):
    return cell.cell if isinstance(cell, Struck) else cell


def render(values, mode):
    """Lưới như values:batchGet trả: "raw" là giá trị gốc, "shown" là chữ hiển thị (số không định dạng thì hiện như số)."""
    values = [[plain(cell) for cell in row] for row in values]
    if mode == "raw":
        return [[cell.raw if isinstance(cell, Shown) else cell for cell in row] for row in values]
    return [[cell.text if isinstance(cell, Shown) else booking.cell_text(cell) for cell in row] for row in values]


def trip(header, **cells):
    """Một dòng tab tháng theo tên cột: container, owner, date, product, booking, carrier, origin, destination, shipper..."""
    names = {"container": "SỐ CONT", "owner": "CHỦ HÀNG", "date": "Ngày đóng hàng", "product": "TEN HANG", "booking": "BOOKING",
             "carrier": "HÃNG TÀU", "origin": "KHO", "destination": "CẢNG ĐẾN", "shipper": "SHIPPER", "price": "GIÁ + NEO +\n ĐIỆN + GHÉP",
             "temp": "TEMP/VENT" if "TEMP/VENT" in header else "TEM/VENT", "seal": "SỐ SEAL", "truck": "NHÀ XE", "ship": "TÊN TÀU",
             "count": "STT", "consignee": "CONSIGNEE", "etd": "ETD", "eta": "ETA"}
    base = {"carrier": "WH", "origin": "Kho Thử", "destination": "Cảng Thử", "shipper": "Ship Thử", "booking": "bk 01"}
    row = [""] * len(header)
    for key, value in {**base, **cells}.items():
        row[header.index(names[key])] = value
    return row


class Sheets:
    """Opener giả của Sheets API: tên tab, values:batchGet (chữ hiển thị hoặc giá trị gốc), tab ghép khách."""

    def __init__(self, tabs, mapping=MAPPING):
        self.tabs, self.mapping, self.urls = tabs, mapping, []

    def formats(self, ranges):
        """Như spreadsheets.get: theo thứ tự tab của file, cột A không có `startColumn`, ô trống không có `formattedValue`."""
        found = {title: [] for title in self.tabs}
        for item in ranges:
            title, letters, last = re.fullmatch(r"'(.*)'!([A-Z]+)1:[A-Z]+(\d+)", item).groups()
            title, column = title.replace("''", "'"), 0
            for letter in letters:
                column = column * 26 + ord(letter) - 64
            grid, rows = self.tabs[title][:int(last)], []
            for row, shown in zip(grid, render(grid, "shown"), strict=True):
                if column > len(row) or shown[column - 1] == "":
                    rows.append({})
                    continue
                struck = {"strikethrough": isinstance(row[column - 1], Struck)}
                rows.append({"values": [{"formattedValue": shown[column - 1], "effectiveFormat": {"textFormat": struck}}]})
            found[title].append({**({"startColumn": column - 1} if column > 1 else {}), "rowData": rows})
        return [{"properties": {"title": title}, "data": data} for title, data in found.items() if data]

    def __call__(self, request, timeout):
        self.urls.append(request.full_url)
        assert request.get_header("Authorization") == "Bearer token"
        url = urllib.parse.urlsplit(request.full_url)
        query = urllib.parse.parse_qs(url.query)
        if url.path.endswith(":batchGet"):
            mode = {"FORMATTED_VALUE": "shown", "UNFORMATTED_VALUE": "raw"}[query["valueRenderOption"][0]]
            assert query.get("dateTimeRenderOption") == (["SERIAL_NUMBER"] if mode == "raw" else None)
            grids = [self.tabs[item.split("'!")[0][1:].replace("''", "'")] for item in query["ranges"]]
            body = {"valueRanges": [{"range": item, **({"values": render(grid, mode)} if grid else {})}
                                    for item, grid in zip(query["ranges"], grids, strict=True)]}
        elif "/values/" in url.path:
            body = {"values": self.mapping}
        elif "ranges" in query:
            assert query["fields"] == [booking.STRUCK_FIELDS]
            body = {"sheets": self.formats(query["ranges"])}
        else:
            body = {"sheets": [{"properties": {"title": title}} for title in self.tabs]}
        payload = json.dumps(body).encode()

        class Response:
            def __enter__(self): return self
            def __exit__(self, *args): pass
            def read(self): return payload
        return Response()


class BookingFileSourceTests(unittest.TestCase):
    def test_month_tabs_from_first_month_in_month_order_and_a_repeated_month_stops(self):
        titles = ["CONT BỘ", "THÁNG 01/2026", "THÁNG 11/2025", "THÁNG 12/2025", "2026", "THÁNG 1/2027 ", "THÁNG 13/2026",
                  "Copy of THÁNG 02/2026", "THÁNG 02/2026"]
        self.assertEqual(booking.month_tabs(titles), ["THÁNG 12/2025", "THÁNG 01/2026", "THÁNG 02/2026", "THÁNG 1/2027 "])
        with self.assertRaisesRegex(ValueError, "repeated: THÁNG 01/2027"):
            booking.month_tabs(["THÁNG 1/2027", "THÁNG 01/2027"])

    def test_month_tab_names_typed_by_hand_still_count(self):
        # Đối tác gõ tay tên tab mỗi tháng: bỏ qua là cả tháng không vào web mà không lỗi.
        for title in ("THÁNG 1/2027", "Tháng 01/2027", "tháng 1 / 2027", "THANG 1-2027", "THÁNG 01.2027", " THÁNG  1/2027 ",
                      "THÁNG 1/2027"):   # chữ "Á" tách dấu (NFD) như khi gõ từ một số bộ gõ
            self.assertEqual(booking.month_key(title), (2027, 1), title)
        for title in ("TỔNG HỢP THÁNG 1/2027", "Copy of THÁNG 1/2027", "THÁNG 1/2027 (1)", "THÁNG 13/2027", "THÁNG 0/2027", "T1/2027",
                      "CONT BỘ"):
            self.assertIsNone(booking.month_key(title), title)
        self.assertEqual(booking.month_tabs(["Tháng 02/2026", "THÁNG 01/2026", "THÁNG 1/2026 (1)"]), ["THÁNG 01/2026", "Tháng 02/2026"])
        with self.assertRaisesRegex(ValueError, "repeated: Tháng 01/2027"):
            booking.month_tabs(["THÁNG 1/2027", "Tháng 01/2027"])

    def test_cells_dates_owner_and_commodity_follow_the_cont_nguon_formula(self):
        self.assertEqual([booking.cell_text(v) for v in (None, 12, 12.0, 1.5, True, " x ")], ["", "12", "12", "1.5", "TRUE", " x "])
        self.assertEqual(booking.date_text(serial("2026-11-03")), "03/11/2026")
        self.assertEqual(booking.date_text(serial("2026-11-03") + 0.75), "03/11/2026")
        self.assertEqual([booking.date_text(v) for v in ("13/11/2026", 0, -1, 10 ** 9, "")],
                         ["13/11/2026", "30/12/1899", "-1", "1000000000", ""])
        self.assertEqual(booking.clean_owner("  Khách\xa0\xa0A\n "), "Khách A")
        cases = {"FROZEN DURIAN": "SẦU RIÊNG", " banana  cavendish ": "CHUỐI", "WHITE PITAYA": "THANH LONG",
                 "RED FLESH": "THANH LONG", "REDWOOD": "KHÁC", "SWEET POTATO": "KHOAI LANG", "SWEET  POTATO": "KHOAI LANG",
                 "POMELO": "BƯỞI", "": "(CHƯA GHI)", "  ": "(CHƯA GHI)", "ĐỒ KHÔ": "KHÁC"}
        self.assertEqual({text: booking.commodity(text) for text in cases}, cases)

    def test_read_booking_matches_the_cont_nguon_snapshot_shape_and_statuses(self):
        old = [OLD_HEADER,
               trip(OLD_HEADER, container=" faku 1000001 ", owner="Khách\xa0A", date=serial("2025-12-30"), product="FROZEN DURIAN",
                    temp="-18C", price="38TR+1", consignee="  Nhận Thử Co "),
               trip(OLD_HEADER, container="FAKU1000002", owner="", date=serial("2025-12-31"))]
        new = [NEW_HEADER,
               trip(NEW_HEADER, container="FAKU1000003", owner="Khách A", date="13/11/2026", product="FRESH DURIAN", seal=34196990,
                    truck="Xe Thử", ship="Tàu Thử", temp="-1/0", booking=263012345),
               [],
               # nhiệt độ gõ "7/30" bị Sheet hiểu thành ngày: CONT_NGUON hiện chữ hiển thị, không phải số ngày
               trip(NEW_HEADER, container="FAKU1000004", owner="Khách A", date=serial("2026-11-14"), origin="",
                    temp=Shown(serial("2026-07-30"), "7/30")),
               trip(NEW_HEADER, container="FAKU1000005", owner="Khách A", date=serial("2026-11-15")),
               trip(NEW_HEADER, container="FAKU1000005", owner="Khách A", date=serial("2026-11-15")),
               trip(NEW_HEADER, count=3, date=0),   # bảng đếm cuối tab: không số cont, ô ngày là số 0
               trip(NEW_HEADER, count=4, carrier="", origin="", destination="", shipper="", booking="")]   # bỏ: không cont/chủ/ngày
        sheets = Sheets({"THÁNG 11/2026": new, "CONT BỘ": [ROAD_HEADER], "THÁNG 12/2025": old, "THÁNG 01/2026": [NEW_HEADER],
                         "THÁNG 02/2026": []})
        snapshot = booking.read_booking("booking-id", "token", "mapping-id", opener=sheets)
        rows = snapshot["rows"]
        self.assertEqual([row["status"] for row in rows], ["READY", "NO_CUSTOMER", "READY", "INVALID", "DUPLICATE", "DUPLICATE", "INVALID"])
        self.assertEqual([row["source_row"] for row in rows], list(range(2, 9)))
        self.assertEqual([(row["source_tab"], row["source_line"]) for row in rows],
                         [("THÁNG 12/2025", "2"), ("THÁNG 12/2025", "3"), ("THÁNG 11/2026", "2"), ("THÁNG 11/2026", "4"),
                          ("THÁNG 11/2026", "5"), ("THÁNG 11/2026", "6"), ("THÁNG 11/2026", "7")])
        first, third = rows[0], rows[2]
        self.assertEqual((first["container"], first["event_date"], first["source_date"], first["customer_name"], first["booking"],
                          first["durian_type"], first["commodity"], first["nhiet_do"], first["booking_price"]),
                         ("FAKU1000001", "2025-12-30", "30/12/2025", "Khách A", "BK01", "frozen", "SẦU RIÊNG", "-18C", "38TR+1"))
        self.assertEqual((third["event_date"], third["source_date"], third["durian_type"], third["seal"], third["nha_xe"],
                          third["ten_tau"], third["booking"], third["source_flag"]),
                         ("2026-11-13", "13/11/2026", "fresh", "34196990", "Xe Thử", "Tàu Thử", "263012345", ""))
        self.assertEqual(rows[3]["nhiet_do"], "7/30")
        # CONSIGNEE-01: người nhận hàng giữ nguyên chữ ô (cắt khoảng trắng hai đầu); ô trống là chuỗi rỗng.
        self.assertEqual((first["consignee"], third["consignee"]), ("Nhận Thử Co", ""))
        self.assertEqual((rows[6]["container"], rows[6]["source_date"], rows[6]["commodity"]), ("", "30/12/1899", "(CHƯA GHI)"))
        # Cùng khóa với bản chụp CONT_NGUON để API, máy kiểm booking và công cụ so hai nguồn đọc như nhau.
        cont_nguon = connector.parse_source_values([
            list(connector.SOURCE_COLUMNS.values()) + list(connector.OPTIONAL_SOURCE_COLUMNS.values()),
            ["FAKU1000001", "30/12/2025", "BK01", "Khách A", "Ship", "WH", "Kho", "Cảng", "FROZEN DURIAN", "SẦU RIÊNG", "BIỂN",
             "THÁNG 12/2025", "2", ""]])
        # Tên tàu, ETD, ETA theo nhóm (DEBIT-NOTE-08) chỉ file booking có: CONT_NGUON không mang ETD, ETA.
        self.assertEqual([key for key in first if key not in ("vessel", "etd", "eta")], list(cont_nguon[0]))
        self.assertEqual(snapshot["columns"], sorted(connector.OPTIONAL_SOURCE_COLUMNS))
        self.assertEqual(snapshot["source"]["tabs"], {"THÁNG 12/2025": 2, "THÁNG 01/2026": 0, "THÁNG 02/2026": 0, "THÁNG 11/2026": 5})
        self.assertEqual((snapshot["row_count"], snapshot["customer_aliases"]), (7, {"KHÁCH A": "KHÁCH A"}))
        self.assertRegex(snapshot["sha256"], "^[0-9a-f]{64}$")
        self.assertTrue(any("/mapping-id/values/WEB_GHEP_KHACH" in url for url in sheets.urls))
        self.assertEqual(sum(":batchGet" in url for url in sheets.urls), 2)   # mọi tab tháng, một lượt mỗi cách hiện

    def ships(self, *lines, header=NEW_HEADER):
        """(tên tàu, ETD, ETA) từng dòng của một tab; ngày ETD, ETA hiện "d.m" như file thật, giá trị gốc là số ngày."""
        shown = lambda day: Shown(serial(day), f"{int(day[8:])}.{int(day[5:7])}") if day else ""  # noqa: E731
        rows = [header]
        for number, (cells, ship, etd, eta) in enumerate(lines, start=1):
            rows.append(trip(header, **{"container": f"FAKU{number:07d}", "owner": "Khách A", "date": serial("2026-11-10"), "ship": ship,
                                        "etd": shown(etd), "eta": shown(eta), **cells}))
        parsed, _ = booking.parse_month_rows("THÁNG 11/2026", booking.text_grid(render(rows, "shown"), render(rows, "raw")))
        return [(row["vessel"], row["etd"], row["eta"]) for row in parsed]

    def test_vessel_name_is_not_a_note_typed_in_the_same_column(self):
        for text in ("TAU THU 001N", " tau  thu / NCX030N89 ", "TAU THU 1766-016N", "TAU V.2602N"):
            self.assertTrue(booking.vessel_name(text), text)
        self.assertEqual(booking.vessel_name(" tau  thu / NCX030N89 "), "TAU THU / NCX030N89")
        for text in ("", "`", "DELAY 17-19/11", "DELAY 10-12", "SOONER 29-28/11", "EARLY 24-23/8-24/8", "MỚI ADD", "HOLD - NHẢ",
                     "CÓ HOÁ ĐƠN ĐẦU VÀO 20020KG", "PKL ADD NSX: 242T (1/7/2026)", "UTXK - AB", "HẠ SP-ITC", "TAU THU"):
            self.assertEqual(booking.vessel_name(text), "", text)

    def test_rows_below_the_first_row_of_a_ship_follow_it(self):
        ship = ("TAU THU 001N", "2026-11-13", "2026-11-17")
        self.assertEqual(self.ships(({}, *ship), ({}, "DELAY 11-13/11", "", ""), ({"booking": "bk 02"}, "", "", "")), [ship] * 3)
        # Cảng đến khác: ETA ghi lại thì nhận, không ghi thì để trống, không lấy ETA của cảng khác; dòng sau về đúng cảng của nó.
        self.assertEqual(self.ships(({}, *ship), ({"destination": "Cảng Hai"}, "", "2026-11-13", "2026-11-22"), ({"destination": "Cảng Ba"}, "", "", ""),
                                    ({}, "", "", ""), ({"destination": "cảng  hai"}, "", "", ""))[1:],
                         [("TAU THU 001N", "2026-11-13", "2026-11-22"), ("TAU THU 001N", "2026-11-13", ""), ship,
                          ("TAU THU 001N", "2026-11-13", "2026-11-22")])

    def test_a_row_that_may_be_on_another_ship_stays_blank(self):
        ship = ("TAU THU 001N", "2026-11-13", "2026-11-17")
        blank = ("", "", "")
        # Đổi hãng tàu; tự ghi ETD khác mà không ghi tên tàu (dòng dưới nó theo nó); tên tàu mới chưa có ngày.
        self.assertEqual(self.ships(({}, *ship), ({"carrier": "YM"}, "", "", ""), ({}, "", "", "")), [ship, blank, blank])
        self.assertEqual(self.ships(({}, *ship), ({}, "", "2026-11-15", "2026-11-19"), ({}, "", "", "")),
                         [ship, ("", "2026-11-15", "2026-11-19"), ("", "2026-11-15", "2026-11-19")])
        self.assertEqual(self.ships(({}, *ship), ({}, "TAU HAI 002N", "", ""), ({}, "", "", "")), [ship, ("TAU HAI 002N", "", ""), blank])
        # Nhóm mới thêm ở cuối tab, chưa ai điền tàu: ngày đóng sau ngày tàu chạy, hay trước quá 21 ngày.
        late, early = ({"date": serial("2026-11-14")}, "", "", ""), ({"date": serial("2026-10-22")}, "", "", "")
        edges = ({"date": serial("2026-11-13")}, "", "", ""), ({"date": serial("2026-10-23")}, "", "", "")
        self.assertEqual(self.ships(({}, *ship), late, early, *edges), [ship, blank, blank, ship, ship])

    def test_unreadable_dates_and_a_tab_without_etd_columns_leave_blanks(self):
        rows = [NEW_HEADER, trip(NEW_HEADER, container="FAKU1000001", owner="Khách A", date=serial("2026-11-10"), ship="TAU THU 001N", etd="3/10//2026")]
        parsed, _ = booking.parse_month_rows("THÁNG 11/2026", booking.text_grid(render(rows, "shown"), render(rows, "raw")))
        self.assertEqual((parsed[0]["vessel"], parsed[0]["etd"], parsed[0]["eta"]), ("TAU THU 001N", "", ""))
        header = [name for name in NEW_HEADER if name not in ("TÊN TÀU", "ETD", "ETA")]
        rows = [header, trip(header, container="FAKU1000001", owner="Khách A", date=serial("2026-11-10"))]
        parsed, _ = booking.parse_month_rows("THÁNG 11/2026", booking.text_grid(render(rows, "shown"), render(rows, "raw")))
        self.assertEqual((parsed[0]["vessel"], parsed[0]["etd"], parsed[0]["eta"], parsed[0]["ten_tau"]), ("", "", "", ""))

    def test_missing_required_column_or_month_tabs_stops_the_read(self):
        broken = [h if h != "HÃNG TÀU" else "HÃNG" for h in NEW_HEADER]
        with self.assertRaisesRegex(ValueError, "header mismatch: THÁNG 11/2026"):
            booking.read_booking("booking-id", "token", "mapping-id",
                                 opener=Sheets({"THÁNG 11/2026": [broken, trip(NEW_HEADER, container="FAKU1000001", owner="A", date=1)]}))
        with self.assertRaisesRegex(ValueError, "month tabs missing"):
            booking.read_booking("booking-id", "token", "mapping-id", opener=Sheets({"CONT BỘ": [ROAD_HEADER]}))
        with self.assertRaisesRegex(ValueError, "invalid spreadsheet ID"):
            booking.read_booking("bad/id", "token", "mapping-id", opener=Sheets({}))

    def test_read_booking_road_reads_cont_bo_with_serial_dates(self):
        def road(container, packed, departed, plate="64C-00001", gate="Cửa Thử", product=""):
            row = [""] * len(ROAD_HEADER)
            for name, value in (("SỐ CONT", container), ("NGÀY ĐÓNG HÀNG", packed), ("NGÀY KHỞI HÀNH", departed), ("SỐ XE", plate),
                                ("CỬA KHẨU", gate), ("KHO", "/"), ("CHỦ HÀNG", "Khách A"), ("SHIPPER", "Ship Thử"), ("TEN HANG", product)):
                row[ROAD_HEADER.index(name)] = value
            return row
        sheets = Sheets({"CONT BỘ": [ROAD_HEADER, road("FAKU1000001", "/", serial("2026-11-30"), product="FRESH DURIAN"),
                                     road("FAKU1000002", serial("2026-11-29"), serial("2026-11-30")),
                                     road("FAKU1000003", "/", "/")]})
        snapshot = booking.read_booking_road("booking-id", "token", opener=sheets)
        self.assertEqual([(r["container"], r["event_date"], r["source_date"], r["warehouse"], r["status"]) for r in snapshot["rows"]],
                         [("FAKU1000001", "2026-11-30", "30/11/2026", "", "READY"),
                          ("FAKU1000002", "2026-11-29", "29/11/2026", "", "READY"),
                          ("FAKU1000003", None, "", "", "INVALID")])
        self.assertEqual([(r["commodity"], r["durian_type"]) for r in snapshot["rows"][:2]], [("SẦU RIÊNG", "fresh"), ("(CHƯA GHI)", None)],
                         "loại hàng của chuyến bộ, cho Doanh thu (DOANH-THU-01)")
        self.assertEqual((snapshot["row_count"], snapshot["source"]["range"]), (3, "'CONT BỘ'!A1:X"))
        self.assertRegex(snapshot["sha256"], "^[0-9a-f]{64}$")


class Editing(Sheets):
    """Người nhập sửa file ngay sau lượt đọc chữ hiển thị (`times` lượt đầu), trước lượt đọc giá trị gốc; `after` đổi lượt đọc đó."""

    def __init__(self, tabs, edit, times=1, after="valueRenderOption=FORMATTED_VALUE"):   # không khớp "UNFORMATTED_VALUE"
        super().__init__(tabs)
        self.edit, self.left, self.after = edit, times, after

    def __call__(self, request, timeout):
        response = super().__call__(request, timeout)
        if self.left and self.after in request.full_url:
            self.left -= 1
            self.edit(self.tabs)
        return response


class TwoReadsTests(unittest.TestCase):
    """Hai lượt batchGet cách nhau vài giây: file đổi giữa hai lượt thì ghép lại sẽ gán ngày của dòng này cho chuyến khác."""

    TAB = "THÁNG 11/2026"

    def tabs(self, *extra):
        rows = [trip(NEW_HEADER, container=f"FAKU100000{n}", owner="Khách A", date=serial(f"2026-11-0{n}")) for n in (1, 2, 3)]
        return {self.TAB: [list(NEW_HEADER), *rows, *extra]}   # bản sao tiêu đề: có test chèn cột vào mọi dòng

    def read(self, sheets):
        snapshot = booking.read_booking("booking-id", "token", "mapping-id", opener=sheets)
        return [(row["container"], row["event_date"]) for row in snapshot["rows"]], sum(":batchGet" in url for url in sheets.urls)

    def test_a_row_deleted_between_the_two_reads_is_read_again(self):
        sheets = Editing(self.tabs(), lambda tabs: tabs[self.TAB].pop(1))
        rows, calls = self.read(sheets)
        self.assertEqual(rows, [("FAKU1000002", "2026-11-02"), ("FAKU1000003", "2026-11-03")])   # không lệch ngày sang chuyến khác
        self.assertEqual(calls, 4)

    def test_a_file_still_changing_on_the_second_try_stops_and_keeps_the_previous_snapshot(self):
        sheets = Editing(self.tabs(), lambda tabs: tabs[self.TAB].pop(1), times=2)
        with self.assertRaisesRegex(ValueError, r"changed between reads: 'THÁNG 11/2026'!A1:AZ row 2"):
            booking.read_booking("booking-id", "token", "mapping-id", opener=sheets)
        self.assertEqual(sum(":batchGet" in url for url in sheets.urls), 2 * booking.READ_ATTEMPTS)

    def test_a_column_inserted_between_the_two_reads_is_read_again(self):
        sheets = Editing(self.tabs(), lambda tabs: [row.insert(0, "") for row in tabs[self.TAB]])
        rows, calls = self.read(sheets)
        self.assertEqual(rows[0], ("FAKU1000001", "2026-11-01"))
        self.assertEqual(calls, 4)

    def test_a_row_added_at_the_end_or_a_padded_label_does_not_force_a_second_read(self):
        # Ô nhãn bảng đếm cuối tab có định dạng kiểu kế toán: chữ hiển thị đệm dấu cách hai đầu (file thật, 2/12/2026).
        label = trip(NEW_HEADER, container=Shown("Tổng cont", " Tổng cont "), count=1)
        late = trip(NEW_HEADER, container="FAKU1000009", owner="Khách A", date=serial("2026-11-09"))
        rows, calls = self.read(Editing(self.tabs(label), lambda tabs: tabs[self.TAB].append(late)))
        self.assertEqual(rows[:3], [("FAKU1000001", "2026-11-01"), ("FAKU1000002", "2026-11-02"), ("FAKU1000003", "2026-11-03")])
        self.assertEqual(calls, 2)

    def test_moved_line_compares_only_the_container_column(self):
        header = ["SỐ CONT", "CHỦ HÀNG"]
        self.assertIsNone(booking.moved_line([header, ["FAKU1", "Khách A"]], [header, ["FAKU1", 46000.0]]))
        self.assertIsNone(booking.moved_line([header, ["faku 1 ", ""]], [header, ["FAKU1", ""]]))
        self.assertEqual(booking.moved_line([header, ["FAKU1"], ["FAKU2"]], [header, ["FAKU2"]]), 2)
        self.assertIsNone(booking.moved_line([["KHÁC"], ["x"]], [["KHÁC"], ["y"]]))   # không có cột: bước đọc tiêu đề tự dừng
        self.assertIsNone(booking.moved_line([], []))



class CrossedOutRowTests(unittest.TestCase):
    """BOOKING-GACH-01 (23/12/2026): dòng bị gạch ngang trên file booking là chuyến đã hủy."""

    TAB, OLD_TAB = "THÁNG 12/2026", "THÁNG 12/2025"

    def row(self, number, header=NEW_HEADER, day="2026-12-17", **cells):
        return trip(header, **{"container": f"FAKU{number:07d}", "owner": "Khách A", "date": serial(day), **cells})

    def read(self, rows, opener=Sheets, header=NEW_HEADER, **options):
        sheets = opener({"THÁNG 11/2026": [NEW_HEADER], self.TAB: [list(header), *rows]}, **options)
        return booking.read_booking("booking-id", "token", "mapping-id", opener=sheets), sheets

    def statuses(self, *rows):
        return [row["status"] for row in self.read(rows)[0]["rows"]]

    def test_a_fully_crossed_out_row_is_cancelled_and_carries_no_extra_key(self):
        snapshot, sheets = self.read([strike(self.row(1)), self.row(2)])
        self.assertEqual([row["status"] for row in snapshot["rows"]], ["CANCELLED", "READY"])
        self.assertEqual(list(snapshot["rows"][0]), list(snapshot["rows"][1]))   # cùng khóa: không lọt `struck` ra bản chụp
        self.assertEqual(sum("strikethrough" in url for url in sheets.urls), 1)   # một lượt cho mọi tab

    def test_one_crossed_out_cell_does_not_cancel_the_trip(self):
        container, day = NEW_HEADER.index("SỐ CONT"), NEW_HEADER.index("Ngày đóng hàng")
        self.assertEqual(self.statuses(strike(self.row(1), container), strike(self.row(2), container, day),
                                       strike(self.row(3), NEW_HEADER.index("BOOKING"))), ["READY"] * 3)

    def test_blank_cells_do_not_keep_a_crossed_out_row_alive(self):
        # Việc chưa có số container (đội xe "sắp tới") cũng hủy được.
        self.assertEqual(self.statuses(strike(self.row(1, container="")), strike(self.row(2, owner=""))), ["CANCELLED"] * 2)

    def test_a_crossed_out_row_does_not_make_the_live_row_a_duplicate(self):
        self.assertEqual(self.statuses(strike(self.row(1)), self.row(1, owner="Khách B")), ["CANCELLED", "READY"])
        self.assertEqual(self.statuses(self.row(1), self.row(1)), ["DUPLICATE"] * 2)

    def test_crossing_out_a_row_changes_the_snapshot_hash(self):
        # Chữ trên file không đổi: thiếu phần gạch trong sha256 thì web tưởng booking đứng yên.
        self.assertNotEqual(self.read([self.row(1)])[0]["sha256"], self.read([strike(self.row(1))])[0]["sha256"])

    def test_columns_are_found_by_name_past_column_z(self):
        header = ["Cột thử"] * 30 + NEW_HEADER
        rows = [[""] * 30 + strike(self.row(1)), [""] * 30 + self.row(2)]
        self.assertEqual([row["status"] for row in self.read(rows, header=header)[0]["rows"]], ["CANCELLED", "READY"])
        self.assertEqual([booking.column_letter(index) for index in (0, 25, 26, 51, 52)], ["A", "Z", "AA", "AZ", "BA"])

    def test_a_row_deleted_before_the_format_read_is_read_again(self):
        # Lệch một dòng là gạch nhầm chuyến khác: chuyến 2 còn sống không được thành CANCELLED.
        rows = [self.row(1), self.row(2), strike(self.row(3))]
        snapshot, sheets = self.read(rows, opener=Editing, edit=lambda tabs: tabs[self.TAB].pop(1), after="UNFORMATTED_VALUE")
        self.assertEqual([(row["container"], row["status"]) for row in snapshot["rows"]],
                         [("FAKU0000002", "READY"), ("FAKU0000003", "CANCELLED")])
        self.assertEqual(sum(":batchGet" in url for url in sheets.urls), 4)
        with self.assertRaisesRegex(ValueError, r"changed between reads: 'THÁNG 12/2026'!A1:AZ row 2"):
            self.read(rows, opener=Editing, edit=lambda tabs: tabs[self.TAB].pop(1), after="UNFORMATTED_VALUE", times=2)

    def test_an_unreadable_format_stops_the_read_instead_of_counting_as_not_crossed_out(self):
        class NoFormats(Sheets):
            def formats(self, ranges):
                return super().formats(ranges)[:0]
        with self.assertRaisesRegex(ValueError, "booking tab format missing: THÁNG 12/2026"):
            self.read([strike(self.row(1))], opener=NoFormats)

    def test_an_answer_without_any_format_stops_the_read_but_one_plain_tab_does_not(self):
        """File thật ghi rõ gạch hay không ở mọi ô có chữ (đo 23/12/2026): cả câu trả lời không có thì là hỏng, một tab trơn thì không."""
        class Blank(Sheets):
            blank = None

            def formats(self, ranges):
                sheets = super().formats(ranges)
                for cell in (cell for sheet in sheets for block in sheet["data"] for row in block["rowData"] for cell in row.get("values", ())
                             if self.blank in (None, sheet["properties"]["title"])):
                    cell.pop("effectiveFormat")
                return sheets

        class OnePlainTab(Blank):
            blank = "THÁNG 1/2027"
        with self.assertRaisesRegex(ValueError, "booking formats missing"):
            self.read([strike(self.row(1))], opener=Blank)
        sheets = OnePlainTab({self.TAB: [NEW_HEADER, strike(self.row(1))], "THÁNG 1/2027": [NEW_HEADER, self.row(2, day="2027-01-05")]})
        snapshot = booking.read_booking("booking-id", "token", "mapping-id", opener=sheets)
        self.assertEqual([row["status"] for row in snapshot["rows"]], ["CANCELLED", "READY"])

    def test_road_rows_crossed_out_are_cancelled(self):
        def road(container, **cells):
            row = [""] * len(ROAD_HEADER)
            values = {"SỐ CONT": container, "NGÀY ĐÓNG HÀNG": "/", "NGÀY KHỞI HÀNH": serial("2026-12-17"), "SỐ XE": "64C-00001",
                      "CỬA KHẨU": "Cửa Thử", "CHỦ HÀNG": "Khách A", **cells}
            for name, value in values.items():
                row[ROAD_HEADER.index(name)] = value
            return row
        sheets = Sheets({"CONT BỘ": [ROAD_HEADER, strike(road("FAKU1000001")), road("FAKU1000001"), road("FAKU1000002")]})
        snapshot = booking.read_booking_road("booking-id", "token", opener=sheets)
        self.assertEqual([row["status"] for row in snapshot["rows"]], ["CANCELLED", "READY", "READY"])


if __name__ == "__main__":
    unittest.main()
