// UX-02 (DASH-09 phần A, DASH-11): thanh mặt hàng .cbar và cột tháng .plot đo bằng kích thước thật trong trình duyệt. Dữ liệu bịa.
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

const TOL = 0.5;

function makeServer(routes = {}) {
  return http.createServer((req, res) => {
    const route = req.url.split('?')[0];
    const send = (status, type, body) => { res.writeHead(status, { 'Content-Type': type }); res.end(body); };
    if (routes[route]) return send(200, 'application/json', JSON.stringify(routes[route]));
    if (route.startsWith('/api/')) return send(200, 'application/json', '{}');
    const file = path.join(__dirname, route.replace(/^\//, ''));
    if (!file.startsWith(__dirname) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(404, 'text/plain', 'not found');
    const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
    return send(200, type, fs.readFileSync(file));
  });
}

async function withServer(routes, viewport, fn, url) {
  const server = makeServer(routes);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await browser.newPage({ viewport });
    await page.goto(`http://127.0.0.1:${server.address().port}${url}`);
    await fn(page);
  } finally {
    await browser.close();
    server.close();
  }
}

// Với mỗi thanh: khung thanh và từng đoạn, đo bằng getBoundingClientRect, chỉ tính phần nằm trong khung.
const measure = (page, selector) => page.evaluate(sel => [...document.querySelectorAll(sel)].map(bar => {
  const box = bar.getBoundingClientRect();
  const parts = [...bar.children].map(part => {
    const rect = part.getBoundingClientRect();
    return { cls: part.className, width: rect.width, inside: Math.max(0, Math.min(rect.right, box.right) - Math.max(rect.left, box.left)),
      left: rect.left - box.left, right: box.right - rect.right };
  });
  return { width: box.width, height: box.height, parts };
}), selector);

function checkBar(bar, expectParts, label) {
  assert.equal(bar.parts.length, expectParts.length, `${label}: số đoạn`);
  assert.ok(bar.width >= 3 - 0.01, `${label}: thanh rộng ${bar.width}px, phải từ 3px`);
  const gaps = bar.width >= 24 ? bar.parts.length - 1 : 0;
  let sum = 0;
  bar.parts.forEach((part, i) => {
    assert.ok(part.width > 0, `${label}: đoạn ${i} có chỗ`);
    assert.ok(Math.abs(part.inside - part.width) <= TOL, `${label}: đoạn ${i} nằm ngoài thanh (${part.width} so với ${part.inside})`);
    if (bar.width >= 24) assert.ok(part.width >= 2 - 0.01, `${label}: đoạn ${i} nhỏ hơn 2px (${part.width})`);
    sum += part.width;
  });
  assert.ok(Math.abs(sum + gaps - bar.width) <= TOL, `${label}: tổng ${sum} + khe ${gaps} lệch thanh ${bar.width}`);
  expectParts.forEach((ratio, i) => {
    if (bar.width < 24 || ratio == null) return;
    const room = bar.width - gaps * 1;
    // đoạn đủ lớn để không bị ép 2px thì phải đúng tỷ lệ
    if (ratio * room >= 3) assert.ok(Math.abs(bar.parts[i].width - ratio * room) <= 1, `${label}: đoạn ${i} lệch tỷ lệ`);
  });
}

const flexStyle = (cls, pct) => `<i class="${cls}" style="flex:${pct} 1 0"></i>`;
const cases = [
  ['chỉ quá hạn', ['s-late'], [100]], ['chỉ chưa đến hạn', ['s-next'], [100]],
  ['mix 30/70', ['s-late', 's-next'], [30, 70]], ['mix 5/95', ['s-late', 's-next'], [5, 95]], ['mix 95/5', ['s-late', 's-next'], [95, 5]],
  ['ba nhóm đều', ['s-late', 's-due', 's-next'], [33.3, 33.3, 33.3]],
];
const widths = [1, 2, 3, 5, 200];

test('Thanh .cbar đo thật: không đoạn nào tràn, tổng đoạn bằng thanh, thanh từ 3px', async () => {
  const bars = [];
  for (const width of widths) for (const [name, classes, shares] of cases) {
    const inner = classes.map((cls, i) => flexStyle(cls, shares[i])).join('');
    bars.push({ label: `${name} @${width}px`, width, classes, shares,
      cbar: `<span class="cbar"><span style="width:${width}px">${inner}</span></span>` });
  }
  const body = bars.map(item => `<div>${item.cbar}</div>`).join('');
  const server = makeServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await browser.newPage({ viewport: { width: 400, height: 800 } });
    await page.route('**/bai-thu.html', route => route.fulfill({ contentType: 'text/html',
      body: `<!doctype html><html lang="vi"><head><link rel="stylesheet" href="/dashboard-v7.css"></head><body class="tq"><div style="width:300px">${body}</div></body></html>` }));
    await page.goto(`http://127.0.0.1:${server.address().port}/bai-thu.html`);
    const cb = await measure(page, '.cbar>span');
    assert.equal(cb.length, bars.length);
    bars.forEach((item, i) => {
      assert.equal(cb[i].height, 10);
      checkBar(cb[i], item.shares.map(share => share / 100), item.label);
    });
    // Ca cụ thể từ lỗi gốc: thanh 3px chỉ có đoạn quá hạn thì đoạn đó chiếm đủ 3px.
    const lone = bars.findIndex(item => item.label === 'chỉ quá hạn @3px');
    assert.ok(Math.abs(cb[lone].parts[0].width - 3) <= TOL);
    // Thanh 5px 5/95: đoạn 95% phải rộng hơn hẳn đoạn 5%.
    const skew = bars.findIndex(item => item.label === 'mix 5/95 @5px');
    assert.ok(cb[skew].parts[1].width > cb[skew].parts[0].width * 5);
  } finally {
    await browser.close();
    server.close();
  }
});

// Trang thật: một mặt hàng "Khác" rất nhỏ toàn nợ quá hạn trên 6 tháng, cạnh mặt hàng lớn trong hạn.
const rule = { due_after_months: 1, long_overdue_months: 3, no_pay_days: 60, no_trip_days: 90, active_trip_days: 30 };
const row = (id, name, tiers, extra) => ({ customer_id: id, name, commodity: null, transport_mode: null, tiers_vnd: tiers,
  outstanding_vnd: String(tiers.reduce((s, v) => s + BigInt(v), 0n)), overdue_vnd: String(tiers.slice(2).reduce((s, v) => s + BigInt(v), 0n)),
  long_overdue_vnd: String(tiers.slice(3).reduce((s, v) => s + BigInt(v), 0n)), last_receipt_date: null, last_receipt_exact: null, pay_days: null,
  last_trip_date: null, last_trip_exact: null, trip_days: null, ...extra });
const API = {
  '/api/v7/dashboard': { as_of: '2026-10-29', demo: true, receivable: { total_vnd: '3001000000', customers: 2 }, credit: { total_vnd: '0', customers: 0 },
    by_commodity: [], aging: [], top_debtors: [], todo: { missing_price: [], pending_review: [], no_baseline: [], credit: [] },
    today: { trips: 0, receipts: 0, received_vnd: '0', voids: 0, by_actor: [] } },
  '/api/v7/dashboard/debt': { as_of: '2026-10-29', month: '2026-10-01', rule, receivable_vnd: '3001000000',
    due_tiers: [['not_due', '3000000000'], ['due_this_month', '0'], ['late_1_2', '0'], ['late_3_6', '0'], ['late_over_6', '1000000']]
      .map(([tier, value]) => ({ tier, receivable_vnd: value })),
    summary: { overdue_vnd: '1000000', long_overdue_vnd: '1000000', overdue_customers: 1, high_customers: 1, high_overdue_vnd: '1000000' },
    this_month: { month: '2026-10-01', charges_vnd: '4000000000', received_vnd: '1000000000', customers: [] },
    customers: [
      row(1, 'Khách Lớn', ['3000000000', '0', '0', '0', '0'], { commodity: 'Chuối', risk: 'ok', oldest_open_month: '2026-10-01', months: [{ month: '2026-10-01', outstanding_vnd: '3000000000' }] }),
      row(2, 'Khách Nhỏ', ['0', '0', '0', '0', '1000000'], { risk: 'high', oldest_open_month: '2024-02-01', months: [{ month: '2024-02-01', outstanding_vnd: '1000000' }] }),
    ] },
  // T10 phát sinh 4 tỷ còn nợ 3 tỷ; T9 phát sinh 2 tỷ, đã thu xong.
  '/api/v7/month-end-totals': { months: [['2026-09-01', '2000000000'], ['2026-10-01', '4000000000']].map(([month, charges]) => ({ month, charges_vnd: charges, received_vnd: '0' })) },
  '/api/v7/customers': { customers: [{ id: 1, name: 'Khách Lớn' }, { id: 2, name: 'Khách Nhỏ' }] },
  '/api/v7/presence': { people: [] },
};

test('Trang Tổng quan thật: mặt hàng rất nhỏ toàn quá hạn vẫn thấy thanh đỏ từ 3px; cột tháng cao đúng tỷ lệ, phần đã trả nằm trên phần còn nợ', async () => {
  await withServer(API, { width: 1280, height: 720 }, async page => {
    await page.locator('.com-line').first().waitFor();
    const names = await page.locator('.com-line .cn').allInnerTexts();
    const com = await measure(page, '.cbar>span');
    const small = com[names.findIndex(name => name !== 'Chuối')], big = com[names.indexOf('Chuối')];
    assert.deepEqual([small.parts.map(part => part.cls), big.parts.map(part => part.cls)], [['s-late'], ['s-next']]);
    assert.ok(small.width >= 3 - 0.01 && Math.abs(small.parts[0].width - small.width) <= TOL && big.width > 20);
    const cols = await page.locator('.col').evaluateAll(nodes => nodes.map(node => ({ key: node.dataset.view, floor: node.querySelector('.tx').getBoundingClientRect().top,
      parts: [...node.querySelectorAll('.plot i')].map(part => { const box = part.getBoundingClientRect(); return { cls: part.className, h: box.height, bottom: box.bottom }; }) })));
    const [old, september, october] = cols;
    assert.deepEqual(cols.map(col => [col.key, col.parts.map(part => part.cls).join(' ')]), [['truoc', 's-late'], ['2026-09', 'paid'], ['2026-10', 'paid s-next']]);
    assert.ok(old.parts[0].h >= 2 - 0.01, 'nợ cũ 1 triệu cạnh cột 4 tỷ vẫn thấy được');
    const [paid, unpaid] = october.parts, full = paid.h + unpaid.h;
    assert.ok(Math.abs(unpaid.h / full - 0.75) <= 0.01 && Math.abs(september.parts[0].h / full - 0.5) <= 0.01, JSON.stringify(cols));
    assert.ok(cols.every(col => Math.abs(col.parts.at(-1).bottom - col.floor) <= 1.5), 'mọi cột đứng trên cùng một đường');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }, '/dashboard-v7.html');
});
