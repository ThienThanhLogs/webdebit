// Hàng chờ lượt test (LUOT-TEST-01): không quá số chỗ, tiến trình chết thì trả chỗ, và không bao giờ làm test đỏ hay treo.
// Mỗi ca dùng tên làn riêng nên không đụng hàng chờ thật của máy đang chạy test.

const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { HELD, LANES, address, takeTurn } = require("./luot-test.js");

const queued = { timeout: 60_000, skip: address("x") ? false : "máy này không xếp hàng" };
let count = 0;
const lane = () => `thu-${process.pid}-${(count += 1)}`;
const quick = (more) => ({ places: 1, env: {}, maxWaitMs: 5000, say: () => {}, ...more });

// Tiến trình khác xin một chỗ, in "co" khi được rồi giữ tới lúc bị giết. Ca đỏ giữa chừng cũng phải giết nó, không thì cả
// lượt test treo vì tiến trình này còn sống.
async function holder(t, name, places) {
  const child = spawn(process.execPath, ["-e", `
    require(${JSON.stringify(path.join(__dirname, "luot-test.js"))})
      .takeTurn(${JSON.stringify(name)}, { places: ${places}, env: {} })
      .then(() => { console.log("co"); setInterval(() => {}, 1000); });
  `], { stdio: ["ignore", "pipe", "inherit"] });
  t.after(() => child.kill("SIGKILL"));
  await once(child.stdout, "data");
  return child;
}

test("đủ chỗ thì vào ngay; hết chỗ thì chờ tới khi có người trả", queued, async () => {
  const name = lane();
  const first = await takeTurn(name, quick({ places: 2 }));
  const second = await takeTurn(name, quick({ places: 2 }));
  let third = null;
  const notes = [];
  const waiting = takeTurn(name, quick({ places: 2, say: (line) => notes.push(line) })).then((leave) => (third = leave));
  await new Promise((resolve) => setTimeout(resolve, 900));
  assert.equal(third, null, "người thứ ba phải chờ khi hai chỗ đều có người");
  first();
  await waiting;
  assert.deepEqual(notes, [], "vào nhờ có người trả chỗ, không phải vì chờ quá hạn");
  second();
  third();
});

test("tiến trình khác giữ chỗ thì phải chờ; nó bị kill giữa chừng thì chỗ trống lại ngay, không cần dọn gì", queued, async (t) => {
  const name = lane();
  const other = await holder(t, name, 1);
  const notes = [];
  const early = await takeTurn(name, quick({ maxWaitMs: 700, say: (line) => notes.push(line) }));
  early();
  assert.match(notes.at(-1), /chạy luôn/, "chỗ đang bị tiến trình khác giữ");

  other.kill("SIGKILL");
  await once(other, "exit");
  const after = [];
  const leave = await takeTurn(name, quick({ say: (line) => after.push(line) }));
  assert.deepEqual(after, []);
  leave();
});

test("chờ quá hạn thì chạy luôn, có báo, và không giữ chỗ nào", queued, async () => {
  const name = lane();
  const leave = await takeTurn(name, quick());
  const notes = [];
  const env = {};
  const late = await takeTurn(name, quick({ env, maxWaitMs: 600, firstNoteMs: 100, say: (line) => notes.push(line) }));
  assert.equal(env[HELD], undefined);
  assert.match(notes[0], /Chờ lượt test .*1 lượt khác đang chạy/);
  assert.match(notes.at(-1), /chạy luôn/);
  late();
  leave();
});

test("tiến trình con của người đang giữ chỗ không xin thêm, nên cha con không chờ nhau", queued, async () => {
  const name = lane();
  const env = {};
  const leave = await takeTurn(name, quick({ env }));
  assert.equal(env[HELD], name);
  const start = Date.now();
  (await takeTurn(name, quick({ env: { ...env } })))();
  assert.ok(Date.now() - start < 200);
  leave();
  assert.equal(env[HELD], undefined);
});

test("GitHub (CI) không xếp hàng; tên làn viết sai thì báo ngay", async () => {
  const name = lane();
  const leave = await takeTurn(name, quick());
  const start = Date.now();
  (await takeTurn(name, quick({ env: { CI: "true" } })))();
  assert.ok(Date.now() - start < 200);
  leave();
  await assert.rejects(takeTurn("khong-co"), /không có làn "khong-co"/);
});

test("mọi file test trình duyệt đều qua hàng chờ; hai bộ dài đi làn riêng", () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  assert.deepEqual(Object.keys(LANES), ["trinh-duyet", "ca-bo"]);
  assert.match(read("cong-no-web-handoff/preview/shared-browser.js"), /before\(async \(\) => \{ leave = await takeTurn\('trinh-duyet'\); \}\)/);
  assert.match(read("scripts/run-tests.js"), /argv\[2\] === "unit" \? await takeTurn\("ca-bo"\)/);
  assert.match(read("scripts/check.js"), /lane: "ca-bo"/);
});

// Chạy thật: hai lượt `node --test` cùng lúc, mỗi lượt ba file, một làn hai chỗ. Đếm số file cùng nằm trong hàng.
test("hai lượt node --test cùng lúc: không lúc nào quá số chỗ, file nào cũng chạy", queued, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "luot-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const name = lane();
  const log = path.join(dir, "log.txt");
  const files = ["a", "b", "c"].map((id) => {
    const file = path.join(dir, `test-${id}.js`);
    fs.writeFileSync(file, `
      const t = require("node:test"), fs = require("node:fs");
      const { takeTurn } = require(${JSON.stringify(path.join(__dirname, "luot-test.js"))});
      let leave;
      t.before(async () => { leave = await takeTurn(${JSON.stringify(name)}, { places: 2, env: {} }); fs.appendFileSync(${JSON.stringify(log)}, "+"); });
      t.after(() => { fs.appendFileSync(${JSON.stringify(log)}, "-"); leave(); });
      t.test("ca", () => new Promise(resolve => setTimeout(resolve, 250)));
    `);
    return file;
  });
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT; // không thì lượt con tưởng mình là file con của lượt test này
  const run = () => new Promise((resolve) => spawn(process.execPath, ["--test", ...files], { stdio: "ignore", env }).on("exit", resolve));
  assert.deepEqual(await Promise.all([run(), run()]), [0, 0]);
  let now = 0;
  let most = 0;
  const marks = fs.readFileSync(log, "utf8");
  for (const mark of marks) most = Math.max(most, (now += mark === "+" ? 1 : -1));
  assert.equal(marks.length, 12);
  assert.equal(most, 2);
});
