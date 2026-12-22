#!/usr/bin/env node
// Chụp các trạng thái giao diện khai báo trong spec (mục "## Ảnh chụp giao diện", khối ```json)
// và đo các luật UX đo được trên giao diện đã render. agent-run.ps1 gọi file này từ checkout chính,
// nên agent trong worktree không sửa được công cụ chụp.
//
//   node scripts/ui-capture.js --spec <spec.md> --root <thư mục chứa trang> --out <thư mục ảnh> --label after|before
//
// Ghi <out>/<state>-<w>x<h>.png, <out>/report.json, <out>/checks.md. Mã thoát 0 kể cả khi có phát hiện;
// chỉ khác 0 khi không đọc được khai báo hoặc không mở được trình duyệt.
// Test: cong-no-web-handoff/preview/test-ui-capture-bo-cuc-browser.js (nạp `auditPage`, `findings`).
// `runStep` cũng được xuất: scripts/quet-bo-cuc.js chạy lại đúng các bước kịch bản trong bản đồ màn.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

const arg = name => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : undefined; };
const specPath = arg('spec'), root = arg('root'), out = arg('out'), label = arg('label') || 'after';

const HEADING = '## Ảnh chụp giao diện';
const STEP_TIMEOUT = 5000;
// Cùng luật với kiểm mockup trong agent-run.ps1 (Test-MockupRules).
const TECH = /\b(D0\d|Q0\d|S1\d|fixture|RAM|revision|API|guardrail|GUARDRAIL|ids\s*=)/;
// Không dùng \b sau đơn vị: với JS, "ê" không phải chữ nên "Dòng 9–14 trên Sheet" từng bị coi là "14 tr".
const ABBR_MONEY = /\d+([.,]\d+)?\s?(tr|triệu|k)(?![\p{L}\d])/u;

function readCapture() {
  const text = fs.readFileSync(specPath, 'utf8');
  const at = text.indexOf(HEADING);
  if (at < 0) throw new Error(`Spec không có mục "${HEADING}".`);
  const m = /```json\s*\n([\s\S]*?)\n```/.exec(text.slice(at));
  if (!m) throw new Error(`Mục "${HEADING}" thiếu khối \`\`\`json.`);
  const c = JSON.parse(m[1]);
  if (!c.page || !Array.isArray(c.states) || !c.states.length) throw new Error('Khối chụp cần "page" và "states" (ít nhất một trạng thái).');
  const names = new Set();
  for (const s of c.states) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(s.name || '')) throw new Error(`Tên trạng thái không hợp lệ: ${JSON.stringify(s.name)} (chỉ a-z, 0-9, -).`);
    if (names.has(s.name)) throw new Error(`Trùng tên trạng thái: ${s.name}`);
    names.add(s.name);
    for (const st of s.steps || []) stepKind(st);
  }
  c.viewports = c.viewports || [[1280, 720]];
  return c;
}

// Mở trang dưới một địa chỉ https giả, không qua file://: bản thử của ban-thu.js (trang thật + dữ liệu giả) và trang gọi
// /api/ cần một origin thật mới chạy. Tệp lấy trong --root theo đường của địa chỉ; lượt ra ngoài bị chặn và ghi thành lỗi.
const ORIGIN = 'https://chup.test';
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2'};
function serve(page, errors) {
  const base = path.resolve(root);
  return page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) { errors.push(`Chặn lượt mạng ra ngoài: ${url.href}`); return route.abort(); }
    const file = path.resolve(base, '.' + decodeURIComponent(url.pathname));
    if (!file.startsWith(base + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({status: 404, body: ''});
    return route.fulfill({status: 200, body: fs.readFileSync(file), headers: {'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream'}});
  });
}

const KINDS = ['click', 'fill', 'select', 'check', 'uncheck', 'press', 'focus', 'hover', 'paste', 'waitFor'];
function stepKind(st) {
  const k = Object.keys(st).filter(x => KINDS.includes(x));
  if (k.length !== 1) throw new Error(`Bước không hợp lệ ${JSON.stringify(st)}; dùng đúng một trong: ${KINDS.join(', ')}.`);
  return k[0];
}

// Selector chạy ở strict mode: khớp 0 hoặc nhiều phần tử là lỗi, để kịch bản luôn chỉ đúng một chỗ.
async function runStep(page, st) {
  const k = stepKind(st), v = st[k], o = {timeout: STEP_TIMEOUT};
  switch (k) {
    case 'click': return page.locator(v).click(o);
    case 'fill': return page.locator(v[0]).fill(String(v[1]), o);
    case 'select': return page.locator(v[0]).selectOption(String(v[1]), o);
    case 'check': return page.locator(v).check(o);
    case 'uncheck': return page.locator(v).uncheck(o);
    case 'focus': return page.locator(v).focus(o);
    case 'hover': return page.locator(v).hover(o);
    case 'waitFor': return page.locator(v).waitFor({state: 'visible', ...o});
    case 'press': for (let i = 0; i < (st.times || 1); i++) await page.keyboard.press(v); return;
    case 'paste': // Như test browser: dán TSV vào ô đang chọn bằng ClipboardEvent.
      await page.locator(v[0]).focus(o);
      return page.locator(v[0]).evaluate((el, t) => {
        const d = new DataTransfer(); d.setData('text/plain', t);
        el.dispatchEvent(new ClipboardEvent('paste', {clipboardData: d, bubbles: true, cancelable: true}));
      }, String(v[1]));
  }
}

// Đo trong trang: cỡ chữ, tương phản (ước tính trên nền đặc gần nhất), vùng bấm, chữ cấm, cuộn ngang, focus.
function audit(rootSel) {
  const root = rootSel ? document.querySelector(rootSel) : document.body;
  if (!root) return {missingRoot: true};
  const visible = el => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0; };
  const rgb = c => { const m = c.match(/[\d.]+/g) || [0, 0, 0, 0]; return {r: +m[0], g: +m[1], b: +m[2], a: m[3] === undefined ? 1 : +m[3]}; };
  const lum = ({r, g, b}) => { const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = el => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.a > 0.5) return c; } return {r: 255, g: 255, b: 255, a: 1}; };
  const desc = el => { let d = el.tagName.toLowerCase(); if (el.id) d += '#' + el.id; else if (el.classList.length) d += '.' + el.classList[0]; for (const a of ['data-action', 'data-edit', 'data-select', 'aria-label', 'name']) if (el.getAttribute(a)) { d += `[${a}="${el.getAttribute(a).slice(0, 40)}"]`; break; } return d; };
  /* global TECH_RE, MONEY_RE -- hai hằng này được tiêm vào thân hàm khi
     serialize sang page context (xem chỗ dựng `fn` bên dưới), nên không
     khai báo tĩnh được. */
  const fonts = {}, contrast = [], words = [], seen = new Set();
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const t = n.textContent.replace(/\s+/g, ' ').trim(), el = n.parentElement;
    if (!t || !el || seen.has(el) || !visible(el) || ['SCRIPT', 'STYLE', 'OPTION'].includes(el.tagName)) continue;
    seen.add(el);
    const s = getComputedStyle(el), size = parseFloat(s.fontSize), bold = +s.fontWeight >= 700;
    (fonts[size] = fonts[size] || []).push(t.slice(0, 60));
    const fg = rgb(s.color), bg = bgOf(el), L1 = lum(fg), L2 = lum(bg);
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
    if (fg.a > 0.5 && ratio < need) contrast.push({text: t.slice(0, 60), ratio: +ratio.toFixed(2), need, el: desc(el)});
    if (TECH_RE.test(t) || MONEY_RE.test(t)) words.push(t.slice(0, 80));
  }
  const targets = [];
  for (const el of root.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [tabindex]:not([tabindex="-1"])')) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (Math.min(r.width, r.height) < 40) targets.push({el: desc(el), w: Math.round(r.width), h: Math.round(r.height)});
  }
  // Bố cục (người dùng chê 17–18/12/2026: chữ rớt dòng, mép lệch, thẻ lồng thẻ, hai hàng thẻ chia cột khác nhau).
  const wraps = [], clips = [], edges = [], nests = [], grids = [];
  const NUM = /^[-−+]?\d{1,3}(\.\d{3})+(\s?(đ|₫|VND))?$/;
  const NEAR = d => d > 0.5 && d <= 6;
  const px = v => Math.round(v);
  // Chữ ngắn (≤ 40 ký tự) mà chiếm hơn một dòng gần như luôn là lỗi: nhãn, số tiền, nút, tiêu đề.
  const tw2 = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = tw2.nextNode(); n; n = tw2.nextNode()) {
    const t = n.textContent.replace(/\s+/g, ' ').trim(), el = n.parentElement;
    if (!t || t.length > 40 || !el || !visible(el) || ['SCRIPT', 'STYLE', 'OPTION', 'TEXTAREA'].includes(el.tagName)) continue;
    const st = getComputedStyle(el), box = el.getBoundingClientRect();
    // Chữ chỉ cho trình đọc màn hình (khung 1px, cắt bằng clip) không phải chữ nhìn thấy.
    if (st.whiteSpace.startsWith('pre') || box.width < 4 || box.height < 4 || st.clip !== 'auto' || st.clipPath !== 'none') continue;
    const range = document.createRange(); range.selectNodeContents(n);
    const tops = [...range.getClientRects()].filter(rc => rc.width > 0).map(rc => rc.top).sort((x, y) => x - y);
    const lines = tops.filter((top, i) => i === 0 || top - tops[i - 1] > 4).length;
    const strong = NUM.test(t) || !!el.closest('button, h1, h2, h3, h4, th, [role=button], summary');
    if (lines > 1) wraps.push({text: t, lines, el: desc(el), strong});
  }
  const all = [...root.querySelectorAll('*')].filter(visible);
  // Chữ hay khối bị cắt: tràn mà khung ẩn phần tràn, không có "…" hay giới hạn số dòng có chủ đích.
  for (const el of all) {
    const s = getComputedStyle(el), r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || !el.textContent.trim() || s.webkitLineClamp !== 'none') continue;
    const cutX = ['hidden', 'clip'].includes(s.overflowX) && el.scrollWidth > el.clientWidth + 1 && s.textOverflow !== 'ellipsis';
    const cutY = ['hidden', 'clip'].includes(s.overflowY) && el.scrollHeight > el.clientHeight + 1;
    if (cutX || cutY) clips.push({el: desc(el), w: el.clientWidth, sw: el.scrollWidth, h: el.clientHeight, sh: el.scrollHeight});
  }
  // Thẻ: khối từ 120×40 có bo góc và viền, bóng hoặc nền khác nền cha. Bỏ ô nhập, nút, ô bảng, khung nổi.
  const SKIP = /^(BUTTON|INPUT|SELECT|TEXTAREA|A|SUMMARY|LABEL|TD|TH|TR|THEAD|TBODY|TFOOT|TABLE|IMG|SVG|CANVAS|DIALOG)$/i;
  const isCard = el => {
    if (SKIP.test(el.tagName)) return false;
    const s = getComputedStyle(el), r = el.getBoundingClientRect();
    if (r.width < 120 || r.height < 40 || ['fixed', 'absolute', 'sticky'].includes(s.position) || !(parseFloat(s.borderTopLeftRadius) > 0)) return false;
    const line = w => parseFloat(w) > 0;
    const framed = (line(s.borderTopWidth) && s.borderTopStyle !== 'none') || (line(s.borderLeftWidth) && line(s.borderRightWidth) && s.borderLeftStyle !== 'none') || s.boxShadow !== 'none';
    const bg = rgb(s.backgroundColor), pb = el.parentElement ? bgOf(el.parentElement) : {r: 255, g: 255, b: 255};
    return framed || (bg.a > 0.5 && (bg.r !== pb.r || bg.g !== pb.g || bg.b !== pb.b));
  };
  const cards = all.filter(isCard).slice(0, 400).map(el => ({el, r: el.getBoundingClientRect(), d: desc(el)}));
  const set = new Set(cards.map(c => c.el));
  for (const c of cards) { for (let p = c.el.parentElement; p && p !== root.parentElement; p = p.parentElement) if (set.has(p)) { c.parent = p; break; } }
  for (const c of cards) if (c.parent) nests.push({el: c.d, in: desc(c.parent)});
  // Mép gần thẳng mà lệch 1–6px giữa các thẻ cùng cấp (cùng thẻ cha hoặc cùng không có thẻ cha).
  const levels = new Map();
  for (const c of cards) { const k = c.parent || root; (levels.get(k) || levels.set(k, []).get(k)).push(c); }
  for (const level of levels.values()) {
    for (const [side, name] of [['left', 'trái'], ['right', 'phải'], ['top', 'trên']]) {
      const xs = [...level].sort((x, y) => x.r[side] - y.r[side]);
      for (let i = 1; i < xs.length; i++) {
        const d = xs[i].r[side] - xs[i - 1].r[side];
        if (NEAR(d)) edges.push({side: name, d: +d.toFixed(1), a: xs[i - 1].d, b: xs[i].d});
      }
    }
    // Hàng thẻ: cùng đỉnh (±6px), từ hai thẻ. Hai hàng cùng số thẻ, cùng bề ngang thì phải chia cột ở cùng chỗ.
    const rows = [];
    for (const c of [...level].sort((x, y) => x.r.top - y.r.top || x.r.left - y.r.left)) {
      const row = rows.find(rw => Math.abs(rw[0].r.top - c.r.top) <= 6);
      if (row) row.push(c); else rows.push([c]);
    }
    const multi = rows.filter(rw => rw.length > 1).map(rw => rw.sort((x, y) => x.r.left - y.r.left));
    for (let i = 1; i < multi.length; i++) {
      const p = multi[i - 1], q = multi[i];
      const span = rw => [rw[0].r.left, rw[rw.length - 1].r.right];
      if (p.length !== q.length || Math.abs(span(p)[0] - span(q)[0]) > 6 || Math.abs(span(p)[1] - span(q)[1]) > 6) continue;
      const cut = rw => rw.slice(1).map(c => px(c.r.left));
      if (cut(p).some((x, j) => Math.abs(x - cut(q)[j]) > 6)) grids.push({a: cut(p).join(','), b: cut(q).join(','), el: p[0].d});
    }
  }
  // Số tiền trong cùng một thẻ hay bảng phải cùng mép phải (đo mép của chữ, không phải của khối chứa).
  // Số nằm dưới cột ghim thì mắt không thấy nên không so. Ngoài khung nhìn elementFromPoint trả null: xét ô ghim cùng hàng.
  const nums = new Map(), underPin = (n, x) => {
    const cell = n.closest('td,th');
    return !!cell && [...cell.parentElement.children].some(c => { const q = c.getBoundingClientRect(); return c !== cell && q.left <= x && x <= q.right && getComputedStyle(c).position === 'sticky'; });
  };
  for (const n of all) {
    if (n.children.length || !NUM.test(n.textContent.trim())) continue;
    const box = n.closest('table') || cards.map(c => c.el).filter(c => c.contains(n)).pop() || root;
    const range = document.createRange(); range.selectNodeContents(n);
    const r = range.getBoundingClientRect(), x = (r.left + r.right) / 2, at = document.elementFromPoint(x, (r.top + r.bottom) / 2);
    if (at ? !n.contains(at) && !at.contains(n) : underPin(n, x)) continue;
    (nums.get(box) || nums.set(box, []).get(box)).push({r, d: desc(n)});
  }
  for (const list of nums.values()) {
    const xs = list.sort((x, y) => x.r.right - y.r.right);
    for (let i = 1; i < xs.length; i++) {
      const d = xs[i].r.right - xs[i - 1].r.right;
      if (NEAR(d)) edges.push({side: 'phải số tiền', d: +d.toFixed(1), a: xs[i - 1].d, b: xs[i].d});
    }
  }
  const a = document.activeElement, fs = a && a !== document.body ? getComputedStyle(a) : null;
  return {
    fonts: Object.entries(fonts).map(([s, l]) => ({size: +s, count: l.length, sample: l.slice(0, 3)})).sort((x, y) => x.size - y.size),
    contrast, words, targets, wraps, clips, edges, nests, grids, cards: cards.length,
    hScroll: document.documentElement.scrollWidth > window.innerWidth ? document.documentElement.scrollWidth : 0,
    focus: fs ? {el: desc(a), outline: `${fs.outlineStyle} ${fs.outlineWidth} ${fs.outlineColor}`, visibleOutline: fs.outlineStyle !== 'none' && parseFloat(fs.outlineWidth) > 0 || fs.boxShadow !== 'none'} : null,
  };
}

// Mỗi phát hiện có khóa ổn định để so với bản chụp trước thay đổi: chỉ phát hiện MỚI là do lần sửa này.
function findings(r, isBefore) {
  // Khóa bỏ chữ số trong chữ và nhãn (giờ "Cập nhật 14:53", số tiền giả) để hai lần chụp cùng chỗ ra cùng khóa; cỡ chữ giữ số.
  const f = [], add = (key, msg) => f.push({key: key.startsWith('font:') ? key : key.replace(/\d+/g, '#'), msg});
  if (r.stepError) add('step', isBefore ? `KHÔNG ÁP DỤNG trước thay đổi: ${r.stepError}` : `LỖI kịch bản: ${r.stepError}`);
  for (const e of r.errors) add('js:' + e, `LỖI JS trên trang: ${e}`);
  const a = r.audit;
  if (!a) return f;
  if (a.missingRoot) { add('root', `LỖI: không thấy vùng chụp ${r.shot}`); return f; }
  for (const x of a.fonts) {
    const ex = x.sample.map(s => `"${s}"`).join(', ');
    if (x.size < 11) add('font:' + x.size, `LỖI cỡ chữ ${x.size}px < 11px (${x.count} chỗ), ví dụ: ${ex}`);
    else if (x.size < 12) add('font:' + x.size, `CẢNH BÁO cỡ chữ ${x.size}px (${x.count} chỗ, chỉ hợp với nhãn trạng thái nhỏ), ví dụ: ${ex}`);
  }
  for (const c of a.contrast) add(`contrast:${c.text}|${c.el}`, `LỖI tương phản ${c.ratio}:1 < ${c.need}:1 (ước tính): "${c.text}" ở ${c.el}`);
  for (const w of a.words) add('word:' + w, `LỖI từ kỹ thuật/tiền viết tắt trên màn hình: "${w}"`);
  for (const t of a.targets) add(`target:${t.el}:${t.w}x${t.h}`, `CẢNH BÁO vùng bấm < 40px: ${t.el} ${t.w}×${t.h}`);
  if (a.hScroll) add('hscroll', `CẢNH BÁO trang cuộn ngang: rộng ${a.hScroll}px > khung ${r.viewport[0]}px`);
  for (const w of a.wraps || []) add(`wrap:${w.text}|${w.el}`, `${w.strong ? 'LỖI' : 'CẢNH BÁO'} rớt dòng (${w.lines} dòng): "${w.text}" ở ${w.el}`);
  for (const c of a.clips || []) add(`clip:${c.el}`, `LỖI bị cắt, không có "…": ${c.el} (chứa ${c.sw}×${c.sh}px trong ${c.w}×${c.h}px)`);
  for (const e of a.edges || []) add(`edge:${e.side}:${e.a}|${e.b}`, `CẢNH BÁO mép ${e.side} lệch ${e.d}px: ${e.a} và ${e.b}`);
  for (const n of a.nests || []) add(`nest:${n.el}|${n.in}`, `CẢNH BÁO thẻ lồng trong thẻ: ${n.el} nằm trong ${n.in}`);
  for (const g of a.grids || []) add(`grid:${g.el}`, `CẢNH BÁO hai hàng thẻ chia cột khác nhau (x = ${g.a} và ${g.b}), từ ${g.el}`);
  if (a.focus && !a.focus.visibleOutline) add('focus:' + a.focus.el, `LỖI phần tử đang focus không có viền nhìn thấy: ${a.focus.el} (outline ${a.focus.outline})`);
  return f;
}

// Gom các dòng cùng loại để báo cáo ngắn: tối đa 8 dòng mỗi loại.
function summarize(items) {
  const groups = {};
  for (const x of items) (groups[x.key.split(':')[0]] = groups[x.key.split(':')[0]] || []).push(x.msg);
  return Object.values(groups).flatMap(g => g.length > 8 ? [...g.slice(0, 8), `… thêm ${g.length - 8} dòng cùng loại (xem report.json)`] : g);
}

// Đo một trang đang mở. Hai hằng chữ cấm được tiêm vào thân hàm vì hàm chạy trong trang, không thấy biến ở đây.
function auditPage(page, shot) {
  const fn = `const TECH_RE=${TECH};const MONEY_RE=${ABBR_MONEY};return (${audit})(${JSON.stringify(shot || '')});`;
  return page.evaluate(new Function(fn));
}

async function main() {
  if (!specPath || !root || !out) { console.error('Thiếu --spec, --root hoặc --out.'); process.exit(64); }
  let cap;
  try { cap = readCapture(); } catch (e) { console.error(e.message); process.exit(65); }
  const pageFile = path.join(root, cap.page);
  fs.mkdirSync(out, {recursive: true});
  for (const f of fs.readdirSync(out)) if (/\.(png|json|md)$/.test(f)) fs.rmSync(path.join(out, f));
  if (!fs.existsSync(pageFile)) {
    fs.writeFileSync(path.join(out, 'checks.md'), `LỖI: không có trang ${cap.page} trong ${label}.\n`);
    console.log(`Không có trang ${cap.page}`); return;
  }
  const url = `${ORIGIN}/${cap.page.split(/[\\/]/).map(encodeURIComponent).join('/')}`;
  const browser = await chromium.launch({headless: true});
  const results = [];
  try {
    for (const [w, h] of cap.viewports) {
      for (const s of cap.states) {
        const page = await browser.newPage({viewport: {width: w, height: h}});
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
        const r = {name: s.name, board: s.board || '', note: s.note || '', viewport: [w, h], shot: s.shot || '', errors, file: `${s.name}-${w}x${h}.png`};
        try {
          await serve(page, errors);
          await page.goto(url);
          for (const [i, st] of (s.steps || []).entries()) {
            try { await runStep(page, st); }
            catch (e) { r.stepError = `bước ${i + 1} ${JSON.stringify(st)}: ${e.message.split('\n')[0]}`; break; }
          }
          await page.waitForTimeout(100);
          r.audit = await auditPage(page, s.shot);
          const target = s.shot ? page.locator(s.shot) : null;
          if (target && await target.count() === 1) await target.screenshot({path: path.join(out, r.file), timeout: STEP_TIMEOUT});
          else await page.screenshot({path: path.join(out, r.file), fullPage: !!s.fullPage});
        } catch (e) { r.stepError = r.stepError || e.message.split('\n')[0]; }
        finally { await page.close(); }
        r.findings = findings(r, label === 'before');
        results.push(r);
        console.log(`${label} ${r.file}: ${r.findings.length ? r.findings.length + ' phát hiện' : 'không phát hiện'}`);
      }
    }
  } finally { await browser.close(); }
  // So với bản chụp trước thay đổi (cùng trạng thái, cùng khung) nếu có.
  const prevFile = arg('compare');
  const prev = prevFile && fs.existsSync(prevFile) ? JSON.parse(fs.readFileSync(prevFile, 'utf8')) : null;
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(results, null, 2));
  const md = results.map(r => {
    const fontLine = r.audit && r.audit.fonts ? r.audit.fonts.map(x => `${x.size}px×${x.count}`).join(', ') : '—';
    const before = prev && prev.find(p => p.name === r.name && p.viewport.join() === r.viewport.join());
    const usable = before && !before.stepError;
    const oldKeys = new Set(usable ? before.findings.map(x => x.key) : []);
    const fresh = r.findings.filter(x => !oldKeys.has(x.key)), old = r.findings.filter(x => oldKeys.has(x.key));
    const head = !prev ? [] : !before ? ['- So sánh: không có bản chụp trước thay đổi cho trạng thái này.']
      : !usable ? ['- So sánh: trạng thái này chưa đạt được trước thay đổi (thao tác mới), mọi phát hiện coi là MỚI.'] : [];
    return [`### ${r.name} · ${r.viewport.join('x')} · ${label === 'before' ? 'TRƯỚC thay đổi' : 'SAU thay đổi'}`,
      `- Ảnh: ${r.file}${r.board ? ` · đối chiếu board mockup "${r.board}"` : ''}${r.note ? ` · ${r.note}` : ''}`,
      `- Cỡ chữ (px×số chỗ): ${fontLine}`,
      r.audit && r.audit.focus ? `- Đang focus: ${r.audit.focus.el} (outline ${r.audit.focus.outline})` : '- Đang focus: (không có)',
      ...head,
      ...(fresh.length ? summarize(fresh).map(x => `- ${prev ? 'MỚI: ' : ''}${x}`) : [`- Không có phát hiện${prev ? ' mới' : ''} đo được.`]),
      ...(old.length ? [`- Có sẵn trước thay đổi, không do lần sửa này: ${old.length} phát hiện (${[...new Set(old.map(x => x.key.split(':')[0]))].join(', ')}); chi tiết trong report.json.`] : [])].join('\n');
  }).join('\n\n');
  fs.writeFileSync(path.join(out, 'checks.md'), md + '\n');
}

if (require.main === module) main().catch(e => { console.error(e.stack || e.message); process.exit(70); });
module.exports = {auditPage, findings, runStep};
