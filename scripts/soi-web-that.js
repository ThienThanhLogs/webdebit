#!/usr/bin/env node
// Soi giao diện trên web thật, chỉ đọc: mở từng trang của hao, đo bằng cùng bộ đo của bản thử rồi nêu những gì chỉ web thật mới có.
//
//   node scripts/soi-web-that.js                               đo mọi trang ở 390, 800, 1265, 1905px
//   node scripts/soi-web-that.js --trang thong-tin-cty,bang-thu chỉ các trang này (tên file không đuôi)
//   node scripts/soi-web-that.js --so 149,5 | --so het          thêm Sổ khách của các mã sổ này, hoặc mọi sổ (1265 và 390px)
//   … --ban-sua                                                 thay CSS, JS, HTML bằng bản trong worktree: xem bản sửa với dữ liệu thật trước khi merge
//   … --anh <thư mục ngoài repo>                                thêm ảnh từng trang ở 1265 và 390px, chữ và số đã xáo
//   … --json <file ngoài repo>                                  ghi mọi chỗ đo được
//
// Lý do tồn tại: 19/12/2026 bộ quét trên bản thử sạch lỗi mà web thật có trang Thông tin cty dài hơn 40 màn hình và tên khách rớt 6 dòng,
// vì dữ liệu giả có tên 10 chữ còn tên thật dài tới 80. Cách dùng: docs/development.md, mục "Soi web thật".
//
// Ba điều giữ chắc (test: scripts/test-soi-web-that.js, preview/test-soi-web-that-browser.js):
//   1. Chỉ GET tới đúng máy chủ của web; lệnh khác và nhịp `/api/v7/presence` bị chặn ngay trong trình duyệt này.
//   2. Chỉ in tên phần tử và số đếm, không in chữ trên màn. Địa chỉ web không in ra.
//   3. Ảnh chỉ chụp sau khi xáo mọi chữ và số không phải nhãn có sẵn trong mã nguồn; thư mục ảnh phải ở ngoài repo.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { auditPage } = require('./ui-capture.js');
const { doTrang } = require('./quet-bo-cuc-do.js');
const { plan } = require('./quet-bo-cuc.js');

const PREVIEW = path.resolve(__dirname, '..', 'cong-no-web-handoff', 'preview');
const SIZES = [[390, 844], [800, 900], [1265, 560], [1905, 950]];   // 1265: cửa sổ 1280 trừ thanh cuộn 15px mà headless không vẽ
const CO_SO = [[1265, 560], [390, 844]];
const DUONG = { 'sheet-trip-queue-live': 'sheet-trip-queue' };      // trang có đường dẫn khác tên file (PAGES trong web/v7_api_tables.py)
const LOAI = {
  'trang-cuon-ngang': 'trang cuộn ngang', 'khoi-bi-cat': 'khối bị cắt', 'cuon-long': 'hai thanh cuộn ngang lồng nhau', 'ngoai-khung': 'nằm ngoài khung',
  'dai-bi-cat': 'dải tab bị cắt', 'bang-cuon-hep': 'bảng thấy dưới 2/3', 'rot-dong': 'chữ ngắn rớt dòng', 'ten-rot-dong': 'tiêu đề rớt từ 3 dòng', 'bi-cat': 'bị cắt, không có "…"',
  'tuong-phan': 'chữ khó đọc trên nền (tương phản)', 'lech-mep': 'mép lệch 1–6px', 'long-the': 'thẻ lồng trong thẻ', 'cao-qua-man': 'mục trong danh sách cao hơn một màn',
};

// ---- Không để lộ chữ trên màn ----
/** Tên phần tử, bỏ mọi chữ đi kèm: `h3.ten "Khách A"` và `button[aria-label="Khách A"]` đều chỉ còn phần trước. */
const tenPhanTu = text => String(text).split(/[\s["]/)[0].replace(/\d{5,}/g, '#');

let nhanCoSan = null;
/** Nhãn có sẵn trong mã nguồn trang (nằm trọn giữa hai thẻ hoặc hai dấu nháy): chữ đã công khai trong repo, để nguyên khi chụp. */
function nhan() {
  if (nhanCoSan) return nhanCoSan;
  nhanCoSan = new Set();
  for (const file of fs.readdirSync(PREVIEW).filter(name => /\.(html|js)$/.test(name) && !/^(test|ban-thu)/.test(name))) {
    const text = fs.readFileSync(path.join(PREVIEW, file), 'utf8');
    for (const [, a, b, c] of text.matchAll(/>([^<>{}$`\n]+)<|'([^'\n]+)'|"([^"\n]+)"/g)) nhanCoSan.add((a ?? b ?? c).trim());
  }
  return nhanCoSan;
}
/** Chữ được giữ nguyên trong ảnh: không có chữ số và trùng trọn một nhãn của mã nguồn. */
const giuNguyen = text => !/\d/.test(text) && nhan().has(text.trim());

// Chạy trong trang. `giu` null: trả mọi chữ đang có (để lọc ở ngoài); có danh sách: xáo chữ không nằm trong danh sách, trả chữ sau khi xáo.
function quaChu(giu) {
  const attrs = new Set();   // thuộc tính mà CSS in ra màn bằng attr(): cũng là chữ nhìn thấy
  for (const sheet of document.styleSheets) { try { for (const rule of sheet.cssRules) for (const [, name] of rule.cssText.matchAll(/attr\(([\w-]+)/g)) attrs.add(name); } catch { /* CSS khác nguồn */ } }
  const doc = () => {
    const out = [];
    const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) if (!/^(SCRIPT|STYLE|NOSCRIPT)$/.test(node.parentElement?.tagName ?? '') && node.textContent.trim()) out.push({ get: () => node.textContent, set: text => { node.textContent = text; } });
    for (const name of attrs) for (const el of document.querySelectorAll(`[${name}]`)) out.push({ get: () => el.getAttribute(name), set: text => el.setAttribute(name, text) });
    for (const el of document.querySelectorAll('input:not([type=checkbox],[type=radio]),textarea')) if (el.value) out.push({ get: () => el.value, set: text => { el.value = /^(date|month|number|time)$/.test(el.type) ? '' : text; } });
    return out;
  };
  if (!giu) return doc().map(item => item.get());
  const keep = new Set(giu), pick = text => text[Math.floor(Math.random() * text.length)];
  const xao = text => text.replace(/\d/g, () => pick('123456789')).replace(/\p{Lu}/gu, () => pick('ABCDEGHKLNPRSTUVX')).replace(/\p{Ll}/gu, () => pick('aeionuhcgtrs')).replace(/\p{Lo}/gu, '字');
  for (const item of doc()) if (!keep.has(item.get())) item.set(xao(item.get()));
  for (const el of document.querySelectorAll('img,canvas,video,iframe')) el.style.visibility = 'hidden';
  return doc().map(item => item.get());
}

/** Chụp một trang đã xáo chữ. Trang tự vẽ lại giữa lúc xáo và lúc chụp thì bỏ ảnh (chữ thật có thể đã hiện lại). */
async function chupDaXao(page, file) {
  const giu = [...new Set(await page.evaluate(quaChu, null))].filter(giuNguyen);
  const truoc = await page.evaluate(quaChu, giu);
  const anh = await page.screenshot();
  const sau = await page.evaluate(quaChu, null);
  if (JSON.stringify(truoc) !== JSON.stringify(sau)) return false;
  fs.writeFileSync(file, anh);
  return true;
}

// ---- Đo ----
// Chạy trong trang: mục cao hơn một màn trong danh sách từ 5 mục cùng loại (người dùng phải cuộn qua từng mục), và tiêu đề rớt từ ba dòng.
function doCao() {
  const out = [];
  const desc = el => el.tagName.toLowerCase() + (el.classList.length ? '.' + [...el.classList].slice(0, 2).join('.') : '');
  for (const box of document.querySelectorAll('ul,ol,tbody,div,section')) {
    const kids = [...box.children].filter(kid => kid.offsetHeight);
    if (kids.length < 5 || new Set(kids.map(desc)).size > 2) continue;
    for (const kid of kids) if (kid.offsetHeight > innerHeight) out.push(['cao-qua-man', desc(kid), kid.offsetHeight]);
  }
  for (const el of document.querySelectorAll('h1,h2,h3,h4')) {
    if (!el.offsetHeight) continue;
    const range = document.createRange(); range.selectNodeContents(el);
    const lines = new Set([...range.getClientRects()].filter(rect => rect.width).map(rect => Math.round(rect.top))).size;
    if (lines >= 3) out.push(['ten-rot-dong', desc(el), lines]);
  }
  return { muc: out, cao: document.documentElement.scrollHeight, man: innerHeight };
}

/** Đo một trang đang mở. Trả { cao, man, muc: { "loại | phần tử": { n, max } } }, không có chữ nào của màn. */
async function do_(page) {
  const audit = await auditPage(page, ''), layout = await page.evaluate(doTrang), tall = await page.evaluate(doCao);
  const muc = {};
  const add = (loai, el, so) => { const key = `${loai} | ${el}`, item = muc[key] ??= { n: 0, max: 0 }; item.n += 1; item.max = Math.max(item.max, so); };
  for (const m of layout.muc) add(m.loai, tenPhanTu(m.el), Math.round(m.px));
  for (const m of audit.wraps) if (m.strong) add('rot-dong', tenPhanTu(m.el), m.lines);
  for (const m of audit.clips) add('bi-cat', tenPhanTu(m.el), Math.max(m.sw - m.w, m.sh - m.h));
  for (const m of audit.contrast) add('tuong-phan', tenPhanTu(m.el), m.ratio);
  for (const m of audit.edges) add('lech-mep', `${m.side}: ${tenPhanTu(m.a)} / ${tenPhanTu(m.b)}`, m.d);
  for (const m of audit.nests) add('long-the', `${tenPhanTu(m.el)} trong ${tenPhanTu(m.in)}`, 1);
  for (const [loai, el, so] of tall.muc) add(loai, tenPhanTu(el), so);
  return { cao: tall.cao, man: tall.man, muc };
}

/** Những gì web thật có mà bản thử cùng trang, cùng cỡ không có; và trang thật dài gấp đôi bản thử trở lên (dữ liệu giả quá ngắn). */
function chiWebThat(that, gia) {
  const moi = Object.entries(that.muc).filter(([key]) => !gia?.muc[key]).map(([key, { n, max }]) => {
    const [loai, el] = key.split(' | ');
    return `${LOAI[loai] ?? loai}: ${el} ×${n}${max > 1 ? ` (tới ${max})` : ''}`;
  });
  const manThat = that.cao / that.man;
  if (gia && manThat > 4 && that.cao > gia.cao * 2) moi.push(`trang dài ${Math.round(manThat)} màn hình, bản thử chỉ ${Math.round(gia.cao / gia.man)}: dữ liệu giả ngắn hơn thật`);
  return moi;
}

// ---- Mở trang ----
/** Lý do chặn một lượt mạng, hoặc null khi được đi: chỉ GET tới đúng máy chủ của web, trừ nhịp presence (ghi "đang xem"). */
function lyDoChan(method, url, goc) {
  if (method !== 'GET') return 'không phải lệnh đọc';
  const to = new URL(url);
  if (to.origin !== new URL(goc).origin) return 'ngoài máy chủ của web';
  return to.pathname.startsWith('/api/v7/presence') ? 'nhịp presence' : null;
}

const CO_CHO = /Đang (tải|đọc)/;
/** Mở một đường của web thật rồi đo. Trả { do, chan, loiJs, anh } hoặc { loi }. */
async function soiMot(browser, goc, duong, [width, height], { banSua = false, anh = null } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', reducedMotion: 'reduce', serviceWorkers: 'block' });
  let chan = 0, loiJs = 0;
  try {
    await context.route('**/*', route => {
      const request = route.request();
      if (lyDoChan(request.method(), request.url(), goc)) { chan += 1; return route.abort(); }
      const name = path.basename(new URL(request.url()).pathname);
      const file = path.join(PREVIEW, Object.entries(DUONG).find(([, to]) => `${to}.html` === name)?.[0].concat('.html') ?? name);
      const type = { '.css': 'text/css', '.js': 'text/javascript', '.html': 'text/html' }[path.extname(file)];
      if (banSua && type && fs.existsSync(file)) return route.fulfill({ status: 200, body: fs.readFileSync(file), headers: { 'Content-Type': `${type}; charset=utf-8` } });
      return route.continue();
    });
    const page = await context.newPage();
    page.on('pageerror', () => { loiJs += 1; });
    const response = await page.goto(goc + duong, { waitUntil: 'load', timeout: 45_000 });
    if (response.status() !== 200) return { loi: `máy chủ trả ${response.status()}` };
    await page.waitForFunction(source => !new RegExp(source).test(document.body.innerText), CO_CHO.source, { timeout: 15_000 }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
    const result = { do: await do_(page), chan, loiJs };
    if (anh) result.anh = await chupDaXao(page, anh);
    return result;
  } catch (error) {
    return { loi: error.message.split('\n')[0].replaceAll(goc, '<web>') };
  } finally { await context.close(); }
}

/** Đo bản thử (dữ liệu giả) cùng trang, cùng cỡ, để so. */
async function soiBanThu(browser, name, [width, height]) {
  const { build } = require(path.join(PREVIEW, 'ban-thu.js'));
  const html = build({ page: `${name}.html`, data: fs.readFileSync(path.join(PREVIEW, 'ban-thu-du-lieu', `${name}.js`), 'utf8') });
  const context = await browser.newContext({ viewport: { width, height }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    await page.route('**/*', route => (route.request().url() === 'https://ban-thu.test/' ? route.fulfill({ status: 200, body: html, headers: { 'Content-Type': 'text/html; charset=utf-8' } }) : route.abort()));
    await page.goto('https://ban-thu.test/');
    await page.waitForFunction(source => !new RegExp(source).test(document.body.innerText), CO_CHO.source, { timeout: 5_000 }).catch(() => {});
    await page.waitForTimeout(300);
    return await do_(page);
  } finally { await context.close(); }
}

// ---- Lệnh ----
/** Thư mục hay file kết quả phải ở ngoài mọi repo git: ảnh và số đo của web thật không được lọt vào commit. */
function trongRepo(target) {
  for (let dir = path.resolve(target); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, '.git'))) return true;
    if (path.dirname(dir) === dir) return false;
  }
}

function docThamSo(argv) {
  const value = name => { const at = argv.indexOf(name); return at < 0 ? null : argv[at + 1] ?? ''; };
  const list = name => (value(name) ?? '').split(',').map(item => item.trim().replace(/\.html$/, '')).filter(Boolean);
  const opts = { trang: list('--trang'), so: list('--so'), banSua: argv.includes('--ban-sua'), anh: value('--anh'), json: value('--json') };
  const loi = [];
  const biet = plan().quet.map(page => page.name);
  for (const name of opts.trang) if (!biet.includes(name)) loi.push(`Không có trang "${name}". Các trang: ${biet.join(', ')}.`);
  for (const id of opts.so) if (id !== 'het' && !/^\d+$/.test(id)) loi.push(`Mã sổ "${id}" không phải số (hoặc "het").`);
  for (const [name, target] of [['--anh', opts.anh], ['--json', opts.json]]) {
    if (target === '') loi.push(`${name} cần một đường dẫn.`);
    else if (target && trongRepo(target)) loi.push(`${name} phải ở ngoài repo (dùng thư mục tạm của phiên).`);
  }
  return { opts, loi, biet };
}

/** Mã mọi sổ, lấy từ liên kết ở trang Nợ tháng (chỉ lấy số, không lấy tên). */
async function moiSo(browser, goc) {
  const context = await browser.newContext({ viewport: { width: 1265, height: 900 }, serviceWorkers: 'block' });
  try {
    await context.route('**/*', route => (lyDoChan(route.request().method(), route.request().url(), goc) ? route.abort() : route.continue()));
    const page = await context.newPage();
    await page.goto(`${goc}/cong-no-theo-thang.html`);
    await page.locator('a[href*="customer="]').first().waitFor({ state: 'attached', timeout: 20_000 });
    return await page.evaluate(() => [...new Set([...document.querySelectorAll('a[href*="customer="]')].map(a => new URL(a.href).searchParams.get('customer')))].filter(id => /^\d+$/.test(id)));
  } finally { await context.close(); }
}

async function main() {
  const { opts, loi, biet } = docThamSo(process.argv.slice(2));
  const goc = (process.env.WEBDEBIT_WEB_URL ?? '').replace(/\/+$/, '');
  if (!goc) loi.push('Thiếu WEBDEBIT_WEB_URL (địa chỉ web thật, đặt ở biến môi trường của máy, không ghi vào repo).');
  if (loi.length) { loi.forEach(line => console.error(`LỖI: ${line}`)); process.exit(64); }
  if (opts.anh) fs.mkdirSync(opts.anh, { recursive: true });
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ headless: true });
  const all = {};
  let hong = 0, chan = 0, luot = 0;
  try {
    const ids = opts.so.includes('het') ? await moiSo(browser, goc) : opts.so;
    const names = opts.trang.length ? opts.trang : opts.so.length ? [] : biet;
    const jobs = [];
    // Sổ khách không có ?customer= thì trang tự chọn sổ đầu; muốn xem sổ khác thì --so.
    for (const name of names) for (const size of SIZES) jobs.push({ key: name, name, duong: `/${DUONG[name] ?? name}.html`, size });
    for (const id of ids) for (const size of CO_SO) jobs.push({ key: `sổ ${id}`, name: 'so-khach-v7-live', duong: `/so-khach-v7-live.html?customer=${id}`, size });
    const banThu = new Map();
    for (const { key, name, duong, size } of jobs) {   // lần lượt từng trang: không dồn tải lên máy chủ đang có người dùng
      const anh = opts.anh && [390, 1265].includes(size[0]) ? path.join(opts.anh, `${key.replace(/^sổ /, 'so-')}-${size[0]}.png`) : null;
      const that = await soiMot(browser, goc, duong, size, { banSua: opts.banSua, anh });
      const giaKey = `${name}@${size[0]}`;
      if (!banThu.has(giaKey)) banThu.set(giaKey, await soiBanThu(browser, name, size));
      luot += 1;
      chan += that.chan ?? 0;
      const lines = that.loi ? [`KHÔNG MỞ ĐƯỢC: ${that.loi}`] : [...(that.loiJs ? [`LỖI JS trên trang: ${that.loiJs} lần`] : []), ...chiWebThat(that.do, banThu.get(giaKey)), ...(that.anh === false ? ['không chụp được: trang vẽ lại giữa lúc xáo chữ'] : [])];
      if (that.loi || that.loiJs) hong += 1;
      all[`${key}@${size[0]}`] = { ...that, gia: banThu.get(giaKey) };
      if (lines.length) console.log(`${key} ${size[0]}px\n${lines.map(line => `  - ${line}`).join('\n')}`);
    }
  } finally { await browser.close(); }
  if (opts.json) fs.writeFileSync(opts.json, `${JSON.stringify(all, null, 1)}\n`);
  console.log(`\nĐã soi ${luot} lượt trên web thật${opts.banSua ? ' với bản sửa trong worktree' : ''}, chặn ${chan} lượt không phải đọc${hong ? `, ${hong} lượt hỏng` : ''}. Chỗ không nêu là giống bản thử.`);
  if (opts.anh) console.log('Ảnh đã xáo chữ và số; vẫn chỉ để trong máy, không gắn vào thẻ việc hay PR.');
  if (hong) process.exit(1);
}

if (require.main === module) main().catch(error => { console.error(String(error.message).split('\n')[0].replaceAll(process.env.WEBDEBIT_WEB_URL ?? '\0', '<web>')); process.exit(70); });

module.exports = { tenPhanTu, giuNguyen, lyDoChan, chiWebThat, docThamSo, trongRepo, soiMot, quaChu };
