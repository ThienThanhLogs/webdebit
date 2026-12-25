"""THEO-DOI-02: mức phức tạp của PR (máy đo dòng code, Claude viết câu vì sao). Dữ liệu giả, không gọi mạng."""

import io
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "web"))
import v7_khu_viec as khu  # noqa: E402
import v7_muc_phuc_tap as muc  # noqa: E402
import v7_nhat_ky as nk  # noqa: E402

NOW = datetime(2026, 12, 4, 18, 0, tzinfo=nk.VN).timestamp()


class Response(io.BytesIO):
    def __init__(self, body):
        super().__init__(json.dumps(body).encode())
        self.status, self.headers = 200, {}

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False


class FakeNet:
    """GitHub giả trả danh sách file theo số PR; Claude giả trả `answer`. `broken` là các PR đọc file hỏng."""

    def __init__(self, files=None, answer=None, broken=()):
        self.files, self.answer, self.broken, self.calls, self.prompts = files or {}, answer, set(broken), [], []

    def __call__(self, request, timeout):
        url = request.full_url
        self.calls.append(url)
        if url.startswith("https://api.anthropic.com/"):
            self.prompts.append(json.loads(request.data))
            return Response({"content": [{"type": "text", "text": json.dumps(self.answer, ensure_ascii=False)}]})
        number = int(url.split("/pulls/")[1].split("/")[0])
        if number in self.broken:
            raise HTTPError(url, 502, "Bad Gateway", {}, None)
        return Response(self.files.get(number, []))


def code(name, lines):
    return {"filename": name, "additions": lines, "deletions": 0}


class MeasureTest(unittest.TestCase):
    def test_only_code_files_count_and_data_files_raise_a_level(self):
        files = [code("cong-no-web-handoff/web/v7_x.py", 40), code("cong-no-web-handoff/preview/x.js", 20),
                 code("docs/decisions/x.md", 500), code("specs/x.md", 90), code("cong-no-web-handoff/tests/test_x.py", 300),
                 code("cong-no-web-handoff/preview/test-x-browser.js", 200), code("cong-no-web-handoff/preview/so-khach-v7-pack.js", 4000),
                 code("cong-no-web-handoff/schema/v7_schema_current.pgsql", 800), code("cong-no-web-handoff/web/nhat-ky-seed.json", 90),
                 code("package-lock.json", 900), code("scripts/css-tokens-baseline.json", 3), code("README.md", 4)]
        # File code không thuộc màn nào (g rỗng): khu đoán theo tên PR
        self.assertEqual(muc.measure(files), {"c": 60, "ca": 60, "cr": 0, "cf": 2, "db": False, "g": ""})
        self.assertEqual(muc.measure([code("cong-no-web-handoff/tools/migrations/2026-12-04-x.sql", 30)]),
                         {"c": 30, "ca": 30, "cr": 0, "cf": 1, "db": True, "g": "he-thong"})
        self.assertEqual(muc.measure([{"filename": None}, "rác", code("a.py", 5)]),
                         {"c": 5, "ca": 5, "cr": 0, "cf": 1, "db": False, "g": ""})
        # Dòng thêm và dòng bỏ đếm riêng (thanh +/− kiểu GitHub), tổng vẫn là số dòng code để xếp mức
        edited = [{"filename": "web/a.py", "additions": 12, "deletions": 30}, {"filename": "docs/a.md", "additions": 9, "deletions": 9}]
        self.assertEqual(muc.measure(edited), {"c": 42, "ca": 12, "cr": 30, "cf": 1, "db": False, "g": ""})
        # Khu theo file code nhiều dòng nhất; test, tài liệu không bỏ phiếu
        mixed = [code("cong-no-web-handoff/preview/theo-doi-viec-ui.js", 30), code("cong-no-web-handoff/web/v7_theo_doi.py", 40),
                 code("cong-no-web-handoff/preview/so-khach-v7-ui.js", 60), code("cong-no-web-handoff/tests/test_so_khach.py", 900)]
        self.assertEqual(muc.measure(mixed)["g"], "quan-tri")

    def test_levels(self):
        self.assertEqual([muc.level(n, False) for n in (0, 49, 50, 299, 300, 999, 1000, 9000)], [1, 1, 2, 2, 3, 3, 4, 4])
        self.assertEqual([muc.level(n, True) for n in (0, 50, 300, 1000)], [2, 3, 4, 4])
        self.assertEqual(muc.stats({"t": "x"}),
                         {"lv": None, "c": None, "ca": None, "cr": None, "cf": None, "db": False, "w": "", "o": "", "y": None})
        self.assertEqual(muc.stats({"c": 320, "cf": 4, "db": True, "w": "Câu.", "o": "2026-12-04 08:00", "y": "sua"}),
                         {"lv": 4, "c": 320, "ca": None, "cr": None, "cf": 4, "db": True, "w": "Câu.", "o": "2026-12-04 08:00", "y": "sua"})
        self.assertIsNone(muc.stats({"c": 1, "y": "la"})["y"])
        split = muc.stats({"c": 42, "ca": 12, "cr": 30, "cf": 1})
        self.assertEqual((split["lv"], split["c"], split["ca"], split["cr"]), (1, 42, 12, 30))


class AreaTest(unittest.TestCase):
    """Khu theo màn trên menu (THEO-DOI-02 điểm 8): file → khu, file dùng chung không bỏ phiếu, mã mảng cũ đổi sang khu mới."""

    def test_file_rules(self):
        cases = {"cong-no-web-handoff/preview/so-khach-v7-tinh-hinh-model.js": "so-khach",   # tab Tình hình trong Sổ khách
                 "cong-no-web-handoff/preview/debit-note-v4.js": "so-khach", "cong-no-web-handoff/preview/debit-note-nhieu-thang.js": "so-khach",
                 "cong-no-web-handoff/preview/bao-cao-thang-ui.js": "bao-cao", "cong-no-web-handoff/web/v7_month_report.py": "bao-cao",
                 "cong-no-web-handoff/preview/dashboard-v7-model.js": "bao-cao",
                 "cong-no-web-handoff/preview/doi-xe-thu-ui.js": "doi-xe", "cong-no-web-handoff/web/v7_api_doixe.py": "doi-xe",
                 "cong-no-web-handoff/preview/khach-ui.js": "quan-tri", "cong-no-web-handoff/web/v7_theo_doi.py": "quan-tri",
                 "cong-no-web-handoff/tools/the_viec.py": "quan-tri", "cong-no-web-handoff/web/v7_ps_queue.py": "quan-tri",
                 "cong-no-web-handoff/tools/v7_load_x.py": "he-thong", "scripts/check.js": "he-thong", ".github/workflows/ci.yml": "he-thong",
                 "cong-no-web-handoff/web/v7_telegram.py": "he-thong", "cong-no-web-handoff/preview/hoi-dap-trang.js": "he-thong",
                 # Dùng chung cho mọi màn: không bỏ phiếu
                 "cong-no-web-handoff/preview/app-nav.js": None, "cong-no-web-handoff/preview/cong-no-theme.css": None,
                 "cong-no-web-handoff/web/v7_ledger_api.py": None, "cong-no-web-handoff/web/v7_api_tables.py": None}
        self.assertEqual({name: khu.area_of_file(name) for name in cases}, cases)

    def test_votes_by_lines(self):
        self.assertEqual(khu.area_of([("preview/app-nav.js", 900), ("preview/doi-xe-ui.js", 10)]), "doi-xe")
        self.assertEqual(khu.area_of([("preview/bang-thu.js", 50), ("preview/so-khach-v7-ui.js", 50)]), "so-khach")   # bằng nhau: thứ tự
        self.assertEqual(khu.area_of([("preview/khach-ui.js", 0)]), "quan-tri")    # đổi tên file (0 dòng) vẫn một phiếu
        self.assertEqual(khu.area_of([("preview/app-nav.js", 5)]), "")
        self.assertEqual(khu.area_of([]), "")

    def test_legacy_ids(self):
        self.assertEqual([khu.lane_id(v) for v in ("so-khach", "quan-ly", "gia", "may", "an-toan", "doi-xe", "quan-tri", "la", None)],
                         ["so-khach", "bao-cao", "so-khach", "he-thong", "he-thong", "doi-xe", "quan-tri", "he-thong", "he-thong"])


class JournalMeasureTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)

    def journal(self, net, prs, key="k"):
        store = {"prs": prs, "days": {}, "skip": [], "meta": {}}
        Path(self.dir.name, "store.json").write_text(json.dumps(store), encoding="utf-8")
        return nk.Journal(self.dir.name, opener=net, clock=lambda: NOW, key=lambda: key, seed=Path(self.dir.name, "khong-co.json"))

    def test_backlog_measured_only_with_token_newest_first(self):
        prs = {str(n): {"t": f"PR {n}", "l": "so-khach", "a": 1, "d": 1, "f": 1, "m": "2026-11-01 10:00"} for n in range(1, 26)}
        prs["25"]["m"] = "2026-12-03 10:00"       # trong 14 ngày: giữ tên file để hỏi Claude
        net = FakeNet({n: [code("web/a.py", n), code("docs/a.md", 99)] for n in range(1, 26)}, broken={24})
        journal = self.journal(net, prs)
        with patch.object(nk, "github_token", return_value=None):
            self.assertEqual(journal.measure_backlog(), 0)
        self.assertEqual(net.calls, [])
        with patch.object(nk, "github_token", return_value="t"):
            self.assertEqual(journal.measure_backlog(), muc.MEASURE_PER_POLL - 1)    # PR 24 đọc hỏng, đo lại nhịp sau
        state = journal.state["prs"]
        self.assertEqual((state["25"]["c"], state["25"]["cf"], state["25"]["db"], state["25"]["k"]), (25, 1, False, ["web/a.py"]))
        self.assertNotIn("k", state["23"])
        self.assertNotIn("c", state["24"])
        self.assertNotIn("c", state["5"])         # ngoài 20 PR mới nhất của nhịp này
        self.assertTrue(all(url.endswith("/files?per_page=100&page=1") for url in net.calls))

    def test_backlog_remeasures_prs_measured_before_split_after_unmeasured(self):
        # PR đo trước 4/12/2026 có `c` mà chưa có `ca`/`cr` hay khu `g`: đo lại, nhưng sau PR chưa đo; PR đã có câu vì sao và loại
        # việc không giữ lại tên file
        old = {"t": "x", "l": "so-khach", "a": 1, "d": 1, "f": 1, "m": "2026-12-03 10:00", "c": 9, "cf": 1, "db": False}
        prs = {"40": dict(old, w="Đã có câu.", y="sua"), "41": dict(old, ca=5, cr=4), "42": dict(old, ca=5, cr=4, g="so-khach"),
               "7": {"t": "y", "l": "may", "a": 1, "d": 1, "f": 1, "m": "2026-11-01 10:00"}}
        net = FakeNet({n: [{"filename": "web/a.py", "additions": 6, "deletions": 3}] for n in (7, 40, 41, 42)})
        journal = self.journal(net, prs)
        with patch.object(nk, "github_token", return_value="t"):
            self.assertEqual(journal.measure_backlog(), 3)
        self.assertEqual([url.split("/pulls/")[1].split("/")[0] for url in net.calls], ["7", "41", "40"])
        state = journal.state["prs"]
        self.assertEqual({n: (state[n]["c"], state[n]["ca"], state[n]["cr"], state[n]["g"]) for n in ("7", "40", "41", "42")},
                         {"7": (9, 6, 3, ""), "40": (9, 6, 3, ""), "41": (9, 6, 3, ""), "42": (9, 5, 4, "so-khach")})
        self.assertNotIn("k", state["40"])
        self.assertEqual(state["41"]["k"], ["web/a.py"])

    def test_files_read_in_pages(self):
        pages = [[code(f"web/{i}.py", 1) for i in range(100)], [code("web/cuoi.py", 7)]]
        calls = []

        def opener(request, timeout):
            calls.append(request.full_url)
            return Response(pages[len(calls) - 1])
        journal = self.journal(opener, {})
        record = {}
        self.assertTrue(journal._measure_into(9, record))
        self.assertEqual((record["c"], record["cf"], len(calls)), (107, 101, 2))
        self.assertTrue(calls[1].endswith("page=2"))

    def test_why_written_for_recent_prs_with_locked_schema(self):
        prs = {"30": {"t": "Sổ khách: phiếu thu", "l": "so-khach", "a": 1, "d": 1, "f": 1, "m": "2026-12-04 09:00", "c": 400, "cf": 6,
                      "db": True, "k": ["web/so.py"]},
               "31": {"t": "Sửa chữ", "l": "quan-ly", "a": 1, "d": 1, "f": 1, "m": "2026-12-03 09:00", "c": 3, "cf": 1, "db": False},
               "10": {"t": "Cũ", "l": "may", "a": 1, "d": 1, "f": 1, "m": "2026-11-01 09:00", "c": 3, "cf": 1, "db": False},
               "11": {"t": "Chưa đo", "l": "may", "a": 1, "d": 1, "f": 1, "m": "2026-12-04 09:00"},
               # Đã có câu vì sao từ trước khi có loại việc (4/12/2026): hỏi lại để có loại
               "29": {"t": "Có câu", "l": "may", "a": 1, "d": 1, "f": 1, "m": "2026-12-04 08:00", "c": 3, "cf": 1, "db": False, "w": "Cũ."}}
        answer = {"items": [{"n": 30, "cau": "Đụng dữ liệu sổ  và đường ghi tiền.", "loai": "moi"}, {"n": 99, "cau": "Lạc đề.", "loai": "sua"},
                            {"n": 31, "cau": " ", "loai": "sua"}, {"n": 29, "cau": "Câu mới.", "loai": "la"}]}
        net = FakeNet(answer=answer)
        journal = self.journal(net, prs)
        journal.explain_stale()
        self.assertEqual(len(net.prompts), 1)
        prompt = net.prompts[0]
        item = prompt["output_config"]["format"]["schema"]["properties"]["items"]["items"]
        self.assertEqual(item["properties"]["n"]["enum"], [31, 30, 29])
        self.assertEqual((item["required"], item["properties"]["loai"]["enum"]), (["n", "cau", "loai"], ["moi", "sua", "cai-thien", "bao-tri"]))
        self.assertIn("30 | Rất lớn | 400 | 6 | có | Sổ khách: phiếu thu | web/so.py", prompt["messages"][0]["content"])
        self.assertNotIn("Cũ", prompt["messages"][0]["content"])
        state = journal.state["prs"]
        self.assertEqual((state["30"]["w"], state["30"]["y"]), ("Đụng dữ liệu sổ và đường ghi tiền.", "moi"))
        self.assertEqual((state["29"]["w"], "y" in state["29"]), ("Câu mới.", False))   # loại lạ thì bỏ, hỏi lại sau
        self.assertNotIn("k", state["30"])
        self.assertNotIn("w", state["31"])                     # câu trống: hỏi lại sau SUMMARY_GAP
        self.assertEqual((state["31"]["wa"], "wa" in state["10"]), (int(NOW), False))
        journal.explain_stale()                                # chưa quá 30 phút: không hỏi lại
        self.assertEqual(len(net.prompts), 1)

    def test_no_key_no_claude(self):
        prs = {"30": {"t": "x", "l": "so-khach", "a": 1, "d": 1, "f": 1, "m": "2026-12-04 09:00", "c": 4, "cf": 1, "db": False}}
        net = FakeNet(answer={"items": []})
        self.journal(net, prs, key=None).explain_stale()
        self.assertEqual(net.calls, [])

    def test_poll_measures_new_pr_and_keeps_going_when_files_fail(self):
        listing = [{"number": 41, "title": "Đội xe: phiếu chi", "merged_at": "2026-12-04T02:00:00Z", "created_at": "2026-12-03T20:30:00Z"},
                   {"number": 42, "title": "Sổ khách: lọc", "merged_at": "2026-12-04T03:00:00Z", "created_at": "2026-12-04T01:00:00Z"}]

        def opener(request, timeout):
            url = request.full_url
            if "/pulls?" in url:
                return Response(listing)
            if url.endswith("/42/files?per_page=100&page=1"):
                raise HTTPError(url, 500, "x", {}, None)
            if "/files?" in url:
                return Response([code("web/a.py", 12)])
            return Response({"additions": 5, "deletions": 1, "changed_files": 1})
        journal = self.journal(opener, {}, key=None)
        with patch.dict(os.environ, {"WEBDEBIT_GITHUB_TOKEN_FILE": ""}):
            self.assertEqual(journal.poll_once(), 2)
        state = journal.state["prs"]
        self.assertEqual((state["41"]["c"], state["41"]["o"]), (12, "2026-12-04 03:30"))   # giờ mở theo giờ VN
        self.assertNotIn("c", state["42"])
        changes = journal.view()["days"]["2026-12-04"]["changes"]
        self.assertEqual([c[7]["lv"] for c in changes], [1, None])


if __name__ == "__main__":
    unittest.main()
