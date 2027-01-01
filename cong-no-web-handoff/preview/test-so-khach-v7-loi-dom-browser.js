/* Trình duyệt (Playwright): đường nhập mới ?nhap-loi=1 trên trang thật (NHAP-LIEU-01 chặng 3, specs/so-khach-loi-nhap.md mục 6, 9, 10).
 * Bộ gửi là so-khach-v7-loi-gui.js thật, máy chủ là bộ giả của test. Dữ liệu giả, không chạm DB hay Sheet. */
process.env.WEBDEBIT_NHAP_LOI = '1';   // đọc lúc nạp so-khach-v7-browser-world
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, posts, settled } = require('./so-khach-v7-browser-world');

const trip = (id, more = {}) => ({ id, month: '2026-09-01', container: `DEMU10000${id}`, carrier: 'Tàu thử', event_date: `2026-09-${String(id).padStart(2, '0')}`, origin: 'Nơi A', destination: 'Nơi B',
  unit_price_vnd: null, other_fee_vnd: null, amount_vnd: null, status: 'confirmed', is_missing_price: true, is_fee_only: false, editable: true, info_editable: true, deleted: false, ...more });
const before = trip(90, { month: '2026-08-01', event_date: '2026-08-20', unit_price_vnd: '70000000', amount_vnd: '70000000', is_missing_price: false });
const five = world => { world.legacy = []; world.trips = [before, ...[11, 12, 13, 14, 15].map(id => trip(id))]; };

const price = (page, id) => page.locator(`tr[data-row="trip-${id}"]>td.unit-price`);
const type = async (page, ...keys) => { for (const key of keys) await (/^\d+$/.test(key) ? page.keyboard.type(key) : page.keyboard.press(key)); };
const text = async locator => (await locator.innerText()).replace(/\s+/g, ' ').trim();
const sent = world => posts(world).filter(([path]) => path.endsWith('/price')).map(([, body]) => [body.trip_id, body.unit_price_vnd]);
const tray = page => page.locator('.loi-cuoi .loi-so').allInnerTexts();
const at = page => page.evaluate(() => {
  const el = document.activeElement, cell = el?.closest?.('td');
  if (!cell) return el === document.body ? 'không ô nào' : el.className;
  return cell.matches('.unit-total') ? 'ô dừng' : cell.closest('tr').dataset.row;
});
// Người khác vừa ghi sổ: máy chủ đổi, trang được báo rồi đọc lại.
async function theirs(page, world, change) {
  const { reads } = world;
  change();
  world.version += 1;
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('v7:books-changed', { detail: { customers: null } })));
  for (const end = Date.now() + 5000; world.reads === reads && Date.now() < end;) await page.waitForTimeout(50);
  await settled(page);
}
const row = (world, id) => world.trips.find(item => item.id === id);
const SHUFFLE = {
  'chuyến mới chen giữa 12 và 13': world => world.trips.push(trip(50, { event_date: '2026-09-12' })),
  'chuyến 13 bị xóa': world => { row(world, 13).deleted = true; },
  'chuyến 14 đổi ngày chen lên trên 13': world => { row(world, 14).event_date = '2026-09-12'; },
};

test('gõ giá rồi Enter dọc cột: mỗi giá một lệnh, đúng chuyến; giá lạ chờ ở ô, → Enter mới ghi', async () => withPage(async ({ page, world }) => {
  await price(page, 11).focus();
  await type(page, '72000000', 'Enter', '800000', 'Enter', '74000000', 'Enter');
  await settled(page);
  assert.deepEqual([sent(world), await text(price(page, 12)), await at(page)], [[[11, '72000000'], [13, '74000000']], '800.000 ?', 'trip-14']);
  await price(page, 12).click();
  await type(page, 'ArrowRight', 'Enter');
  await settled(page);
  assert.deepEqual([sent(world).at(-1), await text(price(page, 12)), await at(page)], [[12, '800000'], '800.000', 'trip-14']);
}, five));

test('bảng đổi trước chữ số đầu: không lệnh nào, số vào khay; bấm số rồi chọn ô, Enter thì đúng một lệnh', async () => {
  for (const [name, change] of Object.entries(SHUFFLE)) await withPage(async ({ page, world }) => {
    await price(page, 12).click();
    await type(page, '72000000', 'Enter');
    await settled(page);
    await theirs(page, world, () => change(world));
    await type(page, '74000000', 'Enter');
    await settled(page);
    assert.deepEqual([sent(world), await tray(page), await at(page)], [[[12, '72000000']], ['74.000.000'], 'ô dừng'], name);
    await price(page, 15).click();   // cú bấm ngay sau khi dừng đặt số đầu tiên của lượt dừng vào ô; chưa Enter thì chưa ghi
    assert.deepEqual([await price(page, 15).locator('input').inputValue(), sent(world).length], ['74000000', 1], name);
    await type(page, 'Enter');
    await settled(page);
    assert.deepEqual([sent(world), await tray(page)], [[[12, '72000000'], [15, '74000000']], []], name);
  }, five);
});

test('bảng đổi sau chữ số đầu: đúng một lệnh, đủ chữ số, đúng chuyến đang gõ', async () => {
  for (const [name, change] of Object.entries(SHUFFLE).filter(([key]) => !key.includes('13 bị xóa'))) await withPage(async ({ page, world }) => {
    await price(page, 13).click();
    await type(page, '740');
    change(world);
    world.version += 1;
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('v7:books-changed', { detail: { customers: null } })));
    await page.waitForTimeout(600);
    await type(page, '00000', 'Enter');
    await settled(page);
    assert.deepEqual(sent(world), [[13, '74000000']], name);
  }, five);
});

test('người khác vừa ghi đúng ô đó: hiện số của mình và số của họ; "Ghi số của tôi" gửi lại, "Giữ số đang có" thì thôi', async () => {
  for (const [button, book, orders] of [['.loi-ghi', '72000000', 1], ['.loi-giu', '75000000', 0]]) await withPage(async ({ page, world }) => {
    await price(page, 11).click();
    await type(page, '72000000');
    row(world, 11).unit_price_vnd = '75000000';
    Object.assign(row(world, 11), { amount_vnd: '75000000', is_missing_price: false });
    world.version += 1;
    world.failNext = { error: 'CELL_CHANGED' };
    await type(page, 'Enter');
    await settled(page);
    assert.match(await text(price(page, 11)), /72\.000\.000 chưa lưu · sổ đang có 75\.000\.000/);
    const first = sent(world).length;
    await price(page, 11).locator(button).click();
    await settled(page);
    assert.deepEqual([sent(world).length - first, row(world, 11).unit_price_vnd], [orders, book]);
  }, five);
});

test('bộ gõ tiếng Việt đang ghép chữ: Enter của bộ gõ không ghi, không đi', async () => withPage(async ({ page, world }) => {
  await price(page, 11).click();
  await type(page, '72');
  await page.evaluate(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })));
  assert.deepEqual([sent(world), await at(page)], [[], 'trip-11']);
}, five));

test('tải lại trang lúc còn số chưa ghi thì trình duyệt hỏi trước', async () => withPage(async ({ page }) => {
  const asked = () => page.evaluate(() => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; });
  assert.equal(await asked(), false);
  await price(page, 11).click();
  await type(page, '800000', 'Enter');
  assert.equal(await asked(), true);
}, five));

test('một chuyến bị chen, số ở khay: × bỏ được số đó, không lệnh nào gửi', async () => withPage(async ({ page, world }) => {
  await price(page, 12).click();
  await type(page, '72000000', 'Enter');
  await settled(page);
  await theirs(page, world, () => SHUFFLE['chuyến 13 bị xóa'](world));
  await type(page, '74000000', 'Enter', '75000000', 'Enter');
  assert.deepEqual(await tray(page), ['74.000.000', '75.000.000']);
  await page.locator('.loi-cuoi .loi-bo').first().click();
  await settled(page);
  assert.deepEqual([await tray(page), sent(world)], [['75.000.000'], [[12, '72000000']]]);
}, five));

// Điện thoại không gõ giá trong bảng: bấm hàng mở khung chi tiết, đường mới không được chen vào.
test('màn hẹp 390px: bấm hàng không mở ô nhập, không gửi lệnh', async () => withPage(async ({ page, world }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('tr[data-row="trip-11"] .ph-cont').click();
  assert.deepEqual([await page.locator('.ph-sheet').count(), await page.locator('input[data-loi]').count(), posts(world)], [1, 0, []]);
}, five));
