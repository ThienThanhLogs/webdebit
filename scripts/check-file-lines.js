#!/usr/bin/env node
// Trần số dòng của file mã Python/JS (không tính test, file sinh), "chỉ được hạ".
//
//   node scripts/check-file-lines.js            kiểm
//   node scripts/check-file-lines.js --update   hạ mức trần theo số hiện tại (chỉ hạ, không thêm file mới)
//
// Hai ngưỡng:
//   600   file mới, và file lúc đặt mức trần còn từ 600 dòng trở xuống. Chọn 600 vì 8/12/2026 chín phần mười trong 339
//         file mã dưới 555 dòng, chỉ 28 file trên 600: ngưỡng không đòi sửa mã cũ mà vẫn chặn file lớn mới.
//   1000  file lúc đặt mức trần đã trên 600: được dài tới 1000. File đã trên 1000 thì trần là số dòng lúc đó, không
//         được dài thêm; tách bớt thì trần hạ theo.
//
// File mức trần (scripts/file-lines-baseline.json) chỉ chứa các file được hơn 600. Đổi tên một file trong đó thì sửa tay
// khóa cho đúng đường mới, giữ nguyên số: đó là thay đổi người review thấy được.

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const BASELINE = path.join(__dirname, "file-lines-baseline.json");

const NEW_LIMIT = 600;
const FROZEN_ABOVE = 1000;
// Bớt vài dòng ở file lớn chưa đòi sửa file mức trần (nhiều PR cùng sửa một file sẽ đụng nhau ở đó); bớt từ 50 thì đòi.
const SLACK = 50;

const CODE = /\.(py|js|mjs|cjs|gs)$/;
const TEST = /(^|\/)(tests\/|test[-_.])/;
const GENERATED = new Set(["cong-no-web-handoff/preview/so-khach-v7-pack.js"]);

const isCounted = (file) => CODE.test(file) && !TEST.test(file) && !GENERATED.has(file);

const lineCount = (text) => (text ? text.split("\n").length - (text.endsWith("\n") ? 1 : 0) : 0);

// Mức trần mà một file `lines` dòng đáng có trong file mức trần; null là không cần dòng nào (đã dưới ngưỡng chung).
const capFor = (lines) => (lines > FROZEN_ABOVE ? lines : lines > NEW_LIMIT ? FROZEN_ABOVE : null);

// `measured`: { file: số dòng } của mọi file được tính.
function compare(measured, baseline) {
  const over = [];
  const under = [];
  for (const file of [...new Set([...Object.keys(measured), ...Object.keys(baseline)])].sort()) {
    const now = measured[file] || 0;
    const cap = baseline[file] || NEW_LIMIT;
    if (now > cap) over.push({ file, now, cap });
    else if (baseline[file] && (!measured[file] || cap - (capFor(now) || NEW_LIMIT) >= SLACK)) under.push({ file, now, cap });
  }
  return { over, under };
}

// Mức trần mới: lần đầu (`previous` null) ghi mọi file trên ngưỡng; sau đó chỉ hạ hoặc bỏ dòng đã có.
function lowered(measured, previous) {
  const out = {};
  for (const file of Object.keys(previous || measured).sort()) {
    const cap = measured[file] ? capFor(measured[file]) : null;
    if (cap !== null) out[file] = previous ? Math.min(previous[file], cap) : cap;
  }
  return out;
}

function measureRepo() {
  const run = spawnSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf-8", maxBuffer: 64 * 1024 * 1024 });
  if (run.error || run.status !== 0) throw new Error("git ls-files hỏng");
  const measured = {};
  for (const file of run.stdout.split("\0")) {
    if (!isCounted(file) || !fs.existsSync(path.join(ROOT, file))) continue;
    measured[file] = lineCount(fs.readFileSync(path.join(ROOT, file), "utf-8"));
  }
  return measured;
}

function main(argv) {
  const hasBaseline = fs.existsSync(BASELINE);
  const baseline = hasBaseline ? JSON.parse(fs.readFileSync(BASELINE, "utf-8")) : {};
  const measured = measureRepo();
  const { over, under } = compare(measured, baseline);
  const printOver = () => {
    for (const o of over) console.error(`${o.file}: ${o.now} dòng > mức trần ${o.cap}`);
  };

  if (argv.includes("--update")) {
    if (over.length && hasBaseline) {
      printOver();
      console.error("\nKhông hạ được mức trần khi còn file vượt: tách file trước (--update không nâng mức).");
      return 1;
    }
    fs.writeFileSync(BASELINE, `${JSON.stringify(lowered(measured, hasBaseline ? baseline : null), null, 2)}\n`);
    console.log(`độ dài file: đã ghi mức trần mới vào scripts/file-lines-baseline.json (${under.length} file hạ)`);
    return 0;
  }

  printOver();
  for (const u of under) console.error(`${u.file}: còn ${u.now} dòng, mức trần ${u.cap} — tốt, hạ mức trần`);
  if (over.length) {
    console.error(
      `\nFile mã quá dài. Tách theo trách nhiệm ra file mới (không quá ${NEW_LIMIT} dòng) thay vì viết thêm vào file này.`,
    );
  }
  if (under.length) console.error("\nĐã giảm: chạy `node scripts/check-file-lines.js --update` rồi commit file mức trần.");
  if (over.length || under.length) return 1;
  console.log(`độ dài file: ${Object.keys(measured).length} file mã, không file nào vượt mức trần`);
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { isCounted, lineCount, capFor, compare, lowered, NEW_LIMIT, FROZEN_ABOVE, SLACK };
