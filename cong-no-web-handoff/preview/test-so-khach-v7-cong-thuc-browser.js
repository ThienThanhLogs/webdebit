/* Trình duyệt (Playwright) cho công thức của ô máy tính trên Sổ khách (CONG-THUC-O-01, specs/v7-cong-thuc-o.md). Máy chủ giả, dữ liệu
 * giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage } = require('./so-khach-v7-browser-world');

const OCEAN = 40, EXTRA = 41;
const trip = (id, day, container, extra = {}) => ({ id, month: '2026-09-01', container, carrier: 'Tàu thử', shipper: 'Chủ thử',
  event_date: `2026-09-${day}`, origin: 'Nơi A', destination: 'Nơi B', unit_price_vnd: '40000000', other_fee_vnd: null, amount_vnd: '40000000',
  status: 'confirmed', is_missing_price: false, is_fee_only: false, editable: true, info_editable: true, deleted: false, fee_lines: [], ...extra });
const book = world => {
  world.todayMonth = '2026-09-01';
  world.feeTypes.push({ id: OCEAN, name: 'Cước tàu', kind: 'service', sign: 'negative', system_key: 'ocean', active: true, sort: 103 },
    { id: EXTRA, name: 'Phí phát sinh', kind: 'service', sign: 'positive', system_key: null, active: true, sort: 60 });
  world.feeColumns = [];
  world.bookColumns = [EXTRA, OCEAN];
  world.vat = [{ from_month: '2026-09-01', base: 'row' }];
  world.legacy = [];
  const lines = [{ id: 901, fee_type_id: OCEAN, amount_vnd: '-20000000', note: null }, { id: 902, fee_type_id: EXTRA, amount_vnd: '1000000', note: null }];
  world.trips = [trip(31, '02', 'DEMU1000001', { fee_lines: lines, other_fee_vnd: '-19000000', domestic_vnd: '13000000',
    vat_vnd: '1680000', amount_vnd: '22680000' }), trip(32, '03', 'DEMU1000002', { vat_vnd: '3200000', amount_vnd: '43200000' }),
    trip(33, '04', 'DEMU1000003', { unit_price_vnd: null, amount_vnd: null, is_missing_price: true })];
};
const row = (page, id) => page.locator(`tr[data-row="trip-${id}"]`);
const box = page => page.locator('#cong-thuc-o');
const amount = (page, id) => row(page, id).locator('td.trip-amount');
// Chữ đang thấy: bỏ tên ô chỉ dành cho trình đọc màn hình.
const shown = page => page.evaluate(() => {
  const el = document.querySelector('#cong-thuc-o');
  if (!el || el.hidden) return null;
  const copy = el.cloneNode(true);
  for (const node of copy.querySelectorAll('.calc-name')) node.remove();
  return copy.textContent;
});

test('Bấm Thành tiền, VAT, DV hải quan: công thức một dòng, ô nguồn viền cùng màu với số của nó', async () => withPage(async ({ page }) => {
  await amount(page, 31).click({ position: { x: 12, y: 10 } });
  assert.equal(await shown(page), '= 7.000.000 + 13.000.000 + 1.000.000 + 1.680.000');
  assert.equal(await box(page).textContent(), '= DV hải quan 7.000.000 + Nội địa 13.000.000 + Phí phát sinh 1.000.000 + VAT 1.680.000');
  // Đúng bốn ô được viền, mỗi ô cùng màu với số của nó trong công thức; ô đang chọn khác màu với mọi ô nguồn.
  const pairs = await page.evaluate(() => {
    const row = document.querySelector('tr[data-row="trip-31"]');
    const cells = [...row.querySelectorAll('td.calc-src')].map(td => [td.textContent.trim(), getComputedStyle(td).outlineColor]);
    const numbers = [...document.querySelectorAll('#cong-thuc-o b')].map(b => [b.lastChild.textContent, getComputedStyle(b).color]);
    return { cells, numbers, own: getComputedStyle(row.querySelector('td.calc-on')).outlineColor };
  });
  assert.deepEqual(pairs.cells, pairs.numbers);
  assert.equal(new Set([...pairs.cells.map(([, color]) => color), pairs.own]).size, 5);
  // Khung nằm ngay dưới ô, thẳng mép phải.
  const placed = async td => {
    const [cell, frame] = [await td.boundingBox(), await box(page).boundingBox()];
    assert.ok(Math.abs(cell.x + cell.width - frame.x - frame.width) < 1, 'thẳng mép phải ô');
    assert.ok(frame.y >= cell.y + cell.height && frame.y < cell.y + cell.height + 6, 'ngay dưới ô');
    assert.ok(frame.height < 40, 'một dòng');
  };
  await placed(amount(page, 31));

  await row(page, 31).locator('td.vat').click();
  assert.equal(await shown(page), '= (7.000.000 + 13.000.000 + 1.000.000) × 8%');
  await row(page, 31).locator('td.price-part.calc').click();
  assert.equal(await shown(page), '= 40.000.000 − 20.000.000 − 13.000.000');
  assert.equal(await page.locator('td.calc-on').count(), 1);
  // Chuyến chưa nhập cước tàu: lấy Giá trọn gói. Chuyến chưa giá: ô trống, không bấm được.
  await amount(page, 32).click({ position: { x: 12, y: 10 } });
  assert.equal(await shown(page), '= 40.000.000 + 3.200.000');
  await placed(amount(page, 32));
  await amount(page, 31).click({ position: { x: 12, y: 10 } });
  await placed(amount(page, 31));   // công thức dài mở sau công thức ngắn: không xuống dòng theo vị trí lần trước
  assert.equal(await row(page, 33).locator('td.calc').count(), 0);
  // Bấm chỗ khác thì đóng, không còn ô nào viền; không có lệnh nào được gửi.
  await page.locator('.trip-card h2, .trip-card h3').first().click();
  assert.equal(await shown(page), null);
  assert.equal(await page.locator('td.calc-src, td.calc-on').count(), 0);
}, book));

test('Bàn phím: mũi tên lên xuống đổi công thức theo ô, Esc đóng, Enter mở lại', async () => withPage(async ({ page }) => {
  await amount(page, 31).click({ position: { x: 12, y: 10 } });
  await page.keyboard.press('ArrowDown');
  assert.equal(await shown(page), '= 40.000.000 + 3.200.000');
  assert.equal(await amount(page, 32).getAttribute('aria-describedby'), 'cong-thuc-o');
  await page.keyboard.press('Escape');
  assert.equal(await shown(page), null);
  await page.keyboard.press('Enter');
  assert.equal(await shown(page), '= 40.000.000 + 3.200.000');
  await page.keyboard.press('ArrowUp');
  assert.equal(await shown(page), '= 7.000.000 + 13.000.000 + 1.000.000 + 1.680.000');
  // Tab tới nút ⋯ của dòng: công thức đóng, nút dùng như trước.
  await page.keyboard.press('Tab');
  assert.equal(await shown(page), null);
  assert.ok(await page.evaluate(() => document.activeElement.matches('tr[data-row="trip-31"] .row-more')));
}, book));

test('Kéo chọn vùng để chép như trước, công thức không chen vào', async () => withPage(async ({ page }) => {
  const [from, to] = [await amount(page, 31).boundingBox(), await amount(page, 32).boundingBox()];
  await page.mouse.move(from.x + 12, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(to.x + 12, to.y + 10, { steps: 4 });
  await page.mouse.up();
  assert.equal(await page.locator('td.cell-range').count(), 2);
  assert.equal(await shown(page), null);
}, book));

// Ca riêng, không kéo chọn trước: bảng rộng hơn khung (phông Linux) thì trình duyệt tự cuộn ngang lúc kéo, sự kiện cuộn cuối tới trễ
// sau cú bấm và đóng danh sách. Bấm bằng tọa độ cũng vì vậy: locator.click() cuộn ngang bảng trước khi bấm.
test('Bấm nút ⋯ của dòng mở danh sách việc, không mở công thức', async () => withPage(async ({ page }) => {
  const more = await row(page, 31).locator('.row-more').boundingBox();
  await page.mouse.click(more.x + more.width / 2, more.y + more.height / 2);
  assert.equal(await page.locator('.row-menu:not([hidden])').count(), 1);
  assert.equal(await page.locator('td.calc-on').count(), 0);
}, book));

test('Dòng sổ gốc ghi số khác phép cộng: nói là số ghi sẵn, không bịa công thức', async () => withPage(async ({ page }) => {
  const legacy = page.locator('tr.legacy[data-row] td.trip-amount.calc').first();
  await legacy.click({ position: { x: 12, y: 10 } });
  assert.equal(await shown(page), 'Số ghi sẵn, không cộng từ các ô');
  assert.equal(await page.locator('td.calc-src').count(), 0);
}, world => {
  const line = world.legacy.find(item => item.kind === 'trip' && item.current?.unit_price_vnd != null);
  line.current.counted_vnd = String(BigInt(line.current.unit_price_vnd) + 12345n);
}));
