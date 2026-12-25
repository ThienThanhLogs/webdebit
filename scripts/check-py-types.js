#!/usr/bin/env node
// Kiểu Python bằng pyright (chế độ basic) kiểu "chỉ được giảm": mỗi file có mức trần số lỗi, file mới phải 0 lỗi.
//
//   node scripts/check-py-types.js             kiểm cả phạm vi trong pyrightconfig.json (`npm run check`)
//   node scripts/check-py-types.js --changed   chỉ file .py đã đổi so với origin/main (`npm run lint`)
//   node scripts/check-py-types.js --update    hạ mức trần về số hiện tại (chỉ hạ, không nâng)
//
// Lý do tồn tại: hàm Python của web/ phần lớn đã chú thích kiểu nhưng chưa từng có gì kiểm, nên chú thích sai (hàm luôn
// ném lỗi ghi `-> None`, chữ ký gọi lại thiếu tham số) nằm yên và che mất lỗi thật. Mức trần theo file (cùng mẫu
// `check-css-tokens.js`) để bật được ngay mà không phải sửa hết một lần.
//
// pyright cài từ npm (ghim trong package.json) và KHÔNG nhìn gói Python của máy: `--pythonpath` trỏ vào chỗ không có,
// nên nó chỉ thấy stub thư viện chuẩn đi kèm và mã trong repo. Nhờ vậy số lỗi giống nhau ở máy Windows, CI ubuntu và CI
// windows, dù máy nào cài Pillow hay không. Phiên bản Python và nền tảng cố định trong pyrightconfig.json.
//
// KHÔNG dùng `--threads` của pyright: cùng một mã mà mỗi lượt ra một số lỗi khác (đo 8/12/2026: 709, 718; một luồng là
// 721 ở mọi lượt, kể cả khi đảo thứ tự hay chỉ kiểm một nhóm file). Muốn nhanh thì chạy vài tiến trình một luồng, mỗi
// tiến trình một phần file.

const { execFile, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const CONFIG = path.join(ROOT, "pyrightconfig.json");
const BASELINE = path.join(__dirname, "py-types-baseline.json");
// Đổi một trong các file này thì số lỗi của file không đổi cũng có thể đổi: `--changed` phải kiểm đủ.
const CHECK_ALL_WHEN_CHANGED = ["pyrightconfig.json", "package-lock.json", "scripts/check-py-types.js", "scripts/py-types-baseline.json"];
// Hai tiến trình đã được gần hết phần nhanh thêm (một: ~31 giây, hai: ~21, bốn: ~20), lại ít chiếm máy.
const WORKERS = Math.max(1, Math.min(2, os.availableParallelism()));
const MAX_PLACES = 15;

const posix = (file) => file.split(path.sep).join("/");

// File .py còn tồn tại trong các thư mục `roots` (danh sách `include` của pyrightconfig.json).
const pythonFiles = (files, roots, exists) =>
  [...new Set(files)]
    .filter((file) => file.endsWith(".py") && roots.some((root) => file.startsWith(`${root}/`)) && exists(file))
    .sort();

// File cần kiểm cho `--changed`: null là kiểm đủ.
function pickChanged(changed, roots, exists) {
  if (changed.some((file) => CHECK_ALL_WHEN_CHANGED.includes(file))) return null;
  return pythonFiles(changed, roots, exists);
}

// Chia đều theo lượt cho `parts` tiến trình; bỏ phần rỗng.
const split = (files, parts) =>
  Array.from({ length: parts }, (_, i) => files.filter((_file, n) => n % parts === i)).filter((part) => part.length);

function gitList(args, cwd = ROOT) {
  const run = spawnSync("git", args, { cwd, encoding: "utf-8" });
  return run.error || run.status !== 0 ? null : run.stdout.split("\0").filter(Boolean);
}

// Đã commit trên nhánh + đang sửa + file mới. Không tìm được mốc origin/main (bản clone nông) thì kiểm đủ.
// `--no-renames`: file đổi tên thì thấy cả tên cũ, nên dời một file .py thành .md không bị coi là chỉ đổi tài liệu.
function changedSinceMain(root = ROOT) {
  const base = spawnSync("git", ["merge-base", "HEAD", "origin/main"], { cwd: root, encoding: "utf-8" });
  if (base.error || base.status !== 0) return null;
  const edited = gitList(["diff", "--name-only", "--no-renames", "-z", base.stdout.trim()], root);
  const added = gitList(["ls-files", "--others", "--exclude-standard", "-z"], root);
  return edited && added ? [...edited, ...added] : null;
}

// Một tiến trình pyright trên đúng các file này, trả danh sách lỗi { file, line, rule, message }.
function pyrightProcess(files) {
  const bin = require.resolve("pyright/index.js");
  const noPython = path.join(ROOT, "khong-dung-python-cua-may");
  const args = [bin, "--outputjson", "--pythonpath", noPython, ...files];
  return new Promise((resolve, reject) => {
    execFile(process.execPath, args, { cwd: ROOT, encoding: "utf-8", maxBuffer: 256 * 1024 * 1024 }, (error, stdout, stderr) => {
      // 0: sạch, 1: có lỗi kiểu. Mã khác (cấu hình hỏng, pyright vỡ) không được thành xanh.
      if (error && error.code !== 1) {
        reject(new Error(`pyright không chạy được (mã ${error.code}): ${stderr || stdout || error.message}`));
        return;
      }
      const report = JSON.parse(stdout);
      if (!report.summary?.filesAnalyzed) {
        reject(new Error("pyright không đọc file nào"));
        return;
      }
      resolve(
        report.generalDiagnostics
          .filter((d) => d.severity === "error")
          .map((d) => ({
            file: posix(path.relative(ROOT, d.file)),
            line: d.range.start.line + 1,
            rule: d.rule || "",
            message: d.message.split("\n")[0],
          })),
      );
    });
  });
}

async function runPyright(files) {
  const results = await Promise.all(split(files, WORKERS).map(pyrightProcess));
  return results.flat();
}

const countByFile = (errors) => {
  const counts = {};
  for (const error of errors) counts[error.file] = (counts[error.file] || 0) + 1;
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
};

// So số lỗi với mức trần. `scope` (tập file đã kiểm) null là đã kiểm đủ. File không có trong mức trần có trần 0.
function compare(counts, baseline, scope = null) {
  const over = [];
  const under = [];
  for (const file of [...new Set([...Object.keys(counts), ...Object.keys(baseline)])].sort()) {
    if (scope && !scope.includes(file)) continue;
    const now = counts[file] || 0;
    const cap = baseline[file] || 0;
    if (now > cap) over.push({ file, now, cap });
    else if (now < cap) under.push({ file, now, cap });
  }
  return { over, under };
}

function printOver(over, errors) {
  for (const o of over) {
    console.error(`${o.file}: ${o.now} lỗi kiểu > mức trần ${o.cap}`);
    const places = errors.filter((e) => e.file === o.file);
    for (const p of places.slice(0, MAX_PLACES)) console.error(`  dòng ${p.line}  ${p.message} (${p.rule})`);
    if (places.length > MAX_PLACES) console.error(`  … và ${places.length - MAX_PLACES} chỗ nữa`);
  }
}

async function main(argv) {
  const update = argv.includes("--update");
  const roots = JSON.parse(fs.readFileSync(CONFIG, "utf-8")).include;
  const exists = (file) => fs.existsSync(path.join(ROOT, file));
  let scope = null;
  if (argv.includes("--changed") && !update) {
    const changed = changedSinceMain();
    scope = changed && pickChanged(changed, roots, exists);
    if (scope && !scope.length) {
      console.log("kiểu Python: không file .py nào trong phạm vi đổi so với origin/main");
      return 0;
    }
    if (scope) console.log(`kiểu Python: chỉ kiểm ${scope.length} file đã đổi (\`npm run check\` kiểm đủ)`);
  }

  const listed = scope || gitList(["ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", ...roots]);
  const files = scope || pythonFiles(listed || [], roots, exists);
  if (!files.length) throw new Error("không thấy file .py nào: xem `include` trong pyrightconfig.json");
  const errors = await runPyright(files);
  const counts = countByFile(errors);
  const hasBaseline = fs.existsSync(BASELINE);
  const baseline = hasBaseline ? JSON.parse(fs.readFileSync(BASELINE, "utf-8")) : {};
  const { over, under } = compare(counts, baseline, scope);

  if (update) {
    // Chưa có file mức trần (lần đầu) thì ghi số hiện tại làm mức xuất phát.
    if (over.length && hasBaseline) {
      printOver(over, errors);
      console.error("\nKhông hạ được mức trần khi còn file vượt: sửa các lỗi trên trước (--update không nâng mức).");
      return 1;
    }
    fs.writeFileSync(BASELINE, `${JSON.stringify(counts, null, 2)}\n`);
    console.log(`kiểu Python: đã ghi mức trần mới vào scripts/py-types-baseline.json (${under.length} file hạ)`);
    return 0;
  }

  printOver(over, errors);
  for (const u of under) console.error(`${u.file}: còn ${u.now} lỗi kiểu, mức trần ${u.cap} — tốt, hạ mức trần`);
  if (over.length) {
    console.error("\nLỗi kiểu mới. Sửa chú thích hoặc mã; file mới phải 0 lỗi. Cách đọc: docs/development.md#lint-và-lệnh-check");
  }
  if (under.length) console.error("\nĐã giảm: chạy `node scripts/check-py-types.js --update` rồi commit file mức trần.");
  if (over.length || under.length) return 1;
  console.log(`kiểu Python: ${errors.length} lỗi cũ trong ${Object.keys(counts).length} file, không file nào vượt mức trần`);
  return 0;
}

if (require.main === module) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error) => {
      console.error(error.message);
      process.exit(1);
    },
  );
}

module.exports = { changedSinceMain, pickChanged, split, compare, countByFile, runPyright, CHECK_ALL_WHEN_CHANGED };
