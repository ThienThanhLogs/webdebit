// VIEC-KHONG-ROI-01: máy soi việc rơi giữa chừng. Soi thiếu thì việc mất mà không ai biết, soi thừa thì người dùng thôi đọc.
// Repo git thật trong thư mục tạm; không đụng repo này, không ra mạng.

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { sort, isStray, keep, forClaude, readWorktrees, readBranches, command, CHECK, SHOWN } = require("./viec-do-dang.js");
const { record, describe, findWorktree } = require("./ban-truoc-lam-sau.js");

const NOW = Date.parse("2027-01-10T05:00:00Z");
const ago = (days) => NOW - days * 86400000;
const keys = (list) => list.map((item) => item.key);
const card = (id, col, title, days = 2) => ({ id, col, title, note: "", updated: ago(days) / 1000 });

test("rơi giữa chừng: file chưa commit và commit chưa vào PR để quá một ngày; đang làm thì không báo", () => {
  const { dropped } = sort({
    worktrees: [
      { name: "bo-quen", branch: "claude/bo-quen", files: 3, touched: ago(4) },
      { name: "dang-lam", branch: "claude/dang-lam", files: 2, touched: ago(0.2) },
      { name: "sach", branch: "claude/sach", files: 0, touched: 0 },
    ],
    branches: [
      { name: "claude/chua-pr", commits: 2, committed: ago(7) },
      { name: "claude/vua-commit", commits: 1, committed: ago(0.5) },
      { name: "claude/dang-lam", commits: 1, committed: ago(3) },
    ],
  }, NOW);
  assert.deepEqual(keys(dropped), ["thu-muc:bo-quen", "nhanh:claude/chua-pr"]);
  assert.match(dropped[0].text, /3 file chưa commit, để 4 ngày/);
});

test("PR đứng yên quá ba ngày thì báo, xung đột thì chỉ chờ một ngày", () => {
  const pr = (number, days, mergeable) => ({ number, title: "x", updatedAt: new Date(ago(days)).toISOString(), mergeable });
  const { dropped } = sort({ open: [pr(1, 2, "MERGEABLE"), pr(2, 2, "CONFLICTING"), pr(3, 5, "MERGEABLE"), pr(4, 0.5, "CONFLICTING")] }, NOW);
  assert.deepEqual(keys(dropped), ["pr:2", "pr:3"]);
});

test("lỗi tiền đứng đầu, kể cả khi mới có thẻ mà chưa có nhánh hay PR nào", () => {
  const found = sort({
    worktrees: [{ name: "a", files: 1, touched: ago(2) }],
    cards: [card("v1", "quyet", "Đổi màu nút"), card("v2", "quyet", "Lỗi tiền: cộng thiếu phụ phí"), card("v3", "sap", "Lỗi tiền: gõ nhầm giá"),
      card("v4", "dang", "Lỗi tiền: đang sửa", 0.2), card("v5", "sap", "Màn mới"), card("v6", "xong", "Lỗi tiền: đã sửa")],
  }, NOW);
  assert.deepEqual([keys(found.waiting), keys(found.dropped)], [["the:v2", "the:v1"], ["the:v3", "thu-muc:a"]]);
});

test("hẹn kiểm lại: tới ngày mới nhắc, đánh dấu xong thì thôi", () => {
  const read = (text) => CHECK.exec(text)?.slice(1, 3);
  assert.deepEqual(read("- [ ] Kiểm lại 2027-01-06: đếm số ghi chú."), ["2027-01-06", "đếm số ghi chú."]);
  assert.equal(read("- [x] Kiểm lại 2027-01-06: đếm số ghi chú."), undefined);
  assert.equal(read("- [ ] Kiểm lại YYYY-MM-DD: <đếm gì>"), undefined);
  const { due } = sort({ checks: [{ file: "b.md", date: "2027-01-11", text: "mai" }, { file: "a.md", date: "2027-01-10", text: "hôm nay" }] }, NOW);
  assert.deepEqual(keys(due), ["a.md"]);
});

test("nhánh đã vào PR thì không phải việc rơi; làm thêm sau khi PR đóng hay chưa đẩy lên GitHub thì phải báo", () => {
  const branch = { tip: "aaa", committed: ago(2) };
  const closed = (days, headRefOid = "bbb") => ({ headRefOid, closedAt: new Date(ago(days)).toISOString() });
  assert.equal(isStray(branch, [], true), true, "đã đẩy mà chưa mở PR");
  assert.equal(isStray(branch, [closed(1, "aaa")], true), false, "đúng commit của PR đã merge");
  assert.equal(isStray(branch, [closed(1)], true), false, "PR nhận thêm commit trên GitHub rồi mới merge");
  assert.equal(isStray(branch, [closed(3)], true), true, "commit sau khi PR đã đóng");
  assert.equal(isStray(branch, [{ headRefOid: "bbb", closedAt: null }], true), false, "PR còn mở đã giữ việc này");
  assert.equal(isStray(branch, [{ headRefOid: "bbb", closedAt: null }], false), true, "commit chỉ nằm ở máy này");
});

test("báo tối đa ba dòng, không có gì thì im, đọc thiếu nguồn thì nói ra", () => {
  const nothing = { waiting: [], dropped: [], due: [], missing: [] };
  const many = Array.from({ length: SHOWN + 2 }, (_, i) => ({ key: `the:${i}`, text: `việc ${i}` }));
  assert.equal(forClaude(nothing), "");
  const text = forClaude({ waiting: many, dropped: many, due: many, missing: [] });
  assert.equal(text.split("\n").filter((row) => row.startsWith("- ")).length, 3);
  assert.match(text, /việc 2; và 2 việc nữa\. Quá 3 việc đang chờ: .*không chặn/);
  assert.match(forClaude({ ...nothing, missing: ["GitHub"] }), /không đọc được GitHub nên danh sách có thể thiếu/);
});

test("trên repo git thật: thấy file chưa commit, bỏ qua nhánh cất giữ, ẩn được tới ngày hẹn, nhắc khi việc mới chưa hẹn kiểm lại", async (t) => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "viec-roi-")));
  t.after(() => {
    try {
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      // Windows có lúc còn giữ file object chỉ đọc của git; thư mục tạm để hệ điều hành dọn.
    }
  });
  const git = (cwd, ...args) => {
    const run = spawnSync("git", ["-c", "user.name=thu", "-c", "user.email=thu@example.test", "-c", "core.autocrlf=false", ...args], { cwd, encoding: "utf8" });
    assert.equal(run.status, 0, `git ${args.join(" ")}: ${run.stderr}`);
  };
  git(root, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(root, "a.md"), "1\n");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "đầu");
  git(root, "update-ref", "refs/remotes/origin/main", "HEAD");
  git(root, "branch", "luu/ban-cu");
  const tree = path.join(root, ".claude", "worktrees", "viec");
  git(root, "worktree", "add", "-q", tree, "-b", "claude/viec");
  fs.mkdirSync(path.join(tree, "mới"));
  fs.writeFileSync(path.join(tree, "mới", "giá lạ.js"), "1\n");
  fs.rmSync(path.join(tree, "a.md"));

  const read = (...args) => command("git", args, { cwd: root });
  const seen = (await readWorktrees(read)).find((item) => item.name === "viec");
  assert.deepEqual([seen.branch, seen.files, seen.touched > 0], ["claude/viec", 2, true]);
  assert.deepEqual((await readBranches(read)).map((item) => item.name), ["claude/viec"]);

  const dir = path.join(root, ".git"), kept = () => JSON.parse(fs.readFileSync(path.join(dir, "viec-do-dang.json"), "utf8"));
  assert.match(keep(dir, ["thu-muc:viec", "chờ kế toán", "2027-01-20"], NOW), /tới 2027-01-20/);
  const dropped = (now) => keys(sort({ worktrees: [{ ...seen, touched: ago(3) }], kept: kept() }, now).dropped);
  assert.deepEqual([dropped(NOW), dropped(NOW + 11 * 86400000)], [[], ["thu-muc:viec"]], "hết hẹn thì hiện lại");
  for (const wrong of [["viec", "lý do"], ["pr:1", " "], ["pr:1", "lý do", "2027-01-10"], ["pr:1", "lý do", "mai"]]) assert.throws(() => keep(dir, wrong, NOW));

  record(findWorktree(tree), ["chot", "mục tiêu", "chọn B"]);
  assert.match(describe(findWorktree(tree)), /Chưa hẹn ngày kiểm lại/);
  fs.writeFileSync(path.join(tree, "a.md"), "1\n- [ ] Kiểm lại 2027-01-20: đếm lượt dùng.\n");
  assert.doesNotMatch(describe(findWorktree(tree)), /Chưa hẹn/);

  // Nối dây lúc mở phiên. Repo này không có GitHub, không có bảng việc: phải nói là đọc thiếu chứ không im lặng.
  const env = { ...process.env, CLAUDE_PROJECT_DIR: root, WEBDEBIT_WEB_URL: "" };
  const opened = spawnSync(process.execPath, [path.join(__dirname, "keo-main-khi-mo-phien.js")], { env, encoding: "utf8" });
  const said = JSON.parse(opened.stdout).hookSpecificOutput.additionalContext;
  assert.match(said, /Mỗi việc hỏi từng câu, chờ trả lời mới sửa/);
  assert.match(said, /Nếu mơ hồ chỉ hỏi mở về lần gần nhất rồi dừng/);
  assert.match(said, /không đọc được (?=.*GitHub)(?=.*bảng Theo dõi việc).* nên danh sách có thể thiếu/);
});
