const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// BAO-CAO-THANG-04: một tờ, mỗi chuyến một dòng, gom theo khách. Dữ liệu giả cùng dạng GET /api/v7/report/month.
const web = (date, amount, extra = {}) => ({ date, source: 'web', status: 'confirmed', debt_month: `${date.slice(0, 7)}-01`, unit_price_vnd: amount, other_fee_vnd: null, amount_vnd: amount, ...extra });
const trip = (cont, day, extra = {}) => ({ cont, family: 'BIEN', status: 'khop', date: day, amount_vnd: null, booking: { date: day, owner: 'KHACH GIA', ref: `BK${cont.slice(-4)}` }, web: null, ...extra });
const REPORT = month => {
  const d = day => `${month}-${day}`;
  return { month, state: 'ok', compare: 'web', checked_at: '2026-11-16T10:09:00+07:00', now: '2026-11-16T10:30:00+07:00', start: '2025-12', end: '2026-11', current: month === '2026-11', totals: {},
    customers: [
      { name: 'KHACH GIA B', owner: null, book_id: 8, charges_vnd: '0', rows: [trip('GIAU2000001', d('04'), { web: web(d('04'), null) }), trip('GIAU2000002', d('05'), { web: web(d('05'), null) })] },
      { name: 'KHACH GIA A 样本', owner: null, book_id: 7, charges_vnd: '71712000', rows: [
        trip('GIAU1000003', d('20'), { web: web(d('20'), '34100000', { unit_price_vnd: '32900000', other_fee_vnd: '1200000' }) }),
        trip('GIAU1000001', d('01'), { web: web(d('01'), '32300000') }),
        trip('GIAU1000002', d('12'), { status: 'thieu', booking: { date: d('12'), owner: 'KHACH GIA A 422', ref: 'BKTHIEU' } })] },
      { name: 'KHACH GIA C', owner: null, book_id: 9, charges_vnd: '11080000', khac_ngay: [
        { cont: 'GIAU3000007', date: '2026-08-28', status: 'confirmed', unit_price_vnd: '2000000', other_fee_vnd: null, amount_vnd: '2000000' },
        { cont: 'GIAU3000004', date: null, status: null, unit_price_vnd: '4000000', other_fee_vnd: null, amount_vnd: '4000000' }], rows: [
        trip('GIAU3000001', d('02'), { web: web(d('02'), '5000000') }), trip('GIAU3000002', d('03'), { web: web(d('03'), '7000000', { debt_month: '2026-09-01' }) }),
        trip('GIAU3000003', d('06'), { web: web(d('06'), null, { status: 'pending_review' }) }), trip('GIAU3000004', d('07'), { web_khong_ngay: true, web: null }),
        trip('GIAU3000005', d('08'), { status: 'thieu' }), trip('GIAU3000006', d('30'), { status: 'thieu', cho_ngay: true })] },
      { name: null, owner: 'CHU HANG LA', book_id: null, charges_vnd: null, rows: [trip('GIAU9000001', d('05'), { status: 'thieu', booking: { date: d('05'), owner: 'CHU HANG LA', ref: 'BKLA' } })] },
    ] };
};
const MISSING = month => [
  { cont: 'GIAU1000002', date: `${month}-12`, reason: 'CONTAINER_REUSED_OR_CHANGED', machine_book: 12 },
  { cont: 'GIAU3000005', date: `${month}-08`, reason: 'NEEDS_REVIEW', machine_book: 9 },
  { cont: 'GIAU9000001', date: `${month}-05`, reason: 'NO_BOOK', machine_book: null },
];

function makeServer(state) {
  return http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://x'), route = url.pathname, month = url.searchParams.get('month') ?? '2026-11';
    const send = (status, type, body) => { response.writeHead(status, { 'Content-Type': type }); response.end(body); };
    const out = (body, status = 200) => send(status, 'application/json', JSON.stringify(body));
    state.calls.push(`${request.method} ${route}${url.search}`);
    if (route === '/api/v7/report/month') {
      await state.hold?.[month];
      return state.down ? out({ error: 'X' }, 503) : out({ ...REPORT(month), ...state.report?.(month) });
    }
    if (route === '/api/v7/report/month/missing') {
      await state.gate;
      return state.missingDown ? out({ error: 'X' }, 503) : out({ month, rows: MISSING(month) });
    }
    if (route === '/api/v7/customers') return out({ customers: [] });
    if (route.startsWith('/api/v7/presence')) return out({ people: [] });
    if (route.startsWith('/api/')) return out({}, 503);
    const file = path.join(__dirname, route.replace(/^\//, ''));
    if (!file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
    const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
    const body = fs.readFileSync(file);   // QUYEN-01: máy chủ thật gắn data-role="user" cho login không phải quản lý
    return send(200, type, state.role === 'user' && type === 'text/html' ? String(body).replace('<html lang="vi"', '<html lang="vi" data-role="user"') : body);
  });
}

async function withPage(state, fn, { viewport = { width: 1265, height: 560 }, query = '?month=2026-10' } = {}) {
  const shared = { calls: [], down: false, ...state };
  const server = makeServer(shared);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const page = await (await browser.newContext({ viewport })).newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/bao-cao-thang.html${query}`);
    await page.locator('body[data-loaded]').waitFor({ state: 'attached' });
    await fn(page, shared);
    assert.deepEqual(errors, []);
    assert.deepEqual(shared.calls.filter(call => call.startsWith('POST') && !call.includes('presence')), [], 'trang chỉ xem không gửi lệnh ghi');
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

const fold = (page, name) => page.locator('.fold', { hasText: name });
const book = (page, name) => page.locator('#sheet tbody', { has: fold(page, name) });
const lines = locator => locator.locator('tr').evaluateAll(rows => rows.map(tr => [...tr.cells].filter(cell => !cell.matches('.stt,.who')).map(cell => { const seen = cell.cloneNode(true); seen.querySelectorAll('.cn-sr').forEach(node => node.remove()); return seen.textContent; })));
const numbers = page => page.locator('#sheet tbody .stt').allTextContents();
const names = page => page.locator('.fold').allTextContents();
const missingCalls = state => state.calls.filter(call => call.includes('/missing')).length;

test('Báo cáo tháng: một tờ, khách theo tên có STT, chuyến theo ngày, đủ giá; Cộng bằng các dòng phía trên', async () => {
  await withPage({}, async page => {
    assert.deepEqual(await page.locator('#sheet thead th').allTextContents(), ['STT', 'Khách (4)', 'Ngày', 'Container', 'Số booking', 'Đơn giá (đ)', 'Phụ phí (đ)', 'Thành tiền (đ)']);
    assert.deepEqual(await names(page), ['CHU HANG LA', 'KHACH GIA A 样本', 'KHACH GIA B', 'KHACH GIA C']);
    assert.deepEqual(await numbers(page), ['1', '2', '3', '4'], 'STT đánh số khách: số cuối là số khách của tháng');
    assert.deepEqual(await lines(book(page, 'KHACH GIA A')), [
      ['01/10', 'GIAU1000001', 'BK0001', '32.300.000', '', '32.300.000'],
      ['12/10', 'GIAU1000002', 'BKTHIEU', 'Web chưa có'],
      ['20/10', 'GIAU1000003', 'BK0003', '32.900.000', '1.200.000', '34.100.000'],
      ['VAT, phí lẻ, khoản khác', '5.312.000'], ['Cộng', '71.712.000']]);
    assert.deepEqual(await lines(book(page, 'KHACH GIA B')), [['04/10', 'GIAU2000001', 'BK0001', '—', '', '—'], ['05/10', 'GIAU2000002', 'BK0002', '—', '', '—']],
      'chưa giá là "—", không cộng ra 0');
    assert.deepEqual(await lines(book(page, 'KHACH GIA C')), [
      ['28/08', 'GIAU3000007', '', '2.000.000', '', '2.000.000'],
      ['02/10', 'GIAU3000001', 'BK0001', '5.000.000', '', '5.000.000'], ['03/10', 'GIAU3000002', 'BK0002', '7.000.000', '', '7.000.000nợ tháng 09/2026'],
      ['06/10', 'GIAU3000003', 'BK0003', '—', '', 'Chờ kiểm'], ['07/10', 'GIAU3000004', 'BK0004', '4.000.000', '', '4.000.000'],
      ['08/10', 'GIAU3000005', 'BK0005', 'Web chưa có'], ['VAT, phí lẻ, khoản khác', '80.000'], ['Cộng', '11.080.000']],
    'nợ tháng khác không cộng; chuyến web không ghi ngày và chuyến tháng 8 tính vào tháng này có giá riêng; chuyến chưa tới ngày không lên tờ');
    assert.deepEqual(await page.locator('#chips > *').allTextContents(), ['Tất cả chuyến12', 'Web thiếu3', 'Chưa giá2']);
    const color = selector => book(page, 'CHU HANG LA').locator(selector).evaluate(node => getComputedStyle(node).backgroundColor);
    assert.equal(await color('.stt'), await color('.who'), 'chỉ dòng chuyến thiếu nền đỏ, ô STT của khách thì không');
    assert.notEqual(await color('.cont'), await color('.who'));
    assert.equal(await book(page, 'KHACH GIA A').locator('.open-book').getAttribute('href'), '/so-khach-v7-live.html?customer=7&month=2026-10');
    assert.equal(await book(page, 'CHU HANG LA').locator('.open-book').count(), 0, 'chủ hàng chưa có sổ thì không có link');
  });
});

test('BCT-001: một lần bấm Chưa giá khớp đúng chuyến thiếu đơn giá ở Sổ khách', async () => {
  const ledger = require('./so-khach-v7-browser-world.js');
  const date = '2026-09-15';
  const sample = [
    { cont: 'GIAU2000001', price: null, status: 'confirmed' },
    { cont: 'GIAU2000002', price: '50000000', status: 'confirmed' },
    { cont: 'GIAU2000003', price: null, status: 'pending_review' },
    { cont: 'GIAU2000004', price: null, status: 'confirmed' },
  ];
  const rows = sample.map(({ cont, price, status }) => trip(cont, date, { web: web(date, price, { status }) }));
  const report = () => ({ customers: [{ name: 'KHACH GIA', book_id: 1, charges_vnd: '50000000', rows }] });
  const expected = ['GIAU2000001', 'GIAU2000004'];
  await withPage({ report }, async page => {
    const button = page.locator('#show-chua-gia');
    assert.equal(await button.textContent(), 'Chưa giá2');
    await button.click();
    assert.deepEqual((await page.locator('#sheet .cont').allInnerTexts()).sort(), expected);
  }, { query: '?month=2026-09' });
  await ledger.withPage(async ({ page }) => {
    assert.match(await page.locator('.loc-bar').innerText(), /^2 chuyến thiếu đơn giá ở T9\/2026/);
    const hits = await page.locator('tr.loc-hit').allInnerTexts();
    assert.deepEqual(hits.map(text => text.match(/GIAU[0-9]+/)?.[0]).sort(), expected);
  }, world => {
    world.query = '&loc=thieu-gia';
    world.legacy = [];
    world.trips = sample.map(({ cont, price, status }, index) => ({
      ...world.trips[0], id: 11 + index, container: cont, status,
      unit_price_vnd: price, amount_vnd: price, is_missing_price: price === null,
    }));
  });
});

test('Báo cáo tháng: bấm tên khách để thu, mở; khách đang thu chỉ còn STT và tên; Thu gọn hết giữ trên địa chỉ', async () => {
  await withPage({}, async page => {
    await fold(page, 'KHACH GIA A').click();
    assert.equal((await book(page, 'KHACH GIA A').innerText()).replace(/\s+/g, ' ').trim(), '2 KHACH GIA A 样本', 'đang thu chỉ còn STT và tên');
    assert.equal(await fold(page, 'KHACH GIA A').getAttribute('aria-expanded'), 'false');
    assert.match(await page.evaluate(() => document.activeElement.textContent), /KHACH GIA A/, 'vẽ lại xong vẫn đang đứng ở khách đó');
    await page.keyboard.press('Enter');
    assert.equal(await book(page, 'KHACH GIA A').locator('tr').count(), 5);

    await page.locator('#fold-all').click();
    assert.equal(await page.locator('#fold-all').textContent(), 'Mở hết');
    assert.equal(await page.locator('#sheet tbody tr').count(), 4);
    assert.deepEqual(await numbers(page), ['1', '2', '3', '4'], 'thu hết vẫn đếm được khách');
    assert.doesNotMatch(await page.locator('#sheet tbody').allInnerTexts().then(list => list.join(' ')), /\d{2,}|Web|Mở sổ/);
    await fold(page, 'KHACH GIA B').click();
    assert.match(page.url(), /\?month=2026-10&gon=1$/, 'tên khách không lên địa chỉ');
    await page.reload();
    await page.locator('.fold').first().waitFor();
    assert.deepEqual(await page.locator('.fold').evaluateAll(list => list.map(node => node.getAttribute('aria-expanded'))), ['false', 'false', 'true', 'false'], 'tải lại còn nguyên');
    await page.locator('#fold-all').click();
    assert.equal(await page.locator('.fold[aria-expanded="true"]').count(), 4);
    assert.doesNotMatch(page.url(), /gon/);
  });
});

test('Báo cáo tháng: Web thiếu ghi vì sao và chỗ xử lý, đọc lý do một lần; khách giữ STT; bấm lại là về đủ tờ', async () => {
  await withPage({}, async (page, state) => {
    assert.equal(missingCalls(state), 0, 'chưa lọc thì chưa đọc lý do');
    await fold(page, 'KHACH GIA C').click();   // đang thu, lọc ra vẫn phải thấy
    await page.locator('#show-thieu').click();
    await page.getByText('Mở Việc cần làm').waitFor();
    assert.equal(await page.locator('#sheet thead th').last().textContent(), 'Vì sao web chưa có');
    assert.deepEqual(await names(page), ['CHU HANG LA', 'KHACH GIA A 样本', 'KHACH GIA C']);
    const [stray, a, c] = [book(page, 'CHU HANG LA'), book(page, 'KHACH GIA A'), book(page, 'KHACH GIA C')];
    assert.deepEqual(await numbers(page), ['1', '2', '4'], 'STT như ở tờ đủ');
    assert.match((await lines(stray))[0][3], /chưa gắn sổ web/);
    assert.equal(await stray.locator('.why a').getAttribute('href'), '/khach.html');
    assert.match((await lines(a))[0][3], /^Booking ghi «KHACH GIA A 422»\./);
    assert.equal(await a.locator('.why a').getAttribute('href'), '/so-khach-v7-live.html?customer=12&month=2026-10', 'chuyến nằm ở sổ khác với sổ của nhóm');
    assert.equal(await c.locator('.why a').getAttribute('href'), '/viec-can-lam.html?so=9&nhom=checks');
    assert.match(page.url(), /viec=thieu/);
    await page.locator('#show-thieu').click();
    assert.equal((await names(page)).length, 4);
    assert.equal(await fold(page, 'KHACH GIA C').getAttribute('aria-expanded'), 'false', 'bỏ lọc thì tờ như lúc trước');
    await page.locator('#show-thieu').click();
    assert.equal(missingCalls(state), 1);
  });
});

test('Báo cáo tháng: địa chỉ cũ từ Sổ khách vào thẳng Web thiếu; người dùng không có link tới trang quản lý; lỗi đọc lý do có Thử lại', async () => {
  await withPage({ role: 'user', missingDown: true }, async (page, state) => {
    await page.locator('#retry-why').waitFor();
    assert.equal(await page.locator('#show-thieu').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#sheet .lack').count(), 3, 'vẫn thấy chuyến nào thiếu');
    state.missingDown = false;
    await page.locator('#retry-why').click();
    await page.getByText('Quản lý gán ở trang Khách').waitFor();
    assert.equal(await page.getByText('Quản lý xử lý').count(), 1);
    assert.equal(await page.locator('#sheet a[href^="/khach.html"], #sheet a[href^="/viec-can-lam.html"]').count(), 0);
    assert.equal(await page.locator('#retry-why').count(), 0);
  }, { query: '?month=2026-10&webchua=1' });
});

test('Báo cáo tháng: gõ tìm không thay ô đang gõ, chữ tìm không lên địa chỉ; không thấy thì có nút Xem tất cả', async () => {
  await withPage({}, async page => {
    const input = await page.locator('#find').elementHandle();
    await page.locator('#find').pressSequentially('khach gia a');
    assert.deepEqual(await names(page), ['KHACH GIA A 样本']);
    assert.equal(await input.evaluate(node => node.isConnected && node === document.activeElement), true, 'thay ô giữa chừng là bộ gõ mất dấu');
    assert.doesNotMatch(decodeURIComponent(page.url()), /khach gia/i);
    await page.reload();
    await page.locator('.fold').first().waitFor();
    assert.equal(await page.locator('#find').inputValue(), 'khach gia a');
    await page.locator('#find').fill('giau3000001');
    assert.deepEqual((await lines(book(page, 'KHACH GIA C'))).map(line => line[1]), ['GIAU3000001'], 'thấy một phần chuyến thì không có dòng Cộng');
    await page.locator('#find').fill('khong co');
    assert.match(await page.locator('.empty').innerText(), /Không có chuyến nào khớp/);
    await page.locator('#clear').click();
    assert.equal((await names(page)).length, 4);
    assert.equal(await page.locator('#find').inputValue(), '');
  });
});

test('Báo cáo tháng: đổi tháng; phản hồi về muộn của tháng cũ không đè tháng mới', async () => {
  let release;
  const slow = new Promise(resolve => { release = resolve; });
  await withPage({ hold: { '2026-09': slow } }, async (page, state) => {
    await fold(page, 'KHACH GIA A').click();
    await page.locator('#month-older').click();
    await page.locator('#month-pick').selectOption('2026-08');
    await page.getByText('01/08', { exact: true }).waitFor();
    assert.equal(await page.locator('.fold[aria-expanded="false"]').count(), 0, 'sang tháng khác thì khách thu lẻ mở lại');
    const late = page.waitForResponse(response => response.url().includes('month=2026-09'));
    release();
    await late;
    await page.locator('#refresh-data').click();
    await page.waitForFunction(() => document.querySelector('#month-pick').value === '2026-08');
    assert.equal(await page.getByText('01/09', { exact: true }).count(), 0);
    assert.match(page.url(), /month=2026-08/);
    assert.ok(state.calls.some(call => call.endsWith('month=2026-09')));
  });
});

test('Báo cáo tháng: chưa so được, số cũ, đủ chuyến, tháng trống, lỗi tải đều nói rõ', async () => {
  const only = rows => () => ({ customers: [{ name: 'KHACH GIA', owner: null, book_id: 1, charges_vnd: '0', rows }] });
  const enough = only([trip('GIAU1', '2026-10-02', { web: web('2026-10-02', '5') })]);
  const see = (state, check, query) => withPage(state, check, query ? { query } : {});
  await see({ report: enough }, async page => assert.deepEqual(await page.locator('#chips > *').allTextContents(), ['Tất cả chuyến1', 'Web đủ chuyến']));
  await see({ report: () => ({ ...enough(), state: 'none' }) }, async page => {
    assert.match(await page.locator('#notice').innerText(), /chưa biết web thiếu chuyến nào/);
    assert.equal(await page.locator('#enough').count(), 0, 'chưa so thì không nói là đủ');
  });
  await see({ report: () => ({ ...enough(), state: 'outside' }) }, async page => {
    assert.match(await page.locator('#notice').innerText(), /không kiểm được chuyến thiếu/);
    assert.equal(await page.locator('#enough').count(), 0);
  });
  await see({ report: () => ({ state: 'stale' }) }, async page => assert.match(await page.locator('#notice').innerText(), /So với booking lúc 10:09 16\/11/));
  await see({ report: () => ({ customers: [] }) }, async page => {
    assert.match(await page.locator('.empty').innerText(), /chưa có chuyến nào/);
    assert.equal(await page.locator('#fold-all').isDisabled(), true);
  });
  await see({ report: enough }, async page => assert.match(await page.locator('.empty').innerText(), /Web đã có đủ chuyến booking/), '?month=2026-10&viec=thieu');
  await see({ down: true }, async (page, state) => {
    assert.match(await page.locator('#error').innerText(), /báo cáo tháng/i);
    state.down = false;
    await page.locator('#retry').click();
    await page.locator('.fold').first().waitFor();
    assert.equal(await page.locator('#error').isHidden(), true);
  });
});

// Khách nhiều chuyến: tên khách phải còn thấy khi cuộn qua, và thu lại từ giữa chừng thì không bị ném tới khách khác.
const LONG = month => ({ customers: [{ name: 'KHACH GIA DAI NHAT CUA THANG - SẦU RIÊNG', owner: null, book_id: 5, charges_vnd: '3420000000', rows: Array.from({ length: 90 }, (_, i) =>
  trip(`GIAU5${String(i).padStart(6, '0')}`, `${month}-${String(1 + i % 28).padStart(2, '0')}`, { web: web(`${month}-${String(1 + i % 28).padStart(2, '0')}`, '38000000') })) }, ...REPORT(month).customers] });
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test('Báo cáo tháng: cuộn qua khách nhiều chuyến vẫn thấy tên khách và tiêu đề; thu lại thì dòng của khách đó còn trong khung', async () => {
  await withPage({ report: LONG }, async page => {
    const name = fold(page, 'DAI NHAT');
    await name.evaluate(node => scrollTo(0, scrollY + node.closest('tbody').getBoundingClientRect().top + 1200));
    const at = () => name.evaluate(node => { const box = node.getBoundingClientRect(), head = document.querySelector('#sheet thead th').getBoundingClientRect(); return { top: box.top, bottom: box.bottom, head: head.bottom, headTop: head.top, view: innerHeight }; });
    const pinned = await at();
    assert.ok(Math.abs(pinned.headTop) < 2, `tiêu đề ghim ở mép trên, đang ở ${pinned.headTop}`);
    assert.ok(pinned.top >= pinned.head - 2 && pinned.bottom < pinned.view / 2, 'tên khách ngay dưới tiêu đề');
    await name.click();
    const shut = await at();
    assert.ok(shut.top >= shut.head - 2 && shut.bottom <= shut.view, `dòng vừa thu nằm trong khung, không khuất sau tiêu đề: ${JSON.stringify(shut)}`);
    assert.equal(await overflow(page), 0);
  });
});

test('Báo cáo tháng: 761–1100px cuộn ngang trong khung, cột Khách đứng yên; điện thoại mỗi chuyến một khối, vùng bấm đủ rộng', async () => {
  await withPage({ report: LONG }, async page => {
    assert.equal(await overflow(page), 0);
    const wrap = page.locator('.cn-table-wrap'), left = () => fold(page, 'KHACH GIA A').evaluate(node => Math.round(node.getBoundingClientRect().left));
    const before = await left();
    assert.ok(await wrap.evaluate(node => { node.scrollLeft = 9999; return node.scrollLeft; }) > 0, 'bảng rộng hơn khung');
    assert.equal(await left(), before, 'cuộn sang cột tiền vẫn biết là khách nào');
  }, { viewport: { width: 900, height: 700 } });
  for (const width of [360, 390]) await withPage({ report: LONG }, async page => {
    assert.equal(await overflow(page), 0);
    const small = await page.locator('#chips button, #fold-all, #find, .fold, .open-book').evaluateAll(list => list.filter(node => node.getBoundingClientRect().height < 40).map(node => node.className));
    assert.deepEqual(small, []);
    const cells = await book(page, 'KHACH GIA A').locator('tr').nth(2).evaluate(tr => [...tr.cells].filter(td => td.getClientRects().length && td.textContent).map(td => [['day', 'cont', 'ref', 'price', 'fee', 'sum'].find(key => td.classList.contains(key)), Math.round(td.getBoundingClientRect().right)]));
    assert.deepEqual(cells.map(([key]) => key), ['day', 'cont', 'ref', 'price', 'fee', 'sum'], 'đủ mọi số của chuyến');
    assert.ok(cells.every(([, right]) => right <= width));
    assert.equal(Number.parseFloat(await page.locator('#find').evaluate(node => getComputedStyle(node).fontSize)) >= 16, true, 'dưới 16px iPhone tự phóng to khi gõ');
  }, { viewport: { width, height: 844 } });
});
