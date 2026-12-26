/* Trình duyệt (Playwright): hộp Debit note mở sẵn mà người khác ghi vào sổ thì file tải ra vẫn theo sổ lúc bấm (DEBIT-SO-MOI-01, thẻ v402),
 * và BILL TO luôn là tên hiện tại của sổ. Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { withPage, settled, reload } = require('./so-khach-v7-browser-world');
const CONFIG_V3 = require('./debit-note-config-thu.js');

// Tháng 9: 90.000.000 + 3.000.000 (sổ gốc), 40.000.000 (sổ gốc), 50.000.000 (chuyến web) = 183.000.000.
const priced = world => {
  world.debitConfig = { ...CONFIG_V3, template: 'v4' };
  world.legacy[0].current = { ...world.legacy[0].current, container: 'MAUU5500008', unit_price_vnd: '40000000', counted_vnd: '40000000' };
  world.legacy[1].current = { ...world.legacy[1].current, container: 'TSTU1000019' };
  world.trips[0] = { ...world.trips[0], container: 'TSTU1000024' };
};
const receipt = (id, date, amount) => ({ id, pid: `PH-${id}`, date, method: 'THU TIỀN', amount_vnd: amount, reference: null, voided_by_event: null, void_reason: null, allocations: [] });
// Thêm tháng 8: một chuyến 60.000.000, đã trả 10.000.000.
const twoMonths = world => {
  priced(world);
  world.trips.push({ ...world.trips[0], id: 998, month: '2026-08-01', container: 'TSTU1000030', event_date: '2026-08-05', origin: 'Kho C', unit_price_vnd: '60000000', amount_vnd: '60000000' });
  world.receipts = [receipt(1, '2026-08-20', '10000000')];
};
const v3 = world => { priced(world); world.debitConfig = CONFIG_V3; };

// Đồng nghiệp ghi từ máy khác lúc hộp đang mở: sổ trên máy chủ đổi, trang này chưa đọc lại.
const theirs = (world, change) => { change(world); world.version += 1; };
const pay = (amount, date = '2026-09-20') => world => world.receipts.push(receipt(50 + world.receipts.length, date, amount));
const price = amount => world => Object.assign(world.trips[0], { unit_price_vnd: amount, amount_vnd: amount });

const box = page => page.locator('.debit-dialog');
const line = page => box(page).locator('.dn4-moi');
const openNote = async (page, month = '2026-09') => { await page.locator(`#thang-${month} .debit-open`).click(); await box(page).locator('.debit-excel').waitFor(); };
async function excel(page) {
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), box(page).locator('.debit-excel').click()]);
  const xml = fs.readFileSync(await download.path()).toString('utf8');
  await settled(page);
  return { name: download.suggestedFilename(), xml, has: value => xml.includes(`<v>${value}</v>`) };
}
// Đếm số file đã tải và số lần in từ lúc gọi, để chứng minh "không ra file".
async function outputs(page) {
  const files = [];
  page.on('download', item => files.push(item.suggestedFilename()));
  await page.evaluate(() => {
    window.__printed = 0;
    const original = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get;
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { get() { const win = original.call(this); win.print = () => { window.__printed++; }; win.focus = () => {}; return win; } });
  });
  return async () => { await page.waitForTimeout(150); return [files.length, await page.evaluate(() => window.__printed)]; };
}
const printedText = page => page.evaluate(() => [...document.querySelectorAll('.debit-print-frame')].at(-1).contentDocument.body.innerText);
// Giữ lượt đọc sổ kế tiếp lại tới khi gọi hàm trả về; đếm số lượt đọc.
async function hold(page) {
  let free, reads = 0;
  const gate = new Promise(done => { free = done; });
  await page.route('**/api/v7/ledger?**', async route => { reads += 1; await gate; await route.continue().catch(() => {}); });
  return { free, reads: () => reads };
}

test('Debit note mở sẵn, đồng nghiệp sửa giá: bấm Tải Excel một lần là ra số mới; hộp, câu báo và lời nhắn cùng số đó', async () => withPage(async ({ page, world }) => {
  await openNote(page);
  assert.match(await box(page).locator('.debit-status').innerText(), /183\.000\.000 đ/);
  theirs(world, price('65000000'));
  const file = await excel(page);
  assert.ok(file.has('65000000') && file.has('198000000') && !file.has('183000000'), 'file theo số mới');
  assert.match(await box(page).locator('.debit-status').innerText(), /3 container · 198\.000\.000 đ/);
  assert.equal(await box(page).locator('.dn4-table tfoot td').last().innerText(), '198.000.000');
  assert.equal(await line(page).innerText(), 'Sổ vừa đổi: tổng 183.000.000 → 198.000.000 đ. File theo số mới.');
  assert.match(await box(page).locator('.dn4-msg').innerText(), /3 container, tổng 198\.000\.000 đ\.\n.*198,000,000/);
  // Bấm lần nữa, sổ không đổi thêm: vẫn ra file, câu báo cũ thôi hiện.
  assert.ok((await excel(page)).has('198000000'));
  assert.equal(await line(page).isHidden(), true);
  assert.deepEqual(world.requests, []);
}, priced));

test('Debit note mở sẵn, đồng nghiệp ghi phiếu thu: bản in PDF có ACCOUNT STATUS theo số mới', async () => withPage(async ({ page, world }) => {
  const made = await outputs(page);
  await openNote(page);
  await box(page).locator('[name="accountStatus"]').check();
  theirs(world, pay('20000000'));
  await box(page).locator('.debit-print').click();
  await settled(page);
  assert.deepEqual(await made(), [0, 1]);
  assert.match(await printedText(page), /ACCOUNT STATUS[\s\S]*20,000,000[\s\S]*163,000,000/);
  assert.equal(await line(page).innerText(), 'Sổ vừa đổi: còn nợ 183.000.000 → 163.000.000 đ. File theo số mới.');
}, priced));

test('Debit note gộp nhiều tháng mở sẵn: file có phiếu đồng nghiệp vừa ghi, còn nợ và lời nhắn theo số mới', async () => withPage(async ({ page, world }) => {
  await openNote(page);
  await box(page).getByLabel('Gộp nhiều tháng').selectOption('2026-08');
  assert.match(await box(page).locator('.dn4-con-no').innerText(), /233\.000\.000/);
  theirs(world, pay('33000000'));
  const file = await excel(page);
  assert.ok(file.has('33000000') && file.has('200000000') && !file.has('233000000'), 'có phiếu mới, còn nợ mới');
  assert.match(await box(page).locator('.dn4-con-no').innerText(), /200\.000\.000/);
  assert.equal(await line(page).innerText(), 'Sổ vừa đổi: còn nợ 233.000.000 → 200.000.000 đ. File theo số mới.');
  assert.match(await box(page).locator('.dn4-msg').innerText(), /đã trả 43\.000\.000 đ, còn nợ 200\.000\.000 đ/);
}, twoMonths));

test('Debit note mở sẵn: sổ không đổi, hay chỉ đổi chỗ không in trên giấy, thì không có câu báo', async () => withPage(async ({ page, world }) => {
  await openNote(page);
  assert.ok((await excel(page)).has('183000000'));
  assert.equal(await line(page).isHidden(), true);
  theirs(world, now => { pay('5000000')(now); now.trips[1].unit_price_vnd = now.trips[1].amount_vnd = '61000000'; });   // phiếu thu (không in ACCOUNT STATUS), chuyến tháng 8
  assert.ok((await excel(page)).has('183000000'));
  assert.equal(await line(page).isHidden(), true);
  // Tổng giữ nguyên mà chữ trên giấy đổi: báo, không kèm số.
  theirs(world, now => { now.trips[0].container = 'TSTU1000045'; });
  assert.ok((await excel(page)).xml.includes('TSTU1000045'));
  assert.equal(await line(page).innerText(), 'Sổ vừa đổi. File theo bản mới nhất.');
  // Đổi lựa chọn thì câu báo của lần xuất trước thôi hiện.
  await box(page).locator('.dn4-month').selectOption('2026-08');
  assert.equal(await line(page).isHidden(), true);
}, twoMonths));

test('Debit note: không đọc được sổ thì không ra file Excel hay bản in, nói lý do; bấm lại thì ra số mới', async () => withPage(async ({ page, world }) => {
  const made = await outputs(page);
  await openNote(page);
  theirs(world, price('65000000'));
  const stop = box(page).locator('.debit-checks');
  await page.route('**/api/v7/ledger?**', route => route.abort());
  await box(page).locator('.debit-excel').click();
  await stop.filter({ hasText: 'mất kết nối' }).waitFor();
  assert.equal(await stop.innerText(), 'Chưa ra file. Không tải được sổ mới nhất: mất kết nối tới máy chủ. Kiểm tra mạng rồi bấm lại.');
  await box(page).locator('.debit-print').click();
  await settled(page);
  assert.deepEqual(await made(), [0, 0]);
  assert.equal(await box(page).locator('.dn4-done').isHidden(), true);
  await page.unroute('**/api/v7/ledger?**');
  await page.route('**/api/v7/ledger?**', route => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"DB_UNAVAILABLE","message":"Sổ tạm thời không truy cập được."}' }));
  await box(page).locator('.debit-excel').click();
  await stop.filter({ hasText: 'tạm thời' }).waitFor();
  assert.equal(await stop.innerText(), 'Chưa ra file. Sổ tạm thời không truy cập được.');
  await page.unroute('**/api/v7/ledger?**');
  // Danh mục phụ phí không đọc được thì cũng chưa biết khoản nào vào cột nào.
  await page.route('**/api/v7/fee-types', route => route.abort());
  await box(page).locator('.debit-excel').click();
  await stop.filter({ hasText: 'danh mục phụ phí' }).waitFor();
  assert.deepEqual(await made(), [0, 0]);
  await page.unroute('**/api/v7/fee-types');
  assert.deepEqual([await box(page).locator('.debit-excel').isDisabled(), await box(page).locator('.debit-print').isDisabled()], [false, false]);
  assert.ok((await excel(page)).has('198000000'));
  assert.equal(await stop.isHidden(), true);
}, priced));

test('Debit note: bấm hai lần liền lúc đang đọc sổ thì một file; đang chờ thì nút nói đang đọc; đóng hộp lúc đó thì không ra file', async () => withPage(async ({ page, world }) => {
  const made = await outputs(page);
  await openNote(page);
  theirs(world, price('65000000'));
  let gate = await hold(page);
  const button = box(page).locator('.debit-excel');
  await button.click();
  await button.click();
  await box(page).locator('.debit-print').click();
  await page.waitForFunction(() => document.querySelector('.debit-excel').textContent === 'Đang đọc sổ…');
  assert.equal(await page.evaluate(() => document.activeElement.closest('.debit-dialog') !== null), true);
  gate.free();
  await settled(page);
  assert.deepEqual([await made(), gate.reads(), await button.innerText()], [[1, 0], 1, 'Tải Excel']);
  await page.unroute('**/api/v7/ledger?**');
  gate = await hold(page);
  await box(page).locator('.debit-print').click();
  await page.waitForFunction(() => document.querySelector('.debit-print').textContent === 'Đang đọc sổ…');
  await page.keyboard.press('Escape');   // đóng thẻ lời nhắn
  await page.keyboard.press('Escape');
  assert.equal(await box(page).isHidden(), true);
  gate.free();
  await page.unroute('**/api/v7/ledger?**');
  await settled(page);
  assert.deepEqual(await made(), [1, 0]);
  await openNote(page);
  gate = await hold(page);   // in xong sau khi phải chờ: nút về lại chữ cũ
  await box(page).locator('.debit-print').click();
  await page.waitForFunction(() => document.querySelector('.debit-print').textContent === 'Đang đọc sổ…');
  gate.free();
  await settled(page);
  assert.deepEqual([await made(), await box(page).locator('.debit-print').innerText()], [[1, 1], 'PDF']);
  await page.unroute('**/api/v7/ledger?**');
  assert.ok((await excel(page)).has('198000000'));
}, priced));

test('Debit note: đóng hộp rồi mở lại lúc lượt đọc trước chưa xong thì lượt đó không ra file ở hộp mới', async () => withPage(async ({ page }) => {
  const made = await outputs(page);
  await openNote(page);
  const gate = await hold(page);
  await box(page).locator('.debit-excel').click();
  await page.keyboard.press('Escape');
  assert.equal(await box(page).isHidden(), true);
  await openNote(page);
  gate.free();
  await page.unroute('**/api/v7/ledger?**');
  await settled(page);
  assert.deepEqual(await made(), [0, 0]);
  assert.ok((await excel(page)).has('183000000'));
}, priced));

test('Debit note: máy chủ trả về sổ khác hay sổ thiếu phiên bản thì không ra file', async () => withPage(async ({ page }) => {
  const made = await outputs(page);
  await openNote(page);
  for (const wrong of [{ customer_id: 2 }, { version: null }]) {
    await page.route('**/api/v7/ledger?**', async route => { const answer = await route.fetch(); await route.fulfill({ response: answer, json: { ...await answer.json(), ...wrong } }); });
    await box(page).locator('.debit-excel').click();
    await settled(page);
    assert.equal(await box(page).locator('.debit-checks').innerText(), 'Chưa ra file. Máy chủ trả về sổ không hợp lệ. Bấm lại sau ít phút.');
    await page.unroute('**/api/v7/ledger?**');
  }
  assert.deepEqual(await made(), [0, 0]);
}, priced));

test('Debit note: giá của chính người xuất còn đang lưu lúc bấm thì file chờ lưu xong rồi mới dựng', async () => withPage(async ({ page, world }) => {
  let free;
  const gate = new Promise(done => { free = done; });
  await page.route('**/api/v7/trips/price', async route => { await gate; await route.continue(); });
  await page.locator('td.editable[data-trip="11"][data-field="unit_price_vnd"]').click();
  await page.keyboard.type('70000000');
  // Safari không đưa tiêu điểm vào nút khi bấm: ô giá chỉ lưu lúc hộp đã mở và lấy tiêu điểm.
  const sent = page.waitForRequest('**/api/v7/trips/price');
  await page.evaluate(() => document.querySelector('#thang-2026-09 .debit-open').click());
  await sent;
  assert.match(await box(page).locator('.debit-status').innerText(), /183\.000\.000 đ/);
  const saving = page.waitForEvent('download'), reads = world.reads;
  await box(page).locator('.debit-excel').click();
  await page.waitForTimeout(200);
  assert.equal(world.reads, reads, 'chưa lưu xong thì chưa đọc sổ');
  free();
  const xml = fs.readFileSync(await (await saving).path()).toString('utf8');
  assert.ok(xml.includes('<v>203000000</v>') && !xml.includes('<v>183000000</v>'));
}, priced));

const typePrice = async (page, value) => { await page.locator('td.editable[data-trip="11"][data-field="unit_price_vnd"]').click(); await page.keyboard.type(value); };
const noPrice = base => world => { base(world); Object.assign(world.trips[0], { unit_price_vnd: null, amount_vnd: null }); };
const STUCK = 'Chưa ra file. Sổ còn chỗ vừa sửa chưa rõ đã lưu chưa. Đóng hộp này, bấm Thử lại ở đầu sổ, rồi xuất lại.';
for (const [name, world_, total] of [['', noPrice(priced), '.dn4-table tfoot td'], [' mẫu v3', noPrice(v3), null]]) test(`Debit note${name}: giá vừa gõ kẹt vì mất mạng thì không ra file thiếu giá đó, nhắc Thử lại; Thử lại xong thì file có giá`, async () => withPage(async ({ page, world }) => {
  const made = await outputs(page);
  await page.route('**/api/v7/trips/price', route => route.abort());
  await typePrice(page, '70000000');
  await page.keyboard.press('Enter');
  await page.locator('.retry-command').waitFor();
  await openNote(page);
  if (total) assert.equal(await box(page).locator(total).last().innerText(), '203.000.000', 'hộp đang hiện giá vừa gõ');
  const stop = box(page).locator('.debit-checks'), reads = world.reads;
  for (const button of ['.debit-excel', '.debit-print']) {
    await box(page).locator(button).click();
    await stop.filter({ hasText: 'Chưa ra file' }).waitFor();
    await settled(page);
    assert.ok((await stop.innerText()).startsWith(STUCK), await stop.innerText());
  }
  assert.deepEqual([await made(), world.reads], [[0, 0], reads]);
  if (total) assert.equal(await line(page).isHidden(), true, 'không nói "Sổ vừa đổi"');
  await page.keyboard.press('Escape');
  await page.unroute('**/api/v7/trips/price');
  await page.locator('.retry-command').click();
  await settled(page);
  await openNote(page);
  assert.ok((await excel(page)).xml.includes('70000000'));
}, world_));

test('Debit note: giá vừa gõ bị máy chủ từ chối lúc hộp đang mở thì dừng, nói giá nào chưa lưu; bấm lần nữa mới ra file theo sổ', async () => withPage(async ({ page }) => {
  const made = await outputs(page);
  let free;
  const gate = new Promise(done => { free = done; });
  await page.route('**/api/v7/trips/price', async route => { await gate; await route.fulfill({ status: 422, contentType: 'application/json', body: '{"error":"INPUT","message":"Giá không hợp lệ."}' }); });
  await typePrice(page, '70000000');
  const sent = page.waitForRequest('**/api/v7/trips/price');
  await page.evaluate(() => document.querySelector('#thang-2026-09 .debit-open').click());   // Safari: ô giá chỉ lưu lúc hộp lấy tiêu điểm
  await sent;
  await box(page).locator('.debit-excel').click();
  free();
  const stop = box(page).locator('.debit-checks');
  await stop.filter({ hasText: 'Chưa ra file' }).waitFor();
  await settled(page);
  assert.match(await stop.innerText(), /^Chưa ra file\. Chưa lưu .*TSTU1000024.*70\.000\.000 đ.*: Giá không hợp lệ\. Bấm lần nữa thì file theo sổ, không có chỗ đó\.$/);
  assert.deepEqual(await made(), [0, 0]);
  assert.ok((await excel(page)).has('183000000'));
  assert.equal(await stop.isHidden(), true);
}, priced));

test('Debit note: tháng, tháng bắt đầu hay kho đang chọn không còn chuyến sau khi đọc lại thì dừng và nói, không lặng lẽ ra file khác', async () => withPage(async ({ page, world }) => {
  const made = await outputs(page);
  await openNote(page);
  const from = box(page).getByLabel('Gộp nhiều tháng');
  await from.selectOption('2026-08');
  const august = world.trips[1];
  theirs(world, now => { now.trips = [now.trips[0]]; });
  await box(page).locator('.debit-excel').click();
  await settled(page);
  assert.deepEqual(await made(), [0, 0]);
  assert.equal(await line(page).innerText(), 'Chưa ra file: tháng 8/2026 không còn chuyến trên sổ. Xem lại rồi bấm lần nữa.');
  assert.deepEqual(await box(page).locator('.dn4-month option').allTextContents(), ['Tháng 9/2026']);
  assert.equal(await from.inputValue(), '');
  assert.ok((await excel(page)).has('183000000'));   // xem rồi bấm lại: file một tháng đúng như hộp đang hiện
  // Kho đang lọc bị sửa thành kho khác.
  await box(page).locator('[name="origin"]').selectOption({ label: 'Nơi A' });
  theirs(world, now => { now.trips[0].origin = 'Nơi C'; });
  await box(page).locator('.debit-excel').click();
  await settled(page);
  assert.match(await box(page).locator('.debit-checks').innerText(), /Kho đã chọn không có dòng nào để xuất/);
  // Cả tháng đang chọn trống.
  await box(page).locator('[name="origin"]').selectOption('all');
  theirs(world, now => { now.legacy = []; now.trips = [august]; });
  await box(page).locator('.debit-excel').click();
  await settled(page);
  assert.match(await box(page).locator('.debit-checks').innerText(), /Tháng này không có chuyến nào/);
  assert.equal(await line(page).isHidden(), true);
  assert.deepEqual(await made(), [1, 0]);
  await box(page).locator('.dn4-month').selectOption('2026-08');
  assert.ok((await excel(page)).has('60000000'));
}, twoMonths));

test('Debit note gộp nhiều tháng: số mới không khớp sổ thì không ra file, nói lệch', async () => withPage(async ({ page, world }) => {
  const made = await outputs(page);
  await openNote(page);
  await box(page).getByLabel('Gộp nhiều tháng').selectOption('2026-08');
  theirs(world, now => { now.monthValues = { '2026-09-01': { end_of_month_vnd: '1' } }; });
  await box(page).locator('.debit-excel').click();
  await settled(page);
  assert.deepEqual(await made(), [0, 0]);
  assert.match(await box(page).locator('.debit-checks').innerText(), /^Chưa xuất được: .*sổ ghi còn nợ/);
}, twoMonths));

test('Debit note mở sẵn: đồng nghiệp vừa thêm loại phí mới, thêm cột cho sổ và ghi khoản đó thì khoản vào đúng cột', async () => withPage(async ({ page, world }) => {
  await openNote(page);
  theirs(world, now => {
    now.feeTypes.push({ id: 31, name: 'Lưu bãi', kind: 'service', sign: 'positive', system_key: null, active: true, sort: 50 });
    now.feeTypes.push({ id: 32, name: 'Kiểm định', kind: 'service', sign: 'positive', system_key: null, active: true, sort: 51 });
    now.bookColumns = [32];
    now.trips[0].fee_lines = [{ id: 900, fee_type_id: 31, amount_vnd: '7000000', note: null }, { id: 901, fee_type_id: 32, amount_vnd: '2000000', note: null }];
    Object.assign(now.trips[0], { other_fee_vnd: '9000000', amount_vnd: '59000000' });
  });
  await excel(page);
  const cells = await box(page).locator('.dn4-table').evaluate(pane => {
    const heads = [...pane.querySelectorAll('thead th')].map(cell => cell.innerText.trim());
    const row = [...pane.querySelectorAll('tbody tr')].find(item => item.innerText.includes('TSTU1000024'));
    return [...row.cells].map((cell, at) => [heads[at], cell.innerText.trim()]).filter(([, text]) => ['7.000.000', '2.000.000'].includes(text));
  });
  assert.equal(cells.length, 2);
  assert.match(cells[0][0], /Storage/);
  assert.match(cells[1][0], /Inspection/, 'cột riêng vừa thêm cho sổ');
}, priced));

test('Debit note: lượt đọc lại không lấy được tên tàu từ file booking thì tờ giữ tên tàu đang có', async () => withPage(async ({ page, world }) => {
  await openNote(page);
  for (const lost of [{ unavailable: true, trips: {} }, null]) {
    world.vessel = lost;
    const file = await excel(page);
    assert.ok(file.xml.includes('TAU THU 01'), 'còn tên tàu');
    assert.equal(await line(page).isHidden(), true);
  }
}, world => { priced(world); world.vessel = { trips: { 11: { vessel: 'TAU THU 01', etd: '2026-09-18', eta: '2026-09-25' } } }; }));

test('Debit note: đọc sổ để xuất không vẽ lại sổ phía sau hộp, nên khung đang gõ dở ở đó còn nguyên', async () => withPage(async ({ page, world }) => {
  await openNote(page);
  await page.evaluate(() => { for (const part of document.querySelectorAll('#app .book-head, #app .debit-open')) part.dataset.dau = 'cu'; });
  theirs(world, price('65000000'));
  assert.ok((await excel(page)).has('198000000'));
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('#app .book-head, #app .debit-open')].every(part => part.dataset.dau === 'cu')), true);
}, priced));

test('Debit note trên điện thoại: Gửi Excel chia sẻ file theo số mới; máy từ chối chia sẻ vì chờ lâu thì tải file về; câu báo và lời nhắn cùng số', async () => withPage(async ({ page, world }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    window.__shared = [];
    navigator.canShare = data => data?.files?.length === 1;
    navigator.share = async data => {
      if (window.__late) throw new DOMException('Must be handling a user gesture', 'NotAllowedError');
      window.__shared.push([navigator.userActivation.isActive, new TextDecoder().decode(await data.files[0].arrayBuffer())]);
    };
  });
  await openNote(page);
  theirs(world, price('65000000'));
  await box(page).locator('.debit-excel').click();
  await settled(page);
  const [[active, xml]] = await page.evaluate(() => window.__shared);
  assert.equal(active, true, 'đọc sổ nhanh thì vẫn trong lượt chạm, máy cho chia sẻ');
  assert.ok(xml.includes('<v>198000000</v>'));
  const done = box(page).locator('.dn4-done');
  assert.match(await done.innerText(), /Đã mở khung gửi file[\s\S]*Sổ vừa đổi: tổng 183\.000\.000 → 198\.000\.000 đ\. File theo số mới\.[\s\S]*tổng 198\.000\.000 đ/);
  await box(page).locator('.dn4-back').click();
  theirs(world, price('75000000'));
  await page.evaluate(() => { window.__late = true; });
  assert.ok((await excel(page)).has('208000000'));
  assert.match(await done.innerText(), /Đã tải file Excel[\s\S]*198\.000\.000 → 208\.000\.000 đ[\s\S]*tổng 208\.000\.000 đ/);
  await box(page).locator('.dn4-back').click();
  // Không đọc được sổ: câu báo thấy được ngay trên hai nút.
  await page.route('**/api/v7/ledger?**', route => route.abort());
  await box(page).locator('.debit-excel').click();
  await box(page).locator('.debit-checks', { hasText: 'mất kết nối' }).waitFor();
  assert.equal(await box(page).locator('.debit-checks').isVisible(), true);
  assert.doesNotMatch(await box(page).innerText(), /Sổ vừa đổi/, 'câu của lần xuất trước không đứng cạnh "Chưa ra file"');
  await page.setViewportSize({ width: 844, height: 390 });   // xoay ngang máy: hộp đổi bố cục, lý do vẫn còn
  await box(page).locator('.dn4.is-wide').waitFor();
  assert.match(await box(page).locator('.debit-checks').innerText(), /^Chưa ra file\..*mất kết nối/);
}, priced));

// Mẫu v3 còn hiện khi máy chủ không trả được cấu hình, hay khi mở bằng ?debit=v3.
const fillV3 = async page => {
  for (const [name, value] of Object.entries({ 'issuer.taxId': '0000000001', 'buyer.legal': 'BUYER LEGAL CO., LTD', 'buyer.address': 'Buyer address', 'payment.beneficiary': 'DEMO LOGISTICS CO.,LTD',
    'payment.bank': 'Sample Bank', 'payment.account': '000111', 'payment.swift': 'BANKXXXX' })) await box(page).locator(`.debit-form [name="${name}"]`).fill(value);
};
test('Debit note mẫu v3 mở sẵn: Excel và bản in theo sổ lúc bấm; đọc sổ hỏng thì không ra file; có cảnh báo mới thì dừng cho xem', async () => withPage(async ({ page, world }) => {
  const made = await outputs(page);
  await openNote(page);
  await fillV3(page);
  await box(page).locator('.debit-ack input').check();
  assert.equal(await box(page).locator('.debit-excel').innerText(), 'Tải Excel');
  theirs(world, price('65000000'));
  assert.ok((await excel(page)).has('198000000'));
  assert.match(await box(page).locator('.debit-checks').innerText(), /Sổ vừa đổi: tổng 183\.000\.000 → 198\.000\.000 đ\. File theo số mới\./);
  theirs(world, price('75000000'));
  await box(page).locator('.debit-print').click();
  await settled(page);
  assert.deepEqual(await made(), [1, 1]);
  assert.match(await printedText(page), /208,000,000/);
  await page.route('**/api/v7/ledger?**', route => route.abort());
  await box(page).locator('.debit-excel').click();
  await box(page).locator('.debit-checks', { hasText: 'mất kết nối' }).waitFor();
  assert.equal(await box(page).locator('.debit-excel').innerText(), 'Tải Excel');
  await page.unroute('**/api/v7/ledger?**');
  theirs(world, now => { Object.assign(now.trips[0], { unit_price_vnd: null, amount_vnd: null, is_missing_price: true }); });
  await box(page).locator('.debit-excel').click();
  await box(page).locator('.debit-checks', { hasText: 'chưa có giá' }).waitFor();
  await settled(page);
  assert.deepEqual(await made(), [1, 1]);
  assert.equal(await box(page).locator('.debit-excel').innerText(), 'Excel bản nháp');
}, v3));

test('Debit note mẫu v3: đã tích xem cảnh báo mà lượt đọc lại sinh cảnh báo khác thì bỏ tích và dừng; cảnh báo cũ thì ra file', async () => withPage(async ({ page, world }) => {
  const made = await outputs(page);
  await openNote(page);
  await fillV3(page);
  await box(page).locator('.debit-ack input').check();
  theirs(world, price('65000000'));
  assert.ok((await excel(page)).has('158000000'));
  theirs(world, price('0'));
  await box(page).locator('.debit-excel').click();
  await box(page).locator('.debit-checks', { hasText: '2 container có đơn giá bằng 0' }).waitFor();
  await settled(page);
  assert.deepEqual(await made(), [1, 0]);
  assert.equal(await box(page).locator('.debit-ack input').isChecked(), false);
  assert.equal(await box(page).locator('.debit-excel').innerText(), 'Excel bản nháp');
}, world => { v3(world); world.legacy[0].current = { ...world.legacy[0].current, unit_price_vnd: '0', counted_vnd: '0' }; }));

// ---- Tên khách ----
const rename = world => { world.customers = [{ id: 1, name: 'Khách Đổi Tên 新名', status: 'active' }]; };
test('Debit note: máy đã mở giấy từ trước khi đổi tên khách thì BILL TO vẫn là tên mới; các lựa chọn khác còn nhớ', async () => withPage(async ({ page, world }) => {
  // Máy này còn giữ tên cũ, như bản trước đã lưu.
  await page.evaluate(() => localStorage.setItem('debit-note:v4:customer:1', JSON.stringify({ customer: { nameEn: 'Khach Thu Sua', nameZh: '旧名' }, issuer: 'Cong Ty Phat Hanh',
    account: 'a000000000001', bill: 'Cong Ty Phat Hanh', accountStatus: true, vat: 'row' })));
  rename(world);
  await reload(page);
  await openNote(page);
  await box(page).locator('.dn4-look').click();
  const info = page.frameLocator('.debit-preview').locator('[data-blk="INFO"]');
  assert.match(await info.innerText(), /BILL TO[\s\S]*Khach Doi Ten 新名[\s\S]*PHAT HANH CO/);
  assert.doesNotMatch(await info.innerText(), /Khach Thu Sua|旧名/);
  const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('debit-note:v4:customer:1')));
  assert.deepEqual(await state(), { issuer: 'Cong Ty Phat Hanh', account: 'a000000000001', bill: 'Cong Ty Phat Hanh', accountStatus: true, vat: 'row' });
  assert.equal(await box(page).locator('[name="vat"]').inputValue(), 'row');
  const file = await excel(page);
  assert.ok(/Khach Doi Ten/i.test(file.xml) && !/Khach Thu Sua/i.test(file.xml));
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  world.customers = [{ id: 1, name: 'Tên Lần Ba', status: 'active' }];   // tên mới không có chữ Hán: chữ Hán cũ cũng mất
  await reload(page);
  await openNote(page);
  await box(page).locator('.dn4-look').click();
  assert.match(await info.innerText(), /Ten Lan Ba\s/);
  assert.doesNotMatch(await info.innerText(), /新名|Khach Doi Ten/);
}, world => { priced(world); world.companyInfo = { available: true, read_at: '2026-11-12T07:05:00+00:00', counts: {},
  accounts: [{ id: 'a000000000001', title: '(VND) NGAN HANG GIA', label: 'VND · NGAN HANG GIA', currency: 'VND', beneficiary: 'CONG TY GIA', address: null, bank: 'TEST BANK', bank_address: null, account: '1234567890', swift: null, lines: [] }],
  customers: [{ name: 'Cong Ty Phat Hanh', company: 'PHAT HANH CO.,LTD', rows: [21, 27], shipper: '', invoice: '', bank: '',
    header: { name: 'PHAT HANH CO.,LTD', address: '9 Đường Giả', tax_id: '0000000009', tel: '028 000 000', email: 'ph@thu.test' } }] }; }));

test('Debit note: khách được đổi tên lúc hộp đang mở thì file, tiêu đề hộp theo tên mới', async () => withPage(async ({ page, world }) => {
  await openNote(page);
  rename(world);
  const file = await excel(page);
  assert.match(file.xml, /Khach Doi Ten 新名/i);
  assert.equal(await box(page).locator('.dn4-head h2').innerText(), 'Debit note · Khách Đổi Tên 新名');
  assert.equal(await line(page).innerText(), 'Sổ vừa đổi. File theo bản mới nhất.');
}, priced));

test('Debit note mẫu v3: khách được đổi tên lúc hộp đang mở thì ô Tên hiển thị theo tên mới; ô đã gõ tên khác thì giữ', async () => withPage(async ({ page, world }) => {
  const name = () => box(page).locator('[name="buyer.display"]');
  await openNote(page);
  await fillV3(page);
  await box(page).locator('.debit-ack input').check();
  rename(world);
  assert.match((await excel(page)).xml, /Khách Đổi Tên 新名/);
  assert.equal(await name().inputValue(), 'Khách Đổi Tên 新名');
  await name().fill('Tên người lập gõ');
  world.customers = [{ id: 1, name: 'Tên Lần Ba', status: 'active' }];
  assert.match((await excel(page)).xml, /Tên người lập gõ/);
  assert.equal(await name().inputValue(), 'Tên người lập gõ');
}, v3));

test('Debit note mẫu v3: ô Tên hiển thị không ai gõ thì theo tên mới của sổ; người lập đã gõ tên khác thì giữ', async () => withPage(async ({ page, world }) => {
  const name = () => box(page).locator('[name="buyer.display"]');
  await openNote(page);
  await fillV3(page);
  await page.keyboard.press('Escape');
  rename(world);
  await reload(page);
  await openNote(page);
  assert.equal(await name().inputValue(), 'Khách Đổi Tên 新名');
  assert.equal(await box(page).locator('[name="buyer.legal"]').inputValue(), 'BUYER LEGAL CO., LTD');
  await name().fill('Tên người lập gõ');
  await page.keyboard.press('Escape');
  world.customers = [{ id: 1, name: 'Tên Lần Ba', status: 'active' }];
  await reload(page);
  await openNote(page);
  assert.equal(await name().inputValue(), 'Tên người lập gõ');
}, v3));
