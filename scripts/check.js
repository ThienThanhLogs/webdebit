#!/usr/bin/env node
// Một lệnh kiểm duy nhất cho cả Python và JavaScript: `npm run check`.
//
// Lý do tồn tại: trước đây lint không có, còn test thì phải nhớ hai lệnh ở hai
// thư mục khác nhau (`py -3.13 -m unittest` trong cong-no-web-handoff, `npm test`
// ở gốc). Agent và người đều dễ bỏ sót một nửa. CI gọi đúng lệnh này, nên thứ
// chạy xanh ở máy là thứ chạy xanh trên GitHub.
//
//   node scripts/check.js            chạy tất cả
//   node scripts/check.js --lint     chỉ lint (nhanh, dùng khi đang sửa)
//   node scripts/check.js --skip=test:py[,test:browser]
//                                    bỏ bước theo mã (chữ đầu tên bước). CI dùng: job JS (ubuntu, Windows)
//                                    bỏ test:py vì job `python` đã chạy unittest (ubuntu 3.12–3.14, Windows 3.14).
//   node scripts/check.js --py-lien-quan
//                                    nhánh không đổi mã Python, SQL hay cấu hình thì test:py chỉ chạy file test có đọc
//                                    file vừa đổi (py-tests-lien-quan.js). `npm run check:may` dùng; GitHub chạy đủ bộ.
//
// Trên PC, test:py và test:js chờ tới lượt nếu nhiều phiên cùng chạy (luot-test.js, LUOT-TEST-01).
//
// Mã thoát khác 0 nếu bất kỳ bước nào hỏng. Thiếu công cụ bước cần (Python, Chromium) là hỏng, không
// phải bỏ qua (audit 19/11/2026, A11): trước đó máy thiếu công cụ vẫn thoát 0 dù không chạy tầng test.
// Chỉ bước bỏ bằng `--skip` là bỏ có chủ đích: không làm hỏng, nhưng tổng kết in "CHƯA ĐỦ" kèm mã bước. Bước chạy một phần
// (`--py-lien-quan`) cũng vậy.

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { changedSinceMain } = require("./check-py-types.js");
const { takeTurn } = require("./luot-test.js");
const { relatedPythonTests } = require("./py-tests-lien-quan.js");

const ROOT = path.resolve(__dirname, "..");
const HANDOFF = path.join(ROOT, "cong-no-web-handoff");

function parseSkipKeys(argv) {
  return argv
    .filter((a) => a.startsWith("--skip="))
    .flatMap((a) => a.slice("--skip=".length).split(","))
    .map((k) => k.trim())
    .filter(Boolean);
}

// Hai đường cùng chỉ một thư mục (so theo đường thật; Windows không phân biệt hoa thường, có tên ngắn kiểu RUNNER~1).
function sameDir(a, b) {
  try {
    const norm = (p) => fs.realpathSync.native(p).toLowerCase();
    return norm(a) === norm(b);
  } catch {
    return path.resolve(a) === path.resolve(b);
  }
}

// Các gốc có thể giữ .venv: checkout đang chạy, rồi checkout chính khi đang ở worktree. Worktree
// (.claude/worktrees/<tên>) không có .venv riêng; thiếu gốc thứ hai thì ruff và Python rơi về bản cài chung
// của máy, lệch bản CI ghim (đỏ oan bước lint:py ở mọi phiên chạy trong worktree).
function venvRoots(root = ROOT) {
  const roots = [root];
  const common = spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: root, encoding: "utf-8" });
  if (!common.error && common.status === 0) {
    const main = path.dirname(common.stdout.trim());
    if (!sameDir(main, root)) roots.push(main);
  }
  return roots;
}

// File chạy trong .venv (Windows: Scripts/<tên>.exe, nơi khác: bin/<tên>); null khi không gốc nào có.
function venvExecutable(name) {
  for (const r of venvRoots()) {
    for (const c of [path.join(r, ".venv", "Scripts", `${name}.exe`), path.join(r, ".venv", "bin", name)]) {
      if (fs.existsSync(c)) return c;
    }
  }
  return null;
}

// Ruff nằm trong .venv của dự án khi chạy ở máy, nằm trên PATH khi chạy trong CI.
function ruffCommand() {
  return venvExecutable("ruff") || "ruff";
}

// Ba bẫy máy dev từng chỉ nằm trong ghi chú (ruff lệch bản CI, file mới chưa `git add`, `bash` là WSL) nay do chính
// lệnh này chặn hoặc tự tránh: ghi chú thì phải có người nhớ đọc, còn bước kiểm thì không ai lách được.

// Bản ruff CI ghim trong requirements-dev.txt; null khi không đọc được dòng ghim.
function ruffPin(requirementsText) {
  const pin = /^ruff==([\w.]+)/m.exec(requirementsText);
  return pin && pin[1];
}

// Ruff khác bản ghim báo lỗi không có thật ở file không ai sửa (ví dụ I001 khi luật xếp import đổi giữa hai bản):
// không gốc nào (venvRoots) có .venv thì `ruff` rơi về bản cài chung của máy. Trả câu báo, hoặc false khi khớp hay không so được
// (không chạy được ruff thì để bước lint:py tự báo).
function ruffMismatch(versionOutput, pin) {
  const have = /ruff (\d[\w.]*)/.exec(versionOutput || "");
  if (!have || !pin || have[1] === pin) return false;
  return (
    `ruff đang dùng là ${have[1]}, CI ghim ${pin} (requirements-dev.txt); bản lệch báo lỗi không có thật. ` +
    "Chạy cả lệnh trong môi trường đúng bản: `uv run --no-project --python 3.14 --with-requirements requirements.txt " +
    "--with-requirements requirements-dev.txt node scripts/check.js`, hoặc cài lại requirements-dev.txt vào .venv"
  );
}

// File mới chưa `git add` (không tính file .gitignore bỏ qua). Nhiều bước chỉ quét file Git đang theo dõi
// (check-doc-links, check-secrets --all, test_release_paths…), nên file chưa add làm máy xanh mà CI đỏ.
function untrackedFiles(root) {
  const listed = spawnSync("git", ["ls-files", "--others", "--exclude-standard", "-z"], { cwd: root, encoding: "utf-8" });
  if (listed.error || listed.status !== 0) return [];
  return listed.stdout.split("\0").filter(Boolean);
}

function untrackedReason(files) {
  if (!files.length) return false;
  const shown = files.slice(0, 5).join(", ") + (files.length > 5 ? ` và ${files.length - 5} file nữa` : "");
  return (
    `${files.length} file mới chưa \`git add\`: ${shown}. Các bước quét theo Git bỏ qua file chưa add, nên máy xanh mà CI đỏ. ` +
    "`git add` rồi chạy lại; file không thuộc repo thì đưa vào .gitignore"
  );
}

// Trên Windows, `bash` gọi từ PowerShell hay cmd là trình khởi chạy WSL trong System32: nó không hiểu đường dẫn và
// biến môi trường Windows, làm đỏ oan các test chạy đoạn shell thật (kịch bản release, agent Zalo). Thư mục `bin` của
// Git for Windows có bash dùng được; đặt nó lên đầu PATH của mọi bước. Null khi không phải Windows hoặc không thấy.
function gitBashDir() {
  if (process.platform !== "win32") return null;
  const probe = spawnSync("git", ["--exec-path"], { encoding: "utf-8" });
  if (probe.error || probe.status !== 0) return null;
  // <gốc Git>/<mingw64|ucrt64|…>/libexec/git-core → <gốc Git>/bin
  const dir = path.resolve(probe.stdout.trim(), "..", "..", "..", "bin");
  return fs.existsSync(path.join(dir, "bash.exe")) ? dir : null;
}

// Bản sao env có `dir` đứng đầu PATH. Khóa PATH trên Windows thường viết "Path": sửa đúng khóa đang có.
function withPathFirst(env, dir) {
  if (!dir) return env;
  const key = Object.keys(env).find((k) => k.toUpperCase() === "PATH") || "PATH";
  return { ...env, [key]: env[key] ? `${dir}${path.delimiter}${env[key]}` : dir };
}

// Trình thông dịch Python: .venv của dự án khi có, nếu không thì cái nào trên
// PATH chạy được. Thử thật bằng `--version` thay vì đoán theo nền tảng, vì trên
// Windows `python` thường là stub của Microsoft Store (gọi là hỏng) còn trên
// runner CI thì `python` lại đúng là bản setup-python vừa cài.
function pythonCommand() {
  const venv = venvExecutable("python");
  if (venv) return { cmd: venv, args: [] };

  // Môi trường đang kích hoạt (CI chạy qua `uv run`, nó đặt VIRTUAL_ENV). Phải
  // đứng trước `python3`: venv trên Windows không có python3.exe, nên `python3`
  // sẽ rơi vào Python của máy, thiếu tzdata.
  const active = process.env.VIRTUAL_ENV;
  if (active) {
    for (const c of [path.join(active, "Scripts", "python.exe"), path.join(active, "bin", "python")]) {
      if (fs.existsSync(c)) return { cmd: c, args: [] };
    }
  }

  const fallbacks = [
    { cmd: "python3", args: [] },
    { cmd: "python", args: [] },
    { cmd: "py", args: ["-3.13"] },
  ];
  for (const f of fallbacks) {
    const probe = spawnSync(f.cmd, [...f.args, "-c", "import sys"], { encoding: "utf-8" });
    if (!probe.error && probe.status === 0) return f;
  }
  return null;
}

// eslint không khai báo bin/eslint.js trong "exports", nên require.resolve vào
// thẳng đường dẫn đó sẽ hỏng; lấy từ trường "bin" của package.json là cách được
// hỗ trợ.
function eslintBin() {
  const pkgPath = require.resolve("eslint/package.json");
  const bin = require(pkgPath).bin;
  const rel = typeof bin === "string" ? bin : bin.eslint;
  return path.join(path.dirname(pkgPath), rel);
}

const PYTHON = pythonCommand();

// Chạy vài file test theo tên module. Đưa `tests` vào đầu sys.path như `discover -s tests` vẫn làm: file test có import
// lẫn nhau. Không dùng PYTHONPATH vì tiến trình con của test sẽ thừa hưởng.
const RUN_SOME = "import sys, unittest; sys.path.insert(0, 'tests'); unittest.main(module=None, argv=['unittest', *sys.argv[1:]])";

// Phần của test:py cần chạy với `--py-lien-quan`; null là chạy đủ bộ.
function pythonPart(changed = changedSinceMain(), dir = path.join(HANDOFF, "tests")) {
  const all = fs.readdirSync(dir).filter((name) => /^test_.+\.py$/.test(name)).sort();
  const names = relatedPythonTests(changed, all.map((name) => ({ name, text: fs.readFileSync(path.join(dir, name), "utf-8") })));
  if (!names || !names.length) return null;
  return {
    args: PYTHON ? [...PYTHON.args, "-c", RUN_SOME, ...names.map((name) => name.replace(/\.py$/, ""))] : [],
    note: `nhánh không đổi mã Python nên chỉ chạy ${names.length}/${all.length} file test có đọc file vừa đổi; GitHub chạy đủ`,
  };
}

// Công cụ cài bằng npm mà bước cần. Thiếu thường là máy chưa `npm ci` lại sau khi package.json thêm gói.
function npmPackageMissing(name) {
  try {
    require.resolve(`${name}/package.json`);
    return false;
  } catch {
    return `gói npm ${name} — chạy \`npm ci --ignore-scripts\` ở gốc repo rồi chạy lại`;
  }
}

// Danh sách tên khách (secret `WEBDEBIT_TEN_KHACH` trên CI, xem check-secrets.js) chỉ đưa cho bước `lint:sec`;
// bước khác không cần, và test nào in biến môi trường ra log cũng không làm lộ tên.
const NAMES_ENV = "WEBDEBIT_TEN_KHACH";
const envWithNames = withPathFirst(process.env, gitBashDir());
const envWithoutNames = { ...envWithNames };
// Tên biến môi trường trên Windows không phân biệt hoa thường.
for (const key of Object.keys(envWithoutNames)) if (key.toUpperCase() === NAMES_ENV) delete envWithoutNames[key];

// Test trình duyệt cần bản Chromium đã tải. Trước 19/11/2026 thiếu thì báo SKIP để người sửa không bỏ thói quen
// chạy check; nhưng như vậy mã thoát 0 không còn nghĩa là đã chạy đủ, nên giờ là FAIL kèm cách cài.
function chromiumMissing() {
  try {
    const { chromium } = require("playwright");
    return !fs.existsSync(chromium.executablePath());
  } catch {
    return true;
  }
}

const steps = [
  {
    // Bước không chạy lệnh nào: chỉ có điều kiện chặn. Đứng đầu vì nó quyết định các bước quét sau có thấy đủ file không.
    name: "lint:git  file mới đã git add",
    blocked: () => untrackedReason(untrackedFiles(ROOT)),
  },
  {
    name: "lint:py   ruff",
    cmd: ruffCommand(),
    args: ["check", "."],
    cwd: ROOT,
    blocked: () => {
      const version = spawnSync(ruffCommand(), ["--version"], { encoding: "utf-8", env: envWithoutNames });
      return ruffMismatch(version.stdout, ruffPin(fs.readFileSync(path.join(ROOT, "requirements-dev.txt"), "utf-8")));
    },
  },
  {
    // Luật nghiệp vụ đã chốt, kiểm trên cả SQL/Python/JS. Chạy cùng nhóm lint
    // vì nó cũng chỉ đọc file: nhanh, không cần Python hay trình duyệt, và là
    // thứ phải fail trước khi diff tới reviewer. Lý do từng luật nằm trong
    // `scripts/business-rules.js`, cạnh chính luật đó.
    name: "lint:biz  business rules",
    cmd: process.execPath,
    args: [path.join(__dirname, "check-business-rules.js")],
    cwd: ROOT,
  },
  {
    // Link tương đối trong mọi file .md phải trỏ tới file và mục có thật.
    // Sổ quyết định tách thành từng file nên link `decisions.md#<id>` dễ gãy.
    name: "lint:doc  doc links",
    cmd: process.execPath,
    args: [path.join(__dirname, "check-doc-links.js")],
    cwd: ROOT,
  },
  {
    name: "lint:product  initiative records",
    cmd: process.execPath,
    args: [path.join(__dirname, "check-product-initiatives.js")],
    cwd: ROOT,
  },
  {
    // Sàn cỡ chữ 13px trên CSS/HTML giao diện (audit 23/11/2026, F6): chữ nhỏ là lỗi đọc với người dùng trên 40
    // tuổi ở màn 1280×720, và một dòng chép từ CSS cũ là nó quay lại. Lý do và phạm vi ở đầu file script.
    name: "lint:css  cỡ chữ tối thiểu",
    cmd: process.execPath,
    args: [path.join(__dirname, "check-font-size.js")],
    cwd: ROOT,
  },
  {
    // Số gõ vào ô của Sổ khách chỉ gửi ở một file, con trỏ giữa các ô số chỉ một file dời (NHAP-LIEU-01 chặng 6): mỗi file còn lại có
    // mức trần, chỉ được giảm. Lý do ở đầu file script.
    name: "lint:cua  một cửa nhập liệu Sổ khách",
    cmd: process.execPath,
    args: [path.join(__dirname, "check-mot-cua-nhap-lieu.js")],
    cwd: ROOT,
  },
  {
    // Màu, cỡ chữ, bo góc tự đặt và viền màu một bên trong CSS giao diện: mỗi file có mức trần, chỉ được giảm
    // (25/11/2026, người dùng chê giao diện "lộn xộn, trông như AI"). Lý do và bốn loại ở đầu file script.
    name: "lint:tok  token CSS chỉ được giảm",
    cmd: process.execPath,
    args: [path.join(__dirname, "check-css-tokens.js")],
    cwd: ROOT,
  },
  {
    // Secrets và dữ liệu nghiệp vụ thật trong tài liệu (số tiền nhóm chấm từ 7 chữ số, số
    // container, tên khách theo danh sách ngoài repo) trên mọi file đã theo dõi. Trước 18/11/2026 lệnh
    // này chỉ chạy tay trước commit, và nhật ký triển khai đã lọt tổng nợ thật vào repo public; chạy ở
    // đây để CI chặn.
    name: "lint:sec  secrets + dữ liệu thật",
    cmd: process.execPath,
    args: [path.join(__dirname, "check-secrets.js"), "--all"],
    cwd: ROOT,
    names: true,
  },
  {
    // Gọi thẳng điểm vào của eslint bằng node: trên Windows, spawn một file
    // .cmd (npx.cmd) không qua shell bị Node chặn, nên bước này sẽ luôn hỏng
    // mà không in ra lỗi nào.
    name: "lint:js   eslint",
    cmd: process.execPath,
    args: [eslintBin(), "."],
    cwd: ROOT,
  },
  {
    // File mã đã dài thì không được dài thêm, file mới không quá 600 dòng (8/12/2026). Lý do hai ngưỡng ở đầu script.
    name: "lint:len  trần số dòng file mã",
    cmd: process.execPath,
    args: [path.join(__dirname, "check-file-lines.js")],
    cwd: ROOT,
  },
  {
    // `tsc` trên các file có `// @ts-check`, bắt buộc với model tính tiền (8/12/2026).
    name: "lint:ts   kiểu JS (tsc)",
    cmd: process.execPath,
    args: [path.join(__dirname, "check-js-types.js")],
    cwd: ROOT,
    missing: () => npmPackageMissing("typescript"),
  },
  {
    // pyright trên web/ và tools/, mỗi file một mức trần số lỗi, file mới 0 lỗi (8/12/2026). Kiểm cả phạm vi mất
    // khoảng 20–25 giây, nên `--lint` (đang sửa dở) chỉ kiểm file đã đổi so với origin/main.
    name: "lint:pyr  kiểu Python (pyright)",
    cmd: process.execPath,
    args: [path.join(__dirname, "check-py-types.js")],
    lintArgs: [path.join(__dirname, "check-py-types.js"), "--changed"],
    cwd: ROOT,
    missing: () => npmPackageMissing("pyright"),
  },
  {
    name: "test:py   unittest",
    cmd: PYTHON && PYTHON.cmd,
    args: PYTHON ? [...PYTHON.args, "-m", "unittest", "discover", "-s", "tests"] : [],
    cwd: HANDOFF,
    lint: false,
    lane: "ca-bo",
    part: pythonPart,
    // `missing()` trả câu báo thiếu gì và cách cài (theo README), hoặc false khi đủ công cụ.
    missing: () =>
      !PYTHON &&
      "Python — tạo .venv và cài requirements theo README (hoặc đặt VIRTUAL_ENV tới venv đã cài) rồi chạy lại",
  },
  {
    name: "test:js   node --test",
    cmd: "npm",
    args: ["run", "test:unit"],
    cwd: ROOT,
    lint: false,
  },
  {
    // Mã riêng `test:browser` (trước 19/11/2026 chung mã `test:js` với node --test) để bỏ có chủ đích
    // đúng bước này mà không bỏ luôn test JS không cần trình duyệt.
    name: "test:browser playwright",
    cmd: "npm",
    args: ["run", "test:browser"],
    cwd: ROOT,
    lint: false,
    missing: () =>
      chromiumMissing() && "Chromium của Playwright — chạy `npx playwright install chromium` theo README rồi chạy lại",
  },
];

// Mã bước là chữ đầu của tên ("test:py", "lint:js"...).
const stepKey = (step) => step.name.split(/\s+/)[0];

// Quyết định trước khi chạy một bước. Bỏ có chủ đích thắng thiếu công cụ, vì người gọi đã nói rõ không cần
// bước đó; còn thiếu công cụ mà không ai xin bỏ thì là FAIL.
function planStep(step, skipKeys) {
  if (skipKeys.includes(stepKey(step))) return { status: "SKIP", reason: "bỏ có chủ đích theo --skip" };
  const missing = step.missing && step.missing();
  if (missing) {
    return { status: "FAIL", reason: `thiếu ${missing}. Cố ý chạy thiếu bước này thì gọi --skip=${stepKey(step)}` };
  }
  // `blocked()` trả câu báo khi chạy bước này sẽ cho kết quả sai (ruff lệch bản, file chưa add), hoặc false.
  const blocked = step.blocked && step.blocked();
  if (blocked) return { status: "FAIL", reason: blocked };
  return { status: "RUN" };
}

// Tổng kết và mã thoát từ kết quả các bước. Hàm thuần để test (scripts/test-check-gates.js).
function summarize(results) {
  const lines = results.map((r) => `  ${r.status.padEnd(4)} ${r.name}${r.reason ? `: ${r.reason}` : ""}`);
  const skipped = results.filter((r) => r.status === "SKIP");
  if (skipped.length) {
    lines.push(`CHƯA ĐỦ: lượt này bỏ có chủ đích ${skipped.map(stepKey).join(", ")}; xanh chỉ nói về các bước đã chạy.`);
  }
  const partial = results.filter((r) => r.partial);
  if (partial.length) lines.push(`CHƯA ĐỦ: lượt này chỉ chạy một phần ${partial.map(stepKey).join(", ")}; đủ bộ do GitHub chạy.`);
  const failed = results.filter((r) => r.status === "FAIL");
  return { exitCode: failed.length ? 1 : 0, lines };
}

async function main(argv) {
  const lintOnly = argv.includes("--lint");
  const partOnly = argv.includes("--py-lien-quan");
  const skipKeys = parseSkipKeys(argv);
  // Mã gõ sai thì dừng hẳn: bỏ nhầm một bước mà vẫn báo xanh là đúng kiểu lỗi lệnh này sinh ra để chặn.
  const unknownSkip = skipKeys.filter((k) => !steps.some((step) => stepKey(step) === k));
  if (unknownSkip.length) {
    console.error(`--skip có mã không tồn tại: ${unknownSkip.join(", ")}. Mã hợp lệ: ${[...new Set(steps.map(stepKey))].join(", ")}`);
    return 2;
  }

  const results = [];
  for (const step of steps) {
    if (lintOnly && step.lint === false) continue;

    const plan = planStep(step, skipKeys);
    if (plan.status !== "RUN") {
      console.log(`\n=== ${plan.status} ${step.name}: ${plan.reason}\n`);
      results.push({ name: step.name, status: plan.status, reason: plan.reason });
      continue;
    }

    console.log(`\n=== ${step.name}\n`);
    if (!step.cmd) {
      results.push({ name: step.name, status: "OK" });
      continue;
    }
    const part = partOnly && step.part ? step.part() : null;
    if (part) console.log(`${stepKey(step)}: ${part.note}\n`);
    const env = { ...(step.names ? envWithNames : envWithoutNames) };
    const leave = step.lane ? await takeTurn(step.lane, { env }) : () => {};
    // `npm` là npm.cmd trên Windows; file .cmd chỉ chạy được qua shell.
    const r = spawnSync(step.cmd, (part && part.args) || (lintOnly && step.lintArgs) || step.args, {
      cwd: step.cwd,
      env,
      stdio: "inherit",
      shell: step.cmd === "npm" && process.platform === "win32",
    });
    leave();
    if (r.error) {
      console.error(`không chạy được ${step.cmd}: ${r.error.message}`);
      results.push({ name: step.name, status: "FAIL", reason: `không chạy được ${step.cmd}` });
      continue;
    }
    results.push({ name: step.name, status: r.status === 0 ? "OK" : "FAIL", reason: part ? part.note : undefined, partial: Boolean(part) });
  }

  const { exitCode, lines } = summarize(results);
  console.log("\n=== Tổng kết");
  for (const line of lines) console.log(line);
  return exitCode;
}

if (require.main === module) main(process.argv.slice(2)).then((code) => process.exit(code));

module.exports = { planStep, pythonPart, summarize, stepKey, parseSkipKeys, ruffPin, ruffMismatch, untrackedFiles, untrackedReason, withPathFirst, venvRoots, sameDir };
