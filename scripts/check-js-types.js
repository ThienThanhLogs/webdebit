#!/usr/bin/env node
// Kiểu JavaScript: `tsc` đọc JSDoc, chỉ báo lỗi ở file có `// @ts-check` (tsconfig.json: allowJs, checkJs tắt).
//
//   node scripts/check-js-types.js
//
// Bật trước cho các model tính tiền: ở đó một `null` lọt vào phép cộng là số tiền sai mà không ai báo. File đã bật thì
// không được tắt (danh sách MONEY_MODELS); file khác trong preview/ muốn bật chỉ cần thêm dòng `// @ts-check` ở đầu.
// Không bật noImplicitAny: tham số chưa chú thích là `any`, chỉ kiểm những gì suy ra được và null (strictNullChecks).

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const PREVIEW = "cong-no-web-handoff/preview";

const MONEY_MODELS = [
  "bang-thu-model.js",
  "cong-no-format.js",
  "dashboard-v7-model.js",
  "debit-note-v4.js",
  "debit-note-nhieu-thang.js",
  "doi-xe-model.js",
  "doi-xe-thu-model.js",
  "so-khach-v7-gia-la.js",
  "so-khach-v7-model.js",
  "so-khach-v7-phi-model.js",
  "thu-chi-model.js",
].map((name) => `${PREVIEW}/${name}`);

// `tsc` chỉ nhận chỉ thị trong các chú thích đứng trước dòng mã đầu tiên.
function hasTsCheck(text) {
  const head = /^(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*(?:\n|$))*/.exec(text.replace(/^\uFEFF/, ""))[0];
  return /^\s*\/\/\s*@ts-check\b/m.test(head);
}

// Đúng `include`/`exclude` của tsconfig.json: ngoài đó thì `tsc` không đọc file, chỉ thị thành vô nghĩa.
const inTscScope = (file) =>
  path.posix.dirname(file) === PREVIEW && !/^(test-.*|so-khach-v7-pack\.js)$/.test(path.posix.basename(file));

// `files`: [{ name, text }] của mọi .js đang theo dõi. Trả các câu báo, rỗng là đạt.
function pragmaProblems(files, required = MONEY_MODELS) {
  const checked = new Set(files.filter((f) => hasTsCheck(f.text)).map((f) => f.name));
  const problems = required
    .filter((name) => !checked.has(name))
    .map((name) => `${name}: model tính tiền phải giữ \`// @ts-check\` ở đầu file (danh sách trong scripts/check-js-types.js)`);
  for (const name of [...checked].sort()) {
    // File gói sinh chép nguyên dòng chỉ thị của file nguồn vào giữa thân, không tính.
    if (!inTscScope(name) && !name.endsWith("/so-khach-v7-pack.js")) {
      problems.push(`${name}: có \`// @ts-check\` nhưng nằm ngoài phạm vi tsconfig.json nên không được kiểm`);
    }
  }
  return problems;
}

function trackedJs() {
  const run = spawnSync("git", ["ls-files", "-z", "*.js"], { cwd: ROOT, encoding: "utf-8" });
  if (run.error || run.status !== 0) throw new Error("git ls-files hỏng");
  return run.stdout
    .split("\0")
    .filter((name) => name && fs.existsSync(path.join(ROOT, name)))
    .map((name) => ({ name, text: fs.readFileSync(path.join(ROOT, name), "utf-8") }));
}

// `bin/tsc` không nằm trong "exports" của gói typescript: đi từ package.json.
function tscBin() {
  const pkg = require.resolve("typescript/package.json");
  return path.join(path.dirname(pkg), require(pkg).bin.tsc);
}

function main() {
  const problems = pragmaProblems(trackedJs());
  for (const problem of problems) console.error(problem);
  const run = spawnSync(process.execPath, [tscBin(), "-p", "tsconfig.json", "--pretty", "false"], { cwd: ROOT, stdio: "inherit" });
  if (run.error) console.error(`không chạy được tsc: ${run.error.message}`);
  if (problems.length || run.status !== 0) return 1;
  console.log("kiểu JS: tsc sạch trên mọi file có // @ts-check");
  return 0;
}

if (require.main === module) process.exit(main());

module.exports = { hasTsCheck, pragmaProblems, inTscScope, MONEY_MODELS };
