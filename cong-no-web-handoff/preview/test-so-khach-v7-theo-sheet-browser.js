/* Trình duyệt (Playwright): chuyến có tiền sang tháng khác vì Sheet booking đổi ngày (THEO-BOOKING-01, bản 26/12/2026) có dấu ở cả hai tháng.
 * Máy chủ giả, dữ liệu giả, không chạm DB hay Sheet. */
const { test } = require('./shared-browser.js');
const assert = require('node:assert/strict');
const { withPage, tripCell, posts, viewMonth, reload, settled, readQuestion } = require('./so-khach-v7-browser-world');

// Năm của ngày nằm trong chữ mà không vẽ (`.day-year`, SO-KHACH-MOT-TO-01 (7)) nên bỏ ra để đọc đúng chữ trên màn.
const text = spot => spot.evaluate(node => { const copy = node.cloneNode(true); copy.querySelectorAll('.day-year').forEach(year => year.remove()); return copy.textContent.replace(/\s+/g, ' ').trim(); });
// Như máy vừa ghi: chuyến 11 (tháng 9) sang tháng 8, máy chủ cho biết tháng đã rời, ngày cũ và số tiền lúc rời.
const machineMoves = (world, iso, left) => {
  Object.assign(world.trips[0], { event_date: iso, month: `${iso.slice(0, 7)}-01`, sheet_moves: left });
  world.version += 1;
};
const LEFT = [{ month: '2026-09-01', date: '2026-09-15', amount_vnd: '5000000' }];
const openAugust = world => { world.locks.push({ month: '2026-08-01', locked: false }); };

test('Tháng mới ghi chuyến từ đâu tới, tháng cũ ghi chuyến nào đi và bao nhiêu tiền; tải lại trang vẫn còn; Xem thì tới đúng dòng', async () => withPage(async ({ page, world, shot }) => {
  for (const again of [false, true]) {
    if (again) { await reload(page); await settled(page); }
    await viewMonth(page, '2026-08');
    assert.equal(await text(page.locator('#thang-2026-08 tr.moved[data-row="trip-11"] + tr.moved-note')), '↪ Từ T9 (ngày cũ 15/09), theo Sheet booking');
    assert.equal(await page.locator('#thang-2026-08 .ghost').count(), 0);
    await viewMonth(page, '2026-09');
    assert.equal(await page.locator('[data-row="trip-11"]').count(), 0, 'chuyến không còn ở tháng cũ');
    assert.equal(await text(page.locator('#thang-2026-09 .ghost td')), '↪ DEMU1234567 · 15/09 · 5.000.000 đ đã sang T8, theo Sheet bookingXem');
    assert.equal(await page.locator('.ghost-undo').count(), 0, 'ngày theo Sheet nên không có Hoàn tác');
  }
  await shot('theo-sheet-thang-cu');
  await page.locator('#thang-2026-09 .ghost-go').click();
  await page.locator('#thang-2026-08 tr.moved[data-row="trip-11"]').waitFor();
  await shot('theo-sheet-thang-moi');
  assert.deepEqual(posts(world), []);
}, world => { openAugust(world); machineMoves(world, '2026-08-05', LEFT); }));

test('Tháng cũ không còn chuyến nào: viên tháng và dòng mờ vẫn còn, Xem thì tới tháng mới', async () => withPage(async ({ page, world }) => {
  await viewMonth(page, '2026-09');
  assert.equal(await page.locator('#thang-2026-09 [data-row]').count(), 0, 'tháng cũ đã trống');
  assert.equal(await text(page.locator('#thang-2026-09 .ghost td')), '↪ DEMU1234567 · 15/09 · 5.000.000 đ đã sang T8, theo Sheet bookingXem');
  await page.locator('#thang-2026-09 .ghost-go').click();
  await page.locator('#thang-2026-08 tr.moved[data-row="trip-11"]').waitFor();
  assert.deepEqual(posts(world), []);
}, world => { openAugust(world); world.legacy = []; machineMoves(world, '2026-08-05', LEFT); }));

test('Chuyến chưa có tiền, hay máy chủ bản cũ (không có sheet_moves), thì không có dấu nào', async () => withPage(async ({ page }) => {
  await viewMonth(page, '2026-08');
  assert.equal(await page.locator('[data-row="trip-11"]').count(), 1);
  assert.equal(await page.locator('.ghost, tr.moved, tr.moved-note').count(), 0);
}, world => { openAugust(world); machineMoves(world, '2026-08-05', undefined); }));

test('Người chuyển tay rồi máy đổi lại theo Sheet: dấu "Vừa chuyển", dòng mờ và Hoàn tác của lần chuyển tay hết, không nói sai', async () => withPage(async ({ page, world }) => {
  await tripCell(page, 'event_date').click();
  await page.locator('.info-input').fill('5/8/2026');
  await page.keyboard.press('Enter');
  await readQuestion(page);
  await page.locator('.move-ask .move-yes').click();
  await page.locator('#thang-2026-08 tr.moved').waitFor();
  await settled(page);
  assert.match(await text(page.locator('.moved-tag')), /Vừa chuyển từ T9/);
  machineMoves(world, '2026-09-15', undefined);
  await page.locator('#refresh-data').click();
  await viewMonth(page, '2026-09');
  await page.locator('#thang-2026-09 [data-row="trip-11"]').waitFor();
  await settled(page);
  assert.equal(await page.locator('.ghost, tr.moved, tr.moved-note').count(), 0);
}, openAugust));

test('Khung khác Sheet của ô máy sắp lấy: sang tháng khác thì nói tháng nào, không nói "tiền không đổi"', async () => withPage(async ({ page }) => {
  assert.equal(await page.locator('[data-row="trip-11"] .sheet-diff').first().getAttribute('data-tip'), 'Khác Sheet: ngày\nBấm xem hai bên.');
  await page.locator('[data-row="trip-11"] .sheet-diff').first().click();
  const detail = await text(page.locator('.sheet-detail'));
  assert.match(detail, /Không cần chọn, máy tự chuyển sang tháng 8\/2026/);
  assert.doesNotMatch(detail, /tiền không đổi/);
  assert.equal(await page.locator('.sheet-detail [data-sheet-decision]').count(), 0);
}, world => {
  world.sheetSync = { snapshot_sha256: 'a'.repeat(64), new_count: 0, conflict_count: 1, items: [
    { sync_state: 'CONFLICT', sync_reason: 'DIFFERENT_FIELDS', source_row: 9, event_date: '2026-08-05', container: 'DEMU1234567', carrier: 'Tàu thử', origin: 'Nơi A',
      destination: 'Nơi B', existing_kind: 'trip', existing_id: 11, changed_fields: ['event_date'], machine_fields: ['event_date'], existing_values: { event_date: '2026-09-15' } }] };
}));
