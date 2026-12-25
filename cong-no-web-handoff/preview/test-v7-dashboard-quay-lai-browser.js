// UX-01 (specs/v7-tong-quan-ra-soat-17-12.md phần B): quay lại từ sổ khách thì Tổng quan về đúng dòng vừa xem.
// Đi bằng thao tác thật: mở hết danh sách, cuộn, bấm dòng, nút Quay lại của trình duyệt. Trang sổ khách là một trang trắng.
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { launchShared, test } = require('./shared-browser.js');

// 30 khách giả, tiền giảm dần theo mã sổ nên thứ tự mặc định là 1…30: 1–14 Chuối nợ T5 (quá hạn 3–6 tháng), 15–22 Dừa nợ T8 (quá hạn
// 1–2 tháng), 23–30 Chuối nợ T10 (chưa đến hạn). Lúc mới mở bảng có 18 dòng (giữ 80% nợ quá hạn), 4 khách khác và 8 khách không quá hạn gập lại.
const khach = (id, change = {}) => {
  const [risk, tier, commodity] = id <= 14 ? ['high', 3, 'Chuối'] : id <= 22 ? ['watch', 2, 'Dừa'] : ['ok', 0, 'Chuối'];
  return { id, name: `Khách ${String(id).padStart(2, '0')}`, risk, tier, commodity, money: BigInt(100 - id) * 1000000n, payDays: 70 + (id * 11) % 29, ...change };
};
const DANH_SACH = Array.from({ length: 30 }, (_, i) => khach(i + 1));
const sum = values => values.reduce((total, value) => total + value, 0n);

function debtBody(list) {
  const part = keep => String(sum(list.filter(keep).map(item => item.money)));
  return { as_of: '2026-10-29', month: '2026-10-01', rule: { due_after_months: 1, long_overdue_months: 3, no_pay_days: 60, no_trip_days: 90, active_trip_days: 30 },
    receivable_vnd: part(() => true),
    due_tiers: ['not_due', 'due_this_month', 'late_1_2', 'late_3_6', 'late_over_6'].map((tier, i) => ({ tier, receivable_vnd: part(item => item.tier === i) })),
    summary: { overdue_vnd: part(item => item.tier >= 2), long_overdue_vnd: part(item => item.tier >= 3), overdue_customers: list.filter(item => item.tier >= 2).length,
      high_customers: list.filter(item => item.risk === 'high').length, high_overdue_vnd: part(item => item.risk === 'high') },
    this_month: { month: '2026-10-01', charges_vnd: '50000000', received_vnd: '20000000', customers: [] },
    customers: list.map(item => ({ customer_id: item.id, name: item.name, commodity: item.commodity, transport_mode: null, risk: item.risk,
      tiers_vnd: [0, 1, 2, 3, 4].map(i => (i === item.tier ? String(item.money) : '0')), outstanding_vnd: String(item.money),
      overdue_vnd: item.tier >= 2 ? String(item.money) : '0', long_overdue_vnd: item.tier >= 3 ? String(item.money) : '0', oldest_open_month: '2026-08-01',
      last_receipt_date: '2026-08-01', last_receipt_exact: true, pay_days: item.payDays, last_trip_date: '2026-10-26', last_trip_exact: true, trip_days: 3,
      months: [{ month: { 0: '2026-10-01', 2: '2026-08-01', 3: '2026-05-01' }[item.tier], outstanding_vnd: String(item.money) }] })) };
}

// `world` đổi được giữa chừng: `list` khách đang nợ, `debtStatus`, `month(key)` số của tháng, `wait` (Promise) giữ số nợ, `waitBook` giữ trang sổ khách,
// `waitLast` (Promise) giữ script cuối trang để sự kiện load tới sau khi bảng đã vẽ (script đó no-store: bấm Quay lại thì trình duyệt
// dùng lại bản nhớ đệm dù có no-cache, không hỏi máy chủ nên không giữ được).
async function withDashboard(world, fn, { viewport = { width: 1280, height: 560 }, launch = launchShared, ...context } = {}) {
  Object.assign(world, { list: world.list ?? DANH_SACH, debtStatus: world.debtStatus ?? 200 });
  const names = [...DANH_SACH, khach(31), khach(32)].map(({ id, name, commodity }) => ({ id, name, commodity }));
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const send = (status, type, body) => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': type === 'application/json' || url.pathname === '/presence.js' ? 'no-store' : 'private, no-cache' }); res.end(body); };
    const json = (body, status = 200) => send(status, 'application/json', JSON.stringify(body));
    if (url.pathname === '/api/v7/dashboard') {
      return json({ as_of: '2026-10-29', receivable: { total_vnd: String(sum(world.list.map(item => item.money))), customers: world.list.length }, credit: { total_vnd: '0', customers: 0 },
        todo: { missing_price: [], pending_review: [], no_baseline: [], credit: [] } });
    }
    if (url.pathname === '/api/v7/dashboard/debt') { await world.wait; return json(debtBody(world.list), world.debtStatus); }
    if (url.pathname === '/api/v7/customers') return json({ customers: names });
    if (url.pathname === '/api/v7/month-end-totals') return json({ months: Array.from({ length: 10 }, (_, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}-01`, charges_vnd: '3000000000', received_vnd: '0' })) });
    if (url.pathname === '/api/v7/month-customers') return json(world.month(url.searchParams.get('month')));
    if (url.pathname === '/so-khach-v7-live.html') await world.waitBook;
    if (['/so-khach-v7-live.html', '/bang-thu.html'].includes(url.pathname)) return send(200, 'text/html', '<!doctype html><title>Trang khác</title>');
    const file = path.join(__dirname, url.pathname);
    if (url.pathname.startsWith('/api/') || !file.startsWith(__dirname) || !fs.existsSync(file)) return send(404, 'text/plain', 'not found');
    if (url.pathname === '/presence.js') await world.waitLast;
    send(200, file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript', fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport, ...context });
    await page.goto(`http://127.0.0.1:${server.address().port}/dashboard-v7.html`);
    await page.locator('#list tr').first().waitFor();
    await fn(page);
  } finally {
    await browser.close();
    server.close();
  }
}

const line = (page, id) => page.locator(`#list tr[data-id="${id}"]`);
const topOf = locator => locator.evaluate(node => node.getBoundingClientRect().top);
const showAll = async page => { for (const kind of ['rest', 'none']) if (await page.locator(`[data-open="${kind}"]`).count()) await page.locator(`[data-open="${kind}"]`).click(); };
// Cuộn cho dòng cách mép trên khoảng `top`, trả chỗ thật của nó.
const place = (page, id, top) => line(page, id).evaluate((row, want) => { scrollBy(0, row.getBoundingClientRect().top - want); return row.getBoundingClientRect().top; }, top);
// Bấm tên (link) hoặc ô tiền (chỗ khác trên dòng) rồi đợi sang sổ khách.
async function openBook(page, id, where = '.who a') {
  await line(page, id).locator(where).click();
  await page.waitForURL(new RegExp(`/so-khach-v7-live\\.html\\?customer=${id}(&|$)`));
}
async function back(page) {
  await page.goBack();
  await page.locator('#dashboard .pane').first().waitFor();
}
// Đọc một lần trong trang: dòng được tô chỉ còn khoảng 3 giây.
const look = page => page.evaluate(() => ({
  tinted: [...document.querySelectorAll('#list tr.vua-xem')].map(row => ({ id: Number(row.dataset.id), top: row.getBoundingClientRect().top })),
  rows: document.querySelectorAll('#list tr[data-id]').length, y: Math.round(scrollY), gone: document.querySelector('#list-gone')?.textContent ?? null, search: location.search,
}));
function assertLanded(found, id, top, rows) {
  assert.deepEqual(found.tinted.map(item => item.id), [id], `chỉ tô dòng vừa xem: ${JSON.stringify(found)}`);
  assert.ok(Math.abs(found.tinted[0].top - top) <= 2, `dòng ${id} cách mép trên ${found.tinted[0].top}, trước ${top}`);
  assert.equal(found.rows, rows);
  assert.equal(found.gone, null);
}
function assertFresh(found) {
  assert.deepEqual({ tinted: found.tinted, rows: found.rows, gone: found.gone }, { tinted: [], rows: 18, gone: null });
}
// Chờ lượt tải số vẽ lại cả trang: `run` gọi trong trang, khung cũ bị thay bằng khung mới.
async function reloadNumbers(page, run) {
  await page.evaluate(() => { document.querySelector('#dashboard .pane').dataset.old = '1'; });
  await page.evaluate(run);
  await page.waitForFunction(() => { const pane = document.querySelector('#dashboard .pane'); return pane && !pane.dataset.old; });
}

for (const [screen, viewport] of [['máy tính', { width: 1280, height: 560 }], ['điện thoại', { width: 390, height: 844 }]]) {
  test(`UX-01 ${screen}: mở hết 30 khách, mở sổ dòng 25, Quay lại thì dòng 25 ở đúng chỗ cũ và được tô; bấm tên hay ô tiền đều vậy`, async () => withDashboard({}, async page => {
    await showAll(page);
    const top = await place(page, 25, 300);
    await openBook(page, 25);
    await back(page);
    assertLanded(await look(page), 25, top, 30);
    // Đi tiếp khách kế: bấm ô tiền của dòng, không phải tên.
    const next = await place(page, 26, 350);
    await openBook(page, 26, '.c-total');
    await back(page);
    assertLanded(await look(page), 26, next, 30);
    // Tiến tới sổ rồi lại quay lại: vẫn về dòng đó.
    await page.goForward();
    await back(page);
    const again = await look(page);
    assertLanded(again, 26, next, 30);
    if (process.env.SHOTS_DIR) {
      fs.mkdirSync(process.env.SHOTS_DIR, { recursive: true });
      await page.screenshot({ path: path.join(process.env.SHOTS_DIR, `tong-quan-quay-lai-${viewport.width}.png`) });
    }
    assert.equal(await page.evaluate(() => document.activeElement === document.body), true, 'không đặt tiêu điểm vào dòng: ô chú thích sẽ bật lên');
    // Khoảng 3 giây sau nền trở lại, chỗ cuộn không đổi.
    await page.waitForFunction(() => !document.querySelector('#list tr.vua-xem'));
    assert.equal(await page.evaluate(() => Math.round(scrollY)), again.y);
  }, { viewport }));
}

test('UX-01: lượt tự tải 60 giây và nút Làm mới sau khi quay lại không cuộn trang, không tô lại từ đầu', async () => withDashboard({}, async page => {
  // Giữ lại hàm mà trang hẹn chạy mỗi 60 giây để gọi ngay, không phải đợi một phút.
  await page.addInitScript(() => {
    const real = globalThis.setInterval;
    globalThis.setInterval = (run, ms, ...rest) => { if (ms === 60000) globalThis.tuTai = run; return real(run, ms, ...rest); };
  });
  await page.reload();
  await page.locator('#list tr').first().waitFor();
  await showAll(page);
  const top = await place(page, 25, 300);
  await openBook(page, 25);
  await back(page);
  const before = await look(page);
  assertLanded(before, 25, top, 30);
  const started = await page.evaluate(() => performance.now());
  await reloadNumbers(page, () => globalThis.tuTai());
  const after = await look(page);
  if (await page.evaluate(() => performance.now()) - started < 2500) assertLanded(after, 25, top, 30);
  assert.equal(after.y, before.y);
  await page.waitForFunction(() => !document.querySelector('#list tr.vua-xem'));
  // Người dùng tự cuộn đi chỗ khác, lượt tải kế tiếp để yên chỗ đó và không tô dòng nào nữa.
  await page.evaluate(() => scrollTo(0, 200));
  await reloadNumbers(page, () => document.querySelector('#refresh-data').click());
  assert.deepEqual(await look(page), { tinted: [], rows: 30, y: 200, gone: null, search: '' });
}));

test('UX-01: hai bộ lọc và số đang xếp giữ nguyên khi quay lại, về đúng dòng', async () => withDashboard({}, async page => {
  await page.locator('[data-ship="con"]').click();
  await page.locator('.com-line[data-com="Chuối"]').click();
  await page.locator('th button[data-view="total"]').click();
  await showAll(page);
  const order = () => page.locator('#list tr[data-id]').evaluateAll(rows => rows.map(row => Number(row.dataset.id)));
  const before = await order();
  assert.equal(before.length, 22);
  const id = before[12];
  const top = await place(page, id, 280);
  const { search } = await look(page);
  await openBook(page, id, '.c-late');
  await back(page);
  const found = await look(page);
  assertLanded(found, id, top, 22);
  assert.equal(found.search, search);
  assert.deepEqual([...new URLSearchParams(search).keys()].sort(), ['di', 'mh', 'xem']);
  assert.deepEqual(await order(), before);
  for (const pressed of ['[data-ship="con"]', '.com-line[data-com="Chuối"]']) assert.equal(await page.locator(pressed).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('th[aria-sort="descending"]').innerText(), 'Còn nợ');
}));

test('UX-01: bảng của một tháng cũng về đúng dòng, kể cả sổ đã hết nợ', async () => {
  const month = key => ({ month: key, charges_vnd: '0', received_vnd: '0', outstanding_vnd: '0', customers: [...DANH_SACH, khach(31), khach(32)].map(({ id, money }) => (
    { customer_id: id, prior_months_vnd: '0', charges_vnd: String(money), received_vnd: '0', end_of_month_vnd: String(money), outstanding_vnd: '0' })) });
  await withDashboard({ month }, async page => {
    await page.locator('.col[data-view="2026-05"]').click();
    await page.locator('#h-list').getByText('14 khách có nợ T5', { exact: true }).waitFor();
    await page.locator('#list tr').first().waitFor();
    await showAll(page);
    const { search } = await look(page);
    for (const [id, where] of [[25, '.who a'], [31, '.c-charges']]) {
      const top = await place(page, id, 320);
      await openBook(page, id, where);
      assert.equal(new URL(page.url()).searchParams.get('month'), '2026-05');
      await back(page);
      const found = await look(page);
      assertLanded(found, id, top, 32);
      assert.equal(found.search, search);
      assert.equal(await page.locator('#h-list').innerText(), '14 khách có nợ T5');
    }
  });
});

test('UX-01: khách không còn trong danh sách đang lọc: giữ bộ lọc và chỗ của bảng, có câu báo, không tô dòng nào', async () => {
  const world = {};
  await withDashboard(world, async page => {
    await page.locator('.com-line[data-com="Chuối"]').click();
    await showAll(page);
    await place(page, 12, 250);
    const table = await topOf(page.locator('#list'));
    const { rows, search } = await look(page);
    await openBook(page, 12);
    world.list = DANH_SACH.filter(item => item.id !== 12);
    await back(page);
    const text = 'Khách 12 không còn trong danh sách đang lọc.';
    const found = await look(page);
    assert.deepEqual({ ...found, y: null }, { tinted: [], rows: rows - 1, y: null, gone: text, search });
    assert.ok(Math.abs(await topOf(page.locator('#list')) - table) <= 2, 'bảng ở đúng chỗ cũ trên màn');
    const notice = page.getByRole('status').filter({ hasText: text });
    // Đang ở giữa bảng: câu báo vẫn nằm trong khung nhìn, đứng trước bảng trong trang.
    const box = await notice.boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height <= 560, JSON.stringify(box));
    assert.equal(await notice.evaluate(node => Boolean(node.compareDocumentPosition(document.querySelector('.dtable')) & Node.DOCUMENT_POSITION_FOLLOWING)), true);
    if (process.env.SHOTS_DIR) await page.screenshot({ path: path.join(process.env.SHOTS_DIR, 'tong-quan-quay-lai-khong-con.png') });
    // Lượt tải số kế tiếp: câu báo còn đúng một dòng, trang không cuộn.
    await reloadNumbers(page, () => document.querySelector('#refresh-data').click());
    assert.deepEqual(await look(page), found);
    assert.equal(await page.locator('#list-gone').count(), 1);
    // Bỏ lọc thì câu báo hết đúng: gỡ đi.
    await page.locator('#tong [data-clear="com"]').click();
    assert.equal((await look(page)).gone, null);
  });
});

test('UX-01: thứ tự đổi, khách sang nhóm đang gập thì mở các nhóm và về đúng chỗ trên màn; còn trong nhóm đầu thì các nhóm vẫn gập', async () => {
  const world = {};
  await withDashboard(world, async page => {
    const kept = await place(page, 8, 300);
    await openBook(page, 8);
    await back(page);
    assertLanded(await look(page), 8, kept, 18);

    const top = await place(page, 5, 260);
    await openBook(page, 5);
    world.list = DANH_SACH.map(item => (item.id === 5 ? khach(5, { money: 1000000n }) : item));
    await back(page);
    const found = await look(page);
    assertLanded(found, 5, top, 30);
    assert.equal(await line(page, 5).locator('.stt').innerText(), '22');
  });
});

test('UX-01: số về trước khi trang tải xong và khách lên đầu bảng: trang đứng ở đầu, không bị cuộn đè sau sự kiện load', async () => {
  const world = {};
  await withDashboard(world, async page => {
    await showAll(page);
    // Khách lên đầu bảng: muốn giữ chỗ cũ thì phải cuộn quá đầu trang, nên trang đứng ở đầu, dòng đó nằm trọn trong màn.
    await place(page, 12, 500);
    assert.ok((await look(page)).y > 200);
    await openBook(page, 12);
    world.list = DANH_SACH.map(item => (item.id === 12 ? khach(12, { money: 200000000n }) : item));
    // Thả script cuối trang sau khi bảng đã vẽ, không canh theo mili giây: máy CI chậm thì số về sau 500ms.
    let release;
    world.waitLast = new Promise(resolve => { release = resolve; });
    await page.goBack({ waitUntil: 'commit' });
    await line(page, 12).waitFor();
    assert.notEqual(await page.evaluate(() => document.readyState), 'complete', 'bảng vẽ xong trước sự kiện load');
    release();
    await page.waitForLoadState('load');
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const found = await look(page);
    assert.deepEqual([found.y, found.tinted.map(item => item.id), found.rows], [0, [12], 30]);
  }, { viewport: { width: 1280, height: 900 } });
});

test('UX-01: mở trang mới, tải lại trang, hoặc đổi bộ lọc sau khi quay lại thì không khôi phục gì', async () => withDashboard({}, async page => {
  const leave = async () => { await page.evaluate(() => { location.href = '/bang-thu.html'; }); await page.waitForURL(/bang-thu/); };
  const visit = async () => { await place(page, 25, 300); await openBook(page, 25); await back(page); assert.equal((await look(page)).tinted.length, 1); };
  await showAll(page);
  await visit();
  await page.reload();
  await page.locator('#list tr').first().waitFor();
  assertFresh(await look(page));
  // Lượt quay lại sau đó cũng không nhảy về dòng đã xem trước khi tải lại.
  await leave();
  await back(page);
  assertFresh(await look(page));

  await showAll(page);
  await visit();
  await page.locator('[data-ship="con"]').click();
  await page.locator('[data-ship="con"]').click();
  await leave();
  await back(page);
  assertFresh(await look(page));

  await showAll(page);
  await visit();
  await page.goto(page.url().split('?')[0]);
  await page.locator('#list tr').first().waitFor();
  assertFresh(await look(page));
}));

test('UX-01: quay lại rồi rời trang bằng menu hoặc ô tìm khách thì lần quay lại sau không nhảy về khách đã xem trước đó', async () => withDashboard({}, async page => {
  const visit = async () => { await showAll(page); const top = await place(page, 25, 300); await openBook(page, 25); await back(page); assertLanded(await look(page), 25, top, 30); };
  await visit();
  await page.locator('.app-nav a[href="/bang-thu.html"]').click();
  await page.waitForURL(/bang-thu/);
  await back(page);
  assertFresh(await look(page));
  await visit();
  await page.locator('#customer-search').click();
  await page.keyboard.type('Khách 03');
  await page.keyboard.press('Enter');
  await page.waitForURL(/customer=3(&|$)/);
  await back(page);
  assertFresh(await look(page));
}));

test('UX-01: cuộn theo đà trong lúc trang sổ đang tải không xóa chỗ vừa ghi', async () => {
  const world = {};
  await withDashboard(world, async page => {
    await showAll(page);
    const top = await place(page, 25, 300);
    let release;
    world.waitBook = new Promise(resolve => { release = resolve; });
    const opened = page.waitForURL(/customer=25(&|$)/);
    await line(page, 25).locator('.c-total').click({ noWaitAfter: true });
    await page.mouse.wheel(0, 120);
    release();
    await opened;
    await back(page);
    assertLanded(await look(page), 25, top, 30);
  });
});

test('UX-01: câu "không còn trong danh sách" hết khi khách có nợ lại dù đứng trong nhóm đang gập, và không đứng cạnh câu báo lỗi tải', async () => {
  const world = {};
  await withDashboard(world, async page => {
    const refresh = () => reloadNumbers(page, () => document.querySelector('#refresh-data').click());
    await openBook(page, 5);
    world.list = DANH_SACH.filter(item => item.id !== 5);
    await back(page);
    const text = 'Khách 05 không còn trong danh sách khách đang nợ.';
    assert.deepEqual([(await look(page)).gone, (await look(page)).rows], [text, 17]);
    world.debtStatus = 503;
    await refresh();
    assert.equal((await look(page)).gone, null);
    assert.match(await page.locator('#list-empty').innerText(), /Chưa tải được danh sách khách/);
    world.debtStatus = 200;
    await refresh();
    assert.equal((await look(page)).gone, text);
    world.list = DANH_SACH.map(item => (item.id === 5 ? khach(5, { money: 1000000n }) : item));
    await refresh();
    assert.deepEqual([(await look(page)).gone, (await look(page)).rows, await line(page, 5).count()], [null, 17, 0]);
  });
});

test('UX-01: đang có câu báo dính dưới tiêu đề, phím Tab ngược không đưa dòng ra sau nó', async () => {
  const world = {};
  await withDashboard(world, async page => {
    await showAll(page);
    await place(page, 12, 250);
    await openBook(page, 12);
    world.list = DANH_SACH.filter(item => item.id !== 12);
    await back(page);
    await line(page, 25).locator('.who a').evaluate(link => link.focus({ preventScroll: true }));
    for (let i = 0; i < 18; i++) {
      await page.keyboard.press('Shift+Tab');
      const seen = await page.evaluate(() => ({ name: document.activeElement.textContent, top: document.activeElement.closest('#list tr')?.getBoundingClientRect().top,
        under: document.querySelector('#list-gone').getBoundingClientRect().bottom }));
      assert.ok(seen.top >= seen.under - 1, JSON.stringify(seen));
    }
  });
});

test('UX-01: bấm tên kèm Ctrl mở tab khác, trang đang xem không ghi gì', async () => withDashboard({}, async page => {
  const [tab] = await Promise.all([page.context().waitForEvent('page'), line(page, 3).locator('.who a').click({ modifiers: ['Control'] })]);
  await tab.close();
  assert.equal(await page.evaluate(() => history.state), null);
}));

test('UX-01: danh sách khách chưa tải được lúc quay lại thì không báo nhầm là khách không còn', async () => {
  const world = {};
  await withDashboard(world, async page => {
    await showAll(page);
    await place(page, 25, 300);
    await openBook(page, 25);
    world.debtStatus = 503;
    await back(page);
    assert.deepEqual(await look(page), { tinted: [], rows: 0, y: 0, gone: null, search: '' });
    assert.match(await page.locator('#list-empty').innerText(), /Chưa tải được danh sách khách/);
    world.debtStatus = 200;
    await reloadNumbers(page, () => document.querySelector('#refresh-data').click());
    assert.deepEqual(await look(page), { tinted: [], rows: 30, y: 0, gone: null, search: '' });
  });
});

test('UX-01: dòng vừa xem luôn nằm trọn trong khung nhìn và dưới tiêu đề cột, kể cả khi cửa sổ thấp hơn trước', async () => withDashboard({}, async page => {
  const visible = id => line(page, id).evaluate(row => { const box = row.getBoundingClientRect(); return { top: box.top, below: innerHeight - box.bottom, head: document.querySelector('.dtable thead').offsetHeight }; });
  await showAll(page);
  // Dòng bị mép trên che một nửa lúc bấm: gọi click trong trang, vì chuột thật bấm vào phần bị che sẽ làm Playwright cuộn lại.
  assert.ok(await place(page, 12, -20) < 0);
  await line(page, 12).evaluate(row => row.querySelector('.c-total').click());
  await page.waitForURL(/so-khach-v7-live/);
  await back(page);
  let box = await visible(12);
  assert.ok(box.head >= 30 && Math.abs(box.top - box.head) <= 1, JSON.stringify(box));
  await place(page, 25, 500);
  await openBook(page, 25);
  await page.setViewportSize({ width: 1280, height: 400 });
  await back(page);
  box = await visible(25);
  assert.ok(box.below >= -1 && box.below <= 2, JSON.stringify(box));
}));

// Playwright tắt bộ nhớ trang (bfcache) nên ca này bắn pageshow giả: chỉ kiểm phần của trang là tô dòng và không cuộn.
test('UX-01: pageshow persisted chỉ tô dòng vừa xem, không cuộn', async () => withDashboard({}, async page => {
  const show = persisted => page.evaluate(value => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: value })), persisted);
  await show(true);
  assertFresh(await look(page));
  await showAll(page);
  const top = await place(page, 25, 300);
  // Ghi trạng thái như lúc bấm mà trang không đi đâu: chặn việc chuyển trang ở cuối đường đi của sự kiện.
  await page.evaluate(() => document.addEventListener('click', event => event.preventDefault(), { once: true }));
  await line(page, 25).locator('.who a').click();
  const { y } = await look(page);
  await show(false);
  assert.equal((await look(page)).tinted.length, 0);
  await show(true);
  const found = await look(page);
  assertLanded(found, 25, top, 30);
  assert.equal(found.y, y);
}));

// Chrome, Edge thật giữ nguyên trang trong bộ nhớ khi sang sổ khách, quay lại là trang cũ hiện ngay rồi tự tải số mới. Bản Chromium
// đầy đủ (cùng lệnh `playwright install chromium`) làm được việc đó khi bỏ cờ tắt của Playwright. Sau khi quay lại chỉ dùng
// page.evaluate: Playwright không hỗ trợ locator trên trang lấy lại từ bộ nhớ. Không giữ được trang thì ca bỏ qua, không đỏ.
// Đợi phần tử đã đánh dấu bị vẽ thay; quá 10 giây thì đỏ, không treo cả lượt test.
const replaced = (page, marked) => page.evaluate(async selector => {
  const end = performance.now() + 10000;
  while (document.querySelector(selector)) {
    if (performance.now() > end) throw Error(`${selector} chưa được vẽ lại`);
    await new Promise(resolve => requestAnimationFrame(resolve));
  }
}, marked);
const launchCached = () => chromium.launch({ headless: true, channel: 'chromium', ignoreDefaultArgs: ['--disable-back-forward-cache'] });
test('UX-01: bộ nhớ trang thật: về nguyên chỗ; số mới về mà khách đổi thứ tự hoặc rời danh sách vẫn giữ chỗ; đã tự cuộn thì không kéo lại', async t => {
  // after: danh sách sau khi ghi sổ; scroll: người dùng cuộn trong lúc chờ số mới.
  const cases = [
    { name: 'không đổi gì', after: DANH_SACH },
    { name: 'đổi thứ tự', after: DANH_SACH.map(item => (item.id === 12 ? khach(12, { money: 1000000n }) : item)) },
    { name: 'rời danh sách', after: DANH_SACH.filter(item => item.id !== 12), gone: 'Khách 12 không còn trong danh sách khách đang nợ.' },
    { name: 'đã tự cuộn', after: DANH_SACH.map(item => (item.id === 12 ? khach(12, { money: 1000000n }) : item)), scroll: 150 },
  ];
  for (const { name, after, gone = null, scroll } of cases) {
    const world = {};
    await withDashboard(world, async page => {
      await showAll(page);
      const top = await place(page, 12, 300);
      const list = await topOf(page.locator('#list'));
      await page.evaluate(() => { addEventListener('pageshow', event => { globalThis.lai = event.persisted; }); document.querySelector('#dashboard .pane').dataset.old = '1'; });
      await openBook(page, 12);
      let release;
      world.wait = new Promise(resolve => { release = resolve; });
      world.list = after;
      await page.evaluate(() => { setTimeout(() => history.back(), 0); });
      await page.waitForURL(/dashboard-v7/, { waitUntil: 'commit' });
      if (!await page.evaluate(() => globalThis.lai)) { release(); t.skip('trình duyệt không giữ trang trong bộ nhớ'); return; }
      assertLanded(await look(page), 12, top, 30);
      // Con lăn rồi mới cuộn, như người dùng: riêng sự kiện cuộn thì trình duyệt cũng tự bắn khi bảng ngắn lại.
      if (scroll != null) await page.evaluate(y => new Promise(resolve => { addEventListener('scroll', () => resolve(), { once: true }); document.body.dispatchEvent(new WheelEvent('wheel', { bubbles: true })); scrollTo(0, y); }), scroll);
      release();
      await replaced(page, '#dashboard .pane[data-old]');
      const found = { ...await look(page), ...await page.evaluate(() => ({ list: document.querySelector('#list').getBoundingClientRect().top, row: document.querySelector('#list tr[data-id="12"]')?.getBoundingClientRect().top })) };
      const told = `${name}: ${JSON.stringify(found)}`;
      assert.equal(found.gone, gone, told);
      if (scroll != null) assert.equal(found.y, scroll, told);
      else if (gone) assert.ok(Math.abs(found.list - list) <= 2, told);
      else assert.ok(Math.abs(found.row - top) <= 2, told);
    }, { launch: launchCached });
  }
});

test('UX-01: bộ nhớ trang thật khi đang xem một tháng: số mới về thì dòng vẫn được tô; khách cuối bảng rời tháng thì có câu báo', async t => {
  const month = ids => key => ({ month: key, charges_vnd: '0', received_vnd: '0', outstanding_vnd: '0', customers: DANH_SACH.filter(item => ids(item.id)).map(({ id, money }) => (
    { customer_id: id, prior_months_vnd: '0', charges_vnd: String(money), received_vnd: '0', end_of_month_vnd: String(money), outstanding_vnd: '0' })) });
  for (const [id, after] of [[12, () => true], [22, other => other < 20 || other > 22]]) {
    const world = { month: month(() => true) };
    await withDashboard(world, async page => {
      await page.locator('.col[data-view="2026-10"]').click();
      await page.locator('#h-list').getByText('8 khách có nợ T10', { exact: true }).waitFor();
      await page.locator('#list tr').first().waitFor();
      await showAll(page);
      const top = await place(page, id, 300);
      await page.evaluate(() => { addEventListener('pageshow', event => { globalThis.lai = event.persisted; }); document.querySelector('#dashboard .pane').dataset.old = '1'; });
      await openBook(page, id);
      let release;
      world.wait = new Promise(resolve => { release = resolve; });
      world.month = month(after);
      await page.evaluate(() => { setTimeout(() => history.back(), 0); });
      await page.waitForURL(/dashboard-v7/, { waitUntil: 'commit' });
      if (!await page.evaluate(() => globalThis.lai)) { release(); t.skip('trình duyệt không giữ trang trong bộ nhớ'); return; }
      assertLanded(await look(page), id, top, 30);
      release();
      await replaced(page, '#dashboard .pane[data-old]');
      const found = await look(page);
      if (after(id)) assertLanded(found, id, top, 30);
      else assert.deepEqual([found.rows, found.gone, found.tinted], [27, 'Khách 22 không còn trong danh sách đang lọc.', []]);
    }, { launch: launchCached });
  }
});

test('UX-01: nền dòng vừa xem nhạt dần về nền thường; người dùng bật giảm chuyển động thì giữ nguyên rồi đổi ngay', async () => {
  for (const reducedMotion of ['no-preference', 'reduce']) {
    await withDashboard({}, async page => {
      await openBook(page, 3);
      await back(page);
      const colors = await line(page, 3).evaluate(row => {
        const [tint] = row.getAnimations();
        tint.pause();
        return [0, 1500, 2900, 3000].map(at => { tint.currentTime = at; return getComputedStyle(row).backgroundColor; });
      });
      assert.equal(colors[0], 'rgb(234, 242, 252)', '--accent-soft');
      assert.equal(colors[1], colors[0]);
      assert.equal(colors[3], 'rgba(0, 0, 0, 0)');
      assert.equal(colors[2] === colors[0], reducedMotion === 'reduce', `${reducedMotion}: ${colors}`);
    }, { reducedMotion });
  }
});
