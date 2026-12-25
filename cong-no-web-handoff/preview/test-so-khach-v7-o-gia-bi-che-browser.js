/* Trình duyệt (Playwright): ba lỗi lúc gõ ở Sổ khách. Test viết trước bản sửa (SUA-LOI-01).
 * 1. Gõ giá xuống danh sách thì ô đang gõ nằm dưới dòng tổng dính đáy màn.
 * 2. Phiếu thu mới tự điền ngày hôm nay, quên sửa là phiếu vào sai ngày, sai tháng. Người dùng chốt 25/12/2026: để trống, thêm nút
 *    "Hôm nay" (SO-KHACH-MOT-TO-01).
 * 3. Bảng giá, bước "Ai tính giá TT?": tên gõ ở ô "Tên khác" mà chưa bấm "Thêm" thì bị bỏ, không câu nào báo.
 * Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { clock, withPage, posts, settled } = require('./so-khach-v7-browser-world');

// ---- 1. Ô đang đứng không được nằm dưới phần dính ----

// 30 chuyến chưa giá và ba phiếu thu trong tháng: đủ dài để trang phải cuộn khi đi xuống.
const longBook = world => {
  world.trips = Array.from({ length: 30 }, (_, index) => ({ id: 100 + index, month: '2026-09-01', container: `DEMU${1000000 + index}`, carrier: 'Tàu thử',
    event_date: `2026-09-${String(index % 28 + 1).padStart(2, '0')}`, origin: 'Nơi A', destination: 'Nơi B', unit_price_vnd: null, other_fee_vnd: null,
    amount_vnd: null, status: 'confirmed', is_missing_price: true, is_fee_only: false, editable: true, info_editable: true, deleted: false }));
  world.legacy = [];
  world.receipts = [1, 2, 3].map(n => ({ id: n, pid: `PH-00${n}`, date: `2026-09-0${n}`, method: 'THU TIỀN', amount_vnd: `${n}000000`,
    reference: null, voided_by_event: null, allocations: [] }));
};
// Trang cuộn mượt (CI Linux) thì chờ đứng yên rồi mới đo.
const still = page => page.evaluate(() => new Promise(done => {
  let last = NaN, same = 0;
  const tick = () => { if (scrollY === last) same += 1; else { same = 0; last = scrollY; } if (same > 8) done(); else requestAnimationFrame(tick); };
  tick();
}));
// Playwright coi ô bị che vẫn là "nhìn thấy": hỏi trang cái gì nằm trên cùng ở giữa ô. `by` là phần dính đang che, rỗng là không bị che.
const focusedAt = page => page.evaluate(() => {
  const el = document.activeElement, box = el.getBoundingClientRect();
  const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  const over = hit && !el.contains(hit) ? ['.trip-foot', '.ledger-head', '.trip-head-scroll', '.trip-toolbar', '.month-chips', '.book-head', '.topbar', '#demo-banner']
    .find(layer => hit.closest(layer)) : '';
  const rows = [...document.querySelectorAll('.trip-list tr[data-row]')];
  return { trip: rows.indexOf(el.closest('tr')) + 1, by: hit ? (over ?? '') : 'ngoài màn' };
});
const coveredTrips = stops => [...new Set(stops.filter(stop => stop.by).map(stop => `chuyến ${stop.trip} dưới ${stop.by}`))];
async function openBook(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.locator('.trip-list td.unit-price').first().waitFor();
  await settled(page);
  await still(page);
}

for (const [width, height] of [[1280, 560], [1919, 893]]) {
  test(`${width}×${height}: gõ giá rồi Enter xuống danh sách, ô kế tiếp không nằm dưới dòng tổng`, async () => withPage(async ({ page }) => {
    await openBook(page, width, height);
    await page.locator('.trip-list td.unit-price').first().click();
    const input = page.locator('.trip-list td.unit-price input'), stops = [];
    for (let step = 0; step < 22; step += 1) {
      if (!await input.count()) await page.keyboard.press('4');   // gõ chữ số vào ô là mở ô (GIA-O-01)
      await input.waitFor();
      await still(page);
      stops.push(await focusedAt(page));
      await input.fill('45.000.000');
      await input.press('Enter');
      await settled(page);
      await still(page);
    }
    assert.deepEqual(coveredTrips(stops), []);
  }, longBook));
}

test('1280×560: mũi tên xuống rồi lên, ô đang đứng luôn thấy', async () => withPage(async ({ page }) => {
  await openBook(page, 1280, 560);
  await page.locator('.trip-list td.unit-price').first().focus();
  const stops = [];
  for (const key of [...Array(14).fill('ArrowDown'), ...Array(14).fill('ArrowUp')]) {
    await page.keyboard.press(key);
    await still(page);
    stops.push(await focusedAt(page));
  }
  assert.deepEqual(coveredTrips(stops), []);
}, longBook));

test('1280×560: Tab đi qua mọi chỗ đứng của các hàng, kể cả ô tích và nút ⋯, không chỗ nào nằm dưới dòng tổng', async () => withPage(async ({ page }) => {
  await openBook(page, 1280, 560);
  await page.locator('.trip-list td.unit-price').first().focus();
  const stops = [];
  for (let step = 0; step < 150; step += 1) {
    await page.keyboard.press('Tab');
    await still(page);
    stops.push(await focusedAt(page));
    if (stops.at(-1).trip > 9) break;
  }
  assert.ok(stops.at(-1).trip > 9, 'Tab đã đi quá hàng thứ 9');
  assert.deepEqual(coveredTrips(stops), []);
}, longBook));

test('1280×560: Shift+Tab đi ngược lên, nút ⋯ của hàng trên không nằm dưới tiêu đề cột', async () => withPage(async ({ page }) => {
  await openBook(page, 1280, 560);
  const row = page.locator('.trip-list tr[data-row]').nth(19);
  await row.locator('td').first().evaluate(td => td.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await row.locator('.row-pick').evaluate(box => box.focus({ preventScroll: true }));
  await page.keyboard.press('Shift+Tab');
  await still(page);
  assert.deepEqual(await focusedAt(page), { trip: 19, by: '' });
}, longBook));

// ---- 2. Ngày thu của phiếu mới ----

test('phiếu mới để trống Ngày thu; quên ngày thì không sang bước xem lại, "Hôm nay" điền bằng một cú bấm', async () => withPage(async ({ page, world }) => {
  const drawer = page.locator('.entry-drawer'), date = drawer.locator('.receipt-date');
  await page.locator('.entry-open').first().click();
  assert.equal(await date.inputValue(), '', 'máy không đoán ngày khách trả');
  await drawer.locator('.receipt-amount').fill('12.000.000');
  await drawer.locator('.receipt-amount').press('Enter');
  assert.equal(await drawer.locator('.receipt-date-error').innerText(), 'Nhập ngày thu, hoặc tích "Không rõ ngày".');
  assert.equal(await drawer.locator('.entry-review').isHidden(), true);
  await drawer.getByRole('button', { name: 'Hôm nay' }).click();
  assert.equal(await date.inputValue(), `${clock.slice(8, 10)}/${clock.slice(5, 7)}/${clock.slice(0, 4)}`);
  await drawer.locator('.receipt-amount').press('Enter');
  await drawer.locator('.entry-review').waitFor();
  assert.deepEqual(posts(world), [], 'chưa lệnh ghi nào');
}));

// ---- 3. "Ai tính giá TT?": tên đã gõ mà chưa bấm "Thêm" ----

const DIALOG = '.price-table-dialog';
const ttBook = world => {
  const rate = (tier, unit) => ({ location: 'DAK LAK', destination: '', tier, unit_price_vnd: unit });
  world.priceTable = { tt_shippers: ['HOA SEN 88'], locations: [{ name: 'DAK LAK', aliases: [] }],
    periods: [{ valid_from: '2026-10-10', valid_to: null, rates: [rate('khach', '6000000'), rate('tt', '7000000')] }] };
  world.bookShippers = [{ name: 'HOA SEN 88', tier: 'tt', trip_count: 5 }, { name: 'BIỂN XANH', tier: 'khach', trip_count: 7 }];
  world.clock = '2026-11-05T03:00:00Z';
};
async function openShippers(page) {
  await page.click('.trip-tools .price-table-open');
  await page.click(`${DIALOG} .price-ship-open`);
  await page.locator('#pm-ship-new').waitFor();
}
// Bấm "Tiếp tục" rồi chờ khung đổi màn (bước xem lại đã tính xong, hay về màn đọc); trả ai tính giá TT trong lệnh xem lại, chưa hỏi thì null.
async function proceed(page, world) {
  await page.click(`${DIALOG} .price-table-save`);
  await page.locator(`${DIALOG} :is(.price-review-save:not([disabled]), .pm-view)`).first().waitFor();
  const preview = posts(world).filter(([path]) => path === '/api/v7/price-table/preview').at(-1);
  return preview ? [...preview[1].price_table.tt_shippers].sort() : null;
}

test('tích một shipper, gõ thêm một tên rồi bấm Tiếp tục (chưa bấm Thêm): tên đã gõ vẫn được tính giá TT', async () => withPage(async ({ page, world }) => {
  await openShippers(page);
  await page.locator(`${DIALOG} .price-ship-tick[data-name="BIỂN XANH"]`).check();
  await page.fill('#pm-ship-new', 'SAO MAI');
  assert.deepEqual(await proceed(page, world), ['BIỂN XANH', 'HOA SEN 88', 'SAO MAI']);
}, ttBook));

test('chỉ gõ một tên rồi bấm Tiếp tục: sang bước xem lại có tên đó, không lặng lẽ về màn đọc', async () => withPage(async ({ page, world }) => {
  await openShippers(page);
  await page.fill('#pm-ship-new', 'SAO MAI');
  assert.deepEqual(await proceed(page, world), ['HOA SEN 88', 'SAO MAI']);
}, ttBook));

test('gõ một tên rồi tích shipper khác: chữ đã gõ còn nguyên trong ô', async () => withPage(async ({ page }) => {
  await openShippers(page);
  await page.fill('#pm-ship-new', 'SAO MAI');
  await page.locator(`${DIALOG} .price-ship-tick[data-name="BIỂN XANH"]`).check();
  assert.equal(await page.locator('#pm-ship-new').inputValue(), 'SAO MAI');
}, ttBook));

// Gõ đúng tên của ô rồi bấm ô đó: ý sau cùng là cú bấm ở ô, chữ còn trong ô "Tên khác" không được thêm lại.
for (const typed of ['HOA SEN 88', 'hoa sen 88 ']) {
  test(`gõ "${typed}" rồi bỏ tích HOA SEN 88 và tích BIỂN XANH: "Tiếp tục" không thêm lại shipper vừa bỏ`, async () => withPage(async ({ page, world }) => {
    await openShippers(page);
    await page.fill('#pm-ship-new', typed);
    await page.locator(`${DIALOG} .price-ship-tick[data-name="HOA SEN 88"]`).uncheck();
    assert.equal(await page.locator('#pm-ship-new').inputValue(), '');
    await page.locator(`${DIALOG} .price-ship-tick[data-name="BIỂN XANH"]`).check();
    assert.deepEqual(await proceed(page, world), ['BIỂN XANH']);
  }, ttBook));
}

test('gõ tên rồi chỉ bỏ tích đúng tên đó: "Tiếp tục" đưa shipper về giá khách, không thêm lại', async () => withPage(async ({ page, world }) => {
  await openShippers(page);
  await page.fill('#pm-ship-new', 'HOA SEN 88');
  await page.locator(`${DIALOG} .price-ship-tick[data-name="HOA SEN 88"]`).uncheck();
  assert.deepEqual(await proceed(page, world), []);
  assert.match(await page.locator(`${DIALOG} .price-table-panel`).innerText(), /Về giá khách\s+HOA SEN 88/);
}, ttBook));
