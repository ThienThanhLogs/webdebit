"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { AREAS, cliArgs, comment, failed, parse, reasons } = require("./review.js");

const ROOT = path.join(__dirname, "..", "..");
const PREVIEW = "cong-no-web-handoff/preview";
const meta = { sha: "0123456789abcdef", repo: "to-chuc/kho", why: "ô ghi tiền" };
const finding = { file: "a/b.js", line: 7, severity: "nặng", certainty: "chắc", title: "Giá cũ đè giá mới", scenario: "Bước 1\nBước 2", evidence: "Dòng 7" };

test("chọn PR: lỗi tiền, database, triển khai và ô ghi tiền; tài liệu, CSS, test và file sinh thì không", () => {
  assert.deepEqual(reasons("Lỗi tiền: phụ phí dính số", ["docs/a.md"]), ["lỗi tiền"]);
  assert.deepEqual(reasons("Lỗi tiền: gõ dạng tổ hợp".normalize("NFD"), []), ["lỗi tiền"]);
  assert.deepEqual(reasons("x", ["cong-no-web-handoff/tools/migrations/2026-12-26-v7-sua-phieu.sql"]), ["database"]);
  assert.deepEqual(reasons("x", ["cong-no-web-handoff/tools/v7_migrate.py", ".github/workflows/test.yml"]), ["database", "triển khai"]);
  assert.deepEqual(reasons("x", [`${PREVIEW}/so-khach-v7-pay-ui.js`]), ["ô ghi tiền"]);
  for (const file of ["docs/decisions/sua-loi-01.md", `${PREVIEW}/so-khach-v7-ps.css`, `${PREVIEW}/test-so-khach-v7-ps-browser.js`, `${PREVIEW}/so-khach-v7-pack.js`, `${PREVIEW}/so-khach-v7-head-ui.js`])
    assert.deepEqual(reasons("Sổ khách: đổi chữ", [file]), [], file);
});

test("chọn PR: luật còn trúng các file thật đang có, đổi tên hết thì đỏ", () => {
  const files = spawnSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf-8", maxBuffer: 1 << 26 }).stdout.split("\n");
  for (const [name, pattern] of AREAS) assert.ok(files.some((file) => pattern.test(file)), name);
  for (const name of ["price-ui", "fee-ui", "pay-ui", "ps-ui", "sua-phieu-ui", "api"])
    assert.ok(files.includes(`${PREVIEW}/so-khach-v7-${name}.js`) && reasons("x", [`${PREVIEW}/so-khach-v7-${name}.js`]).length, name);
});

test("CLI chỉ được đọc file: không lệnh, không ghi, không web, không cấu hình của repo", () => {
  const args = cliArgs("/tmp/ra");
  assert.equal(args[args.indexOf("--tools") + 1], "Read,Grep,Glob");
  assert.equal(args[args.indexOf("--permission-mode") + 1], "dontAsk");
  for (const flag of ["--restricted", "--strict-mcp-config", "--max-turns"]) assert.ok(args.includes(flag), flag);
  assert.ok(!args.some((arg) => /bypass|dangerously|allowed/i.test(arg)));
});

test("nhận xét: có link tới dòng, không gọi tên ai, không nhúng ảnh hay HTML", () => {
  const body = comment({ findings: [{ ...finding, title: "<img src=x> ![a](http://b) @ai-do" }], not_checked: "" }, meta);
  assert.match(body, /\[`a\/b\.js:7`\]\(https:\/\/github\.com\/to-chuc\/kho\/blob\/0123456789abcdef\/a\/b\.js#L7\)/);
  assert.match(body, /Kịch bản: Bước 1 Bước 2/);
  assert.doesNotMatch(body, /<img|!\[|@ai/);
  // Số dòng là của bản ghép thử, không phải của nhánh.
  assert.match(comment({ findings: [finding], not_checked: "" }, { ...meta, linkSha: "ban-ghep" }), /Bản `01234567`[^]*\/blob\/ban-ghep\/a\/b\.js#L7/);
});

test("nhận xét: không thấy lỗi thì không nói là hết lỗi; review hỏng thì nói rõ là chưa review", () => {
  assert.match(comment({ findings: [], not_checked: "" }, meta), /không chứng minh là không có lỗi/);
  const body = failed("hết lượt dùng", meta);
  assert.match(body, /Chưa review được/);
  assert.doesNotMatch(body, /Không thấy lỗi/);
});

test("đọc kết quả CLI: chỉ nhận khi có danh sách; lỗi, hết giờ, chữ lạ đều thành lý do", () => {
  const out = (value) => ({ status: 0, stdout: JSON.stringify(value) });
  assert.equal(parse(out({ structured_output: { findings: [finding], not_checked: "" } })).result.findings.length, 1);
  assert.match(parse(out({ is_error: true, subtype: "success", result: "limit" })).error, /limit/);
  assert.match(parse(out({ result: "không theo mẫu" })).error, /CLI báo/);
  assert.match(parse({ status: 1, stdout: "" }).error, /thoát mã 1/);
  assert.match(parse({ error: { code: "ETIMEDOUT" } }).error, /18 phút/);
});

test("lệnh chon: ghi diff không có file sinh, báo cho workflow; hai đầu trùng nhau thì dừng", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "claude-review-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  // Không chạy hook git riêng của máy: hook để tiến trình nền đứng trong repo thử thì Windows không xóa được thư mục.
  const git = (...args) => assert.equal(spawnSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.autocrlf=false", ...args], { cwd: dir }).status, 0, args.join(" "));
  const write = (name, text) => {
    fs.mkdirSync(path.join(dir, PREVIEW), { recursive: true });
    fs.writeFileSync(path.join(dir, PREVIEW, name), text);
  };
  git("init", "-q");
  write("so-khach-v7-pay-ui.js", "cu\n");
  write("so-khach-v7-pack.js", "goi cu\n");
  git("add", "."); git("commit", "-qm", "a");
  write("so-khach-v7-pay-ui.js", "moi\n");
  write("so-khach-v7-pack.js", "goi moi\n");
  git("add", "."); git("commit", "-qm", "b");
  const out = path.join(dir, "ra");
  const choose = (...args) =>
    spawnSync(process.execPath, [path.join(__dirname, "review.js"), "chon", "--ra", out, ...args], { cwd: dir, encoding: "utf-8", env: { ...process.env, GITHUB_OUTPUT: path.join(dir, "output"), PR_TITLE: "x" } });
  assert.equal(choose().status, 0);
  assert.equal(fs.readFileSync(path.join(dir, "output"), "utf-8"), "can=true\n");
  const diff = fs.readFileSync(path.join(out, "diff.patch"), "utf-8");
  assert.match(diff, /\+moi/);
  assert.doesNotMatch(diff, /goi moi/);
  assert.notEqual(choose("--tu", "HEAD").status, 0);
});

test("workflow: chỉ PR trong repo, chỉ hai quyền cần, khóa Claude chỉ ở một bước, không thuộc ci-ok", () => {
  const text = fs.readFileSync(path.join(ROOT, ".github", "workflows", "claude-review.yml"), "utf-8");
  assert.match(text, /head\.repo\.full_name == github\.repository/);
  assert.match(text, /persist-credentials: false/);
  assert.doesNotMatch(text, /pull_request_target|: write-all|contents: write/);
  assert.equal(text.match(/secrets\./g).length, 1);
  assert.match(text, /LINK_SHA: \$\{\{ github\.sha \}\}/);
  assert.match(text, /reopened, edited\]/);   // đổi tên PR thành "Lỗi tiền…" sau khi mở vẫn được đọc
  assert.match(text, /^ {4}concurrency:/m);     // cấp job: sửa nội dung PR không hủy lượt đang đọc
  assert.match(text, /outputs\.hong != 'true' && '--edit-last/);   // lượt hỏng không xóa mục lượt trước tìm thấy
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, ".github", "workflows", "test.yml"), "utf-8"), /claude-review/);
});
