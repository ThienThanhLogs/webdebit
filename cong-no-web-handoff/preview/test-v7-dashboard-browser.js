const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

const dashboard = { as_of: '2026-10-29', demo: true, receivable: { total_vnd: '2480000000', customers: 4 }, credit: { total_vnd: '-125000000', customers: 3 }, by_commodity: [], aging: [], top_debtors: [], todo: { missing_price: [{ customer_id: 2, name: 'Khách C', count: 3 }], pending_review: [], no_baseline: [], credit: [{ customer_id: 3, name: 'Khách K', credit_vnd: '-45000000' }] }, today: { trips: 12, receipts: 4, received_vnd: '186000000', voids: 1, by_actor: [{ actor: 'Người nhập 1', trips: 7, receipts: 3, received_vnd: '120000000', voids: 1 }] } };

// Bốn khách giả đến 29/10/2026: A chưa đến hạn, C quá hạn và vẫn đi hàng, D và E quá hạn, đã ngừng đi hàng (E chưa từng có chuyến, nợ từ 2024).
const rule = { due_after_months: 1, long_overdue_months: 3, no_pay_days: 60, no_trip_days: 90, active_trip_days: 30 };
const row = (id, name, tiers, extra) => ({ customer_id: id, name, commodity: null, transport_mode: null, tiers_vnd: tiers,
  outstanding_vnd: String(tiers.reduce((s, v) => s + BigInt(v), 0n)), overdue_vnd: String(tiers.slice(2).reduce((s, v) => s + BigInt(v), 0n)),
  long_overdue_vnd: String(tiers.slice(3).reduce((s, v) => s + BigInt(v), 0n)), last_receipt_date: null, last_receipt_exact: null, pay_days: null,
  last_trip_date: null, last_trip_exact: null, trip_days: null, risk: 'ok', ...extra });
const flow = (id, charges, received, commodity = null, mode = null) => ({ customer_id: id, charges_vnd: charges, received_vnd: received, commodity, transport_mode: mode });
const debt = { as_of: '2026-10-29', month: '2026-10-01', rule, receivable_vnd: '2480000000',
  due_tiers: [['not_due', '680000000'], ['due_this_month', '0'], ['late_1_2', '950000000'], ['late_3_6', '600000000'], ['late_over_6', '250000000']]
    .map(([tier, value]) => ({ tier, receivable_vnd: value })),
  summary: { overdue_vnd: '1800000000', long_overdue_vnd: '850000000', overdue_customers: 3, high_customers: 2, high_overdue_vnd: '850000000' },
  // Sổ 9 (Khách P) phát sinh 20, trả 30 trong tháng nên nay hết nợ.
  this_month: { month: '2026-10-01', charges_vnd: '700000000', received_vnd: '186000000',
    customers: [flow(2, '300000000', '100000000', 'Chuối'), flow(1, '380000000', '56000000', 'Sầu riêng', 'CANG'), flow(9, '20000000', '30000000', 'Chuối')] },
  customers: [
    row(2, 'Khách C', ['300000000', '0', '950000000', '0', '0'], { commodity: 'Chuối', oldest_open_month: '2026-08-01',
      last_receipt_date: '2026-10-02', last_receipt_exact: true, pay_days: 27, last_trip_date: '2026-10-26', last_trip_exact: true, trip_days: 3,
      months: [{ month: '2026-08-01', outstanding_vnd: '950000000' }, { month: '2026-10-01', outstanding_vnd: '300000000' }] }),
    row(4, 'Khách D', ['0', '0', '0', '600000000', '0'], { oldest_open_month: '2026-05-01',
      last_trip_date: '2026-05-20', last_trip_exact: true, trip_days: 162, months: [{ month: '2026-05-01', outstanding_vnd: '600000000' }] }),
    row(5, 'Khách E', ['0', '0', '0', '0', '250000000'], { commodity: 'Sầu riêng', oldest_open_month: '2024-02-01',
      last_receipt_date: '2024-03-10', last_receipt_exact: false, pay_days: 963, months: [{ month: '2024-02-01', outstanding_vnd: '250000000' }] }),
    row(1, 'Khách A', ['380000000', '0', '0', '0', '0'], { commodity: 'Sầu riêng', transport_mode: 'CANG', oldest_open_month: '2026-10-01',
      last_receipt_date: '2026-10-20', last_receipt_exact: true, pay_days: 9, last_trip_date: '2026-10-25', last_trip_exact: true, trip_days: 4,
      months: [{ month: '2026-10-01', outstanding_vnd: '380000000' }] }),
  ] };

// Phát sinh 12 tháng tới T10/2026. T5 và T8 còn nợ nhiều, các tháng khác đã thu xong; nợ 2024 của Khách E nằm ngoài cửa sổ.
const CHARGES = { '2026-05': '1000000000', '2026-08': '1900000000', '2026-10': '700000000' };
const MONTHS = { months: Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2025, 10 + i, 1)).toISOString().slice(0, 10))
  .map(month => ({ month, charges_vnd: CHARGES[month.slice(0, 7)] ?? '500000000', received_vnd: '500000000' })) };
// Tháng 8: Khách C phát sinh 1,1 tỷ còn nợ 950 triệu; Khách P phát sinh 800 triệu, đã trả hết.
const monthBody = month => ({ month, charges_vnd: '0', received_vnd: '0', outstanding_vnd: '0',
  customers: month === '2026-08-01' ? [flow(2, '1100000000', '0'), flow(9, '800000000', '500000000')] : [] });
const NAMES = [{ id: 1, name: 'Khách A' }, { id: 2, name: 'Khách C' }];
const NAMES_9 = [...NAMES, { id: 9, name: 'Khách P', commodity: 'Chuối' }];

// Hộp ngoại lệ P1: kết quả GET /api/v7/inbox giả (specs/v7-hop-ngoai-le-p1.md).
const INBOX_EMPTY = { state: 'ready', computed_at: '2026-11-01T08:02:00+00:00', sheet_at: '2026-11-01T07:45:00+00:00', refreshing: false, books_total: 3, books_done: 3, failed: [], books: [] };
const inboxBook = (id, extra = {}) => ({ customer_id: id, removed: { count: 0, amount_vnd: '0' },
  trips_new: 0, trips_check: { count: 0, reasons: {} }, text_diff: 0, ps: { ready: 0, review: 0 }, ...extra });

// `drop`: tập đường API mà máy chủ cắt kết nối (giả mất mạng); test xóa khỏi tập để lần sau tải được.
function makeServer({ payload = dashboard, debtPayload = debt, months = MONTHS, dashboardStatus = 200, debtStatus = 200, monthsStatus = 200, customerStatus = 200, customers = NAMES, people = [], drop = new Set(), inbox = INBOX_EMPTY, inboxStatus = 200, role, monthCustomers = monthBody, containers = () => ({ query: '', more: false, items: [] }), asked = [] } = {}) {
  return http.createServer((req, res) => {
    const route = req.url.split('?')[0];
    const file = path.join(__dirname, route.replace(/^\//, ''));
    const send = (status, type, body) => { res.writeHead(status, { 'Content-Type': type }); res.end(body); };
    const value = item => JSON.stringify(typeof item === 'function' ? item() : item);
    if (drop.has(route)) { req.socket.destroy(); return; }
    if (route === '/api/v7/dashboard') return send(dashboardStatus, 'application/json', value(payload));
    if (route === '/api/v7/dashboard/debt') return send(debtStatus, 'application/json', value(debtPayload));
    if (route === '/api/v7/month-end-totals') return send(monthsStatus, 'application/json', value(months));
    if (route.startsWith('/api/v7/presence')) return send(200, 'application/json', JSON.stringify({ people }));   // PRESENCE-01
    if (route === '/api/v7/customers') return send(customerStatus, 'application/json', JSON.stringify({ customers }));
    if (route === '/api/v7/inbox') return send(inboxStatus, 'application/json', value(inbox));   // hộp ngoại lệ P1
    // KHACH-THANG-01, TIM-CONT-01: hai route đọc; test ghi lại tham số để kiểm trang hỏi đúng.
    if (route === '/api/v7/month-customers' || route === '/api/v7/containers/find') {
      const query = new URL(req.url, 'http://x').searchParams;
      asked.push(`${route}?${query}`);
      const reply = route === '/api/v7/month-customers' ? monthCustomers(query.get('month')) : containers(query.get('q'));
      return reply === 'drop' ? req.socket.destroy() : send(200, 'application/json', JSON.stringify(reply));
    }
    // Số đệm menu (web/v7_todo_badge.py): ba nguồn trên một lượt, danh sách nợ chỉ còn mặt hàng; một nguồn lỗi thì cả lượt lỗi.
    if (route === '/api/v7/todo-badge') {
      if ([inboxStatus, dashboardStatus, debtStatus].some(status => status !== 200)) return send(503, 'application/json', '{"error":"DB_UNAVAILABLE"}');
      const debt = JSON.parse(value(debtPayload));
      return send(200, 'application/json', JSON.stringify({ inbox: JSON.parse(value(inbox)), dashboard: JSON.parse(value(payload)), debt: { customers: (debt?.customers ?? []).map(({ customer_id, name, commodity, transport_mode }) => ({ customer_id, name, commodity, transport_mode })) } }));
    }
    if (!file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
    const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
    const body = fs.readFileSync(file);   // QUYEN-01: máy chủ thật gắn data-role="user" cho login không phải quản lý
    return send(200, type, role === 'user' && type === 'text/html' ? String(body).replace('<html lang="vi"', '<html lang="vi" data-role="user"') : body);
  });
}

async function withPage(options, fn, page = '/dashboard-v7.html') {
  const server = makeServer(options);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launchShared();
  try {
    const tab = await browser.newPage({ viewport: options?.viewport ?? { width: 1280, height: 720 } });
    await tab.goto(`http://127.0.0.1:${server.address().port}${page}`);
    await fn(tab);
  } finally {
    await browser.close();
    server.close();
  }
}
const withDashboard = (options, fn, query = '') => withPage(options, fn, `/dashboard-v7.html${query}`);
// DASH-05: dòng ô chú thích (data-tip) tách theo xuống dòng; dòng đầu là tên, sau là chi tiết.
const tipLines = async locator => (await locator.getAttribute('data-tip')).split('\n');
// Chữ người nhìn thấy: từng mẩu chữ nối bằng dấu cách, bỏ phần chỉ dành cho trình đọc màn hình (.sr-only).
const seen = locator => locator.evaluateAll(nodes => nodes.map(node => {
  const copy = node.cloneNode(true);
  copy.querySelectorAll('.sr-only').forEach(item => item.remove());
  const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
  const parts = [];
  while (walker.nextNode()) if (walker.currentNode.textContent.trim()) parts.push(walker.currentNode.textContent.trim());
  return parts.join(' ');
}));
// Cả một khối thành một câu: mỗi dòng là chữ nhìn thấy, bỏ khoảng trắng thừa.
const lines = async locator => (await seen(locator)).map(text => text.replace(/\s+/g, ' '));
const names = page => page.locator('#list tr[data-id] .nm').allInnerTexts();
const search = page => page.evaluate(() => decodeURIComponent(location.search));
const noSideScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('DASH-11: số trên màn đúng như API: còn phải thu và phép tính của tháng, hạn trả, từng tháng, bảng khách, mặt hàng; 1280×720 thấy bảng khách không cần cuộn', async () => withDashboard({}, async page => {
  await page.locator('#list tr').first().waitFor();
  assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), 'Tổng quan công nợ');
  // Một số lớn duy nhất; tăng giảm so với cuối tháng trước; số đồng đầy đủ ở chú thích.
  assert.deepEqual(await lines(page.locator('#tong')), ['Còn phải thu 2,48 tỷ ▲ 514 triệu so với cuối T9']);
  assert.deepEqual(await tipLines(page.locator('.big-money')), ['Còn phải thu', '2.480.000.000 đ', '3 khách trả thừa 125 triệu, tính riêng']);
  // Phép tính: 1,966 tỷ + 700 − 186 = 2,48 tỷ, gồm cả sổ 9 đã hết nợ trong tháng.
  assert.deepEqual(await lines(page.locator('.eq')), ['Nợ cuối T9 1,97 tỷ', '+ Phát sinh T10 3 chuyến chưa giá 700 triệu', '− Đã thu T10 186 triệu', '= Còn phải thu 2,48 tỷ']);
  assert.deepEqual(await tipLines(page.locator('.eq').first().locator('b')), ['1.966.000.000 đ']);
  assert.equal(await page.locator('.eq a[href="/bang-thu.html"]').innerText(), 'Đã thu T10');
  assert.equal(await page.locator('a#missing-price').getAttribute('href'), '/viec-can-lam.html');
  // Hạn trả: ba nhóm cộng bằng còn phải thu, "trên 6 tháng" là phần nằm trong Quá hạn.
  assert.deepEqual(await lines(page.locator('.due')), ['Quá hạn 1,8 tỷ', 'trên 6 tháng 250 triệu', 'Đến hạn 31/10 0 đ', 'Chưa đến hạn 680 triệu']);
  assert.deepEqual((await tipLines(page.locator('.due').first())).slice(0, 2), ['Quá hạn: 1.800.000.000 đ', '73% còn phải thu']);
  assert.equal(await page.locator('.due[data-view="late"]').getAttribute('aria-pressed'), 'true');
  // Cột tháng: nợ 2024 ở cột "Cũ"; % chỉ ghi ở tháng còn nợ từ 10%.
  assert.deepEqual(await page.locator('.col .tx').allInnerTexts(), ['Cũ', 'T11', 'T12', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10']);
  assert.deepEqual(await page.locator('.col:has(.pct)').evaluateAll(cols => cols.map(col => `${col.dataset.view} ${col.querySelector('.pct').textContent}`)),
    ['2026-05 60%', '2026-08 50%', '2026-10 97%']);
  assert.deepEqual(await tipLines(page.locator('.col[data-view="2026-08"]')), ['Tháng 8/2026', 'Còn nợ 950 triệu · 50% phát sinh', 'Phát sinh 1,9 tỷ', 'Đã trả 950 triệu',
    '1 khách · Đã quá hạn', 'Bấm để xem từng khách']);
  assert.equal(await page.locator('.col[data-view="2026-09"]').getAttribute('aria-label'), 'Tháng 9/2026: còn nợ 0 đ, 0% phát sinh');
  // Bảng: nhiều nợ quá hạn trước; khách không quá hạn gập một dòng; Tổng bằng các số ở trên. Chỉ khách ngừng đi hàng có nhãn đỏ.
  assert.equal(await page.locator('#h-list').innerText(), '3 khách có nợ quá hạn');
  assert.deepEqual(await seen(page.locator('.dtable thead th')), ['STT', 'Khách', 'Chiếm', 'Quá hạn', 'Đến hạn 31/10', 'Còn nợ', 'Nợ từ', 'Trả gần nhất', 'Chuyến gần nhất']);
  assert.deepEqual(await lines(page.locator('.dtable tbody tr, .dtable tfoot tr')), ['1 Khách C 53% 950 triệu 0 1,25 tỷ T8 27 ngày trước 3 ngày trước',
    '2 Khách D 33% 600 triệu 0 600 triệu T5 chưa có 5 tháng trước', '3 Khách E 14% 250 triệu 0 250 triệu T2/2024 32 tháng trước chưa có',
    '1 khách không quá hạn 0 0 380 triệu', 'Tổng 4 khách 100% 1,8 tỷ 0 2,48 tỷ']);
  assert.deepEqual(await page.locator('#list .cn-tag.is-critical').allInnerTexts(), ['5 tháng trước', 'chưa có']);
  assert.deepEqual(await tipLines(page.locator('#list .c-trip').nth(1)), ['Chuyến gần nhất 20/05/2026', 'Ngừng đi hàng: hơn 90 ngày không có chuyến']);
  assert.deepEqual(await tipLines(page.locator('#list .c-pay').nth(2)), ['Trả gần nhất khoảng T3/2024']);
  assert.deepEqual(await tipLines(page.locator('#list tr').first()), ['Khách C', 'Quá hạn 950.000.000 đ', 'Còn nợ 1.250.000.000 đ', 'Bấm để mở sổ']);
  assert.deepEqual(await lines(page.locator('[data-ship]')), ['Còn đi hàng 1 950 triệu', 'Ngừng đi hàng 2 850 triệu']);
  // Mặt hàng (DASH-07): nhiều tiền trước, Chưa phân loại cuối; các dòng cộng bằng còn phải thu.
  assert.deepEqual(await lines(page.locator('.com-line')), ['Chuối 950 triệu 1,25 tỷ', 'Sầu riêng cảng 0 380 triệu', 'Chưa phân loại 850 triệu 850 triệu']);
  assert.deepEqual((await tipLines(page.locator('.com-line').first())).slice(0, 4), ['Chuối', 'Còn nợ 1,25 tỷ · 50% còn phải thu', 'Quá hạn 950 triệu', '1 khách']);
  assert.equal(await page.locator('#todo-badge').innerText(), '3');
  // 1280×720 (thấy ~1280×560): ba khối đầu và ít nhất ba dòng khách nằm trong màn; không cuộn ngang; chỗ bấm cao từ 40px.
  const layout = await page.evaluate(() => ({ third: document.querySelector('#list tr:nth-child(3)').getBoundingClientRect().bottom - document.querySelector('.page-head').getBoundingClientRect().top,
    small: [...document.querySelectorAll('.live-controls button, .due, .col, .loc button, .com-line, .m-link, .who a, .gop button')]
      .filter(el => el.getBoundingClientRect().height < 40 && !el.matches('.cn-chip-x')).map(el => el.className || el.id) }));
  assert.ok(layout.third <= 560 && layout.small.length === 0, JSON.stringify(layout));
  assert.equal(await noSideScroll(page), true);
  await page.locator('#customer-search').fill('Khách C');
  assert.equal(await page.locator('#customer-results a').first().getAttribute('href'), '/so-khach-v7-live.html?customer=2');
}));

test('QUYEN-01 + WEB-CHINH-01: người dùng không có link sang Việc cần làm; viên chưa giá bung danh sách sổ, mỗi sổ mở Sổ khách tô chuyến thiếu giá', async () => withDashboard({ role: 'user' }, async page => {
  const pill = page.locator('button#missing-price');
  await pill.waitFor();
  assert.equal(await page.locator('a[href="/viec-can-lam.html"]').count(), 0);
  assert.doesNotMatch(await pill.getAttribute('data-tip'), /Việc cần làm/);
  assert.equal(await pill.getAttribute('aria-expanded'), 'false');
  assert.equal(await page.locator('#missing-list').count(), 0);
  await pill.click();
  const list = page.locator('#missing-list');
  assert.equal(await page.locator('#missing-price').getAttribute('aria-expanded'), 'true');
  assert.equal(await list.locator('a').getAttribute('href'), '/so-khach-v7-live.html?customer=2&loc=thieu-gia');
  assert.match(await list.innerText(), /Khách C\s*3 chuyến/);
  if (process.env.SHOTS_DIR) {
    fs.mkdirSync(process.env.SHOTS_DIR, { recursive: true });
    await page.setViewportSize({ width: 1280, height: 560 });
    await page.screenshot({ path: path.join(process.env.SHOTS_DIR, 'dashboard-v7-chua-gia-nguoi-dung.png') });
  }
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#missing-list').count(), 0);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'missing-price', 'Esc trả tiêu điểm về viên');
  assert.deepEqual((await page.locator('.app-nav nav a').allInnerTexts()).map(text => text.split('\n')[0]),
    ['Tổng quan', 'Nợ tháng', 'Sổ khách', 'Bảng thu', 'Báo cáo', 'Lịch sử', 'WeChat']);
}));

test('WEB-CHINH-01: danh sách chưa giá nhiều sổ xếp theo hàng, dài thì cuộn dọc, không tràn ngang (25 sổ như hao 25/11)', async () => withDashboard({ role: 'user',
  payload: { ...dashboard, todo: { ...dashboard.todo, missing_price: Array.from({ length: 25 }, (_, i) => ({ customer_id: 100 + i, name: `Sổ thử có tên khá dài số ${i + 1}`, count: 30 - i })) } } }, async page => {
  await page.locator('button#missing-price').click();
  for (const [width, tall] of [[1280, false], [390, true]]) {
    await page.setViewportSize({ width, height: 844 });
    const box = await page.locator('#missing-list ul').evaluate(ul => ({ items: ul.children.length, wide: ul.scrollWidth - ul.clientWidth, tall: ul.scrollHeight > ul.clientHeight }));
    assert.deepEqual([box.items, box.wide <= 0, box.tall], [25, true, tall], `${width}px: ${JSON.stringify(box)}`);
  }
  assert.equal(await page.locator('#missing-list li').first().locator('span').innerText(), '30 chuyến', 'nhiều chuyến đứng đầu');
}));

test('Tổng quan không có khách đang nợ: không bịa số', async () => withDashboard({
  payload: { ...dashboard, receivable: { total_vnd: '0', customers: 0 }, credit: { total_vnd: '0', customers: 0 }, todo: { missing_price: [], pending_review: [], no_baseline: [], credit: [] } },
  debtPayload: { ...debt, receivable_vnd: '0', customers: [], due_tiers: debt.due_tiers.map(t => ({ ...t, receivable_vnd: '0' })),
    summary: { overdue_vnd: '0' }, this_month: { month: '2026-10-01', charges_vnd: '0', received_vnd: '0', customers: [] } },
  months: { months: MONTHS.months.map(item => ({ ...item, charges_vnd: '0' })) },
}, async page => {
  await page.locator('.big-money').waitFor();
  assert.deepEqual(await lines(page.locator('#tong')), ['Còn phải thu 0 đ']);
  assert.deepEqual(await lines(page.locator('.eq')), ['Nợ cuối T9 0 đ', '+ Phát sinh T10 0 đ', '− Đã thu T10 0 đ', '= Còn phải thu 0 đ']);
  assert.equal(await page.locator('.due .track i:visible, .plot i').count(), 0, 'số 0 không vẽ thanh');
  assert.equal(await page.locator('#h-list').innerText(), 'Không có khách nợ quá hạn');
  assert.equal(await page.locator('#list-empty').innerText(), 'Không có khách đang nợ.');
  assert.equal(await page.locator('[data-ship]:enabled').count(), 0);
  assert.equal(await page.locator('.com-line').count(), 0);
  assert.equal(await page.locator('#todo-badge').isHidden(), true);
}));

test('Làm mới đọc số mới, ghi giờ cập nhật, giữ chỗ đang xem và tiêu điểm', async () => {
  let body = debt;
  await withDashboard({ debtPayload: () => body }, async page => {
    await page.locator('[data-com="Chuối"]').click();
    await page.locator('.due[data-view="total"], .dtable th button[data-view="total"]').first().click();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.view), 'total', 'vẽ lại xong nút vừa bấm vẫn có tiêu điểm');
    const more = value => String(BigInt(value) + 1n);
    body = { ...debt, receivable_vnd: more(debt.receivable_vnd), due_tiers: debt.due_tiers.map(t => (t.tier === 'not_due' ? { ...t, receivable_vnd: more(t.receivable_vnd) } : t)),
      customers: debt.customers.map(item => (item.customer_id === 2 ? { ...item, outstanding_vnd: more(item.outstanding_vnd), tiers_vnd: [more(item.tiers_vnd[0]), ...item.tiers_vnd.slice(1)] } : item)) };
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));   // như khi quay lại tab, không bấm nút nào
    await page.waitForFunction(() => document.querySelector('.big-money')?.dataset.tip.includes('1.250.000.001 đ'));
    assert.equal(await page.evaluate(() => document.activeElement.dataset.view), 'total');
    assert.equal(await search(page), '?xem=con-no&mh=Chuối');
    assert.match(await page.locator('#as-of').innerText(), /^\d{2}:\d{2}$/);
    assert.match(await page.locator('#as-of').getAttribute('data-tip'), /^Số liệu đến 29\/10\/2026\nCập nhật .* tự tải mỗi 60 giây$/);
    assert.match(await page.locator('#updated-at').textContent(), /Cập nhật .* tự tải mỗi 60 giây/);
  });
});

test('lỗi API tổng quan: báo lỗi, không để chữ đang tải', async () => withDashboard({ dashboardStatus: 503 }, async page => {
  await page.locator('#error').waitFor({ state: 'visible' });
  assert.match(await page.locator('#error').innerText(), /Không tải được tổng quan công nợ/);
  assert.equal(await page.locator('#dashboard').innerText(), '');
}));

// Audit UX 31/10/2026 (P1-6): mất mạng khi tải trang chỉ hiện một câu tiếng Việt và nút Thử lại; không bao giờ hiện chữ của trình duyệt.
test('mất mạng khi tải Tổng quan và Việc cần làm: câu tiếng Việt, nút Thử lại tải lại', async () => {
  for (const [page, sentence, ready] of [['/dashboard-v7.html', 'Không tải được tổng quan công nợ', '.big-money'],
    ['/viec-can-lam.html', 'Không tải được việc cần làm', '.viec-status']]) {
    const drop = new Set(['/api/v7/dashboard']);
    await withPage({ drop }, async tab => {
      await tab.locator('#error').waitFor({ state: 'visible' });
      const text = await tab.locator('#error').innerText();
      assert.match(text, new RegExp(`^${sentence}\\. Kiểm tra mạng rồi bấm Thử lại\\.\\s*Thử lại$`));
      assert.doesNotMatch(text, /fetch|TypeError|HTTP/i);
      drop.clear();
      await tab.locator('#error').getByRole('button', { name: 'Thử lại' }).click();
      await tab.locator(ready).first().waitFor();
      await tab.locator('#error').waitFor({ state: 'hidden' });
    }, page);
  }
});

test('thiếu một phần số (nợ quá hạn, số từng tháng, danh sách khách): phần còn lại vẫn đọc được', async () => {
  await withDashboard({ debtStatus: 503 }, async page => {
    await page.locator('.big-money').waitFor();
    assert.deepEqual(await lines(page.locator('#tong')), ['Còn phải thu 2,48 tỷ']);
    assert.match(await page.locator('.tren').innerText(), /Chưa tải được phần quá hạn\. Bấm Làm mới để thử lại\./);
    assert.equal(await page.locator('#list-empty').innerText(), 'Chưa tải được danh sách khách. Bấm Làm mới để thử lại.');
    assert.equal(await page.locator('.due, .col, .com-line, [data-ship]').count(), 0);
    assert.equal(await page.locator('#error').isHidden(), true);
  });
  await withDashboard({ monthsStatus: 503 }, async page => {
    await page.locator('#list tr').first().waitFor();
    assert.equal(await page.locator('.chart').innerText(), 'Chưa tải được số từng tháng.');
    assert.equal((await lines(page.locator('.eq')))[0], 'Nợ cuối T9 1,97 tỷ');
    assert.deepEqual(await names(page), ['Khách C', 'Khách D', 'Khách E']);
  });
  await withDashboard({ customerStatus: 503 }, async page => {
    await page.locator('#list tr').first().waitFor();
    assert.deepEqual(await names(page), ['Khách C', 'Khách D', 'Khách E']);
    assert.equal(await page.locator('#error').isHidden(), true);
  });
});

test('tên Sheet trên bảng; bấm tên hoặc dòng khách mở thẳng sổ (BO-THE-KHACH-01)', async () => withDashboard({
  customers: [
    { id: 1, name: 'MẪU -DỪA', display_name: 'MAU LOGISTIC', commodity: 'Dừa', aliases: ['MAU DU A'] },
    { id: 2, name: 'Khách C', display_name: 'KHACH CHUNG TEN', commodity: 'Chuối', aliases: [] },
    { id: 3, name: 'Khách K', display_name: 'KHACH CHUNG TEN', commodity: 'Chuối', aliases: [] },
  ],
}, async page => {
  await page.locator('[data-open="none"]').click();
  assert.deepEqual(await names(page), ['KHACH CHUNG TEN · Chuối · sổ 2', 'Khách D', 'Khách E', 'MAU LOGISTIC']);
  assert.deepEqual(await page.locator('#list .who a').evaluateAll(links => links.map(link => link.getAttribute('href'))),
    [2, 4, 5, 1].map(id => `/so-khach-v7-live.html?customer=${id}`));
  await page.locator('#customer-search').fill('MAU DU A');
  assert.equal(await page.locator('#customer-results a').innerText(), 'MAU LOGISTIC\nDừa');
  await page.locator('#customer-search').fill('');
  await page.locator('#list tr').nth(1).locator('.c-total').click();
  await page.waitForURL(/\/so-khach-v7-live\.html\?customer=4$/);
}));

test('đổi số đang xếp: bấm khối hạn trả hoặc đầu cột thì bảng, tiêu đề và phần trăm theo số đó; địa chỉ trang giữ chỗ xem', async () => {
  const due = { ...debt, due_tiers: debt.due_tiers.map(t => ({ ...t, receivable_vnd: { not_due: '380000000', due_this_month: '300000000' }[t.tier] ?? t.receivable_vnd })),
    customers: debt.customers.map(item => (item.customer_id === 2 ? { ...item, tiers_vnd: ['0', '300000000', '950000000', '0', '0'] } : item)) };
  await withDashboard({ debtPayload: due }, async page => {
    await page.locator('.due[data-view="due"]').click();
    assert.equal(await page.locator('#h-list').innerText(), '1 khách có nợ đến hạn 31/10');
    assert.deepEqual(await lines(page.locator('#list tr')), ['1 Khách C 100% 950 triệu 300 triệu 1,25 tỷ T8 27 ngày trước 3 ngày trước', '3 khách không có nợ đến hạn 31/10 850 triệu 0 1,23 tỷ']);
    assert.equal(await page.locator('th[aria-sort="descending"]').innerText(), 'Đến hạn 31/10');
    assert.deepEqual(await page.locator('.due[aria-pressed="true"]').evaluateAll(nodes => nodes.map(node => node.dataset.view)), ['due']);
    assert.equal(await search(page), '?xem=den-han');
    await page.locator('th button[data-view="total"]').click();
    assert.equal(await page.locator('#h-list').innerText(), '4 khách đang nợ');
    assert.deepEqual(await names(page), ['Khách C', 'Khách D', 'Khách A', 'Khách E']);
    assert.equal(await page.locator('.gop').count(), 0, 'khách nào cũng còn nợ thì không có dòng gập');
    await page.reload();
    await page.locator('#list tr').first().waitFor();
    assert.equal(await page.locator('#h-list').innerText(), '4 khách đang nợ');
    await page.locator('.due[data-view="late"]').click();
    assert.equal(await search(page), '');
  });
});

test('bấm cột tháng: phát sinh, đã trả, còn nợ của từng khách cộng đúng bằng cột đó, kể cả sổ đã hết nợ; bấm lại hoặc ✕ thì về; mở sổ đúng tháng', async () => {
  const asked = [];
  await withDashboard({ customers: NAMES_9, asked }, async page => {
    const august = page.locator('.col[data-view="2026-08"]');
    await august.click();
    await page.locator('#list tr').first().waitFor();
    assert.deepEqual(asked, ['/api/v7/month-customers?month=2026-08-01']);
    assert.equal(await page.locator('#h-list').innerText(), '1 khách có nợ T8');
    assert.deepEqual(await seen(page.locator('.dtable thead th')), ['STT', 'Khách', 'Chiếm', 'Phát sinh T8', 'Đã trả', 'Còn nợ T8', 'Trả gần nhất', 'Chuyến gần nhất']);
    assert.deepEqual(await lines(page.locator('.dtable tbody tr, .dtable tfoot tr')), ['1 Khách C 100% 1,1 tỷ 150 triệu 950 triệu 27 ngày trước 3 ngày trước',
      '1 khách đã trả hết T8 800 triệu 800 triệu 0', 'Tổng 2 khách 100% 1,9 tỷ 950 triệu 950 triệu']);
    assert.equal(await search(page), '?xem=2026-08');
    // Cả trang không đổi theo tháng: Còn phải thu vẫn là số hôm nay.
    assert.equal(await page.locator('.big-money').innerText(), '2,48 tỷ');
    await page.locator('[data-open="none"]').click();
    assert.deepEqual(await names(page), ['Khách C', 'Khách P']);
    assert.equal(await page.locator('#list .who a').last().getAttribute('href'), '/so-khach-v7-live.html?customer=9&month=2026-08');
    assert.deepEqual(await tipLines(page.locator('#list tr[data-id="9"]')), ['Khách P', 'Còn nợ T8: 0 đ', 'Nay không còn nợ', 'Bấm để mở sổ']);
    await august.click();
    assert.deepEqual([await search(page), await page.locator('#h-list').innerText()], ['', '3 khách có nợ quá hạn']);
    await page.locator('.col[data-view="truoc"]').click();
    assert.deepEqual(await seen(page.locator('.dtable thead th')), ['STT', 'Khách', 'Chiếm', 'Còn nợ trước T11/2025', 'Nợ từ', 'Trả gần nhất', 'Chuyến gần nhất']);
    assert.deepEqual(await names(page), ['Khách E']);
    await page.getByRole('button', { name: 'Thôi xem nợ trước T11/2025' }).click();
    assert.equal(await search(page), '');
  });
});

test('lỗi tải khách của một tháng: bảng báo câu tiếng Việt, Thử lại tải lại, các khối trên vẫn còn', async () => {
  let fail = true;
  await withDashboard({ monthCustomers: month => (fail ? 'drop' : monthBody(month)), customers: NAMES_9 }, async page => {
    await page.locator('.col[data-view="2026-08"]').click();
    const retry = page.locator('[data-month-retry]');
    await retry.waitFor();
    assert.match(await page.locator('#list-empty').innerText(), /^Không tải được khách tháng 8\/2026: mất kết nối/);
    assert.doesNotMatch(await page.locator('#list-empty').innerText(), /fetch|Failed/i);
    assert.equal(await page.locator('.big-money').innerText(), '2,48 tỷ');
    fail = false;
    await retry.click();
    await page.locator('#list tr').first().waitFor();
    assert.deepEqual(await names(page), ['Khách C']);
  });
});

test('lọc còn/ngừng đi hàng và mặt hàng: mọi số trên trang theo phạm vi đó, phạm vi ghi cạnh số lớn, ✕ là bỏ; Nợ tháng mang đúng khách và tên lọc', async () => withDashboard({}, async page => {
  await page.locator('#list tr').first().waitFor();
  assert.equal(await page.locator('#to-matrix').getAttribute('href'), '/cong-no-theo-thang.html?con-no=1&xep=con-no');
  await page.locator('[data-ship="ngung"]').click();
  assert.deepEqual(await lines(page.locator('#tong')), ['Còn phải thu 850 triệu Ngừng đi hàng']);
  assert.deepEqual(await lines(page.locator('.eq')), ['Nợ cuối T9 850 triệu', '+ Phát sinh T10 0 đ', '− Đã thu T10 0 đ', '= Còn phải thu 850 triệu'], 'số chuyến chưa giá là của cả công ty nên ẩn khi lọc');
  assert.deepEqual(await lines(page.locator('.due')), ['Quá hạn 850 triệu', 'trên 6 tháng 250 triệu', 'Đến hạn 31/10 0 đ', 'Chưa đến hạn 0 đ']);
  // Máy chủ không có phát sinh từng tháng của riêng phạm vi: cột chỉ vẽ phần còn nợ, không đoán phần đã trả.
  assert.equal(await page.locator('.chart h2').innerText(), 'Còn nợ của từng tháng');
  assert.equal(await page.locator('.plot .paid, .pct').count(), 0);
  assert.deepEqual(await names(page), ['Khách D', 'Khách E']);
  assert.deepEqual(await lines(page.locator('[data-ship]')), ['Còn đi hàng 1 950 triệu', 'Ngừng đi hàng 2 850 triệu'], 'hai viên vẫn cho biết phía bên kia');
  const link = new URL(await page.locator('#to-matrix').getAttribute('href'), page.url());
  assert.deepEqual([link.searchParams.get('ds'), link.searchParams.get('nhom'), link.searchParams.get('xep')], ['4,5', 'Ngừng đi hàng', 'con-no']);
  await page.locator('[data-com="Chuối"]').click();
  assert.equal(await page.locator('#list-empty').innerText(), 'Không có khách nào khớp bộ lọc.');
  assert.equal(await search(page), '?di=ngung&mh=Chuối');
  await page.locator('#tong').getByRole('button', { name: 'Bỏ lọc Ngừng đi hàng' }).click();
  // Lọc mặt hàng tính cả sổ 9 (Chuối) đã hết nợ trong tháng.
  assert.deepEqual(await lines(page.locator('.eq')), ['Nợ cuối T9 1,06 tỷ', '+ Phát sinh T10 320 triệu', '− Đã thu T10 130 triệu', '= Còn phải thu 1,25 tỷ']);
  assert.equal(await page.locator('.com-line[aria-pressed="true"] .cn').innerText(), 'Chuối');
  await page.locator('.com-line[data-com="Chuối"]').click();
  assert.deepEqual([await search(page), await page.locator('#tong .cn-chip').count()], ['', 0]);
}));

test('link của bản trước (?thang=, ?han=1, ?xep=tong) mở đúng số tương ứng; tham số lạ thì về mặc định', async () => {
  for (const [query, title] of [['?thang=2026-08', '1 khách có nợ T8'], ['?han=1', 'Không có khách nợ đến hạn 31/10'], ['?xep=tong', '4 khách đang nợ'], ['?muc=cao&moi=1', '3 khách có nợ quá hạn'],
    ['?xem=2019-01', '3 khách có nợ quá hạn'], ['?xem=constructor', '3 khách có nợ quá hạn'], ['?xem=abc&di=x&mh=Kh%C3%B4ng%20c%C3%B3', '3 khách có nợ quá hạn']])
    await withDashboard({ customers: NAMES_9 }, async page => {
      await page.locator('#h-list').getByText(title, { exact: true }).waitFor();
      assert.equal(await page.locator('#tong .cn-chip').count(), 0, query);
    }, query);
});

test('số từng khách lệch tổng server: khóa lọc và xếp, số tổng vẫn lấy của server, có dòng giải thích', async () => withDashboard({
  debtPayload: { ...debt, receivable_vnd: '2480000001' },
}, async page => {
  await page.locator('#list tr').first().waitFor();
  assert.match(await page.locator('#list-note').innerText(), /Số từng khách chưa khớp tổng; xem chi tiết ở Công nợ theo tháng/);
  assert.equal(await page.locator('.due:enabled[data-view], .com-line, .col, .eq:has-text("Nợ cuối")').count(), 0);
  assert.deepEqual(await lines(page.locator('.due')), ['Quá hạn 1,8 tỷ', 'trên 6 tháng 250 triệu', 'Đến hạn 31/10 0 đ', 'Chưa đến hạn 680 triệu']);
  assert.deepEqual(await lines(page.locator('.eq')), ['Phát sinh T10 3 chuyến chưa giá 700 triệu', 'Đã thu T10 186 triệu', 'Còn phải thu 2,48 tỷ']);
}, '?xem=con-no&di=ngung'));

test('khách trả thừa: phần đổi trong tháng thành một dòng khi đủ lớn để thấy phép tính lệch, nhỏ thì nằm trong chú thích', async () => {
  // Khách K nay trả thừa: cuối tháng trước chưa nợ gì, tháng này trả trước tiền.
  const withCredit = value => ({ payload: { ...dashboard, todo: { ...dashboard.todo, credit: [{ customer_id: 3, name: 'Khách K', credit_vnd: `-${value}` }] } },
    debtPayload: { ...debt, this_month: { ...debt.this_month, customers: [...debt.this_month.customers, flow(3, '0', value)] } } });
  await withDashboard(withCredit('45000000'), async page => {
    await page.locator('.eq').first().waitFor();
    assert.deepEqual(await lines(page.locator('.eq')), ['Nợ cuối T9 1,97 tỷ', '+ Phát sinh T10 3 chuyến chưa giá 700 triệu', '− Đã thu T10 231 triệu', '+ Khách trả dư 45 triệu', '= Còn phải thu 2,48 tỷ']);
  });
  await withDashboard(withCredit('1000000'), async page => {
    await page.locator('.eq').first().waitFor();
    assert.equal(await page.locator('.eq').count(), 4);
    assert.deepEqual(await tipLines(page.locator('.eq.sum b')), ['Gồm 1 triệu khách trả dư đổi trong tháng', '2.480.000.000 đ']);
  });
});

test('KHACH-MOI-01: sổ mới có nhãn Mới sau tên, chú thích nói lý do; API cũ không có mốc new_* thì không có nhãn', async () => {
  const fresh = { ...debt, customers: debt.customers.map(item => (item.customer_id === 2
    ? { ...item, is_new: true, first_trip_day: '2026-08-10', first_trip_exact: true, new_flag: 'slow', oldest_unpaid_trip_day: '2026-08-12' } : item)) };
  await withDashboard({ debtPayload: fresh }, async page => {
    await page.locator('#list tr').first().waitFor();
    assert.deepEqual(await page.locator('#list tr:has(.new-tag)').evaluateAll(rows => rows.map(node => node.dataset.id)), ['2']);
    assert.equal((await tipLines(page.locator('#list tr').first()))[1], 'Khách mới: Chuyến 12/08 chưa trả đủ · 78 ngày');
  });
  await withDashboard({}, async page => {
    await page.locator('#list tr').first().waitFor();
    assert.equal(await page.locator('.new-tag').count(), 0);
  });
});

test('PRESENCE-01: chấm màu cạnh khách đang có người mở sổ, vòng tròn người online', async () => withDashboard({ people: [
  { id: 'p1', name: 'Lan', color: 0, page: 'so-khach', customer_id: 1, month: '2026-10', cell: null, pointer: null },
  { id: 'p2', name: 'Tuấn', color: 3, page: 'so-khach', customer_id: 2, month: '2026-09', cell: null, pointer: null },
] }, async page => {
  await page.locator('[data-open="none"]').click();
  await page.locator('#list a[href$="customer=1"] .presence-dot').waitFor();
  assert.equal(await page.locator('#list a[href$="customer=1"] .presence-dot').getAttribute('aria-label'), 'Lan đang mở sổ này');
  const labels = await page.locator('.presence-avatar').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')));
  assert.deepEqual(labels, ['Lan · đang mở sổ Khách A, tháng 10/2026', 'Tuấn · đang mở sổ Khách C, tháng 9/2026']);
}));

// Đo 12/11/2026 trên hao ở 390px: thanh đầu trang cao cố định 53px, hàng người online xuống dòng đè lên chữ bên dưới; dải
// menu 64px ăn 1/5 bề ngang. Điện thoại: chỉ còn nút ☰, thanh đầu trang cao theo nội dung, bấm ☰ bung đủ menu.
test('điện thoại 390px: menu thu về nút ☰, năm người online nằm trong thanh đầu trang; mọi số cùng một mép phải; bấm số thì cuộn tới bảng', async () => withDashboard({ people: ['Lan', 'Tuấn', 'Hà', 'Minh', 'Phúc']
  .map((name, i) => ({ id: `p${i}`, name, color: i, page: 'tong-quan', customer_id: null, month: null, cell: null, pointer: null })) }, async page => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.big-money').waitFor();
  await page.waitForFunction(() => document.querySelectorAll('.presence-avatar').length === 5);
  const box = selector => page.locator(selector).first().evaluate(el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width }; });
  const [head, bar, h1, main, toggle] = await Promise.all(['.page-head.topbar', '.presence', '.page-head.topbar h1', 'main', '#nav-toggle'].map(box));
  assert.ok(bar.bottom <= head.bottom && h1.left + 40 >= toggle.right, JSON.stringify({ head, bar, h1, toggle }));   // tên trang lùi 40px cho nút ☰
  assert.equal(await page.locator('.presence-avatar:visible').count(), 3);
  assert.equal(await page.locator('.presence-more').innerText(), '+2');
  assert.equal(main.left, 0);
  assert.equal(await page.locator('.app-nav nav').isVisible(), false);
  for (const width of [360, 390, 414]) {
    await page.setViewportSize({ width, height: 844 });
    const rights = await page.locator('.eq b, .due b, .com-line .ct').evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().right)));
    assert.equal(new Set(rights).size, 1, `${width}px: ${rights}`);
    assert.equal(await noSideScroll(page), true, `${width}px`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  // DIEN-THOAI-SEP-01: mỗi khách là tên với số đang xếp, dưới là Còn nợ; ngày chuyến chỉ hiện khi đã ngừng đi hàng.
  const shown = await page.locator('#list tr[data-id]').evaluateAll(rows => rows.map(node => [...node.cells].filter(cell => getComputedStyle(cell).display !== 'none').map(cell => cell.className.match(/who|c-\w+/)[0]).join(' ')));
  assert.deepEqual(shown, ['who c-late c-total', 'who c-late c-total c-trip', 'who c-late c-total c-trip']);
  await page.locator('.col[data-view="2026-08"]').click();
  await page.locator('#list tr').first().waitFor();
  const [title, line] = [await box('#h-list'), await box('#list tr')];
  assert.ok(title.top >= 0 && line.bottom <= 844, `bấm cột tháng thì thấy tiêu đề bảng và khách đầu tiên: ${JSON.stringify([title, line])}`);
  assert.equal(await noSideScroll(page), true);
  await page.evaluate(() => scrollTo(0, 0));
  await page.locator('#nav-toggle').click();
  assert.equal(await page.locator('.app-nav nav a').evaluateAll(links => links.filter(a => a.getBoundingClientRect().width > 0).length), 8);   // QUYEN-02, thêm Lịch sử (LICH-SU-GHI-SO-01), WeChat (WECHAT-BOT-01)
  await page.setViewportSize({ width: 1280, height: 720 });
  // Menu đang bung từ điện thoại, kéo rộng quá 760px: màn máy tính không có ☰ (như Sổ khách, SO-GON-08 mục 16), menu về dải 76px.
  assert.equal(await page.locator('#nav-toggle').isVisible(), false, 'màn máy tính không có nút ☰');
  assert.deepEqual(await Promise.all([box('aside.app-nav'), box('main')]).then(([nav, m]) => [nav.width, m.left]), [76, 76]);
  // MENU-NHAN-NGAN-01: nhãn một dòng, tên đủ ở title; ô tối thiểu 48px; mục đang mở có vạch 3px sát mép trái dải.
  const menu = await page.locator('.app-nav nav a').evaluateAll(links => links.map(a => ({ text: a.innerText.split('\n')[0], title: a.title,
    h: a.getBoundingClientRect().height })));
  assert.deepEqual(menu.filter(item => item.title).map(item => [item.text, item.title]), [['Nợ tháng', 'Công nợ theo tháng'], ['Báo cáo', 'Báo cáo tháng'], ['WeChat', 'Bot WeChat']]);
  assert.ok(menu.every(item => item.h >= 48), JSON.stringify(menu));
  assert.deepEqual(await page.locator('.app-nav nav a.active').evaluate(a => {
    const bar = getComputedStyle(a, '::before');
    return { w: bar.width, left: a.getBoundingClientRect().left + parseFloat(bar.left), nen: bar.backgroundColor };
  }), { w: '3px', left: 0, nen: 'rgb(109, 167, 236)' });
}));

// Bảng việc: các ca tải/lọc/trống/lỗi/mở sổ nằm trong test-viec-can-lam-table-browser.js.
test('Việc cần làm P3a: lệch chữ còn lại ghi rõ máy bật hay chưa (việc máy đã ghi xem ở trang Lịch sử ghi sổ, LICH-SU-GHI-SO-01)', async () => {
  const auto = { text_enabled: true, last_run: '2026-11-01T12:00:00+00:00', errors: 0, today_count: 2, today_books: 1,
    items: [{ at: '2026-11-01T12:00:00+00:00', customer_id: 2, container: 'MAUU0000001', field: 'destination', before: 'CANG C', after: 'CANG D' },
      { at: '2026-11-01T12:00:00+00:00', customer_id: 2, container: 'MAUU0000001', field: 'origin', before: null, after: 'KHO B' }] };
  await withPage({ inbox: { ...INBOX_EMPTY, auto, books: [inboxBook(1, { text_diff: 3 })] } }, async page => {
    assert.match(await page.locator('.inbox .inbox-note').innerText(), /3 chỗ ở 1 sổ\. Không đụng tiền; máy lấy theo Sheet ở lượt tính tới/);
  }, '/viec-can-lam.html');
  await withPage({ inbox: { ...INBOX_EMPTY, auto: { ...auto, text_enabled: false, today_count: 0, items: [] }, books: [inboxBook(1, { text_diff: 3 })] } }, async page => {
    await page.locator('.inbox .inbox-note').waitFor();
    assert.match(await page.locator('.inbox .inbox-note').innerText(), /máy chưa bật tự lấy theo Sheet/);
    assert.equal(await page.locator('.auto-list').count(), 0);
  }, '/viec-can-lam.html');
});

test('TIM-CONT-01: ô Tìm khách gõ số cont thì có khối Số cont; mỗi chuyến mở sổ đúng tháng, tô số cont', async () => {
  const asked = [];
  const containers = q => ({ query: q.replace(/\s/g, '').toUpperCase(), more: true, items: [
    { customer_id: 2, debt_month: '2026-09-01', date: '2026-09-05', container: 'FAKU 1234567', origin: 'Kho A', destination: 'Cảng B', source: 'web' },
    { customer_id: 9, debt_month: '2026-08-01', date: null, container: 'FAKU1234500', origin: null, destination: null, source: 'legacy' },
  ] });
  await withDashboard({ containers, asked }, async page => {
    const search = page.locator('#customer-search');
    await search.fill('Khách');   // chữ không có số: không hỏi máy chủ
    await page.locator('#customer-results a').first().waitFor();
    await search.fill('1234');
    const hits = page.locator('#customer-results a.cont-hit');
    await hits.first().waitFor();
    assert.deepEqual(asked.filter(item => item.includes('containers')), ['/api/v7/containers/find?q=1234']);
    assert.deepEqual(await seen(page.locator('#customer-results .search-head')), ['Số cont (2+)', 'Còn nữa · gõ thêm số để lọc']);
    assert.deepEqual(await seen(hits), ['FAKU 1234567 · Khách C · 05/09/2026', 'FAKU1234500 · Sổ 9 · T8/2026 · sổ gốc']);
    assert.equal(await hits.first().getAttribute('href'), '/so-khach-v7-live.html?customer=2&month=2026-09&cont=FAKU1234567');
    assert.equal(await hits.first().getAttribute('title'), 'Kho A → Cảng B');
    // Phím ↓ đi qua các link, bỏ qua dòng tiêu đề.
    await search.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'FAKU 1234567 · Khách C · 05/09/2026');
    await page.keyboard.press('ArrowDown');
    assert.match(await page.evaluate(() => document.activeElement.textContent), /^FAKU1234500/);
    await search.fill('12');   // ngắn quá: bỏ khối Số cont
    await page.waitForFunction(() => !document.querySelector('#customer-results a.cont-hit'));
  });
});

test('AUDIT-UX-1217: điện thoại, menu có Tìm kiếm đứng đầu, kết quả hiện ngay dưới trong màn; bấm phần trang bên cạnh thì đóng; không còn nút nổi Hỏi đáp', async () => withDashboard({}, async page => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#list tr').first().waitFor();
  assert.equal(await page.locator('.hoi-dap').count(), 0);
  await page.locator('#nav-toggle').click();
  const top = selector => page.locator(selector).first().evaluate(node => node.getBoundingClientRect().top);
  assert.ok(await top('.app-nav .search') < await top('.app-nav nav a'), 'Tìm kiếm trên mục đầu');
  await page.locator('#customer-search').fill('Khách C');
  const result = await page.locator('#customer-results a').first().evaluate(node => { const box = node.getBoundingClientRect(); return { top: box.top, bottom: box.bottom, right: box.right }; });
  assert.ok(result.bottom <= 844 && result.right <= 390 && result.top >= await top('.app-nav .search'), JSON.stringify(result));
  await page.locator('#customer-search').fill('');
  await page.mouse.click(330, 500);
  assert.equal(await page.locator('.app-nav nav').isVisible(), false);
  assert.match(page.url(), /dashboard-v7\.html/, 'bấm phần tối chỉ đóng menu, không mở gì bên dưới');
}));
