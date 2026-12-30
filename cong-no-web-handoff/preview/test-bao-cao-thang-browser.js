const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// DOI-CHIEU-01: bên trái booking và web lệch chuyến nào, bên phải khách nào còn chuyến chưa có giá. Dữ liệu giả cùng dạng GET /api/v7/report/month.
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
        trip('GIAU3000005', d('08'), { status: 'thieu' }), trip('GIAU3000008', d('09'), { status: 'khong_booking', booking: null, web: web(d('09'), '1') }),
        trip('GIAU3000009', d('10'), { status: 'lech_ngay', web: web(d('21'), '1') }), trip('GIAU3000006', d('30'), { status: 'thieu', cho_ngay: true })] },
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
      const rows = (state.missing ?? MISSING)(month);   // chốt lúc hỏi, như máy chủ thật
      await state.gate;
      await state.holdWhy?.[month];
      return state.missingDown ? out({ error: 'X' }, 503) : out({ month, rows });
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

const facts = (page, id) => page.locator(`#${id} .facts > *`).allInnerTexts().then(list => list.map(text => text.replace(/\s+/g, ' ').trim()));
const line = (page, cont) => page.locator('#compare tbody tr', { hasText: cont });
const cells = (page, id) => page.locator(`#${id} tbody tr`).evaluateAll(rows => rows.map(tr => [...tr.cells].map(cell => cell.innerText.replace(/\s+/g, ' ').trim())));
const missingCalls = state => state.calls.filter(call => call.includes('/missing')).length;
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test('Đối chiếu chuyến: mở ra là thấy hai số, từng chuyến lệch kèm lý do và chỗ xử lý', async () => {
  await withPage({}, async (page, state) => {
    await page.getByText('Mở Việc cần làm').waitFor();
    assert.equal(await page.locator('h1').innerText(), 'Đối chiếu chuyến');
    assert.deepEqual(await facts(page, 'compare'), ['12 Booking', '10 Web', '5 chuyến lệch']);
    assert.equal(await page.locator('#compare .outside').innerText(), 'Chưa tính: 1 chuyến booking chưa tới ngày');
    assert.deepEqual((await cells(page, 'compare')).map(row => row.slice(0, 3)), [['05/10', 'GIAU9000001', 'CHU HANG LA'], ['08/10', 'GIAU3000005', 'KHACH GIA C'],
      ['09/10', 'GIAU3000008', 'KHACH GIA C'], ['12/10', 'GIAU1000002', 'KHACH GIA A 样本'], ['21/10', 'GIAU3000009', 'KHACH GIA C']]);
    assert.match(await line(page, 'GIAU9000001').innerText(), /Web chưa có[\s\S]*chưa gắn sổ web/);
    assert.match(await line(page, 'GIAU3000008').innerText(), /Booking không có/);
    assert.match(await line(page, 'GIAU3000009').innerText(), /Lệch ngày: booking 10\/10/);
    assert.match(await line(page, 'GIAU1000002').innerText(), /Booking ghi «KHACH GIA A 422»\./);
    const href = cont => line(page, cont).locator('a').getAttribute('href');
    assert.equal(await href('GIAU9000001'), '/khach.html');
    assert.equal(await href('GIAU1000002'), '/so-khach-v7-live.html?customer=12&month=2026-10', 'chuyến nằm ở sổ khác với sổ đoán theo tên');
    assert.equal(await href('GIAU3000005'), '/viec-can-lam.html?so=9&nhom=checks');
    assert.equal(await href('GIAU3000008'), '/so-khach-v7-live.html?customer=9&month=2026-10');
    assert.equal(missingCalls(state), 1);
  });
});

test('Đối chiếu chuyến: chưa có giá theo khách, Mở sổ dẫn thẳng tới các chuyến thiếu đơn giá', async () => {
  await withPage({}, async page => {
    assert.deepEqual(await facts(page, 'unpriced'), ['2 chuyến', '1 khách']);
    assert.deepEqual(await cells(page, 'unpriced'), [['KHACH GIA B', '2 / 2', 'Mở sổ']], 'chờ kiểm và chuyến web chưa có không tính là chưa giá');
    assert.equal(await page.locator('#unpriced a').getAttribute('href'), '/so-khach-v7-live.html?customer=8&month=2026-10&loc=thieu-gia');
  });
});

test('BCT-001: số chuyến chưa có giá bằng đúng số chuyến thiếu đơn giá ở Sổ khách', async () => {
  const ledger = require('./so-khach-v7-browser-world.js');
  const date = '2026-09-15';
  const sample = [
    { cont: 'GIAU2000001', price: null, status: 'confirmed' },
    { cont: 'GIAU2000002', price: '50000000', status: 'confirmed' },
    { cont: 'GIAU2000003', price: null, status: 'pending_review' },
    { cont: 'GIAU2000004', price: null, status: 'confirmed' },
  ];
  const rows = sample.map(({ cont, price, status }) => trip(cont, date, { web: web(date, price, { status }) }));
  await withPage({ report: () => ({ customers: [{ name: 'KHACH GIA', book_id: 1, charges_vnd: '50000000', rows }] }) }, async page => {
    assert.deepEqual(await cells(page, 'unpriced'), [['KHACH GIA', '2 / 4', 'Mở sổ']]);
  }, { query: '?month=2026-09' });
  await ledger.withPage(async ({ page }) => {
    assert.match(await page.locator('.loc-bar').innerText(), /^2 chuyến thiếu đơn giá ở T9\/2026/);
    assert.equal(await page.locator('tr.loc-hit').count(), 2);
  }, world => {
    world.query = '&loc=thieu-gia';
    world.legacy = [];
    world.trips = sample.map(({ cont, price, status }, index) => ({
      ...world.trips[0], id: 11 + index, container: cont, status,
      unit_price_vnd: price, amount_vnd: price, is_missing_price: price === null,
    }));
  });
});

test('Đối chiếu chuyến: link cũ từ Sổ khách vẫn ra lý do; người dùng không có link tới trang quản lý; lỗi đọc lý do có Thử lại', async () => {
  await withPage({ role: 'user', missingDown: true }, async (page, state) => {
    await page.locator('#retry-why').waitFor();
    assert.equal(await page.locator('#compare tbody tr').count(), 5, 'vẫn thấy chuyến nào lệch');
    state.missingDown = false;
    await page.locator('#retry-why').click();
    await page.getByText('Quản lý gán ở trang Khách').waitFor();
    assert.equal(await page.getByText('Quản lý xử lý').count(), 1);
    assert.equal(await page.locator('#bao-cao a[href^="/khach.html"], #bao-cao a[href^="/viec-can-lam.html"]').count(), 0);
    assert.equal(await page.locator('#retry-why').count(), 0);
  }, { query: '?month=2026-10&webchua=1' });
});

test('Đối chiếu chuyến: danh sách lệch hiện trước, lý do về sau thì điền vào', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await withPage({ gate }, async page => {
    assert.equal(await page.getByText('Đang xem vì sao…').count(), 3);
    release();
    await page.getByText('Mở Việc cần làm').waitFor();
    assert.equal(await page.getByText('Đang xem vì sao…').count(), 0);
  });
});

test('Đối chiếu chuyến: đổi tháng; phản hồi về muộn của tháng cũ không đè tháng mới', async () => {
  let release;
  const slow = new Promise(resolve => { release = resolve; });
  await withPage({ hold: { '2026-09': slow } }, async (page, state) => {
    await page.locator('#month-older').click();
    await page.locator('#month-pick').selectOption('2026-08');
    await page.getByText('05/08', { exact: true }).waitFor();
    const late = page.waitForResponse(response => response.url().includes('month=2026-09'));
    release();
    await late;
    await page.locator('#refresh-data').click();
    await page.waitForFunction(() => document.querySelector('#month-pick').value === '2026-08');
    assert.equal(await page.getByText('05/09', { exact: true }).count(), 0);
    assert.match(page.url(), /\?month=2026-08$/);
    assert.ok(state.calls.some(call => call.endsWith('month=2026-09')));
  });
});

test('Đối chiếu chuyến: đổi tháng mà lỗi tải thì không để số tháng cũ dưới tháng vừa chọn; bấm lại hay Thử lại đều được', async () => {
  await withPage({}, async (page, state) => {
    await page.locator('#compare .facts').waitFor();
    state.down = true;
    await page.locator('#month-older').click();
    await page.locator('#retry').waitFor();
    assert.equal(await page.locator('#month-pick').inputValue(), '2026-09');
    assert.equal(await page.locator('#compare, #unpriced').count(), 0);
    assert.equal(await page.locator('#as-of').innerText(), '');
    state.down = false;
    await page.locator('#month-older').click();
    await page.getByText('05/09', { exact: true }).waitFor();
    state.down = true;   // làm mới cùng tháng mà lỗi: số đang xem vẫn đúng tháng nên giữ
    await page.locator('#refresh-data').click();
    await page.locator('#retry').waitFor();
    assert.equal(await page.getByText('05/09', { exact: true }).count(), 1);
  });
});

test('Đối chiếu chuyến: lý do đúng tháng đang xem, lượt về muộn không đè; làm mới thì đọc lại lý do', async () => {
  let release;
  const slow = new Promise(resolve => { release = resolve; });
  const reason = code => month => MISSING(month).map(row => ({ ...row, reason: code }));
  await withPage({ holdWhy: { '2026-10': slow }, missing: month => reason(month === '2026-10' ? 'COMMODITY_UNKNOWN' : 'NEXT_RUN')(month) }, async (page, state) => {
    await page.getByText('Đang xem vì sao…').first().waitFor();
    await page.locator('#month-pick').selectOption('2026-09');
    await page.getByText('Đủ điều kiện').first().waitFor();
    const late = page.waitForResponse(response => response.url().includes('/missing?month=2026-10'));
    release();
    await (await late).finished();
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 50)));
    assert.equal(await page.getByText('Đủ điều kiện').count(), 3);
    state.missing = reason('COMMODITY_UNKNOWN');
    await page.locator('#refresh-data').click();
    await page.getByText('Booking chưa ghi mặt hàng').first().waitFor();
    assert.equal(await page.getByText('Đủ điều kiện').count(), 0);
    state.missing = reason('NEXT_RUN');
    await page.locator('#month-pick').selectOption('2026-08');
    await page.getByText('Đủ điều kiện').first().waitFor();
    assert.equal(await page.getByText('Booking chưa ghi mặt hàng').count(), 0);
  });
});

test('Đối chiếu chuyến: tên khách, chủ hàng và container chỉ là chữ; Mở sổ đúng tháng của chuyến web khi lệch ngày qua tháng', async () => {
  const bad = '<img src=x onerror="window.hacked=1">';
  const rows = [trip(bad, '2026-10-02', { status: 'thieu', booking: { date: '2026-10-02', owner: `${bad}2`, ref: 'BK1' } }),
    trip('GIAU5', '2026-11-04', { status: 'lech_ngay', booking: { date: '2026-10-28', owner: 'X', ref: 'BK5' }, web: web('2026-11-04', null) }),
    trip('GIAU6', '2026-10-05', { web: web('2026-10-05', null) })];
  await withPage({ report: () => ({ customers: [{ name: bad, owner: null, book_id: 3, charges_vnd: '0', rows }] }) }, async page => {
    await page.getByText('Không tìm thấy').or(page.getByText('Chưa đọc được lý do')).first().waitFor();
    assert.equal(await page.locator('#bao-cao img').count(), 0);
    assert.equal(await page.evaluate(() => window.hacked), undefined);
    assert.equal((await cells(page, 'unpriced'))[0][0], bad);
    assert.equal(await line(page, 'GIAU5').locator('a').getAttribute('href'), '/so-khach-v7-live.html?customer=3&month=2026-11');
  });
});

test('Đối chiếu chuyến: khớp hết, chưa so được, số cũ, tháng trống, lỗi tải đều nói rõ', async () => {
  const only = rows => () => ({ customers: [{ name: 'KHACH GIA', owner: null, book_id: 1, charges_vnd: '0', rows }] });
  const enough = only([trip('GIAU1', '2026-10-02', { web: web('2026-10-02', '5') })]);
  const see = (report, check) => withPage({ report }, check);
  await see(enough, async (page, state) => {
    assert.deepEqual(await facts(page, 'compare'), ['1 Booking', '1 Web', 'Khớp hết']);
    assert.deepEqual(await facts(page, 'unpriced'), ['Không còn chuyến nào']);
    assert.equal(await page.locator('#bao-cao table').count(), 0);
    assert.equal(missingCalls(state), 0, 'không thiếu chuyến nào thì không đọc lý do');
  });
  const blank = only([trip('GIAU1', '2026-10-02', { status: 'chi_web', booking: undefined, web: web('2026-10-02', null) })]);
  for (const [state, text] of [['none', /chưa biết web thiếu chuyến nào/], ['outside', /không kiểm được chuyến thiếu/]]) await see(() => ({ ...blank(), state }), async page => {
    assert.match(await page.locator('#compare .note').innerText(), text);
    assert.equal(await page.locator('#compare .facts, #enough').count(), 0, 'chưa so thì không đưa số, không nói là khớp');
    assert.deepEqual(await facts(page, 'unpriced'), ['1 chuyến', '1 khách'], 'chuyến chưa có giá không cần booking');
  });
  await see(() => ({ state: 'stale' }), async page => {
    assert.match(await page.locator('#compare .note').first().innerText(), /So với booking lúc 10:09 16\/11/);
    assert.equal((await facts(page, 'compare')).length, 3, 'số cũ vẫn xem được');
  });
  await see(() => ({ customers: [] }), async page => assert.deepEqual(await facts(page, 'compare'), ['0 Booking', '0 Web'], 'tháng trống không gọi là khớp'));
  await withPage({ down: true }, async (page, state) => {
    assert.match(await page.locator('#error').innerText(), /số đối chiếu/i);
    state.down = false;
    await page.locator('#retry').click();
    await page.locator('#compare .facts').waitFor();
    assert.equal(await page.locator('#error').isHidden(), true);
  });
});

test('Đối chiếu chuyến: hai bên cạnh nhau ở máy tính, xếp dọc khi hẹp; không cuộn ngang, vùng bấm đủ rộng', async () => {
  const tops = page => page.locator('.halves section').evaluateAll(list => list.map(node => Math.round(node.getBoundingClientRect().top)));
  await withPage({}, async page => {
    const [left, right] = await tops(page);
    assert.equal(left, right);
    assert.equal(await overflow(page), 0);
  });
  for (const width of [360, 390, 900]) await withPage({}, async page => {
    await page.getByText('Mở Việc cần làm').waitFor();
    const [left, right] = await tops(page);
    assert.ok(right > left, 'chuyến lệch đứng trên');
    assert.equal(await overflow(page), 0);
    const small = await page.locator('.month-nav button, #refresh-data, .open-book').evaluateAll(list => list.filter(node => node.getBoundingClientRect().height < 40).length);
    assert.equal(small, 0);
    assert.ok(await page.locator('.halves .card, .halves .cn-tag, .halves a').evaluateAll(list => list.every(node => node.getBoundingClientRect().right <= innerWidth)));
  }, { viewport: { width, height: 844 } });
});
