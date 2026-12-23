const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const pack = require("./build-so-khach-pack.js");
const { compare, createServer, filesOf, page, readerOf, screens, state, watch } = require("./xem-truc-tiep.js");
const { pageCsp, routes } = require("./xem-truc-tiep-web-that.js");

// Trang xem trực tiếp ở máy. Bản Trước lấy HEAD: runner CI có thể là bản clone nông, không có origin/main.
const LIVE = "HEAD";
const khac = ({ sua = [], moi = [], trung = [] } = {}) => ({ sua: new Set(sua), moi: new Set(moi), trung: new Set(trung) });
const read = readerOf(khac(), LIVE);
const listen = (server) => new Promise((done) => { server.listen(0, "127.0.0.1", () => done(server.address().port)); });
// Node không tự hiểu tên *.localhost ở mọi máy, nên gọi thẳng 127.0.0.1 và ghi tên vào Host như trình duyệt.
const call = (port, host, at, { method = "GET", headers = {} } = {}) => new Promise((done, fail) => {
  const req = http.request({ host: "127.0.0.1", port, path: at, method, headers: { host: `${host}:${port}`, ...headers } }, (res) => {
    let body = "";
    res.setEncoding("utf8").on("data", (part) => { body += part; }).on("end", () => done({ status: res.statusCode, headers: res.headers, body }));
  });
  req.on("error", fail).end();
});

test("mọi màn có dữ liệu giả đều dựng được bản đang sửa", () => {
  assert.ok(screens().includes("so-khach-v7-live"));
  for (const screen of screens()) assert.match(page(screen, { read }), /window\.BanThu/, screen);
});

test("Sổ khách: tính theo file nguồn của gói và xem gói vừa gộp, không phải file gói trên đĩa", () => {
  const files = filesOf("so-khach-v7-live");
  for (const name of ["so-khach-v7-live.html", "so-khach-v7.css", "cong-no-format.js"]) assert.ok(files.includes(name), name);
  const real = pack.build;
  pack.build = () => ({ js: "/* goi js moi */", css: "/* goi css moi */" });
  try {
    const html = page("so-khach-v7-live", { read: readerOf(khac(), LIVE) });
    assert.match(html, /goi js moi/);
    assert.match(html, /goi css moi/);
    assert.doesNotMatch(page("so-khach-v7-live", { ref: LIVE }), /goi (js|css) moi/, "bản Trước không lấy file đang sửa");
  } finally {
    pack.build = real;
  }
});

test("nhánh cũ: file chỉ main mới có thì bản Sau lấy ở main, file nhánh đã sửa thì giữ bản đang sửa", () => {
  const name = "cong-no-theme.css", file = path.join(__dirname, "..", "cong-no-web-handoff", "preview", name);
  const real = fs.readFileSync;
  fs.readFileSync = (at, ...rest) => (path.resolve(String(at)) === path.resolve(file) ? "/* bản trên đĩa */" : real(at, ...rest));
  try {
    assert.equal(readerOf(khac({ sua: [name] }), LIVE)(name), "/* bản trên đĩa */");
    assert.notEqual(readerOf(khac({ moi: [name] }), LIVE)(name), "/* bản trên đĩa */");
  } finally {
    fs.readFileSync = real;
  }
  const same = compare(LIVE);
  assert.deepEqual([same.moi.size, same.trung.size], [0, 0], "nhánh ngang main thì không có gì thiếu");
});

test("danh sách màn: tên đọc được, có cờ đang sửa", () => {
  const find = (diff, id) => state(diff, read).screens.find((s) => s.id === id);
  assert.deepEqual(find(khac(), "so-khach-v7-live"), { id: "so-khach-v7-live", title: "Sổ khách", path: "/so-khach-v7-live.html", changed: false, trung: 0 });
  assert.equal(find(khac({ sua: ["so-khach-v7.css"] }), "so-khach-v7-live").changed, true, "sửa một file nguồn của gói");
  assert.equal(find(khac({ sua: ["so-khach-v7.css"], trung: ["so-khach-v7.css"] }), "so-khach-v7-live").trung, 1);
  assert.equal(find(khac({ sua: ["so-khach-v7.css"] }), "thu-chi").changed, false);
  assert.equal(find(khac(), "sheet-trip-queue-live").path, "/sheet-trip-queue.html", "đường dẫn theo bảng trang của máy chủ");
  assert.equal(find(khac(), "dashboard-v7").path, "/dashboard-v7.html");
});

test("máy chủ: bản thử trong hộp cát, chỉ trang cùng địa chỉ được nhúng; màn lạ và đường dẫn lạ trả 404", async () => {
  const { server, close } = createServer({ live: LIVE });
  const port = await listen(server), at = `http://127.0.0.1:${port}`;
  try {
    const ok = await fetch(`${at}/sau/theo-doi-viec`);
    assert.equal(ok.status, 200);
    const csp = ok.headers.get("content-security-policy");
    assert.match(csp, /^sandbox allow-scripts/);
    assert.match(csp, /connect-src 'none'/);
    assert.match(csp, /frame-ancestors 'self'/);
    assert.doesNotMatch(csp, /allow-same-origin/);
    for (const bad of ["/sau/khong-co", "/sau/..%2f..%2fpackage", "/package.json"]) assert.equal((await fetch(at + bad)).status, 404, bad);
    for (const host of ["trang-la.test", "sau.localhost"]) assert.equal((await call(port, host, "/")).status, 403, `${host}: tên lạ, hay chưa có web thật`);
  } finally {
    close();
  }
});

// Máy chủ giả đứng thay web thật: ghi lại mọi lượt gọi tới nó.
async function webGia() {
  const calls = [], tra = { ban: "ban1" };
  const server = http.createServer((req, res) => {
    calls.push(`${req.method} ${req.url}`);
    const kind = req.url.startsWith("/api/") ? "application/json" : req.url.includes(".css") ? "text/css" : "text/html; charset=utf-8";
    res.writeHead(req.url === "/la.html" ? 404 : 200, { "Content-Type": kind, "X-Ban-Web": tra.ban, "X-Frame-Options": "DENY", "Content-Security-Policy": pageCsp() });
    res.end(kind === "application/json" ? '{"that":true}' : kind === "text/css" ? "/* css that */" : '<html lang="vi"><meta charset="utf-8"><p>trang that</p>');
  });
  return { calls, tra, web: `http://127.0.0.1:${await listen(server)}`, stop: () => { server.close(); server.closeAllConnections(); } };
}

test("Web thật: file nhánh không sửa thì Sau giống hệt Trước, file đã sửa thì lấy bản đang sửa", async () => {
  const that = await webGia();
  const { server, close } = createServer({ live: LIVE, web: that.web, diff: () => khac({ sua: ["doi-xe.css", "so-khach-v7.css"] }) });
  const port = await listen(server);
  try {
    for (const at of ["/thu-chi.html", "/cong-no-theme.css", "/api/v7/customers", "/so-khach-v7-live.html?customer=1"]) {
      const [truoc, sau] = [await call(port, "truoc.localhost", at), await call(port, "sau.localhost", at)];
      assert.equal(truoc.status, 200, at);
      assert.deepEqual([sau.status, sau.body, sau.headers["content-type"]], [truoc.status, truoc.body, truoc.headers["content-type"]], at);
    }
    assert.match((await call(port, "truoc.localhost", "/doi-xe.css")).body, /css that/);
    assert.doesNotMatch((await call(port, "sau.localhost", "/doi-xe.css")).body, /css that/);
    assert.doesNotMatch((await call(port, "sau.localhost", "/so-khach-v7-pack.css")).body, /css that/, "sửa file nguồn thì gói gộp lại");
    const html = await call(port, "truoc.localhost", "/thu-chi.html");
    assert.ok(html.headers["content-security-policy"].endsWith(`frame-ancestors http://127.0.0.1:${port}`), "chỉ trang xem được nhúng");
    assert.equal(html.headers["x-frame-options"], undefined);
    assert.equal(html.headers["x-ban-web"], undefined, "không để băng tải lại hiện trong khung");
    assert.match((await call(port, "truoc.localhost", "/la.html")).body, /Web thật chưa có màn này/);
  } finally {
    close();
    that.stop();
  }
});

test("Web thật chỉ đọc: lệnh ghi, nhịp đang xem, máy chủ khác và trang lạ không đi tới web", async () => {
  const that = await webGia();
  const { server, close } = createServer({ live: LIVE, web: that.web, diff: () => khac() });
  const port = await listen(server);
  try {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const res = await call(port, "sau.localhost", "/api/v7/receipts", { method });
      assert.equal(res.status, 403, method);
      assert.match(JSON.parse(res.body).message, /không ghi được/);
    }
    assert.deepEqual(JSON.parse((await call(port, "sau.localhost", "/api/v7/presence", { method: "POST" })).body), { people: [] });
    assert.equal((await call(port, "sau.localhost", "/api/v7/presence/stream")).status, 204);
    assert.equal((await call(port, "sau.localhost", "//may-khac.test/x")).status, 403);
    for (const site of ["cross-site", "same-site"]) assert.equal((await call(port, "sau.localhost", "/api/v7/customers", { headers: { "sec-fetch-site": site, "sec-fetch-dest": "empty" } })).status, 403, site);
    assert.deepEqual(that.calls, []);
    assert.equal((await call(port, "sau.localhost", "/thu-chi.html", { headers: { "sec-fetch-site": "cross-site", "sec-fetch-dest": "iframe" } })).status, 200, "khung của trang xem");
  } finally {
    close();
    that.stop();
  }
});

test("không nối được web thật: báo trong khung, không lộ địa chỉ", async () => {
  const that = await webGia();
  that.stop();
  const { server, close } = createServer({ live: LIVE, web: that.web, diff: () => khac() });
  const port = await listen(server);
  try {
    const res = await call(port, "truoc.localhost", "/thu-chi.html");
    assert.equal(res.status, 502);
    assert.match(res.body, /Không nối được web thật/);
    assert.ok(!res.body.includes(that.web));
  } finally {
    close();
  }
});

test("đọc đúng bảng trang và CSP từ mã máy chủ", () => {
  assert.equal(routes()["/nhat-ky-cong-viec.html"], "theo-doi-viec.html");
  assert.match(pageCsp(), /^default-src 'none'; script-src 'self'; .*frame-ancestors 'none'$/);
});

test("theo dõi thư mục: nhiều lần lưu liền nhau báo một lần; file test và file chỉ được đọc không báo", async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "xem-truc-tiep-"));
  const old = path.join(folder, "cu.css");
  fs.writeFileSync(old, "1");
  fs.utimesSync(old, new Date(), new Date(Date.now() - 3_600_000));
  await new Promise((done) => { setTimeout(done, 200); });
  let calls = 0, wake = () => {};
  const stop = watch(folder, () => { calls += 1; wake(); });
  try {
    fs.writeFileSync(path.join(folder, "test-a.js"), "1");
    await new Promise((done) => { setTimeout(done, 400); });
    assert.equal(calls, 0, "file test không báo");
    fs.utimesSync(old, new Date(), fs.statSync(old).mtime);   // như một lần đọc: chỉ giờ truy cập đổi
    await new Promise((done) => { setTimeout(done, 400); });
    assert.equal(calls, 0, "đọc file không phải lưu file");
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
