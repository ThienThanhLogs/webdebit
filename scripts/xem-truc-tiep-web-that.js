// Phần "Web thật" của trang xem trực tiếp (scripts/xem-truc-tiep.js): chuyển từng yêu cầu của khung hình tới web đang chạy, chỉ
// đọc, và ở bản Sau thay đúng những file mà nhánh đã sửa. File nào nhánh không đụng thì lấy từ web thật, nên bản Sau không thể
// thiếu thứ web thật đang có.
//
// Ba điều giữ chắc (test: scripts/test-xem-truc-tiep.js):
//   1. Chỉ GET tới đúng máy chủ của web (cùng luật với soi-web-that.js); lệnh ghi bị chặn ở đây, không tới web thật.
//   2. Chỉ trang xem trực tiếp ở cùng máy được nhúng và đọc; trang web lạ gọi vào thì bị từ chối.
//   3. Không in địa chỉ web thật, kể cả trong câu báo lỗi.
"use strict";
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const path = require("node:path");
const { lyDoChan } = require("./soi-web-that.js");

const WEB = path.resolve(__dirname, "..", "cong-no-web-handoff", "web");
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript" };
const PASS = ["content-type", "content-disposition", "content-range", "accept-ranges"];
const CHI_XEM = { error: "CHI_XEM", message: "Đang xem trên dữ liệu thật nên không ghi được. Muốn thử ghi thì chọn Dữ liệu giả." };

const source = (name) => fs.readFileSync(path.join(WEB, name), "utf8");

/** Đường dẫn của từng trang trên web thật, đọc từ PAGES của máy chủ: { "/sheet-trip-queue.html": "sheet-trip-queue-live.html" }. */
function routes() {
  const block = /^PAGES = \{([\s\S]*?)^\}/m.exec(source("v7_api_tables.py"));
  if (!block) throw new Error("Không đọc được PAGES trong v7_api_tables.py.");
  return Object.fromEntries([...block[1].matchAll(/"(\/[^"]*)": "([^"]+)"/g)].map((m) => [m[1], m[2]]));
}

/** CSP máy chủ gửi kèm trang, để file đã sửa chạy đúng điều kiện như trên web thật. */
function pageCsp() {
  const found = /"(default-src 'none'; script-src[^"]*)"\s*"([^"]*)"/.exec(source("v7_api_send.py"));
  if (!found) throw new Error("Không đọc được CSP của trang trong v7_api_send.py.");
  return found[1] + found[2];
}

const message = (text) => `<!doctype html><meta charset="utf-8"><p style="font:16px/1.5 system-ui;padding:24px">${text}</p>`;

// Báo cho trang xem biết khung đang ở đâu (đổi sổ, đổi tháng, bấm sang màn khác), để Trước và Sau luôn mở cùng một chỗ.
const reporter = (shell) => `(() => {
  let last = '';
  const tell = () => {
    const now = location.pathname + location.search;
    if (now !== last) parent.postMessage({ noi: last = now }, ${JSON.stringify(shell)});
  };
  tell();
  setInterval(tell, 300);
})();
`;

/** Hàm đọc một đường dẫn của web thật. Tên máy cố định từ đầu, yêu cầu tới sau chỉ góp được đường dẫn; không đi theo chuyển hướng. */
function readerOfWeb(web) {
  const { protocol, hostname, port } = new URL(web);
  const { request } = protocol === "https:" ? https : http;
  return (at, headers) => new Promise((done, fail) => {
    const out = request({ hostname, port, path: at, method: "GET", headers, timeout: 60_000 }, (answer) => {
      const parts = [];
      answer.on("data", (part) => parts.push(part)).on("error", fail)
        .on("end", () => done({ status: answer.statusCode, headers: answer.headers, data: Buffer.concat(parts) }));
    });
    out.on("timeout", () => out.destroy(new Error("quá giờ"))).on("error", fail).end();
  });
}

/**
 * `web`: địa chỉ web thật. `edited(name)`: nội dung file khi nhánh đã sửa nó, không thì null.
 * Trả hàm xử lý một yêu cầu; `which` là "truoc" hay "sau".
 */
function createWebThat({ web, edited, onVersion = () => {} }) {
  const at = new URL(web).origin, get = readerOfWeb(web);
  const pages = routes();

  return async function handle(req, res, { which, shell }) {
    const reply = (status, type, body, headers = {}) => {
      res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers });
      res.end(body);
    };
    const json = (status, body) => reply(status, "application/json; charset=utf-8", JSON.stringify(body));
    const html = (status, body, csp) => reply(status, "text/html; charset=utf-8",
      body.replace(/<meta charset="utf-8">/i, (meta) => `${meta}\n<script src="/__xem.js"></script>`),
      { "Content-Security-Policy": csp.replace("frame-ancestors 'none'", `frame-ancestors ${shell}`), "Referrer-Policy": "no-referrer" });
    const notice = (status, text) => html(status, message(text), "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'");

    const inside = ["same-origin", "none", undefined].includes(req.headers["sec-fetch-site"]);
    if (!inside && req.headers["sec-fetch-dest"] !== "iframe") return json(403, { error: "NGUON_LA", message: "Chỉ trang xem trực tiếp được đọc." });

    const target = new URL(req.url, at);
    if (target.pathname === "/__xem.js") return reply(200, "text/javascript; charset=utf-8", reporter(shell));
    // Nhịp "đang xem" và sổ lỗi là lệnh ghi: trả lời tại chỗ để trang không báo mất mạng.
    if (target.pathname === "/api/v7/presence/stream") return res.writeHead(204).end();
    if (target.pathname === "/api/v7/presence") return json(200, { people: [] });
    if (target.pathname === "/api/v7/client-log") return json(200, { ok: true });
    if (lyDoChan(req.method, target.href, at)) return json(403, CHI_XEM);

    const name = pages[target.pathname] ?? target.pathname.slice(1);
    const body = which === "sau" && /^[\w.-]+$/.test(name) && TYPES[path.extname(name)] ? edited(name) : null;
    if (body != null) return path.extname(name) === ".html" ? html(200, body, pageCsp()) : reply(200, `${TYPES[path.extname(name)]}; charset=utf-8`, body);

    const page = req.headers["sec-fetch-dest"] === "iframe" || name.endsWith(".html");
    let answer;
    try {
      answer = await get(target.pathname + target.search, { accept: req.headers.accept ?? "*/*", ...(req.headers.range && { range: req.headers.range }) });
    } catch {
      return page ? notice(502, "Không nối được web thật. Chọn Dữ liệu giả để xem tiếp.") : json(502, { error: "WEB_THAT", message: "Không nối được web thật." });
    }
    const { headers, data } = answer;
    onVersion(headers["x-ban-web"]);
    if (page && answer.status !== 200) return notice(answer.status, answer.status === 404 ? "Web thật chưa có màn này." : `Web thật trả lỗi ${answer.status} cho màn này.`);
    if (page && headers["content-type"]?.startsWith("text/html")) return html(200, data.toString("utf8"), headers["content-security-policy"] ?? pageCsp());
    // Không chuyển X-Ban-Web: trang xem tự nạp lại khi web có bản mới, băng "Tải lại trang" trong khung là thừa.
    const kept = Object.fromEntries(PASS.filter((key) => headers[key]).map((key) => [key, headers[key]]));
    res.writeHead(answer.status, { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...kept });
    return res.end(data);
  };
}

module.exports = { createWebThat, pageCsp, routes };
