#!/usr/bin/env node
// Xem trực tiếp ở máy: mở một trang có nút Trước / Sau của màn đang sửa, tự nạp lại mỗi lần lưu file, để người dùng thấy
// thay đổi ngay lúc đang sửa thay vì đợi lên web.
//
//   node scripts/xem-truc-tiep.js [--cong <số>]      in ra địa chỉ; thêm #<màn> để mở đúng màn, ví dụ #so-khach-v7-live
//
// Chạy nền từ chính worktree đang sửa, rồi mở địa chỉ đó trong khung Browser. Không ghi --cong thì lấy cổng trống đầu tiên từ
// 4310, nên nhiều phiên chạy cùng lúc được. Chỉ nghe ở 127.0.0.1. Hai nguồn:
//   Web thật (mặc định khi máy có WEBDEBIT_WEB_URL): Trước là web đang chạy, Sau là chính web đó với những file nhánh đã sửa.
//     Chỉ đọc (xem-truc-tiep-web-that.js). Web có bản mới thì tự nạp lại.
//   Dữ liệu giả: bản thử của ban-thu.js, không ra mạng, thử ghi được. Trước là origin/main.
// Ở cả hai, file nào nhánh không đụng thì lấy bản đang có trên main, nên nhánh cũ không làm màn thiếu thứ web thật đã có. File
// cả hai bên cùng sửa thì trang xem báo cần gộp main.
"use strict";
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { build, reader, sandboxCsp } = require("../cong-no-web-handoff/preview/ban-thu.js");
const pack = require("./build-so-khach-pack.js");
const { createWebThat, routes } = require("./xem-truc-tiep-web-that.js");

const ROOT = path.resolve(__dirname, "..");
const REL = "cong-no-web-handoff/preview";
const PREVIEW = path.join(ROOT, REL);
const DATA = path.join(PREVIEW, "ban-thu-du-lieu");
const PACK = { js: "so-khach-v7-pack.js", css: "so-khach-v7-pack.css" };
const PACKED = Object.values(PACK);
const LIVE = "origin/main";
// Bản thử trên hao cấm mọi khung nhúng; ở đây trang xem cùng địa chỉ được nhúng, các phần cấm khác giữ nguyên.
const CSP = sandboxCsp().replace("frame-ancestors 'none'", "frame-ancestors 'self'");

const git = (...args) => {
  const run = spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
  if (run.status !== 0) throw new Error(`git ${args[0]}: ${(run.stderr || String(run.error)).trim()}`);
  return run.stdout.trim();
};
const lines = (text) => text.split("\n").filter(Boolean);
const screens = () => fs.readdirSync(DATA).filter((f) => f.endsWith(".js")).map((f) => f.slice(0, -3)).sort();

/** Nhánh khác web thật ở đâu: `sua` là file nhánh đã sửa, `moi` là file chỉ main đã sửa, `trung` là file cả hai cùng sửa. */
function compare(live = LIVE) {
  const base = git("merge-base", "HEAD", live);
  const names = (...args) => lines(git(...args)).map((f) => f.slice(REL.length + 1));
  // File đã giống hệt main (nhánh vừa merge kiểu squash) thì không còn là chỗ khác, dù lịch sử git nói là có.
  const lech = new Set(names("diff", "--name-only", live, "--", REL));
  const sua = new Set([...names("diff", "--name-only", base, "--", REL).filter((f) => lech.has(f)), ...names("ls-files", "--others", "--exclude-standard", "--", REL)]);
  const main = names("diff", "--name-only", "--diff-filter=d", base, live, "--", REL);
  return { sua, moi: new Set(main.filter((f) => !sua.has(f))), trung: new Set(main.filter((f) => sua.has(f) && !PACKED.includes(f))) };
}

/** Cách đọc file của bản Sau: file chỉ main mới có thì lấy ở main, còn lại lấy trên đĩa. Gói Sổ khách gộp trong RAM. */
function readerOf({ moi }, live = LIVE) {
  const disk = reader(), main = reader(live);
  const read = (name) => (moi.has(name) ? main : disk)(name);
  let packed = null;
  return (name) => (PACKED.includes(name) ? (packed ??= pack.build(read))[name === PACK.js ? "js" : "css"] : read(name));
}

// Mọi file trong preview/ góp vào một màn. Gói Sổ khách tính theo file nguồn, vì người sửa sửa file nguồn.
function filesOf(screen, read = reader()) {
  const linked = [...read(`${screen}.html`).matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^":?#]+\.(?:js|css))"/g)].map((m) => m[1]);
  return [`${screen}.html`, ...linked, ...(linked.includes(PACK.js) ? packSources(read) : [])];
}
function packSources(read = reader()) {
  const manifest = JSON.parse(read("so-khach-v7-live.pack.json"));
  return ["so-khach-v7-live.pack.json", ...manifest.js, ...manifest.css];
}

function title(screen, read) {
  const found = /<title>([^<]*)/.exec(read(`${screen}.html`));
  return found ? found[1].replace(/^Công nợ HTH · | · HTH$/g, "") : screen;
}

function state(diff, read = readerOf(diff)) {
  const paths = Object.entries(routes());
  return {
    branch: git("rev-parse", "--abbrev-ref", "HEAD"),
    screens: screens().map((id) => {
      const files = filesOf(id, read);
      return {
        id, title: title(id, read), path: paths.findLast(([, file]) => file === `${id}.html`)?.[0] ?? `/${id}.html`,
        changed: files.some((f) => diff.sua.has(f)), trung: files.filter((f) => diff.trung.has(f)).length,
      };
    }),
  };
}

/** Bản thử một màn với dữ liệu giả: `ref` là commit của bản Trước, `read` là cách đọc của bản Sau. */
const page = (screen, { ref, read }) => build({ page: `${screen}.html`, data: fs.readFileSync(path.join(DATA, `${screen}.js`), "utf8"), ref, read });

// Windows báo "change" cả khi file chỉ được đọc (giờ truy cập đổi): file không vừa được ghi thì không phải lưu.
function saved(file) {
  try {
    return Date.now() - fs.statSync(file).mtimeMs < 5_000;
  } catch {
    return true;   // vừa bị xóa hay đổi tên
  }
}

// Gọi `onChange` một lần cho mỗi đợt lưu: một lần lưu thường sinh vài sự kiện liền nhau.
function watch(folder, onChange) {
  let timer = null;
  const watcher = fs.watch(folder, { recursive: true }, (kind, name) => {
    if (name && /(^|[\\/])test-[^\\/]*$/.test(name)) return;
    if (name && kind === "change" && !saved(path.join(folder, name))) return;
    clearTimeout(timer);
    timer = setTimeout(onChange, 150);
  });
  return () => {
    clearTimeout(timer);
    watcher.close();
  };
}

const escapeHtml = (text) => text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

/** `live`: commit của bản Trước. `web`: địa chỉ web thật, bỏ trống thì chỉ có dữ liệu giả. `diff`: nhánh khác web ở đâu.
 *  `pull(done)`: lấy main mới khi web thật vừa có bản mới. */
function createServer({ live = LIVE, web = "", diff = () => compare(live), pull = fetchMain } = {}) {
  const viewers = new Set();
  let seen = null, version = null;
  const now = () => (seen ??= ((found) => ({ diff: found, read: readerOf(found, live) }))(diff()));
  const edited = (name) => {
    const { diff: { sua }, read } = now();
    return sua.has(name) || (PACKED.includes(name) && packSources(read).some((f) => sua.has(f))) ? read(name) : null;
  };
  const tell = (what) => {
    seen = null;
    viewers.forEach((res) => res.write(`data: ${what}\n\n`));
  };
  // Web thật vừa đổi giao diện: lấy main mới rồi nạp lại cả hai bản.
  const onVersion = (found) => {
    if (!found || found === version) return;
    const first = version == null;
    version = found;
    if (!first) pull(() => tell("web"));
  };
  const webThat = web ? createWebThat({ web, edited, onVersion }) : null;
  const send = (res, status, type, body, headers = {}) => {
    res.writeHead(status, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store", ...headers });
    res.end(body);
  };

  const server = http.createServer(async (req, res) => {
    const { port } = server.address();
    const shell = `http://127.0.0.1:${port}`;
    const which = { [`truoc.localhost:${port}`]: "truoc", [`sau.localhost:${port}`]: "sau" }[req.headers.host];
    try {
      if (webThat && which) return await webThat(req, res, { which, shell });
      if (req.headers.host !== `127.0.0.1:${port}`) return send(res, 403, "text/plain", `Mở bằng địa chỉ ${shell}/`);
      const url = new URL(req.url, shell);
      if (url.pathname === "/") return send(res, 200, "text/html", fs.readFileSync(path.join(__dirname, "xem-truc-tiep.html")));
      if (url.pathname === "/theme.css") return send(res, 200, "text/css", fs.readFileSync(path.join(PREVIEW, "cong-no-theme.css")));
      if (url.pathname === "/trang-thai") {
        seen = null;   // gộp main xong mà chưa lưu file nào thì lời báo "cần gộp main" cũ vẫn còn: mở lại trang là tính lại
        return send(res, 200, "application/json", JSON.stringify({ web: Boolean(web), ...state(now().diff, now().read) }));
      }
      if (url.pathname === "/doi") {
        res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
        res.write(": noi\n\n");
        viewers.add(res);
        res.on("close", () => viewers.delete(res));
        return undefined;
      }
      const found = /^\/(truoc|sau)\/([a-z0-9-]+)$/.exec(url.pathname);
      if (!found || !screens().includes(found[2])) return send(res, 404, "text/plain", "Không có màn này.");
      return send(res, 200, "text/html", page(found[2], found[1] === "truoc" ? { ref: live } : { read: now().read }), { "Content-Security-Policy": CSP });
    } catch (error) {
      // Đang lưu dở, hay màn mới chưa có ở bản Trước: báo trong khung, lần lưu sau tự nạp lại.
      if (res.headersSent) return res.end();
      return send(res, 500, "text/html", `<p style="font:16px/1.5 system-ui;padding:24px">Chưa dựng được màn này.<br>${escapeHtml(error.message.split("\n")[0])}</p>`);
    }
  });
  const stopWatching = watch(PREVIEW, () => tell("sau"));
  // Hỏi web thật có bản mới chưa, chỉ khi đang có người xem.
  const ask = () => fetch(new URL("/cong-no-theme.css", web), { signal: AbortSignal.timeout(15_000) })
    .then((answer) => { onVersion(answer.headers.get("x-ban-web")); return answer.body?.cancel(); }).catch(() => {});
  const timer = web ? setInterval(() => viewers.size && ask(), 60_000) : null;
  server.on("close", () => { stopWatching(); clearInterval(timer); });
  return { server, tell, ask, close: () => { viewers.forEach((res) => res.end()); server.close(); server.closeAllConnections(); } };
}

function fetchMain(done) {
  spawn("git", ["fetch", "-q", "origin", "main"], { cwd: ROOT, stdio: "ignore", windowsHide: true }).on("error", done).on("exit", done);
}

function main(argv) {
  const at = argv.indexOf("--cong");
  const fixed = at >= 0;
  let port = fixed ? Number(argv[at + 1]) : 4310;
  const web = process.env.WEBDEBIT_WEB_URL ?? "";
  const { server, tell } = createServer({ web });
  server.on("error", (error) => {
    if (error.code === "EADDRINUSE" && !fixed && port < 4330) return server.listen(++port, "127.0.0.1");
    console.error(error.code === "EADDRINUSE" ? `Cổng ${port} đang có chương trình khác dùng.` : error.message);
    return process.exit(1);
  });
  server.on("listening", () => {
    console.log(`Xem trực tiếp: http://127.0.0.1:${port}/ (nhánh ${git("rev-parse", "--abbrev-ref", "HEAD")})`);
    if (!web) console.log("Máy chưa có WEBDEBIT_WEB_URL nên chỉ xem được với dữ liệu giả.");
    fetchMain(() => tell("web"));
  });
  server.listen(port, "127.0.0.1");
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { compare, createServer, filesOf, page, readerOf, screens, state, watch };
