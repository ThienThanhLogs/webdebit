const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const { manNames, manProblems, textProblems, MUC } = require("./kiem-chung-web.js");

// Bản đồ tính năng của skill kiem-chung-web: mỗi file phải lái được ngay, không thì bản đồ mục dần mà không ai biết.
const good = (page) => [...MUC.slice(0, 2), MUC[2], "```json", JSON.stringify({ page, states: [{ name: "1-mo", steps: [] }] }), "```", MUC[3]].join("\n\n");

test("mọi file bản đồ đủ bốn mục, kịch bản đọc được, có trang, có dữ liệu giả và có trong README", () => {
  assert.ok(manNames().length >= 4, "còn ít nhất bốn màn đầu");
  for (const name of manNames()) assert.deepEqual(manProblems(name), [], name);
});

test("file bản đồ đúng mẫu thì đạt; thiếu mục, sai thứ tự, kịch bản hỏng hay sai tên trang đều bị bắt", () => {
  assert.deepEqual(textProblems("x", good("x.html")), []);
  assert.match(textProblems("x", good("x.html").replace(MUC[3], "## Ghi chú"))[0], /đủ bốn mục/);
  const swapped = good("x.html").replace(MUC[0], "## T").replace(MUC[1], MUC[0]).replace("## T", MUC[1]);
  assert.match(textProblems("x", swapped)[0], /đúng thứ tự/);
  assert.match(textProblems("x", good("y.html"))[0], /"page" phải là "x\.html"/);
  assert.match(textProblems("x", good("x.html").replace('"states":[{', '"states":[{,'))[0], /không đọc được/);
  assert.match(textProblems("x", good("x.html").replace(/```json[\s\S]*```/, ""))[0], /thiếu khối json/);
  assert.match(textProblems("x", [...MUC.slice(0, 3), "```json", '{"page":"x.html","states":[]}', "```", MUC[3]].join("\n"))[0], /ít nhất một trạng thái/);
});

test("màn chưa có bản đồ: báo tên các màn đã có; lái mà --ra nằm trong repo thì từ chối", () => {
  assert.match(manProblems("khong-co-man-nay")[0], /Chưa có bản đồ.*theo-doi-viec/);
  const run = spawnSync(process.execPath, [path.join(__dirname, "kiem-chung-web.js"), "theo-doi-viec", "--ra", path.join(__dirname, "tam")], { encoding: "utf8" });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /--ra phải nằm ngoài repo/);
});

test("--tat-ca đi hết mọi màn dù màn đầu hỏng, cuối cùng nêu tên từng màn hỏng và thoát 1", () => {
  const run = spawnSync(process.execPath, [path.join(__dirname, "kiem-chung-web.js"), "--tat-ca", "--ra", path.join(__dirname, "tam")], { encoding: "utf8" });
  assert.equal(run.status, 1);
  for (const name of manNames()) assert.match(run.stdout, new RegExp(`^=== ${name}$`, "m"), name);
  assert.match(run.stderr, new RegExp(`HỎNG ${manNames().length}/${manNames().length} màn: ${manNames().join(", ")}\\.`));
});
