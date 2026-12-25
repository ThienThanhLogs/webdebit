"use strict";
// Lượt đọc riêng của Claude trên PR (REVIEW-MAY-01). Chỉ ghi nhận xét, không chặn merge. Hai lệnh, chạy trên máy GitHub:
//   node scripts/claude-review/review.js chon   PR này có thuộc diện không; có thì ghi diff ra thư mục tạm
//   node scripts/claude-review/review.js chay   gọi Claude CLI (chỉ đọc file), ghi nhận xét ra comment.md
// Thử ở máy: thêm --goc <thư mục code> --tu <commit> --den <commit> --ra <thư mục tạm>; lệnh chay dùng `claude` đã đăng nhập.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");

const MODEL = "claude-opus-5-6";
const TIMEOUT_MS = 18 * 60 * 1000;
const MARK = "<!-- claude-review -->";

// Diện review: lỗi tiền, database, triển khai, và các file ở Sổ khách nơi giá, phụ phí, phiếu thu được gõ rồi lưu.
const AREAS = [
  ["database", /^cong-no-web-handoff\/tools\/(migrations\/|v7_backend_functions\.sql$|v7_(migrate|backup)[^/]*$)|^specs\/v7-backend\//],
  ["triển khai", /^\.github\/workflows\/|^scripts\/deploy\//],
  ["ô ghi tiền", /^cong-no-web-handoff\/preview\/so-khach-v7-(?:[a-z-]+-)?(api|gia|price|fee|phi|pay|phieu|ps|entry|edit|offset|split|vat)(-[a-z-]+)?\.js$/],
];
// File máy sinh ra: đọc nguồn là đủ.
const GENERATED = [
  "cong-no-web-handoff/preview/so-khach-v7-pack.*",
  "cong-no-web-handoff/schema/*.pgsql",
  "**/*manifest.json",
  "**/package-lock.json",
  "**/*.png",
];

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["findings", "not_checked"],
  properties: {
    findings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["file", "line", "severity", "certainty", "title", "scenario", "evidence"],
        properties: {
          file: { type: "string", description: "Đường dẫn từ gốc repo" },
          line: { type: "integer" },
          severity: { enum: ["nặng", "vừa"], description: "nặng: tiền sai, mất dữ liệu, web dừng, lộ bí mật" },
          certainty: { enum: ["chắc", "nghi"] },
          title: { type: "string", description: "Người dùng thấy gì sai, một câu" },
          scenario: { type: "string", description: "Từng bước dẫn tới kết quả sai" },
          evidence: { type: "string", description: "Dòng code nào cho thấy, và vì sao không chỗ nào chặn" },
        },
      },
    },
    not_checked: { type: "string", description: "Phần chưa đọc hoặc không kiểm được bằng cách đọc, một hai câu" },
  },
};

function reasons(title, files) {
  const found = AREAS.filter(([, pattern]) => files.some((file) => pattern.test(file))).map(([name]) => name);
  return /^lỗi tiền/i.test(title.normalize("NFC")) ? ["lỗi tiền", ...found] : found;
}

function cliArgs(outDir) {
  return [
    "-p",
    // Không lệnh, không web, không hook/MCP của repo; chỉ đọc trong thư mục code và thư mục chứa diff.
    "--restricted", "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence",
    "--tools", "Read,Grep,Glob",
    "--permission-mode", "dontAsk",
    "--model", MODEL, "--effort", "high", "--max-turns", "120",
    "--output-format", "json", "--json-schema", JSON.stringify(SCHEMA),
    "--add-dir", outDir,
  ];
}

// Chữ do AI viết đi thẳng lên trang công khai: không gọi tên ai, không nhúng ảnh, không HTML.
const plain = (text) => String(text).replace(/</g, "&lt;").replace(/!\[/g, "[").replace(/@/g, "@\u200b").replace(/\s*\n\s*/g, " ").trim();

function comment({ findings, not_checked }, { sha, linkSha = sha, repo, why }) {
  const at = (f) => {
    const file = String(f.file).replace(/[^\w./-]/g, "");
    return repo ? `[\`${file}:${f.line}\`](https://github.com/${repo}/blob/${linkSha}/${file}#L${f.line})` : `\`${file}:${f.line}\``;
  };
  const items = findings.map((f, i) =>
    [`${i + 1}. **${f.severity}, ${f.certainty}: ${plain(f.title)}** ${at(f)}`, `   - Kịch bản: ${plain(f.scenario)}`, `   - Vì sao: ${plain(f.evidence)}`].join("\n"));
  return [
    MARK,
    "### Claude đọc riêng (đang thử, không chặn merge)",
    `Bản \`${sha.slice(0, 8)}\`, vì PR đụng: ${why}.`,
    items.length ? items.join("\n") : "Không thấy lỗi nào. Điều này không chứng minh là không có lỗi.",
    not_checked ? `Chưa kiểm: ${plain(not_checked)}` : "",
    items.length ? "Đối chiếu với code rồi trả lời một dòng để đếm, ví dụ `Review: đúng 1; nhầm 2`." : "",
  ].filter(Boolean).join("\n\n").slice(0, 60000);
}

const failed = (reason, { sha }) =>
  [MARK, "### Claude đọc riêng (đang thử, không chặn merge)", `**Chưa review được** bản \`${sha.slice(0, 8)}\`: ${plain(reason).slice(0, 300)}`, "Bản này chưa có lượt đọc riêng của máy."].join("\n\n");

// Kết quả của CLI: { result } khi dùng được, { error } kèm lý do khi không.
function parse(run) {
  if (run.error) return { error: run.error.code === "ETIMEDOUT" ? "quá 18 phút chưa xong" : `không chạy được CLI (${run.error.code})` };
  let out;
  try {
    out = JSON.parse(run.stdout);
  } catch {
    return { error: `CLI thoát mã ${run.status}, không có kết quả` };
  }
  if (out.is_error || !Array.isArray(out.structured_output?.findings)) return { error: `CLI báo ${out.subtype || "lỗi"}: ${out.result || ""}`, out };
  return { result: out.structured_output, out };
}

function options(argv) {
  const value = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
  return {
    root: path.resolve(value("--goc", ".")),
    // Checkout mặc định của sự kiện pull_request là commit ghép thử: cha thứ nhất là `main`.
    from: value("--tu", "HEAD~1"),
    to: value("--den", "HEAD"),
    out: path.resolve(value("--ra", path.join(process.env.RUNNER_TEMP || os.tmpdir(), "claude-review"))),
  };
}

function setOutput(name, value) {
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

function select({ from, to, out }) {
  const git = (...args) => execFileSync("git", ["-c", "core.quotepath=off", ...args], { encoding: "utf-8", maxBuffer: 1 << 28 });
  const files = git("diff", "--name-only", "--no-renames", from, to).split("\n").filter(Boolean);
  if (!files.length) throw new Error(`Không thấy file nào đổi giữa ${from} và ${to}.`);
  const why = reasons(process.env.PR_TITLE || "", files);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "files.txt"), git("diff", "--stat=200", from, to));
  fs.writeFileSync(path.join(out, "diff.patch"), git("diff", "-U8", from, to, "--", ".", ...GENERATED.map((glob) => `:(exclude,glob)${glob}`)));
  fs.writeFileSync(path.join(out, "why.txt"), why.join(", "));
  setOutput("can", why.length > 0);
  console.log(why.length ? `Cần review riêng: ${why.join(", ")}` : "Không thuộc diện review riêng.");
}

function run({ root, out }) {
  const meta = {
    sha: process.env.PR_SHA || "chay-thu",
    linkSha: process.env.LINK_SHA,
    repo: process.env.GITHUB_REPOSITORY,
    why: fs.readFileSync(path.join(out, "why.txt"), "utf-8"),
  };
  const prompt = fs.readFileSync(path.join(__dirname, "prompt.md"), "utf-8")
    .replace("{{DIFF}}", path.join(out, "diff.patch"))
    .replace("{{FILES}}", path.join(out, "files.txt"));
  const wrapper = path.join(__dirname, "node_modules", "@anthropic-ai", "claude-code", "cli-wrapper.cjs");
  const [cmd, first] = fs.existsSync(wrapper) ? [process.execPath, [wrapper]] : ["claude", []];
  const { result, error, out: raw } = parse(
    spawnSync(cmd, [...first, ...cliArgs(out)], { cwd: root, input: prompt, encoding: "utf-8", timeout: TIMEOUT_MS, maxBuffer: 1 << 26, windowsHide: true }),
  );
  if (raw) console.log(`Lượt gọi: ${raw.num_turns}, thời gian: ${Math.round(raw.duration_ms / 1000)} giây, ước tính theo giá API: $${(raw.total_cost_usd || 0).toFixed(2)}`);
  if (error) console.log(`::warning::Claude chưa review được: ${plain(error).slice(0, 300)}`);
  const body = result ? comment(result, meta) : failed(error, meta);
  const token = process.env.CLAUDE_CODE_OAUTH_TOKEN;
  // GitHub chỉ che bí mật trong log, không che trong nhận xét.
  if ((token && body.includes(token)) || body.includes("sk-ant-")) throw new Error("Nhận xét chứa khóa, không đăng.");
  fs.writeFileSync(path.join(out, "comment.md"), body);
  setOutput("hong", !result);
  console.log(result ? `Số mục: ${result.findings.length}` : "Không có kết quả.");
}

if (require.main === module) {
  const [command, ...rest] = process.argv.slice(2);
  const commands = { chon: select, chay: run };
  if (!commands[command]) {
    console.error("Dùng: node scripts/claude-review/review.js chon|chay");
    process.exit(2);
  }
  commands[command](options(rest));
}

module.exports = { AREAS, MODEL, cliArgs, comment, failed, parse, reasons };
