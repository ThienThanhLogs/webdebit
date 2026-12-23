const test = require("node:test");
const assert = require("node:assert/strict");
const { checkInitiative } = require("./check-product-initiatives.js");

const initiative = `# SK-001 · Ví dụ
- ID: SK-001
- Status: discovery
- Updated: 2026-12-22
- Area: Sổ khách
## Problem and outcome
## Evidence and baseline
## Hypothesis and scope
## Success criteria and measurement
## Delivery and validation
- Release evidence: pending
- Validation evidence: pending
## Next step
`;

test("hồ sơ discovery được phép chưa có bằng chứng phát hành/validation", () => {
  assert.deepEqual(checkInitiative("sk-001.md", initiative), []);
});

test("mã, trạng thái, ngày và mục cấu trúc phải hợp lệ", () => {
  assert.equal(checkInitiative("sk-002.md", initiative).length, 1);
  assert.equal(checkInitiative("sk-001.md", initiative.replace("discovery", "done")).length, 1);
  assert.equal(checkInitiative("sk-001.md", initiative.replace("2026-12-22", "2026-02-30")).length, 1);
  assert.equal(checkInitiative("sk-001.md", initiative.replace("## Next step", "")).length, 1);
  assert.equal(checkInitiative("sk-001.md", initiative.replace("Area: Sổ khách", "Area:  ")).length, 1);
  assert.equal(checkInitiative("sk-001.md", initiative + "- Status: backlog\n").length, 1);
});

test("không nhận trạng thái released hoặc validated nếu thiếu bằng chứng tương ứng", () => {
  const released = initiative.replace("discovery", "released");
  assert.equal(checkInitiative("sk-001.md", released).length, 1);
  const validated = released.replace("released", "validated");
  assert.equal(checkInitiative("sk-001.md", validated).length, 2);
  const complete = validated
    .replace("Release evidence: pending", "Release evidence: revision và lượt deploy")
    .replace("Validation evidence: pending", "Validation evidence: kết quả đo tác vụ");
  assert.deepEqual(checkInitiative("sk-001.md", complete), []);
});
