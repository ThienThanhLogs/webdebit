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

// Hộp Ghi phiếu thu chặn sổ phía sau (SO-KHACH-MOT-TO-01 (8)): muốn gõ ô khác trong lúc phiếu còn đang gửi thì đóng hộp trước.
async function leaveBox(page) {
  await page.locator('.entry-close').click();
  await page.locator('.entry-drawer').waitFor({ state: 'hidden' });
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
  await leaveBox(page);
  await viewMonth(page, '2026-09');
  await price(page).focus();
  await page.keyboard.type('4500000');
  held.release();
  await page.locator('.saved-strip').waitFor();
  await settled(page);
  assert.deepEqual(tripPrices(world), []);
  // Đã đóng hộp đi làm việc khác thì phiếu ghi xong không kéo sang tháng khác; chữ gõ dở được báo lại tại ô, không mất lặng.
  assert.equal(await page.locator('.month-chip.on').getAttribute('data-month'), '2026-09');
  assert.match(await price(page).innerText(), /Chưa lưu "4500000"/);
}));

// ---- Lượt đọc vẽ ngay (sổ vừa đổi): vẽ lại không phải rời ô, không gửi chữ đang gõ dở ----
const edits = world => posts(world).filter(([path]) => /trips\/price|legacy\/edit|trips\/fees/.test(path))
  .map(([, body]) => body.unit_price_vnd ?? body.value ?? body.amount_vnd);
// Sổ giả ở tháng 9/2026: để đó là tháng hiện tại cho hiện đủ cột phí trống (SO-GON-07, BO-KHOA-THANG-01).
const withFeeColumn = world => { world.feeColumns = [4]; world.todayMonth = '2026-09-01'; };
const flows = {
  'ghi phiếu thì sổ vừa đổi (STALE_LEDGER)': async (page, world) => {
    world.version = 5;   // máy khác vừa ghi: lệnh của trang mang phiên bản cũ
    const held = await holdReads(page, () => true);
    await startReceipt(page);
    await held.asked;
    await leaveBox(page);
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
    }, withFeeColumn));
  }
}

// Câu "Chưa lưu …" từng mất ở lần vẽ kế tiếp, tức là ngay khi lệnh đang chờ lưu xong (đo 23/12/2026: 21 ms khi máy chủ trả lời ngay, 307 ms khi mỗi
// lệnh lưu mất 0,3 giây), nên người dùng không kịp đọc.
// Gõ dở "4500000" ở một ô rồi sổ bị vẽ đè: trả về ô đang mang câu "Chưa lưu".
async function loseTyping(page, world, selector) {
  await settled(page);
  const cell = page.locator(selector);
  const held = await flows['ghi phiếu thì sổ vừa đổi (STALE_LEDGER)'](page, world);
  await cell.focus();
  await page.keyboard.type('4500000');
  held.release();
  await cell.getByText('Chưa lưu "4500000"').waitFor();
  await settled(page);
  return cell;
}
// Đọc lại sổ có số mới: đánh dấu bảng đang hiện để chắc là nó đã được thay.
async function repaint(page, world, total) {
  await page.evaluate(() => { document.querySelector('.ledger-book').dataset.cu = '1'; });
  world.total = total;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForFunction(() => !document.querySelector('.ledger-book').dataset.cu);
  await settled(page);
}
for (const [name, selector] of Object.entries(cells)) {
  test(`câu "Chưa lưu" ở ${name} còn nguyên khi sổ vẽ lại lần nữa; mở lại ô thì câu mất và không quay lại`, async () => withPage(async ({ page, world }) => {
    const cell = await loseTyping(page, world, selector);
    await repaint(page, world, '777');
    assert.match(await cell.innerText(), /Chưa lưu "4500000"/);
    await cell.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await settled(page);
    await repaint(page, world, '888');
    assert.doesNotMatch(await cell.innerText(), /Chưa lưu/);
    assert.deepEqual(edits(world), []);
  }, withFeeColumn));
}

// Nhãn của ô chưa có giá tự đổi chữ ("Thiếu giá" thành "booking 45 tr") mà ô chưa nhận số nào: câu chỉ mất khi ô nhận số thật.
test('câu "Chưa lưu" ở ô thiếu giá còn nguyên khi giá booking về sau, và mất khi ô có giá thật', async () => withPage(async ({ page, world }) => {
  const cell = await loseTyping(page, world, cells['đơn giá chuyến']);
  assert.match(await cell.innerText(), /Thiếu giá/);
  world.sheetSync.booking_prices = { 11: { text: '45tr', unit_price_vnd: '45000000' } };
  await repaint(page, world, '777');
  assert.match(await cell.innerText(), /booking 45 tr\s*Chưa lưu "4500000"/);
  world.trips[0] = { ...world.trips[0], unit_price_vnd: '46000000', amount_vnd: '46000000', is_missing_price: false };
  await repaint(page, world, '888');
  assert.equal(await cell.innerText(), '46.000.000');
}, world => { Object.assign(world.trips[0], { unit_price_vnd: null, amount_vnd: null, is_missing_price: true }); }));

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
}, withFeeColumn));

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
