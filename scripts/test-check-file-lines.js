const test = require("node:test");
const assert = require("node:assert/strict");
const { isCounted, lineCount, capFor, compare, lowered, NEW_LIMIT, FROZEN_ABOVE, SLACK } = require("./check-file-lines.js");

test("chỉ đếm file mã: test và file gói sinh không tính", () => {
  assert.ok(isCounted("cong-no-web-handoff/web/v7_ledger_api.py"));
  assert.ok(isCounted("scripts/check.js"));
  assert.ok(isCounted("cong-no-web-handoff/tools/zalo_bot/kenh/kenh.mjs"));
  assert.ok(!isCounted("cong-no-web-handoff/tests/test_v7_ledger_api.py"));
  assert.ok(!isCounted("cong-no-web-handoff/preview/test-so-khach-v7.js"));
  assert.ok(!isCounted("cong-no-web-handoff/tools/test_pg_v7.py"));
  assert.ok(!isCounted("cong-no-web-handoff/preview/so-khach-v7-pack.js"));
  assert.ok(!isCounted("docs/development.md"));
  assert.ok(!isCounted("cong-no-web-handoff/preview/so-khach-v7.css"));
});

test("đếm dòng: dòng trống cuối file không tính thêm", () => {
  assert.equal(lineCount(""), 0);
  assert.equal(lineCount("a\nb\n"), 2);
  assert.equal(lineCount("a\nb"), 2);
  assert.equal(lineCount("a\r\nb\r\n"), 2);
});

test("file mới không quá ngưỡng chung; file lớn có mức trần không được vượt", () => {
  assert.equal(compare({ "moi.py": NEW_LIMIT }, {}).over.length, 0);
  assert.deepEqual(compare({ "moi.py": NEW_LIMIT + 1 }, {}).over, [{ file: "moi.py", now: NEW_LIMIT + 1, cap: NEW_LIMIT }]);
  const baseline = { "vua.py": FROZEN_ABOVE, "to.py": 1554 };
  assert.equal(compare({ "vua.py": FROZEN_ABOVE, "to.py": 1554 }, baseline).over.length, 0);
  assert.deepEqual(
    compare({ "vua.py": FROZEN_ABOVE + 1, "to.py": 1555 }, baseline).over.map((o) => o.file),
    ["to.py", "vua.py"],
  );
});

test("giảm ít thì không đòi sửa mức trần, giảm nhiều, tụt dưới ngưỡng hoặc xóa file thì đòi", () => {
  const baseline = { "to.py": 1554, "vua.py": FROZEN_ABOVE };
  const under = (measured) => compare(measured, baseline).under.map((u) => u.file);
  assert.deepEqual(under({ "to.py": 1554 - SLACK + 1, "vua.py": 700 }), []);
  assert.deepEqual(under({ "to.py": 1554 - SLACK, "vua.py": 700 }), ["to.py"]);
  assert.deepEqual(under({ "to.py": 1554, "vua.py": NEW_LIMIT }), ["vua.py"]);
  assert.deepEqual(under({ "to.py": 1554 }), ["vua.py"]);
});

test("--update chỉ hạ hoặc bỏ dòng; lần đầu mới ghi mọi file trên ngưỡng", () => {
  assert.equal(capFor(NEW_LIMIT), null);
  assert.equal(capFor(NEW_LIMIT + 1), FROZEN_ABOVE);
  assert.equal(capFor(FROZEN_ABOVE + 1), FROZEN_ABOVE + 1);
  assert.deepEqual(lowered({ "a.py": 1554, "b.py": 601, "c.py": 600 }, null), { "a.py": 1554, "b.py": FROZEN_ABOVE });
  const previous = { "a.py": 1554, "b.py": FROZEN_ABOVE, "xoa.py": 1200 };
  assert.deepEqual(lowered({ "a.py": 1300, "b.py": 400, "moi.py": 900 }, previous), { "a.py": 1300 });
});
