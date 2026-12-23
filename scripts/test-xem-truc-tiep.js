const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const pack = require("./build-so-khach-pack.js");
const { createServer, filesOf, page, screens, state, watch } = require("./xem-truc-tiep.js");

// Trang xem trực tiếp ở máy. Bản Trước lấy HEAD: runner CI có thể là bản clone nông, không có origin/main.
const HEAD = () => "HEAD";

test("mọi màn có dữ liệu giả đều dựng được bản đang sửa", () => {
  assert.ok(screens().includes("so-khach-v7-live"));
  for (const screen of screens()) assert.match(page(screen), /window\.BanThu/, screen);
});

test("Sổ khách: tính theo file nguồn của gói và xem gói vừa gộp, không phải file gói trên đĩa", () => {
  const files = filesOf("so-khach-v7-live");
  for (const name of ["so-khach-v7-live.html", "so-khach-v7.css", "cong-no-format.js"]) assert.ok(files.includes(name), name);
  const real = pack.build;
  pack.build = () => ({ js: "/* goi js moi */", css: "/* goi css moi */" });
  try {
    const html = page("so-khach-v7-live");
    assert.match(html, /goi js moi/);
    assert.match(html, /goi css moi/);
    assert.doesNotMatch(page("so-khach-v7-live", "HEAD"), /goi (js|css) moi/, "bản Trước không lấy file đang sửa");
  } finally {
    pack.build = real;
  }
});

test("danh sách màn: tên đọc được, có cờ đang sửa", () => {
  const found = state("HEAD").screens.find((s) => s.id === "so-khach-v7-live");
  assert.equal(found.title, "Sổ khách");
  assert.equal(typeof found.changed, "boolean");
});

test("máy chủ: bản thử trong hộp cát, chỉ trang cùng địa chỉ được nhúng; màn lạ và đường dẫn lạ trả 404", async () => {
  const { server, close } = createServer({ base: HEAD });
  await new Promise((done) => { server.listen(0, "127.0.0.1", done); });
  const at = `http://127.0.0.1:${server.address().port}`;
  try {
    const ok = await fetch(`${at}/sau/theo-doi-viec`);
    assert.equal(ok.status, 200);
    const csp = ok.headers.get("content-security-policy");
    assert.match(csp, /^sandbox allow-scripts/);
    assert.match(csp, /connect-src 'none'/);
    assert.match(csp, /frame-ancestors 'self'/);
    assert.doesNotMatch(csp, /allow-same-origin/);
    for (const bad of ["/sau/khong-co", "/sau/..%2f..%2fpackage", "/package.json"]) assert.equal((await fetch(at + bad)).status, 404, bad);
  } finally {
    close();
  }
});

test("theo dõi thư mục: nhiều lần lưu liền nhau báo một lần, file test không báo", async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "xem-truc-tiep-"));
  let calls = 0, wake = () => {};
  const stop = watch(folder, () => { calls += 1; wake(); });
  try {
    fs.writeFileSync(path.join(folder, "test-a.js"), "1");
    await new Promise((done) => { setTimeout(done, 400); });
    assert.equal(calls, 0, "file test không báo");
    const told = new Promise((done) => { wake = done; });
    for (const text of ["1", "2", "3"]) fs.writeFileSync(path.join(folder, "a.css"), text);
    await told;
    await new Promise((done) => { setTimeout(done, 400); });
    assert.equal(calls, 1);
  } finally {
    stop();
    fs.rmSync(folder, { recursive: true, force: true });
  }
});
