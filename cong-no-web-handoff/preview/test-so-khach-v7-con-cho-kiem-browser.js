/* Trình duyệt (Playwright): chuyến vừa sửa số container hay ngày mà máy chủ còn giữ CHỜ KIỂM ở Sổ khách (NEWTRIP-01, thẻ v404).
 * Máy chủ không tự tính lại chuyến đang chờ kiểm, kể cả khi số đã đúng lại. Trước đây câu báo tắt ngay lúc sửa đúng, nợ thiếu tiền chuyến đó mà không ai được
 * nhắc. Nay một câu nêu chuyến nào, bao nhiêu tiền chưa tính vào nợ, đứng qua mọi lần lưu sau tới khi có người kết luận chuyến hay bấm ×; không giành con trỏ.
 * Máy chủ giả cư xử như edit_trip_info và review_trip trong schema: chuyến đang tính mà sửa thành trông như trùng thì giữ lại, đang giữ thì không xét lại.
 * Dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage: openPage, posts, settled, focused, readQuestion, viewMonth, reload } = require('./so-khach-v7-browser-world');

const near = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) <= 3 * 864e5;
const sum = trip => (trip.unit_price_vnd == null ? null : String(BigInt(trip.unit_price_vnd) + BigInt(trip.other_fee_vnd ?? 0)));
const count = trip => Object.assign(trip, trip.status === 'confirmed' ? { editable: true, amount_vnd: sum(trip) } : { editable: false, amount_vnd: null });
function likeServer(world, path, body) {
  const trip = world.trips.find(row => row.id === body.trip_id);
  world.version += 1;
  if (path.endsWith('/review')) {
    trip.status = body.decision === 'confirm' ? 'confirmed' : 'rejected';
    count(trip);
    return { ok: true, version: world.version, trip_id: trip.id, status: trip.status, reallocated: [] };
  }
  trip[body.field] = body.value;
  if (body.field === 'event_date') trip.month = `${body.value.slice(0, 7)}-01`;
  const twin = trip.status === 'confirmed' && ['container', 'event_date'].includes(body.field)
    && world.trips.some(row => row !== trip && !row.deleted && row.container === trip.container && near(row.event_date, trip.event_date));
  if (twin) trip.status = 'pending_review';
  trip.review_reason = twin ? 'WEB_DUPLICATE' : null;
  count(trip);
  return { ok: true, version: world.version, trip_id: trip.id, pending_review: trip.status === 'pending_review', reason: trip.review_reason, reallocated: [] };
}
const CONT = { 11: 'DEMU0000011', 12: 'DEMU0000012', 13: 'DEMU0000013' };
// Ba chuyến 5 + 4 + 3 triệu trong tháng 9; chuyến 13 ngày 17/09.
const withPage = (run, setup = () => {}) => openPage(run, world => {
  const [first] = world.trips;
  Object.assign(world, { todayMonth: '2026-09-01', legacy: [], adjustments: [], receipts: [] });
  world.trips = [11, 12, 13].map((id, at) => count({ ...first, id, container: CONT[id], event_date: `2026-09-${15 + at}`, unit_price_vnd: `${5 - at}000000`,
    other_fee_vnd: null, fee_lines: [], cell_notes: {}, status: 'confirmed', info_editable: true, is_missing_price: false }));
  world.beforeOpen = page => page.route(/\/api\/v7\/trips\/(info|review)$/, async route => {
    const path = new URL(route.request().url()).pathname, body = route.request().postDataJSON();
    world.requests.push({ path, body });
    if (world.cutLine) { world.cutLine = false; if (world.savedAnyway) world.answer = likeServer(world, path, body); await route.abort(); return; }
    if (world.refuse) { const json = world.refuse; world.refuse = null; await route.fulfill({ status: 422, json }); return; }
    const answer = world.answer ?? likeServer(world, path, body);
    world.answer = null;
    await route.fulfill({ json: answer });
  });
  setup(world);
});
const tripOf = (world, id) => world.trips.find(row => row.id === id);
const cell = (page, id, field) => page.locator(`tr[data-row="trip-${id}"] [data-field="${field}"]`);
const price = (page, id) => page.locator(`td.editable[data-trip="${id}"][data-field="unit_price_vnd"]`);
const toast = page => page.locator('.cn-toast .live-notice');
const said = async page => (await toast(page).isVisible() ? (await toast(page).innerText()).replace(/\s+/g, ' ') : '');
async function put(page, id, field, text) {
  await cell(page, id, field).click();
  await page.locator('.info-input').fill(text);
  await page.keyboard.press('Enter');
  await settled(page);
}
async function conclude(page, id, button = 'Tính vào sổ') {
  await page.locator(`tr[data-row="trip-${id}"] .review-open`).click();
  await page.locator('.review-reason').fill('Đã gọi hỏi');
  await page.getByRole('button', { name: button, exact: true }).click();
  await settled(page);
}
const STILL = 'Chuyến DEMU0000013 (17/09) vẫn CHỜ KIỂM: 3.000.000 đ chưa tính vào nợ. Bấm "chờ kiểm" ở dòng đó để tính lại.';
const BECAME = 'Chuyến DEMU0000012 (17/09) thành CHỜ KIỂM, trùng chuyến đã nhập trên web: 3.000.000 đ chưa tính vào nợ.';

test('gõ nhầm container thành trùng rồi gõ lại đúng: câu báo nêu chuyến còn chờ kiểm và số tiền chưa tính', async () => withPage(async ({ page, world }) => {
  await put(page, 13, 'container', CONT[12]);
  assert.equal(await said(page), BECAME);
  await put(page, 13, 'container', CONT[13]);
  assert.equal(tripOf(world, 13).status, 'pending_review', 'máy chủ vẫn giữ chuyến');
  assert.equal(await said(page), STILL);
}));

test('câu báo đứng qua các ô lưu sau, không lấy con trỏ: giá gõ tiếp vào đúng chuyến', async () => withPage(async ({ page, world }) => {
  await put(page, 13, 'container', CONT[12]);
  await put(page, 13, 'container', CONT[13]);
  await price(page, 11).focus();
  for (const text of ['5100000', '4100000']) { await page.keyboard.type(text); await page.keyboard.press('Enter'); }
  await settled(page);
  assert.deepEqual(posts(world).filter(([path]) => path.endsWith('/price')).map(([, sent]) => [sent.trip_id, sent.unit_price_vnd]), [[11, '5100000'], [12, '4100000']]);
  assert.equal(await said(page), STILL);
  assert.equal(await page.evaluate(() => Boolean(document.activeElement?.closest('.cn-toast'))), false);
}));

test('Tính vào sổ thì câu báo tắt và chuyến lại có tiền', async () => withPage(async ({ page, world }) => {
  await put(page, 13, 'container', CONT[12]);
  await put(page, 13, 'container', CONT[13]);
  await conclude(page, 13);
  assert.deepEqual([tripOf(world, 13).status, await said(page)], ['confirmed', '']);
  assert.match(await page.locator('tr[data-row="trip-13"]').innerText(), /3\.000\.000[\s\S]*3\.000\.000/);
}));

test('Loại, không tính cũng là đã kết luận: câu báo tắt', async () => withPage(async ({ page, world }) => {
  await put(page, 13, 'container', CONT[12]);
  await conclude(page, 13, 'Loại, không tính');
  assert.deepEqual([tripOf(world, 13).status, await said(page)], ['rejected', '']);
}));

test('ngày cũng vậy: sửa ngày thành trông như trùng rồi sửa lại', async () => withPage(async ({ page }) => {
  await put(page, 13, 'event_date', '12/09/2026');
  assert.match(await said(page), /^Chuyến DEMU0000012 \(12\/09\) thành CHỜ KIỂM/);
  await put(page, 13, 'event_date', '24/09/2026');
  assert.equal(await said(page), STILL.replace(CONT[13], CONT[12]).replace('17/09', '24/09'));
}, world => { Object.assign(tripOf(world, 13), { container: CONT[12], event_date: '2026-09-24' }); tripOf(world, 12).event_date = '2026-09-10'; }));

test('ngày sang tháng khác thành trùng, bấm Hoàn tác về tháng cũ: chuyến còn chờ kiểm thì vẫn báo', async () => withPage(async ({ page, world }) => {
  await cell(page, 13, 'event_date').click();
  await page.locator('.info-input').fill('20/08/2026');
  await page.keyboard.press('Enter');
  await readQuestion(page);
  await page.locator('.move-yes').click();
  await settled(page);
  assert.match(await said(page), /^Chuyến DEMU0000012 \(20\/08\) thành CHỜ KIỂM, trùng chuyến đã nhập trên web: 3\.000\.000 đ/);
  await viewMonth(page, '2026-09');
  await page.locator('.ghost-undo').click();
  await settled(page);
  assert.deepEqual([tripOf(world, 13).event_date, tripOf(world, 13).status], ['2026-09-24', 'pending_review']);
  assert.equal(await said(page), STILL.replace(CONT[13], CONT[12]).replace('17/09', '24/09'));
}, world => { Object.assign(tripOf(world, 13), { container: CONT[12], event_date: '2026-09-24' }); Object.assign(tripOf(world, 12), { event_date: '2026-08-19', month: '2026-08-01' }); }));

test('bấm × là đã xem: các lần lưu sau không gọi câu báo về; con trỏ ở nguyên ô đang đứng', async () => withPage(async ({ page, world }) => {
  await put(page, 13, 'container', CONT[12]);
  await put(page, 13, 'container', CONT[13]);
  await price(page, 11).focus();
  await page.locator('.cn-toast-close').click();
  assert.equal(await said(page), '');
  assert.equal(await focused(price(page, 11)), true);
  await page.keyboard.type('5100000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.deepEqual([tripOf(world, 11).unit_price_vnd, await said(page)], ['5100000', '']);
}));

test('người khác kết luận chuyến: câu báo tắt khi sổ đọc lại', async () => withPage(async ({ page, world }) => {
  await put(page, 13, 'container', CONT[12]);
  await put(page, 13, 'container', CONT[13]);
  count(Object.assign(tripOf(world, 13), { status: 'confirmed' }));
  world.version += 1;
  await page.locator('#refresh-data').click();
  await settled(page);
  assert.equal(await said(page), '');
}));

// Người khác kết luận chuyến trong lúc trên màn còn một tin khác: chỉ câu chờ kiểm được tắt.
async function concludedElsewhere(page, world) {
  count(Object.assign(tripOf(world, 13), { status: 'confirmed' }));
  world.version += 1;
  await page.evaluate(() => document.querySelector('#refresh-data').click());
  await settled(page);
}
test('câu báo tự tắt thì tin lỗi đang đứng cạnh nó vẫn còn', async () => withPage(async ({ page, world }) => {
  await put(page, 13, 'container', CONT[12]);
  await put(page, 13, 'container', CONT[13]);
  world.refuse = { error: 'DB_UNAVAILABLE', message: 'Không lưu được kết luận.' };
  await conclude(page, 13);
  assert.equal(await said(page), `Không lưu được kết luận. ${STILL}`);
  await page.locator('.review-prompt').getByRole('button', { name: 'Thôi', exact: true }).click();
  await concludedElsewhere(page, world);
  assert.equal(await said(page), 'Không lưu được kết luận.');
}));

test('câu báo tự tắt thì tin có nút Hoàn tác đang hiện vẫn còn nút', async () => withPage(async ({ page, world }) => {
  await put(page, 13, 'container', CONT[12]);
  await put(page, 13, 'container', CONT[13]);
  await page.evaluate(() => window.CongNoThongBao.show('Đã xóa khoản thử.', { action: { label: 'Hoàn tác', run() {} } }));
  await concludedElsewhere(page, world);
  assert.equal(await said(page), 'Đã xóa khoản thử.');
  assert.equal(await page.locator('.cn-toast-action').isVisible(), true);
  await page.locator('.cn-toast-close').click();
  assert.equal(await said(page), '');
}));

test('hai chuyến: một câu cho cả hai, cộng tiền; kết luận một chuyến thì còn câu của chuyến kia', async () => withPage(async ({ page }) => {
  for (const id of [12, 13]) { await put(page, id, 'container', CONT[11]); await put(page, id, 'container', CONT[id]); }
  assert.equal(await said(page), '2 chuyến CHỜ KIỂM (DEMU0000012, DEMU0000013): 7.000.000 đ chưa tính vào nợ. Bấm "chờ kiểm" ở từng dòng để tính lại.');
  await conclude(page, 12);
  assert.equal(await said(page), STILL);
}));

test('tháng có VAT: số tiền ghi rõ chưa gồm VAT; chuyến chưa có giá thì không nêu số', async () => withPage(async ({ page, world }) => {
  await put(page, 13, 'container', CONT[12]);
  await put(page, 13, 'container', CONT[13]);
  assert.equal(await said(page), STILL.replace('3.000.000 đ', '3.000.000 đ (chưa gồm VAT)'));
  await conclude(page, 13);
  Object.assign(tripOf(world, 13), { unit_price_vnd: null, is_missing_price: true, amount_vnd: null });
  await reload(page);
  await put(page, 13, 'container', CONT[12]);
  await put(page, 13, 'container', CONT[13]);
  assert.equal(await said(page), 'Chuyến DEMU0000013 (17/09) vẫn CHỜ KIỂM, chưa tính vào nợ. Bấm "chờ kiểm" ở dòng đó để tính lại.');
}, world => { world.vat = [{ from_month: '2026-09-01', base: 'price' }]; }));

test('mất mạng đúng lúc sửa lại: bấm Thử lại xong vẫn báo chuyến còn chờ kiểm', async () => withPage(async ({ page, world }) => {
  await put(page, 13, 'container', CONT[12]);
  Object.assign(world, { cutLine: true, savedAnyway: true });
  await put(page, 13, 'container', CONT[13]);
  await page.locator('.retry-command').click();
  await settled(page);
  assert.equal(await said(page), STILL);
}));

test('đứng cạnh câu "Chưa lưu …" của ô khác: không câu nào che câu nào, × tắt cả hai', async () => withPage(async ({ page, world }) => {
  await put(page, 13, 'container', CONT[12]);
  await put(page, 13, 'container', CONT[13]);
  world.failNext = { error: 'PRICE_INVALID', message: 'Đơn giá không hợp lệ.' };
  await price(page, 11).focus();
  await page.keyboard.type('5100000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.equal(await said(page), `Chưa lưu Đơn giá chuyến DEMU0000011 (5.100.000 đ): Đơn giá không hợp lệ. ${STILL}`);
  await page.locator('.cn-toast-close').click();
  await price(page, 12).focus();
  await page.keyboard.type('4100000');
  await page.keyboard.press('Enter');
  await settled(page);
  assert.equal(await said(page), '');
}));

test('sửa ô khác của chuyến đang chờ kiểm, hay sửa container không trùng: không có câu này', async () => withPage(async ({ page }) => {
  await put(page, 13, 'carrier', 'Tàu khác');
  await put(page, 12, 'container', 'DEMU0000099');
  assert.equal(await said(page), '');
}, world => { count(Object.assign(tripOf(world, 13), { status: 'pending_review', review_reason: 'WEB_DUPLICATE' })); }));

// Câu này đứng lâu nên gặp cả hộp phiếu thu. Hộp cao thêm khi có dòng lỗi, nút Thôi xuống ngang chỗ câu báo.
for (const [width, height] of [[1280, 560], [1920, 900]]) test(`hộp sửa phiếu đang báo lỗi ở màn ${width}×${height}: câu báo còn đó mà không đè lên hộp`, async () => withPage(async ({ page, world }) => {
  await page.setViewportSize({ width, height });
  await put(page, 13, 'container', CONT[12]);
  await put(page, 13, 'container', CONT[13]);
  await page.locator('.pay-row .row-more').first().click();
  await page.getByRole('menuitem', { name: 'Chỉnh sửa' }).click();
  await page.locator('.edit-receipt .receipt-amount').fill('9000000');
  world.failNext = { error: 'X', message: 'Không lưu được phiếu.' };
  await page.locator('.edit-receipt .receipt-save').click();
  await settled(page);
  assert.ok((await said(page)).endsWith(STILL));
  const [toastBox, dialogBox] = [await page.locator('.cn-toast').boundingBox(), await page.locator('.edit-receipt').boundingBox()];
  assert.ok(toastBox.x + toastBox.width <= dialogBox.x, `câu báo tới ${toastBox.x + toastBox.width}px, hộp từ ${dialogBox.x}px`);
  assert.ok(toastBox.y >= 0 && toastBox.y + toastBox.height <= height);
}, world => { world.receipts = [{ id: 1, pid: 'PH-001', date: '2026-09-10', month: '2026-09-01', amount_vnd: '7000000', method: 'Chuyển khoản', reference: '', status: 'active', allocations: [] }]; }));
