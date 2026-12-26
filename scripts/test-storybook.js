#!/usr/bin/env node
// Kiểm Storybook đã build (storybook-static/) trong Chromium không giao diện. `npm run test:storybook` build rồi gọi file này.
//
//   node scripts/test-storybook.js                   mọi story: dựng được, play function đạt, không lỗi console, không ra mạng,
//                                                    không tràn ngang ở 1280 và 390, không có lỗi tiếp cận ngoài NO_A11Y
//   node scripts/test-storybook.js --anh             thêm so ảnh chuẩn (stories/anh-chuan/<hệ máy>/)
//   node scripts/test-storybook.js --cap-nhat-anh    ghi lại ảnh chuẩn; chỉ chạy khi đã xem ảnh lệch và đồng ý với thay đổi
//
// Vì sao không dùng @storybook/addon-vitest: repo chạy test bằng `node --test` và thư viện playwright; thêm Vitest là bộ chạy test
// thứ hai. @storybook/test-runner không chạy với Storybook 11. Chưa nằm trong `npm run check` và CI (docs/storybook/migration-plan.md).

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const SITE = path.join(ROOT, "storybook-static");
const BASELINE = path.join(ROOT, "stories", "anh-chuan", process.platform);
const DIFFS = path.join(ROOT, ".storybook-anh");
const UPDATE = process.argv.includes("--cap-nhat-anh");
const VISUAL = UPDATE || process.argv.includes("--anh");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

// Lỗi tiếp cận đã có sẵn ở thành phần thật: ghi để thấy nợ, không sửa trong Storybook. Sửa xong ở web thì xóa dòng. Khóa: luật axe.
const NO_A11Y = {};

// Story được so ảnh: [id, [khổ màn]]. Chỉ khổ có ý nghĩa với thành phần đó.
const KHO = { m1920: [1920, 1080], m1440: [1440, 900], m1280: [1280, 800], m1265: [1265, 560], m800: [800, 900], m390: [390, 844] };
const ANH = [
  ["token--colors", ["m1280"]],
  ["nut--primary", ["m1280"]],
  ["nut-hinh--toolbar", ["m1280"]],
  ["vien-loc--applied", ["m1280"]],
  ["o-tien--error-state", ["m1280"]],
  ["o-tich--selected", ["m1280"]],
  ["nhan-trang-thai--warning", ["m1280"]],
  ["so-tien--missing", ["m1280"]],
  ["hop-thoai--confirm", ["m1280", "m390"]],
  ["menu-cot--middle", ["m1280"]],
  ["chon-thang--long-book", ["m1280", "m390"]],
  ["bang--wide", ["m1280", "m390"]],
  ["bang-chuyen--default", ["m1920", "m1440", "m1280"]],
  ["tong-ket-thang--current", ["m1280", "m390"]],
  ["so-khach--dense", ["m1920", "m1440", "m1280", "m1265", "m800", "m390"]],
];

let server, browser, origin;

/** File tĩnh trong SITE; đường dẫn ra ngoài thư mục đó trả 404. */
function serve(request, response) {
  const name = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  const file = path.join(SITE, name === "/" ? "index.html" : name);
  if (!file.startsWith(SITE + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream" });
  fs.createReadStream(file).pipe(response);
}

const stories = fs.existsSync(path.join(SITE, "index.json"))
  ? Object.values(JSON.parse(fs.readFileSync(path.join(SITE, "index.json"), "utf8")).entries).filter((entry) => entry.type === "story")
  : [];

before(async () => {
  server = http.createServer(serve);
  await new Promise((resolve) => { server.listen(0, "127.0.0.1", resolve); });
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ headless: true });
});
after(async () => {
  await browser?.close();
  server?.close();
});

/** Mở một story, chờ Storybook báo chạy xong cả play function. */
async function openStory(id, [width, height]) {
  const context = await browser.newContext({ viewport: { width, height }, locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh", reducedMotion: "reduce" });
  const page = await context.newPage();
  const problems = [];
  page.on("pageerror", (error) => problems.push(`lỗi trong trang: ${error.message}`));
  page.on("console", (message) => { if (message.type() === "error") problems.push(`console: ${message.text()}`); });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (["data:", "blob:"].includes(url.protocol)) return route.continue();
    if (url.origin === origin && !url.pathname.includes("/api/")) return route.continue();
    problems.push(`lượt mạng không được phép: ${url.origin === origin ? url.pathname : url.origin}`);
    return route.abort();
  });
  await page.goto(`${origin}/iframe.html?id=${id}&viewMode=story`);
  const finished = await page.waitForFunction(() => globalThis.__STORYBOOK_ADDONS_CHANNEL__?.last("storyFinished")?.[0], null, { timeout: 30000 });
  const result = await finished.jsonValue();
  // `status` của storyFinished chỉ nói về bộ kiểm tiếp cận; story hay play function hỏng nằm ở hai sự kiện này.
  const thrown = await page.evaluate(() => ["playFunctionThrewException", "storyThrewException"].flatMap((name) => globalThis.__STORYBOOK_ADDONS_CHANNEL__.last(name) ?? []).map((error) => error?.message ?? String(error)));
  problems.push(...thrown.map((message) => `story hỏng: ${message}`));
  await page.evaluate(() => document.fonts.ready);
  return { context, page, problems, result };
}
const pageOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("có bản build và có story", () => {
  assert.ok(stories.length > 0, "Chưa có storybook-static/. Chạy npm run build-storybook trước.");
});

test("bản build không lẫn dữ liệu kết nối của web thật", () => {
  const files = fs.readdirSync(SITE, { recursive: true }).map((name) => path.join(SITE, name)).filter((file) => fs.statSync(file).isFile());
  assert.deepEqual(files.filter((file) => /\.(env|py|pgsql|sql|pem|key)$/.test(file)), []);
});

for (const story of UPDATE ? [] : stories) {
  test(`${story.title} › ${story.name}`, async () => {
    const { context, page, problems, result } = await openStory(story.id, KHO.m1280);
    try {
      assert.equal(result.status, "success", `story không chạy xong: ${JSON.stringify(result).slice(0, 600)}`);
      assert.ok((await page.locator("#storybook-root > *").count()) > 0, "story không vẽ gì");
      const axe = (result.reporters ?? []).find((report) => report.type === "a11y");
      assert.ok(axe, "bộ kiểm tiếp cận không chạy");
      const violations = (axe.result?.violations ?? []).filter((rule) => !(rule.id in NO_A11Y));
      assert.deepEqual(violations.map((rule) => `${rule.id}: ${rule.nodes.map((node) => node.target).join(" | ").slice(0, 300)}`), [], "lỗi tiếp cận");
      assert.ok((await pageOverflow(page)) <= 0, "tràn ngang ở 1280px");
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(100);
      assert.ok((await pageOverflow(page)) <= 0, "tràn ngang ở 390px");
      assert.deepEqual(problems, []);
    } finally {
      await context.close();
    }
  });
}

/** Tỉ lệ điểm ảnh khác nhau giữa hai PNG, so trong trình duyệt để khỏi thêm thư viện. Khác khổ thì là 1. */
const difference = (page, a, b) => page.evaluate(async (sources) => {
  const read = async (source) => {
    const image = new Image();
    image.src = `data:image/png;base64,${source}`;
    await image.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
    const brush = canvas.getContext("2d");
    brush.drawImage(image, 0, 0);
    return brush.getImageData(0, 0, image.width, image.height);
  };
  const [left, right] = await Promise.all(sources.map(read));
  if (left.width !== right.width || left.height !== right.height) return 1;
  let changed = 0;
  for (let at = 0; at < left.data.length; at += 4) {
    if ([0, 1, 2].some((channel) => Math.abs(left.data[at + channel] - right.data[at + channel]) > 24)) changed += 1;
  }
  return changed / (left.width * left.height);
}, [a.toString("base64"), b.toString("base64")]);

for (const [id, sizes] of VISUAL ? ANH : []) {
  for (const size of sizes) {
    const name = `${id}.${size}.png`;
    test(`ảnh ${name}`, async (t) => {
      const file = path.join(BASELINE, name);
      const { context, page } = await openStory(id, KHO[size]);
      try {
        await page.waitForTimeout(300);
        const shot = await page.screenshot({ animations: "disabled" });
        if (UPDATE) {
          fs.mkdirSync(BASELINE, { recursive: true });
          fs.writeFileSync(file, shot);
          return;
        }
        if (!fs.existsSync(file)) { t.skip(`chưa có ảnh chuẩn cho ${process.platform}`); return; }
        const ratio = await difference(page, fs.readFileSync(file), shot);
        if (ratio > 0.001) {
          fs.mkdirSync(DIFFS, { recursive: true });
          fs.writeFileSync(path.join(DIFFS, name), shot);
        }
        assert.ok(ratio <= 0.001, `lệch ${(ratio * 100).toFixed(2)}% điểm ảnh. Ảnh mới: .storybook-anh/${name}. Đồng ý thay đổi thì chạy --cap-nhat-anh.`);
      } finally {
        await context.close();
      }
    });
  }
}
