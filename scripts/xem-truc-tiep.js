#!/usr/bin/env node
// Xem trực tiếp ở máy: mở một trang có nút Trước / Sau của màn đang sửa, tự nạp lại mỗi lần lưu file, để người dùng thấy
// thay đổi ngay lúc đang sửa thay vì đợi lên web.
//
//   node scripts/xem-truc-tiep.js [--cong <số>]      in ra địa chỉ; thêm #<màn> để mở đúng màn, ví dụ #so-khach-v7-live
//
// Chạy nền từ chính worktree đang sửa (chạy ở checkout chính thì thấy bản main), rồi mở địa chỉ đó trong khung Browser. Không
// ghi --cong thì lấy cổng trống đầu tiên từ 4310, nên nhiều phiên chạy cùng lúc được. Màn hiện ra là bản thử của ban-thu.js:
// giao diện thật + dữ liệu giả, không ra mạng, không ghi gì. "Sau" là file đang có trong cây làm việc chứa script này; "Trước"
// là chỗ nhánh tách khỏi origin/main. Chỉ nghe ở 127.0.0.1.
"use strict";
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { build, sandboxCsp } = require("../cong-no-web-handoff/preview/ban-thu.js");
const pack = require("./build-so-khach-pack.js");

const ROOT = path.resolve(__dirname, "..");
const REL = "cong-no-web-handoff/preview";
const PREVIEW = path.join(ROOT, REL);
const DATA = path.join(PREVIEW, "ban-thu-du-lieu");
const PACK = { js: "so-khach-v7-pack.js", css: "so-khach-v7-pack.css" };
// Bản thử trên hao cấm mọi khung nhúng; ở đây trang xem cùng địa chỉ được nhúng, các phần cấm khác giữ nguyên.
const CSP = sandboxCsp().replace("frame-ancestors 'none'", "frame-ancestors 'self'");

const git = (...args) => {
  const run = spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
  if (run.status !== 0) throw new Error(`git ${args[0]}: ${(run.stderr || String(run.error)).trim()}`);
  return run.stdout.trim();
};
const lines = (text) => text.split("\n").filter(Boolean);
const goc = () => git("merge-base", "HEAD", "origin/main");
const screens = () => fs.readdirSync(DATA).filter((f) => f.endsWith(".js")).map((f) => f.slice(0, -3)).sort();

// Mọi file trong preview/ góp vào một màn. Gói Sổ khách tính theo file nguồn, vì người sửa sửa file nguồn.
function filesOf(screen) {
  const html = fs.readFileSync(path.join(PREVIEW, `${screen}.html`), "utf8");
  const linked = [...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^":?#]+\.(?:js|css))"/g)].map((m) => m[1]);
  if (linked.includes(PACK.js)) {
    const manifest = JSON.parse(fs.readFileSync(path.join(PREVIEW, "so-khach-v7-live.pack.json"), "utf8"));
    linked.push("so-khach-v7-live.pack.json", ...manifest.js, ...manifest.css);
  }
  return [`${screen}.html`, ...linked];
}

function title(screen) {
  const found = /<title>([^<]*)/.exec(fs.readFileSync(path.join(PREVIEW, `${screen}.html`), "utf8"));
  return found ? found[1].replace(/^Công nợ HTH · | · HTH$/g, "") : screen;
}

function state(base) {
  const changed = new Set([
    ...lines(git("diff", "--name-only", base, "--", REL)),
    ...lines(git("ls-files", "--others", "--exclude-standard", "--", REL)),
  ].map((f) => f.slice(REL.length + 1)));
  return {
    branch: git("rev-parse", "--abbrev-ref", "HEAD"),
    screens: screens().map((id) => ({ id, title: title(id), changed: filesOf(id).some((f) => changed.has(f)) })),
  };
}

// `base` là commit của bản Trước; bỏ trống là bản Sau, file đang có trên đĩa.
function page(screen, base) {
  const data = fs.readFileSync(path.join(DATA, `${screen}.js`), "utf8");
  if (base) return build({ page: `${screen}.html`, data, ref: base });
  const packed = pack.build();
  return build({ page: `${screen}.html`, data, files: { [PACK.js]: packed.js, [PACK.css]: packed.css } });
}

// Gọi `onChange` một lần cho mỗi đợt lưu: một lần lưu thường sinh vài sự kiện liền nhau.
function watch(folder, onChange) {
  let timer = null;
  const watcher = fs.watch(folder, { recursive: true }, (_, name) => {
    if (name && /(^|[\\/])test-[^\\/]*$/.test(name)) return;
    clearTimeout(timer);
    timer = setTimeout(onChange, 150);
  });
  return () => {
    clearTimeout(timer);
    watcher.close();
  };
}

const escapeHtml = (text) => text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

function createServer({ base = goc } = {}) {
  const viewers = new Set();
  const send = (res, status, type, body, headers = {}) => {
    res.writeHead(status, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store", ...headers });
    res.end(body);
  };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    try {
      if (url.pathname === "/") return send(res, 200, "text/html", fs.readFileSync(path.join(__dirname, "xem-truc-tiep.html")));
      if (url.pathname === "/theme.css") return send(res, 200, "text/css", fs.readFileSync(path.join(PREVIEW, "cong-no-theme.css")));
      if (url.pathname === "/trang-thai") return send(res, 200, "application/json", JSON.stringify(state(base())));
      if (url.pathname === "/doi") {
        res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
        res.write(": noi\n\n");
        viewers.add(res);
        res.on("close", () => viewers.delete(res));
        return undefined;
      }
      const found = /^\/(truoc|sau)\/([a-z0-9-]+)$/.exec(url.pathname);
      if (!found || !screens().includes(found[2])) return send(res, 404, "text/plain", "Không có màn này.");
      return send(res, 200, "text/html", page(found[2], found[1] === "truoc" ? base() : undefined), { "Content-Security-Policy": CSP });
    } catch (error) {
      // Đang lưu dở, hay màn mới chưa có ở bản Trước: báo trong khung, lần lưu sau tự nạp lại.
      return send(res, 500, "text/html", `<p style="font:16px/1.5 system-ui;padding:24px">Chưa dựng được màn này.<br>${escapeHtml(error.message.split("\n")[0])}</p>`);
    }
  });
  const notify = () => viewers.forEach((res) => res.write("data: doi\n\n"));
  const stopWatching = watch(PREVIEW, notify);
  server.on("close", stopWatching);
  return { server, notify, close: () => { viewers.forEach((res) => res.end()); server.close(); } };
}

function main(argv) {
  const at = argv.indexOf("--cong");
  const fixed = at >= 0;
  let port = fixed ? Number(argv[at + 1]) : 4310;
  const { server } = createServer();
  server.on("error", (error) => {
    if (error.code === "EADDRINUSE" && !fixed && port < 4330) return server.listen(++port, "127.0.0.1");
    console.error(error.code === "EADDRINUSE" ? `Cổng ${port} đang có chương trình khác dùng.` : error.message);
    return process.exit(1);
  });
  server.on("listening", () => console.log(`Xem trực tiếp: http://127.0.0.1:${port}/ (nhánh ${git("rev-parse", "--abbrev-ref", "HEAD")})`));
  server.listen(port, "127.0.0.1");
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { createServer, filesOf, page, screens, state, watch };
