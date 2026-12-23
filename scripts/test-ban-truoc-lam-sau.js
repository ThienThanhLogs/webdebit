// BAN-TRUOC-01: máy nhắc khi sửa mã mà chưa bàn. Hook hỏng thì im lặng cho qua, nên phải có test giữ: đổi tên file hay sửa
// sai điều kiện là máy ngừng nhắc mà không ai biết. Dựng repo git thật trong thư mục tạm, không đụng repo này, không ra mạng.

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { isProduct, findWorktree, hook, record, describe, SMALL_LINES } = require("./ban-truoc-lam-sau.js");
const { FLOW } = require("./keo-main-khi-mo-phien.js");

const ROOT = path.resolve(__dirname, "..");
const PAGE = "cong-no-web-handoff/preview/trang.js";

function git(cwd, ...args) {
  const run = spawnSync("git", ["-c", "user.name=thu", "-c", "user.email=thu@example.test", "-c", "core.autocrlf=false", ...args], { cwd, encoding: "utf8" });
  assert.equal(run.status, 0, `git ${args.join(" ")}: ${run.stderr}`);
  return run.stdout.trim();
}

function put(root, file, text) {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), text);
}

function commit(root, file, text) {
  put(root, file, text);
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", file);
}

// Một repo tạm cho cả file, mỗi test một worktree: gọi git trên Windows chậm, dựng lại cho từng test mất nửa phút.
let main;
before(() => {
  main = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ban-truoc-")));
  git(main, "init", "-q", "-b", "main");
  commit(main, "CLAUDE.md", "quy tắc\n");
  git(main, "update-ref", "refs/remotes/origin/main", "HEAD");
});
after(() => {
  try {
    fs.rmSync(main, { recursive: true, force: true, maxRetries: 3 });
  } catch {
    // Windows có lúc còn giữ file object chỉ đọc của git; thư mục tạm để hệ điều hành dọn.
  }
});

function branch(name) {
  const tree = path.join(main, ".claude", "worktrees", name);
  git(main, "worktree", "add", "-q", tree, "-b", `claude/${name}`, "origin/main");
  return tree;
}

const bash = (cwd, command = "ls") => hook({ cwd, tool_name: "Bash", tool_input: { command } });
const lines = (count) => Array.from({ length: count }, (_, i) => `dòng ${i}\n`).join("");

test("mã sản phẩm: web, preview, tools, schema và mã chạy trên máy chủ; test, dữ liệu giả, mockup, tài liệu thì không", () => {
  for (const file of ["cong-no-web-handoff/web/v7_ledger_api.py", "cong-no-web-handoff/preview/so-khach-v7.css", "cong-no-web-handoff/tools/migrations/x.sql",
    "specs/v7-backend/schema-draft.sql", "scripts/hermes-web/boot.py", "scripts/deploy/hao-release.sh"]) assert.ok(isProduct(file), file);
  for (const file of ["cong-no-web-handoff/tests/test_a.py", "cong-no-web-handoff/tools/test_pg_v7.py", "cong-no-web-handoff/preview/test-a.js",
    "cong-no-web-handoff/preview/ban-thu-du-lieu/a.js", "cong-no-web-handoff/preview/mockups/a/index.html", "cong-no-web-handoff/preview/so-khach-v7-pack.js",
    "cong-no-web-handoff/preview/mockups/DESIGN.md", "scripts/check.js", "scripts/thong-tin-cty/test.js", "docs/a.md", "CLAUDE.md"]) assert.ok(!isProduct(file), file);
});

test("đổi mã sản phẩm chưa ghi thì nhắc; chỉ đọc thêm thì không nhắc lại; sửa tiếp thì nhắc lại; ghi đã thống nhất thì thôi", () => {
  const tree = branch("lon");
  assert.equal(bash(tree), null, "chưa đổi gì");
  put(tree, "docs/a.md", "x");
  put(tree, "cong-no-web-handoff/tests/test_a.py", "x");
  assert.equal(bash(tree), null, "tài liệu và test không tính");
  put(tree, PAGE, "một\n");
  const first = bash(tree);
  assert.equal(first.decision, "block");
  assert.match(first.reason, /claude\/lon vừa đổi mã sản phẩm \(trang\.js\)/);
  assert.match(first.reason, / chot "<mục tiêu>"/);
  assert.match(first.reason, / nho "<đổi gì>"/);
  assert.equal(bash(tree), null, "không đổi thêm thì im");
  put(tree, PAGE, "một\nhai\n");
  assert.equal(bash(tree).decision, "block", "sửa tiếp thì nhắc lại");
  record(findWorktree(tree), ["chot", "Tờ giấy nhớ cho từng khách", "mẫu B"]);
  put(tree, PAGE, lines(SMALL_LINES * 3));
  assert.equal(bash(tree), null, "đã thống nhất thì đổi bao nhiêu cũng không nhắc");
  assert.match(describe(findWorktree(tree)), /đã thống nhất\.\nMục tiêu: Tờ giấy nhớ cho từng khách\nNgười dùng: "mẫu B"/);
});

test("ghi là việc nhỏ thì làm luôn; đổi quá mức của việc nhỏ thì hỏi lại đúng một lần", () => {
  const tree = branch("nho");
  commit(tree, PAGE, lines(SMALL_LINES - 10));
  record(findWorktree(tree), ["nho", "Ẩn cột mã số thuế khi trống"]);
  put(tree, PAGE, lines(SMALL_LINES - 5));
  assert.equal(bash(tree), null, "phần đã commit có tính, nhưng chưa quá mức");
  put(tree, "cong-no-web-handoff/web/moi.py", lines(20));
  const grown = bash(tree);
  assert.match(grown.reason, /ghi là việc nhỏ \("Ẩn cột mã số thuế khi trống"\) nhưng đã đổi 1[67]\d dòng/);
  put(tree, "cong-no-web-handoff/web/moi.py", lines(400));
  assert.equal(bash(tree), null, "đã hỏi rồi thì thôi");
});

test("đứng ở checkout chính mà lệnh hay file sửa nằm trong worktree thì vẫn thấy; chỉ xem, ở main, đang merge thì bỏ qua", () => {
  const tree = branch("noi-dung");
  put(main, PAGE, "ở main\n");
  assert.equal(bash(main), null, "main: không nhắc");
  put(tree, PAGE, "ở nhánh\n");
  assert.equal(bash(main), null, "lệnh không nhắc tới worktree nào");
  assert.match(bash(main, "cd /d/kho/.claude/worktrees/noi-dung && ls").reason, /--worktree "[^"]*\/\.claude\/worktrees\/noi-dung" chot/);
  put(tree, PAGE, "ở nhánh, sửa bằng Edit\n");
  assert.equal(hook({ cwd: main, tool_name: "Edit", tool_input: { file_path: path.join(tree, PAGE) } }).decision, "block");
  put(tree, PAGE, "đang gộp main\n");
  const looked = { cwd: main, tool_name: "Bash", duration_ms: 300, tool_input: { command: "git -C .claude/worktrees/noi-dung diff" } };
  assert.equal(hook(looked, Date.now() + 60000), null, "phiên khác chỉ xem, file ghi từ trước đó: không nhắc");
  assert.equal(hook({ ...looked, duration_ms: 90000 }, Date.now() + 60000).decision, "block", "lệnh chạy lâu, file ghi trong lúc đó: có nhắc");
  put(tree, PAGE, "đang gộp main, ghi thêm\n");
  fs.writeFileSync(path.join(findWorktree(tree).gitDir, "MERGE_HEAD"), "x");
  assert.equal(bash(tree), null, "file đổi do gộp main không phải việc mới");
});

test("ghi: việc nhỏ phải gọn trong một câu, đã thống nhất phải có lời người dùng, không ghi cho main", () => {
  const tree = findWorktree(branch("ghi"));
  assert.throws(() => record(tree, ["nho", "dài ".repeat(60)]), /không phải việc nhỏ/);
  assert.throws(() => record(tree, ["nho", "  "]), /Thiếu nội dung/);
  assert.throws(() => record(tree, ["chot", "Mục tiêu"]), /Thiếu nguyên văn lời người dùng/);
  assert.throws(() => record(findWorktree(main), ["nho", "Đổi chữ"]), /không ghi cho main/);
  assert.throws(() => record(tree, ["chot", "Nút Đóng", "hết", "mẫu B"]), /dấu ngoặc kép bên trong/, "PowerShell cắt câu: báo, không ghi thiếu");
  assert.match(describe(tree), /chưa ghi/);
  record(tree, ["nho", "Đổi chữ nút Thu", "gọn", "hết thành Đóng hết"]);
  assert.match(describe(tree), /Đổi: Đổi chữ nút Thu gọn hết thành Đóng hết$/, "một câu bị cắt thì ghép lại");
});

test("chạy như Claude Code gọi: JSON vào stdin, câu nhắc ra stdout; đầu vào hỏng thì im và thoát 0", () => {
  const tree = branch("goi"), script = path.join(__dirname, "ban-truoc-lam-sau.js");
  const call = (args, input, cwd = tree) => spawnSync(process.execPath, [script, ...args], { cwd, input, encoding: "utf8" });
  put(tree, PAGE, "x\n");
  const out = call(["hook"], JSON.stringify({ cwd: tree, tool_name: "Bash", tool_input: { command: "ls" } }));
  assert.equal(out.status, 0, out.stderr);
  assert.equal(JSON.parse(out.stdout).decision, "block");
  const broken = call(["hook"], "không phải JSON");
  assert.deepEqual([broken.status, broken.stdout], [0, ""]);
  assert.match(call(["nho", "Đổi chữ nút Lưu"]).stdout, /claude\/goi: việc nhỏ\.\nĐổi: Đổi chữ nút Lưu/);
  assert.match(call(["--worktree", tree], "", main).stdout, /Đổi chữ nút Lưu/, "đứng chỗ khác vẫn xem được");
  assert.equal(call(["la"]).status, 1);
});

test("nối dây: .claude/settings.json gọi đúng file đang có, thấy cả lệnh Bash lẫn Edit; lời nhắc mở phiên trỏ đúng skill", () => {
  const { hooks } = JSON.parse(fs.readFileSync(path.join(ROOT, ".claude", "settings.json"), "utf8"));
  const wired = (event) => hooks[event].flatMap((group) => group.hooks.map((item) => ({ matcher: group.matcher, ...item })));
  const [open] = wired("SessionStart"), [after] = wired("PostToolUse");
  assert.deepEqual([open.args, after.args], [["${CLAUDE_PROJECT_DIR}/scripts/keo-main-khi-mo-phien.js"], ["${CLAUDE_PROJECT_DIR}/scripts/ban-truoc-lam-sau.js", "hook"]]);
  for (const item of [open, after]) {
    assert.equal(item.command, "node");
    assert.ok(fs.existsSync(item.args[0].replace("${CLAUDE_PROJECT_DIR}", ROOT)), item.args[0]);
  }
  for (const tool of ["Bash", "PowerShell", "Edit", "Write"]) assert.match(tool, new RegExp(`^(?:${after.matcher})$`));
  const skill = /skill ([a-z-]+)/.exec(FLOW)[1];
  assert.match(fs.readFileSync(path.join(ROOT, ".claude", "skills", skill, "SKILL.md"), "utf8"), new RegExp(`^name: ${skill}$`, "m"));
});
