/* Trình duyệt (Playwright): gõ số ở ô cột phụ phí rồi rời ô thì số được lưu, như ô Đơn giá (SO-GON-08 (4), specs/nhap-nhanh-01.md bước 1).
 * Trước đó ô này chỉ nghe Enter và Esc: rời ô thì số nằm lại trong ô nhập, sổ vẽ lại hay chuyển trang là mất.
 * Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage: openPage, posts, settled } = require('./so-khach-v7-browser-world');

// Chuyến 11 đang có Bảo hiểm 200.000 kèm ghi chú, chuyến 12 chưa có phí, chuyến 13 ở tháng trước.
const withPage = (run, setup = () => {}) => openPage(run, world => {
  const [first] = world.trips;
  world.feeColumns = [4];
  world.todayMonth = '2026-09-01';   // tháng hiện tại mới hiện đủ cột phí trống (SO-GON-07)
  world.trips = [{ ...first, fee_lines: [{ id: 701, fee_type_id: 4, amount_vnd: '200000', note: 'hai ngày' }], other_fee_vnd: '200000', amount_vnd: '50200000' },
    { ...first, id: 12, container: 'DEMU1234568', event_date: '2026-09-16' },
    { ...first, id: 13, month: '2026-08-01', container: 'DEMU1234569', event_date: '2026-08-20' }];
  setup(world);
});
const fee = (page, target, type = 4) => page.locator(`td.fee.own[data-fee-target="${target}"][data-fee-type="${type}"]`);
const price = page => page.locator('td.editable[data-trip="11"][data-field="unit_price_vnd"]');
const away = page => page.locator('.book-head').click({ position: { x: 5, y: 5 } });   // chỗ trống trên đầu sổ
const openBoxes = page => page.locator('.fee-own-input').count();
// Lệnh tiền đã gửi: [đường, đích, số].
const sent = world => posts(world).filter(([path]) => /\/(trips|legacy)\//.test(path)).map(([path, body]) => [path.replace('/api/v7/', ''),
  body.target ? Object.values(body.target)[0] : body.trip_id ?? body.legacy_row_id, body.amount_vnd ?? body.domestic_vnd ?? body.value ?? body.unit_price_vnd]);
const type = async (page, cell, text) => { await cell.click(); await page.keyboard.type(text); };   // bấm ô: số cũ được chọn sẵn, gõ là đè

test('gõ phí chuyến trên, bấm thẳng sang ô phí chuyến dưới, gõ tiếp rồi Enter: lưu cả hai số, mỗi ô một lệnh; ghi chú của khoản còn nguyên', async () => withPage(async ({ page, world }) => {
  await type(page, fee(page, 'trip:11'), '500000');
  await type(page, fee(page, 'trip:12'), '300000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(sent(world), [['trips/fees/set', 11, '500000'], ['trips/fees/set', 12, '300000']]);
  assert.deepEqual([await fee(page, 'trip:11').innerText(), await fee(page, 'trip:12').innerText()], ['500.000', '300.000']);
  assert.equal(await page.getByText('Chưa lưu "').count(), 0);
  assert.deepEqual(world.trips[0].fee_lines.map(line => [line.amount_vnd, line.note]), [['500000', 'hai ngày']]);
}));

const LEAVE = {
  'bấm ô đơn giá cùng dòng': page => price(page).click(),
  'bấm chỗ trống': away,
  'bấm sang tháng khác': page => page.locator('.month-chip[data-month="2026-08"]').click(),
  'Tab': page => page.keyboard.press('Tab'),
};
for (const [name, leave] of Object.entries(LEAVE)) {
  test(`gõ phí rồi ${name}: lưu đúng một lần, không còn ô nhập bỏ quên`, async () => withPage(async ({ page, world }) => {
    await type(page, fee(page, 'trip:11'), '500000');
    await leave(page);
    await settled(page);
    assert.deepEqual(sent(world), [['trips/fees/set', 11, '500000']]);
    assert.equal(await openBoxes(page), 0);
  }));
}

test('Tab rời ô phí: tiêu điểm sang ô kế trong cùng dòng, kể cả sau khi sổ đọc lại', async () => withPage(async ({ page, world }) => {
  await type(page, fee(page, 'trip:11'), '500000');
  await page.keyboard.press('Tab');
  await settled(page);
  assert.equal(sent(world).length, 1);
  assert.deepEqual(await page.evaluate(() => { const now = document.activeElement; return [now.closest('tr')?.dataset.row, now.matches('.fee-other')]; }), ['trip-11', true]);
}));

// Trang chỉ giữ người dùng lại khi còn lệnh đang lưu; số nằm trong ô nhập không phải lệnh nên trước đây chuyển trang là mất, không báo gì.
test('gõ phí rồi bấm link sang trang khác: số vào hàng đợi trước nên trang ở lại tới khi lưu xong', async () => withPage(async ({ page, world }) => {
  let release;
  const gate = new Promise(done => { release = done; });
  await page.route('**/api/v7/trips/fees/set', async route => { await gate; await route.continue(); });
  const here = page.url();
  await type(page, fee(page, 'trip:11'), '500000');
  await page.locator('a[href="/bang-thu.html"]:visible').click();
  await page.waitForLoadState();
  assert.equal(page.url(), here, 'chưa lưu xong thì chưa chuyển trang');
  release();
  await settled(page);
  assert.deepEqual(sent(world), [['trips/fees/set', 11, '500000']]);
}));

// Ô phí còn mở là trang ngừng tự cập nhật (busyChecks): một ô bỏ quên làm cả sổ đứng yên.
test('mở ô phí rồi rời ô mà không đổi số: không gửi lệnh, ô hiện lại số cũ, sổ vẫn tự cập nhật', async () => withPage(async ({ page, world }) => {
  const before = await fee(page, 'trip:11').innerHTML();
  await fee(page, 'trip:11').click();
  await away(page);
  await settled(page);
  assert.deepEqual([sent(world), await openBoxes(page), await fee(page, 'trip:11').innerHTML()], [[], 0, before]);
  const reads = world.reads;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await settled(page);
  assert.ok(world.reads > reads, 'quay lại trang thì sổ được đọc lại');
}));

test('chữ không phải số tiền rồi rời ô: không gửi, chữ còn nguyên và ô nói lý do; Esc trả số cũ, không gửi', async () => withPage(async ({ page, world }) => {
  await type(page, fee(page, 'trip:11'), '5x');
  await away(page);
  await settled(page);
  assert.deepEqual(sent(world), []);
  assert.equal(await fee(page, 'trip:11').locator('input').inputValue(), '5x');
  assert.notEqual(await fee(page, 'trip:11').locator('.cell-error').innerText(), '', 'ô nói vì sao chưa lưu');
  await fee(page, 'trip:11').locator('input').press('Escape');
  await away(page);
  await settled(page);
  assert.deepEqual([sent(world), await fee(page, 'trip:11').innerText()], [[], '200.000']);
}));

test('Enter ở ô phí: một lệnh dù ô mất tiêu điểm ngay sau đó, con trỏ xuống ô phí chuyến dưới', async () => withPage(async ({ page, world }) => {
  await type(page, fee(page, 'trip:11'), '500000');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.feeTarget), 'trip:12');
  await away(page);
  await settled(page);
  assert.deepEqual(sent(world), [['trips/fees/set', 11, '500000']]);
}));

// Sang cửa sổ khác, Chromium cũng bắn blur cho ô đang gõ, nhưng lúc đó trang không có tiêu điểm và ô vẫn là phần tử đang chọn (đo 23/12/2026 bằng bản
// Chromium đầy đủ chạy ẩn). Playwright giữ trang luôn có tiêu điểm nên ở đây dựng lại đúng trạng thái đó.
test('đang gõ dở số phí mà sang cửa sổ khác: không gửi số dở; quay lại gõ nốt rồi Enter thì lưu số đủ', async () => withPage(async ({ page, world }) => {
  await type(page, fee(page, 'trip:11'), '50000');
  await fee(page, 'trip:11').locator('input').evaluate(input => {
    document.hasFocus = () => false;
    input.dispatchEvent(new FocusEvent('blur'));
    delete document.hasFocus;
  });
  await settled(page);
  assert.deepEqual(sent(world), []);
  await page.keyboard.type('0');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual(sent(world), [['trips/fees/set', 11, '500000']]);
}));

test('dòng sổ gốc có Thành tiền khác đơn giá + phụ phí: rời ô phí cũng hỏi trước; Thôi thì trả ô cũ, Ghi thì gửi một lệnh', async () => withPage(async ({ page, world }) => {
  const box = page.locator('.fee-confirm');
  await type(page, fee(page, 'legacy:22'), '1000000');
  await away(page);
  assert.equal(await box.locator('h2').innerText({ timeout: 3000 }).catch(() => 'không hỏi'), 'Thành tiền sẽ đổi');
  assert.deepEqual(sent(world), []);
  await box.locator('.fee-no').click();
  await settled(page);
  assert.deepEqual([sent(world), await fee(page, 'legacy:22').innerText(), await openBoxes(page)], [[], '', 0]);
  await type(page, fee(page, 'legacy:22'), '1000000');
  await away(page);
  await box.locator('.fee-yes').click();
  await settled(page);
  assert.deepEqual(sent(world), [['trips/fees/set', 22, '1000000']]);
}, world => { world.legacy[1].current.counted_vnd = '95000000'; }));

// Ô Nội địa mở chung hàm với ô cột riêng nhưng đi lệnh khác và không đổi Thành tiền (COT-CUOC-TAU-01).
for (const [target, path, id] of [['trip:11', 'trips/domestic', 11], ['legacy:22', 'legacy/edit', 22]]) {
  test(`ô Nội địa của ${target.startsWith('trip') ? 'chuyến web' : 'dòng sổ gốc'}: rời ô là lưu bằng đúng lệnh của nó, Thành tiền không đổi`, async () => withPage(async ({ page, world }) => {
    const total = page.locator(`tr[data-row="${target.replace(':', '-')}"] > td:last-child`), before = await total.innerText();
    await type(page, fee(page, target, 'domestic'), '800000');
    await away(page);
    await settled(page);
    assert.deepEqual(sent(world), [[path, id, '800000']]);
    assert.deepEqual([await fee(page, target, 'domestic').innerText(), await total.innerText()], ['800.000', before]);
  }, world => {
    world.feeTypes.push({ id: 20, name: 'Cước tàu trả hộ', kind: 'service', sign: 'negative', system_key: 'ocean', active: true, sort: 9 });
    world.bookColumns = [20];
  }));
}
