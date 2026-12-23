const test = require("node:test");
const assert = require("node:assert/strict");
const { checkInitiative, badCheckLines } = require("./check-product-initiatives.js");

const initiative = `# SK-001 · Ví dụ
- ID: SK-001
- Status: van-de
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

test("hồ sơ ở bước vấn đề được phép chưa có bằng chứng phát hành/validation", () => {
  assert.deepEqual(checkInitiative("sk-001.md", initiative), []);
});

test("mã, trạng thái, ngày và mục cấu trúc phải hợp lệ", () => {
  assert.equal(checkInitiative("sk-002.md", initiative).length, 1);
  assert.equal(checkInitiative("sk-001.md", initiative.replace("van-de", "released")).length, 1);
  assert.equal(checkInitiative("sk-001.md", initiative.replace("2026-12-22", "2026-02-30")).length, 1);
  assert.equal(checkInitiative("sk-001.md", initiative.replace("## Next step", "")).length, 1);
  assert.equal(checkInitiative("sk-001.md", initiative.replace("Area: Sổ khách", "Area:  ")).length, 1);
  assert.equal(checkInitiative("sk-001.md", initiative + "- Status: chon\n").length, 1);
});

test("không nhận bước lên web, có dùng nếu thiếu bằng chứng hoặc chưa hẹn ngày kiểm lại", () => {
  const live = initiative.replace("van-de", "len-web").replace("Release evidence: pending", "Release evidence: bản và lượt deploy");
  assert.deepEqual(checkInitiative("sk-001.md", live).map(error => /ngày kiểm lại/.test(error)), [true]);
  assert.deepEqual(checkInitiative("sk-001.md", live + "- [ ] Kiểm lại 2027-01-13: đếm lượt dùng.\n"), []);
  const used = initiative.replace("van-de", "co-dung");
  assert.equal(checkInitiative("sk-001.md", used).length, 2);
  const complete = used
    .replace("Release evidence: pending", "Release evidence: revision và lượt deploy")
    .replace("Validation evidence: pending", "Validation evidence: kết quả đo tác vụ");
  assert.deepEqual(checkInitiative("sk-001.md", complete), []);
});

test("dòng hẹn kiểm lại sai mẫu bị bắt; câu hướng dẫn và dòng đã kiểm xong thì không", () => {
  const good = ["- [ ] Kiểm lại 2027-01-06: đếm số ghi chú", "- [x] Kiểm lại: xong", "- [ ] Kiểm lại YYYY-MM-DD: <đếm gì>", "- [ ] việc khác"];
  const bad = ["- [ ] Kiểm lại 6/1/2027: đếm", "- [ ] Kiểm lại 2027-02-30: đếm", "- [ ] kiểm lại 2027-01-06: đếm", "- [ ] Kiểm lại 2027-01-06"];
  assert.deepEqual(badCheckLines([...good, ...bad].join("\n")), bad);
});
