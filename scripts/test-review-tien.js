// DUYET-THEO-LOAI-01: cổng review mã tiền. Lọt thì bản sửa tiền chưa ai đọc lên web thật; chặn oan thì mọi PR đứng lại.
// Repo git thật trong thư mục tạm; không đụng repo này, không ra mạng.

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { isMoney, verdict, changedMoney, moneyId, queuedPr, MONEY_FILES, LEDGER_DISPLAY, APP } = require("./review-tien.js");

const ROOT = path.resolve(__dirname, "..");
const LEDGER_FILE = `${APP}/preview/so-khach-v7-edit-ui.js`;

test("file đụng tiền: SQL ở đâu cũng tính, file Sổ khách mới chưa khai cũng tính, file chỉ trình bày và test thì không", () => {
  for (const file of ["specs/v7-backend/schema-draft.sql", `${APP}/tools/migrations/2027-01-01-x.sql`, LEDGER_FILE, `${APP}/preview/so-khach-v7-phan-moi.js`,
    `${APP}/preview/so-khach-v7-model.js`, `${APP}/web/v7_api_validate.py`, `${APP}/tools/zalo_bot/chon_so.py`, "scripts/review-tien.js"]) assert.equal(isMoney(file), true, file);
  for (const file of [`${APP}/preview/so-khach-v7-pack.js`, `${APP}/preview/so-khach-v7-image-zoom.js`, `${APP}/preview/so-khach-v7-phieu-thu.css`,
    `${APP}/preview/test-so-khach-v7-edit-browser.js`, `${APP}/tests/test_v7_api_validate.py`, "docs/decisions/v6.md", `${APP}/web/v7_presence.py`]) assert.equal(isMoney(file), false, file);
});

// Đổi tên hay tách một file tiền mà quên danh sách thì cổng im lặng bỏ qua file mới.
test("mọi file trong hai danh sách còn tồn tại", () => {
  const listed = [...Object.entries(MONEY_FILES).flatMap(([dir, names]) => names.map((name) => `${APP}/${dir}/${name}`)),
    ...LEDGER_DISPLAY.map((part) => `${APP}/preview/so-khach-v7-${part}.js`)];
  assert.deepEqual(listed.filter((file) => !fs.existsSync(path.join(ROOT, file))), []);
});

test("phán quyết: dấu mới nhất quyết, chưa cho qua hay mã tiền đã đổi thì chặn", () => {
  const mark = (sha, state, at) => ({ sha: sha.repeat(40), state, at });
  const ask = (marks, same = true, money = [LEDGER_FILE]) => verdict({ money, marks, sameMoney: () => same });
  assert.equal(ask([], true, []).ok, true);
  assert.match(ask([]).why, /chưa phiên riêng nào review/);
  assert.equal(ask([mark("a", "SUCCESS", "2027-01-01T01:00:00Z")]).ok, true);
  assert.match(ask([mark("a", "SUCCESS", "2027-01-01T01:00:00Z")], false).why, /mã tiền đã đổi/);
  assert.match(ask([mark("a", "SUCCESS", "2027-01-01T01:00:00Z"), mark("b", "FAILURE", "2027-01-01T02:00:00Z")]).why, /chưa cho qua/);
  assert.equal(ask([mark("b", "FAILURE", "2027-01-01T01:00:00Z"), mark("a", "SUCCESS", "2027-01-01T02:00:00Z")]).ok, true);
});

function repo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "review-tien-"));
  t.after(() => {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      // Windows có lúc còn giữ file object chỉ đọc của git; thư mục tạm để hệ điều hành dọn.
    }
  });
  const git = (args, input) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args],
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

// `ci-ok` gom job này hay chưa thì scripts/test-check-gates.js (A09) kiểm.
test("test.yml gọi cổng ở cả lượt PR lẫn hàng đợi, và đưa đủ biến", () => {
  const job = fs.readFileSync(path.join(ROOT, ".github/workflows/test.yml"), "utf8").split(/^ {2}(?=[\w-]+:$)/m).find((text) => text.startsWith("review-tien:"));
  assert.match(job, /if: github\.event_name == 'pull_request' \|\| github\.event_name == 'merge_group'\n/);
  assert.match(job, /run: node scripts\/review-tien\.js ci\n/);
  for (const name of ["GH_TOKEN", "EVENT", "PR", "QUEUE_REF"]) assert.match(job, new RegExp(`^ +${name}: \\$\\{\\{ `, "m"), name);
  assert.doesNotMatch(job, /continue-on-error/);
});

test("đọc số PR từ tên nhánh của hàng đợi", () => {
  assert.equal(queuedPr("refs/heads/gh-readonly-queue/main/pr-1169-9858ff0eb0e3d8b8d4d1aa815be912bc0e9e9a32"), "1169");
  assert.equal(queuedPr("refs/heads/main"), undefined);
  assert.equal(queuedPr(undefined), undefined);
});
