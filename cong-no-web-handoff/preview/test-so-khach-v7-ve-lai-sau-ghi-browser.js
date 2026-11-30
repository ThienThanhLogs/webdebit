/* Trình duyệt (Playwright): sổ đọc lại sau lệnh ghi (hay lượt tự cập nhật) không được tự ghi ô đang gõ dở, không xóa chữ
 * đang gõ, và không để màn chưa vẽ số mới gửi lệnh lần nữa (sửa PR 732). Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { clock, withPage, posts, settled, viewMonth } = require('./so-khach-v7-browser-world');

const today = `${clock.slice(8, 10)}/${clock.slice(5, 7)}/${clock.slice(0, 4)}`;
const price = page => page.locator('td.editable[data-trip="11"]');
const tripPrices = world => posts(world).filter(([path]) => path === '/api/v7/trips/price');

// Giữ các lượt đọc sổ khớp `match` tới khi test gọi release(); `asked` xong khi trang đã gửi lượt đọc đầu tiên bị giữ.
async function holdReads(page, match) {
  let release, seen;
  const gate = new Promise(done => { release = done; });
  const asked = new Promise(done => { seen = done; });
  await page.route(url => url.pathname === '/api/v7/ledger' && match(url), async route => { seen(); await gate; await route.continue(); });
  return { asked, release };
}
const fullRead = url => !url.searchParams.has('book');

async function startReceipt(page) {
  const drawer = page.locator('.entry-drawer');
  await page.locator('.entry-open').click();
  await drawer.locator('.receipt-date').fill(today);
  await drawer.locator('.receipt-amount').fill('50000000');
  await drawer.locator('.receipt-amount').press('Enter');
  await drawer.locator('.receipt-save').click();
}

// Gõ dở "4500000" (định gõ 45000000) trong lúc một lượt đọc đang chờ, rồi cho lượt đọc về: ô còn nguyên, chưa gửi gì;
// gõ nốt và Enter thì ghi đúng một lệnh với số đủ.
async function typeWhileReading(page, world, release) {
  await price(page).focus();
  await page.keyboard.type('4500000');
  const answered = page.waitForResponse(response => new URL(response.url()).pathname === '/api/v7/ledger');
  world.total = '999';   // thân sổ lượt này khác bản đang hiện (như màu Sheet đổi trên máy thật), nên trang có cớ vẽ lại
  release();
  await answered;
  await settled(page);
  assert.deepEqual(tripPrices(world), [], 'chưa Enter thì chưa gửi lệnh giá nào');
  assert.equal(await price(page).locator('input').count(), 1, 'ô đang gõ còn mở sau khi lượt đọc về');
  assert.equal(await price(page).locator('input').inputValue(), '4500000', 'chữ đang gõ còn nguyên');
  await page.keyboard.type('0');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(tripPrices(world).map(([, body]) => body.unit_price_vnd), ['45000000']);
}

test('ghi phiếu xong, đang gõ giá thì lượt chiếu Sheet về: không tự ghi số dở, không mất chữ', async () => withPage(async ({ page, world }) => {
  const held = await holdReads(page, fullRead);
  await startReceipt(page);
  await held.asked;
  await page.locator('.saved-strip').waitFor();
  await viewMonth(page, '2026-09');
  await typeWhileReading(page, world, held.release);
}));

test('lượt tự cập nhật đang chạy thì người dùng mở ô giá: không tự ghi số dở, không mất chữ', async () => withPage(async ({ page, world }) => {
  await settled(page);
  const held = await holdReads(page, fullRead);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await held.asked;
  await typeWhileReading(page, world, held.release);
}));

test('ghi phiếu xong, đang gõ giá trong lúc số sổ chưa về: không có lệnh giá nào được gửi', async () => withPage(async ({ page, world }) => {
  const held = await holdReads(page, url => url.searchParams.has('book'));
  await startReceipt(page);
  await held.asked;
  await viewMonth(page, '2026-09');
  await price(page).focus();
  await page.keyboard.type('4500000');
  held.release();
  await settled(page);
  assert.deepEqual(tripPrices(world), []);
}));

// ---- Lượt đọc vẽ ngay (nút duyệt, sổ vừa đổi): vẽ lại không phải rời ô, không gửi chữ đang gõ dở ----
const edits = world => posts(world).filter(([path]) => /trips\/price|legacy\/edit|trips\/fees/.test(path))
  .map(([, body]) => body.unit_price_vnd ?? body.value ?? body.amount_vnd);
const withSheetPrice = world => {
  world.feeColumns = [4];
  world.trips.push({ ...world.trips[0], id: 12, container: 'DEMU7654321', unit_price_vnd: null, amount_vnd: null, is_missing_price: true });
  world.sheetPrices = { snapshot_sha256: 'c'.repeat(64), review: [], ready_count: 1, review_count: 0, ready: [{ target_kind: 'trip', target_id: 12,
    sheet_unit_price_vnd: '12500000', sheet_other_fee_vnd: null, status: 'READY', container: 'DEMU7654321', date: '2026-09-16', source_row: 40 }] };
};
const flows = {
  'duyệt giá từ Sheet': async page => {
    await page.locator('.price-approve').click();
    const held = await holdReads(page, () => true);
    await page.locator('.price-write').click();
    return held;
  },
  'ghi phiếu thì sổ vừa đổi (STALE_LEDGER)': async (page, world) => {
    world.version = 5;   // máy khác vừa ghi: lệnh của trang mang phiên bản cũ
    const held = await holdReads(page, () => true);
    await startReceipt(page);
    return held;
  },
};
const cells = {
  'đơn giá chuyến': 'td.editable[data-trip="11"][data-field="unit_price_vnd"]',
  'đơn giá dòng sổ gốc': '.info-edit[data-kind="legacy"][data-id="22"][data-field="unit_price_vnd"]',
  'cột phụ phí riêng': 'td.fee.own[data-fee-target="trip:11"][data-fee-type="4"]',
};
for (const [flow, start] of Object.entries(flows)) {
  for (const [name, selector] of Object.entries(cells)) {
    test(`${flow}, đang gõ ${name} thì sổ vẽ lại: không ghi số dở hay số đuôi, báo chưa lưu`, async () => withPage(async ({ page, world }) => {
      await settled(page);
      const cell = page.locator(selector);
      const held = await start(page, world);
      await held.asked;
      await cell.focus();
      await page.keyboard.type('4500000');
      const answered = page.waitForResponse(response => new URL(response.url()).pathname === '/api/v7/ledger');
      held.release();
      await answered;
      await settled(page);
      assert.deepEqual(edits(world), [], 'vẽ lại không phải người dùng rời ô');
      assert.match(await cell.innerText(), /Chưa lưu "4500000"/);
      await page.keyboard.type('0');   // gõ nốt theo đà: không được mở ô mới chỉ với phần đuôi
      await page.keyboard.press('Enter');
      await settled(page);
      assert.equal(await cell.locator('input').count(), 0);
      assert.deepEqual(edits(world), []);
      await cell.focus();   // mở lại bằng Enter: ô nhập chỉ có số của sổ, không dính câu "Chưa lưu"
      await page.keyboard.press('Enter');
      assert.doesNotMatch(await cell.locator('input').inputValue(), /Chưa lưu/);
      await page.keyboard.press('Escape');
      await cell.focus();
      await page.keyboard.type('45000000');
      await page.keyboard.press('Enter');
      await settled(page);
      assert.deepEqual(edits(world), ['45000000']);
    }, withSheetPrice));
  }
}

test('ô đã gửi lệnh điều chỉnh chuyến hay đã đóng bằng Esc: sổ vẽ lại không báo chưa lưu', async () => withPage(async ({ page, world }) => {
  await settled(page);
  await price(page).click();
  await price(page).locator('.money-input').fill('45000000');
  await price(page).locator('.money-input').press('Enter');
  await settled(page);
  assert.equal(posts(world).filter(([path]) => path === '/api/v7/trips/adjust').length, 1);
  assert.equal(await page.getByText('Chưa lưu "').count(), 0);
}, world => { world.trips[0].editable = false; }));   // chuyến không sửa đè: Enter gửi điều chỉnh, ô còn mở tới khi sổ vẽ lại

test('ô cột phụ phí riêng đóng bằng Esc: không báo chưa lưu, không gửi lệnh', async () => withPage(async ({ page, world }) => {
  await settled(page);
  const cell = page.locator(cells['cột phụ phí riêng']);
  await cell.focus();
  await page.keyboard.type('45');
  await page.keyboard.press('Escape');
  await settled(page);
  assert.equal(await cell.locator('input').count(), 0);
  assert.equal(await page.getByText('Chưa lưu "').count(), 0);
  assert.deepEqual(edits(world), []);
}, withSheetPrice));

test('điều chỉnh cả tháng: bấm Enter lần nữa trong lúc số sổ chưa về không ghi dòng thứ hai', async () => withPage(async ({ page, world }) => {
  await settled(page);
  const held = await holdReads(page, () => true);
  await page.locator('.add-month-adjustment[data-month^="2026-09"]').click();
  await page.locator('.month-amount').fill('+5.000.000');
  const posted = page.waitForResponse(response => response.url().endsWith('/api/v7/months/adjust'));
  await page.locator('.month-amount').press('Enter');
  await posted;
  await held.asked;
  await page.locator('.month-amount').press('Enter');
  await page.waitForTimeout(300);   // chờ lệnh thứ hai (nếu trang gửi) tới máy chủ giả
  held.release();
  await settled(page);
  assert.equal(posts(world).filter(([path]) => path === '/api/v7/months/adjust').length, 1);
}));
