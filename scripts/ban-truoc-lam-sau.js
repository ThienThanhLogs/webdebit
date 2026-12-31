#!/usr/bin/env node
// BAN-TRUOC-01: việc mới thì bàn trước, làm sau (docs/decisions/ban-truoc-01.md, skill ban-truoc-lam-sau).
//
//   node scripts/ban-truoc-lam-sau.js                                      xem điều đã ghi cho nhánh này
//   node scripts/ban-truoc-lam-sau.js nho "<đổi gì, một câu>"              việc nhỏ hoặc lỗi rõ đã xác nhận phạm vi
//   node scripts/ban-truoc-lam-sau.js chot "<mục tiêu>" "<lời người dùng>" việc mới: người dùng đã chọn
//   node scripts/ban-truoc-lam-sau.js hook                                 .claude/settings.json gọi sau mỗi lệnh
//
// Thêm `--worktree <đường dẫn>` để ghi cho worktree khác thư mục đang đứng.
//
// Hook xem file thật đã đổi (git status), không xem tên công cụ: ngày 23/12/2026 gần như mọi phiên sửa mã bằng lệnh Bash,
// chỉ 2 phiên dùng Edit/Write. Nó chỉ nhắc Claude: không hỏi người dùng, không hoàn lại file nào, lỗi gì cũng cho qua.
// Điều đã ghi nằm trong thư mục git của worktree, không vào repo.

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const PATHS = ["cong-no-web-handoff", "specs/v7-backend", "scripts"];
const PRODUCT = /^(?:cong-no-web-handoff\/(?:web|preview|tools|schema)|specs\/v7-backend|scripts\/(?:deploy|hermes-[a-z]+|thong-tin-cty))\//;
const NOT_PRODUCT = /(?:^|\/)(?:tests?|mockups|ban-thu-du-lieu|docs)\/|(?:^|\/)test[-_.][^/]*$|\/so-khach-v7-pack\.(?:js|css)$|\.(?:md|txt|png|jpe?g|svg|woff2?)$/i;
// 59 PR có mã sản phẩm từ 17/12 tới 24/12/2026: một phần tư dưới 76 dòng, một nửa dưới 281 dòng.
const SMALL_LINES = 150;
const SMALL_SENTENCE = 200;
// Lệnh vừa chạy được coi là đã sửa file khi file ghi sau lúc lệnh bắt đầu; nới thêm vài giây cho lúc hook khởi động.
const SLACK_MS = 5000;
const NOTES = "ban-truoc-lam-sau.json";
const REMINDED = "ban-truoc-lam-sau-da-nhac.json";

const isProduct = (file) => PRODUCT.test(file) && !NOT_PRODUCT.test(file);
const slashes = (file) => file.replace(/\\/g, "/");

// Đọc thẳng file của git thay vì gọi git: hook chạy sau mỗi lệnh nên phải nhanh.
function findWorktree(start) {
  for (let dir = path.resolve(start); ; dir = path.dirname(dir)) {
    const dot = path.join(dir, ".git");
    if (fs.existsSync(dot)) {
      const gitDir = fs.statSync(dot).isDirectory() ? dot : path.resolve(dir, fs.readFileSync(dot, "utf8").replace(/^gitdir:\s*/, "").trim());
      return { root: dir, gitDir, branch: /^ref: refs\/heads\/(.+)$/m.exec(fs.readFileSync(path.join(gitDir, "HEAD"), "utf8"))?.[1] };
    }
    if (dir === path.dirname(dir)) return null;
  }
}

// Checkout chính của một worktree (hay chính nó).
const mainCheckout = (tree) => tree.gitDir.replace(/[\\/]\.git(?:[\\/]worktrees[\\/][^\\/]+)?$/, "");

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return {};
  }
}

function writeFor(tree, name, value) {
  const file = path.join(tree.gitDir, name);
  fs.writeFileSync(file, JSON.stringify({ ...readJson(file), [tree.branch]: value }, null, 1));
}

const noteOf = (tree) => readJson(path.join(tree.gitDir, NOTES))[tree.branch];

function git(root, args) {
  // Không khóa index: lệnh git của Claude có thể đang chạy cùng lúc.
  const run = spawnSync("git", ["--no-optional-locks", "-C", root, ...args], { encoding: "utf8", timeout: 8000, windowsHide: true, maxBuffer: 64 << 20 });
  return run.status === 0 ? run.stdout : null;
}

function changedProduct(root) {
  const out = git(root, ["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all", "--", ...PATHS]) || "";
  return out.split("\0").filter(Boolean).map((line) => ({ file: line.slice(3), isNew: line.startsWith("??") })).filter((item) => isProduct(item.file));
}

// Lần ghi mới nhất vào mã sản phẩm. Phiên chỉ xem worktree của phiên khác, hay chỉ chạy test, thì không bị nhắc.
const lastWrite = (root, items) => Math.max(0, ...items.map(({ file }) => fs.statSync(path.join(root, file), { throwIfNoEntry: false })?.mtimeMs ?? 0));

// Số dòng mã sản phẩm nhánh này đã đổi so với chỗ tách khỏi main, gồm cả phần chưa commit và file mới.
function linesChanged(root, items) {
  const tracked = git(root, ["diff", "--numstat", "--no-renames", "--merge-base", "origin/main", "--", ...PATHS])
    ?? git(root, ["diff", "--numstat", "--no-renames", "HEAD", "--", ...PATHS]) ?? "";
  const counted = tracked.split("\n").map((line) => line.split("\t")).filter(([, , file]) => file && isProduct(file))
    .reduce((sum, [added, removed]) => sum + (Number(added) || 0) + (Number(removed) || 0), 0);
  return items.filter((item) => item.isNew).reduce((sum, { file }) => sum + fs.readFileSync(path.join(root, file), "utf8").split("\n").length, counted);
}

const MID_OPERATION = ["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply"];

function commandFor(tree, cwd) {
  const here = cwd && path.resolve(cwd) === tree.root && fs.existsSync(path.join(tree.root, "scripts", path.basename(__filename)));
  return here ? `node scripts/${path.basename(__filename)}` : `node "${slashes(__filename)}" --worktree "${slashes(tree.root)}"`;
}

function reminder(tree, cwd, since) {
  if (!tree?.branch || tree.branch === "main" || MID_OPERATION.some((name) => fs.existsSync(path.join(tree.gitDir, name)))) return null;
  const note = noteOf(tree);
  if (note?.loai === "chot") return null;
  const items = changedProduct(tree.root);
  if (!items.length) return null;
  const reminded = readJson(path.join(tree.gitDir, REMINDED))[tree.branch];
  const written = lastWrite(tree.root, items);
  if (written < since || written === reminded?.ghi || (note && reminded?.lon)) return null;
  const lines = note ? linesChanged(tree.root, items) : 0;
  const grown = lines > SMALL_LINES;
  writeFor(tree, REMINDED, { ghi: written, lon: grown });
  if (note && !grown) return null;
  const command = commandFor(tree, cwd);
  const agreed = `${command} chot "<mục tiêu>" "<nguyên văn lời người dùng chọn>"`;
  if (note) {
    return `Nhánh ${tree.branch} ghi là việc nhỏ ("${note.cau}") nhưng đã đổi ${lines} dòng mã sản phẩm (BAN-TRUOC-01). Vẫn đúng một việc như câu đó thì làm tiếp, không cần ghi lại. `
      + `Đã thành việc khác hoặc đổi cách người dùng làm: dừng sửa, theo skill ban-truoc-lam-sau, người dùng chọn xong thì ghi: ${agreed}`;
  }
  const names = items.slice(0, 3).map((item) => path.posix.basename(item.file)).join(", ") + (items.length > 3 ? ` và ${items.length - 3} file nữa` : "");
  return `Nhánh ${tree.branch} vừa đổi mã sản phẩm (${names}) mà chưa ghi việc này đã thống nhất với người dùng chưa (BAN-TRUOC-01, skill ban-truoc-lam-sau).\n`
    + `- Việc mới, đổi cách dùng, hoặc người dùng chê mà chưa nói rõ muốn gì: dừng sửa. Nói lại mục tiêu, đưa bản phác, chờ người dùng chọn, rồi ghi: ${agreed}\n`
    + `- Việc nhỏ hoặc lỗi rõ, nói hết trong một câu: ghi rồi làm tiếp: ${command} nho "<đổi gì>"`;
}

// Worktree mà lệnh vừa chạy có thể đã sửa: nơi đang đứng, file được sửa, và worktree được gọi tên trong lệnh.
function worktreesTouched({ cwd, tool_input: input = {} }) {
  const trees = [cwd, input.file_path && path.dirname(input.file_path), input.notebook_path && path.dirname(input.notebook_path)]
    .filter((dir) => dir && fs.existsSync(dir)).map(findWorktree).filter(Boolean);
  const main = trees[0] && mainCheckout(trees[0]);
  for (const [, name] of String(input.command || "").matchAll(/\.claude[\\/]+worktrees[\\/]+([\w.-]+)/g)) {
    const dir = main && path.join(main, ".claude", "worktrees", name);
    if (dir && fs.existsSync(path.join(dir, ".git"))) trees.push(findWorktree(dir));
  }
  return [...new Map(trees.map((tree) => [tree.gitDir, tree])).values()];
}

function hook(input, now = Date.now()) {
  const since = now - (input.duration_ms || 0) - SLACK_MS;
  const reasons = worktreesTouched(input).map((tree) => reminder(tree, input.cwd, since)).filter(Boolean);
  return reasons.length ? { decision: "block", reason: reasons.join("\n\n") } : null;
}

function record(tree, [kind, ...parts], now = new Date()) {
  // PowerShell 5 cắt tham số ở dấu " nằm bên trong: một câu thì ghép lại được, hai câu thì không biết chỗ chia.
  if (kind === "chot" && parts.length > 2) throw new Error("Nhận được hơn hai câu: dấu ngoặc kép bên trong làm lệnh bị cắt. Trong câu dùng «…» thay cho dấu ngoặc kép.");
  const [cau = "", loi = ""] = (kind === "nho" ? [parts.join(" ")] : parts).map((part) => part.replace(/\s+/g, " ").trim());
  if (!tree?.branch || tree.branch === "main") throw new Error("Chỉ ghi cho nhánh của việc đang làm, không ghi cho main.");
  if (!cau) throw new Error('Thiếu nội dung: nho "<đổi gì, một câu>" hoặc chot "<mục tiêu>" "<lời người dùng>".');
  if (kind === "nho" && cau.length > SMALL_SENTENCE) throw new Error(`Không nói hết trong một câu ${SMALL_SENTENCE} ký tự thì không phải việc nhỏ: bàn trước theo skill ban-truoc-lam-sau.`);
  if (kind === "chot" && !loi) throw new Error("Thiếu nguyên văn lời người dùng chọn. Chưa có câu trả lời thì chưa ghi, chưa sửa mã.");
  writeFor(tree, NOTES, { loai: kind, cau, ...(kind === "chot" && { loi }), luc: now.toISOString() });
}

// VIEC-KHONG-ROI-01: việc mới nào cũng có ngày xem lại có ai dùng không; viec-do-dang.js nhắc khi tới ngày.
const NO_CHECK_DATE = "Chưa hẹn ngày kiểm lại. Trước khi mở PR, thêm vào spec hoặc quyết định của việc này một dòng: - [ ] Kiểm lại YYYY-MM-DD: <đếm gì, ở đâu>; không ai dùng thì đề xuất bỏ.";

function hasCheckDate(root) {
  const added = git(root, ["diff", "--unified=0", "--merge-base", "origin/main", "--", "*.md"]);
  // Không so được với main thì không nhắc sai.
  return added === null || /^\+\s*- \[ \] Kiểm lại \d{4}-\d{2}-\d{2}: /m.test(added);
}

function describe(tree) {
  const note = tree?.branch && noteOf(tree);
  if (!note) return `Nhánh ${tree?.branch || "(không rõ)"}: chưa ghi việc này nhỏ hay đã thống nhất.`;
  if (note.loai !== "chot") return `Nhánh ${tree.branch}: việc nhỏ.\nĐổi: ${note.cau}`;
  return `Nhánh ${tree.branch}: đã thống nhất.\nMục tiêu: ${note.cau}\nNgười dùng: "${note.loi}"${hasCheckDate(tree.root) ? "" : `\n${NO_CHECK_DATE}`}`;
}

function main(argv) {
  if (argv[0] === "hook") {
    try {
      const answer = hook(JSON.parse(fs.readFileSync(0, "utf8")));
      if (answer) process.stdout.write(JSON.stringify(answer));
    } catch {
      // Nhắc là phần thêm: hỏng thì để Claude làm tiếp, không chặn việc.
    }
    return;
  }
  const at = argv.indexOf("--worktree");
  const tree = findWorktree(at < 0 ? process.cwd() : argv[at + 1]);
  const args = at < 0 ? argv : argv.toSpliced(at, 2);
  if (args.length && !["nho", "chot"].includes(args[0])) throw new Error(`Không có lệnh "${args[0]}": dùng nho, chot, hoặc để trống để xem.`);
  if (args.length) record(tree, args);
  console.log(describe(tree));
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

module.exports = { isProduct, findWorktree, mainCheckout, hook, record, describe, SMALL_LINES };
