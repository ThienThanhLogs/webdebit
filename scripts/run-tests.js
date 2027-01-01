#!/usr/bin/env node
// Chạy bộ test JS theo quy ước tên file, thay cho danh sách chép tay trong package.json
// (trước đây PR nào thêm test cũng sửa cùng một dòng nên các phiên song song hay va nhau).
//
//   node scripts/run-tests.js unit      preview/test-*.js trừ *-browser.js, test-*.js dưới tools/, cộng test ở scripts/
//   node scripts/run-tests.js browser   preview/test-*-browser.js
//
// Thêm `--phan=1/2` thì chỉ chạy một phần (file thứ 1, 3, 5… của danh sách; `2/2` là phần còn lại). CI dùng để chia bộ
// trình duyệt cho hai máy. `--list` in danh sách file sẽ chạy.
//
// Thêm test mới: đặt tên `test-<tên>.js` (hoặc `test-<tên>-browser.js` nếu cần Chromium)
// trong cong-no-web-handoff/preview/ là được chạy, không sửa file này. File `-browser.js` lấy `test` từ
// ./shared-browser.js (thử lại khi Chromium báo ERR_NO_BUFFER_SPACE); test-shared-browser.js chặn file quên điều này.
// Mã Node chạy trên máy chủ (ví dụ kênh bot Zalo, tools/zalo_bot/kenh/) đặt test `test-<tên>.js` cạnh mã, cũng tự được chạy.

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { takeTurn } = require("./luot-test.js");

const ROOT = path.resolve(__dirname, "..");
const PREVIEW = "cong-no-web-handoff/preview";
const TOOLS = "cong-no-web-handoff/tools";

function previewTests(browser) {
  return fs
    .readdirSync(path.join(ROOT, PREVIEW))
    .filter((name) => /^test-.+\.js$/.test(name) && name.endsWith("-browser.js") === browser)
    .sort()
    .map((name) => `${PREVIEW}/${name}`);
}

// test-*.js dưới tools/ (bỏ node_modules); test Python ở tools/ tên test_*.py nên không lẫn.
function toolTests(folder = TOOLS) {
  return fs
    .readdirSync(path.join(ROOT, folder), { withFileTypes: true })
    .filter((entry) => entry.name !== "node_modules")
    .flatMap((entry) => {
      const child = `${folder}/${entry.name}`;
      if (entry.isDirectory()) return toolTests(child);
      return /^test-.+\.js$/.test(entry.name) ? [child] : [];
    })
    .sort();
}

const suites = {
  unit: () => [
    "scripts/claude-review/test.js",
    "scripts/test-ban-truoc-lam-sau.js",
    "scripts/test-business-rules.js",
    "scripts/test-check-css-tokens.js",
    "scripts/test-check-file-lines.js",
    "scripts/test-check-font-size.js",
    "scripts/test-check-gates.js",
    "scripts/test-check-js-types.js",
    "scripts/test-check-product-initiatives.js",
    "scripts/test-check-py-types.js",
    "scripts/test-check-secrets.js",
    "scripts/test-flaky-repeat.js",
    "scripts/test-keo-main-khi-mo-phien.js",
    "scripts/test-kiem-chung-web.js",
    "scripts/test-luot-test.js",
    "scripts/test-mot-cua-nhap-lieu.js",
    "scripts/test-py-tests-lien-quan.js",
    "scripts/test-quet-bo-cuc.js",
    "scripts/test-review-tien.js",
    "scripts/test-soi-web-that.js",
    "scripts/test-thu-ghi-staging.js",
    "scripts/test-xem-truc-tiep.js",
    "scripts/thong-tin-cty/test.js",
    ...previewTests(false),
    ...toolTests(),
  ],
  browser: () => previewTests(true),
};

// Viết sai thì dừng hẳn: chạy thiếu file mà vẫn báo xanh là lỗi không ai thấy.
function takePart(files, spec) {
  const [, part, total] = (/^(\d+)\/(\d+)$/.exec(spec) || []).map(Number);
  if (!(part >= 1 && part <= total)) return null;
  return files.filter((_, index) => index % total === part - 1);
}

const suite = suites[process.argv[2]];
if (!suite) {
  console.error(`Cách dùng: node scripts/run-tests.js <${Object.keys(suites).join("|")}> [--phan=1/2] [--list]`);
  process.exit(2);
}
const partArg = process.argv.find((arg) => arg.startsWith("--phan"));
const files = partArg === undefined ? suite() : takePart(suite(), partArg.slice("--phan=".length));
if (!files || !files.length) {
  console.error(files ? `${partArg}: phần này không có file nào` : `${partArg} sai: viết --phan=<phần>/<tổng>, ví dụ --phan=1/2`);
  process.exit(2);
}
if (process.argv.includes("--list")) {
  console.log(files.join("\n"));
  process.exit(0);
}

async function main() {
  // Bộ trình duyệt không giữ chỗ ở đây: từng file tự xin chỗ của mình (preview/shared-browser.js).
  const leave = process.argv[2] === "unit" ? await takeTurn("ca-bo") : () => {};
  const run = spawnSync(process.execPath, ["--test", ...files], { cwd: ROOT, stdio: "inherit" });
  leave();
  process.exit(run.status ?? 1);
}
main();
