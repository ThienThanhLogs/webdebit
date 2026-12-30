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
    if (route === '/api/v7/revenue/refresh') {
      state.asks.push(request.method);
      if (request.method === 'POST' && state.refresh) state.refresh = state.afterPost ?? 'running';
      return state.refresh ? out({ state: state.refresh }) : out({ error: 'X' }, 503);
    }
    if (route === '/api/v7/customers') return out({ customers: [] });
    if (route.startsWith('/api/')) return out({}, 503);
    const file = path.join(__dirname, route.replace(/^\//, ''));
    if (!file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
    return send(200, file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript', fs.readFileSync(file));
  });
}

async function withPage(state, fn, { viewport = { width: 1265, height: 560 }, query = '', touch = false } = {}) {
  const shared = { calls: [], asks: [], ...state };
  const server = makeServer(shared);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await (await browser.newContext({ viewport, hasTouch: touch })).newPage();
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
  assert.deepEqual(await lines(page), [['Chuối', '300', '—', '300', '59%'], ['Sầu riêng tươi', '—', '200', '200', '39%'], ['Khoản không theo cont', '—', '10', '10', '2%'],
    ['Tổng', '300', '210', '510', '100%'], ['Cont chưa có giá', '—', '3', '3', '']]);
  assert.match(await page.locator('.sum').innerText(), /Doanh thu cả năm, gồm VAT\s*0,5 tỷ\s*Số cont\s*20\s*3 cont chưa có giá\s*Bảng: triệu đồng/);
  assert.deepEqual(await page.locator('th.late').allTextContents(), ['T2 thiếu giá']);
  assert.equal(await page.locator('td.late:is(.h1,.h2,.h3)').count(), 0, 'tháng thiếu giá không tô đậm nhạt');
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

test('ô có cont mà chưa có giá thì nói "chưa giá", không như ô trống; xem số cont thì tháng đó không thiếu gì', () => withPage({
  report: { rows: [row(1, '2026-01', 'chuoi', 'bien', 2, 60000000), row(2, '2026-02', 'dua', 'bien', 4, 0, 4)] } }, async page => {
  assert.deepEqual((await lines(page)).slice(0, 2), [['Chuối', '60', '—', '60', '100%'], ['Dừa', '—', 'chưa giá', 'chưa giá', '—']]);
  await page.locator('#metric [data-metric="cont"]').click();
  assert.deepEqual((await lines(page))[1], ['Dừa', '—', '4', '4', '67%']);
  assert.equal(await page.locator('.cn-table .late').count(), 0);
}));

const MANY = { books: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [i + 1, `Mẫu ${i + 1}`])),
  rows: Array.from({ length: 40 }, (_, i) => row(i + 1, '2026-01', i % 2 ? 'chuoi' : 'dua', 'bien', 1, 1000000 * (i + 1))).concat(row(40, '2026-02', 'mit', 'bo', 1, 5000000)) };

for (const [width, height] of [[1265, 560], [390, 700]]) test(`${width}px: nhiều khách thì Tổng và Cont chưa có giá vẫn thấy ở mép dưới, Tab tới hàng nào hàng đó không bị che`, () => withPage({ report: MANY }, async page => {
  await page.locator('.cn-table-wrap').scrollIntoViewIfNeeded();
  await page.evaluate(() => document.querySelector('.cn-table-wrap').scrollIntoView());
  const feet = await page.locator('tfoot tr').evaluateAll(rows => rows.map(tr => { const box = tr.cells[1].getBoundingClientRect(); return [box.top, box.bottom]; }));
  assert.ok(feet.every(([top, bottom]) => top > 0 && bottom <= height + 1.5), JSON.stringify(feet));
  assert.ok(Math.abs(feet[0][1] - feet[1][0]) <= 1, 'hai dòng nối nhau, không đè');
  await page.locator('.fold').last().focus();
  const gap = await page.evaluate(() => document.querySelector('tfoot tr').cells[1].getBoundingClientRect().top - document.activeElement.getBoundingClientRect().bottom);
  assert.ok(gap >= -2, `hàng đang chọn nằm dưới dòng Tổng ${gap}px`);
}, { viewport: { width, height }, query: '?xep=khach' }));

test('điện thoại: Cả năm ngay sau tên, tên đủ chữ, chạm một lần thấy số, mở hàng thì bảng đứng yên', () => withPage({}, async page => {
  const heads = page.locator('thead th');
  assert.deepEqual([await heads.nth(1).innerText(), await heads.nth(2).innerText(), await heads.nth(14).innerText()], ['Cả năm', 'T1', '%']);
  assert.deepEqual(await page.locator('tfoot tr').evaluateAll(rows => rows.map(tr => tr.cells[1].textContent)), ['510', '3']);
  assert.deepEqual(await page.locator('.nm span').evaluateAll(list => list.filter(node => node.scrollWidth > node.clientWidth).map(node => node.textContent)), []);
  await page.locator('#metric [data-metric="tien"]').tap();   // tiêu điểm đang ở một nút: chạm ô vẫn phải thấy ngay
  await page.locator('tbody tr').first().locator('td').nth(1).tap();
  assert.match(await page.locator('#tip').innerText(), /^300\.400\.000 đ/);
  assert.equal(await page.locator('#tip').isVisible(), true);
  const wrap = page.locator('.cn-table-wrap');
  await wrap.evaluate(node => { node.scrollLeft = 200; });
  await page.locator('[data-open="sau_tuoi"]').tap();
  await page.locator('.sub').first().waitFor();
  assert.equal(await wrap.evaluate(node => node.scrollLeft), 200);
}, { viewport: { width: 390, height: 844 }, touch: true }));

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

test('nút ↻: tính lại thật, bảng cũ vẫn xem được, bấm lúc đang tính vẫn gửi, bấm đúp chỉ gửi một, xong thì tự hiện số mới', () => withPage({ refresh: 'idle' }, async (page, state) => {
  const asOf = page.locator('#as-of'), button = page.locator('#refresh-data');
  assert.equal(await asOf.innerText(), 'Số liệu 09:05 ngày 20/02');
  await button.click();
  await page.locator('#as-of.sheet-busy').waitFor();
  assert.equal(await asOf.innerText(), 'Đang tính lại… (khoảng 1 phút)');
  assert.equal(await button.getAttribute('aria-busy'), 'true');
  assert.equal((await lines(page))[0][1], '300');
  await page.waitForTimeout(600);   // quá nhịp bấm đúp: đây là lần bấm mới
  await button.click();
  await page.waitForTimeout(600);
  await button.dblclick();
  await page.locator('#by-khach').click();   // đổi cách xếp giữa chừng: chữ đang tính vẫn còn
  assert.equal(await asOf.innerText(), 'Đang tính lại… (khoảng 1 phút)');
  await page.locator('#by-hang').click();
  Object.assign(state, { refresh: 'idle', report: { checked_at: '2026-02-20T09:31:00+07:00', rows: [row(1, '2026-01', 'chuoi', 'bien', 11, 330000000)] } });
  await page.locator('#as-of', { hasText: 'Số liệu 09:31 ngày 20/02' }).waitFor();
  assert.equal((await lines(page))[0][1], '330');
  assert.equal(await button.getAttribute('aria-busy'), 'false');
  assert.equal(await page.locator('.sheet-busy').count(), 0);
  assert.equal(state.asks.filter(method => method === 'POST').length, 3);
}));

test('nút ↻: câu trả lời "xong" gửi trước lần bấm mà về muộn thì không được tính là xong lần bấm đó', () => withPage({ refresh: 'idle' }, async (page, state) => {
  let release;
  await page.locator('#refresh-data').click();
  await page.locator('#as-of.sheet-busy').waitFor();
  await page.route('**/revenue/refresh', async route => {
    if (route.request().method() === 'POST') return route.fulfill({ json: { state: 'running' } });
    await new Promise(resolve => { release = resolve; });
    return route.fulfill({ json: { state: 'idle' } });
  });
  while (!release) await page.waitForTimeout(50);
  const calls = state.calls.length;
  await page.locator('#refresh-data').click();
  await page.waitForTimeout(100);
  release();
  await page.waitForTimeout(400);
  assert.equal(await page.locator('#as-of.sheet-busy').count(), 1);
  assert.equal(state.calls.length, calls + 1, 'chỉ lượt tải của lần bấm, không có lượt tải vì tưởng đã xong');
}));

test('nút ↻: tính không được thì giữ số cũ và nói; máy chủ chưa bật thì chỉ tải lại; người khác đang tính thì mở trang là thấy', async () => {
  await withPage({ refresh: 'idle', afterPost: 'failed' }, async page => {
    await page.locator('#refresh-data').click();
    await page.locator('#as-of.sheet-error').waitFor();
    assert.equal(await page.locator('#as-of').innerText(), 'Chưa tính lại được, vẫn là số 09:05 ngày 20/02');
    assert.equal(await page.locator('.cn-table').count(), 1);
  });
  await withPage({ refresh: 'unavailable', afterPost: 'unavailable' }, async (page, state) => {
    await Promise.all([page.waitForResponse(/\/revenue\?/), page.locator('#refresh-data').click()]);
    assert.equal(await page.locator('#as-of').innerText(), 'Số liệu 09:05 ngày 20/02');
    assert.equal(state.calls.length, 2);
  });
  await withPage({ refresh: 'running' }, async page => page.locator('#as-of.sheet-busy').waitFor());
});

for (const width of [1280, 390]) test(`${width}px: chữ đang tính và chữ báo lỗi không làm trang tràn ngang, nút ↻ đứng yên`, () => withPage({ refresh: 'idle' }, async (page, state) => {
  const place = () => page.evaluate(() => ({ left: Math.round(document.getElementById('refresh-data').getBoundingClientRect().left), over: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
  const before = await place();
  for (const [next, look] of [['running', '.sheet-busy'], ['failed', '.sheet-error']]) {
    state.afterPost = next;
    if (next === 'failed') state.refresh = 'failed';
    else await page.locator('#refresh-data').click();
    await page.locator(`#as-of${look}`).waitFor();
    const now = await place();
    assert.ok(now.over <= 0, `${look} tràn ${now.over}px`);
    if (width > 760) assert.equal(now.left, before.left);
  }
}, { viewport: { width, height: 700 } }));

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
