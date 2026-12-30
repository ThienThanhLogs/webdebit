const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// DOANH-THU-01: một bảng loại hàng (đường, khách) × 12 tháng. Dữ liệu giả cùng dạng GET /api/v7/revenue.
const row = (customer_id, month, goods, route, conts, amount, unpriced = 0) => ({ customer_id, month, goods, route, conts, unpriced, amount_vnd: String(amount) });
const ROWS = [row(1, '2026-01', 'chuoi', 'bien', 10, 300400000), row(1, '2026-02', 'sau_tuoi', 'bo', 4, 80000000), row(2, '2026-02', 'sau_tuoi', 'bien', 6, 120000000, 3),
  row(2, '2026-02', null, null, 0, 9600000), row(1, '2025-12', 'xoai', 'bien', 7, 70000000)];
const BOOKS = { 1: 'Mẫu An 安平', 2: 'Mẫu Bình' };
const body = year => ({ year, state: 'ok', checked_at: '2026-02-20T09:05:10+07:00', now: '2026-02-20T09:30:00+07:00', month: '2026-02', years: ['2025', '2026'],
  books: BOOKS, rows: ROWS.filter(item => item.month.startsWith(year)) });

function makeServer(state) {
  return http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://x'), route = url.pathname;
    const send = (status, type, data) => { response.writeHead(status, { 'Content-Type': type }); response.end(data); };
    const out = (data, status = 200) => send(status, 'application/json', JSON.stringify(data));
    if (route === '/api/v7/revenue') {
      const year = url.searchParams.get('year') ?? '2026';
      state.calls.push(year);
      await state.hold?.[year];
      return state.down ? out({ error: 'X' }, 503) : out({ ...body(year), ...state.report });
    }
    if (route === '/api/v7/customers') return out({ customers: [] });
    if (route.startsWith('/api/')) return out({}, 503);
    const file = path.join(__dirname, route.replace(/^\//, ''));
    if (!file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
    return send(200, file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript', fs.readFileSync(file));
  });
}

async function withPage(state, fn, { viewport = { width: 1265, height: 560 }, query = '' } = {}) {
  const shared = { calls: [], ...state };
  const server = makeServer(shared);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await (await browser.newContext({ viewport })).newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/doanh-thu.html${query}`);
    await page.locator('body[data-loaded]').waitFor({ state: 'attached' });
    await fn(page, shared);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

/** Tên hàng, T1, T2, cả năm, %. */
const lines = page => page.locator('.cn-table tbody tr, .cn-table tfoot tr').evaluateAll(rows => rows.map(tr => [0, 1, 2, 13, 14].map(i => tr.cells[i].textContent.trim())));

test('mở trang: loại hàng × tháng, triệu đồng; hàng Tổng gồm cả thuế, phí; tháng nhiều cont chưa giá tô vàng', () => withPage({}, async page => {
  assert.deepEqual(await lines(page), [['Chuối', '300', '—', '300', '59%'], ['Sầu riêng tươi', '—', '200', '200', '39%'], ['Thuế, phí, điều chỉnh', '—', '10', '10', '2%'],
    ['Tổng', '300', '210', '510', '100%'], ['Cont chưa có giá', '—', '3', '3', '']]);
  assert.match(await page.locator('.sum').innerText(), /Doanh thu cả năm\s*0,5 tỷ\s*Số cont\s*20\s*Bảng: triệu đồng, gồm VAT/);
  assert.deepEqual(await page.locator('th.late').allTextContents(), ['T2']);
  assert.equal(await page.locator('#as-of').innerText(), 'Số liệu 09:05 ngày 20/02');
  assert.equal(await page.locator('.app-nav nav a.active').innerText(), 'Doanh thu');
}));

test('bấm hàng thì mở theo đường, bấm lại thì gập, tiêu điểm ở nguyên hàng đó', () => withPage({}, async page => {
  const fold = page.locator('[data-open="sau_tuoi"]');
  assert.equal(await page.locator('.fold').count(), 1, 'hàng chỉ có một đường thì không có gì để mở');
  await fold.focus();
  await page.keyboard.press('Enter');
  assert.deepEqual((await lines(page)).slice(2, 4), [['Đường biển', '—', '120', '120', '24%'], ['Đường bộ', '—', '80', '80', '16%']]);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.open), 'sau_tuoi');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.sub').count(), 0);
}));

test('đổi sang khách, số cont: địa chỉ nhớ lựa chọn, tải lại vẫn vậy', () => withPage({}, async page => {
  await page.locator('#by-khach').click();
  assert.deepEqual((await lines(page)).map(line => line[0]), ['Mẫu An 安平', 'Mẫu Bình', 'Tổng', 'Cont chưa có giá']);
  await page.locator('#metric [data-metric="cont"]').click();
  const want = [['Mẫu An 安平', '10', '4', '14', '70%'], ['Mẫu Bình', '—', '6', '6', '30%'], ['Tổng', '10', '10', '20', '100%']];
  assert.deepEqual((await lines(page)).slice(0, 3), want);
  assert.match(await page.locator('.unit').innerText(), /số cont/);
  await page.reload();
  await page.locator('body[data-loaded]').waitFor({ state: 'attached' });
  assert.deepEqual((await lines(page)).slice(0, 3), want);
}));

test('rê chuột lên ô thấy đủ số đồng và số cont chưa có giá', () => withPage({}, async page => {
  await page.locator('tbody tr', { hasText: 'Sầu riêng tươi' }).locator('td').nth(1).hover();
  assert.deepEqual((await page.locator('#tip').innerText()).split('\n'), ['200.000.000 đ', 'Sầu riêng tươi, tháng 2', '3 cont chưa có giá']);
}));

test('đổi năm: bấm nhanh hai lần thì hiện năm bấm sau; năm không có số thì nói', async () => {
  let release;
  const hold = { 2025: new Promise(resolve => { release = resolve; }) };
  await withPage({ hold }, async (page, state) => {
    await page.getByRole('button', { name: 'Năm trước' }).click();
    await page.locator('#refresh-data').click();   // lượt sau cũng hỏi 2025
    release();
    await page.locator('#year b', { hasText: '2025' }).waitFor();
    assert.deepEqual((await lines(page))[0], ['Xoài', '—', '—', '70', '100%']);
    assert.equal(await page.getByRole('button', { name: 'Năm trước' }).isDisabled(), true);
    assert.deepEqual(state.calls, ['2026', '2025', '2025']);
    await page.getByRole('button', { name: 'Năm sau' }).click();
    await page.locator('#year b', { hasText: '2026' }).waitFor();
  });
  await withPage({ report: { rows: [], books: {} } }, async page => assert.match(await page.locator('#doanh-thu').innerText(), /Năm 2026 chưa có số liệu/));
});

test('chưa có file, số cũ, mất mạng: nói rõ; mất mạng giữ bảng đang xem và có nút thử lại', async () => {
  await withPage({ report: { state: 'none', rows: [], books: {}, checked_at: null } }, async page => assert.match(await page.locator('#doanh-thu').innerText(), /^Chưa có số liệu/));
  await withPage({ report: { state: 'stale' } }, async page => assert.match(await page.locator('.note').innerText(), /số lúc 09:05 ngày 20\/02/));
  await withPage({}, async (page, state) => {
    state.down = true;
    await page.locator('#refresh-data').click();
    await page.locator('#retry').waitFor();
    assert.equal(await page.locator('.cn-table').count(), 1);
    state.down = false;
    await page.locator('#retry').click();
    await page.locator('#error').waitFor({ state: 'hidden' });
  });
});

for (const [width, height] of [[1280, 560], [1265, 560], [800, 900], [390, 844]]) test(`${width}px: trang không cuộn ngang, cột tên đứng yên khi kéo bảng, nút đủ lớn`, () => withPage({}, async page => {
  await page.locator('#by-khach').click();
  const size = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  assert.ok(size.scroll <= size.client, JSON.stringify(size));
  const pinned = await page.locator('.cn-table-wrap').evaluate(wrap => {
    const pin = wrap.querySelector('tbody .cn-pin'), before = pin.getBoundingClientRect().left;
    wrap.scrollLeft = 300;
    return { moved: Math.round(pin.getBoundingClientRect().left - before), scrolls: wrap.scrollLeft > 0 };
  });
  assert.deepEqual(pinned, { moved: 0, scrolls: width < 1100 }, 'màn máy tính thấy đủ mười hai tháng, không phải kéo');
  const small = await page.locator('main button').evaluateAll(list => list.filter(node => node.getBoundingClientRect().height < 40).map(node => node.textContent));
  assert.deepEqual(small, []);
}, { viewport: { width, height } }));
