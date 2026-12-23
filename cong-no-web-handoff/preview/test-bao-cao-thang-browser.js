const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

// BAO-CAO-THANG-01: tab Báo cáo tháng, chỉ xem. Dữ liệu giả cùng dạng GET /api/v7/report/month.
const counts = extra => ({ booking: 2, sheet: 2, web: 2, thieu: 0, khong_booking: 0, lech_ngay: 0, khong_ngay: 0, chep: 0, ngoai: 0,
  chi_web: 0, web_thieu: 0, web_chua: 0, thieu_web: 0, issues: 0, amount_vnd: '170000000', ...extra });
const trip = (cont, status, extra = {}) => ({ tab: 'KHACH GIA A', row: 5, block: '2026-10', cont, family: 'BIEN', amount_vnd: '85000000',
  date: '2026-10-03', status, booking: { date: '2026-10-03', owner: 'CHU HANG GIA', ref: 'BKGIA1' }, web: { date: '2026-10-03', source: 'web' }, ...extra });
const REPORT = month => ({
  month, state: 'ok', checked_at: '2026-11-16T10:09:00+07:00', now: '2026-11-16T10:30:00+07:00', start: '2025-12', end: '2026-11',
  current: month === '2026-11', before_book: 0,
  totals: { BIEN: counts({ booking: 263, sheet: 261, web: 260, thieu: 2, web_thieu: 1, web_chua: 3 }), BO: counts({ booking: 201, sheet: 201, web: 201 }),
    ALL: counts({ booking: 464, sheet: 462, web: 461, thieu: 2, web_thieu: 1, web_chua: 3 }) },
  customers: [
    { name: 'KHACH GIA A', owner: null, book_id: 7, commodity: 'Dừa', families: ['BIEN'], ...counts({ booking: 3, thieu: 1, chep: 1, issues: 1 }),
      rows: [trip('GIAU1000001', 'khop'), trip('GIAU1000002', 'khop', { web: null }),
        trip('GIAU1000003', 'thieu', { row: null, block: null, amount_vnd: null, date: null, web: null, booking: { date: '2026-10-29', owner: 'CHU HANG GIA', ref: 'BKGIA2' } }),
        trip('GIAU1000001', 'chep', { tab: 'KHACH GIA COPY', amount_vnd: null, booking: undefined, web: null })] },
    { name: 'KHACH GIA BO 样本', owner: null, book_id: 8, commodity: null, families: ['BO'], ...counts(), rows: [trip('GIAU2000001', 'khop', { family: 'BO' })] },
    { name: null, owner: 'CHU HANG LA', book_id: null, commodity: null, families: ['BIEN'], ...counts({ booking: 1, sheet: 0, web: 0, thieu: 1, issues: 1, amount_vnd: '0' }),
      rows: [trip('GIAU3000001', 'thieu', { tab: null, row: null, amount_vnd: null, date: null, web: null })] },
  ],
});

// R2 (specs/go-ma-theo-sheet-so-no.md): đã thôi Sheet sổ nợ, API trả `compare: 'web'`, `sheet` là null, dòng chuyến web mang mã sổ.
const webTrip = (cont, status, extra = {}) => ({ tab: 'KHACH GIA A', customer_id: 7, row: 'trip:1', block: '2026-12', cont, family: 'BIEN',
  amount_vnd: null, date: '2026-12-03', status, booking: { date: '2026-12-03', owner: 'CHU HANG GIA', ref: 'BKGIA1' },
  web: { date: '2026-12-03', source: 'web', status: 'confirmed', debt_month: '2026-12-01', unit_price_vnd: '1000000', other_fee_vnd: null,
    amount_vnd: '1000000' }, ...extra });
// BAO-CAO-THANG-03: chuyến web kèm tháng nợ và giá như dòng chuyến Sổ khách; khách kèm Phát sinh tháng của sổ.
const pendingWeb = { date: '2026-12-03', source: 'web', status: 'pending_review', debt_month: '2026-12-01', unit_price_vnd: null,
  other_fee_vnd: null, amount_vnd: null };
const lastMonthWeb = { date: '2026-12-01', source: 'web', status: 'confirmed', debt_month: '2026-11-01', unit_price_vnd: '500000',
  other_fee_vnd: '20000', amount_vnd: '520000' };
const REPORT_WEB = month => ({
  ...REPORT(month), compare: 'web', checked_at: '2026-12-02T10:05:00+07:00', now: '2026-12-02T10:30:00+07:00', current: true,
  totals: { BIEN: counts({ booking: 263, sheet: null, web: 262, web_chua: 1 }), BO: counts({ booking: 201, sheet: null, web: 201 }),
    ALL: counts({ booking: 464, sheet: null, web: 463, web_chua: 1 }) },
  customers: [
    { name: 'KHACH GIA A', owner: null, book_id: 7, commodity: 'Dừa', families: ['BIEN'], charges_vnd: '1250000',
      ...counts({ booking: 3, sheet: null, web: 3, web_chua: 1, chi_web: 1, issues: 1 }),
      rows: [webTrip('GIAU1000001', 'khop'),
        webTrip('GIAU1000003', 'thieu', { customer_id: undefined, row: null, date: null, web: null, booking: { date: '2026-12-01', owner: 'CHU HANG GIA', ref: 'BKGIA2' } }),
        webTrip('GIAU1000004', 'chi_web', { row: null, booking: undefined, date: null, web: pendingWeb })] },
    { name: 'KHACH GIA BO 样本', owner: null, book_id: 8, commodity: null, families: ['BO'], charges_vnd: '0', ...counts({ sheet: null }),
      rows: [webTrip('GIAU2000001', 'khop', { family: 'BO', web: lastMonthWeb })] },
  ],
});
const shots = process.env.SHOTS_DIR;

// BAO-CAO-THANG-02: dạng GET /api/v7/report/month/missing.
const MISSING = [
  { name: 'KHACH GIA A', owner: 'CHU HANG GIA', book_id: 7, machine_book: 7, cont: 'GIAU1000002', family: 'BIEN', date: '2026-10-03', ref: 'BKGIA1', status: 'khop', reason: 'CONTAINER_REUSED_OR_CHANGED' },
  { name: 'KHACH GIA A', owner: 'CHU HANG GIA', book_id: 7, machine_book: 7, cont: 'GIAU1000003', family: 'BIEN', date: '2026-10-29', ref: 'BKGIA2', status: 'thieu', reason: 'COMMODITY_MISMATCH' },
  { name: null, owner: 'CHU HANG LA', book_id: null, machine_book: null, cont: 'GIAU3000001', family: 'BIEN', date: '2026-10-03', ref: 'BKGIA1', status: 'thieu', reason: 'NO_BOOK' },
];
// Tháng cũ: hai chuyến chờ duyệt nằm giữa các dòng không ai phải làm gì (hình dạng tháng 5/2026 trên web thật).
const MISSING_OLD = [
  { name: 'KHACH GIA BO', owner: 'CHU HANG BO', book_id: 8, machine_book: null, cont: 'GIAU7000001', family: 'BO', date: '2026-05-04', status: 'thieu', reason: 'ROAD_EARLY', source: null },
  { name: 'KHACH GIA A', owner: 'CHU HANG GIA', book_id: 7, machine_book: 7, cont: 'GIAU7000002', family: 'BIEN', date: '2026-05-09', status: 'thieu', reason: 'MONTH_LOCKED', source: 'ab12'.repeat(4) },
  { name: 'KHACH GIA BO', owner: 'CHU HANG BO', book_id: null, machine_book: null, cont: 'GIAU7000003', family: 'BO', date: '2026-05-11', status: 'thieu', reason: 'ROAD_EARLY', source: null },
  { name: 'KHACH GIA A', owner: 'CHU HANG GIA', book_id: 7, machine_book: 7, cont: 'GIAU7000004', family: 'BIEN', date: '2026-05-12', status: 'thieu', reason: 'DISMISSED', source: 'cd34'.repeat(4) },
  { name: 'KHACH GIA A', owner: 'CHU HANG GIA', book_id: 7, machine_book: 7, cont: 'GIAU7000005', family: 'BIEN', date: '2026-05-15', status: 'thieu', reason: 'MONTH_LOCKED', source: 'ef56'.repeat(4) },
];

// Chuyến máy giữ vì tên chủ hàng chưa gắn sổ (NO_BOOK): báo cáo đoán sổ theo tên bỏ số đuôi (KHACH GIA C 418 ← KHACH GIA C 425),
// hoặc chưa đoán được sổ. Máy chỉ nhận đúng tên đã gán ở trang Khách.
const REPORT_HELD = month => {
  const base = REPORT_WEB(month);
  const held = (cont, owner) => webTrip(cont, 'thieu', { tab: null, customer_id: undefined, row: null, block: null, date: null, web: null,
    booking: { date: '2026-12-02', owner, ref: 'BKGIA9' } });
  return { ...base,
    totals: { ...base.totals, BIEN: { ...base.totals.BIEN, web_chua: 4 }, ALL: { ...base.totals.ALL, web_chua: 4 } },
    customers: [
      { name: 'KHACH GIA C 418', owner: null, book_id: 9, commodity: 'Sầu riêng', families: ['BIEN'],
        ...counts({ booking: 2, sheet: null, web: 1, web_chua: 1, issues: 1 }),
        rows: [webTrip('GIAU4000001', 'khop', { tab: 'KHACH GIA C 418', customer_id: 9 }), held('GIAU4000002', 'KHACH GIA C 425')] },
      { name: 'KHACH GIA D 430', owner: null, book_id: 10, commodity: null, families: ['BIEN'],
        ...counts({ booking: 1, sheet: null, web: 0, web_chua: 1, issues: 1 }), rows: [held('GIAU6000001', 'KHACH GIA D 431')] },
      { name: null, owner: 'CHU HANG MOI 422', book_id: null, commodity: null, families: ['BIEN'],
        ...counts({ booking: 1, sheet: null, web: 0, web_chua: 1, issues: 1 }), rows: [held('GIAU5000001', 'CHU HANG MOI 422')] },
      ...base.customers] };
};
const MISSING_HELD = [
  { name: 'KHACH GIA A', owner: 'CHU HANG GIA', book_id: 7, machine_book: 7, cont: 'GIAU1000003', family: 'BIEN', date: '2026-12-01', ref: 'BKGIA2', status: 'thieu', reason: 'NEXT_RUN' },
  { name: 'KHACH GIA C 418', owner: 'KHACH GIA C 425', book_id: 9, machine_book: null, cont: 'GIAU4000002', family: 'BIEN', date: '2026-12-02', ref: 'BKGIA9', status: 'thieu', reason: 'NO_BOOK' },
  { name: null, owner: 'CHU HANG MOI 422', book_id: null, machine_book: null, cont: 'GIAU5000001', family: 'BIEN', date: '2026-12-02', ref: 'BKGIA9', status: 'thieu', reason: 'NO_BOOK' },
  { name: 'KHACH GIA D 430', owner: 'KHACH GIA D 431', book_id: 10, machine_book: null, cont: 'GIAU6000001', family: 'BIEN', date: '2026-12-02', ref: 'BKGIA9', status: 'thieu', reason: 'NO_BOOK' },
];

function makeServer(state) {
  return http.createServer((request, response) => {
    const url = new URL(request.url, 'http://x'), route = url.pathname;
    const send = (status, type, body) => { response.writeHead(status, { 'Content-Type': type }); response.end(body); };
    const out = (body, status = 200) => send(status, 'application/json', JSON.stringify(body));
    state.calls.push(`${request.method} ${route}${url.search}`);
    if (route === '/api/v7/report/month') {
      if (state.down) return out({ error: 'X', message: 'x' }, 503);
      return out((state.report ? state.report : state.held ? REPORT_HELD : state.web ? REPORT_WEB : REPORT)(url.searchParams.get('month') ?? '2026-11'));
    }
    if (route === '/api/v7/report/month/missing') {
      if (state.missingDown) return out({ error: 'X', message: 'x' }, 503);
      const reply = () => out({ month: url.searchParams.get('month'), state: 'ok', rows: state.missing ?? (state.held ? MISSING_HELD : MISSING) });
      return state.gate ? state.gate.then(reply) : reply();   // `gate`: ca nào cần thì giữ phản hồi đọc lý do tới khi nó cho đi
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

test('Báo cáo tháng: bảng tổng biển/bộ, khách lệch lên đầu, bấm khách thấy danh sách cont và link mở sổ', async () => {
  await withPage({}, async page => {
    const sum = await page.locator('.sum-table').innerText();
    assert.match(sum, /Tháng 10\/2026/);
    assert.match(sum, /Booking có\s+263\s+201\s+464/);
    assert.match(sum, /Booking có, Sheet chưa ghi\s+2\s+0\s+2/);
    assert.equal(await page.locator('.sum-table .cn-count.is-alert').count(), 6, 'ba hàng lệch khác 0 tô màu');
    assert.match(sum, /Booking có, web chưa có\s+3\s+0\s+3/);
    assert.match(await page.locator('.sum-notes').innerText(), /lượt máy lúc 10:09 16\/11/);
    const first = page.locator('tr.cust').first();
    assert.match(await first.innerText(), /KHACH GIA A\s+Dừa\s+Biển\s+3\s+2\s+2\s+Sheet chưa ghi 1\s+Chép 0đ 1\s+170 tr/);
    assert.match(await page.locator('tr.cust').nth(1).innerText(), /KHACH GIA BO 样本[\s\S]*Khớp/);
    assert.match(await page.locator('tr.cust').nth(2).innerText(), /Chưa rõ sổ · CHU HANG LA[\s\S]*—$/);
    await first.locator('.cust-btn').click();
    assert.equal(await first.locator('.cust-btn').getAttribute('aria-expanded'), 'true');
    const trips = await page.locator('tr.trips').innerText();
    assert.match(trips, /GIAU1000001\s+03\/10\/2026\s+03\/10 · BKGIA1\s+dòng 5 · 85 tr\s+03\/10\s+Khớp/);
    assert.match(trips, /GIAU1000002[\s\S]*Web chưa có/);
    assert.match(trips, /GIAU1000003\s+29\/10\/2026\s+29\/10 · BKGIA2\s+—\s+—\s+Sheet chưa ghi, web chưa có/);
    assert.match(trips, /Dòng chép 0đ/);
    assert.equal(await page.locator('a.open-book').getAttribute('href'), '/so-khach-v7-live.html?customer=7&month=2026-10');
    await page.keyboard.press('Enter');   // tiêu điểm vẫn ở nút khách: Enter thu lại
    assert.equal(await page.locator('tr.trips').count(), 0);
  });
});

test('Báo cáo tháng sau khi thôi Sheet sổ nợ: chỉ so booking với web, không cột hay chữ Sheet (R2)', async () => {
  await withPage({ web: true }, async page => {
    const sum = await page.locator('.sum-table').innerText();
    assert.match(sum, /Booking có\s+263\s+201\s+464/);
    assert.match(sum, /Web đã ghi\s+262\s+201\s+463/);
    assert.match(sum, /Booking có, web chưa có\s+1\s+0\s+1/);
    assert.doesNotMatch(sum, /Sheet/);
    const notes = await page.locator('.sum-notes').innerText();
    assert.match(notes, /So booking với sổ web theo lượt máy lúc 10:05 02\/12/);
    assert.doesNotMatch(notes, /Sheet/);
    assert.doesNotMatch(await page.locator('.cust-table thead').innerText(), /Sheet/);
    const first = page.locator('tr.cust').first();
    assert.match(await page.locator('.cust-table thead').innerText(), /Số cont[\s\S]*Phát sinh \(đ\)[\s\S]*Booking\s+Web/);
    assert.match(notes, /Đã thu, còn nợ: Tổng quan tháng 12\/2026/);
    assert.equal(await page.locator('.sum-notes a').getAttribute('href'), '/dashboard-v7.html?thang=2026-12');
    assert.match(await first.innerText(), /KHACH GIA A\s+Dừa\s+Biển\s+3\s+3\s+Web chưa có 1\s+Chờ lượt so 1\s+1\.250\.000\s+Đã tính 1\/2 · 1 chờ kiểm$/, 'BC-02: thấy còn cont chưa tính ngay ở hàng khách');
    assert.match(sum, /Web đã ghi, chưa tính tiền\s+1\s+0\s+1/);
    assert.match(await page.locator('tr.cust').nth(1).innerText(), /Khớp booking\s+0$/, 'Phát sinh 0 viết "0" nhạt, không gạch (gạch là chưa có số)');
    assert.match(await page.locator('.cust-table tfoot').innerText(), /Cộng 2 khách\s+5\s+5\s+1\.250\.000\s+Đã tính 1\/3 · 1 chờ kiểm · 1 tính tháng khác/);
    await first.locator('.cust-btn').click();
    assert.doesNotMatch(await page.locator('.trip-table thead').innerText(), /Sheet/);
    assert.match(await page.locator('.trip-table thead').innerText(), /Container\s+Ngày chuyến\s+Booking\s+Web\s+Đơn giá\s+Phụ phí\s+Thành tiền\s+Tình trạng/);
    const trips = await page.locator('tr.trips').innerText();
    assert.match(trips, /GIAU1000001\s+03\/12\/2026\s+03\/12 · BKGIA1\s+03\/12\s+1\.000\.000\s+chưa có số\s+—\s+1\.000\.000\s+Khớp booking/);
    assert.match(trips, /GIAU1000003\s+01\/12\/2026\s+01\/12 · BKGIA2\s+—\s+—\s+—\s+—\s+Web chưa có/);
    assert.match(trips, /GIAU1000004\s+03\/12\/2026\s+—\s+03\/12\s+—\s+chưa có số\s+—\s+Chờ kiểm\s+Web mới ghi, chờ lượt so/);
    // Phép cộng cuối bảng: tiền các cont + khoản khác = Phát sinh, đúng số ở hàng khách.
    assert.match(trips, /Cộng 1 cont · 1 cont chưa có giá hoặc chờ kiểm, không cộng\s+1\.000\.000/);
    assert.match(trips, /Khoản khác: VAT, phí lẻ, điều chỉnh\s+\+250\.000/);
    assert.match(trips, /Phát sinh tháng 12\/2026\s+1\.250\.000/);
    await page.locator('tr.cust').nth(1).locator('.cust-btn').click();
    const bo = await page.locator('tr.trips').nth(1).innerText();
    assert.match(bo, /GIAU2000001[\s\S]*500\.000\s+20\.000\s+520\.000/);
    assert.match(bo, /Cộng 0 cont · 1 cont tính vào nợ tháng khác, không cộng\s+0/, 'chuyến tính vào nợ tháng 11 không cộng vào tháng 12');
    assert.match(bo, /Phát sinh tháng 12\/2026\s+0/, 'Phát sinh 0 ghi "0" nhạt như cột Phát sinh của hàng khách');
    assert.doesNotMatch(bo, /Khoản khác/);
    await page.locator('tr.cust').nth(1).locator('.cust-btn').click();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'không cuộn ngang');
    if (shots) await page.screenshot({ path: path.join(shots, 'bao-cao-thang-web-1265x560.png') });
  }, { query: '?month=2026-12' });
  if (shots) {   // bản render cho người xem ở khung 1280×720 (chỉ khi xin ảnh)
    await withPage({ web: true }, async page => {
      await page.locator('tr.cust .cust-btn').first().click();
      await page.screenshot({ path: path.join(shots, 'bao-cao-thang-web-1280x720.png') });
    }, { query: '?month=2026-12', viewport: { width: 1280, height: 720 } });
  }
});

test('Báo cáo tháng: lọc khách cần xem, biển/bộ, đổi tháng giữ trên địa chỉ; tháng đang chạy nói nhẹ hơn', async () => {
  await withPage({}, async (page, shared) => {
    await page.locator('#only-issues').check();
    assert.equal(await page.locator('tr.cust').count(), 2);
    assert.match(page.url(), /lech=1/);
    await page.locator('#only-issues').uncheck();
    await page.locator('.seg[data-family="BO"]').click();
    assert.equal(await page.locator('tr.cust').count(), 1);
    assert.match(page.url(), /loai=BO/);
    await page.locator('#month-newer').click();
    await page.locator('.sum-table thead', { hasText: 'Tháng 11/2026' }).waitFor();
    assert.ok(shared.calls.includes('GET /api/v7/report/month?month=2026-11'));
    assert.match(await page.locator('.sum-table').innerText(), /Booking có, chưa lên Sheet/);
    assert.equal(await page.locator('#month-newer').isDisabled(), true, 'tháng hiện tại là mới nhất');
    assert.match(page.url(), /month=2026-11/);
  });
});

test('Báo cáo tháng: lọc riêng khách chờ lượt so và khách còn cont chưa tính tiền, không gộp vào việc người phải xem (BC-02, BC-03)', async () => {
  const quiet = month => {   // không có việc tay, còn 1 chuyến web ghi sau lượt so
    const body = REPORT_WEB(month);
    const [first, road] = body.customers;
    return { ...body, customers: [{ ...first, issues: 0, web_chua: 0, rows: first.rows.filter(row => row.status !== 'thieu') }, road] };
  };
  await withPage({ report: quiet }, async page => {
    const names = () => page.locator('tr.cust .who').allInnerTexts();
    const waiting = page.locator('#show-cho-so');
    assert.match(await waiting.innerText(), /^Chờ lượt so\s+1\s+khách \/ 1 chuyến$/);
    await page.locator('#only-issues').check();
    assert.match(await page.locator('td.empty').innerText(), /Không có khách nào cần xem\. Còn 1 khách \/ 1 chuyến web ghi sau lượt so lúc 10:05 02\/12, máy so ở lượt sau/);
    await page.locator('td.empty button').click();
    assert.deepEqual(await names(), ['KHACH GIA A']);
    assert.equal(await page.locator('#only-issues').isChecked(), false, 'một bộ lọc việc một lúc');
    assert.equal(await waiting.getAttribute('aria-pressed'), 'true');
    assert.match(page.url(), /viec=cho-so/);
    await page.locator('.seg[data-family="BO"]').click();   // kết hợp biển/bộ: không chuyến bộ nào chờ so
    assert.equal(await page.locator('tr.cust').count(), 0);
    await page.locator('.seg[data-family="BIEN"]').click();
    await page.reload();
    await page.locator('body[data-loaded]').waitFor({ state: 'attached' });
    assert.deepEqual(await names(), ['KHACH GIA A'], 'mở lại địa chỉ giữ bộ lọc');
    await waiting.click();
    await page.locator('#sum-chua_gia').click();   // hàng ở bảng tổng mở đúng danh sách khách còn cont chưa tính
    assert.deepEqual(await names(), ['KHACH GIA A']);
    assert.match(page.url(), /viec=chua-gia/);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'sum-chua_gia');
  }, { query: '?month=2026-12' });
});

test('Báo cáo tháng: ô Tổng gồm chuyến ngoài biển, bộ thì ghi rõ (BC-01)', async () => {
  const outside = month => { const body = REPORT_WEB(month); body.totals.ALL.web += 2; return body; };
  await withPage({ report: outside }, async page => {
    assert.match(await page.locator('.sum-notes').innerText(), /Ô Tổng của Web đã ghi gồm 2 chuyến không thuộc biển hay bộ/);
  }, { query: '?month=2026-12' });
  await withPage({ web: true }, async page => assert.doesNotMatch(await page.locator('.sum-notes').innerText(), /không thuộc biển hay bộ/), { query: '?month=2026-12' });
});

test('Báo cáo tháng: lỗi tải có nút Thử lại; số cũ báo rõ; khung 1265×560 lọt menu, không cuộn ngang', async () => {
  await withPage({ down: true }, async (page, shared) => {
    assert.match(await page.locator('#error').innerText(), /Không tải được báo cáo tháng/);
    shared.down = false;
    await page.locator('#retry').click();
    await page.locator('.sum-table').waitFor();
    assert.equal(await page.locator('#error').isHidden(), true);
  });
  await withPage({}, async page => {
    const items = await page.locator('.app-nav nav a').allInnerTexts();
    assert.equal(items.length, 8);   // QUYEN-02: năm trang làm sổ + Lịch sử (LICH-SU-GHI-SO-01) + Hỏi đáp (HOI-MAN-01) + Quản trị
    assert.ok(items.some(text => text.split('\n')[0] === 'Báo cáo'));   // MENU-NHAN-NGAN-01: nhãn ngắn trên menu, tên đủ ở title
    const last = await page.locator('.app-nav nav a').last().boundingBox();
    assert.ok(last.y + last.height <= 560, `mục cuối menu lọt khung: ${last.y + last.height}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
    const firstCustomer = await page.locator('tr.cust').first().boundingBox();
    assert.ok(firstCustomer.y + firstCustomer.height <= 560, `khách đầu tiên thấy ngay: ${firstCustomer.y}`);
  });
});

test('Báo cáo tháng: bấm "Booking có, web chưa có" mới tải lý do; mỗi chuyến nói máy giữ vì sao và ai làm (BAO-CAO-THANG-02)', async () => {
  await withPage({}, async (page, shared) => {
    assert.equal(shared.calls.filter(call => call.includes('/missing')).length, 0, 'mở trang không đọc lý do');
    const button = page.locator('#show-missing');
    assert.equal(await button.getAttribute('aria-expanded'), 'false');
    await button.click();
    await page.locator('.miss-table').waitFor();
    assert.ok(shared.calls.includes('GET /api/v7/report/month/missing?month=2026-10'));
    assert.equal(await page.locator('#show-missing').getAttribute('aria-expanded'), 'true');
    assert.match(page.url(), /webchua=1/);
    const text = await page.locator('#missing').innerText();
    assert.match(text, /Chuyến booking có, web chưa có \(3\)/);
    assert.match(text, /03\/10\/2026\s+GIAU1000002\s+Biển\s+CHU HANG GIA · sổ KHACH GIA A\s+Sổ đã có container này ở ngày khác[^\n]*\s+Xem trong sổ · Mở sổ/);
    assert.ok(await page.evaluate(() => document.getElementById('missing').getBoundingClientRect().top < 560), 'bấm mở thì danh sách vào khung');
    assert.match(text, /GIAU1000003[\s\S]*Mặt hàng trên booking khác mặt hàng của sổ\s+Cần người · Việc cần làm/);
    assert.match(text, /GIAU3000001\s+Biển\s+CHU HANG LA\s+Tên chủ hàng chưa gắn sổ web[^\n]*\s+Cần người · Trang Khách$/m);
    assert.equal(await page.locator('#missing a', { hasText: 'Trang Khách' }).getAttribute('href'), '/khach.html');
    assert.equal(await page.locator('#missing a', { hasText: 'Mở sổ' }).getAttribute('href'), '/so-khach-v7-live.html?customer=7&month=2026-10&cont=GIAU1000002&mo=baocao');
    assert.equal(await page.locator('#missing a', { hasText: 'Việc cần làm' }).getAttribute('href'), '/viec-can-lam.html?so=7&nhom=new', 'mở đúng sổ, không phải đầu trang');
    await page.locator('#show-missing').click();
    assert.equal(await page.locator('#missing').count(), 0);
    await page.locator('#show-missing').click();
    assert.equal(shared.calls.filter(call => call.includes('/missing')).length, 1, 'mở lại không đọc lại');
  });
  await withPage({ missingDown: true }, async (page, shared) => {   // link gửi kèm webchua=1: mở trang là đọc lý do luôn
    await page.locator('#retry-missing').waitFor();
    assert.match(await page.locator('#missing').innerText(), /Không tải được lý do/);
    shared.missingDown = false;
    await page.locator('#retry-missing').click();
    await page.locator('.miss-table').waitFor();
  }, { query: '?month=2026-10&webchua=1' });
});

test('Báo cáo tháng: chuyến tháng cũ chờ duyệt đứng đầu và mở thẳng hàng có nút Duyệt; mọi dòng "Xem trong sổ" có sổ thì có link', async () => {
  for (const role of ['admin', 'user']) {
    await withPage({ missing: MISSING_OLD, role }, async page => {
      await page.locator('.miss-table').waitFor();
      const rows = await page.locator('.miss-table tbody tr').evaluateAll(list => list.map(row => [row.querySelector('.cont').textContent,
        row.querySelector('.act').textContent, row.querySelector('.act a')?.getAttribute('href') ?? null]));
      const book = (id, find) => `/so-khach-v7-live.html?customer=${id}&month=2026-05&${find}&mo=baocao`;
      assert.deepEqual(rows, [
        ['GIAU7000002', 'Cần người · Duyệt trong sổ', book(7, `nguon=${'ab12'.repeat(4)}`)],
        ['GIAU7000005', 'Cần người · Duyệt trong sổ', book(7, `nguon=${'ef56'.repeat(4)}`)],
        ['GIAU7000001', 'Xem trong sổ · Mở sổ', book(8, 'cont=GIAU7000001')],
        ['GIAU7000003', 'Xem trong sổ', null],
        ['GIAU7000004', 'Đã xem', null],
      ], `${role}: ai cũng duyệt được trong sổ`);
      assert.doesNotMatch(await page.locator('#missing').innerText(), /đã tính/, 'không nói đã tính khi chưa ai kết luận');
    }, { query: '?month=2026-05&webchua=1' });
  }
});

test('Báo cáo tháng: chuyến web không ghi ngày mà khớp booking là web đã có, không bịa ngày hay tiền', async () => {
  const report = month => {
    const base = REPORT_WEB(month), [first, ...rest] = base.customers;
    return { ...base, customers: [{ ...first, rows: [webTrip('GIAU8000001', 'khop', { row: 'legacy:9', date: null, web: null, web_khong_ngay: true }), ...first.rows] }, ...rest] };
  };
  await withPage({ web: true, report }, async page => {
    await page.locator('tr.cust').first().locator('.cust-btn').click();
    const row = page.locator('.priced tbody tr', { hasText: 'GIAU8000001' });
    assert.match(await row.innerText(), /không ngày · sổ gốc[\s\S]*Khớp booking/);
    assert.doesNotMatch(await row.innerText(), /Web chưa có|Chưa có giá/);
  }, { query: '?month=2026-12' });
});

test('Báo cáo tháng: chuyến máy giữ vì tên chủ hàng chưa gắn sổ thì link dẫn tới trang Khách, không mở sổ trống; người dùng chỉ thấy chữ', async () => {
  await withPage({ held: true }, async (page, shared) => {
    const box = key => page.locator('tr.cust', { hasText: key });
    const links = () => page.locator('tr.trips .trip-links').innerText();
    await box('KHACH GIA C 418').locator('.cust-btn').click();   // khách còn chuyến trên web: giữ cả link Mở sổ
    await page.locator('a.open-book', { hasText: 'Gán tên' }).waitFor();
    assert.match(await links(), /^Gán tên «KHACH GIA C 425» vào sổ ở trang Khách\s+Mở sổ tháng 12\/2026$/);
    assert.equal(await page.locator('a.open-book', { hasText: 'Gán tên' }).getAttribute('href'), '/khach.html');
    assert.ok(await page.evaluate(() => document.activeElement?.closest('tr.cust')?.textContent.includes('KHACH GIA C 418')),
      'lý do tải xong vẽ lại mà tiêu điểm vẫn ở nút khách');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('tr.trips').count(), 0);
    await box('KHACH GIA D 430').locator('.cust-btn').click();   // sổ chưa có chuyến nào trên web: mở sổ không thấy gì, bỏ link
    assert.equal(await links(), 'Gán tên «KHACH GIA D 431» vào sổ ở trang Khách');
    await box('KHACH GIA D 430').locator('.cust-btn').click();
    await box('CHU HANG MOI 422').locator('.cust-btn').click();   // chưa rõ sổ: thay câu "máy chưa đoán được sổ"
    assert.equal(await links(), 'Gán tên «CHU HANG MOI 422» vào sổ ở trang Khách');
    await box('CHU HANG MOI 422').locator('.cust-btn').click();
    await box('KHACH GIA A').locator('.cust-btn').click();   // lý do khác (máy đưa vào ở lượt tới): link Mở sổ như cũ
    assert.equal(await links(), 'Mở sổ tháng 12/2026');
    assert.equal(shared.calls.filter(call => call.includes('/missing')).length, 1, 'mở nhiều khách chỉ đọc lý do một lần');
    if (shots) {   // bản render cho người xem: ba khách bị giữ cùng mở
      await box('KHACH GIA A').locator('.cust-btn').click();
      for (const key of ['KHACH GIA C 418', 'KHACH GIA D 430', 'CHU HANG MOI 422']) await box(key).locator('.cust-btn').click();
      await page.screenshot({ path: path.join(shots, 'bao-cao-thang-gan-ten-1265.png'), fullPage: true });
    }
  }, { query: '?month=2026-12' });
  await withPage({ held: true, role: 'user' }, async page => {
    await page.locator('tr.cust', { hasText: 'KHACH GIA C 418' }).locator('.cust-btn').click();
    await page.locator('.trip-links', { hasText: 'chưa gắn sổ web' }).waitFor();
    assert.match(await page.locator('.trip-links').innerText(), /^Tên «KHACH GIA C 425» chưa gắn sổ web: quản lý gán ở trang Khách\s+Mở sổ tháng 12\/2026$/);
    assert.equal(await page.locator('a[href="/khach.html"]').count(), 0, 'QUYEN-01: người dùng không có link trang quản lý');
    await page.locator('#show-missing').click();
    await page.locator('.miss-table').waitFor();
    assert.match(await page.locator('#missing').innerText(), /GIAU4000002[\s\S]*Cần người · quản lý gán tên ở trang Khách/);
    assert.equal(await page.locator('a[href="/khach.html"]').count(), 0);
  }, { query: '?month=2026-12' });
});

// Lề phải của mọi phần tử khớp `selector` đang hiện, làm tròn px, bỏ trùng.
const rights = (page, selector) => page.locator(selector).evaluateAll(nodes => [...new Set(nodes.filter(node => node.offsetParent).map(node => Math.round(node.getBoundingClientRect().right)))]);
const sideScroll = page => page.evaluate(() => [document.documentElement, document.querySelector('.cust-box')].map(node => node.scrollWidth - node.clientWidth));

test('Báo cáo tháng trên điện thoại: không cuộn ngang, số thẳng một lề phải, đủ tiền và nút lọc (AUDIT-UX-1217)', async () => {
  for (const width of [360, 390, 414]) {
    // Mở khách có chuyến web chưa có thì trang đọc lý do rồi vẽ lại cả vùng khi phản hồi về, đúng lúc ca đang đọc bảng cont bằng
    // nhiều lệnh rời nhau (đỏ chập chờn khoảng 1/10 lượt, 18/12/2026: bảng vừa đọc được bị thay bằng bảng mới chưa có hộp hiển thị).
    // Giữ phản hồi lại tới khi đọc xong thì không còn lần vẽ nào xen vào giữa.
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await withPage({ web: true, gate }, async page => {
      assert.deepEqual(await sideScroll(page), [0, 0], `${width}px`);
      const edge = await rights(page, '.cust-tools .segs');
      for (const selector of ['.sum-table td:last-child', 'tr.cust .money', '.cust-table>tfoot .money']) assert.deepEqual(await rights(page, selector), edge, `${width}px ${selector}`);
      // Bảng tổng: tên hàng ngắn, đứng một dòng; phần Cách tính thu lại, bấm mới mở.
      assert.deepEqual((await page.locator('.sum-table tbody th').allInnerTexts()).map(text => text.trim().toLowerCase()), ['booking có', 'web đã ghi', 'web chưa có', 'chưa tính tiền']);
      assert.equal(await page.locator('.sum-notes li').first().isVisible(), false);
      await page.locator('.sum-notes summary').click();
      assert.equal(await page.locator('.sum-notes li').first().isVisible(), true);
      // Khách: tên cách mặt hàng, số cont có tên cột, còn cont chưa tính thì nói ngay dưới tiền, giữ cả số đã tính (kiểm thử 18/12/2026, BC-1).
      const first = page.locator('tr.cust').first();
      assert.match(await first.innerText(), /KHACH GIA A\s+Dừa[\s\S]*1\.250\.000\s+Đã tính 1\/2\n1 chờ kiểm$/);
      assert.deepEqual(await first.locator('[data-name]').evaluateAll(nodes => nodes.map(node => getComputedStyle(node, '::before').content + node.textContent)), ['"Booking "3', '"Web "3']);
      // Bung khách: chuyến khớp một dòng, chuyến lệch hiện lý do; phép cộng thẳng cột với từng chuyến.
      await first.locator('.cust-btn').click();
      const trips = page.locator('.priced>tbody tr');
      // BC-01 (audit 17/12/2026): chuyến cần xem đứng đầu, chuyến khớp sau.
      await page.waitForFunction(() => [...document.querySelectorAll('.priced>tbody tr')].some(row => row.innerText.replace(/\s+/g, ' ').trim() === 'GIAU1000001 03/12 1.000.000'));
      const texts = (await trips.allInnerTexts()).map(text => text.replace(/\s+/g, ' ').trim());
      assert.match(texts[0], /Web chưa có/);
      assert.match(texts[1], /Chờ kiểm/);
      assert.ok(texts.indexOf('GIAU1000001 03/12 1.000.000') > 1, `đơn giá bằng thành tiền thì không nhắc lại: ${texts.join(' | ')}`);
      const inner = await rights(page, '.priced>tbody td:nth-child(7)');
      assert.equal(inner.length, 1, `${width}px ${inner}`);
      assert.deepEqual(await rights(page, '.priced>tfoot td.num'), inner);
      release();
      // Danh sách web chưa có: mỗi chuyến một khối, đủ lý do và link.
      await page.locator('#show-missing').click();
      await page.locator('.miss-table tbody tr').first().waitFor();
      assert.equal(await page.locator('.miss-table tbody tr').count(), 3);
      assert.deepEqual(await sideScroll(page), [0, 0], `${width}px đã mở`);
      // Nút lọc đủ cỡ bấm và bấm được.
      for (const box of await page.locator('.cust-tools :is(.only,.work,.seg)').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().height))) assert.ok(box >= 40, `${box}px`);
      await page.locator('.only').click();
      assert.equal(await page.locator('tr.cust').count(), 1);
      assert.match(page.url(), /lech=1/);
    }, { viewport: { width, height: 780 }, query: '?month=2026-12' });
  }
  // Báo cáo còn cột Sheet (tháng cũ): bảng bảy cột vuốt trong khung của nó, trang không cuộn ngang.
  await withPage({}, async page => {
    assert.equal((await sideScroll(page))[0], 0);
    const lefts = row => page.locator(row).first().evaluate(node => [...node.children].map(cell => Math.round(cell.getBoundingClientRect().left)));
    assert.deepEqual(await lefts('tr.cust'), await lefts('.cust-table thead tr'), 'bảy ô thẳng bảy tiêu đề');
    assert.equal(await page.locator('tr.cust [data-name]').first().evaluate(node => getComputedStyle(node, '::before').content), 'none');
  }, { viewport: { width: 390, height: 780 } });
});

// CHUAN-GIAO-DIEN-01 (mẫu 1): từ 761px bảng khách giữ dạng bảng; khung không đủ rộng thì chỉ khung cuộn ngang, cột Khách và cột
// Phát sinh ghim hai mép, trang không cuộn. Tới 760px là mẫu 2 (ca điện thoại ở trên).
test('Báo cáo tháng 761–1100px: bảng khách cuộn trong khung, cột Khách và Phát sinh ghim, trang không cuộn ngang (CHUAN-GIAO-DIEN-01)', async () => {
  for (const width of [761, 900, 1100]) await withPage({ web: true }, async page => {
    assert.equal((await sideScroll(page))[0], 0, `${width}px trang không cuộn ngang`);
    const wrap = page.locator('.cust-box .cn-table-wrap');
    assert.equal(await page.locator('tr.cust').first().evaluate(row => getComputedStyle(row).display), 'table-row', `${width}px vẫn là bảng`);
    const info = await wrap.evaluate(node => ({ scrolls: node.scrollWidth > node.clientWidth + 1, left: Math.round(node.getBoundingClientRect().left), right: Math.round(node.getBoundingClientRect().right) }));
    const head = page.locator('.cust-table thead th').first(), money = page.locator('.cust-table thead th.cn-pin-end');
    assert.equal(await head.evaluate(node => getComputedStyle(node).position), 'sticky', `${width}px đầu cột Khách ghim`);
    if (info.scrolls) {
      await wrap.evaluate(node => { node.scrollLeft = node.scrollWidth; });
      assert.equal(Math.round((await head.boundingBox()).x), info.left, `${width}px cột Khách đứng yên ở mép trái khi cuộn`);
      assert.equal(Math.round((await money.boundingBox()).x + (await money.boundingBox()).width), info.right, `${width}px cột Phát sinh đứng yên ở mép phải khi cuộn`);
      assert.equal(await wrap.getAttribute('role'), 'region', 'khung cuộn được có tên');
    } else assert.equal(await wrap.evaluate(node => node.hasAttribute('data-fit')), true, `${width}px bảng vừa khung thì khung thôi cuộn`);
    // Bung một khách: bảng cont nằm trong ô của bảng khách, không kéo đầu cột nhỏ dính theo trang.
    await page.locator('tr.cust').first().locator('.cust-btn').click();
    await page.locator('.priced').waitFor();
    assert.equal(await page.locator('.priced thead th').first().evaluate(node => getComputedStyle(node).position), 'static', `${width}px đầu cột của bảng cont không dính`);
    assert.equal((await sideScroll(page))[0], 0, `${width}px đã bung khách`);
  }, { viewport: { width, height: 780 }, query: '?month=2026-12' });
});

// Gốc của ca chập chờn 18/12/2026 (đỏ ở "đầu cột của bảng cont không dính" và ở các ca đọc bảng cont): bấm khách có chuyến web chưa có
// thì trang đọc lý do rồi vẽ lại cả vùng khi phản hồi về. Thay cả cây DOM làm mọi nút, ô đang cầm thành nút đã tách khỏi trang:
// getComputedStyle của nó trả "" (không phải "static"), innerText rơi về textContent, offsetParent là null. Trang chỉ thay cây khi chữ HTML đổi.
test('Báo cáo tháng: lý do về sau khi bấm khách mà chữ không đổi thì giữ nguyên cây DOM, ô đang cầm vẫn ở trong trang', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await withPage({ web: true, gate }, async page => {
    await page.locator('tr.cust').first().locator('.cust-btn').click();
    await page.locator('.priced').waitFor();
    const held = await page.locator('.priced thead th').first().elementHandle();
    const answered = page.waitForResponse(response => response.url().includes('/report/month/missing'));
    release();
    await (await answered).finished();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await held.evaluate(node => node.isConnected), true, 'bảng cont vẫn là bảng đang hiện, không bị thay');
    assert.equal(await held.evaluate(node => getComputedStyle(node).position), 'static');
  }, { query: '?month=2026-12' });
});

// Độ đậm: ô bảng 400, nhãn đầu cột và tên 600, dòng cộng 700 (CHUAN-GIAO-DIEN-01 mục 1.6).
test('Báo cáo tháng: chữ ô bảng tổng 400, cột Tổng 600, dòng cộng khách 700', async () => {
  await withPage({ web: true }, async page => {
    const weight = selector => page.locator(selector).first().evaluate(node => getComputedStyle(node).fontWeight);
    assert.equal(await weight('.sum-table tbody td:not(:last-child)'), '400');
    assert.equal(await weight('.sum-table tbody td:last-child'), '600');
    assert.equal(await weight('.cust-table tbody td.fam'), '400');
    assert.equal(await weight('.cust-table tfoot th'), '700');
    assert.equal(await weight('.cust-table tfoot td.money'), '700');
  }, { query: '?month=2026-12' });
});

test('Báo cáo tháng: kéo cửa sổ từ hẹp sang rộng thì hiện lại đủ bảng và phần Cách tính', async () => {
  await withPage({ web: true }, async page => {
    assert.equal(await page.locator('.sum-notes ul').isVisible(), false);
    await page.setViewportSize({ width: 1280, height: 560 });
    await page.locator('.sum-notes ul').waitFor();
    assert.equal(await page.locator('.sum-notes summary').isVisible(), false);
    assert.equal(await page.locator('#show-missing').innerText(), 'Booking có, web chưa có');
    assert.equal(await page.locator('.cust-table thead .sub').isVisible(), true);
  }, { viewport: { width: 390, height: 780 }, query: '?month=2026-12' });
});
