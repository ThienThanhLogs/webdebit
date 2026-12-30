#!/usr/bin/env node
// Quét bố cục cả web ở ba cỡ màn, mức trần "chỉ được giảm" (làm theo scripts/check-css-tokens.js).
//
//   node scripts/quet-bo-cuc.js                       quét và so với mức trần
//   node scripts/quet-bo-cuc.js --trang bang-thu      chỉ quét trang có tên chứa chuỗi này (dùng khi đang sửa dở)
//   node scripts/quet-bo-cuc.js --update              hạ mức trần về số hiện tại (chỉ hạ, không nâng)
//   node scripts/quet-bo-cuc.js --json <file>         ghi thêm mọi chỗ lỗi (phần tử, số px) ra file, để đọc làm danh sách việc
//
// Lý do tồn tại: 18/12/2026 người kiểm thử đi web thật ở 1920, 800 và 390px và gặp cột bị khuất ở Tổng quan 800px, bảng
// 860px trong vùng 325px ở Việc cần làm, hai thanh cuộn ngang ở Lịch sử, dải tab bị cắt ở Bảng thu, nút nằm ngoài khung ở
// Sổ khách. Sửa một màn thì lỗi cùng loại vẫn còn ở màn khác vì không có gì quét cả web. Mỗi trang có dữ liệu giả
// (preview/ban-thu-du-lieu/) được dựng thành bản thử, mở ở 390×844, 800×900, 1280×800 và đo sáu loại lỗi
// (năm loại giao cộng bang-cuon-hep, scripts/quet-bo-cuc-do.js). Lỗi hiện có ghi ở scripts/quet-bo-cuc-baseline.json theo trang, cỡ và loại.
//
// Kết quả không phụ thuộc máy: phông bị thay bằng DejaVu Sans nhúng sẵn (scripts/quet-bo-cuc-phong/), giờ bị dừng ở một
// ngày cố định (page.clock: install rồi pauseAt), múi giờ Asia/Ho_Chi_Minh, không hoạt ảnh. Lý do chọn: docs/development.md
// mục "Quét bố cục cả web".
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { runStep } = require('./ui-capture.js');
const { doTrang } = require('./quet-bo-cuc-do.js');

const ROOT = path.resolve(__dirname, '..');
const PREVIEW = path.join(ROOT, 'cong-no-web-handoff', 'preview');
const MAN = path.join(ROOT, '.claude', 'skills', 'kiem-chung-web', 'man');
const BASELINE = path.join(__dirname, 'quet-bo-cuc-baseline.json');
const FONT_DIR = path.join(__dirname, 'quet-bo-cuc-phong');

const ORIGIN = 'https://quet.test';
const SIZES = [[390, 844], [800, 900], [1280, 800]];
// Ngày cố định (15:00 giờ Việt Nam): dữ liệu giả tính ngày theo Date.now() nên số và nhãn ngày không trôi theo ngày chạy.
const NOW = new Date('2026-12-16T08:00:00.000Z');
const CONCURRENCY = 4;

const KINDS = {
  'trang-cuon-ngang': 'trang cuộn ngang',
  'khoi-bi-cat': 'khối bị khung ẩn phần tràn cắt',
  'cuon-long': 'hai thanh cuộn ngang lồng nhau',
  'ngoai-khung': 'nút/link/tiêu đề cột ngoài khung nhìn hoặc ngoài khung chứa',
  'dai-bi-cat': 'dải tab/viên lọc bị cắt',
  'bang-cuon-hep': 'bảng trong khung cuộn chỉ thấy dưới 2/3 bề rộng, không ghim cột đầu',
};

// Trạng thái quét thêm ngoài trạng thái mặc định, theo tên trạng thái trong bản đồ màn (.claude/skills/kiem-chung-web/man/).
// Chọn trạng thái đổi bố cục (mở nhóm, đang lọc, mở hộp thoại, màn khác của ngăn phải), không chọn các ca chỉ khác dữ liệu.
const THEM_TRANG_THAI = {
  'bot-zalo': ['2-mo-nhom', '4-nhom-zalo'],
  'dashboard-v7': ['2-mo-het', '3-loc-chong'],
  'doanh-thu': ['2-mo-hang', '3-khach'],
  'hoi-dap': ['2-man-bang', '3-man-tong-hop', '4-man-so-sanh', '8-chon-khach'],
  'lich-su-ghi-so': ['2-loc-mot-nguoi'],
  'loai-phu-phi': ['2-them-loai'],
  'may-chay': ['2-bang-viec', '3-kiem-booking'],
  'noi-wechat': ['2-quet-ma', '3-nhan-thu', '4-da-noi'],
  'so-khach-v7-live': ['3-phieu-thu-xem-lai', '4-ghi-phieu-thu', '5-can-xu-ly', '7-hoi-phi'],
  'theo-doi-viec': ['2-bang-cot', '3-mo-the', '4-them-viec'],
  'thong-tin-cty': ['2-mo-mot-khach'],
  'viec-can-lam': ['2-mo-mot-so'],
};

// Trang chưa có bản đồ màn: kịch bản riêng của bộ quét (cùng dạng bước với bản đồ màn, chạy bằng runStep của ui-capture.js).
const KICH_BAN_RIENG = {
  'doi-xe': [{ name: '2-so-nguoi', steps: [{ waitFor: '[data-act="mo"][data-loai="nguoi"] >> nth=0' }, { click: '[data-act="mo"][data-loai="nguoi"] >> nth=0' }, { waitFor: '[data-act="ve-tong"]' }] },
    { name: '3-so-xe', steps: [{ waitFor: '[data-act="mo"][data-loai="xe"] >> nth=0' }, { click: '[data-act="mo"][data-loai="xe"] >> nth=0' }, { waitFor: '[data-act="ve-tong"]' }] }],
  'doi-xe-bang-ke': [{ name: '2-thang-da-gui', steps: [{ click: '[data-act="thang"][data-thang="2026-11-01"]' }, { waitFor: '.dxt-thang.on[data-thang="2026-11-01"]' }] },
    { name: '3-thang-da-doi-chieu', steps: [{ click: '[data-act="thang"][data-thang="2026-10-01"]' }, { waitFor: '.dxt-thang.on[data-thang="2026-10-01"]' }] }],
  'nguoi-dung': [{ name: '2-them-nguoi', steps: [{ waitFor: '#add-open' }, { click: '#add-open' }, { waitFor: '#add-login' }] },
    { name: '3-tat-bot-wechat', steps: [{ waitFor: '[data-wx-act="gat"][data-ai="lan@mau.test"]' }, { click: '[data-wx-act="gat"][data-ai="lan@mau.test"]' }, { waitFor: '#users .hoi' }] }],
  'zalo-chat': [{ name: '2-mo-hoi-thoai', steps: [{ waitFor: '.conv >> nth=0' }, { click: '.conv >> nth=0' }, { waitFor: '.msg >> nth=0' }] }],
};

// Bước khác cho cửa sổ hẹp (dưới 761px) ở những trạng thái mà bản đồ màn viết cho cửa sổ rộng: màn hẹp bố trí khác (gập nhóm,
// đưa bảng vào thẻ phải bấm mở) nên cần thêm một cú bấm. Mỗi mục nhận bước gốc, trả bước cho màn hẹp.
const THE_MAN = { click: '.hdt-the-man >> nth=0' };   // Hỏi đáp: ở màn hẹp, màn bảng/tổng hợp/so sánh chỉ hiện thẻ, bấm thẻ mới mở
// Chờ câu trả lời hiện xong trước khi bấm thẻ: ngăn mở thì cột chat bên dưới ẩn.
const hoiDapHep = steps => steps.flatMap(step => (!step.waitFor || /hdt-goi-y/.test(step.waitFor) ? [step]
  : /hien/.test(step.waitFor) ? [] : [{ waitFor: '.hdt-the-man >> nth=0' }, { waitFor: '.hdt-dap:not(.hien)' }, THE_MAN, step]));
const BUOC_HEP = {
  // Tổng quan ở màn hẹp: nhóm Quá hạn gập (bấm mới thấy ô 4), viên "bỏ lọc" nằm ở dải lọc ghim trên đầu (data-drop), không ở #chips.
  'dashboard-v7#3-loc-chong': steps => steps.flatMap(step => (step.click === '.tile[data-tier="4"]' ? [{ click: '.brk .late' }, step]
    : step.waitFor?.startsWith('#chips [data-clear=') ? [{ waitFor: step.waitFor.replace('#chips [data-clear=', '[data-drop=') }] : [step])),
  'hoi-dap#2-man-bang': hoiDapHep,
  'hoi-dap#3-man-tong-hop': hoiDapHep,
  'hoi-dap#4-man-so-sanh': hoiDapHep,
  // Sổ khách ở điện thoại chỉ để xem: chuyến có phụ phí cần xem mở khung chi tiết từ dưới lên.
  'so-khach-v7-live#7-hoi-phi': steps => [steps[0], { click: '.trip-card tr[data-row="trip-2"] .ph-cont' }, { waitFor: '.ph-ask' }],
};
const NHO_HEP = 761;
const HEP_DUOI = { 'hoi-dap': 1101 };   // Hỏi đáp: tới 1100px ngăn màn phủ cột chat và không tự mở (hoi-dap-man.css)

// Trang .html trong preview/ không quét, kèm lý do. Trang mới không có dữ liệu giả (ban-thu-du-lieu/<tên>.js) mà không nằm ở đây
// thì test đỏ (scripts/test-quet-bo-cuc.js): hoặc viết dữ liệu giả, hoặc ghi vào đây với lý do thật.
const LOAI_TRU = {
  'so-khach-v7': 'bản fixture Sổ khách cho test trình duyệt (docs/architecture.md), người dùng không mở; Sổ khách thật là so-khach-v7-live.html, đã quét',
};

const trangFiles = () => fs.readdirSync(PREVIEW).filter(f => f.endsWith('.html')).sort();
const hasData = name => fs.existsSync(path.join(PREVIEW, 'ban-thu-du-lieu', `${name}.js`));

// Kịch bản của bản đồ màn: các trạng thái { name, steps }; màn chưa có bản đồ thì không có.
function manStates(name) {
  const file = path.join(MAN, `${name}.md`);
  if (!fs.existsSync(file)) return [];
  const text = fs.readFileSync(file, 'utf8');
  const block = /```json\s*\n([\s\S]*?)\n```/.exec(text.slice(Math.max(0, text.indexOf('## Ảnh chụp giao diện'))));
  return block ? JSON.parse(block[1]).states : [];
}

// Danh sách việc quét: mỗi trang có dữ liệu giả, trạng thái mặc định (trạng thái đầu của bản đồ nếu có) và các
// trạng thái thêm. Trang trong LOAI_TRU trả về ở `loaiTru`; trang còn lại mà chưa có dữ liệu giả trả về ở `chuaQuet` (phải rỗng).
function plan() {
  const quet = [], chuaQuet = [], loaiTru = [];
  for (const file of trangFiles()) {
    const name = file.replace(/\.html$/, '');
    if (LOAI_TRU[name]) { loaiTru.push(file); continue; }
    if (!hasData(name)) { chuaQuet.push(file); continue; }
    const man = manStates(name);
    const states = man.length ? [{ ...man[0], macDinh: true }] : [{ name: 'mac-dinh', steps: [], macDinh: true }];
    for (const want of THEM_TRANG_THAI[name] || []) {
      const found = man.find(s => s.name === want);
      if (!found) throw new Error(`THEM_TRANG_THAI: bản đồ man/${name}.md không có trạng thái "${want}".`);
      states.push(found);
    }
    states.push(...(KICH_BAN_RIENG[name] || []));
    for (const state of states) if (BUOC_HEP[`${name}#${state.name}`]) { state.hep = BUOC_HEP[`${name}#${state.name}`](state.steps); state.hepDuoi = HEP_DUOI[name] ?? NHO_HEP; }
    quet.push({ file, name, states });
  }
  return { quet, chuaQuet, loaiTru };
}

// Phông và hoạt ảnh cố định, chèn đầu trang trước mọi script của trang. Nhúng dạng data: URI để phông có ngay ở lần dàn
// trang đầu (mã trang đo chữ lúc nạp không thấy phông thay thế của máy).
let fontCss = null;
function fixedCss() {
  if (!fontCss) {
    const face = (file, weight) => `@font-face{font-family:QuetPhong;font-weight:${weight};src:url(data:font/woff;base64,${fs.readFileSync(path.join(FONT_DIR, file)).toString('base64')}) format('woff')}`;
    fontCss = `${face('DejaVuSans.woff', '100 599')}${face('DejaVuSans-Bold.woff', '600 900')}`
      + '*,*::before,*::after{font-family:QuetPhong,sans-serif!important;text-rendering:geometricPrecision!important;transition:none!important;animation:none!important;scroll-behavior:auto!important;caret-color:transparent!important}';
  }
  return fontCss;
}
const withFixedCss = html => html.replace(/<meta charset="utf-8">/i, m => `${m}<style data-quet>${fixedCss()}</style>`);

function buildPage(name) {
  const { build } = require(path.join(PREVIEW, 'ban-thu.js'));
  const data = fs.readFileSync(path.join(PREVIEW, 'ban-thu-du-lieu', `${name}.js`), 'utf8');
  return withFixedCss(build({ page: `${name}.html`, data }));
}

// Đồng hồ trang đã dừng: timer chỉ chạy khi gọi runFor. `settle` cho trang chạy nốt việc dở; trong lúc một bước đang chờ
// thì ticker cho đồng hồ chạy từng nhịp (nhanh hơn giờ thật, để máy bận không làm một timer tới trễ), không thì waitFor của bước chờ mãi một timer không bao giờ tới.
const settle = async page => { for (let i = 0; i < 3; i++) { await page.clock.runFor(400); await page.waitForTimeout(40); } await page.evaluate(() => document.fonts.ready); };
async function withTicker(page, fn) {
  let busy = false;
  const timer = setInterval(() => { if (!busy) { busy = true; page.clock.runFor(250).catch(() => {}).finally(() => { busy = false; }); } }, 50);
  try { return await fn(); } finally { clearInterval(timer); }
}

// Một lượt quét: trang + trạng thái + cỡ màn. Trả { counts, items, errors, loiBuoc }.
async function scanOne(browser, html, state, [w, h]) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', reducedMotion: 'reduce' });
  const errors = [];
  try {
    await context.clock.install({ time: NOW });
    const page = await context.newPage();
    // 60 giây phía trước: máy bận thì giờ trang đã đi quá NOW + 1s trước khi tới đây, pauseAt giờ quá khứ ném lỗi.
    await page.clock.pauseAt(new Date(NOW.getTime() + 60_000));
    page.on('pageerror', e => errors.push(`lỗi JS: ${e.message}`));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === ORIGIN && url.pathname === '/') return route.fulfill({ status: 200, body: html, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      if (!/favicon/.test(url.pathname)) errors.push(`lượt mạng ngoài bản thử: ${url.href}`);
      return route.abort();
    });
    await page.goto(`${ORIGIN}/`);
    await settle(page);
    let loiBuoc = null;
    for (const [i, step] of (state.hep && w < state.hepDuoi ? state.hep : state.steps).entries()) {
      try { await withTicker(page, () => runStep(page, step)); } catch (e) {
        // Trạng thái mặc định: `waitFor` chỉ chờ nội dung hiện ra. Ở cỡ hẹp trang bố trí khác (ẩn khối, đổi nút) nên có thể
        // không chờ được: vẫn đo trang như đã nạp. Trạng thái khác, hay cỡ rộng nhất, mà bước hỏng thì chưa tới được trạng thái đó.
        if ('waitFor' in step && state.macDinh && w < SIZES[SIZES.length - 1][0]) continue;
        loiBuoc = `bước ${i + 1} ${JSON.stringify(step)}: ${e.message.split('\n')[0]}`;
        break;
      }
      await settle(page);
    }
    if (loiBuoc) return { counts: {}, items: [], errors, loiBuoc };
    const result = await page.evaluate(doTrang);
    const counts = {};
    for (const m of result.muc) counts[m.loai] = (counts[m.loai] || 0) + 1;
    return { counts, items: result.muc, errors, loiBuoc: null };
  } finally { await context.close(); }
}

// Chạy mọi lượt quét với CONCURRENCY lượt cùng lúc. `chon` lọc theo chuỗi trong tên trang. Trả { results, chuaQuet, loaiTru }.
async function scanAll(browser, { chon = '', log = () => {} } = {}) {
  const { quet, chuaQuet, loaiTru } = plan();
  const jobs = [];
  for (const page of quet.filter(p => !chon || p.name.includes(chon))) {
    const html = buildPage(page.name);
    for (const state of page.states) for (const size of SIZES) jobs.push({ page, state, size, html });
  }
  const results = new Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < jobs.length) {
      const i = next++, { page, state, size, html } = jobs[i];
      const key = `${page.file}#${state.name}`, cuoc = size.join('x');
      // Bước hỏng thì thử lại một lần: máy bận làm chậm một lượt, không nên đổi thành "không tới được trạng thái".
      let r = await scanOne(browser, html, state, size);
      if (r.loiBuoc) r = await scanOne(browser, html, state, size);
      results[i] = { key, cuoc, ...r };
      log(`${key} ${cuoc}: ${r.loiBuoc ? 'BỎ QUA ' + r.loiBuoc : JSON.stringify(r.counts)}`);
    }
  }));
  return { results, chuaQuet, loaiTru };
}

// So kết quả với mức trần. baseline = { boQua: ["khóa@cỡ"], loi: { khóa: { cỡ: { loại: số } } } }.
// over: loại vượt trần; under: loại dưới trần (hết lỗi hoặc giảm); hong: lượt không đo được (lỗi JS, bước hỏng, lượt mạng ngoài).
// `chon` đặt khi chỉ quét một phần: khóa ngoài phần đó không tính vào under.
function compare(results, baseline, { partial = false } = {}) {
  const over = [], under = [], hong = [];
  const loi = baseline.loi || {}, boQua = new Set(baseline.boQua || []);
  const seen = new Set();
  for (const r of results) {
    seen.add(`${r.key}@${r.cuoc}`);
    for (const e of r.errors) hong.push(`${r.key} ${r.cuoc}: ${e}`);
    if (r.loiBuoc) {
      if (!boQua.has(`${r.key}@${r.cuoc}`)) hong.push(`${r.key} ${r.cuoc}: ${r.loiBuoc}`);
      continue;
    }
    if (boQua.has(`${r.key}@${r.cuoc}`)) under.push({ key: r.key, cuoc: r.cuoc, loai: 'buoc-bo-qua', now: 0, cap: 1 });
    for (const kind of Object.keys(KINDS)) {
      const now = r.counts[kind] || 0, cap = loi[r.key]?.[r.cuoc]?.[kind] || 0;
      if (now > cap) over.push({ key: r.key, cuoc: r.cuoc, loai: kind, now, cap, items: r.items.filter(m => m.loai === kind) });
      else if (now < cap) under.push({ key: r.key, cuoc: r.cuoc, loai: kind, now, cap });
    }
  }
  if (!partial) {
    for (const [key, sizes] of Object.entries(loi)) {
      for (const [cuoc, kinds] of Object.entries(sizes)) {
        if (seen.has(`${key}@${cuoc}`)) continue;
        for (const [loai, cap] of Object.entries(kinds)) under.push({ key, cuoc, loai, now: 0, cap });
      }
    }
  }
  return { over, under, hong };
}

function toBaseline(results) {
  const loi = {}, boQua = [];
  for (const r of results) {
    if (r.loiBuoc) { boQua.push(`${r.key}@${r.cuoc}`); continue; }
    for (const [kind, n] of Object.entries(r.counts)) if (n) ((loi[r.key] ||= {})[r.cuoc] ||= {})[kind] = n;
  }
  const sorted = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));
  const out = {};
  for (const k of Object.keys(loi).sort()) out[k] = sorted(loi[k]);
  for (const k of Object.keys(out)) for (const c of Object.keys(out[k])) out[k][c] = sorted(out[k][c]);
  return { boQua: boQua.sort(), loi: out };
}

const MAX_ITEMS = 12;
function describeOver(o) {
  const lines = [`${o.key} ở ${o.cuoc}: ${KINDS[o.loai]} ${o.now} > mức trần ${o.cap}`];
  for (const m of o.items.slice(0, MAX_ITEMS)) lines.push(`  ${m.el}: thò ra ${m.px}px${m.ghiChu ? ` (${m.ghiChu})` : ''}`);
  if (o.items.length > MAX_ITEMS) lines.push(`  … và ${o.items.length - MAX_ITEMS} chỗ nữa`);
  return lines.join('\n');
}
const describeUnder = u => (u.loai === 'buoc-bo-qua'
  ? `${u.key} ở ${u.cuoc}: bước kịch bản chạy được rồi, bỏ khỏi boQua trong mức trần — tốt, hạ mức trần`
  : `${u.key} ở ${u.cuoc}: ${KINDS[u.loai]} còn ${u.now}, mức trần ${u.cap} — tốt, hạ mức trần`);

// Tổng kết cho người đọc: số lỗi theo trang và cỡ.
function summaryTable(results) {
  const rows = {};
  for (const r of results) {
    const n = r.loiBuoc ? '—' : Object.values(r.counts).reduce((s, v) => s + v, 0);
    (rows[r.key] ||= {})[r.cuoc] = n;
  }
  const sizes = SIZES.map(s => s.join('x'));
  return [['trang#trạng thái', ...sizes].join(' | '), ...Object.keys(rows).sort().map(k => [k, ...sizes.map(s => rows[k][s] ?? '')].join(' | '))].join('\n');
}

async function main() {
  const argv = process.argv.slice(2);
  const at = argv.indexOf('--trang');
  const chon = at >= 0 ? argv[at + 1] : '';
  const update = argv.includes('--update');
  if (update && chon) { console.error('--update quét đủ cả web, không dùng với --trang.'); process.exit(64); }
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ headless: true });
  let scan;
  try { scan = await scanAll(browser, { chon, log: line => console.log(line) }); } finally { await browser.close(); }
  const jsonAt = argv.indexOf('--json');
  if (jsonAt >= 0) fs.writeFileSync(argv[jsonAt + 1], `${JSON.stringify(scan.results, null, 1)}\n`);
  const baseline = fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, 'utf8')) : { boQua: [], loi: {} };
  const { over, under, hong } = compare(scan.results, baseline, { partial: !!chon });
  console.log(`\n${summaryTable(scan.results)}\n\nChưa quét (chưa có dữ liệu giả, phải rỗng): ${scan.chuaQuet.join(', ') || 'không'}\nLoại trừ có lý do: ${scan.loaiTru.join(', ') || 'không'}`);
  if (update) {
    // Trang mới thêm vào bộ quét (vừa có dữ liệu giả): `--nhan-trang a.html,b.html` cho ghi lỗi hiện có của các trang đó làm mức trần
    // đầu tiên. Chỉ các trang nêu tên; lỗi mới ở trang khác vẫn chặn --update.
    const nhanAt = argv.indexOf('--nhan-trang');
    const nhan = new Set(nhanAt >= 0 ? String(argv[nhanAt + 1] || '').split(',').filter(Boolean) : []);
    const ngoai = list => list.filter(item => !nhan.has(String(item.key ?? item).split('#')[0].split(' ')[0]));
    over.splice(0, over.length, ...ngoai(over));
    hong.splice(0, hong.length, ...ngoai(hong));
    if ((over.length || hong.length) && fs.existsSync(BASELINE)) {
      hong.forEach(line => console.error(`HỎNG ${line}`));
      over.forEach(o => console.error(describeOver(o)));
      console.error('\nKhông hạ được mức trần khi còn lỗi mới: sửa các chỗ trên trước (--update không nâng mức; riêng trang mới quét lần đầu thì thêm --nhan-trang <tệp.html,...>).');
      process.exit(1);
    }
    fs.writeFileSync(BASELINE, `${JSON.stringify(toBaseline(scan.results), null, 2)}\n`);
    console.log(`quét bố cục: đã ghi mức trần mới vào scripts/quet-bo-cuc-baseline.json (${under.length} mục hạ)`);
    return;
  }
  hong.forEach(line => console.error(`HỎNG ${line}`));
  over.forEach(o => console.error(describeOver(o)));
  under.forEach(u => console.error(describeUnder(u)));
  if (under.length) console.error('\nĐã giảm: chạy `node scripts/quet-bo-cuc.js --update` rồi commit file mức trần.');
  if (scan.chuaQuet.length && !chon) console.error(`Trang chưa có dữ liệu giả: ${scan.chuaQuet.join(', ')}. Viết ban-thu-du-lieu/<tên>.js hoặc thêm vào LOAI_TRU kèm lý do.`);
  if (over.length || under.length || hong.length || (scan.chuaQuet.length && !chon)) process.exit(1);
  console.log('quét bố cục: không vượt mức trần.');
}

if (require.main === module) main().catch(e => { console.error(e.stack || e.message); process.exit(70); });

module.exports = { SIZES, KINDS, NOW, LOAI_TRU, plan, buildPage, scanOne, scanAll, compare, toBaseline, describeOver, describeUnder, summaryTable, withFixedCss, BASELINE };
