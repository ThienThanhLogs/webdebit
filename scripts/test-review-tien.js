// DUYET-THEO-LOAI-01: cổng review mã tiền. Lọt thì bản sửa tiền chưa ai đọc lên web thật; chặn oan thì mọi PR đứng lại.
// Repo git thật trong thư mục tạm; không đụng repo này, không ra mạng.

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { isMoney, verdict, changedMoney, moneyId, queuedPr, ci, mark, finish, DECLARED, APP } = require("./review-tien.js");

const ROOT = path.resolve(__dirname, "..");
const LEDGER_FILE = `${APP}/preview/so-khach-v7-edit-ui.js`;

test("file đụng tiền: SQL và mọi file mã chưa khai đều tính, kể cả file mới; file đã khai, test và dữ liệu giả thì không", () => {
  for (const file of ["specs/v7-backend/schema-draft.sql", `${APP}/tools/migrations/2027-01-01-x.sql`, LEDGER_FILE, `${APP}/preview/so-khach-v7-model.js`,
    `${APP}/preview/man-moi.js`, `${APP}/web/v7_viec_moi.py`, `${APP}/tools/thu-muc-moi/viec-moi.sh`, `${APP}/web/v7_inbox.py`, `${APP}/preview/doi-xe-ui.js`,
    `${APP}/web/v7_xlsx_writer.py`, `${APP}/tools/zalo_bot/ke_ds.py`, `${APP}/tools/zalo_bot/ghim.py`,
    `${APP}/tools/zalo_bot/cuoc.py`, `${APP}/tools/zalo_bot/protocol.py`, `${APP}/tools/viec-moi.ps1`, `${APP}/tools/pg_v7_harness.py`,
    `${APP}/tools/test_pg_v7_backend.py`, "scripts/review-tien.js", "scripts/test-review-tien.js"]) assert.equal(isMoney(file), true, file);
  for (const file of [`${APP}/preview/so-khach-v7-pack.js`, `${APP}/preview/so-khach-v7-image-zoom.js`, `${APP}/preview/so-khach-v7-phieu-thu.css`,
    `${APP}/preview/test-so-khach-v7-edit-browser.js`, `${APP}/preview/mockups/a/b.js`, `${APP}/tools/test_pg_v7_backend_price.py`, `${APP}/tools/zalo_bot/kenh/test-core.js`,
    `${APP}/tests/test_v7_api_validate.py`, "docs/decisions/v6.md", `${APP}/web/v7_presence.py`]) assert.equal(isMoney(file), false, file);
});

// File khai không đụng tiền mà về sau có thêm tiền thì cổng im lặng bỏ qua: bỏ file đó khỏi NOT_MONEY.
test("file đã khai không đụng tiền thì còn tồn tại, và trong mã không có trường tiền nào", () => {
  const files = [...DECLARED];
  assert.ok(files.length > 100);
  assert.deepEqual(files.filter((file) => !fs.existsSync(path.join(ROOT, file))), []);
  assert.deepEqual(files.filter((file) => /_vnd(?![a-z])/i.test(fs.readFileSync(path.join(ROOT, file), "utf8"))), []);
});

// Công cụ nạp sổ thật từng mượn hàm của một file test: file được miễn mà mã tiền dùng thì sửa nó là sửa đường ghi tiền.
test("mã tiền không mượn hàm của file được miễn vì là test hay dữ liệu giả", () => {
  const all = execFileSync("git", ["ls-files", `${APP}/web/*.py`, `${APP}/tools/*.py`], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
  const free = new Map(all.filter((file) => !isMoney(file) && !DECLARED.has(file)).map((file) => [path.basename(file, ".py"), file]));
  assert.ok(free.has("v7_live_demo"));
  const real = all.filter((file) => isMoney(file) && !path.basename(file).startsWith("test_"));
  const borrowed = real.flatMap((file) => [...fs.readFileSync(path.join(ROOT, file), "utf8").matchAll(/^\s*(?:from\s+([\w.]+)\s+)?import\s+(\([^)]*\)|[^\n]*)/gm)]
    .flatMap(([, from, names]) => [...(from ?? "").split("."), ...names.split(/\W+/)]).filter((name) => free.has(name)).map((name) => `${file} dùng ${name}`));
  assert.deepEqual(borrowed, []);
});

test("phán quyết: dấu mới nhất quyết, chưa cho qua hay mã tiền đã đổi thì chặn", () => {
  const mark = (sha, state, at) => ({ sha: sha.repeat(40), state, at });
  const ask = (marks, same = true, money = [LEDGER_FILE]) => verdict({ money, marks, sameMoney: () => same });
  const blocked = (result, why) => {
    assert.equal(result.ok, false);
    assert.match(result.why, why);
  };
  assert.equal(ask([], true, []).ok, true);
  blocked(ask([]), /chưa phiên riêng nào review/);
  assert.equal(ask([mark("a", "SUCCESS", "2027-01-01T01:00:00Z")]).ok, true);
  blocked(ask([mark("a", "SUCCESS", "2027-01-01T01:00:00Z")], false), /mã tiền đã đổi/);
  blocked(ask([mark("a", "SUCCESS", "2027-01-01T01:00:00Z"), mark("b", "FAILURE", "2027-01-01T02:00:00Z")]), /chưa cho qua/);
  assert.equal(ask([mark("b", "FAILURE", "2027-01-01T01:00:00Z"), mark("a", "SUCCESS", "2027-01-01T02:00:00Z")]).ok, true);
});

function repo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "review-tien-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  // core.hooksPath: hook git riêng của máy (chạy nền sau mỗi commit) không được chạy ở repo thử, nó còn giữ thư mục lúc dọn.
  const git = (args, input) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", "-c", "core.hooksPath=khong-co", ...args],
    { cwd: dir, encoding: "utf8", input, stdio: ["pipe", "pipe", "ignore"] });
  const commit = (files) => {
    for (const [file, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), text);
    }
    git(["add", "-A"]);
    git(["commit", "-q", "-m", "x"]);
    return git(["rev-parse", "HEAD"]).trim();
  };
  const onMain = (files) => {
    git(["checkout", "-q", "main"]);
    git(["update-ref", "refs/remotes/origin/main", commit(files)]);
    git(["checkout", "-q", "viec"]);
  };
  git(["init", "-q", "-b", "main"]);
  const lines = Array.from({ length: 40 }, (_, i) => `dòng ${i}`);
  git(["update-ref", "refs/remotes/origin/main", commit({ [LEDGER_FILE]: lines.join("\n"), "README.md": "a\n" })]);
  git(["checkout", "-q", "-b", "viec"]);
  const edited = (index, text, from = lines) => from.with(index, text);
  return { git, commit, onMain, lines, edited };
}

test("gộp main hay sửa tài liệu thì dấu review còn; đổi mã tiền, kể cả chỉ thụt lề, thì mất", (t) => {
  const { git, commit, onMain, lines, edited } = repo(t);
  const mine = edited(30, "giá mới");
  const reviewed = commit({ [LEDGER_FILE]: mine.join("\n") });
  assert.deepEqual(changedMoney(reviewed, git).files, [LEDGER_FILE]);
  const id = moneyId(reviewed, git);

  // main đổi chính file đó ở chỗ khác, làm số dòng của phần mình lệch đi.
  onMain({ [LEDGER_FILE]: ["main thêm", "hai dòng", ...lines].join("\n") });
  git(["merge", "-q", "--no-edit", "origin/main"]);
  assert.equal(moneyId("HEAD", git), id);
  assert.equal(moneyId(commit({ "docs/ghi-chu.md": "x\n" }), git), id);

  const now = ["main thêm", "hai dòng", ...mine];
  assert.notEqual(moneyId(commit({ [LEDGER_FILE]: now.with(32, "  giá mới").join("\n") }), git), id);
  assert.notEqual(moneyId(commit({ [LEDGER_FILE]: now.join("\n"), [`${APP}/tools/migrations/2027-01-01-x.sql`]: "select 1;\n" }), git), id);
});

test("dời hay xóa file tiền cũng là đổi mã tiền", (t) => {
  const { git, commit } = repo(t);
  fs.mkdirSync(path.join(git(["rev-parse", "--show-toplevel"]).trim(), "docs"));
  git(["mv", LEDGER_FILE, "docs/cu.md"]);
  assert.deepEqual(changedMoney(commit({}), git).files, [LEDGER_FILE]);
});

test("ghi dấu: đúng commit của PR, và từ chối khi đang đứng ở chính nhánh của PR", () => {
  const sha = "abc1234".padEnd(40, "0");
  const sent = [];
  const at = (branch) => ({ read: () => ({ branch: "claude/viec", shas: [sha] }), branch: () => branch, send: (args) => sent.push(args) });
  assert.throws(() => mark("success", "12", "abc1234", at("claude/viec")), /không tự chấm bài mình/);
  assert.throws(() => mark("success", "12", "fff9999", at("claude/khac")), /không có commit/);
  assert.throws(() => mark("success", "12", "", at("claude/khac")), /Cần số PR và SHA/);
  assert.deepEqual(sent, []);
  assert.match(mark("failure", "12", "abc1234", at("claude/khac")), /PR 12, bản abc12340/);
  assert.deepEqual(sent[0].slice(0, 6), ["api", `repos/{owner}/{repo}/statuses/${sha}`, "-f", "state=failure", "-f", "context=review-tien"]);
});

test("chặn thì thoát khác 0, cho qua thì thoát 0", () => {
  const code = (ok) => spawnSync(process.execPath, ["-e", `require("./scripts/review-tien.js").finish({ ok: ${ok}, text: "x" })`], { cwd: ROOT }).status;
  assert.equal(typeof finish, "function");
  assert.equal(code(false), 1);
  assert.equal(code(true), 0);
  const run = (env) => spawnSync(process.execPath, ["scripts/review-tien.js", "ci"], { cwd: ROOT, env: { ...process.env, PR: "", QUEUE_REF: "", ...env } }).status;
  assert.equal(run({ EVENT: "push" }), 0);
  assert.equal(run({ EVENT: "merge_group" }), 1);
});

// `ci-ok` gom job này hay chưa thì scripts/test-check-gates.js (A09) kiểm.
test("test.yml gọi cổng ở cả lượt PR lẫn hàng đợi, và đưa đủ biến", () => {
  const job = fs.readFileSync(path.join(ROOT, ".github/workflows/test.yml"), "utf8").split(/^ {2}(?=[\w-]+:$)/m).find((text) => text.startsWith("review-tien:"));
  assert.match(job, /if: github\.event_name == 'pull_request' \|\| github\.event_name == 'merge_group'\n/);
  assert.match(job, /run: node scripts\/review-tien\.js ci\n/);
  for (const name of ["GH_TOKEN", "EVENT", "PR", "QUEUE_REF"]) assert.match(job, new RegExp(`^ +${name}: \\$\\{\\{ `, "m"), name);
  assert.doesNotMatch(job, /continue-on-error/);
});

test("thiếu review: hàng đợi thì chặn, lượt CI của PR chỉ nhắc; đủ review thì cả hai cho qua", () => {
  const queue = { EVENT: "merge_group", PR: "", QUEUE_REF: `refs/heads/gh-readonly-queue/main/pr-1169-${"a".repeat(40)}` };
  const pull = { EVENT: "pull_request", PR: "1169", QUEUE_REF: "" };
  const asked = [];
  const answer = (ok) => (number) => {
    asked.push(number);
    return { ok, why: "lý do", money: [LEDGER_FILE] };
  };
  const stopped = ci(queue, answer(false));
  assert.equal(stopped.ok, false);
  assert.match(stopped.text, /^::error::PR 1169 CHƯA merge được: lý do\..*so-khach-v7-edit-ui\.js.*review-tien\.js dat/);
  const told = ci(pull, answer(false));
  assert.equal(told.ok, true);
  assert.match(told.text, /^::notice::PR 1169 CHƯA merge được/);
  for (const env of [queue, pull]) assert.deepEqual(ci(env, answer(true)), { ok: true, text: `PR 1169 đủ điều kiện merge: lý do.\nFile đụng tiền: ${LEDGER_FILE}` });
  assert.deepEqual(asked, ["1169", "1169", "1169", "1169"]);
  assert.throws(() => ci({ ...queue, QUEUE_REF: "refs/heads/main" }, answer(true)), /Không đọc được số PR/);
  assert.equal(ci({ EVENT: "push" }, () => assert.fail("push không hỏi review")).ok, true);
});

test("đọc số PR từ tên nhánh của hàng đợi", () => {
  assert.equal(queuedPr("refs/heads/gh-readonly-queue/main/pr-1169-9858ff0eb0e3d8b8d4d1aa815be912bc0e9e9a32"), "1169");
  assert.equal(queuedPr("refs/heads/main"), undefined);
  assert.equal(queuedPr(undefined), undefined);
});
