const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pickChanged, split, compare, countByFile, runPyright } = require("./check-py-types.js");

const ROOTS = ["cong-no-web-handoff/web", "cong-no-web-handoff/tools"];
const there = () => true;

test("--changed: chỉ lấy file .py còn tồn tại trong phạm vi", () => {
  const changed = [
    "cong-no-web-handoff/web/a.py",
    "cong-no-web-handoff/web/a.py",
    "cong-no-web-handoff/tools/zalo_bot/b.py",
    "cong-no-web-handoff/tools/da-xoa.py",
    "cong-no-web-handoff/tests/c.py",
    "cong-no-web-handoff/preview/d.js",
  ];
  assert.deepEqual(pickChanged(changed, ROOTS, (file) => !file.endsWith("da-xoa.py")), [
    "cong-no-web-handoff/tools/zalo_bot/b.py",
    "cong-no-web-handoff/web/a.py",
  ]);
  assert.deepEqual(pickChanged(["README.md"], ROOTS, there), []);
});

test("--changed: đổi cấu hình, phiên bản hay mức trần thì kiểm đủ", () => {
  for (const file of ["pyrightconfig.json", "package-lock.json", "scripts/py-types-baseline.json"]) {
    assert.equal(pickChanged([file], ROOTS, there), null, file);
  }
});

test("chia file cho các tiến trình: đủ mỗi file đúng một lần, không có phần rỗng", () => {
  assert.deepEqual(split(["a", "b", "c", "d", "e"], 4), [["a", "e"], ["b"], ["c"], ["d"]]);
  assert.deepEqual(split(["a"], 4), [["a"]]);
  assert.deepEqual(split([], 4), []);
});

test("mức trần theo file: file mới phải 0 lỗi, tăng thì đỏ, giảm thì đòi hạ", () => {
  const counts = countByFile([{ file: "a.py" }, { file: "a.py" }, { file: "moi.py" }]);
  assert.deepEqual(counts, { "a.py": 2, "moi.py": 1 });
  assert.deepEqual(compare(counts, { "a.py": 2 }).over, [{ file: "moi.py", now: 1, cap: 0 }]);
  assert.deepEqual(compare(counts, { "a.py": 1, "moi.py": 1 }).over, [{ file: "a.py", now: 2, cap: 1 }]);
  assert.deepEqual(compare({}, { "a.py": 3 }).under, [{ file: "a.py", now: 0, cap: 3 }]);
});

test("--changed không đòi hạ mức trần của file nó không kiểm", () => {
  const baseline = { "a.py": 2, "b.py": 5 };
  assert.deepEqual(compare({ "a.py": 2 }, baseline, ["a.py"]), { over: [], under: [] });
  assert.equal(compare({}, baseline).under.length, 2);
});

test("pyright chạy thật: bắt được lỗi kiểu, không cần gói Python của máy", async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "pyright-gate-"));
  try {
    const file = path.join(folder, "loi.py");
    // `khong_co_goi_nay` không cài ở đâu cả: không được tính là lỗi.
    fs.writeFileSync(file, "import khong_co_goi_nay\n\n\ndef f() -> int:\n    return 'chu'\n");
    const errors = await runPyright([file]);
    assert.deepEqual(errors.map((e) => [e.line, e.rule]), [[5, "reportReturnType"]]);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});
