const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { launchShared, test } = require('./shared-browser.js');

const dashboard = { as_of: '2026-10-29', demo: true, receivable: { total_vnd: '2480000000', customers: 4 }, credit: { total_vnd: '-125000000', customers: 3 }, by_commodity: [], aging: [], top_debtors: [], todo: { missing_price: [{ customer_id: 2, name: 'Khách C', count: 3 }], pending_review: [], no_baseline: [], credit: [{ customer_id: 3, name: 'Khách K', credit_vnd: '-45000000' }] }, today: { trips: 12, receipts: 4, received_vnd: '186000000', voids: 1, by_actor: [{ actor: 'Người nhập 1', trips: 7, receipts: 3, received_vnd: '120000000', voids: 1 }] } };

// Bốn khách giả: A trong hạn, C quá hạn 1–2 tháng (theo dõi), D quá hạn 3–6 tháng chưa trả lần nào, E nợ 2024 (rủi ro cao).
const rule = { due_after_months: 1, long_overdue_months: 3, no_pay_days: 60, no_trip_days: 90, active_trip_days: 30 };
const row = (id, name, tiers, extra) => ({ customer_id: id, name, commodity: null, transport_mode: null, tiers_vnd: tiers,
  outstanding_vnd: String(tiers.reduce((s, v) => s + BigInt(v), 0n)), overdue_vnd: String(tiers.slice(2).reduce((s, v) => s + BigInt(v), 0n)),
  long_overdue_vnd: String(tiers.slice(3).reduce((s, v) => s + BigInt(v), 0n)), last_receipt_date: null, last_receipt_exact: null, pay_days: null,
  last_trip_date: null, last_trip_exact: null, trip_days: null, ...extra });
const debt = { as_of: '2026-10-29', month: '2026-10-01', rule, receivable_vnd: '2480000000',
  due_tiers: [['not_due', '680000000'], ['due_this_month', '0'], ['late_1_2', '950000000'], ['late_3_6', '600000000'], ['late_over_6', '250000000']]
    .map(([tier, value]) => ({ tier, receivable_vnd: value })),
  summary: { overdue_vnd: '1800000000', long_overdue_vnd: '850000000', overdue_customers: 3, high_customers: 2, high_overdue_vnd: '850000000' },
  this_month: { month: '2026-10-01', charges_vnd: '700000000', received_vnd: '186000000' },
  customers: [
    row(2, 'Khách C', ['300000000', '0', '950000000', '0', '0'], { commodity: 'Chuối', risk: 'watch', oldest_open_month: '2026-08-01',
      last_receipt_date: '2026-10-02', last_receipt_exact: true, pay_days: 27, last_trip_date: '2026-10-26', last_trip_exact: true, trip_days: 3,
      months: [{ month: '2026-08-01', outstanding_vnd: '950000000' }, { month: '2026-10-01', outstanding_vnd: '300000000' }] }),
    row(4, 'Khách D', ['0', '0', '0', '600000000', '0'], { risk: 'high', oldest_open_month: '2026-05-01',
      last_trip_date: '2026-05-20', last_trip_exact: true, trip_days: 162, months: [{ month: '2026-05-01', outstanding_vnd: '600000000' }] }),
    row(5, 'Khách E', ['0', '0', '0', '0', '250000000'], { commodity: 'Sầu riêng', risk: 'high', oldest_open_month: '2024-02-01',
      last_receipt_date: '2024-03-10', last_receipt_exact: true, pay_days: 963, months: [{ month: '2024-02-01', outstanding_vnd: '250000000' }] }),
    row(1, 'Khách A', ['380000000', '0', '0', '0', '0'], { commodity: 'Sầu riêng', transport_mode: 'CANG', risk: 'ok', oldest_open_month: '2026-10-01',
      last_receipt_date: '2026-10-20', last_receipt_exact: true, pay_days: 9, last_trip_date: '2026-10-25', last_trip_exact: true, trip_days: 4,
      months: [{ month: '2026-10-01', outstanding_vnd: '380000000' }] }),
  ] };

// Hộp ngoại lệ P1: kết quả GET /api/v7/inbox giả (specs/v7-hop-ngoai-le-p1.md).
const INBOX_EMPTY = { state: 'ready', computed_at: '2026-11-01T08:02:00+00:00', sheet_at: '2026-11-01T07:45:00+00:00', refreshing: false, books_total: 3, books_done: 3, failed: [], books: [] };
const inboxBook = (id, extra = {}) => ({ customer_id: id, removed: { count: 0, amount_vnd: '0' },
  trips_new: 0, trips_check: { count: 0, reasons: {} }, text_diff: 0, ps: { ready: 0, review: 0 }, ...extra });

// KHACH-THANG-01: tháng không có khách (mặc định của máy chủ giả).
const MONTH_EMPTY = month => ({ month, charges_vnd: '0', received_vnd: '0', outstanding_vnd: '0', customers: [] });

// `drop`: tập đường API mà máy chủ cắt kết nối (giả mất mạng); test xóa khỏi tập để lần sau tải được.
function makeServer({ payload = dashboard, debtPayload = debt, dashboardStatus = 200, debtStatus = 200, customerStatus = 200, customers = [{ id: 1, name: 'Khách A' }, { id: 2, name: 'Khách C' }], people = [], drop = new Set(), inbox = INBOX_EMPTY, inboxStatus = 200, role, monthCustomers = MONTH_EMPTY, containers = () => ({ query: '', more: false, items: [] }), asked = [] } = {}) {
  return http.createServer((req, res) => {
    const route = req.url.split('?')[0];
    const file = path.join(__dirname, route.replace(/^\//, ''));
    const send = (status, type, body) => { res.writeHead(status, { 'Content-Type': type }); res.end(body); };
    const value = item => JSON.stringify(typeof item === 'function' ? item() : item);
    if (drop.has(route)) { req.socket.destroy(); return; }
    if (route === '/api/v7/dashboard') return send(dashboardStatus, 'application/json', value(payload));
    if (route === '/api/v7/dashboard/debt') return send(debtStatus, 'application/json', value(debtPayload));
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
const noSideScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('Tổng quan DASH-05: dải đầu, 5 ô hạn trả, thu tháng, chip mức rủi ro, một đơn vị tiền (tỷ/triệu) cả dải đầu và bảng; số bằng API; 1280×720 và điện thoại', async () => withDashboard({}, async page => {
  await page.locator('#list tr').first().waitFor();
  assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), 'Tổng quan công nợ');
  for (const heading of ['Đã thu tháng 10', 'Khách cần đòi trước']) assert.equal(await page.getByRole('heading', { name: heading }).count(), 1);
  for (const gone of ['Khách quá hạn đang ở đâu', 'Việc cần làm', 'Hôm nay', 'Phân loại khách đang nợ'])
    assert.equal(await page.getByRole('heading', { name: gone }).count(), 0);
  assert.equal(await page.locator('#drawer, #mx, .filterbar, .hero-foot').count(), 0);
  // Dải đầu: Còn phải thu (API dashboard), số khách, chuyến chưa giá, khách trả thừa; số đồng đầy đủ ở chú thích.
  const strip = page.locator('.strip');
  assert.equal(await strip.locator('.big-money').innerText(), '2,48 tỷ');
  assert.deepEqual(await tipLines(strip.locator('.big-money')), ['Còn phải thu', '2.480.000.000 đ']);
  assert.deepEqual(await seen(strip.locator('.owe-row .pill')), ['4 khách', '3 chưa giá', '125 triệu trả thừa']);
  assert.equal(await strip.locator('.pill').first().getAttribute('data-tip'), '4 khách đang nợ');
  assert.equal(await page.locator('#missing-price').getAttribute('href'), '/viec-can-lam.html');
  assert.match(await page.locator('#credit').getAttribute('data-tip'), /^3 khách trả thừa 125 triệu\nTính riêng/);
  // Ngoặc là tổng phụ; thanh chỉ là hình (không số); số mỗi nhóm ở đúng một chỗ: 5 ô.
  assert.match(await strip.locator('.brk').innerText(), /Trong hạn\s+680 triệu\s+Quá hạn\s+1,8 tỷ/);
  assert.deepEqual(await strip.locator('.age-bar button').allInnerTexts(), ['', '', '', '']);
  assert.deepEqual((await strip.locator('.tile').allInnerTexts()).map(text => text.replace(/\s+/g, ' ')),
    ['Chưa đến hạn 680 triệu', 'Hạn 31/10 0 đ', '1–2 tháng 950 triệu', '3–6 tháng 600 triệu', '> 6 tháng 250 triệu']);
  assert.equal(await strip.locator('.tile').nth(1).isDisabled(), true);
  assert.deepEqual(await strip.locator('.tile b.red').allInnerTexts(), ['600 triệu', '250 triệu']);
  assert.deepEqual(await strip.locator('.tile b.amber').allInnerTexts(), ['950 triệu']);
  // Đã thu tháng: cùng khuôn với Còn phải thu: số lớn, hai thanh cùng thang tiền, ba số nhỏ (DB-02, DASH-10).
  const month = page.locator('.month-card');
  assert.equal(await month.locator('.m-big').innerText(), '186 triệu');
  assert.deepEqual(await seen(month.locator('.m-tile')), ['Phát sinh 700 triệu', 'Tỷ lệ thu 26,6%', 'Còn lại 2 ngày']);
  assert.equal(await month.locator('a.m-link').getAttribute('href'), '/bang-thu.html');
  assert.deepEqual(await month.locator('.m-bar i').evaluateAll(bars => bars.map(el => el.style.width)), ['26.6%', '100%']);
  assert.deepEqual(await tipLines(month.locator('.m-big')), ['Đã thu tháng 10', '186.000.000 đ']);
  assert.deepEqual(await tipLines(month.locator('.m-tile').first()), ['Phát sinh tháng 10', '700.000.000 đ']);
  // Chip: số khách + tiền quá hạn của mỗi mức; ba chip cộng lại = 4 khách đang nợ; Rủi ro cao = summary của server.
  assert.deepEqual(await seen(page.locator('#chips .rchip')),
    ['Tất cả', 'Rủi ro cao 2 850 triệu', 'Theo dõi 1 950 triệu', 'Không quá hạn 1']);
  // DB-03 (audit 17/12/2026): luật xếp nhóm đọc được bằng chạm hay bàn phím, không phải rê vào từng chip.
  await page.locator('#how').focus();
  // Kiểm thử 18/12/2026 (TQ-5): ba dấu hiệu của Rủi ro cao mỗi cái một dòng.
  assert.deepEqual(await page.locator('#tip > *').allInnerTexts(), ['Cách xếp nhóm', 'Rủi ro cao: đã quá hạn và có ít nhất một dấu hiệu:', '• quá hạn từ 3 tháng',
    '• trên 60 ngày chưa trả', '• trên 90 ngày không đi hàng', 'Theo dõi: có quá hạn, chưa tới mức rủi ro cao', 'Không quá hạn: không có nợ quá hạn']);
  assert.equal(await page.locator('#chips .rchip.all').getAttribute('aria-pressed'), 'true');
  // Bảng: xếp theo tiền quá hạn; quá hạn 0 là "–". KHACH-THANG-02: ô lần trả / chuyến gần nhất ghi "… trước" (quá 90 ngày đếm tháng),
  // null là "chưa có"; ngày cụ thể ở chú thích; chú giải màu hiện sẵn dưới bảng.
  assert.deepEqual(await page.locator('#list .nm').allInnerTexts(), ['Khách C', 'Khách D', 'Khách E', 'Khách A']);
  assert.deepEqual(await page.locator('#list .stt').allInnerTexts(), ['1', '2', '3', '4']);
  assert.deepEqual(await page.locator('#list .num.od').allInnerTexts(), ['950 triệu', '600 triệu', '250 triệu', '0']);
  assert.deepEqual(await page.locator('#list .num.tot').allInnerTexts(), ['1,25 tỷ', '600 triệu', '250 triệu', '380 triệu']);
  assert.deepEqual(await page.locator('#list .days').allInnerTexts(),
    ['27 ngày trước', '3 ngày trước', 'chưa có', '5 tháng trước', '32 tháng trước', 'chưa có', '9 ngày trước', '4 ngày trước']);
  assert.deepEqual(await page.locator('#list .days.bad').allInnerTexts(), ['chưa có', '5 tháng trước', '32 tháng trước', 'chưa có']);
  assert.deepEqual(await tipLines(page.locator('#list .days').first()), ['Trả gần nhất 02/10/2026']);
  assert.deepEqual(await tipLines(page.locator('#list .days').nth(2)), ['Chưa trả lần nào']);
  assert.equal(await page.locator('#days-key').isVisible(), true);
  assert.match(await page.locator('#days-key').innerText(), /vàng quá 30 ngày · đỏ quá 60 ngày chưa trả, quá 90 ngày không có chuyến, hoặc chưa có/);
  assert.deepEqual(await seen(page.locator('#dashboard .dtable thead th')), ['STT', 'Khách', 'Theo hạn trả', 'Quá hạn', 'Còn nợ', 'Trả gần nhất', 'Chuyến gần nhất', '']);
  assert.equal(await page.locator('#list .rdot.r-high').count(), 2);
  assert.deepEqual(await tipLines(page.locator('#list tr').nth(1)), ['Khách D', 'Rủi ro cao — Nợ từ T5/2026 · chưa trả lần nào · ngừng đi hàng',
    'Còn nợ 600.000.000 đ', 'Bấm để mở sổ']);
  // Công nợ theo mặt hàng (DASH-07): nhiều tiền trước, Chưa phân loại cuối; quá hạn 0 là "–"; các dòng cộng = Còn phải thu.
  const band = page.locator('.com-band');
  assert.deepEqual(await band.locator('.com-line .cn').allInnerTexts(), ['Chuối', 'Sầu riêng cảng', 'Chưa phân loại']);
  assert.deepEqual(await band.locator('.com-line .ct').allInnerTexts(), ['1,25 tỷ', '380 triệu', '850 triệu']);
  assert.deepEqual(await band.locator('.com-line .co').allInnerTexts(), ['950 triệu', '0', '850 triệu']);
  assert.deepEqual(await band.locator('.com-line .cc').allTextContents(), ['1 khách', '1 khách', '2 khách']);
  assert.equal(await band.locator('.com-col').count(), 2);
  assert.equal(await band.locator('.com-line[data-com="Sầu riêng cảng"] .cbar i.late').count(), 0);
  assert.deepEqual(await tipLines(band.locator('.com-line').first()), ['Chuối', 'Còn phải thu 1,25 tỷ · 50,4% tổng', 'Quá hạn 950 triệu', '1 khách', 'Bấm để lọc bảng khách']);
  assert.match((await tipLines(band.locator('.com-line').last())).join('\n'), /chưa gán mặt hàng/);
  assert.equal(await page.locator('#com-filter').count(), 0);
  assert.equal(await page.locator('#list-more').innerText(), '');
  assert.equal(await page.locator('#todo-badge').innerText(), '3');
  // 1280×720 (thấy ~1280×560): hai thẻ đầu và ít nhất hai dòng khách cần đòi nằm trong màn, khối mặt hàng ở dưới (DASH-10);
  // không cuộn ngang; nút bấm cao ≥ 40px.
  const layout = await page.evaluate(() => ({ stripBottom: document.querySelector('.strip').getBoundingClientRect().bottom,
    // Dải báo "đang xem thử" chỉ có ở trang test, web thật không có.
    second: document.querySelector('#list tr:nth-child(2)').getBoundingClientRect().bottom - document.querySelector('.page-head').getBoundingClientRect().top,
    small: [...document.querySelectorAll('#refresh-data, .tile, .rchip, .com-line, .m-link, .who a')]
      .filter(el => el.getBoundingClientRect().height < 40).map(el => el.className || el.id) }));
  assert.equal(layout.stripBottom <= 560 && layout.second <= 560 && layout.small.length === 0, true, JSON.stringify(layout));
  assert.equal(await noSideScroll(page), true);
  await page.locator('#customer-search').fill('Khách C');
  assert.equal(await page.locator('#customer-results a').first().getAttribute('href'), '/so-khach-v7-live.html?customer=2');
  await page.locator('#customer-search').fill('');
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await noSideScroll(page), true);
  if (process.env.SHOTS_DIR) {
    fs.mkdirSync(process.env.SHOTS_DIR, { recursive: true });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.screenshot({ path: path.join(process.env.SHOTS_DIR, 'dashboard-v7-quan-ly-no.png'), fullPage: true });
  }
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
    ['Tổng quan', 'Nợ tháng', 'Sổ khách', 'Bảng thu', 'Đối chiếu', 'Lịch sử', 'WeChat']);
}));

test('WEB-CHINH-01: danh sách chưa giá nhiều sổ xếp theo hàng, cuộn dọc, không tràn ngang (25 sổ như hao 25/11)', async () => withDashboard({ role: 'user',
  payload: { ...dashboard, todo: { ...dashboard.todo, missing_price: Array.from({ length: 25 }, (_, i) => ({ customer_id: 100 + i, name: `Sổ thử có tên khá dài số ${i + 1}`, count: 30 - i })) } } }, async page => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.locator('button#missing-price').click();
  const box = await page.locator('#missing-list ul').evaluate(ul => ({ items: ul.children.length, wide: ul.scrollWidth - ul.clientWidth, tall: ul.scrollHeight > ul.clientHeight }));
  assert.equal(box.items, 25);
  assert.ok(box.wide <= 0, `không tràn ngang (${box.wide}px)`);
  assert.equal(box.tall, true, 'dài thì cuộn dọc trong khung');
  assert.equal(await page.locator('#missing-list li').first().locator('span').innerText(), '30 chuyến', 'nhiều chuyến đứng đầu');
}));

test('Tổng quan không có khách đang nợ: không bịa số', async () => withDashboard({
  payload: { ...dashboard, receivable: { total_vnd: '0', customers: 0 }, credit: { total_vnd: '0', customers: 0 }, todo: { missing_price: [], pending_review: [], no_baseline: [], credit: [] } },
  debtPayload: { ...debt, receivable_vnd: '0', customers: [], due_tiers: debt.due_tiers.map(t => ({ ...t, receivable_vnd: '0' })),
    summary: { overdue_vnd: '0', long_overdue_vnd: '0', overdue_customers: 0, high_customers: 0, high_overdue_vnd: '0' },
    this_month: { month: '2026-10-01', charges_vnd: '0', received_vnd: '0' } },
}, async page => {
  await page.locator('.strip .big-money').waitFor();
  assert.match(await page.locator('.owe').innerText(), /0 đ[\s\S]*Chưa có khách đang nợ/);
  assert.deepEqual(await seen(page.locator('.owe-row .pill')), ['0 khách']);
  assert.equal(await page.locator('.tile').count(), 0);
  assert.equal(await page.locator('.m-big').innerText(), '0 đ');
  assert.equal((await seen(page.locator('.m-tile')))[0], 'Phát sinh 0 đ');
  assert.equal(await page.locator('.m-bar i:visible').count(), 0, 'số 0 không vẽ thanh');
  assert.equal(await page.locator('#list-empty').innerText(), 'Không có khách đang nợ.');
  assert.deepEqual(await seen(page.locator('#chips .rchip')),
    ['Tất cả', 'Rủi ro cao 0', 'Theo dõi 0', 'Không quá hạn 0']);
  assert.equal(await page.locator('#todo-badge').isHidden(), true);
}));

test('Làm mới đọc số mới và ghi giờ cập nhật', async () => {
  let amount = '2480000000';
  await withDashboard({ payload: () => ({ ...dashboard, receivable: { ...dashboard.receivable, total_vnd: amount } }) }, async page => {
    await page.locator('.strip .big-money').waitFor();
    amount = '2480000001';
    await page.locator('#refresh-data').click();
    await page.waitForFunction(() => document.querySelector('.big-money')?.dataset.tip.endsWith('2.480.000.001 đ'));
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
  for (const [page, sentence, ready] of [['/dashboard-v7.html', 'Không tải được tổng quan công nợ', '.strip .big-money'],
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

test('chưa có phần quá hạn (API debt lỗi) hay tìm khách lỗi: số tổng vẫn đọc được', async () => {
  await withDashboard({ debtStatus: 503 }, async page => {
    await page.locator('.strip .big-money').waitFor();
    assert.match(await page.locator('.owe').innerText(), /2,48 tỷ[\s\S]*Chưa tải được phần quá hạn/);
    assert.equal(await page.locator('.m-bar').count(), 0);
    assert.match(await page.locator('.month-card').innerText(), /Đã thu tháng 10[\s\S]*Chưa tải được số thu tháng này/);
    assert.equal(await page.locator('#list-empty').innerText(), 'Chưa tải được danh sách khách. Bấm Làm mới để thử lại.');
    assert.equal(await page.locator('#chips').isHidden(), true);
    assert.equal(await page.locator('.com-band').count(), 0);
    assert.equal(await page.locator('#error').isHidden(), true);
  });
  await withDashboard({ customerStatus: 503 }, async page => {
    await page.locator('#list tr').first().waitFor();
    assert.deepEqual(await page.locator('#list .nm').allInnerTexts(), ['Khách C', 'Khách D', 'Khách E', 'Khách A']);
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
  await page.locator('#list .nm').getByText('MAU LOGISTIC', { exact: true }).waitFor();
  assert.equal(await page.locator('#list .nm').first().innerText(), 'KHACH CHUNG TEN · Chuối · sổ 2');
  assert.deepEqual(await page.locator('#list .who a').evaluateAll(links => links.map(link => link.getAttribute('href'))), [
    '/so-khach-v7-live.html?customer=2', '/so-khach-v7-live.html?customer=4',
    '/so-khach-v7-live.html?customer=5', '/so-khach-v7-live.html?customer=1']);
  // Ô chú thích khi focus bằng bàn phím: tên, mức rủi ro — lý do, số đồng còn nợ.
  await page.locator('#list .who a').first().focus();
  const tip = await page.locator('#tip > *').allTextContents();
  assert.deepEqual(tip, ['KHACH CHUNG TEN · Chuối · sổ 2', 'Theo dõi — Nợ T8/2026 quá hạn · có trả 02/10', 'Còn nợ 1.250.000.000 đ', 'Bấm để mở sổ']);
  await page.locator('#customer-search').fill('MAU DU A');
  assert.equal(await page.locator('#customer-results a').innerText(), 'MAU LOGISTIC\nDừa');
  await page.locator('#customer-search').fill('');
  await page.locator('#list tr').nth(1).locator('.num.tot').click();
  await page.waitForURL(/\/so-khach-v7-live\.html\?customer=4$/);
}));

test('lọc tại chỗ: nhóm hạn trả + mức rủi ro + mặt hàng kết hợp, các khối tính lại theo lọc (DASH-08), địa chỉ trang', async () => withDashboard({}, async page => {
  await page.locator('#list tr').first().waitFor();
  const owe = await page.locator('.owe-row').innerText();
  assert.equal(await page.locator('.scope-tag').count(), 0);
  await page.locator('.tile[data-tier="3"]').click();
  assert.deepEqual(await page.locator('#list .nm').allInnerTexts(), ['Khách D']);
  assert.equal(await page.locator('#col-first').innerText(), 'Nợ 3–6 tháng');
  assert.equal(await page.locator('.tile[data-tier="3"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.age-bar .dim').count(), 3);
  // Lọc chéo: dải đầu là chiều hạn trả nên giữ số; chip và khối mặt hàng chỉ còn khách/tiền của nhóm 3–6 tháng.
  assert.equal(await page.locator('.owe-row').innerText(), owe);
  assert.deepEqual((await seen(page.locator('#chips .rchip[data-risk]'))).slice(1), ['Rủi ro cao 1 600 triệu', 'Theo dõi 0', 'Không quá hạn 0']);
  assert.deepEqual(await page.locator('.com-line .ct').allInnerTexts(), ['0', '0', '600 triệu']);
  assert.equal(await page.locator('.com-th span').nth(2).innerText(), 'Nợ 3–6 tháng');
  assert.equal(await page.locator('.owe .scope-tag').innerText(), 'mọi hạn trả');
  assert.equal(await page.locator('.com-head .scope-tag').innerText(), 'Quá hạn 3–6 tháng');
  assert.equal(await page.locator('.month-card .scope-tag').innerText(), 'cả công ty');
  // Focus bàn phím ở lại ô vừa bấm dù khối được vẽ lại.
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.tier), '3');
  assert.equal((await page.locator('#chips .tier-x').innerText()).trim(), '3–6 tháng');
  assert.equal(await page.locator('#chips .tier-x').getAttribute('aria-label'), 'Bỏ lọc Quá hạn 3–6 tháng');
  assert.match(await page.evaluate(() => location.search), /han=3/);
  await page.locator('.age-bar [data-tier="2"]').click();
  assert.deepEqual(await page.locator('#list .nm').allInnerTexts(), ['Khách C']);
  await page.locator('#chips [data-risk="high"]').click();
  assert.equal(await page.locator('#list tr').count(), 0);
  assert.equal(await page.locator('#list-empty').innerText(), 'Không có khách nào khớp bộ lọc.');
  await page.locator('#chips .tier-x').click();
  assert.deepEqual(await page.locator('#list .nm').allInnerTexts(), ['Khách D', 'Khách E']);
  assert.equal(await page.locator('#col-first').innerText(), 'Quá hạn');
  assert.equal(await page.locator('#chips [data-risk="high"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => location.search), '?muc=cao');
  // Rủi ro cao = D 600 + E 250: dải đầu chỉ còn hai khách; chuyến chưa giá và khách trả thừa (số cả công ty) ẩn.
  assert.equal((await page.locator('.owe-row').innerText()).replace(/\s+/g, ' '), '850 triệu 2 khách đang nợ');
  assert.equal(await page.locator('.owe .scope-tag').innerText(), 'Rủi ro cao');
  assert.deepEqual(await page.locator('.tile b').allInnerTexts(), ['0 đ', '0 đ', '0 đ', '600 triệu', '250 triệu']);
  assert.match(await page.locator('.brk .late').innerText(), /850 triệu/);
  assert.deepEqual(await page.locator('.com-line .ct').allInnerTexts(), ['0', '0', '850 triệu']);
  await page.locator('[data-sort="total"]').click();
  assert.equal(await page.locator('th[data-col="total"]').getAttribute('aria-sort'), 'descending');
  assert.match(await page.evaluate(() => location.search), /xep=tong/);
  // Lọc mặt hàng cộng thêm vào mức rủi ro; xếp theo cột ngày: chưa trả / chưa có chuyến coi là lâu nhất.
  await page.locator('.com-line[data-com="Chưa phân loại"]').click();
  assert.deepEqual(await page.locator('#list .nm').allInnerTexts(), ['Khách D', 'Khách E']);
  assert.match(await page.evaluate(() => location.search), /mh=Ch/);
  assert.equal(await page.locator('.com-line[data-com="Chưa phân loại"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.com-line.dim').count(), 2);
  assert.equal(await page.locator('#chips .com-x').innerText(), 'Chưa phân loại');
  assert.equal(await page.locator('.owe .scope-tag').innerText(), 'Chưa phân loại · Rủi ro cao');
  // Chip tính trong mặt hàng đang chọn: Chưa phân loại không có khách Theo dõi hay Không quá hạn.
  assert.deepEqual((await seen(page.locator('#chips .rchip[data-risk]'))).slice(1), ['Rủi ro cao 2 850 triệu', 'Theo dõi 0', 'Không quá hạn 0']);
  await page.locator('[data-sort="pay"]').click();
  assert.deepEqual(await page.locator('#list .nm').allInnerTexts(), ['Khách D', 'Khách E']);
  await page.locator('[data-sort="trip"]').click();
  assert.deepEqual(await page.locator('#list .nm').allInnerTexts(), ['Khách E', 'Khách D']);
  assert.match(await page.evaluate(() => location.search), /xep=di-hang/);
  await page.locator('#chips [data-risk="ok"]').click();
  assert.equal(await page.locator('#list tr').count(), 0);
  await page.locator('#chips .com-x').click();
  assert.deepEqual(await page.locator('#list .nm').allInnerTexts(), ['Khách A']);
  assert.equal(await page.locator('.com-line.dim').count(), 0);
  // Bấm lại dòng đang chọn cũng bỏ lọc.
  await page.locator('.com-line[data-com="Sầu riêng cảng"]').click();
  assert.deepEqual(await page.locator('#list .nm').allInnerTexts(), ['Khách A']);
  await page.locator('.com-line[data-com="Sầu riêng cảng"]').click();
  assert.equal(await page.locator('#chips .com-x').count(), 0);
  await page.locator('#chips .rchip.all').click();
  assert.equal(await page.locator('#list tr').count(), 4);
  assert.equal(await page.evaluate(() => location.search), '?xep=di-hang');
  // Bỏ hết lọc: mọi khối về số cả công ty, không còn nhãn phạm vi.
  assert.equal(await page.locator('.owe-row').innerText(), owe);
  assert.equal(await page.locator('.scope-tag').count(), 0);
  assert.deepEqual(await page.locator('.com-line .ct').allInnerTexts(), ['1,25 tỷ', '380 triệu', '850 triệu']);
  // Chú thích ô hạn trả: tên đủ + tháng nợ, tiền · số khách · %, số đồng.
  await page.locator('.tile[data-tier="4"]').hover();
  assert.deepEqual((await page.locator('#tip > *').allTextContents()).slice(0, 3), ['Quá hạn trên 6 tháng (nợ T2 trở về trước)', '250 triệu · 1 khách · 10,1% còn phải thu', '250.000.000 đ']);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await noSideScroll(page), true);
  assert.equal(await page.locator('#list .stt').first().isVisible(), false, 'điện thoại giữ ba cột Khách · Quá hạn · Còn nợ');
}));

test('link có sẵn ?han=&muc= mở đúng lọc; tham số cũ (ô ma trận, ngăn kéo) bị bỏ qua và xóa khỏi địa chỉ', async () => withDashboard({}, async page => {
  await page.locator('#list tr').first().waitFor();
  assert.equal(await page.locator('.tile[data-tier="3"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#chips [data-risk="high"]').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await page.locator('#list .nm').allInnerTexts(), ['Khách D']);
  await page.locator('#chips [data-risk="high"]').click();
  assert.equal(await page.evaluate(() => location.search), '?han=3');
}, '?han=3&muc=cao&nhom=mx%3Ap1t1&khach=4'));

test('số từng khách lệch tổng server: không lọc tại chỗ, bấm nhóm hạn trả sang Công nợ theo tháng', async () => withDashboard({
  debtPayload: { ...debt, due_tiers: debt.due_tiers.map(t => (t.tier === 'not_due' ? { ...t, receivable_vnd: '680000001' } : t)) },
}, async page => {
  await page.locator('#list tr').first().waitFor();
  assert.equal(await page.locator('#chips [data-risk="high"]').isDisabled(), true);
  assert.equal(await page.locator('.com-band').count(), 0);
  assert.equal(await page.locator('#list-note').innerText(), 'Số từng khách chưa khớp tổng; xem chi tiết ở Công nợ theo tháng.');
  await page.locator('.tile[data-tier="2"]').click();
  await page.waitForURL(/cong-no-theo-thang\.html\?con-no=1&xep=con-no$/);
}, '?han=2'));

test('chip không cộng ra summary của server: khóa lọc tại chỗ, có dòng giải thích', async () => withDashboard({
  debtPayload: { ...debt, summary: { ...debt.summary, high_overdue_vnd: '849999999' } },
}, async page => {
  await page.locator('#list tr').first().waitFor();
  assert.equal(await page.locator('#chips .rchip.all').isDisabled(), true);
  assert.equal(await page.locator('#list-note').isHidden(), false);
}));

test('khách quá hạn âm (dư ở nợ cũ) được trừ đúng vào summary: vẫn lọc tại chỗ, ngoặc Quá hạn ghi phần đã trừ', async () => withDashboard({
  // Khách F: dư 30 triệu ở nợ 3–6 tháng, còn nợ mới 200 triệu; server trừ −30 triệu vào ngoặc Quá hạn.
  debtPayload: { ...debt, receivable_vnd: '2650000000',
    due_tiers: debt.due_tiers.map(t => (t.tier === 'not_due' ? { ...t, receivable_vnd: '880000000' } : t.tier === 'late_3_6' ? { ...t, receivable_vnd: '570000000' } : t)),
    summary: { ...debt.summary, overdue_vnd: '1770000000' },
    customers: [...debt.customers, row(6, 'Khách F', ['200000000', '0', '0', '-30000000', '0'], { risk: 'ok', pay_days: 5, trip_days: 2 })] },
}, async page => {
  await page.locator('#list tr').first().waitFor();
  assert.equal(await page.locator('#list-note').isHidden(), true);
  assert.match(await page.locator('.brk .late').getAttribute('data-tip'), /Đã trừ 1 khách dư ở nợ cũ 30 triệu/);
  // Khối mặt hàng: Chưa phân loại = D 600 + E 250 + F (200 − 30) = 1,02 tỷ; quá hạn 600 + 250 − 30 = 820 triệu.
  assert.equal(await page.locator('.com-line[data-com="Chưa phân loại"] .ct').innerText(), '1,02 tỷ');
  assert.equal(await page.locator('.com-line[data-com="Chưa phân loại"] .co').innerText(), '820 triệu');
  await page.locator('#chips [data-risk="ok"]').click();
  assert.deepEqual(await page.locator('#list .nm').allInnerTexts(), ['Khách A', 'Khách F']);
  assert.deepEqual(await page.locator('#list .num.od').allInnerTexts(), ['0', '−30 triệu']);
}));

test('Thu tháng theo lọc (DASH-08): API có số từng sổ thì thẻ tính lại, kể cả sổ đã hết nợ khi lọc mặt hàng', async () => withDashboard({
  // C (Chuối) 300/80, A (Sầu riêng cảng) 250/50, sổ 9 Chuối đã hết nợ 150/56: cộng = 700/186 như this_month.
  debtPayload: { ...debt, this_month: { ...debt.this_month, customers: [
    { customer_id: 1, commodity: 'Sầu riêng', transport_mode: 'CANG', charges_vnd: '250000000', received_vnd: '50000000' },
    { customer_id: 2, commodity: 'Chuối', transport_mode: null, charges_vnd: '300000000', received_vnd: '80000000' },
    { customer_id: 9, commodity: 'Chuối', transport_mode: null, charges_vnd: '150000000', received_vnd: '56000000' }] } },
}, async page => {
  await page.locator('#list tr').first().waitFor();
  const nums = async () => page.locator('.m-big, .m-tile:first-child b').allInnerTexts();
  assert.deepEqual(await nums(), ['186 triệu', '700 triệu']);
  assert.equal(await page.locator('.month-card .scope-tag').count(), 0);
  await page.locator('.com-line[data-com="Chuối"]').click();
  assert.deepEqual(await nums(), ['136 triệu', '450 triệu']);
  assert.equal(await page.locator('.month-card .scope-tag').innerText(), 'Chuối');
  assert.match(await page.locator('.month-card .scope-tag').getAttribute('data-tip'), /cả sổ đã hết nợ/);
  // Thêm ô 1–2 tháng: chỉ sổ đang nợ có nợ nhóm đó (C), sổ 9 đã hết nợ không còn.
  await page.locator('.tile[data-tier="2"]').click();
  assert.deepEqual(await nums(), ['80 triệu', '300 triệu']);
  assert.equal(await page.locator('.month-card .scope-tag').innerText(), 'Chuối · Quá hạn 1–2 tháng');
  await page.locator('#chips .com-x').click();
  await page.locator('#chips .tier-x').click();
  // Rủi ro cao (D, E) không có thu/phát sinh tháng này.
  await page.locator('#chips [data-risk="high"]').click();
  assert.deepEqual(await nums(), ['0 đ', '0 đ']);
  await page.locator('#chips [data-risk="high"]').click();
  assert.deepEqual(await nums(), ['186 triệu', '700 triệu']);
}));

test('link cũ ?nhom=com: mở lọc mặt hàng, ?xem= cũ bị xóa khỏi địa chỉ', async () => withDashboard({}, async page => {
  await page.locator('#list tr').first().waitFor();
  assert.equal(await page.locator('.com-line[data-com="Chuối"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#chips .com-x').innerText(), 'Chuối');
  assert.equal(await page.locator('#list tr').count(), 1);
  await page.locator('[data-sort="total"]').click();
  assert.doesNotMatch(await page.evaluate(() => location.search), /xem=|nhom=/);
}, '?nhom=com%3AChu%E1%BB%91i&xem=pay'));

test('hơn 10 khách: hiện 10 dòng, nút "Hiện cả N khách" mở hết tại chỗ', async () => withDashboard({
  debtPayload: { ...debt, customers: [...debt.customers, ...Array.from({ length: 8 }, (_, i) => row(20 + i, `Khách N${i}`, ['10000000', '0', '0', '0', '0'], { risk: 'ok', pay_days: 3, trip_days: 3 }))] },
}, async page => {
  await page.locator('#list tr').first().waitFor();
  assert.equal(await page.locator('#list tr').count(), 10);
  const more = page.locator('#list-more button');
  assert.equal(await more.innerText(), 'Hiện cả 12 khách');
  assert.ok((await more.boundingBox()).height >= 40);
  await more.click();
  assert.equal(await page.locator('#list tr').count(), 12);
  assert.equal(await page.locator('#list tr').last().locator('.stt').innerText(), '12');
  assert.equal(await page.locator('#list-more').innerText(), '');
}));

test('đầu tháng: còn 28 ngày, tháng chưa phát sinh không có tỉ lệ', async () => withDashboard({
  debtPayload: { ...debt, as_of: '2026-11-02', month: '2026-11-01', this_month: { month: '2026-11-01', charges_vnd: '0', received_vnd: '0' } },
}, async page => {
  await page.locator('.m-tile').first().waitFor();
  assert.equal(await page.locator('.month-card h2').innerText(), 'Đã thu tháng 11');
  assert.deepEqual(await seen(page.locator('.m-tile')), ['Phát sinh 0 đ', 'Tỷ lệ thu —', 'Còn lại 28 ngày']);
  assert.deepEqual(await tipLines(page.locator('.m-tile').nth(1)), ['Chưa có phát sinh']);
  assert.equal(await page.locator('.tile[data-tier="1"] .tl').innerText(), 'Hạn 30/11');
}));

test('PRESENCE-01: chấm màu cạnh khách đang có người mở sổ, vòng tròn người online', async () => withDashboard({ people: [
  { id: 'p1', name: 'Lan', color: 0, page: 'so-khach', customer_id: 1, month: '2026-10', cell: null, pointer: null },
  { id: 'p2', name: 'Tuấn', color: 3, page: 'so-khach', customer_id: 2, month: '2026-09', cell: null, pointer: null },
] }, async page => {
  await page.locator('#list a[href$="customer=1"] .presence-dot').waitFor();
  assert.equal(await page.locator('#list a[href$="customer=1"] .presence-dot').getAttribute('aria-label'), 'Lan đang mở sổ này');
  const labels = await page.locator('.presence-avatar').evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')));
  assert.deepEqual(labels, ['Lan · đang mở sổ Khách A, tháng 10/2026', 'Tuấn · đang mở sổ Khách C, tháng 9/2026']);
}));

// Đo 12/11/2026 trên hao ở 390px: thanh đầu trang cao cố định 53px, hàng người online xuống dòng đè lên chữ bên dưới; dải
// menu 64px ăn 1/5 bề ngang. Điện thoại: chỉ còn nút ☰, thanh đầu trang cao theo nội dung, bấm ☰ bung đủ menu.
test('điện thoại 390px: menu thu về nút ☰, năm người online nằm trong thanh đầu trang', async () => withDashboard({ people: ['Lan', 'Tuấn', 'Hà', 'Minh', 'Phúc']
  .map((name, i) => ({ id: `p${i}`, name, color: i, page: 'tong-quan', customer_id: null, month: null, cell: null, pointer: null })) }, async page => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.strip .big-money').waitFor();
  await page.waitForFunction(() => document.querySelectorAll('.presence-avatar').length === 5);
  const box = selector => page.locator(selector).first().evaluate(el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width }; });
  const [head, bar, h1, main, toggle, pick] = await Promise.all(['.page-head.topbar', '.presence', '.page-head.topbar h1', 'main', '#nav-toggle', '.month-pick'].map(box));
  assert.ok(bar.bottom <= head.bottom && h1.left + 40 >= toggle.right, JSON.stringify({ head, bar, h1, toggle }));   // tên trang lùi 40px cho nút ☰
  // AUDIT-UX-1217: ba ảnh tròn và "+2" đứng cùng hàng với ô chọn tháng, không chiếm riêng một hàng.
  assert.ok(pick.right <= bar.left && bar.top >= pick.top && bar.bottom <= pick.bottom, JSON.stringify({ pick, bar }));
  assert.equal(await page.locator('.presence-avatar:visible').count(), 3);
  assert.equal(await page.locator('.presence-more').innerText(), '+2');
  assert.equal(main.left, 0);
  assert.equal(await page.locator('.app-nav nav').isVisible(), false);
  assert.equal(await noSideScroll(page), true);
  // DIEN-THOAI-SEP-01: bảng khách chỉ Khách · Quá hạn · Còn nợ, số nằm trong màn (không phải vuốt ngang trong khung bảng);
  // ba viên số cạnh Còn phải thu ghi chữ ngay.
  await page.locator('#list tr').first().waitFor();
  const table = await page.evaluate(() => {
    const shown = el => getComputedStyle(el).display !== 'none';
    const row = document.querySelector('#list tr');
    return { cells: [...row.cells].filter(shown).map(td => td.className.split(' ')[0]), inside: row.querySelector('.tot').getBoundingClientRect().right <= innerWidth,
      wrap: document.querySelector('.tbl-wrap').scrollWidth <= document.querySelector('.tbl-wrap').clientWidth };
  });
  assert.deepEqual(table, { cells: ['who', 'num', 'num'], inside: true, wrap: true });
  assert.match((await page.locator('.owe-row .pill').first().innerText()).replace(/\s+/g, ' ').trim(), /^\d+ khách đang nợ$/);
  await page.locator('#nav-toggle').click();
  assert.equal(await page.locator('.app-nav nav a').evaluateAll(links => links.filter(a => a.getBoundingClientRect().width > 0).length), 9);   // QUYEN-02, thêm Doanh thu (DOANH-THU-01), Lịch sử (LICH-SU-GHI-SO-01), WeChat (WECHAT-BOT-01)
  await page.setViewportSize({ width: 1280, height: 720 });
  assert.equal(await page.locator('.dtable td.bar').first().isVisible(), true, 'màn rộng vẫn có thanh hạn trả');
  // Menu đang bung từ điện thoại, kéo rộng quá 760px: màn máy tính không có ☰ (như Sổ khách, SO-GON-08 mục 16), menu về dải 76px.
  assert.equal(await page.locator('#nav-toggle').isVisible(), false, 'màn máy tính không có nút ☰');
  assert.deepEqual(await Promise.all([box('aside.app-nav'), box('main')]).then(([nav, m]) => [nav.width, m.left]), [76, 76]);
  // MENU-NHAN-NGAN-01: nhãn một dòng, tên đủ ở title; ô tối thiểu 48px; mục đang mở có vạch 3px sát mép trái dải.
  const menu = await page.locator('.app-nav nav a').evaluateAll(links => links.map(a => ({ text: a.innerText.split('\n')[0], title: a.title,
    h: a.getBoundingClientRect().height })));
  assert.deepEqual(menu.filter(item => item.title).map(item => [item.text, item.title]), [['Nợ tháng', 'Công nợ theo tháng'], ['Đối chiếu', 'Đối chiếu chuyến'], ['Doanh thu', 'Doanh thu cả năm'], ['WeChat', 'Bot WeChat']]);
  assert.ok(menu.every(item => item.h >= 48), JSON.stringify(menu));
  assert.deepEqual(await page.locator('.app-nav nav a.active').evaluate(a => {
    const bar = getComputedStyle(a, '::before');
    return { w: bar.width, left: a.getBoundingClientRect().left + parseFloat(bar.left), nen: bar.backgroundColor };
  }), { w: '3px', left: 0, nen: 'rgb(109, 167, 236)' });
}));

// Người dùng 17/12/2026 xem bản điện thoại cũ: "lộn xộn". Mỗi khối là nhãn trái, số phải; đang lọc gì nói một chỗ, bấm là bỏ.
test('AUDIT-UX-1217: điện thoại: mọi số của thẻ Còn phải thu cùng một mép phải, dải đang lọc ghim trên cùng, bấm ✕ thì bỏ lọc; màn rộng không có dải', async () => withDashboard({}, async page => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#list tr').first().waitFor();
  for (const key of ['in', 'late']) await page.locator(`.brk-more[data-fold="${key}"]`).click();
  for (const width of [360, 390, 414]) {
    await page.setViewportSize({ width, height: 844 });
    const rights = await page.locator('.brk > div strong, .tile b').evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().right)));
    assert.equal(rights.length, 7);
    assert.equal(new Set(rights).size, 1, `${width}px: ${rights}`);
    const lines = await page.locator('.rchip:visible').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().height));
    assert.ok(lines.every(height => height <= 45), `${width}px, chip một dòng: ${lines}`);   // viên lọc chung cao 44px trên điện thoại
    assert.equal(await noSideScroll(page), true);
  }
  const strip = page.locator('.dt-filters');
  assert.equal(await strip.isVisible(), false, 'chưa lọc thì không có dải');
  await page.locator('.tile[data-tier="3"]').click();
  await page.locator('#chips [data-risk="high"]').click();
  assert.deepEqual(await strip.locator('button').allInnerTexts(), ['Rủi ro cao', 'Quá hạn 3–6 tháng', 'Bỏ hết']);
  assert.equal(await page.locator('.scope-tag:visible, .rchip.tier-x:visible').count(), 0, 'phạm vi không nhắc lại ở từng khối');
  await page.evaluate(() => scrollTo(0, 600));
  assert.equal(await strip.evaluate(node => node.getBoundingClientRect().top), 0);
  // Kiểm thử 18/12/2026 (TQ-2): ba lọc ở 360px thì dải xuống dòng, viên nào cũng thấy đủ tên và dấu ✕, không phải kéo ngang.
  const com = page.locator('.com-line:not(.none)').first(), comName = await com.getAttribute('data-com');
  await com.click();
  await page.setViewportSize({ width: 360, height: 844 });
  assert.deepEqual(await strip.locator('button').allInnerTexts(), [comName, 'Rủi ro cao', 'Quá hạn 3–6 tháng', 'Bỏ hết']);
  assert.deepEqual(await strip.evaluate(node => {
    const edge = node.getBoundingClientRect();
    return { wide: node.scrollWidth - node.clientWidth, out: [...node.children].filter(el => el.getBoundingClientRect().right > edge.right - 15.5).map(el => el.textContent) };
  }), { wide: 0, out: [] });
  await strip.getByRole('button', { name: `Bỏ lọc ${comName}` }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await strip.getByRole('button', { name: 'Bỏ lọc Rủi ro cao' }).click();
  assert.deepEqual(await strip.locator('button').allInnerTexts(), ['Quá hạn 3–6 tháng']);
  assert.equal(await page.evaluate(() => location.search), '?han=3');
  await page.setViewportSize({ width: 1280, height: 720 });
  assert.equal(await strip.isVisible(), false);
  await page.setViewportSize({ width: 390, height: 844 });
  await strip.getByRole('button', { name: 'Bỏ lọc Quá hạn 3–6 tháng' }).click();
  assert.equal(await page.evaluate(() => location.search), '');
  assert.equal(await strip.isVisible(), false);
}));

// DASH-10 (18/12/2026): màn rộng một lưới chung, điện thoại đưa khách cần đòi lên ngay sau Còn phải thu.
test('DASH-10: hai hàng khối chung mép trái, vạch chia và mép phải với thanh đầu trang; từ 1600px mặt hàng đứng cạnh bảng khách, đầu cột và dòng ngang nhau', async () => withDashboard({}, async page => {
  await page.locator('#list tr').first().waitFor();
  const boxes = () => page.evaluate(() => {
    const box = selector => { const { left, right, top, bottom } = document.querySelector(selector).getBoundingClientRect(); return { left, right, top, bottom }; };
    return { owe: box('.owe'), month: box('.month-card'), list: box('.debtors'), com: box('.com-band'), bar: box('#refresh-data'), title: box('.page-head h1'),
      heads: [box('.dtable thead tr').bottom, box('.com-th').bottom], rows: [box('#list tr').bottom, box('.com-line').bottom] };
  });
  const same = (a, b, note) => assert.ok(Math.abs(a - b) <= 1, `${note}: ${a} và ${b}`);
  for (const width of [1101, 1280, 1536, 1600, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const b = await boxes();
    same(b.owe.left, b.title.left, `${width}px mép trái`); same(b.month.right, b.bar.right, `${width}px mép phải`);
    same(b.owe.top, b.month.top, `${width}px hai thẻ đầu ngang nhau`); same(b.owe.bottom, b.month.bottom, `${width}px hai thẻ đầu cao bằng nhau`);
    if (width >= 1600) {
      same(b.list.right, b.owe.right, `${width}px vạch chia`); same(b.com.left, b.month.left, `${width}px vạch chia`);
      same(b.com.right, b.month.right, `${width}px mép phải hàng dưới`); same(b.com.top, b.list.top, `${width}px hàng dưới`);
      same(...b.heads, `${width}px đầu cột`); same(...b.rows, `${width}px dòng đầu`);
    } else {
      same(b.list.left, b.owe.left, `${width}px`); same(b.list.right, b.month.right, `${width}px`);
      assert.ok(b.com.top > b.list.bottom, `${width}px: mặt hàng dưới bảng khách`);
    }
    assert.equal(await noSideScroll(page), true, `${width}px`);
  }
  // Đang lọc: dòng tổng chen vào giữa chip và bảng cao đúng một dòng, đầu cột bảng khách ngang dòng đầu của mặt hàng.
  await page.locator('#chips [data-risk="watch"]').click();
  const filtered = await boxes();
  same(filtered.heads[0], filtered.rows[1], 'đang lọc');
  await page.locator('#chips .rchip.all').click();
  await page.setViewportSize({ width: 390, height: 844 });
  const phone = await boxes();
  assert.ok(phone.owe.bottom < phone.list.top && phone.list.bottom < phone.month.top && phone.month.bottom < phone.com.top, JSON.stringify(phone));
  assert.equal(await page.locator('.m-bars').isVisible(), false);
}));

test('DASH-10: điện thoại gập nhóm hạn trả dưới Trong hạn, Quá hạn; chạm cả hàng hoặc phím Enter thì mở; nhóm đang lọc luôn hiện', async () => withDashboard({}, async page => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#list tr').first().waitFor();
  const shown = () => page.locator('.tile:visible').evaluateAll(nodes => nodes.map(node => node.dataset.tier));
  const late = page.locator('.brk-more[data-fold="late"]');
  assert.deepEqual(await shown(), []);
  assert.equal(await late.getAttribute('aria-expanded'), 'false');
  assert.equal(await late.getAttribute('aria-label'), 'Các nhóm quá hạn');
  // Chạm vào con số bên phải cũng mở: cả hàng là một nút, không bật chú thích che mất các nhóm vừa mở.
  const row = await page.locator('.brk > .late').boundingBox();
  assert.ok(row.height >= 40, `hàng cao ${row.height}px`);
  await page.mouse.click(row.x + row.width - 10, row.y + row.height / 2);
  assert.deepEqual(await shown(), ['2', '3', '4']);
  assert.equal(await page.locator('#tip').isVisible(), false);
  // Lọc rồi gập: nhóm đang lọc vẫn hiện, vẽ lại không làm đóng hay mở sai.
  await page.locator('.tile[data-tier="3"]').click();
  assert.deepEqual(await shown(), ['2', '3', '4']);
  await late.focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.fold), 'late');
  assert.deepEqual(await shown(), ['3']);
  // Màn rộng luôn hiện đủ năm nhóm, không có nút gập.
  await page.setViewportSize({ width: 1280, height: 720 });
  assert.deepEqual(await shown(), ['0', '1', '2', '3', '4']);
  assert.equal(await page.locator('.brk-more:visible').count(), 0);
}));

// Thấy 18/11/2026 (ca thử nút Tải cả sổ): cả sổ chỉ 350.000 đ, toàn bộ còn trong hạn. Vạch Trong hạn rộng 100% cộng khối
// Quá hạn tối thiểu 9.5em vượt bề ngang dải đầu, cả trang cuộn ngang ở 390px. Dữ liệu cũ toàn số tỷ nên không lộ.
test('dải đầu toàn trong hạn, số nhỏ: khối Quá hạn nằm trong dải, không cuộn ngang ở 390px và 1280px', async () => withDashboard({
  payload: { ...dashboard, receivable: { total_vnd: '350000', customers: 1 } },
  debtPayload: { ...debt, receivable_vnd: '350000', customers: [],
    due_tiers: debt.due_tiers.map(t => ({ ...t, receivable_vnd: t.tier === 'not_due' ? '350000' : '0' })),
    summary: { overdue_vnd: '0', long_overdue_vnd: '0', overdue_customers: 0, high_customers: 0, high_overdue_vnd: '0' } },
}, async page => {
  await page.locator('.brk .late').waitFor();
  const fits = () => page.evaluate(() => {
    const box = el => el.getBoundingClientRect();
    const brk = box(document.querySelector(innerWidth <= 760 ? '.owe' : '.brk'));   // điện thoại: hai mức là hai dòng của thẻ
    const parts = [...document.querySelectorAll('.brk > div, .brk strong')].map(box);
    return { inside: parts.every(r => r.left >= brk.left - 0.5 && r.right <= brk.right + 0.5), page: document.documentElement.scrollWidth <= innerWidth };
  });
  assert.deepEqual(await seen(page.locator('.brk > div')), ['Trong hạn 350.000 đ', 'Quá hạn 0 đ']);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 720 });
    assert.deepEqual(await fits(), { inside: true, page: true }, `bề ngang ${width}px`);
  }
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

// KHACH-MOI-01: API có mốc new_* thì có ô "Khách mới cần để ý" cạnh chip mức rủi ro và nhãn "Mới" sau tên; API cũ thì không.
const freshDebt = { ...debt, as_of: '2026-11-19', rule: { ...rule, new_days: 90, new_no_pay_days: 30, new_unpaid_days: 45 },
  customers: debt.customers.map(item => (item.customer_id === 2
    ? { ...item, is_new: true, first_trip_day: '2026-09-10', first_trip_exact: true, new_flag: 'slow', oldest_unpaid_trip_day: '2026-10-02' }
    : item.customer_id === 1 ? { ...item, is_new: true, first_trip_day: '2026-10-20', first_trip_exact: true, new_flag: null, oldest_unpaid_trip_day: null }
      : { ...item, is_new: false, first_trip_day: '2025-01-05', first_trip_exact: true, new_flag: null, oldest_unpaid_trip_day: null })) };

test('KHACH-MOI-01: ô Khách mới lọc mọi sổ mới (sổ cần để ý lên đầu), nhãn Mới sau tên, ?moi=1 giữ lọc', async () => withDashboard({ debtPayload: freshDebt }, async page => {
  const chip = page.locator('#chips .r-new');
  await chip.waitFor();
  assert.deepEqual(await seen(chip), ['Khách mới 2 1 cần để ý']);
  assert.equal(await chip.isDisabled(), false);
  const tip = await tipLines(chip);
  assert.equal(tip[0], 'Khách mới: 2 khách, 1 cần để ý');
  assert.ok(tip.includes('Khách mới: sổ có chuyến đầu trong 90 ngày'));
  assert.match(tip.join(' | '), /Cần để ý: 30 ngày chưa trả lần nào, hoặc có chuyến quá 45 ngày chưa trả đủ/);
  assert.deepEqual(await seen(page.locator('#list .new-tag')), ['Mới', 'Mới']);
  assert.equal(await page.locator('#list tr[data-id="2"] .new-tag.warn').count(), 1);
  assert.equal(await page.locator('#list tr[data-id="1"] .new-tag.warn').count(), 0);
  assert.ok((await tipLines(page.locator('#list tr[data-id="2"]'))).includes('Mới: Chuyến 02/10 chưa trả đủ · 48 ngày'));
  await chip.click();
  assert.equal(await page.locator('#chips .r-new').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await page.locator('#list tr').evaluateAll(rows => rows.map(r => r.dataset.id)), ['2', '1']);
  await page.locator('[data-sort="trip"]').click();
  assert.deepEqual(await page.locator('#list tr').evaluateAll(rows => rows.map(r => r.dataset.id)), ['2', '1'], 'sổ cần để ý vẫn đầu khi xếp cột khác');
  assert.match(await page.evaluate(() => location.search), /moi=1/);
  assert.match(await page.locator('#h-owe .scope-tag').innerText(), /Khách mới/);
  await page.reload();
  await page.locator('#chips .r-new[aria-pressed="true"]').waitFor();
  assert.equal(await page.locator('#list tr').count(), 2);
  await page.locator('#chips .r-new').click();
  assert.equal(await page.locator('#list tr').count(), 4);
  assert.doesNotMatch(await page.evaluate(() => location.search), /moi=/);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'no horizontal scroll at 390px');
}));

test('KHACH-MOI-01: API cũ chưa có mốc new_* thì không có ô khách mới, không nhãn Mới', async () => withDashboard({}, async page => {
  await page.locator('#chips .rchip.all').waitFor();
  assert.equal(await page.locator('#chips .r-new').count(), 0);
  assert.equal(await page.locator('#list .new-tag').count(), 0);
}, '?moi=1'));

// KHACH-THANG-01 (tháng lọc cả trang): số dashboard giả ở tháng 10/2026; tháng 9 có Khách C (đang nợ) và sổ 9 đã hết nợ.
// KHACH-THANG-02: mỗi dòng có nợ đầu tháng và còn nợ cuối tháng (đầu + phát sinh − đã thu = cuối). Khách C cuối tháng 9 nợ 1,25 tỷ;
// sổ 9 đầu tháng nợ 200 triệu, trả hết trong tháng.
const monthRow = (id, prior, charges, received, end, outstanding) => ({ customer_id: id, prior_months_vnd: prior, charges_vnd: charges,
  received_vnd: received, end_of_month_vnd: end, outstanding_vnd: outstanding });
const monthBody = month => (month === '2026-09-01'
  ? { month, charges_vnd: '500000000', received_vnd: '680000000', outstanding_vnd: '20000000',
    customers: [monthRow(2, '1230000000', '320000000', '300000000', '1250000000', '20000000'), monthRow(9, '200000000', '180000000', '380000000', '0', '0')] }
  : MONTH_EMPTY(month));
const monthCustomersList = [{ id: 1, name: 'Khách A' }, { id: 2, name: 'Khách C', commodity: 'Chuối' }, { id: 9, name: 'Khách P', commodity: 'Chuối' }];

test('KHACH-THANG-01: bộ chọn tháng ở thanh đầu lọc cả trang; chọn thẳng trong bảng tháng, ‹ ›, ×, Esc; lọc chồng mức rủi ro; ?thang=', async () => {
  const asked = [];
  await withDashboard({ monthCustomers: monthBody, customers: monthCustomersList, asked }, async page => {
    const card = page.locator('.month-card');
    await page.locator('#list tr').first().waitFor();
    const pick = page.locator('#month-pick');
    assert.equal(await card.locator('h2').innerText(), 'Đã thu tháng 10');
    assert.equal(await card.locator('button').count(), 0, 'thẻ Đã thu không còn nút ‹ ›');
    assert.equal(await page.locator('#khach-thang').count(), 0, 'không còn khối riêng cuối trang');
    // Nút có chữ, nằm trên thanh đầu trang, trong khung nhìn đầu tiên.
    assert.equal(await pick.locator('.mp-main').innerText(), 'Tất cả tháng');
    assert.ok((await pick.locator('.mp-main').boundingBox()).y < 60, 'bộ chọn ở thanh đầu');
    assert.equal(await pick.locator('[data-step="1"]').isDisabled(), true, 'không sang tháng sau tháng hiện tại');

    // Mở bảng tháng: tháng sau tháng hiện tại tắt; Esc đóng và trả tiêu điểm về nút.
    await pick.locator('.mp-main').click();
    assert.equal(await pick.locator('.mp-pop').isVisible(), true);
    assert.equal(await pick.locator('.mp-cell[data-pick="2026-11"]').isDisabled(), true);
    await page.keyboard.press('Escape');
    assert.equal(await pick.locator('.mp-pop').count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('mp-main')), true);
    await pick.locator('.mp-main').click();
    if (process.env.SHOTS_DIR) {
      fs.mkdirSync(process.env.SHOTS_DIR, { recursive: true });
      await page.screenshot({ path: path.join(process.env.SHOTS_DIR, 'tong-quan-chon-thang-mo.png') });
    }
    await pick.locator('.mp-cell[data-pick="2026-09"]').click();
    await page.waitForFunction(() => document.querySelectorAll('#list tr').length === 2);
    assert.ok(asked.includes('/api/v7/month-customers?month=2026-09-01'), JSON.stringify(asked));
    assert.equal(new URL(page.url()).searchParams.get('thang'), '2026-09');
    assert.match(await card.locator('h2').innerText(), /^Đã thu tháng 9/);
    assert.equal(await pick.locator('.mp-main .mp-long').innerText(), 'Tháng 9/2026');
    assert.equal(await pick.locator('.mp.on').count(), 1, 'đang lọc: nút tô màu nhấn');
    assert.deepEqual(await seen(card.locator('.m-big, .m-tile:first-child b')), ['680 triệu', '500 triệu']);
    // KHACH-THANG-02: bảng lọc tháng là sổ tháng, không kèm số hôm nay (quá hạn, còn nợ, lần trả, chuyến); tiêu đề nói tháng nào.
    assert.deepEqual(await seen(page.locator('#dashboard .dtable thead th')),
      ['STT', 'Khách', 'Nợ đầu tháng', '+ Phát sinh', '− Đã thu', '= Còn nợ cuối tháng', '']);
    assert.equal(await page.locator('#h-list').innerText(), 'Khách tháng 9/2026');
    assert.equal(await page.locator('#days-key').isVisible(), false);
    // Xếp phát sinh nhiều trước; sổ đã hết nợ vẫn có dòng; còn nợ cuối tháng 0 là "–".
    assert.deepEqual(await seen(page.locator('#list tr')), ['1 Khách C 1,23 tỷ 320 triệu 300 triệu 1,25 tỷ', '2 Khách P 200 triệu 180 triệu 380 triệu 0']);
    assert.deepEqual(await tipLines(page.locator('#list tr').first().locator('td.m-end')), ['Còn nợ cuối tháng', '1.250.000.000 đ']);
    assert.match(await page.locator('th[data-col="end"] button').getAttribute('data-tip'), /^Còn nợ cuối tháng T9\/2026\nNợ đầu tháng \+ Phát sinh − Đã thu\n/);
    assert.equal(await page.locator('#list tr td.who a').first().getAttribute('href'), '/so-khach-v7-live.html?customer=2&month=2026-09');
    // Bốn cột tiền của tháng bấm để xếp: đã thu nhiều trước thì sổ 9 lên đầu; ?xep= giữ trên địa chỉ.
    await page.locator('th[data-col="received"] button').click();
    assert.deepEqual(await seen(page.locator('#list tr .nm')), ['Khách P', 'Khách C']);
    assert.equal(await page.locator('th[data-col="received"]').getAttribute('aria-sort'), 'descending');
    assert.equal(new URL(page.url()).searchParams.get('xep'), 'da-thu');
    // Dải đầu chỉ tính sổ đang nợ có số trong tháng 9 (Khách C); chip bỏ lọc tháng cùng hàng chip.
    assert.equal(await page.locator('.big-money').innerText(), '1,25 tỷ');
    assert.equal(await page.locator('#chips [data-clear="month"]').innerText(), 'T9/2026');
    assert.match(await page.locator('#h-owe').innerText(), /T9\/2026/);

    // Lọc chồng: Rủi ro cao không có sổ nào của tháng 9; Theo dõi còn Khách C (sổ hết nợ không có mức rủi ro).
    await page.locator('#chips [data-risk="high"]').click();
    assert.equal(await page.locator('#list tr').count(), 0);
    assert.equal(await page.locator('#list-empty').innerText(), 'Không có khách nào khớp bộ lọc.');
    await page.locator('#chips [data-risk="watch"]').click();
    assert.deepEqual(await seen(page.locator('#list tr .nm')), ['Khách C']);
    await page.locator('#chips [data-risk=""]').click();
    assert.equal(await noSideScroll(page), true);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await noSideScroll(page), true, 'điện thoại không cuộn ngang');
    // KHACH-THANG-02: điện thoại bỏ cột Nợ đầu tháng để Còn nợ cuối tháng nằm trong màn, không cuộn ngang trong bảng.
    assert.equal(await page.locator('th[data-col="prior"]').isVisible(), false);
    const end = await page.locator('th[data-col="end"]').boundingBox();
    assert.ok(end.x + end.width <= 390, `cột Còn nợ cuối tháng trong màn: ${JSON.stringify(end)}`);
    if (process.env.SHOTS_DIR) await page.locator('.debtors').screenshot({ path: path.join(process.env.SHOTS_DIR, 'tong-quan-loc-thang-dien-thoai.png') });
    await page.setViewportSize({ width: 1280, height: 720 });
    if (process.env.SHOTS_DIR) {
      fs.mkdirSync(process.env.SHOTS_DIR, { recursive: true });
      await page.screenshot({ path: path.join(process.env.SHOTS_DIR, 'tong-quan-loc-thang.png'), fullPage: true });
    }

    // ‹ › lùi/tiến một tháng ngay trên thanh đầu.
    await pick.locator('[data-step="-1"]').click();
    assert.equal(new URL(page.url()).searchParams.get('thang'), '2026-08');
    await pick.locator('[data-step="1"]').click();
    await page.waitForFunction(() => document.querySelectorAll('#list tr').length === 2);
    // Bỏ lọc bằng × trên thanh đầu: về bảng nợ như cũ, địa chỉ không còn ?thang=.
    await pick.locator('.mp-clear').click();
    assert.equal(await page.locator('#list tr').count(), 4);
    assert.equal(new URL(page.url()).searchParams.get('thang'), null);
    assert.deepEqual(await seen(page.locator('#dashboard .dtable thead th')), ['STT', 'Khách', 'Theo hạn trả', 'Quá hạn', 'Còn nợ', 'Trả gần nhất', 'Chuyến gần nhất', '']);

    // Mở link có sẵn ?thang=: lọc ngay tháng đó; bấm chỗ khác trên dòng mở sổ tháng đó.
    await page.goto(`${new URL(page.url()).origin}/dashboard-v7.html?thang=2026-09`);
    await page.waitForFunction(() => document.querySelectorAll('#list tr').length === 2);
    await page.locator('#list tr').nth(1).locator('td.m-chg').click();
    await page.waitForURL(/so-khach-v7-live\.html\?customer=9&month=2026-09/);
  });
});

test('KHACH-THANG-01: lỗi tải số của tháng thì thẻ và bảng báo câu tiếng Việt, Thử lại tải lại', async () => {
  let fail = true;
  await withDashboard({ monthCustomers: month => (fail ? 'drop' : monthBody(month)), customers: monthCustomersList }, async page => {
    await page.locator('#list tr').first().waitFor();
    await page.locator('#month-pick .mp-main').click();
    await page.locator('#month-pick .mp-cell[data-pick="2026-09"]').click();
    const retry = page.locator('.month-card [data-month-retry]');
    await retry.waitFor();
    assert.doesNotMatch(await page.locator('.month-card').innerText(), /fetch|Failed/i);
    assert.equal(await page.locator('#list tr').count(), 0);
    fail = false;
    await retry.click();
    await page.waitForFunction(() => document.querySelectorAll('#list tr').length === 2);
  });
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

test('AUDIT-UX-1217: đang lọc ở Tổng quan thì nút Nợ tháng mang đúng các khách đang hiện và tên bộ lọc', async () => withDashboard({}, async page => {
  await page.locator('#list tr').first().waitFor();
  assert.equal(await page.locator('#to-matrix').getAttribute('href'), '/cong-no-theo-thang.html?con-no=1&xep=con-no');
  await page.locator('#chips [data-risk="high"]').click();
  const ids = await page.locator('#list tr').evaluateAll(rows => rows.map(row => row.dataset.id));
  const link = new URL(await page.locator('#to-matrix').getAttribute('href'), page.url());
  assert.deepEqual([link.searchParams.get('ds').split(',').sort(), link.searchParams.get('nhom'), link.searchParams.get('xep')], [ids.sort(), 'Rủi ro cao', 'con-no']);
}));
