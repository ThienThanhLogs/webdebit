#!/usr/bin/env node
// Lệnh lái của skill `kiem-chung-web`: dựng bản thử một màn (giao diện thật + dữ liệu giả) rồi đi hết kịch bản khai trong
// file bản đồ của màn đó, để lại ảnh và báo cáo làm bằng chứng.
//
//   node scripts/kiem-chung-web.js --kiem-song                     kiểm trước khi lái: Chromium, bản đồ, dữ liệu giả
//   node scripts/kiem-chung-web.js <màn> --ra <thư mục ngoài repo>  lái một màn, ví dụ `theo-doi-viec`
//   node scripts/kiem-chung-web.js --tat-ca --ra <thư mục ngoài repo>  lái mọi màn có bản đồ (job đêm chạy lệnh này)
//
// Bản đồ: `.claude/skills/kiem-chung-web/man/<màn>.md`. Trang: `preview/<màn>.html`; dữ liệu giả:
// `preview/ban-thu-du-lieu/<màn>.js`. Kịch bản là khối json dưới mục "## Ảnh chụp giao diện" của file bản đồ, do
// `scripts/ui-capture.js` chạy (nó luôn thoát 0); lệnh này đọc `report.json` và thoát 1 khi có bước không chạy được hay
// lỗi JS trên trang, để bằng chứng hỏng không lọt qua vì không ai đọc báo cáo.
"use strict";
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const MAN = path.join(ROOT, ".claude", "skills", "kiem-chung-web", "man");
const PREVIEW = path.join(ROOT, "cong-no-web-handoff", "preview");
// Bốn mục mỗi file bản đồ phải có, đúng thứ tự: có gì, vào bằng đường nào, lái thế nào, chỗ nào hay lừa.
const MUC = ["## Có gì", "## Vào bằng đường nào", "## Ảnh chụp giao diện", "## Chỗ hay lừa"];

const manNames = () => fs.readdirSync(MAN).filter((f) => f.endsWith(".md") && f !== "README.md").map((f) => f.slice(0, -3)).sort();

// Lỗi trong chữ của một file bản đồ (bốn mục, khối kịch bản), bằng câu sửa được ngay. Mảng rỗng là đạt.
function textProblems(name, text) {
  const out = [];
  const at = MUC.map((h) => text.split("\n").findIndex((line) => line.trim() === h));
  if (at.includes(-1) || at.some((line, i) => i && line < at[i - 1])) out.push(`man/${name}.md cần đủ bốn mục đúng thứ tự: ${MUC.join(", ")}.`);
  const block = /```json\s*\n([\s\S]*?)\n```/.exec(text.slice(Math.max(0, text.indexOf(MUC[2]))));
  let capture = null;
  try {
    capture = block && JSON.parse(block[1]);
  } catch (error) {
    out.push(`man/${name}.md: khối json của kịch bản không đọc được (${error.message}).`);
  }
  if (!block) out.push(`man/${name}.md: mục "${MUC[2]}" thiếu khối json kịch bản.`);
  if (capture && capture.page !== `${name}.html`) out.push(`man/${name}.md: "page" phải là "${name}.html" (bản thử lệnh này dựng).`);
  if (capture && !(Array.isArray(capture.states) && capture.states.length)) out.push(`man/${name}.md: kịch bản cần ít nhất một trạng thái trong "states".`);
  return out;
}

// Mọi lỗi của bản đồ một màn: chữ trong file, trang, dữ liệu giả, dòng trong README.
function manProblems(name) {
  const file = path.join(MAN, `${name}.md`);
  if (!fs.existsSync(file)) return [`Chưa có bản đồ man/${name}.md; các màn đã có: ${manNames().join(", ")}.`];
  const out = textProblems(name, fs.readFileSync(file, "utf8"));
  if (!fs.existsSync(path.join(PREVIEW, `${name}.html`))) out.push(`Không có trang preview/${name}.html: tên file bản đồ phải trùng tên trang.`);
  if (!fs.existsSync(path.join(PREVIEW, "ban-thu-du-lieu", `${name}.js`))) {
    out.push(`Thiếu dữ liệu giả preview/ban-thu-du-lieu/${name}.js: viết file này trước (chỉ dữ liệu bịa) rồi mới lái được màn.`);
  }
  const index = fs.readFileSync(path.join(MAN, "README.md"), "utf8");
  if (!index.includes(`](${name}.md)`)) out.push(`man/README.md chưa có dòng trỏ tới ${name}.md.`);
  return out;
}

function chromiumProblem() {
  try {
    const exe = require("playwright").chromium.executablePath();
    return fs.existsSync(exe) ? null : "Chưa cài Chromium của Playwright: chạy `npx playwright install chromium`.";
  } catch (error) {
    return `Không nạp được playwright (${error.message.split("\n")[0]}): chạy \`npm ci --ignore-scripts\` ở gốc repo.`;
  }
}

function kiemSong() {
  const problems = [chromiumProblem(), ...manNames().flatMap(manProblems)].filter(Boolean);
  if (problems.length) {
    problems.forEach((line) => console.error(`LỖI: ${line}`));
    return 1;
  }
  console.log(`Sẵn sàng lái. Màn có bản đồ: ${manNames().join(", ")}.`);
  return 0;
}

function lai(name, outDir) {
  const problems = [chromiumProblem(), ...manProblems(name)].filter(Boolean);
  const out = outDir && path.resolve(outDir);
  if (!out) problems.push("Cần --ra <thư mục> để đặt bản thử và bằng chứng.");
  else if (!path.relative(ROOT, out).startsWith("..") && !path.isAbsolute(path.relative(ROOT, out))) {
    problems.push("--ra phải nằm ngoài repo: ảnh và bản thử không commit (dùng thư mục tạm của phiên).");
  }
  if (problems.length) {
    problems.forEach((line) => console.error(`LỖI: ${line}`));
    return 1;
  }
  const { build } = require(path.join(PREVIEW, "ban-thu.js"));
  const data = fs.readFileSync(path.join(PREVIEW, "ban-thu-du-lieu", `${name}.js`), "utf8");
  const proof = path.join(out, "bang-chung", name);
  fs.mkdirSync(proof, { recursive: true });
  fs.writeFileSync(path.join(out, `${name}.html`), build({ page: `${name}.html`, data }));
  const run = spawnSync(process.execPath, [path.join(__dirname, "ui-capture.js"), "--spec", path.join(MAN, `${name}.md`),
    "--root", out, "--out", proof, "--label", "after"], { cwd: ROOT, stdio: "inherit" });
  const reportFile = path.join(proof, "report.json");
  if (run.status !== 0 || !fs.existsSync(reportFile)) {
    console.error(`LỖI: ui-capture không chạy xong (mã thoát ${run.status}).`);
    return 1;
  }
  const failed = JSON.parse(fs.readFileSync(reportFile, "utf8")).flatMap((r) => [
    ...(r.stepError ? [`${r.name} ${r.viewport.join("x")}: ${r.stepError}`] : []),
    ...r.errors.map((e) => `${r.name} ${r.viewport.join("x")}: lỗi JS trên trang: ${e}`),
  ]);
  failed.forEach((line) => console.error(`HỎNG: ${line}`));
  console.log(`Bằng chứng: ${proof} (ảnh từng trạng thái, checks.md, report.json). Bản thử: ${path.join(out, `${name}.html`)}`);
  if (failed.length) return 1;
  console.log("Mọi bước của kịch bản chạy được, trang không lỗi JS. Xem ảnh từng trạng thái trước khi kết luận.");
  return 0;
}

// Lái mọi màn có bản đồ (job đêm, hoặc khi rà cả web). Không dừng ở màn đỏ đầu tiên: một lượt phải cho biết hết các
// màn hỏng, không phải sửa xong màn này mới thấy màn sau.
function laiTatCa(outDir) {
  const names = manNames();
  const hong = names.filter((name) => {
    console.log(`\n=== ${name}`);
    return lai(name, outDir) !== 0;
  });
  if (hong.length) console.error(`\nHỎNG ${hong.length}/${names.length} màn: ${hong.join(", ")}.`);
  else console.log(`\nCả ${names.length} màn lái được.`);
  return hong.length ? 1 : 0;
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  const at = argv.indexOf("--ra");
  const name = argv.find((a, i) => !a.startsWith("--") && (at < 0 || i !== at + 1));
  if (argv.includes("--kiem-song")) process.exit(kiemSong());
  if (argv.includes("--tat-ca")) process.exit(laiTatCa(at >= 0 ? argv[at + 1] : null));
  if (!name) {
    console.error("Cách dùng: node scripts/kiem-chung-web.js --kiem-song | <màn> --ra <thư mục ngoài repo> | --tat-ca --ra <thư mục ngoài repo>");
    process.exit(64);
  }
  process.exit(lai(name, at >= 0 ? argv[at + 1] : null));
}

module.exports = { manNames, manProblems, textProblems, MUC };
