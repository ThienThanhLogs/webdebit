/* Trình duyệt (Playwright) cho bỏ VAT của riêng một chuyến ở Sổ khách (VAT-MOT-CHUYEN-01, specs/v7-so-vat.md): chuột phải ở ô VAT, menu ⋯ của
 * dòng, tính lại, dòng sổ gốc, Lịch sử, debit note, máy chủ từ chối. Máy chủ giả (cùng luật với SQL), dữ liệu giả. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { clock, withPage, reload, settled, viewMonth } = require('./so-khach-v7-browser-world');
const V4 = { ...require('./debit-note-config-thu.js'), template: 'v4' };

// Tháng 9 tính VAT 8% trên đơn giá: chuyến web 11 (50.000.000), chuyến web 12 (50.000.000), dòng sổ gốc 22 (90.000.000 + 3.000.000).
const withVat = world => {
  world.trips = [{ ...world.trips[0], cell_notes: {}, vat_vnd: '4000000', amount_vnd: '54000000' },
    { ...world.trips[0], id: 12, container: 'DEMU1234568', cell_notes: {}, vat_vnd: '4000000', amount_vnd: '54000000' }];
  world.vat = [{ from_month: '2026-09-01', base: 'price' }];
  world.legacy.forEach(row => { row.cell_notes = {}; if (row.id === 22) row.vat_vnd = '7200000'; });
};
const cellOf = async (page, row, name) => {
  const index = await page.evaluate(text => [...document.querySelectorAll('.trip-card .ledger-head th')].findIndex(th => th.textContent.trim().startsWith(text)), name);
  assert.ok(index > 0, `bảng không có cột ${name}`);
  return page.locator(`tr[data-row="${row}"]>td`).nth(index);
};
const read = async (page, row) => [await (await cellOf(page, row, 'VAT')).innerText(), (await (await cellOf(page, row, 'Thành tiền')).innerText()).trim()];
const menu = page => page.locator('.cn-menu-item');
const rightClick = async (page, row, name = 'VAT') => (await cellOf(page, row, name)).click({ button: 'right' });
const sent = world => world.requests.filter(item => item.path === '/api/v7/trips/vat').map(({ body }) => [body.target, body.skip]);
const OFF = 'Không tính VAT chuyến này', ON = 'Tính lại VAT chuyến này';

test('Chuột phải ô VAT: bỏ VAT đúng một chuyến, chuyến khác giữ; bấm lại thì tính lại như cũ', async () => withPage(async ({ page, world }) => {
  await viewMonth(page, '2026-09');
  assert.deepEqual(await read(page, 'trip-11'), ['4.000.000', '54.000.000']);
  await rightClick(page, 'trip-11');
  assert.deepEqual(await menu(page).allInnerTexts(), [OFF, 'Thêm ghi chú']);
  await menu(page).first().click();
  await settled(page);
  assert.deepEqual(sent(world), [[{ trip_id: 11 }, true]]);
  assert.deepEqual(await read(page, 'trip-11'), ['Không VAT', '50.000.000']);
  assert.deepEqual(await read(page, 'trip-12'), ['4.000.000', '54.000.000']);
  assert.deepEqual(await page.evaluate(() => [...new Set([...document.querySelectorAll('.trip-list tr[data-row]')].map(tr => tr.offsetHeight))]), [35]);
  // Chữ nằm trọn trong ô, không bị cắt "…".
  assert.equal(await (await cellOf(page, 'trip-11', 'VAT')).evaluate(td => td.scrollWidth <= td.clientWidth), true);
  await reload(page);
  await viewMonth(page, '2026-09');
  assert.deepEqual(await read(page, 'trip-11'), ['Không VAT', '50.000.000']);
  await rightClick(page, 'trip-11');
  assert.deepEqual(await menu(page).allInnerTexts(), [ON, 'Thêm ghi chú']);
  await menu(page).first().click();
  await settled(page);
  assert.deepEqual(await read(page, 'trip-11'), ['4.000.000', '54.000.000']);
  assert.deepEqual(sent(world).at(-1), [{ trip_id: 11 }, false]);
}, withVat));

test('Menu ⋯ của dòng cũng có mục này; dòng sổ gốc bỏ được; ô khác chuột phải thì chỉ có ghi chú', async () => withPage(async ({ page, world }) => {
  await viewMonth(page, '2026-09');
  await rightClick(page, 'trip-11', 'Đơn giá');
  assert.deepEqual(await menu(page).allInnerTexts(), ['Thêm ghi chú']);
  await page.keyboard.press('Escape');
  await page.locator('.row-more[data-more="legacy:22"]').click();
  await menu(page).filter({ hasText: OFF }).click();
  await settled(page);
  assert.deepEqual(sent(world), [[{ legacy_row_id: 22 }, true]]);
  assert.deepEqual(await read(page, 'legacy-22'), ['Không VAT', '93.000.000']);
}, withVat));

test('Sổ hay tháng không tính VAT: không có mục bỏ VAT ở menu nào', async () => withPage(async ({ page }) => {
  await viewMonth(page, '2026-09');
  await page.locator('.row-more[data-more="trip:11"]').click();
  assert.equal(await menu(page).filter({ hasText: 'VAT' }).count(), 0);
}, world => { withVat(world); world.vat = []; world.trips.forEach(trip => { trip.vat_vnd = '0'; trip.amount_vnd = '50000000'; }); }));

test('Máy chủ từ chối: ô về số cũ và sổ nói chuyến nào chưa lưu', async () => withPage(async ({ page, world }) => {
  await viewMonth(page, '2026-09');
  await rightClick(page, 'trip-11');
  world.vat = [];   // người khác vừa tắt VAT của tháng
  await menu(page).first().click();
  await settled(page);
  assert.match(await page.locator('body').innerText(), /Chưa lưu lệnh bỏ VAT của \S+: Tháng này sổ không tính VAT/);
}, withVat));

test('Còn phiếu thu chưa rõ kết quả: bấm bỏ VAT thì sổ nói phải Thử lại trước, không im lặng; số giữ nguyên, không gửi gì', async () => withPage(async ({ page, world }) => {
  await viewMonth(page, '2026-09');
  const entry = page.locator('.entry-drawer');
  await page.locator('.entry-open').click();
  await entry.locator('.receipt-date').fill(`${clock.slice(8, 10)}/${clock.slice(5, 7)}/${clock.slice(0, 4)}`);
  await entry.locator('.receipt-amount').fill('5000000');
  await entry.locator('.receipt-amount').press('Enter');
  await page.route('**/api/v7/receipts', route => route.abort(), { times: 1 });
  await entry.locator('.receipt-save').click();
  await entry.locator('.entry-retry').waitFor();
  await entry.locator('.entry-close').click();
  await entry.waitFor({ state: 'hidden' });
  await rightClick(page, 'trip-11');
  await menu(page).first().click();
  await page.locator('.book-status', { hasText: 'Còn thao tác chưa rõ kết quả. Thử lại thao tác đó trước.' }).waitFor({ timeout: 5000 });
  assert.deepEqual(await read(page, 'trip-11'), ['4.000.000', '54.000.000']);
  assert.deepEqual(sent(world), []);
}, withVat));

test('Lịch sử nói VAT và Thành tiền trước → sau', async () => withPage(async ({ page }) => {
  await viewMonth(page, '2026-09');
  await rightClick(page, 'trip-11');
  await menu(page).first().click();
  await settled(page);
  await page.locator('.history-toggle').evaluate(element => element.click());
  const event = page.locator('.history-items li', { hasText: 'VAT' }).first();
  await event.waitFor();
  assert.match(await event.innerText(), /VAT: 4\.000\.000 → Không VAT · Thành tiền: 54\.000\.000 → 50\.000\.000/);
}, withVat));

test('Debit note: chuyến đã bỏ VAT in "–" ở cột VAT và Amount không có VAT; chuyến khác giữ VAT', async () => withPage(async ({ page }) => {
  await viewMonth(page, '2026-09');
  await rightClick(page, 'trip-11');
  await menu(page).first().click();
  await settled(page);
  await page.locator('#thang-2026-09 .debit-open').click();
  await page.locator('.debit-dialog .dn4-look').click();
  const sheet = page.frameLocator('.debit-preview').locator('[data-page]').first();
  await sheet.waitFor();
  const of = async container => (await sheet.locator('[data-row]', { hasText: container }).innerText()).trim().split(/\s+/).slice(-2);
  assert.deepEqual(await of('DEMU1234568'), ['4,000,000', '54,000,000']);
  assert.deepEqual(await of(await page.locator('tr[data-row="trip-11"]>td').nth(1).innerText()), ['–', '50,000,000']);
}, world => { withVat(world); world.debitConfig = V4; }));
