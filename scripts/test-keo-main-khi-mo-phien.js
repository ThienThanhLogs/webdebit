// BAN-TRUOC-01 (6): mở phiên thì checkout chính tự kéo lên main mới nhất, và không bao giờ đè việc người dùng đang sửa dở.
// Dựng "GitHub" giả là một repo bare trong thư mục tạm; không đụng repo này, không ra mạng.

const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { update } = require("./keo-main-khi-mo-phien.js");

function git(cwd, ...args) {
  const run = spawnSync("git", ["-c", "user.name=thu", "-c", "user.email=thu@example.test", "-c", "core.autocrlf=false", ...args], { cwd, encoding: "utf8" });
  assert.equal(run.status, 0, `git ${args.join(" ")}: ${run.stderr}`);
  return run.stdout.trim();
}

const write = (root, file, text) => fs.writeFileSync(path.join(root, file), text);
const read = (root, file) => fs.readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");

test("mở phiên: kéo checkout chính lên main; không đè file sửa dở, không đụng nhánh khác, mất mạng thì bỏ qua", () => {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "mo-phien-")));
  const origin = path.join(base, "origin.git"), main = path.join(base, "chinh"), other = path.join(base, "phien-khac");
  const publish = (files) => {
    for (const [file, text] of Object.entries(files)) write(other, file, text);
    git(other, "add", "-A");
    git(other, "commit", "-q", "-m", "đổi");
    git(other, "push", "-q", "origin", "HEAD:main");
  };
  const head = (root) => git(root, "rev-parse", "HEAD");
  try {
    git(base, "init", "-q", "--bare", "-b", "main", origin);
    git(base, "clone", "-q", origin, other);
    publish({ "CLAUDE.md": "quy tắc 1\n", "ma.js": "1\n" });
    git(base, "clone", "-q", "-b", "main", origin, main);
    assert.equal(update(main), "", "đã mới nhất thì không nói gì");

    publish({ "CLAUDE.md": "quy tắc 2\n", "ma.js": "2\n" });
    assert.match(update(main), /kéo lên main mới nhất \(1 thay đổi\)\. Quy tắc đổi ở: CLAUDE\.md\.$/);
    assert.equal(read(main, "CLAUDE.md"), "quy tắc 2\n");

    const tree = path.join(main, ".claude", "worktrees", "viec");
    git(main, "worktree", "add", "-q", tree, "-b", "claude/viec");
    publish({ "ma.js": "3\n" });
    assert.match(update(tree), /\(1 thay đổi\)\.$/, "phiên mở trong worktree cũng kéo checkout chính");
    assert.deepEqual([head(main) === head(other), read(tree, "ma.js")], [true, "2\n"], "worktree của việc khác giữ nguyên");

    publish({ "CLAUDE.md": "quy tắc 3\n" });
    const before = head(main);
    write(main, "CLAUDE.md", "người dùng đang sửa\n");
    assert.match(update(main), /đi sau main 1 thay đổi và chưa kéo lên được: .*CLAUDE\.md/);
    assert.deepEqual([read(main, "CLAUDE.md"), head(main)], ["người dùng đang sửa\n", before], "không đè, không đổi gì");

    git(main, "checkout", "-q", "--", "CLAUDE.md");
    git(main, "switch", "-q", "-c", "nhanh-khac");
    assert.deepEqual([update(main), head(main)], ["", before], "checkout chính không ở main thì để yên");
    git(main, "switch", "-q", "main");
    git(main, "remote", "set-url", "origin", path.join(base, "khong-co.git"));
    assert.deepEqual([update(main), head(main)], ["", before], "không tới được GitHub thì phiên vẫn mở");
    assert.equal(update(base), "", "ngoài repo git");
  } finally {
    try {
      fs.rmSync(base, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      // Windows có lúc còn giữ file object chỉ đọc của git; thư mục tạm để hệ điều hành dọn.
    }
  }
});
