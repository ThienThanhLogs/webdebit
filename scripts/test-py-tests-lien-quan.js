// Chọn file test Python theo file đã đổi (LUOT-TEST-01): thiếu sót thì máy xanh mà GitHub đỏ, nên không chắc là chạy đủ.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { ALWAYS, relatedPythonTests } = require("./py-tests-lien-quan.js");
const { pythonPart, summarize } = require("./check.js");

const TESTS = path.join(__dirname, "..", "cong-no-web-handoff", "tests");
const sample = [
  { name: "test_v7_ledger_api.py", text: "" },
  { name: "test_a.py", text: 'PAGE = ROOT / "preview" / "so-khach-v7-live.html"' },
  { name: "test_quet.py", text: 'for page in PREVIEW.glob("*.html"): ...' },
  { name: "test_git.py", text: 'run(["git", "ls-files"])' },
  { name: "test_trang.py", text: "for name in api.PAGES.values(): ..." },
  { name: "test_tam.py", text: 'list(tmp.glob("*.jsonl")); list(tmp.iterdir())' },
  { name: "test_khac.py", text: "import v7_fifo_model" },
];

test("chỉ đổi web hay tài liệu: chạy file test có nhắc tên, file test quét theo loại file và file luôn chạy", () => {
  assert.deepEqual(relatedPythonTests(["cong-no-web-handoff/preview/so-khach-v7-live.html", "docs/x.md"], sample), [
    "test_v7_ledger_api.py", "test_a.py", "test_quet.py", "test_git.py", "test_trang.py",
  ]);
  assert.deepEqual(relatedPythonTests([], sample), ["test_v7_ledger_api.py", "test_quet.py", "test_git.py", "test_trang.py"]);
});

test("đổi Python, SQL, script hay cấu hình, hoặc không biết đã đổi gì: chạy đủ", () => {
  for (const file of ["web/a.py", "schema/b.sql", "schema/c.pgsql", "scripts/d.sh", "e.json", "requirements.txt", ".github/workflows/test.yml", "Dockerfile"]) {
    assert.equal(relatedPythonTests(["preview/a.js", file], sample), null, file);
  }
  assert.equal(relatedPythonTests(null, sample), null);
});

test("check.js: hai file luôn chạy có thật; lượt chạy một phần gọi đúng module, in rõ là chưa đủ", () => {
  for (const name of ALWAYS) assert.ok(fs.existsSync(path.join(TESTS, name)), name);
  assert.equal(pythonPart(["cong-no-web-handoff/web/v7_db.py"]), null);
  const part = pythonPart(["docs/khong-ai-doc.md"]);
  assert.ok(part.args.includes("test_release_paths") && !part.args.some((arg) => arg.endsWith(".py")));
  assert.ok(part.args.length < 40, "chỉ một phần nhỏ của gần 200 file test");
  assert.match(part.note, /chỉ chạy \d+\/\d+ file test/);

  const { exitCode, lines } = summarize([{ name: "test:py   unittest", status: "OK", reason: part.note, partial: true }]);
  assert.equal(exitCode, 0);
  assert.match(lines.at(-1), /^CHƯA ĐỦ: lượt này chỉ chạy một phần test:py;/);
});
